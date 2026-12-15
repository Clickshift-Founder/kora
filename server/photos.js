// Emmanuel's photo library for Kora (founder, 2026-12-15: "my pictures, designs"). Real photos only, never generated.
// Three ways in:
//   1. brand/photos.json (in git): photos already public on theemmanuelohanwe.com, with the captions the site uses.
//      Downloaded the first time a draft picks one, converted to JPEG (LinkedIn does not take WebP), cached in photos/cache.
//   2. Send a photo to the Kora Telegram bot: it is saved here. Its Telegram caption becomes its caption.
//   3. Copy files into server/photos/ on the droplet.
// A photo with no caption gets one from Claude (what is visible only: never names, places or events), marked auto, so a
// draft never claims an event from a picture. Captions live in server/photos/photos.json (not in git).
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'photos');
const CACHE = path.join(DIR, 'cache');
const INDEX = path.join(DIR, 'photos.json');
const PUBLIC = path.join(__dirname, '..', 'brand', 'photos.json');
const SITE = 'https://theemmanuelohanwe.com';
const IMG = /\.(jpe?g|png|webp)$/i;
const SAFE = /^[\w.-]+$/;

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const ensure = () => { fs.mkdirSync(CACHE, { recursive: true }); };
const local = () => (Array.isArray(readJson(INDEX, [])) ? readJson(INDEX, []) : []);
const saveLocal = (list) => { ensure(); fs.writeFileSync(INDEX, JSON.stringify(list, null, 1), { mode: 0o600 }); };

/** Every usable photo: [{ file, caption, auto?, url? }] (file is the name a draft refers to). */
function list() {
  const out = new Map();
  for (const p of (readJson(PUBLIC, []) || [])) {
    if (!p?.url || !String(p.caption || '').trim()) continue;
    const file = path.basename(p.url).replace(IMG, '') + '.jpg';
    out.set(file, { file, caption: String(p.caption).slice(0, 300), url: p.url });
  }
  for (const p of local()) {
    if (!p?.file || !SAFE.test(p.file) || !String(p.caption || '').trim() || !fs.existsSync(path.join(DIR, p.file))) continue;
    out.set(p.file, { file: p.file, caption: String(p.caption).slice(0, 300), auto: !!p.auto });
  }
  return [...out.values()].slice(0, 120);
}

/** Files in photos/ with no caption yet (for auto-captioning). */
function uncaptioned() {
  ensure();
  const known = new Set(local().filter((p) => String(p.caption || '').trim()).map((p) => p.file));
  return fs.readdirSync(DIR).filter((f) => IMG.test(f) && SAFE.test(f) && !known.has(f));
}
function setCaption(file, caption, auto) {
  const l = local().filter((p) => p.file !== file);
  l.push({ file, caption: String(caption).trim().slice(0, 300), auto: !!auto, added_at: Date.now() });
  saveLocal(l);
}

/** Save a new photo (from Telegram). Returns its file name. */
async function add(buffer, caption) {
  ensure();
  const sharp = require('sharp');
  const file = `tg-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  await sharp(buffer).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(path.join(DIR, file));
  if (String(caption || '').trim()) setCaption(file, caption, false);
  return file;
}

/** A JPEG/PNG path on disk for a photo the library lists (downloads and converts a public one the first time). */
async function fileFor(name) {
  const p = list().find((x) => x.file === name);
  if (!p) throw new Error(`${name} is not in the photo library`);
  if (!p.url) return path.join(DIR, p.file);
  ensure();
  const dest = path.join(CACHE, p.file);
  if (!fs.existsSync(dest)) {
    const r = await fetch(SITE + p.url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`download ${p.url}: ${r.status}`);
    await require('sharp')(Buffer.from(await r.arrayBuffer())).jpeg({ quality: 90 }).toFile(dest);
  }
  return dest;
}

/** A downsized JPEG of a library file, for Claude to describe. */
async function preview(file) {
  return require('sharp')(path.join(DIR, file)).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
}

module.exports = { list, uncaptioned, setCaption, add, fileFor, preview, DIR };
