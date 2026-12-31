// Renders Kora's visuals in Emmanuel's personal brand: quote cards, carousel slides (1080×1350) and short slide videos.
// No generated likeness: the only face is his own portrait logo (assets/eo-portrait-240.png, made from his real photo), small in the header.
// Needs: sharp (npm), ffmpeg (apt), fonts Libre Baskerville + DM Sans in ~/.fonts (setup-agents-droplet.sh installs them).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const sharp = require('sharp');
const nature = require('./nature');
const { brand, logoDataUrl } = require('./brand'); // Kora or Koko (2026-12-31)

const W = 1080, H = 1350;
const C = brand.colors;
const SERIF = "'Libre Baskerville', Georgia, 'DejaVu Serif', serif";
const SANS = "'DM Sans', 'DejaVu Sans', Arial, sans-serif";

// His portrait logo (2026-12-15, Emmanuel: "my logo that has my face somewhere in the designs in a small size").
// Koko: the Kobocent mark instead (never his face on Kobocent cards).
const PORTRAIT = logoDataUrl(); // empty → the ring with brand.ring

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
if (brand.looks) Object.assign(LOOKS, brand.looks); // Koko: Kobocent colours under the same look names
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

// Card layouts (2026-12-19, Emmanuel: "let Kora be crazily creative with its posts and designs"). Each returns the words of the
// card; the header, footer and page dots stay the same so the feed still looks like his. 'classic' is the original card.
const LAYOUTS = ['classic', 'quote', 'number', 'versus', 'steps', 'nature'];
const parts = (t, max) => String(t || '').split('|').map((x) => x.trim()).filter(Boolean).slice(0, max);
function special(layout, slide, L, ts) {
  const pad = 96, maxW = W - pad * 2; const k = String(slide.kicker || '').toUpperCase();
  const kick = (y, x = pad, anchor = 'start') => (k ? `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${SANS}" font-size="26" font-weight="700" letter-spacing="5" fill="${L.accent}">${esc(k)}</text>` : '');
  if (layout === 'quote') { // one line worth keeping, with a huge quotation mark behind it
    const h = fitHeading(slide.heading, maxW - 30, 600); const hh = h.lines.length * h.size * 1.22; const top = 720 - hh / 2; const by = wrap(slide.text, 34, maxW, 0.5).slice(0, 3);
    return `<text x="${pad - 24}" y="610" font-family="${SERIF}" font-size="520" fill="${L.accent}" opacity=".16">“</text>${kick(270)}
      <text font-family="${SERIF}" font-style="italic" font-size="${h.size}" fill="${L.fg}">${ts(h.lines, pad, top + h.size * 0.85, h.size * 1.22)}</text>
      <rect x="${pad}" y="${top + hh + 34}" width="90" height="8" rx="4" fill="${L.accent}"/><text font-family="${SANS}" font-size="34" fill="${L.sub}">${ts(by, pad, top + hh + 104, 48)}</text>`;
  }
  if (layout === 'number') { // a figure (or one word) so big it stops the thumb
    const big = String(slide.heading || ''); const size = Math.min(400, Math.floor(maxW / (Math.max(2, big.length) * 0.62))); const t = wrap(slide.text, 46, maxW, 0.5).slice(0, 7);
    return `${kick(300)}<circle cx="${W - 150}" cy="520" r="300" fill="${L.accent}" opacity=".12"/>
      <text x="${pad - 8}" y="${400 + size * 0.75}" font-family="${SERIF}" font-weight="700" font-size="${size}" fill="${L.accent}">${esc(big)}</text>
      <text font-family="${SANS}" font-size="46" fill="${L.fg}">${ts(t, pad, 400 + size * 0.75 + 130, 66)}</text>`;
  }
  if (layout === 'versus') { // two sides: the old way | the better way
    const [a = '', b = ''] = parts(slide.text, 2); const h = fitHeading(slide.heading, maxW, 250); const top = 290; const y = top + h.lines.length * h.size * 1.18 + 70; const bw = (maxW - 36) / 2, bh = 1150 - y;
    const side = (t, x, fill, fg) => { const l = wrap(t, 38, bw - 72, 0.52).slice(0, Math.floor((bh - 90) / 54)); return `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="34" fill="${fill}"/><text font-family="${SANS}" font-size="38" font-weight="500" fill="${fg}">${ts(l, x + 36, y + bh / 2 - (l.length * 54) / 2 + 40, 54)}</text>`; };
    return `${kick(258)}<text font-family="${SERIF}" font-size="${h.size}" fill="${L.fg}">${ts(h.lines, pad, top + h.size * 0.85, h.size * 1.18)}</text>
      ${side(a, pad, L.edge, L.fg)}${side(b, pad + bw + 36, L.accent, '#FFFFFF')}<circle cx="${W / 2}" cy="${y + bh / 2}" r="44" fill="${L.bg}"/><text x="${W / 2}" y="${y + bh / 2 + 14}" text-anchor="middle" font-family="${SANS}" font-size="40" font-weight="700" fill="${L.fg}">→</text>`;
  }
  if (layout === 'steps') { // things to do, numbered, in order
    const list = parts(slide.text, 5); const h = fitHeading(slide.heading, maxW, 250); const top = 290; const y0 = top + h.lines.length * h.size * 1.18 + 60; const gap = (1170 - y0) / Math.max(1, list.length);
    return `${kick(258)}<text font-family="${SERIF}" font-size="${h.size}" fill="${L.fg}">${ts(h.lines, pad, top + h.size * 0.85, h.size * 1.18)}</text>
      ${list.length > 1 ? `<line x1="${pad + 36}" y1="${y0 + gap / 2}" x2="${pad + 36}" y2="${y0 + gap * (list.length - 0.5)}" stroke="${L.line}" stroke-width="4" opacity=".6"/>` : ''}
      ${list.map((t, i) => { const l = wrap(t, 38, maxW - 120, 0.5).slice(0, 3); const cy = y0 + gap * (i + 0.5); return `<circle cx="${pad + 36}" cy="${cy}" r="36" fill="${L.accent}"/><text x="${pad + 36}" y="${cy + 13}" text-anchor="middle" font-family="${SANS}" font-size="36" font-weight="700" fill="#FFFFFF">${i + 1}</text><text font-family="${SANS}" font-size="38" fill="${L.fg}">${ts(l, pad + 110, cy - (l.length * 50) / 2 + 37, 50)}</text>`; }).join('')}`;
  }
  // nature: a drawn landscape with the words over it
  const h = fitHeading(slide.heading, maxW, 520); const hh = h.lines.length * h.size * 1.2; const t = wrap(slide.text, 38, maxW, 0.5).slice(0, 6); const top = 660 - (hh + t.length * 55) / 2;
  return `${kick(top - 40, W / 2, 'middle')}<text text-anchor="middle" font-family="${SERIF}" font-size="${h.size}" fill="#FFFFFF">${ts(h.lines, W / 2, top + h.size * 0.85, h.size * 1.2)}</text>
    <text text-anchor="middle" font-family="${SANS}" font-size="38" fill="#FFFFFF" opacity=".95">${ts(t, W / 2, top + hh + 70, 55)}</text>`;
}

