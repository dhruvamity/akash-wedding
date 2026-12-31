# Montu’s Wedding · GitHub and Vercel

**GitHub contains only this source project.** Vercel Hobby builds and serves the website. Cloudinary Free serves the optimized media. A private Telegram channel holds the downloadable originals. The SSD remains the master collection.

Use **People → Export saved names** in the SSD gallery, then **Import saved names** in your hosted gallery to bring your labels to that browser. Duplicate albums map old IDs to the remaining album.

The redesigned SSD gallery includes 129 curated People albums, two featured portraits and a locally hosted Tiro Devanagari Marathi font. The script uploads the new portraits from the SSD with the other approved preview assets.

The prepared SSD inventory has 1,920 display photos, 18 videos, and 445 RAW originals. The storage dry run found **4,027 optimized assets (386.5 MB)** for Cloudinary and **2,383 original downloads (30.89 GB)** for Telegram. The unrelated wedding is absent from both publishing plans. Optimized previews, account secrets, face embeddings, Telegram sessions, and the gallery catalog stay out of Git.

## 1. Connect GitHub and protect Vercel

1. Create a **private repository owned by your personal GitHub account**, then push this project. On Hobby, Vercel cannot deploy from a private GitHub organization repo. Connect the same personal GitHub identity to your Hobby project. [Vercel Git requirements](https://vercel.com/docs/git)
2. Import that repository into Vercel. The included `vercel.json` runs `npm run build` and serves `dist`. The first deployment builds a generic page without photos because it has no catalog settings.
3. Under **Settings → Deployment Protection**, turn on **Vercel Authentication → All Deployments** before setting the real catalog variables. Use the protected URL to verify you can sign in. Leave permanent deployment-protection exceptions disabled. [Vercel protection](https://vercel.com/docs/deployment-protection)

On Vercel Hobby, you can create one Shareable Link per account. Create it for the final production deployment and give it to guests who should open the gallery without a Vercel account. Anyone with that link can forward it. If the gallery should instead open to anyone with its normal `vercel.app` address, leave production unprotected and use Standard Protection for previews. `noindex` keeps search engines from indexing the page; it does not restrict visitors. Password Protection is not available on Hobby. [Shareable Link limits](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/sharable-links) · [Protection methods and pricing](https://vercel.com/docs/deployment-protection)

## 2. Connect original downloads

This tier is optional for launching the viewing gallery. A missing mapping hides the original-download button for that item. Use an empty dedicated **private broadcast channel** that you administer. Guests need channel membership. Uploads are sent as documents so the camera originals retain their bytes. The website never calls Telegram for viewing photos or videos.

### Bulk upload and generate links

Create a dedicated bot in [BotFather](https://t.me/BotFather) and give it permission to post in the private wedding channel only. Copy a private message link from that channel. The uploader uses only `sendDocument` and its response. It does not fetch messages, updates, chat lists, or channel history. It needs Python 3.11+ and no external Python libraries.

Set `TELEGRAM_BOT_TOKEN` in your local environment. Keep the token out of source files, GitHub, Vercel and chat.

```sh
export GALLERY_SSD="/Volumes/Dhruv's SSD/Motu Wedding Gallery"

# Count the planned uploads with no Telegram connection.
python3 scripts/telegram-originals.py --gallery "$GALLERY_SSD"

# Upload and verify one document.
python3 scripts/telegram-originals.py --gallery "$GALLERY_SSD" \
  --channel-message 'https://t.me/c/CHANNEL_ID/MESSAGE_ID' --send --limit 1
```

Confirm the document downloads from a guest Telegram account. Then rerun without `--limit 1`. The script checks the size of every acknowledged document, saves its private link and local fingerprint, and exports `.local/telegram-originals.csv`. The same command resumes from confirmed receipts. If a request's outcome is unknown, the script stops to avoid duplicates. The channel owner can match the pending fingerprint against their own view of the wedding channel before rebuilding the receipt. Bulk transfer may take several hours.

Three wedding videos exceed the hosted Bot API's 50 MB upload limit. Upload those three from the free Telegram app as documents, then add their private links to the generated CSV. A Telegram Bot API server running locally in `--local` mode can also send all three. Set `TELEGRAM_BOT_API_BASE=http://127.0.0.1:8081` for that option. All originals are below Telegram's ordinary 2 GB per-file limit. [Bot API limits](https://core.telegram.org/bots/features/#local-bot-api) · [Private message links](https://core.telegram.org/api/links)

If you already have a Telegram session from another local project, install `telethon==1.44.0` and use `--session-env /path/to/local/.env --channel-invite 'https://t.me/+YOUR_PRIVATE_INVITE'` in place of `--channel-message`. This requires an existing session for an administrator of that channel. The script decodes the authorized destination from that single invite, disables updates, and sends documents up to 2 GB without reading any history or joining chats.

To refresh an expired user session, run `python3 scripts/telegram-login.py --api-env /path/to/local/.env` in your own Terminal. The code and any two-step password stay in Terminal. Use the generated `.local/telegram-session.env` with the uploader.

If you already uploaded originals, skip the script. Fill the private post links into `.local/telegram-links.csv`, which the Cloudinary dry run creates. Either CSV works in the next step.

## 3. Publish the optimized media and catalog to Cloudinary

Use a **Cloudinary Free** account. Copy `.env.example` to the gitignored `.env.local` and fill in the three Cloudinary credentials from the account's API keys. Node 22 is the target runtime. Only this local publisher needs the API secret.

```sh
npm ci
npm test

# Dry run. Counts assets and prepares the optional Telegram link template.
npm run storage -- --gallery "$GALLERY_SSD"

# Upload one image and one clip. Check signed delivery and deny unsigned access.
npm run storage -- --gallery "$GALLERY_SSD" --pilot

# Upload all previews and write the release settings.
npm run storage -- --gallery "$GALLERY_SSD" --publish \
  --downloads .local/telegram-originals.csv
```

Omit `--downloads` to publish the browsing gallery before Telegram is ready. Use `.local/telegram-links.csv` if you filled the template by hand. Rerun the publisher after adding links. It reuses successfully uploaded assets rather than re-uploading 386.5 MB.

The publisher scans an allowlist, uses the file's content checksum for its Cloudinary ID, uploads with the authenticated delivery type, and limits concurrency to six. It persists successful uploads locally, retries temporary provider errors, and refuses to publish an incomplete catalog. The release is uploaded as a separate authenticated JSON object, fetched back, and checksum-verified. [Cloudinary authenticated uploads](https://cloudinary.com/documentation/upload_images) · [Signed delivery](https://cloudinary.com/documentation/delivery_url_signatures)

### Add the montages

Three montages live in the gitignored `films/` folder: full-size copies for sharing, and web copies with posters in `films/web/`. After the catalog above is published, add them to it:

```sh
# Dry run, then upload and write new release settings.
npm run films
npm run films -- --publish
```

Run it again after any later `npm run storage -- --publish`, which writes a catalog without montages. The former settings are kept in `.local/` for rolling back.

Montage sound uses public-domain (CC0) recordings from Freesound: [Hindu wedding shehnai](https://freesound.org/s/395024/), [Dhol Tasha in Thane](https://freesound.org/s/712285/), [tanpura](https://freesound.org/s/619263/), [ghungroo](https://freesound.org/s/700521/), [conch](https://freesound.org/s/78974/) and [temple bells](https://freesound.org/s/271627/), plus sound from the wedding's own clips.

The Amita and Yatra One files in `src/fonts/` hold only the Marathi letters the site uses, and their Marathi joining rules were repaired. New Marathi text in those fonts needs them trimmed again from the originals.

## 4. Publish the protected gallery through Git

After the photos and clips are ready, copy the two values from `.local/vercel-production.env` into Vercel **Production** environment variables. Treat the signed catalog URL as sensitive.

| Variable | Purpose |
|---|---|
| `GALLERY_CATALOG_URL` | Signed Cloudinary URL for the assembled catalog |
| `GALLERY_CATALOG_SHA256` | Exact revision checksum the Vercel build verifies |

Redeploy from Git. The build fetches and validates the catalog, generates a small first-screen index and a deferred full index, and deploys only HTML, CSS, JavaScript, fonts and the two indexes. Guests load images and video directly from Cloudinary. No Cloudinary upload credentials go to Vercel or the browser. [Vercel environment variables](https://vercel.com/docs/environment-variables)

## Operate the gallery

- Before inviting guests, use a signed-out tab to confirm the protected site redirects to sign-in. Confirm the invitation link works, unsigned images fail, mobile video plays and seeks, and a Telegram member can download a document. Test with iPhone Safari and Android Chrome on cellular. The current browser tests used local phone profiles. They do not cover the hosted connection or either physical device.
- Cloudinary Free includes **25 shared usage credits** for storage, transformations, and CDN delivery. Pre-rendered media keeps processing spend low. Track aggregate usage in Cloudinary, with review points at 15 and 20 credits. Keep Vercel on Hobby and both services off paid upgrades. [Cloudinary free pricing](https://cloudinary.com/pricing) · [Cloudinary credit accounting](https://cloudinary.com/documentation/billing_and_plans) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)
- Cloudinary's signed delivery links can be forwarded, just as Vercel Shareable Links can. They do not expire per guest on this setup. Telegram channel membership controls access to the original posts. If you need per-guest access revocation for previews, use a different media access design before publishing. [Cloudinary media access control](https://cloudinary.com/documentation/control_access_to_media)
- Keep the previous two Vercel catalog variables in a private record. Roll back by redeploying a prior protected deployment or restoring the prior URL/checksum pair and rebuilding. Retire old Cloudinary assets only after confirming no active protected deployment references them.
