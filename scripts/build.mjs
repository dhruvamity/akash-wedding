import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserCatalog, fetchCatalog } from './release.mjs';

const ROOT = fileURLToPath(new URL('../',import.meta.url));
const pendingPage = `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>Montu’s Wedding</title>
<link rel="stylesheet" href="holding.css">
<main><h1>Montu’s Wedding</h1><p>The gallery is being prepared.</p></main>
</html>\n`;

const browserScript = (name,value) =>
  'window.' + name + ' = ' + JSON.stringify(value).replaceAll('<','\\u003c') + ';\n';
const htmlAttribute = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;');

export async function renderSite(release, root = ROOT) {
  const stage = await mkdtemp(join(root,'.dist-'));
  try {
    if (!release) {
      await writeFile(join(stage,'index.html'),pendingPage);
      await writeFile(join(stage,'holding.css'),
        'html{background:#fbf7f0;color:#4e2029}body{font:16px/1.5 system-ui;display:grid;min-height:90vh;place-items:center}main{padding:24px;text-align:center}h1{font:clamp(40px,8vw,70px)/1 Georgia,serif;margin:0}p{color:#745f54}');
    } else {
      const src = join(root,'src');
      for (const name of ['gallery.js','motion.js','gallery.css','fonts']) {
        await cp(join(src,name),join(stage,name),{recursive:true});
      }
      const catalog = browserCatalog(release);
      const home = browserCatalog(release,true);
      const markup = (await readFile(join(src,'index.html'),'utf8'))
        .replace('<link rel="stylesheet"', '<link rel="preconnect" href="https://res.cloudinary.com">\n  <link rel="stylesheet"')
        .replace('srcset="covers/wedding-phone.webp"', 'srcset="' + htmlAttribute(home.assetUrls['covers/wedding-phone.webp']) + '"')
        .replace('src="covers/wedding.webp"', 'src="' + htmlAttribute(home.assetUrls['covers/wedding.webp']) + '"')
        .replace('<meta name="theme-color"', '<meta name="robots" content="noindex,nofollow,noarchive">\n  <meta name="theme-color"')
        .replace('Enable JavaScript to browse the gallery. The original files are in the Media folder.', 'Enable JavaScript to browse the wedding gallery.');
      await Promise.all([
        writeFile(join(stage,'index.html'),markup),
        writeFile(join(stage,'home.js'),browserScript('WEDDING_HOME',home)),
        writeFile(join(stage,'collection.js'),browserScript('WEDDING',catalog)),
      ]);
    }
    await rm(join(root,'dist'),{recursive:true,force:true});
    await rename(stage,join(root,'dist'));
  } finally {
    await rm(stage,{recursive:true,force:true});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {GALLERY_CATALOG_URL:url,GALLERY_CATALOG_SHA256:sha} = process.env;
  if (Boolean(url) !== Boolean(sha)) throw new Error('Set both Vercel catalog variables together.');
  const release = url ? await fetchCatalog(url,sha) : null;
  await renderSite(release);
  console.log(release ? 'Verified the private catalog and built the gallery.' : 'Built the media-free holding page.');
}
