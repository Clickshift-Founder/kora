// Script-led vertical videos for Kora (1080×1920, 30 fps): Shorts, TikTok, Reels, and feed video on LinkedIn, Facebook and X.
// A script is { hook, scenes: [{ on_screen, caption, seconds, photo }], cta, music }:
//   - the hook is the first scene, big, on screen in the first second (people decide in two);
//   - every scene moves (a slow push in or out), with story-style progress bars, so the eye has a reason to stay;
//   - the caption line is what Emmanuel would say: burned in as a subtitle, because most people watch with the sound off;
//   - a scene may sit on one of his REAL photos (photo library); never a generated face or voice;
//   - a scene can also sit on moving nature (faceless videos, 0.9.0): a free stock clip when PEXELS_API_KEY is set, else a scene
//     drawn in code with rain, dust or stars moving over it (server/nature.js);
//   - an end card with his portrait logo and the call to action. A "clean" cut (TikTok) carries no name, logo, portrait or
//     website, because TikTok does not allow apps to add them;
//   - an original music bed composed in code (server/music.js), or his own voice note when he records one (Telegram reply),
//     in which case the scenes are re-timed to his voice and the music sits underneath.
// Needs ffmpeg (apt) and the fonts setup-agents-droplet.sh installs. renderStory → { file, preview, seconds }.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const sharp = require('sharp');
const { LOOKS, lookFor } = require('./render');
const music = require('./music');
const nature = require('./nature');
const footage = require('./footage');

const W = 1080, H = 1920, FPS = 30, FADE = 0.4;
const SERIF = "'Libre Baskerville', Georgia, 'DejaVu Serif', serif";
const SANS = "'DM Sans', 'DejaVu Sans', Arial, sans-serif";
let PORTRAIT = '';
try { PORTRAIT = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'eo-portrait-240.png')).toString('base64'); } catch { /* the EO ring instead */ }

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
function wrap(text, size, maxW, em) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const max = Math.max(4, Math.floor(maxW / (size * em))); const lines = []; let cur = '';
  for (const w of words) { if (!cur) cur = w; else if ((cur + ' ' + w).length <= max) cur += ' ' + w; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur); return lines;
}
function fit(text, maxW, maxH, top, bottom) {
  for (let size = top; size >= bottom; size -= 4) { const lines = wrap(text, size, maxW, 0.55); if (lines.length * size * 1.16 <= maxH) return { size, lines }; }
  const lines = wrap(text, bottom, maxW, 0.55); return { size: bottom, lines: lines.slice(0, Math.floor(maxH / (bottom * 1.16))) };
}
const tspans = (lines, x, y, lh, anchor = 'middle') => lines.map((l, i) => `<tspan x="${x}" y="${y + i * lh}" text-anchor="${anchor}">${esc(l)}</tspan>`).join('');

function header(L, onPhoto) {
  const fg = onPhoto ? '#FFFFFF' : L.fg;
  return `${PORTRAIT ? `<clipPath id="pc"><circle cx="118" cy="190" r="42"/></clipPath><image href="${PORTRAIT}" x="76" y="148" width="84" height="84" clip-path="url(#pc)"/>`
    : `<circle cx="118" cy="190" r="34" fill="none" stroke="${L.line}" stroke-width="3"/>`}
  <text x="180" y="200" font-family="${SANS}" font-size="32" font-weight="700" fill="${fg}">Emmanuel Ohanwe</text>`;
}
function bars(L, index, total, onPhoto) {
  const x0 = 60, gap = 10, w = (W - 2 * x0 - gap * (total - 1)) / total;
  return Array.from({ length: total }, (_, i) => `<rect x="${x0 + i * (w + gap)}" y="72" width="${w}" height="8" rx="4" fill="${onPhoto ? '#FFFFFF' : L.fg}" opacity="${i <= index ? 0.95 : 0.25}"/>`).join('');
}
function decor(L, i) {
  const a = i % 2 === 0;
  return `<circle cx="${a ? W - 60 : 80}" cy="${a ? 420 : 1560}" r="${a ? 300 : 260}" fill="${L.accent}" opacity=".10"/>
    <circle cx="${a ? 120 : W - 120}" cy="${a ? 1600 : 380}" r="140" fill="none" stroke="${L.line}" stroke-width="3" opacity=".35"/>`;
}