function slideSvg(slide, { index = 0, total = 1, series = '', dark, look } = {}) {
  const layout = LAYOUTS.includes(slide.layout) ? slide.layout : 'classic'; const wild = layout === 'nature';
  let L = LOOKS[look] || (dark === false ? LOOKS.cream : LOOKS.espresso);
  if (wild) L = { ...LOOKS.espresso, fg: '#FFFFFF', sub: '#FFFFFF', accent: '#FFE0B8' };
  let h0 = 0; for (const ch of String(slide.heading || '')) h0 = (h0 * 31 + ch.charCodeAt(0)) >>> 0;
  const place = nature.SCENES.includes(slide.scene) ? slide.scene : nature.SCENES[h0 % nature.SCENES.length];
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
  ${wild ? nature.scene(place, W, H, h0 % 9999) + '<rect width="100%" height="100%" fill="#1A1210" opacity=".46"/>' : motif(L.motif, L, index === 0 && layout === 'classic')}
  <g font-family="${SANS}">${PORTRAIT
    ? `<clipPath id="pc"><circle cx="${pad + 40}" cy="140" r="44"/></clipPath><image href="${PORTRAIT}" x="${pad - 4}" y="96" width="88" height="88" clip-path="url(#pc)"/>`
    : `<circle cx="${pad + 40}" cy="140" r="30" fill="none" stroke="${L.line}" stroke-width="2"/><text x="${pad + 40}" y="150" text-anchor="middle" font-family="${SERIF}" font-size="26" fill="${L.accent}">${brand.ring}</text>`}
    <text x="${pad + 104}" y="150" font-size="26" font-weight="700" fill="${fg}">${esc(brand.label)}</text>
    ${total > 1 ? `<text x="${W - pad}" y="150" text-anchor="end" font-size="26" fill="${sub}">${index + 1} / ${total}</text>` : ''}</g>
  ${layout !== 'classic' ? special(layout, slide, L, tspans) : `${kicker ? `<text x="${pad}" y="${headTop - 70}" font-family="${SANS}" font-size="26" font-weight="700" letter-spacing="5" fill="${L.accent}">${esc(kicker)}</text>` : ''}
  <text font-family="${SERIF}" font-size="${head.size}" fill="${fg}">${tspans(head.lines, pad, headTop + head.size * 0.85, head.size * 1.18)}</text>
  ${body.length ? `<text font-family="${SANS}" font-size="${bodySize}" fill="${sub}">${tspans(body, pad, bodyTop + bodySize, bodySize * 1.45)}</text>` : ''}`}
  <line x1="${pad}" y1="${H - 150}" x2="${W - pad}" y2="${H - 150}" stroke="${L.line}" stroke-opacity=".4" stroke-width="2"/>
  <text x="${pad}" y="${H - 104}" font-family="${SANS}" font-size="24" fill="${sub}">${brand.site}</text>
  ${series ? `<text x="${W - pad}" y="${H - 104}" text-anchor="end" font-family="${SANS}" font-size="24" fill="${sub}">${esc(series)}</text>` : ''}
  ${dots}
</svg>`;
}

const SERIES_LABEL = { bitya: 'ClickThinking with Bitya', from2045: 'From 2045', build_notes: 'Build notes', money_truths: 'Money truths', nations: 'Letters to nations', sunday: 'Sunday', better: 'Better every day', work: 'The future of work', other: '' };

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

module.exports = { LAYOUTS, renderSlides, renderVideo, slideSvg, LOOKS, lookFor };
