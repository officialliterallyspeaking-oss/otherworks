# A New Spark · couples dinner photo gallery

A mobile-first photo gallery for **A New Spark**, the couples dinner held on **28 November 2026 at RCCG City of Grace Youth Church, Lokongoma, Lokoja**. Guests open it from a WhatsApp link, browse every photo, or find their own couple and see only their photos.

Everything in this folder is a plain static website: no databases, no accounts, no build step. It can be hosted for free on Netlify, Vercel or GitHub Pages.

The home page has, in order: the hero, a scrolling date ribbon, a four-card feature grid, **The Couples** (search field + a row of couple cards — they swipe sideways on a phone), **All Photos** (every photo, 24 at a time with a *Load more* button), **The Evening**, a contact band and the footer. Links to `#/all` and `#/couples` still work; they scroll to those sections.

### Look and feel

The design is called **"Ember Editorial"**: a magazine-style layout over dark cinematic photography, built from these ideas.

| Idea | Where you see it |
| --- | --- |
| Editorial / magazine layout | Indexed sections, hairline rules, italic serif accents, numbered couple cards |
| Aurora + mesh gradients | Slowly drifting wine-and-gold light behind the hero, evening band and couple pages |
| Liquid glass (glassmorphism) | The header bar when you scroll, the quote card, the lightbox, mobile menu |
| Bento grid | The four feature cards, and the evening photo mosaic |
| Motion-first micro-interactions | Masked hero headline, rising embers, tilt-and-sheen couple cards, gold scroll-progress line, hover shine on buttons, photo zoom in the lightbox |
| Kinetic typography | The endless date ribbon under the hero |

Motion is decorative only: everything works with CSS animations switched off, and **`prefers-reduced-motion`** disables the embers, drifting gradients, tilt and reveals. The palette stays the wine / gold / cream set from the brief, with Playfair Display, Allura and Inter.

```
a-new-spark/
├── index.html            The public gallery (home, All Photos, Couples, couple pages, lightbox)
├── 404.html              "Page not found" page
├── photos.json           THE DATA FILE: the couples and which photos belong to each (made by the admin tool)
├── photos/               Full-size photos shown in the lightbox (one file per photo)
│   └── thumbs/           Small thumbnails used in the grids (same file names)
├── assets/               Styles, scripts, fonts (self-hosted), icon and WhatsApp preview image
├── admin/                The private sorting tool (password protected) — see below
│   ├── index.html        Open  https://your-site/admin  to use it
│   ├── config.js         Password hash and event details for the tool
│   ├── vendor/           Face-matching library + model files (runs in the browser only)
│   └── references/       The 23 reference photos that came with the site (one per couple)
├── tools/                Optional helper for tech-savvy users (not needed for normal use)
└── README.md             This guide
```

The 56 photos currently in `photos/` are real photos from the evening — 23 reference portraits (one per couple) and 33 photos taken at the dinner, grouped by couple where the people could be identified (a few that could not be are left ungrouped and appear only under *All Photos*) — and serve as the sample data. Replace or add to them with the full set.

---

## 1. Put the site online (first time only)

**Netlify Drop (easiest, about two minutes)**

1. Go to <https://app.netlify.com/drop>.
2. Drag the whole `a-new-spark` folder onto the page (not the repository folder, just `a-new-spark`).
3. Wait for "Your site is published". You get an address like `https://random-name-1234.netlify.app`. Click "Site settings → Change site name" to pick something nicer, e.g. `a-new-spark-2026`.
4. Open the address on your phone and check the gallery. Share it on WhatsApp.

**Vercel (connected to this GitHub repository — how the site is currently hosted)**

The project is linked to the `otherworks` repository with `a-new-spark` as the root directory, so **every push to the `main` branch re-publishes the site automatically**. The small build step (`scripts/build-public.mjs`, configured in `vercel.json`) copies the public files into the deployment and leaves out the organisers' tool: `admin/` is **not** deployed, because its password check runs in the browser and that is not real security on a public address. Run the admin tool on your own computer (see section 3) and paste the exported `photos.json` into this folder.

To redeploy by hand instead, run `npx vercel` inside the folder (the Netlify and GitHub Pages routes below also still work).

**GitHub Pages**: create a new public repository (for example `a-new-spark`), upload the **contents** of the `a-new-spark` folder to it, then in the repository open *Settings → Pages* and choose *Deploy from a branch → main → / (root)*. The site appears at `https://your-username.github.io/a-new-spark/` a minute or two later.

> The site uses relative paths, so it works from a sub-folder (`/a-new-spark/`) as well as from its own domain.

---

## 2. Sort the photos by couple (the admin tool)

Open **`https://your-site/admin`** (locally: `http://localhost:8080/admin`). The password is **`spark2026`** (see section 5 to change it).

Your photos never leave your device: the tool downloads a small face model (about 13 MB, first time only) and does all detection and matching inside the browser tab. Only you see this page, and only the final grouping is ever exported.

### Step 1 · Reference photos

