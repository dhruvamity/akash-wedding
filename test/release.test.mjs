import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { v2 as sdk } from 'cloudinary';
import {
  assertRelease, browserCatalog, cloudinaryUrl, digest, fetchCatalog, mediaPaths,
  mediaType, telegramLink,
} from '../scripts/release.mjs';
import { renderSite } from '../scripts/build.mjs';
import { FILMS, filmFiles } from '../scripts/films.mjs';
import { listUploads, telegramDownloads, uploadVerified } from '../scripts/storage.mjs';

function fixture() {
  const first = {
    id:'w0001',date:'2026-12-27T09:00:00',name:'test.JPG',
    original:'Media/Photos/test.JPG',raw:'Media/RAW originals/test.NEF',
    event:'event',people:['p1'],thumb:'thumbs/w0001.webp',video:false,
  };
  const movie = {
    id:'w0002',date:'2026-12-27T09:01:00',name:'test.MOV',
    original:'Media/Videos/test.MOV',raw:'',event:'event',people:[],
    thumb:'thumbs/w0002.webp',play:'clips/w0002.mp4',video:true,
  };
  const catalog = {
    items:[first,movie], photos:1,videos:1,
    events:[{id:'event',cover:first.thumb}],
    people:[{id:'p1',cover:'people/p1.jpg',items:[first.id]}],
    slideshow:[first.id],collage:[first.id],hero:{image:'covers/wedding.webp'},
  };
  const assets = Object.fromEntries([...mediaPaths(catalog)].map(key=>[
    key,'https://res.cloudinary.com/sandbox/'+mediaType(key)+'/authenticated/s--signed--/v1/'+key,
  ]));
  return {schema:1,catalog,assets,downloads:{[first.original]:'https://t.me/c/123456/2'}};
}

const catalogURL='https://res.cloudinary.com/sandbox/raw/authenticated/s--signed--/v1/catalog.json';

test('fetch accepts only the exact, complete release from the signed storage account', async()=>{
  const value=fixture();
  const bytes=JSON.stringify(value);
  const fetcher=async(url,opts)=>{
    assert.equal(url.href,catalogURL);
    assert.equal(opts.redirect,'error');
    return new Response(bytes);
  };
  assert.deepEqual(await fetchCatalog(catalogURL,digest(bytes),fetcher),value);
  await assert.rejects(fetchCatalog(catalogURL,'0'.repeat(64),fetcher),/checksum/);
  await assert.rejects(fetchCatalog('https://example.com/bundle.json',digest(bytes),fetcher),/Cloudinary/);
  const partial=fixture();
  delete partial.assets['grid/w0001.webp'];
  assert.throws(()=>assertRelease(partial,'sandbox'),/incomplete/);
  const foreign=fixture();
  foreign.assets['grid/w0001.webp']=foreign.assets['grid/w0001.webp'].replace('/sandbox/','/other/');
  assert.throws(()=>assertRelease(foreign,'sandbox'),/different Cloudinary/);
});

test('first screen has highlights, while the full library has all signed media and private links', ()=>{
  const release=fixture();
  const full=browserCatalog(release);
  const home=browserCatalog(release,true);
  assert.equal(home.items.length,1);
  assert.equal(home.people.length,0);
  assert.equal(home.assetUrls['phones/w0002.mp4'],undefined);
  assert.ok(full.assetUrls['phones/w0002.mp4']);
  assert.equal(Object.values(home.downloadLinks)[0],'https://t.me/c/123456/2');
  assert.equal(telegramLink('https://t.me/+INVITE'),false);
  assert.equal(telegramLink('https://t.me/example/42'),false);
});

