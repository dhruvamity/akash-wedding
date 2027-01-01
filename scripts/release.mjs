import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const MAX_CATALOG_BYTES = 5_000_000;
const MEDIA_PATH = /^(?:thumbs|grid|view|people|covers|clips|phones)\/[A-Za-z0-9._-]+\.(?:webp|jpg|mp4)$/i;
const FILE_PATH = /^Media\/(Photos|Videos|RAW originals)\/[^/\\]+\.(?:JPG|MOV|NEF|CR3)$/i;
const PRIVATE_POST = /^\/c\/\d+\/\d+(?:\/\d+)?$/;

export function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function atomicWrite(path, bytes, mode = 0o600) {
  await mkdir(dirname(path), {recursive:true});
  const temporary = path + '.next';
  await writeFile(temporary, bytes, {mode});
  await rename(temporary, path);
}

export async function readLocalGallery(path, variable) {
  const text = (await readFile(path, 'utf8')).trim();
  const prefix = 'window.' + variable + ' = ';
  if (!text.startsWith(prefix) || !text.endsWith(';')) throw new Error('Unexpected local gallery data.');
  return JSON.parse(text.slice(prefix.length,-1));
}

export function mediaPaths(catalog) {
  const keys = new Set(['covers/wedding.webp','covers/wedding-phone.webp']);
  const thumb = (name) => {
    if (typeof name !== 'string' || !name.startsWith('thumbs/')) throw new Error('Invalid thumbnail path.');
    keys.add(name);
    keys.add(name.replace(/^thumbs\//,'grid/'));
  };
  for (const item of catalog.items) {
    thumb(item.thumb);
    if (item.video) {
      if (!item.play?.startsWith('clips/')) throw new Error('A video preview is missing.');
      keys.add(item.play);
      keys.add(item.play.replace(/^clips\//,'phones/'));
    } else {
      keys.add(item.thumb.replace(/^thumbs\//,'view/'));
    }
  }
  for (const film of catalog.films || []) {
    thumb(film.thumb);
    keys.add(film.thumb.replace(/^thumbs\//,'view/'));
    keys.add(film.play);
    keys.add(film.play.replace(/^clips\//,'phones/'));
  }
  for (const event of catalog.events) thumb(event.cover);
  for (const person of catalog.people) {
    keys.add(person.cover);
    if (person.portrait) keys.add(person.portrait);
    else if (person.feature) thumb(person.feature);
  }
  for (const key of keys) {
    if (!MEDIA_PATH.test(key) || key.includes('..')) throw new Error('Unexpected preview path.');
  }
  return keys;
}

export function telegramLink(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.origin === 'https://t.me' && !url.username && !url.password &&
    PRIVATE_POST.test(url.pathname) && !url.search && !url.hash;
}

export function cloudinaryUrl(value, type) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Invalid Cloudinary delivery URL.'); }
  const match = /^\/([\w-]+)\/(image|video|raw)\/authenticated\/s--[\w-]+--\/(.+)$/.exec(url.pathname);
  if (url.origin !== 'https://res.cloudinary.com' || url.username || url.password ||
      url.search || url.hash || !match || match[2] !== type) {
    throw new Error('Expected a signed, authenticated Cloudinary ' + type + ' URL.');
  }
  return {url, cloud:match[1]};
}

export function mediaType(path) { return path.endsWith('.mp4') ? 'video' : 'image'; }

export function assertCatalog(catalog) {
  const entries = new Set(catalog.items.map(item=>item.id));
  const events = new Set(catalog.events.map(event=>event.id));
  const people = new Set(catalog.people.map(person=>person.id));
  if (!entries.size || entries.size !== catalog.items.length) throw new Error('Gallery IDs must be unique.');
  if (catalog.items.some(item=>!(/^w\d+$/.test(item.id)) || !events.has(item.event) ||
       !FILE_PATH.test(item.original) || (item.raw && !FILE_PATH.test(item.raw)) ||
       item.people.some(id=>!people.has(id))) ||
       catalog.people.some(p=>p.items.some(id=>!entries.has(id)) || (p.coverItem && !p.items.includes(p.coverItem)))) {
    throw new Error('The catalog has invalid references.');
  }
  if (catalog.photos + catalog.videos !== entries.size ||
      catalog.items.filter(item=>item.video).length !== catalog.videos) {
    throw new Error('Gallery counts do not match its files.');
  }
  if ((catalog.films || []).some(film=>!/^film-[a-z-]+$/.test(film.id) || film.video !== true || film.film !== true ||
      film.thumb !== `thumbs/${film.id}.webp` || film.play !== `clips/${film.id}.mp4` ||
      !(film.ratio > 0) || !(film.duration > 0) || !film.title || !film.marathi)) {
    throw new Error('A montage is described incorrectly.');
  }
  if ([...catalog.slideshow,...catalog.collage].some(id=>!entries.has(id))) {
    throw new Error('The highlights include an unknown item.');
  }
}

export function assertRelease(release, cloud) {
  if (release.schema !== 1) throw new Error('Unsupported catalog format.');
  assertCatalog(release.catalog);
  const allowedMedia = mediaPaths(release.catalog);
  if (Object.keys(release.assets).length !== allowedMedia.size) throw new Error('The preview inventory is incomplete.');
  for (const name of allowedMedia) {
    if (cloudinaryUrl(release.assets[name],mediaType(name)).cloud !== cloud) {
      throw new Error('A media URL belongs to a different Cloudinary account.');
    }
  }
  const originals = new Set(release.catalog.items.flatMap(item=>[item.original,item.raw]).filter(Boolean));
  for (const [file, link] of Object.entries(release.downloads)) {
    if (!originals.has(file) || !telegramLink(link)) throw new Error('The catalog has an invalid original link.');
  }
}

export async function fetchCatalog(value, expectedDigest, fetcher = fetch) {
  const {url,cloud} = cloudinaryUrl(value,'raw');
  if (!/^[a-f0-9]{64}$/.test(expectedDigest)) {
    throw new Error('Set the catalog SHA-256 printed by the storage publisher.');
  }
  const response = await fetcher(url, {redirect:'error', signal:AbortSignal.timeout(25_000)});
  if (!response.ok) throw new Error('Cloudinary did not deliver the signed catalog (HTTP ' + response.status + ').');
  const parts = [];
  let total = 0;
  if (!response.body) throw new Error('The catalog has no content.');
  for await (const part of response.body) {
    total += part.byteLength;
    if (total > MAX_CATALOG_BYTES) throw new Error('The catalog exceeds the release size limit.');
    parts.push(part);
  }
  const body = Buffer.concat(parts);
  if (digest(body) !== expectedDigest) throw new Error('The catalog did not match the published checksum.');
  const release = JSON.parse(body.toString('utf8'));
  assertRelease(release,cloud);
  return release;
}

const PUBLISHED_PEOPLE_NAMES = {
  p02:'Aakash',
  p06:'Shraddha',
  p07:'Aasha',
  p16:'Kavya',
  p17:'Pandit Samrat',
  p19:'Dhruv',
  p20:'Revati',
  p26:'Tejas',
  p27:'Durva',
  p28:'Sagar',
  p34:'Rajesh',
  p48:'Vijaya',
};

function publishedPeopleCatalog(catalog) {
  const peopleAliases = {...(catalog.peopleAliases || {}), p43:'p27'};
  const resolvePerson = id => {
    const seen = new Set();
    let current = id;
    while (peopleAliases[current] && !seen.has(current)) {
      seen.add(current);
      current = peopleAliases[current];
    }
    return current;
  };
  const items = catalog.items.map(item => ({
    ...item,
    people:[...new Set((item.people || []).map(resolvePerson))],
  }));
  const itemById = new Map(items.map(item => [item.id,item]));
  const peopleById = new Map();
  for (const person of catalog.people) {
    const id = resolvePerson(person.id);
    const existing = peopleById.get(id);
    if (existing) existing.items = [...new Set([...existing.items,...person.items])];
    else peopleById.set(id,{...person,id,items:[...person.items]});
  }
  const people = [...peopleById.values()].map(person => {
    person.items = [...new Set(person.items)];
    person.photos = person.items.filter(id => !itemById.get(id)?.video).length;
    person.videos = person.items.filter(id => itemById.get(id)?.video).length;
    person.name = PUBLISHED_PEOPLE_NAMES[person.id] || person.name;
    return person;
  });
  return {...catalog,items,people,peopleAliases};
}

export function browserCatalog(release, home = false) {
  const catalog = publishedPeopleCatalog(release.catalog);
  const highlights = new Set([...catalog.slideshow,...catalog.collage]);
  const scoped = home
    ? {...catalog,items:catalog.items.filter(item=>highlights.has(item.id)),people:[],peopleAliases:{}}
    : catalog;
  const paths = mediaPaths(scoped);
  // Large event covers need their detailed file on the first screen as well.
  if (home) for (const event of catalog.events) {
    const detail = event.cover.replace(/^thumbs\//,'view/');
    if (release.assets[detail]) paths.add(detail);
  }
  const files = scoped.items.flatMap(item=>[item.original,item.raw]).filter(Boolean);
  return {
    ...scoped,
    release:true,
    assetUrls:Object.fromEntries([...paths].map(name=>[name,release.assets[name]])),
    downloadLinks:Object.fromEntries(files.filter(path=>release.downloads[path]).map(path=>[path,release.downloads[path]])),
  };
}
