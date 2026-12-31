import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { v2 as cloudinary } from 'cloudinary';
import { parse } from 'csv-parse/sync';
import {
  assertCatalog, assertRelease, atomicWrite, cloudinaryUrl, digest, fetchCatalog,
  mediaPaths, mediaType, readLocalGallery, telegramLink,
} from './release.mjs';

const ROOT = fileURLToPath(new URL('../',import.meta.url));
const STATE = join(ROOT,'.local');
const UPLOAD_LIMIT = 600_000_000;
const BATCH = 6;

export async function listUploads(directory, catalog) {
  const root = await realpath(directory);
  const grouped = new Map();
  for (const key of mediaPaths(catalog)) {
    const source = key.replace(/^thumbs\//,'grid/');
    if (!grouped.has(source)) grouped.set(source,[]);
    grouped.get(source).push(key);
  }
  const result = [];
  let bytes = 0;
  for (const [key, aliases] of grouped) {
    const file = await realpath(join(root,key));
    if (!file.startsWith(root+sep)) throw new Error('Media is outside the chosen gallery folder.');
    const info = await stat(file);
    const kind = mediaType(key);
    if (!info.isFile() || !info.size || info.size > (kind==='video' ? 100_000_000 : 10_000_000)) {
      throw new Error('Preview is missing or exceeds Cloudinary Free file limits: ' + key);
    }
    bytes += info.size;
    result.push({kind,key,file,aliases,size:info.size});
  }
  if (bytes > UPLOAD_LIMIT) throw new Error('Preview storage exceeds the 600 MB release budget.');
  return {result,bytes};
}

export async function telegramDownloads(catalog,path) {
  if (!path) return {};
  const table = parse(await readFile(path,'utf8'),{columns:true,bom:true,skip_empty_lines:true});
  const items = new Map(catalog.items.map(item=>[item.id,item]));
  const links = {};
  for (const row of table) {
    const url = row.telegram_url?.trim();
    if (!url) continue;
    const item = items.get(row.gallery_id);
    const key = row.type === 'original' ? item?.original : row.type === 'raw' ? item?.raw : null;
    if (!key || basename(key)!==row.filename || !telegramLink(url) || (links[key] && links[key]!==url)) {
      throw new Error('Invalid original link for ' + row.gallery_id + '.');
    }
    links[key] = url;
  }
  return links;
}

function template(catalog) {
  const lines = ['gallery_id,type,filename,telegram_url'];
  for (const item of catalog.items) {
    lines.push(item.id+',original,'+JSON.stringify(basename(item.original))+',');
    if (item.raw) lines.push(item.id+',raw,'+JSON.stringify(basename(item.raw))+',');
  }
  return lines.join('\n')+'\n';
}

async function journal(path, cloud) {
  try {
    const saved = (await readFile(path,'utf8')).trim().split('\n').filter(Boolean);
    return new Map(saved.flatMap(line=>{
      try {
        const record = JSON.parse(line);
        if (cloudinaryUrl(record.url,record.kind).cloud === cloud) return [[record.id,record.url]];
      } catch {}
      return [];
    }));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return new Map();
  }
}

export async function uploadVerified(sdk,{file,id,kind,format,cloud}){
  let response;
  for (let attempt=0;attempt<5;attempt++) {
    try {
      response = await sdk.uploader.upload(file,{
        public_id:id, resource_type:kind, type:'authenticated', overwrite:false,
        use_filename:false, unique_filename:false, timeout:120_000,
      });
      break;
    } catch (error) {
      const status = Number(error.http_code);
      const retryable = [408,420,429].includes(status) || status>=500 ||
        ['ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN'].includes(error.code);
      if (!retryable || attempt===4) throw new Error(`Cloudinary upload stopped (HTTP ${status || 'unavailable'}). Resume using the same command.`);
      await pause(1200 * 2**attempt);
    }
  }
  if (response?.public_id !== id ||
      (response.type && response.type !== 'authenticated') ||
      (response.resource_type && response.resource_type !== kind)) {
    throw new Error('Cloudinary returned an unexpected asset identity.');
  }
  const url = sdk.url(id,{
    secure:true, sign_url:true, urlAnalytics:false, type:'authenticated', resource_type:kind,
    ...(response.version ? {version:response.version} : {}),
    ...(kind !== 'raw' ? {format} : {}),
  });
  if (cloudinaryUrl(url,kind).cloud !== cloud) throw new Error('Cloudinary returned an unexpected account.');
  return url;
}

async function mediaCanary(signed) {
  const anonymous = new URL(signed);
  anonymous.pathname=anonymous.pathname.replace(/\/s--[\w-]+--(?=\/)/,'');
  const unsigned = await fetch(anonymous,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(20_000)});
  if (unsigned.ok) throw new Error('Unsigned media is reachable. Check Cloudinary delivery settings before publishing.');
  const permitted = await fetch(signed,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(20_000)});
  if (!permitted.ok) throw new Error('A signed preview did not load (HTTP ' + permitted.status + ').');
}