* **Event photos**: click *Choose photos* or *Choose a folder* and select the photos from the evening (100–400 works well). If your photos are HEIC (iPhone default), export them as JPG first; browsers cannot read HEIC.
* **Reference photos**: for each couple, add 1–5 clear photos where faces are easy to see.
  * The 23 labelled photos that came with the site are loaded for you: click *Load the reference photos included with this site*. One of them (*Mrs Olatoye*) is a single-person reference, so only one face needs marking.
  * To add more, click *Add reference photos*. Each file name becomes the couple name ("Mr and Mrs Adeyemi.jpg" → "Mr & Mrs Adeyemi"). Fix any name by editing it in the list.
  * **Mark the faces.** Under each reference photo, the tool shows every face it found as a small round picture. Choose *Husband* or *Wife* under each face that belongs to the couple (leave children or bystanders unmarked). This tells the tool which face is which partner.
  * Adding 2–3 reference photos per couple (for example a close-up and a group shot) noticeably improves the matching.

### Step 2 · Scan and match

* **Minimum confidence** (default 60 %): a photo is suggested for a couple when a face matches with at least this confidence. Lower = more suggestions and more mistakes; higher = fewer, safer suggestions. You can change it later without scanning again.
* **Face detector**: keep *Accurate*. It finds small faces in group photos better than *Fast*.
* Click **Start matching**. A progress line shows each photo. For 300 photos expect a few minutes; keep the tab open.
* The summary shows how many photos matched, how many are unsorted, and how many had no face at all.

### Step 3 · Review (nothing is published until you approve)

The left list shows every couple with its photo count, plus **Unsorted photos** (matched nobody) and **All photos**.

* Tap a couple to see their photos. Each photo shows a confidence badge (green ≥ 80 %, amber 65–79 %, red below) and whether the husband or the wife was matched. A thin gold box marks the matched face.
* **Remove a wrong photo**: tap ✕ on the photo (or tick several and use *Remove*).
* **Add a missed photo**: tap *+ Add photos*, tick the photos (unsorted ones are listed first) and confirm.
* **Rename**: edit the name at the top; the list and the public site update.
* **Merge**: if one couple appears twice, open one of them, tap *Merge into…* and choose the other.
* **Cover photo**: tap ★ on a photo to use it on the Couples page.
* **Unsorted photos**: tick one or more, choose a couple in the drop-down and tap *Assign*.
* **Use faces as reference**: the ☺ button on a photo adds its faces as extra references for that couple. Useful when a couple's photos were missed: add one good photo as a reference and the matches for the rest improve immediately (no re-scan needed).
* When you are happy, tick *I have checked the matches above* and tap **Approve & export**.

Your work is saved on this device as you go (couples, reference faces, matches). After a reload, choose the event photos again in Step 1 to continue.

### Step 4 · Export and publish

1. Tap **Download photos.json** — this is the grouping file the website reads.
2. Tap **Download photo pack (.zip)** — it contains the `photos` folder with web-sized copies of every photo (longest side 2048 px) and their `thumbs`, plus a copy of `photos.json`.
3. On your computer, open the `a-new-spark` folder:
   * replace the old `photos.json` with the new one;
   * copy the `photos` folder from the zip into `a-new-spark`, replacing the old one (keep `thumbs` inside it).
4. Put the updated folder online again:
   * **Netlify**: open your site → *Deploys* → drag the `a-new-spark` folder onto the page. The site updates in seconds.
   * **GitHub Pages**: commit and push the new files; the site rebuilds by itself.
5. Open the site on your phone, check a couple page, and share the link.

The photo pack re-encodes photos for the web so the gallery loads fast on mobile data. Originals are never modified.

---

## 3. Adding more photos later

1. In the admin tool click **Import photos.json** (Step 1) and choose the `photos.json` currently on the site. This brings in the couples and the photos already published, so you do not start from scratch.
2. Add the new photos (Step 1), run **Start matching** (Step 2), review (Step 3) and export (Step 4) as before. Already-published photos appear as "Published earlier" and are kept.

---

## 4. Editing the words and pictures on the public site

All of these are in `index.html` (any text editor works).

| What | Where in `index.html` |
|---|---|
| Contact details (CTA button and footer) | search for `organisers@example.com`, `[organiser phone]`, `[organiser email]` |
| Guest quotes in "A night to rekindle" | the three `<div class="quote">` blocks |
| Feature strip texts, "About the evening" text | the `features` and `evening` sections |
| Page title and description | `<title>` and `<meta name="description">` |
| Hero photo | `photos.json → event.hero` (the static default is in the `<img id="heroImage">` tag) |
| Event name, date, venue shown in the footer | the footer text |

**WhatsApp link preview.** The tags are at the top of `index.html` (`og:title`, `og:description`, `og:image`). WhatsApp only shows a preview picture when `og:image` and `og:url` are full web addresses, so after deploying change

