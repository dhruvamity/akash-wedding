// Adds the montages in films/web to the published catalog. The photos and clips already uploaded stay as they are.
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import { assertRelease, atomicWrite, digest, fetchCatalog, mediaType } from './release.mjs';
import { uploadVerified } from './storage.mjs';

const ROOT = fileURLToPath(new URL('../',import.meta.url));
const STATE = join(ROOT,'.local');
const NAMESPACE = 'motu-wedding';

export const FILMS = [
  {id:'film-shubhvivah',title:'The wedding film',marathi:'शुभविवाह',note:'From the antarpat to the last blessing',ratio:16/9,duration:85.5},
  {id:'film-laginghai',title:'The wedding rush',marathi:'लगीनघाई',note:'Family, akshata and dhol-tasha',ratio:9/16,duration:34.2},
  {id:'film-akash-pratiksha',title:'The two of them',marathi:'आकाश आणि प्रतिक्षा',note:'Portraits with shehnai',ratio:9/16,duration:37.5},
].map(film=>({...film,film:true,video:true,thumb:`thumbs/${film.id}.webp`,play:`clips/${film.id}.mp4`}));

// Local file for each path the gallery asks for.
export const filmFiles = film => ({
  [`clips/${film.id}.mp4`]:`${film.id}.mp4`,
  [`phones/${film.id}.mp4`]:`${film.id}-phone.mp4`,
  [`view/${film.id}.webp`]:`${film.id}.webp`,
  [`grid/${film.id}.webp`]:`${film.id}-small.webp`,
  [`thumbs/${film.id}.webp`]:`${film.id}-small.webp`,
});

async function main() {
  const send = process.argv.includes('--publish');
  const {GALLERY_CATALOG_URL:url,GALLERY_CATALOG_SHA256:sha} = process.env;
  if (!url || !sha) throw new Error('Load .local/vercel-production.env first.');
  const release = await fetchCatalog(url,sha);
  const jobs = FILMS.flatMap(film=>Object.entries(filmFiles(film)));
  let bytes = 0;
  for (const name of new Set(jobs.map(([,name])=>name))) bytes += (await stat(join(ROOT,'films/web',name))).size;
  console.log(`${FILMS.length} montages, ${(bytes/1e6).toFixed(1)} MB.`);
  if (!send) return console.log('Dry run completed. Nothing was uploaded.');

  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const credentials = {cloud_name:cloud,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET};
  if (Object.values(credentials).some(value=>!value)) throw new Error('Set Cloudinary credentials in .env.local before uploading.');
  cloudinary.config({...credentials,secure:true,upload_prefix:'https://api.cloudinary.com'});
  const sent = new Map();
  for (const [key,name] of jobs) {
    const file = join(ROOT,'films/web',name), kind = mediaType(key);
    if (!sent.has(name)) sent.set(name,await uploadVerified(cloudinary,{
      file,kind,cloud,format:extname(name).slice(1),
      id:`${NAMESPACE}/previews/${kind}/${digest(await readFile(file)).slice(0,32)}`,
    }));
    release.assets[key] = sent.get(name);
  }
  release.catalog.films = FILMS;
  assertRelease(release,cloud);
  const body = Buffer.from(JSON.stringify(release)), sha256 = digest(body);
  const temporary = await mkdtemp(join(STATE,'catalog-'));
  try {
    const file = join(temporary,'catalog.json');
    await writeFile(file,body,{mode:0o600});
    const next = await uploadVerified(cloudinary,{file,cloud,kind:'raw',id:`${NAMESPACE}/catalogs/${sha256.slice(0,32)}.json`});
    await fetchCatalog(next,sha256);
    // Keep the former pair so the site can be rolled back.
    await atomicWrite(join(STATE,`vercel-production.before-films-${sha.slice(0,8)}.env`),`GALLERY_CATALOG_URL=${url}\nGALLERY_CATALOG_SHA256=${sha}\n`);
    await atomicWrite(join(STATE,'vercel-production.env'),`GALLERY_CATALOG_URL=${next}\nGALLERY_CATALOG_SHA256=${sha256}\n`);
    console.log('Montages published. Copy the two values in .local/vercel-production.env to Vercel Production, then redeploy.');
  } finally {
    await rm(temporary,{recursive:true,force:true});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch(error=>{ console.error(error.message); process.exitCode = 1; });
}
