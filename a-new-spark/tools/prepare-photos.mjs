#!/usr/bin/env node
/**
 * prepare-photos.mjs — optional helper for large photo sets
 *
 * The admin tool can build the photo pack in the browser. For sets of several
 * hundred photos (or very large originals) it is easier to run this script once:
 *
 *     cd tools
 *     npm install            # installs "sharp" (image resizing)
 *     node prepare-photos.mjs ../path/to/originals ..
 *
 * Arguments:  <source folder>  <site folder>   (default site folder: "..")
 *
 * It writes  <site>/photos/<name>.jpg  (longest side 2048 px, quality 85)
 * and       <site>/photos/thumbs/<name>.jpg  (longest side 640 px, quality 80)
 * using the same file names the admin tool gives to photos, and prints a small
 * JSON list (file, thumb, w, h) that can be pasted into photos.json if you are
 * editing it by hand. Grouping by couple is still done in the admin tool.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(process.argv[2] || path.join(here, '..', 'originals'));
const site = path.resolve(process.argv[3] || path.join(here, '..'));
const outDir = path.join(site, 'photos');
const thumbDir = path.join(outDir, 'thumbs');

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'photo';
const IMAGE = /\.(jpe?g|png|webp|gif|avif|tiff?)$/i;

async function main() {
  await fs.mkdir(thumbDir, { recursive: true });
  const files = (await fs.readdir(src)).filter(f => IMAGE.test(f)).sort((a, b) => a.localeCompare(b));
  const taken = new Set();
  const listing = [];
  for (const file of files) {
    const base = slugify(file.replace(/\.[^.]+$/, ''));
    let name = `${base}.jpg`, n = 2;
    while (taken.has(name)) name = `${base}-${n++}.jpg`;
    taken.add(name);
    const input = path.join(src, file);
    const web = await sharp(input).rotate().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    const thumb = await sharp(input).rotate().resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
    await fs.writeFile(path.join(outDir, name), web);
    await fs.writeFile(path.join(thumbDir, name), thumb);
    const webMeta = await sharp(web).metadata();
    listing.push({ file: `photos/${name}`, thumb: `photos/thumbs/${name}`, w: webMeta.width, h: webMeta.height, couples: [] });
    console.log(`✓ ${file} → photos/${name} (${webMeta.width}×${webMeta.height})`);
  }
  await fs.writeFile(path.join(site, 'photos.generated.json'), JSON.stringify(listing, null, 2));
  console.log(`\nDone: ${listing.length} photos written to ${outDir} (EXIF rotation applied). List saved as photos.generated.json.`);
}
main().catch(e => { console.error(e); process.exit(1); });
