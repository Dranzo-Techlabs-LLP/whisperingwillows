# Whispering Willows website

A single-page website for Whispering Willows, a small estate stay at Cheenakolly near Mudumalai, in the Nilgiris. It is plain HTML, CSS and JavaScript, with no build server or database, so it runs on any ordinary web host.

## What is in `site/`

| Path | What it is |
| --- | --- |
| `index.html` | The live page. **Generated**: do not edit it directly. |
| `credits.html` | Credits and licences for the wildlife photos and 3D models. Not linked from the site or deployed at present (see Credits below). |
| `whispering-willows.html` | The source of the page. Edit this one. |
| `wild3d.module.js` | The 3D elephant-herd scene (three.js). It is copied into the page by the build step. |
| `build_index.py` | Builds `index.html` from the two files above. |
| `make_deploy_zip.py` | Builds `index.html`, then packs the files the live site needs into `dist/whispering-willows-site.zip`. |
| `.htaccess` | Web-server settings for cPanel hosting: HTTPS redirect, file types for the 3D models, compression, caching. |
| `_headers`, `.assetsignore` | Settings for Cloudflare hosting: caching, and which files stay private. |
| `img/` | Photos, logos, the wildlife photos (`img/wild/`) and the still frames of the herd scene (`img/3d/`). |
| `models/` | 3D models and lighting for the herd scene. |

## Making changes

1. Edit `site/whispering-willows.html` (page and styles) or `site/wild3d.module.js` (the 3D herd).
2. Rebuild the live page: `python site/build_index.py`
3. Check it locally: run `python -m http.server 8765` inside `site/`, then open http://localhost:8765/index.html

Python 3 is the only tool you need. three.js loads from the jsDelivr CDN.

## Hosting on Cloudflare

The site runs as a Cloudflare Worker that only serves static files, which is free. `wrangler.jsonc` points it at `site/`, `site/.assetsignore` keeps development files private, and `site/_headers` sets caching. After setup, every push to the connected branch updates the site.

### 1. Put the site online (a test address, nothing existing changes)

1. Sign in at https://dash.cloudflare.com/ (create a free account if needed).
2. Go to **Workers & Pages → Create application → GitHub** and authorise Cloudflare. Adding its GitHub app to Dranzo-Techlabs-LLP needs an owner of that organisation. Give it access to the `whisperingwillows` repository only.
3. Select `whisperingwillows` and check these settings:
   - Project name: `whisperingwillows` (must match `wrangler.jsonc`)
   - Production branch: `website-rebuild`
   - Build command: leave empty
   - Deploy command: `npx wrangler deploy`
   - Root directory: leave as `/`
4. Click **Save and Deploy**, then open the `workers.dev` address it gives you and check the site.

### 2. Move whisperingwillows.in (email is on the same domain, so follow the order)

As of December 2026 the domain's DNS is at `ns29/ns30.myowndns.info`, and the website **and the email** share one server (162.55.6.21). Cloudflare needs to take over DNS, so every email record must be copied first or email stops.

1. In cPanel's **Zone Editor**, save a copy of every DNS record.
2. If DNSSEC is on at the registrar, turn it off.
3. In Cloudflare choose **Domains → Onboard a domain**, enter `whisperingwillows.in` and pick the Free plan. Cloudflare imports the records it can find.
4. Compare with your copy and add anything missing. At least these must be there:

   | Type | Name | Value | Proxy |
   | --- | --- | --- | --- |
   | MX | `whisperingwillows.in` | `mail.whisperingwillows.in` | n/a |
   | A | `mail` | `162.55.6.21` | **DNS only (grey cloud)** |
   | A | `ftp` | `162.55.6.21` | **DNS only (grey cloud)** |
   | TXT | `whisperingwillows.in` | the `v=spf1 ...` record | n/a |
   | TXT | any `_domainkey` or `_dmarc` names | as in cPanel | n/a |

   Cloudflare turns the proxy (orange cloud) on by default, and a proxied mail record breaks email.
