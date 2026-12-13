// Renders Kora's visuals in Emmanuel's personal brand: quote cards, carousel slides (1080×1350) and short slide videos.
// Text only, no likeness: real photos of Emmanuel are added by him, never generated.
// Needs: sharp (npm), ffmpeg (apt), fonts Libre Baskerville + DM Sans in ~/.fonts (setup-agents-droplet.sh installs them).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const sharp = require('sharp');

const W = 1080, H = 1350;
const C = { camel: '#B08968', terra: '#C97B5C', espresso: '#3A2E28', cream: '#F5EFE6', deep: '#2A211C', muted: '#D9C9B8' };
const SERIF = "'Libre Baskerville', Georgia, 'DejaVu Serif', serif";
const SANS = "'DM Sans', 'DejaVu Sans', Arial, sans-serif";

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

function slideSvg(slide, { index = 0, total = 1, series = '', dark = true } = {}) {
  const bg = dark ? C.espresso : C.cream, fg = dark ? C.cream : C.espresso, sub = dark ? C.muted : '#6B5D52';
  const pad = 96, maxW = W - pad * 2;
  const kicker = String(slide.kicker || '').toUpperCase();
  const head = fitHeading(slide.heading || '', maxW, 560);
  const bodySize = 38; const body = wrap(slide.text || '', bodySize, maxW, 0.5).slice(0, 7);
  const headTop = 330; const headH = head.lines.length * head.size * 1.18;
  const bodyTop = headTop + headH + 50;
  const tspans = (lines, x, y, lh) => lines.map((l, i) => `<tspan x="${x}" y="${y + i * lh}">${esc(l)}</tspan>`).join('');
  const dots = total > 1 ? Array.from({ length: total }, (_, i) => `<circle cx="${W / 2 - (total - 1) * 14 + i * 28}" cy="${H - 70}" r="${i === index ? 7 : 5}" fill="${i === index ? C.terra : sub}" opacity="${i === index ? 1 : 0.5}"/>`).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><radialGradient id="g" cx="85%" cy="8%" r="95%"><stop offset="0" stop-color="${dark ? '#5A463B' : '#FFFFFF'}"/><stop offset=".6" stop-color="${bg}"/><stop offset="1" stop-color="${dark ? C.deep : '#EFE6DA'}"/></radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <circle cx="${W + 60}" cy="-60" r="420" fill="none" stroke="${C.terra}" stroke-opacity=".28" stroke-width="2"/>
  <circle cx="${W + 60}" cy="-60" r="300" fill="none" stroke="${C.camel}" stroke-opacity=".22" stroke-width="2"/>
  <g font-family="${SANS}"><circle cx="${pad + 30}" cy="140" r="30" fill="none" stroke="${C.camel}" stroke-width="2"/>
    <text x="${pad + 30}" y="150" text-anchor="middle" font-family="${SERIF}" font-size="26" fill="${C.camel}">EO</text>
    <text x="${pad + 80}" y="150" font-size="26" font-weight="700" fill="${fg}">Emmanuel Ohanwe</text>
    ${total > 1 ? `<text x="${W - pad}" y="150" text-anchor="end" font-size="26" fill="${sub}">${index + 1} / ${total}</text>` : ''}</g>
  ${kicker ? `<text x="${pad}" y="${headTop - 70}" font-family="${SANS}" font-size="26" font-weight="700" letter-spacing="5" fill="${C.terra}">${esc(kicker)}</text>` : ''}
  <text font-family="${SERIF}" font-size="${head.size}" fill="${fg}">${tspans(head.lines, pad, headTop + head.size * 0.85, head.size * 1.18)}</text>
  ${body.length ? `<text font-family="${SANS}" font-size="${bodySize}" fill="${sub}">${tspans(body, pad, bodyTop + bodySize, bodySize * 1.45)}</text>` : ''}
  <line x1="${pad}" y1="${H - 150}" x2="${W - pad}" y2="${H - 150}" stroke="${C.camel}" stroke-opacity=".35" stroke-width="2"/>
  <text x="${pad}" y="${H - 104}" font-family="${SANS}" font-size="24" fill="${sub}">theemmanuelohanwe.com</text>
  ${series ? `<text x="${W - pad}" y="${H - 104}" text-anchor="end" font-family="${SANS}" font-size="24" fill="${sub}">${esc(series)}</text>` : ''}
  ${dots}
</svg>`;
}

const SERIES_LABEL = { bitya: 'ClickThinking with Bitya', from2045: 'From 2045', build_notes: 'Build notes', money_truths: 'Money truths', nations: 'Letters to nations', sunday: 'Sunday', other: '' };

// Returns [{ file, mime, kind }] written into outDir.
async function renderSlides(slides, outDir, { series = 'other', dark } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const isDark = dark ?? !['sunday', 'bitya'].includes(series);
  const out = [];
  for (let i = 0; i < slides.length; i++) {
    const file = path.join(outDir, `slide-${String(i + 1).padStart(2, '0')}.png`);
    await sharp(Buffer.from(slideSvg(slides[i], { index: i, total: slides.length, series: SERIES_LABEL[series] || '', dark: isDark })))
      .png({ compressionLevel: 9, palette: false }).toFile(file);
    out.push({ file, mime: 'image/png', kind: 'image' });
  }
  return out;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024 }, (e, so, se) => (e ? reject(new Error(String(se || e.message).slice(-600))) : resolve())));
}

// A short vertical slide video (4:5, 864×1080): each slide ~4 s with a cross-fade. No audio.
async function renderVideo(slides, outDir, { series = 'other', ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg', secs = 4 } = {}) {
  const frames = await renderSlides(slides, path.join(outDir, 'frames'), { series });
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

module.exports = { renderSlides, renderVideo, slideSvg };