async function publish(catalog, plan, downloads, options) {
  const credentials = {
    cloud_name:process.env.CLOUDINARY_CLOUD_NAME,
    api_key:process.env.CLOUDINARY_API_KEY,
    api_secret:process.env.CLOUDINARY_API_SECRET,
  };
  if (Object.values(credentials).some(value=>!value) || !/^[\w-]+$/.test(credentials.cloud_name)) {
    throw new Error('Set Cloudinary credentials in .env.local before uploading.');
  }
  const cloud = credentials.cloud_name;
  const sdk = cloudinary;
  sdk.config({...credentials,secure:true,upload_prefix:'https://api.cloudinary.com'});
  const namespace = options.namespace;
  if (!/^[a-z0-9-]{3,64}$/.test(namespace)) throw new Error('Use a lowercase Cloudinary namespace with 3–64 letters, numbers or hyphens.');
  const log = join(STATE, cloud+'-'+namespace+'-uploads.jsonl');
  const lock = join(STATE,cloud+'-'+namespace+'.lock');
  try { await mkdir(lock); } catch(error) {
    if (error.code === 'EEXIST') throw new Error('A publisher is already running. Remove its empty lock directory only if it was interrupted.');
    throw error;
  }
  try {
    const complete = await journal(log,cloud);
    const assets = {};
    const source = plan.result;
    const samples = [source.find(x=>x.kind==='image'),source.find(x=>x.kind==='video')].filter(Boolean);
    const jobs = options.pilot ? samples : source;
    let current = 0;
    let journalQueue = Promise.resolve();
    const writeRecord = record => {
      journalQueue = journalQueue.then(()=>appendFile(log,JSON.stringify(record)+'\n',{mode:0o600}));
      return journalQueue;
    };
    const completed = new Map();
    async function save(asset) {
      const hash = digest(await readFile(asset.file));
      const format = extname(asset.key).slice(1);
      const id = namespace+'/previews/'+asset.kind+'/'+hash.slice(0,32);
      const url = complete.get(id) || await uploadVerified(sdk,{...asset,id,format,cloud});
      if (!complete.has(id)) {
        await writeRecord({id,kind:asset.kind,url});
        complete.set(id,url);
      }
      for (const key of asset.aliases) assets[key]=url;
      completed.set(asset.key,url);
    }
    for (const asset of samples) {
      await save(asset);
      await mediaCanary(completed.get(asset.key));
    }
    if (options.pilot) {
      console.log(`Pilot passed for ${jobs.length} assets. Signed URLs worked and unsigned URLs were denied.`);
      return;
    }
    const remaining = jobs.filter(asset=>!completed.has(asset.key));
    let stopped;
    const workers = Array.from({length:BATCH},async()=>{
      while (!stopped && current<remaining.length) {
        try {
          await save(remaining[current++]);
          if (completed.size%250===0) console.log(`${completed.size}/${jobs.length} previews uploaded or reused.`);
        } catch (error) { stopped ||= error; }
      }
    });
    await Promise.all(workers);
    if (stopped) throw stopped;
    const payload = {
      schema:1,catalog,
      assets:Object.fromEntries(Object.entries(assets).sort(([a],[b])=>a.localeCompare(b))),
      downloads,
    };
    assertRelease(payload,cloud);
    const bytes = Buffer.from(JSON.stringify(payload));
    const sha256 = digest(bytes);
    const id = namespace+'/catalogs/'+sha256.slice(0,32)+'.json';
    const temporary = await mkdtemp(join(STATE,'catalog-'));
    try {
      const file = join(temporary,'catalog.json');
      await writeFile(file,bytes,{mode:0o600});
      const url = await uploadVerified(sdk,{file,id,kind:'raw',cloud});
      await fetchCatalog(url,sha256);
      await atomicWrite(join(STATE,'vercel-production.env'),
        'GALLERY_CATALOG_URL='+url+'\nGALLERY_CATALOG_SHA256='+sha256+'\n');
      console.log(`${jobs.length} previews and ${Object.keys(downloads).length} download links verified.`);
      console.log('Add the two values in .local/vercel-production.env to Vercel Production.');
    } finally {
      await rm(temporary,{recursive:true,force:true});
    }
  } finally {
    await rm(lock,{recursive:true,force:true});
  }
}

async function main() {
  const {values: options} = parseArgs({options:{
    gallery:{type:'string'},downloads:{type:'string'},
    namespace:{type:'string',default:'motu-wedding'},
    publish:{type:'boolean'},pilot:{type:'boolean'},help:{type:'boolean'},
  }});
  if (options.help) {
    console.log('npm run storage -- --gallery <SSD gallery folder> [--downloads <CSV>] [--pilot | --publish]');
    return;
  }
  if (!options.gallery || (options.publish && options.pilot)) throw new Error('Provide a gallery folder and at most one upload mode.');
  const source = await realpath(resolve(options.gallery));
  const catalog = await readLocalGallery(join(source,'collection.js'),'WEDDING');
  assertCatalog(catalog);
  if (catalog.items.some(item=>!item.date?.startsWith('2026-12-27'))) {
    throw new Error('The catalog contains media from outside the approved 27 December wedding.');
  }
  const plan = await listUploads(source,catalog);
  const downloads = await telegramDownloads(catalog,options.downloads);
  await mkdir(STATE,{recursive:true});
  const csv = join(STATE,'telegram-links.csv');
  try { await writeFile(csv,template(catalog),{mode:0o600,flag:'wx'}); }
  catch(error) { if (error.code !== 'EEXIST') throw error; }
  console.log(`${plan.result.length} optimized files (${(plan.bytes/1e6).toFixed(1)} MB), ${Object.keys(downloads).length} Telegram links.`);
  if (!options.publish && !options.pilot) {
    console.log('Dry run completed. No cloud requests made. Telegram template: .local/telegram-links.csv');
    return;
  }
  await publish(catalog,plan,downloads,options);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch(error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