// One scene as an SVG. bgPhoto: a data URI of one of his photos (already cropped to 1080×1920), or ''.
// over: the picture behind is a moving clip or nature scene, so this frame is see-through (shade, words and bars only).
function sceneSvg(scene, { index, total, look, hook, bgPhoto, over = false, clean = false }) {
  const L = LOOKS[look] || LOOKS.cream; const onPhoto = !!bgPhoto || over;
  const fg = onPhoto ? '#FFFFFF' : L.fg;
  const head = fit(scene.on_screen, W - 200, hook ? 820 : 640, hook ? 132 : 104, 60);
  const headH = head.lines.length * head.size * 1.16;
  const cap = wrap(scene.caption, 44, W - 220, 0.5).slice(0, 4);
  const capH = cap.length ? cap.length * 44 * 1.36 + 56 : 0;
  const centerY = cap.length ? 820 : 900;
  const headTop = centerY - headH / 2 + head.size * 0.85;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><radialGradient id="g" cx="80%" cy="10%" r="100%"><stop offset="0" stop-color="${L.glow}"/><stop offset=".55" stop-color="${L.bg}"/><stop offset="1" stop-color="${L.edge}"/></radialGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".45" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></linearGradient></defs>
  ${over ? '<rect width="100%" height="100%" fill="url(#shade)" opacity=".72"/>' : onPhoto ? `<image href="${bgPhoto}" x="0" y="0" width="${W}" height="${H}"/><rect width="100%" height="100%" fill="url(#shade)"/>` : `<rect width="100%" height="100%" fill="url(#g)"/>${decor(L, index)}`}
  ${bars(L, index, total, onPhoto)}
  ${clean ? '' : header(L, onPhoto)}
  ${hook ? `<rect x="${W / 2 - 60}" y="${headTop - head.size - 40}" width="120" height="8" rx="4" fill="${L.accent}"/>` : ''}
  <text font-family="${SERIF}" font-size="${head.size}" fill="${fg}">${tspans(head.lines, W / 2, headTop, head.size * 1.16)}</text>
  ${cap.length ? `<rect x="80" y="${1500 - capH}" width="${W - 160}" height="${capH}" rx="28" fill="#1C1815" opacity=".86"/>
  <text font-family="${SANS}" font-size="44" font-weight="500" fill="#FFFFFF">${tspans(cap, W / 2, 1500 - capH + 28 + 44, 44 * 1.36)}</text>` : ''}
  ${clean ? '' : `<text x="${W / 2}" y="1780" text-anchor="middle" font-family="${SANS}" font-size="28" fill="${fg}" opacity=".7">theemmanuelohanwe.com</text>`}
</svg>`;
}
function endSvg(cta, { look, total, clean = false }) {
  if (clean) return sceneSvg({ on_screen: cta || 'What would you add?', caption: '' }, { index: total - 1, total, look, hook: false, bgPhoto: '', clean: true });
  const L = LOOKS[look] || LOOKS.cream; const lines = wrap(cta || 'Follow for more', 50, W - 220, 0.5).slice(0, 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><radialGradient id="g" cx="50%" cy="35%" r="90%"><stop offset="0" stop-color="${L.glow}"/><stop offset=".6" stop-color="${L.bg}"/><stop offset="1" stop-color="${L.edge}"/></radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>${bars(L, total - 1, total, false)}
  <circle cx="${W / 2}" cy="760" r="196" fill="none" stroke="${L.accent}" stroke-width="6" opacity=".8"/>
  ${PORTRAIT ? `<clipPath id="pe"><circle cx="${W / 2}" cy="760" r="180"/></clipPath><image href="${PORTRAIT}" x="${W / 2 - 180}" y="580" width="360" height="360" clip-path="url(#pe)"/>` : ''}
  <text x="${W / 2}" y="1080" text-anchor="middle" font-family="${SERIF}" font-size="72" fill="${L.fg}">Emmanuel Ohanwe</text>
  <text font-family="${SANS}" font-size="50" fill="${L.sub}">${tspans(lines, W / 2, 1200, 50 * 1.35)}</text>
  <rect x="${W / 2 - 250}" y="1440" width="500" height="96" rx="48" fill="${L.accent}"/>
  <text x="${W / 2}" y="1502" text-anchor="middle" font-family="${SANS}" font-size="38" font-weight="700" fill="#FFFFFF">Follow for more</text>
  <text x="${W / 2}" y="1780" text-anchor="middle" font-family="${SANS}" font-size="30" fill="${L.sub}">theemmanuelohanwe.com</text>
</svg>`;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => execFile(cmd, args, { maxBuffer: 32 * 1024 * 1024 }, (e, so, se) => (e ? reject(new Error(String(se || e.message).slice(-800))) : resolve(String(se || '')))));
}
// Length of an audio file in seconds, read from ffmpeg's own report (no ffprobe needed).
async function audioSeconds(ffmpeg, file) {
  const out = await new Promise((resolve) => execFile(ffmpeg, ['-hide_banner', '-i', file], (e, so, se) => resolve(String(se || ''))));
  const m = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

// spec: the script. opts: { series, look, photoFile(name) → path or null, voiceFile, ffmpeg, seed }.
async function renderStory(spec, outDir, { series = 'other', look, photoFile = () => null, voiceFile = null, ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg', seed = Date.now(), clean = false, pexelsKey = '' } = {}) {
  clean = clean || !!spec.clean;
  const scenes = [{ on_screen: spec.hook, caption: spec.hook_caption || '', seconds: 2.4, photo: spec.hook_photo || '', nature: spec.hook_nature || '', footage: spec.hook_footage || '', clip: spec.hook_clip || '' }, ...(spec.scenes || [])]
    .filter((s) => String(s.on_screen || '').trim()).slice(0, 10);
  if (scenes.length < 2) throw new Error('A video needs a hook and at least one scene');
  const chosen = LOOKS[look] ? look : lookFor(spec.hook, series);
  fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });

  // timing: each scene 2–6 s (the hook 2–3 s), the end card 2.5 s; with his voice, scenes stretch to fit it
  let secs = scenes.map((s, i) => Math.min(i === 0 ? 3 : 6, Math.max(2, Number(s.seconds) || (i === 0 ? 2.4 : 3.6))));
  const END = 2.6;
  let voiceLen = 0;
  if (voiceFile) {
    voiceLen = await audioSeconds(ffmpeg, voiceFile);
    if (voiceLen > 1) { const k = (voiceLen + 0.8) / secs.reduce((a, b) => a + b, 0); secs = secs.map((x) => Math.max(1.6, x * k)); }
  }
  const total = scenes.length + 1;
  const num = Number(seed) % 100000; const faceless = spec.style === 'nature';
  // shots: { over: png of the words, still?: one finished picture, clip?: a video behind, bg? + dust?: a drawn scene and its moving layer }
  const shots = []; const credits = []; const usedClips = new Set();
  const png = async (svg, name) => { const f = path.join(outDir, 'frames', name); await sharp(Buffer.from(svg)).png().toFile(f); return f; };
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i]; const id = String(i).padStart(2, '0'); const base = { index: i, total, look: chosen, hook: i === 0, clean };
    const pf = sc.photo ? await Promise.resolve(photoFile(sc.photo)).catch(() => null) : null;
    if (pf && fs.existsSync(pf)) {
      const bgPhoto = 'data:image/jpeg;base64,' + (await sharp(pf).rotate().resize(W, H, { fit: 'cover', position: 'attention' }).jpeg({ quality: 82 }).toBuffer()).toString('base64');
      shots.push({ still: await png(sceneSvg(sc, { ...base, bgPhoto }), `s${id}.png`) }); continue;
    }
    if (!faceless && !sc.nature) { shots.push({ still: await png(sceneSvg(sc, { ...base, bgPhoto: '' }), `s${id}.png`) }); continue; }
    const over = await png(sceneSvg(sc, { ...base, bgPhoto: '', over: true }), `o${id}.png`);
    let clip = sc.clip && fs.existsSync(sc.clip) ? { file: sc.clip, credit: sc.credit } : null;
    if (!clip && pexelsKey && sc.footage) clip = await footage.clip(pexelsKey, sc.footage, secs[i] + FADE, outDir, usedClips).catch(() => null); // no clip: the drawn scene
    if (clip) { sc.clip = clip.file; sc.credit = clip.credit; if (clip.credit && !credits.includes(clip.credit)) credits.push(clip.credit); shots.push({ over, clip: clip.file }); continue; }
    const name = nature.SCENES.includes(sc.nature) ? sc.nature : nature.SCENES[(num + i) % nature.SCENES.length]; sc.nature = name;
    shots.push({ over, name, bg: await png(nature.sceneSvg(name, 1296, 2304, num + i), `b${id}.png`), dust: await png(nature.particles(name, W, H, num + i), `d${id}.png`) });
  }
  shots.push({ still: await png(endSvg(spec.cta, { look: chosen, total, clean }), 'end.png') }); secs.push(END);
  const frames = shots.map((x) => x.still || x.over);
  // the script as rendered (its clips too), so his voice can be put on later without changing the pictures
  const [h0, ...rest] = scenes;
  fs.writeFileSync(path.join(outDir, 'story.json'), JSON.stringify({ ...spec, look: chosen, series, clean, hook_nature: h0.nature || '', hook_clip: h0.clip || '', scenes: rest }));

  // each clip is its time plus FADE; clip i starts fading in at the sum of the times before it, so the film is sum(secs) + FADE long
  const duration = secs.reduce((a, b) => a + b, 0) + FADE;
  const bed = path.join(outDir, 'music.wav');
  if (spec.music !== 'none') music.writeBed(bed, duration + 0.5, { mood: spec.music || 'hopeful', seed: Number(seed) % 100000 });

  // each frame becomes a moving shot (slow push in, or out on alternate scenes), then cross-fades into the next
  const args = ['-y', '-hide_banner'];
  let inputs = 0; const add = (...x) => { args.push(...x); return inputs++; };
  const parts = shots.map((sh, i) => {
    const len = secs[i] + FADE; const n = Math.round(secs[i] * FPS) + Math.round(FADE * FPS); const inc = (0.06 / n).toFixed(6);
    if (sh.still) {
      const k = add('-i', sh.still); const z = i % 2 === 0 ? `min(1+${inc}*on,1.06)` : `max(1.06-${inc}*on,1.0)`;
      return `[${k}:v]scale=1620:2880,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${W}x${H}:fps=${FPS},format=yuv420p,setsar=1[v${i}]`;
    }
    // one decoded picture held in memory for the whole shot (re-reading the PNG for every frame made this 5x slower)
    const hold = `loop=loop=-1:size=1:start=0,setpts=N/(${FPS}*TB),trim=duration=${len.toFixed(3)}`;
    const t = len.toFixed(3); const end = `trim=duration=${t},setpts=PTS-STARTPTS,fps=${FPS},format=yuv420p,setsar=1[v${i}]`;
    if (sh.clip) {
      const k = add('-stream_loop', '-1', '-t', t, '-i', sh.clip), o = add('-i', sh.over);
      return `[${k}:v]fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[c${i}];[${o}:v]${hold}[o${i}];[c${i}][o${i}]overlay=0:0:shortest=1,${end}`;
    }
    // a drawn scene: the camera drifts across it while its rain, dust or stars move, and the words stay still
    const k = add('-i', sh.bg), p = add('-i', sh.dust), o = add('-i', sh.over);
    const x = i % 2 === 0 ? `(iw-${W})*t/${t}` : `(iw-${W})*(1-t/${t})`; const v = nature.DRIFT[sh.name] || -40;
    const y = v > 0 ? `-${H}+mod(t*${v},${H})` : `-mod(t*${-v},${H})`;
    return `[${k}:v]format=yuv420p,${hold},crop=${W}:${H}:'${x}':'(ih-${H})/2'[b${i}];[${p}:v]format=yuva420p,${hold}[p${i}];[${o}:v]format=yuva420p,${hold}[o${i}];[b${i}][p${i}]overlay=0:'${y}':shortest=1[m${i}];[m${i}][o${i}]overlay=0:0:shortest=1,${end}`;
  });
  let last = 'v0', chain = '', off = 0;
  for (let i = 1; i < frames.length; i++) { off += secs[i - 1]; const out = i === frames.length - 1 ? 'vout' : `x${i}`; chain += `;[${last}][v${i}]xfade=transition=${i === frames.length - 1 ? 'fade' : i % 3 === 0 ? 'slideup' : 'fade'}:duration=${FADE}:offset=${off.toFixed(3)}[${out}]`; last = out; }
  let filter = parts.join(';') + chain;
  // his voice is levelled to the loudness the platforms expect; the music sits under it and dips further while he speaks, then comes back
  const VOICE = 'highpass=f=70,loudnorm=I=-16:TP=-2:LRA=9,aresample=44100,aformat=channel_layouts=stereo,adelay=500|500';
  const audioIn = []; let amap = null;
  if (spec.music !== 'none') { args.push('-i', bed); audioIn.push('music'); }
  if (voiceFile && voiceLen > 1) { args.push('-i', voiceFile); audioIn.push('voice'); }
  const mi = inputs, vi = inputs + (audioIn.includes('music') ? 1 : 0);
  if (audioIn.includes('voice') && audioIn.includes('music')) { filter += `;[${mi}:a]volume=0.4[m];[${vi}:a]${VOICE},asplit=2[vo][k0];[k0]apad[key];[m][key]sidechaincompress=threshold=0.015:ratio=9:attack=60:release=700[low];[low][vo]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89:level=disabled[aout]`; amap = '[aout]'; }
  else if (audioIn.includes('voice')) { filter += `;[${vi}:a]${VOICE}[aout]`; amap = '[aout]'; }
  else if (audioIn.includes('music')) { filter += `;[${mi}:a]volume=0.55[aout]`; amap = '[aout]'; }
  const file = path.join(outDir, 'video.mp4');
  args.push('-filter_complex', filter, '-map', '[vout]', ...(amap ? ['-map', amap, '-c:a', 'aac', '-b:a', '128k'] : []),
    '-t', duration.toFixed(2), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', String(FPS), file);
  await run(ffmpeg, args);
  // a small copy for the control room preview (it keeps files under 3 MB)
  const preview = path.join(outDir, 'preview.mp4');
  await run(ffmpeg, ['-y', '-hide_banner', '-i', file, '-vf', 'scale=432:768', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', preview]);
  return { file, preview, seconds: Number(duration.toFixed(1)), frames, credits, look: chosen, spec: path.join(outDir, 'story.json') };
}

// The words Emmanuel would read for a voice-over, from a script (for Telegram).
const narration = (spec) => [spec.hook_caption || spec.hook, ...(spec.scenes || []).map((s) => s.caption || s.on_screen), spec.cta].filter(Boolean).join('\n');

module.exports = { renderStory, sceneSvg, endSvg, narration, audioSeconds };