test('Git build starts media-free and full build emits signed URLs with no shipped source assets',async()=>{
  const root=await mkdtemp(join(tmpdir(),'wedding-build-'));
  try {
    await cp(new URL('../src',import.meta.url),join(root,'src'),{recursive:true});
    await renderSite(null,root);
    assert.deepEqual((await readdir(join(root,'dist'))).sort(),['holding.css','index.html']);
    await renderSite(fixture(),root);
    const html=await readFile(join(root,'dist','index.html'),'utf8');
    assert.match(html,/https:\/\/res\.cloudinary\.com\/sandbox\/image\/authenticated/);
    assert.match(html,/noindex/);
    const names=await readdir(join(root,'dist'));
    for (const banned of ['Media','grid','view','phones','.env.local']) assert.ok(!names.includes(banned));
    const home=await readFile(join(root,'dist','home.js'),'utf8');
    assert.ok(!home.includes('test.MOV'));
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('planner reads approved renditions, never originals, and deduplicates grid uploads',async()=>{
  const root=await mkdtemp(join(tmpdir(),'wedding-media-'));
  const {catalog}=fixture();
  try {
    const local=new Set([...mediaPaths(catalog)].map(key=>key.replace(/^thumbs\//,'grid/')));
    for (const key of local) {
      const file=join(root,key);
      await mkdir(join(file,'..'),{recursive:true});
      await writeFile(file,'fixture');
    }
    const list=await listUploads(root,catalog);
    assert.equal(list.result.length,local.size);
    assert.deepEqual(list.result.find(x=>x.key==='grid/w0001.webp').aliases,[
      'thumbs/w0001.webp','grid/w0001.webp',
    ]);
    assert.ok(list.result.every(item=>!item.key.startsWith('Media/')));
    const csv=join(root,'test.csv');
    await writeFile(csv,'gallery_id,type,filename,telegram_url\nw0001,raw,test.NEF,https://t.me/c/123456/2\n');
    assert.equal(Object.keys(await telegramDownloads(catalog,csv))[0],'Media/RAW originals/test.NEF');
    await writeFile(csv,'gallery_id,type,filename,telegram_url\nw0001,raw,test.NEF,https://t.me/+INVITE\n');
    await assert.rejects(telegramDownloads(catalog,csv),/Invalid original link/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('SDK creates authenticated URLs for JSON, images and videos; uploader rejects wrong types',async()=>{
  sdk.config({cloud_name:'sandbox',api_key:'test',api_secret:'fixture-only',secure:true});
  for (const [kind,format] of [['raw','json'],['image','webp'],['video','mp4']]) {
    const id='gallery/release/'+(kind==='raw'?'catalog.json':'file');
    const fake={
      url:sdk.url.bind(sdk),
      uploader:{upload:async(file,opts)=>{
        assert.equal(opts.resource_type,kind);
        assert.equal(opts.overwrite,false);
        assert.equal(opts.type,'authenticated');
        return {public_id:id,version:1,type:'authenticated',resource_type:kind};
      }},
    };
    const link=await uploadVerified(fake,{file:'fixture',id,kind,format,cloud:'sandbox'});
    assert.equal(cloudinaryUrl(link,kind).cloud,'sandbox');
    assert.ok(link.endsWith('.'+format));
  }
  const wrong={
    url:sdk.url.bind(sdk),
    uploader:{upload:async()=>({public_id:'wrong',type:'upload'})},
  };
  await assert.rejects(uploadVerified(wrong,{file:'fixture',id:'expected',kind:'raw',cloud:'sandbox'}),/identity/);
});

test('montages join the catalog only when every size is present',()=>{
  const release=fixture();
  release.catalog.films=FILMS;
  assert.throws(()=>assertRelease(release,'sandbox'),/incomplete/);
  for (const film of FILMS) for (const key of Object.keys(filmFiles(film))) {
    release.assets[key]='https://res.cloudinary.com/sandbox/'+mediaType(key)+'/authenticated/s--signed--/v1/'+key;
  }
  assertRelease(release,'sandbox');
  const home=browserCatalog(release,true);
  assert.equal(home.films.length,FILMS.length);
  assert.ok(home.assetUrls['phones/film-shubhvivah.mp4']);
  release.catalog.films=[{...FILMS[0],play:'clips/other.mp4'}];
  assert.throws(()=>assertRelease(release,'sandbox'),/montage/);
});