```html
<meta property="og:image" content="assets/img/og-image.jpg">
```
to
```html
<meta property="og:image" content="https://your-site.netlify.app/assets/img/og-image.jpg">
```
and add `<meta property="og:url" content="https://your-site.netlify.app/">`. The preview image is `assets/img/og-image.jpg` (1200 × 630); replace it with any 1200 × 630 picture if you prefer. WhatsApp caches previews for a while; to refresh, paste the link into <https://developers.facebook.com/tools/debug/> once.

---

## 5. Changing the admin password

Open `admin/config.js`. `passwordSha256` is the SHA-256 hash of the password (`spark2026` by default). To set a new one, run this in a terminal and paste the output between the quotes:

```
printf '%s' 'YourNewPassword' | sha256sum
```

This password is a light lock that keeps curious guests out of the sorting screen. It is not real security — the admin page is a normal web page — but nothing secret is stored in it, and the photos are public on the gallery anyway.

---

## 6. Privacy

* Face detection and matching run **only** in the admin tool, inside your browser. No photo, face or score is sent to any server.
* `photos.json` stores only couple names and which photos belong to each couple. No face data, embeddings or confidence scores are saved or published.
* The public site contains no face detection of any kind.
* The footer invites guests to contact the organisers to have a photo removed; add your contact details as described in section 4.

---

## 7. Notes for the technically curious

* **Data model** (`photos.json`):
  ```json
  {
    "event": { "name": "A New Spark", "date": "2026-11-28", "venue": "…", "hero": "photos/odunayo-02.jpg" },
    "couples": [ { "id": "adeyemi", "names": "Mr & Mrs Adeyemi", "cover": "photos/adeyemi.jpg" } ],
    "photos":  [ { "file": "photos/adeyemi.jpg", "thumb": "photos/thumbs/adeyemi.jpg", "w": 720, "h": 1080, "couples": ["adeyemi"] } ]
  }
  ```
  A photo with several couples appears under each of them; a photo with none appears only under *All Photos*. Couples are listed alphabetically by name. `thumb`, `w`, `h` and `event` are optional.
* **How the matching works**: faces are detected with the SSD MobileNet detector (or the tiny detector on "Fast"), described with a 128-number face embedding (`face_recognition` model), and compared with the average embedding of each labelled reference person (husband and wife separately) using Euclidean distance. A face votes for its closest person when the confidence is at least the threshold; a photo belongs to every couple that received a vote. When two couples are within 0.04 of each other the photo is flagged "Close call". Faces under 36 px are skipped as unreliable. Manual changes (add / remove) are remembered and win over the automatic result.
* **Thumbnails** are only used in the grids; full-size files load in the lightbox. Images are lazy-loaded and the lightbox pre-loads its neighbours.
* **Keyboard and accessibility**: skip link, visible focus rings, arrow keys / Home / End in the lightbox, Esc to close, alt text on every image, `aria-current` on the active nav link, reduced-motion support, in-app 404 plus `404.html`.
* **Browser support**: current Chrome, Edge, Safari and Firefox on desktop and Android/iOS. The admin tool needs WebGL (standard in all of them). iOS Safari limits memory; for very large sets (500+ photos) run the scan on a laptop.
* **Local preview**: `python3 -m http.server 8080` inside `a-new-spark`, then open <http://localhost:8080/> and <http://localhost:8080/admin>. Opening `index.html` directly from disk (file://) works for the gallery but not for the admin tool.
* **Optional helper** (`tools/prepare-photos.mjs`) for people comfortable with Node: resizes a folder of originals into `photos/` and `photos/thumbs/` with the same names the admin tool uses, for sets too large to pack in the browser. See the comment at the top of the script.
* **Fonts** are self-hosted (Playfair Display, Inter, Allura) so the site makes no third-party requests.
* **Licences**: face-api.js (MIT, `@vladmandic/face-api` build) and its model weights, JSZip (MIT/GPLv3 dual), Google Fonts (OFL).

---

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `/admin` shows "Page not found" | Make sure the `admin` folder was uploaded with the site. On some hosts the address must end with a slash: `/admin/`. |
| "Could not load the face model files" | The `admin/vendor/model` folder (about 13 MB) is missing or still uploading. Re-upload the folder. |
| Password box says the browser cannot check the password | The page is open on an insecure address (plain `http://` on a network IP). Use `https://` or `localhost`. |
| Very few photos matched | Lower the confidence to 50 %, add 2–3 clearer reference photos per couple, and make sure faces are marked Husband / Wife. Then use "Apply threshold again" (no re-scan needed). |
| Too many wrong matches | Raise the confidence to 70–75 % and fix the rest by hand in the review. |
| A photo shows "No face found" | Faces are turned away, blurred, covered, or the photo is very dark. Assign it by hand. |
| HEIC photos are skipped | Export them as JPG from the phone or computer first. |
| The photo pack button is disabled | Choose the event photos again in Step 1 (the pack is built from the files on your device). |
| Thumbnails missing after a manual copy | Keep the same names in `photos/` and `photos/thumbs/`; the site falls back to the full file if a thumbnail is missing. |