5. At the domain registrar, replace the nameservers with the two Cloudflare shows. Wait until the domain says **Active** (up to 24 hours). The old website keeps working meanwhile.
6. **Send and receive a test email.** Continue only once it works.
7. Open the Worker, then **Settings → Domains & Routes → Add → Custom Domain**. Add `whisperingwillows.in`, then `www.whisperingwillows.in`. If Cloudflare says a record already exists, delete only the old website `A`/`AAAA`/`CNAME` record for that exact name. Never delete a mail record.
8. Under **SSL/TLS → Edge Certificates**, turn on **Always Use HTTPS**.
9. Check both addresses, test email again, and **keep the old hosting plan running: the email lives there.**

## Hosting on cPanel

### 1. Build the upload file

```
python site/make_deploy_zip.py
```

This creates `dist/whispering-willows-site.zip`, which holds `index.html`, `.htaccess`, `img/` and `models/` (about 11 MB).

### 2. Back up the current site

The domain may still be running the old WordPress site. Before replacing it:

1. In cPanel, open **Files → Backup** (or **Backup Wizard**) and download a **Home Directory** backup and a **MySQL database** backup.
2. Alternatively, in **File Manager**, select everything in `public_html`, choose **Compress**, and download the zip.

### 3. Clear the web root

1. Open **File Manager** and go to `public_html`, or to the add-on domain's folder if the site lives on an add-on domain.
2. Turn on **Settings → Show Hidden Files (dotfiles)**.
3. Move the old site out of the way. Create a folder such as `old-wordpress-2026` **outside** `public_html` (in your home folder) and move the old files into it, or delete them once the backup is safe.

   At minimum, `index.php` and the old `.htaccess` must go. Otherwise WordPress keeps answering requests.

### 4. Upload and extract

1. In `public_html`, click **Upload** and choose `dist/whispering-willows-site.zip`.
2. Back in File Manager, right-click the zip and choose **Extract**, extracting into `public_html`.
3. Check that `public_html` now contains `index.html`, `.htaccess`, `img/` and `models/` directly, **not** inside an extra sub-folder.
4. Delete the zip from `public_html`.

### 5. Turn on HTTPS

1. Open **Security → SSL/TLS Status**, select the domain and click **Run AutoSSL**. Wait until the certificate shows as valid.
2. The `.htaccess` file then redirects every `http://` visit to `https://`.

   If the site shows a "too many redirects" error before the certificate exists, temporarily put `#` in front of the three `Rewrite...` lines in `.htaccess`.

### 6. Check the live site

- Open `https://whisperingwillows.in/` in a private window. The hero photo, room photos and wildlife photos should load, and the elephant herd should start moving as you scroll to it.
- Open the browser's developer tools (F12) → **Console**. There should be no red errors. **Network** should show `models/elephant.glb` loading with status 200.
- On a phone, check that the WhatsApp button works.
- Share the link in WhatsApp, or test it at https://www.opengraph.xyz/, to see the preview image.

### Updating the site later

Edit, run `python site/make_deploy_zip.py`, then upload and extract the new zip over the old files. Choose "overwrite" when asked.

To deploy from Git instead, use cPanel's **Git™ Version Control**:

1. Clone this repository into a folder **outside** `public_html`.
2. The included `.cpanel.yml` copies `site/index.html`, `site/.htaccess`, `site/img` and `site/models` into `~/public_html/`. Edit the path if the site lives in an add-on domain's folder.
3. Use **Pull or Deploy → Deploy HEAD Commit** to publish.

## Before going live: please confirm

These details came from the old site or were inferred, and the owners should confirm them:

- room rates, meal plans and check-in/check-out times
- whether the Luxury Tent has an ensuite bathroom
- free parking, and the wording about safari help
- the business address, map location and price range in the structured data at the top of `whispering-willows.html`

Original high-resolution photos would also look better than the current ones, which were upscaled from small web copies.

## Credits

Wildlife photographs (CC BY-SA 4.0 / CC BY 2.0, via Wikimedia Commons), 3D models (CC BY 4.0) and Poly Haven assets (CC0) are listed with licence links in `site/credits.html`. At the owners' request that page is not linked from the site. Their licences (CC BY / CC BY-SA) require visible credit to the creators, so before launch either link the page again (add it to the deploy zip and `.cpanel.yml`) or replace those photos and models with ones you own.
