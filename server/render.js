// Renders Kora's visuals in Emmanuel's personal brand: quote cards, carousel slides (1080×1350) and short slide videos.
// No generated likeness: the only face is his own portrait logo (assets/eo-portrait-240.png, made from his real photo), small in the header.
// Needs: sharp (npm), ffmpeg (apt), fonts Libre Baskerville + DM Sans in ~/.fonts (setup-agents-droplet.sh installs them).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const sharp = require('sharp');

const W = 1080, H = 1350;
const C = { camel: '#B08968', terra: '#C97B5C', espresso: '#3A2E28', cream: '#F5EFE6', deep: '#2A211C', muted: '#D9C9B8' };
const SERIF = "'Libre Baskerville', Georgia, 'DejaVu Serif', serif";
const SANS = "'DM Sans', 'DejaVu Sans', Arial, sans-serif";

// His portrait logo (2026-12-15, Emmanuel: "my logo that has my face somewhere in the designs in a small size").
let PORTRAIT = '';
try { PORTRAIT = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'eo-portrait-240.png')).toString('base64'); } catch { /* fall back to the EO ring */ }

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
// Greedy word wrap by an average glyph width (em fraction); good enough for these two fonts.
function wrap(text, size, maxW, em) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const max = Math.max(4, Math.floor(maxW / (size * em)));
  const lines = []; let cur = '';
  for (const w of words) {
    if (!cur) cur = w; else if ((cur + ' ' + w).length <= max) cur += ' ' + w; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
// Shrink the heading until it fits its box.
function fitHeading(text, maxW, maxH) {
  for (let size = 96; size >= 44; size -= 4) {
    const lines = wrap(text, size, maxW, 0.56);
    if (lines.length * size * 1.18 <= maxH) return { size, lines };
  }
  const size = 44; return { size, lines: wrap(text, size, maxW, 0.56).slice(0, Math.floor(maxH / (size * 1.18))) };
}

// Looks (2026-12-15, Emmanuel: "not always dark brown, a bit lighter too, with illustrations or backgrounds"). Each post gets
// one look for all its slides, chosen from its first heading, so the feed varies: four light looks for every dark one.
const LOOKS = {
  espresso: { bg: C.espresso, edge: C.deep, glow: '#5A463B', fg: C.cream, sub: C.muted, accent: C.terra, line: C.camel, motif: 'rings' },
  cream:    { bg: C.cream, edge: '#EADFD0', glow: '#FFFFFF', fg: C.espresso, sub: '#6B5D52', accent: C.terra, line: C.camel, motif: 'sun' },
  sand:     { bg: '#EBDDCB', edge: '#DCC8B0', glow: '#F7EFE5', fg: C.espresso, sub: '#5E4F44', accent: '#A85E40', line: C.terra, motif: 'waves' },
  camel:    { bg: '#C9AA8C', edge: C.camel, glow: '#DCC3A8', fg: C.deep, sub: '#3A2E28', accent: '#7A3E26', line: C.cream, motif: 'arches' },
  blush:    { bg: '#F2DFD3', edge: '#E8CDBD', glow: '#FBF1EA', fg: C.espresso, sub: '#6B5245', accent: '#A85E40', line: C.terra, motif: 'blobs' },
};
const LOOK_ORDER = ['cream', 'sand', 'espresso', 'camel', 'blush'];
function lookFor(seed, series) {
  if (series === 'sunday') return 'cream';
  let h = 0; for (const ch of String(seed || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LOOK_ORDER[h % LOOK_ORDER.length];
}

// Background illustrations: abstract, kept to the edges so the words stay clear. "big" on the first slide of a set.
function motif(name, L, big) {
  const o = big ? 1 : 0.6;
  if (name === 'sun') { // a rising sun with rays, bottom right: the 2045 horizon
    const cx = W - 110, cy = H - 180, rays = Array.from({ length: 11 }, (_, i) => { const a = Math.PI + (i * Math.PI) / 10; return `<line x1="${cx + Math.cos(a) * 190}" y1="${cy + Math.sin(a) * 190}" x2="${cx + Math.cos(a) * 240}" y2="${cy + Math.sin(a) * 240}" stroke="${L.line}" stroke-width="3" stroke-linecap="round" opacity="${0.45 * o}"/>`; }).join('');
    const dots = []; for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) dots.push(`<circle cx="${W - 290 + x * 34}" cy="${200 + y * 34}" r="3.5" fill="${L.line}" opacity="${0.5 * o}"/>`);
    return `<circle cx="${cx}" cy="${cy}" r="160" fill="${L.accent}" opacity="${0.16 * o}"/><circle cx="${cx}" cy="${cy}" r="105" fill="${L.accent}" opacity="${0.18 * o}"/>${rays}${dots.join('')}`;
  }
  if (name === 'waves') { // flowing lines across the top and bottom
    const wave = (y, amp, op) => `<path d="M-20 ${y} C 200 ${y - amp}, 380 ${y + amp}, 560 ${y} S 920 ${y - amp}, 1100 ${y}" fill="none" stroke="${L.line}" stroke-width="3" opacity="${op * o}"/>`;
    return [0, 1, 2, 3].map((i) => wave(H - 250 + i * 26, 40 + i * 6, 0.45 - i * 0.08)).join('') + [0, 1, 2].map((i) => wave(70 + i * 22, 26, 0.3 - i * 0.07)).join('') +
      `<circle cx="${W - 150}" cy="210" r="70" fill="${L.accent}" opacity="${0.14 * o}"/>`;
  }
  if (name === 'arches') { // nested arches, bottom right, like doorways
    return [0, 1, 2, 3].map((i) => { const w = 300 - i * 64, x = W - 70 - w + i * 0, y = H - 165; return `<path d="M${x} ${y} V${y - 120 + i * 24} A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y - 120 + i * 24} V${y}" fill="none" stroke="${L.line}" stroke-width="4" opacity="${(0.55 - i * 0.1) * o}"/>`; }).join('') +
      `<circle cx="${W - 170}" cy="235" r="46" fill="${L.accent}" opacity="${0.25 * o}"/><circle cx="${W - 100}" cy="300" r="16" fill="${L.line}" opacity="${0.6 * o}"/>`;
  }
  if (name === 'blobs') { // soft organic shapes
    return `<path d="M${W - 360} 40 C ${W - 160} -40, ${W + 60} 120, ${W - 40} 300 S ${W - 380} 330, ${W - 360} 40 Z" fill="${L.accent}" opacity="${0.16 * o}"/>` +
      `<path d="M-60 ${H - 330} C 140 ${H - 420}, 340 ${H - 260}, 260 ${H - 140} S -40 ${H - 40}, -60 ${H - 330} Z" fill="${L.line}" opacity="${0.14 * o}"/>` +
      `<circle cx="${W - 220}" cy="330" r="10" fill="${L.accent}" opacity="${0.6 * o}"/><circle cx="${W - 180}" cy="360" r="6" fill="${L.accent}" opacity="${0.5 * o}"/>`;
  }
  // rings (the original look)
  return `<circle cx="${W + 60}" cy="-60" r="420" fill="none" stroke="${L.accent}" stroke-opacity="${0.28 * o}" stroke-width="2"/><circle cx="${W + 60}" cy="-60" r="300" fill="none" stroke="${L.line}" stroke-opacity="${0.22 * o}" stroke-width="2"/>`;
}

function slideSvg(slide, { index = 0, total = 1, series = '', dark, look } = {}) {
  const L = LOOKS[look] || (dark === false ? LOOKS.cream : LOOKS.espresso);
  const fg = L.fg, sub = L.sub;
  const pad = 96, maxW = W - pad * 2;
  const kicker = String(slide.kicker || '').toUpperCase();
  const head = fitHeading(slide.heading || '', maxW, 560);
  const bodySize = 38; const body = wrap(slide.text || '', bodySize, maxW, 0.5).slice(0, 7);
  const headTop = 330; const headH = head.lines.length * head.size * 1.18;
  const bodyTop = headTop + headH + 50;
  const tspans = (lines, x, y, lh) => lines.map((l, i) => `<tspan x="${x}" y="${y + i * lh}">${esc(l)}</tspan>`).join('');
  const dots = total > 1 ? Array.from({ length: total }, (_, i) => `<circle cx="${W / 2 - (total - 1) * 14 + i * 28}" cy="${H - 70}" r="${i === index ? 7 : 5}" fill="${i === index ? L.accent : sub}" opacity="${i === index ? 1 : 0.5}"/>`).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><radialGradient id="g" cx="85%" cy="8%" r="95%"><stop offset="0" stop-color="${L.glow}"/><stop offset=".6" stop-color="${L.bg}"/><stop offset="1" stop-color="${L.edge}"/></radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  ${motif(L.motif, L, index === 0)}
  <g font-family="${SANS}">${PORTRAIT
    ? `<clipPath id="pc"><circle cx="${pad + 40}" cy="140" r="44"/></clipPath><image href="${PORTRAIT}" x="${pad - 4}" y="96" width="88" height="88" clip-path="url(#pc)"/>`
    : `<circle cx="${pad + 40}" cy="140" r="30" fill="none" stroke="${L.line}" stroke-width="2"/><text x="${pad + 40}" y="150" text-anchor="middle" font-family="${SERIF}" font-size="26" fill="${L.accent}">EO</text>`}
    <text x="${pad + 104}" y="150" font-size="26" font-weight="700" fill="${fg}">Emmanuel Ohanwe</text>
    ${total > 1 ? `<text x="${W - pad}" y="150" text-anchor="end" font-size="26" fill="${sub}">${index + 1} / ${total}</text>` : ''}</g>
  ${kicker ? `<text x="${pad}" y="${headTop - 70}" font-family="${SANS}" font-size="26" font-weight="700" letter-spacing="5" fill="${L.accent}">${esc(kicker)}</text>` : ''}
  <text font-family="${SERIF}" font-size="${head.size}" fill="${fg}">${tspans(head.lines, pad, headTop + head.size * 0.85, head.size * 1.18)}</text>
  ${body.length ? `<text font-family="${SANS}" font-size="${bodySize}" fill="${sub}">${tspans(body, pad, bodyTop + bodySize, bodySize * 1.45)}</text>` : ''}
  <line x1="${pad}" y1="${H - 150}" x2="${W - pad}" y2="${H - 150}" stroke="${L.line}" stroke-opacity=".4" stroke-width="2"/>
  <text x="${pad}" y="${H - 104}" font-family="${SANS}" font-size="24" fill="${sub}">theemmanuelohanwe.com</text>
  ${series ? `<text x="${W - pad}" y="${H - 104}" text-anchor="end" font-family="${SANS}" font-size="24" fill="${sub}">${esc(series)}</text>` : ''}
  ${dots}
</svg>`;
}

const SERIES_LABEL = { bitya: 'ClickThinking with Bitya', from2045: 'From 2045', build_notes: 'Build notes', money_truths: 'Money truths', nations: 'Letters to nations', sunday: 'Sunday', other: '' };

// Returns [{ file, mime, kind }] written into outDir.
async function renderSlides(slides, outDir, { series = 'other', dark, look } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const chosen = LOOKS[look] ? look : dark === true ? 'espresso' : dark === false ? 'cream' : lookFor(slides[0]?.heading, series);
  const out = [];
  for (let i = 0; i < slides.length; i++) {
    const file = path.join(outDir, `slide-${String(i + 1).padStart(2, '0')}.png`);
    await sharp(Buffer.from(slideSvg(slides[i], { index: i, total: slides.length, series: SERIES_LABEL[series] || '', look: chosen })))
      .png({ compressionLevel: 9, palette: false }).toFile(file);
    out.push({ file, mime: 'image/png', kind: 'image' });
  }
  return out;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024 }, (e, so, se) => (e ? reject(new Error(String(se || e.message).slice(-600))) : resolve())));
}

// A short vertical slide video (4:5, 864×1080): each slide ~4 s with a cross-fade. No audio.
async function renderVideo(slides, outDir, { series = 'other', look, ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg', secs = 4 } = {}) {
  const frames = await renderSlides(slides, path.join(outDir, 'frames'), { series, look });
  const file = path.join(outDir, 'video.mp4');
  const n = frames.length, fade = 0.6, fps = 30;
  const args = ['-y'];
  for (const f of frames) args.push('-loop', '1', '-t', String(secs + fade), '-i', f.file);
  const parts = frames.map((_, i) => `[${i}:v]scale=864:1080:flags=lanczos,fps=${fps},format=yuv420p,setsar=1[v${i}]`);
  let last = 'v0', chain = '';
  for (let i = 1; i < n; i++) { const out = i === n - 1 ? 'vout' : `x${i}`; chain += `;[${last}][v${i}]xfade=transition=fade:duration=${fade}:offset=${(i * secs).toFixed(2)}[${out}]`; last = out; }
  const filter = parts.join(';') + (n > 1 ? chain : ';[v0]null[vout]');
  args.push('-filter_complex', filter, '-map', '[vout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '30', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', String(fps), file);
  await run(ffmpeg, args);
  return { file, mime: 'video/mp4', kind: 'video', frames };
}

module.exports = { renderSlides, renderVideo, slideSvg, LOOKS, lookFor };
