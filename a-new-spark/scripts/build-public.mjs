// Builds the public website into .public/ — everything except the organiser tools.
// The admin tool (admin/) is for the organisers' own computer only and is never deployed:
// its password check runs in the browser, which is fine locally but is not real security on a public URL.
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.public');
const SITE_URL = (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || '';
const exclude = new Set(['admin', 'tools', 'scripts', '.public', 'node_modules', '.git', 'README.md', 'vercel.json']);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

async function copyDir(src, dest) {
  const { readdir } = await import('node:fs/promises');
  for (const entry of await readdir(src, { withFileTypes: true })) {
    if (exclude.has(entry.name)) continue;
    const s = join(src, entry.name), d = join(dest, entry.name);
    if (entry.isDirectory()) { await mkdir(d, { recursive: true }); await copyDir(s, d); }
    else await cp(s, d);
  }
}
await copyDir(root, out);

// Social preview: WhatsApp/Facebook need absolute https URLs for the image and page.
if (SITE_URL) {
  for (const page of ['index.html', '404.html']) {
    const file = join(out, page);
    let html = await readFile(file, 'utf8');
    html = html
      .replace(/content="assets\/img\/og-image\.jpg"/g, `content="${SITE_URL}/assets/img/og-image.jpg"`)
      .replace(/<meta property="og:type" content="website">/g, `<meta property="og:type" content="website">\n  <meta property="og:url" content="${SITE_URL}/">`);
    await writeFile(file, html);
  }
  // The organisers' tool is not deployed; the footer link points to the contact band instead.
  const file = join(out, 'index.html');
  let html = await readFile(file, 'utf8');
  html = html.replace(/<a href="admin\/">Organisers<\/a>/g, '<a href="#contact">Organisers</a>');
  await writeFile(file, html);
}
console.log(`Public site built to .public/${SITE_URL ? ' with ' + SITE_URL : ''}`);
