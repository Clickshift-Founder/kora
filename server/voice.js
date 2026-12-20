// Emmanuel's own voice, cloned from voice notes he recorded himself (his decision, 2026-12-20). Never anyone else's voice.
// - The notes leave the droplet only when he sends /myvoice on Telegram, and go only to ElevenLabs (ELEVENLABS_API_KEY in .env).
// - The cloned voice is used only after he has heard a sample and tapped "Use this voice". Every video still waits for his approval.
// - A voice note he records for a video always wins over the clone.
// The key and the answer bodies are never logged.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const BASE = 'https://api.elevenlabs.io/v1';
const MIN_SECONDS = 45, MAX_SECONDS = 290, MAX_FILES = 12; // the service asks for 1 to 5 minutes of clean speech
const SAMPLE = 'Good morning. This is how I sound when Kora reads for me. I build from Abuja, I tell the truth about the hard days, and I think in years, not weeks. If this sounds like me, we keep it.';

function ff(ffmpeg, args) {
  return new Promise((res, rej) => {
    const p = spawn(ffmpeg, args); let e = '';
    p.stderr.on('data', (d) => { e = (e + d).slice(-3000); });
    p.on('error', rej); p.on('close', (c) => (c === 0 ? res(e) : rej(new Error('ffmpeg: ' + e.slice(-200)))));
  });
}

async function call(env, method, route, { json, form, timeoutMs = 120000 } = {}) {
  if (!env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY is not in .env');
  const r = await fetch(BASE + route, { method, signal: AbortSignal.timeout(timeoutMs),
    headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: form || (json ? JSON.stringify(json) : undefined) });
  if (r.ok) return r;
  const j = await r.json().catch(() => ({})); const d = j.detail;
  const why = typeof d === 'string' ? d : Array.isArray(d) ? d.map((x) => x.msg).join('; ') : d?.message || d?.status || '';
  throw new Error(`Voice service ${r.status}${why ? ': ' + String(why).slice(0, 200) : ''}`);
}

/** His recorded notes, newest first: the ones sent for scripts (media/voices) and the ones sent on drafts (media/*-voice-*). */
function notes(mediaDir) {
  const out = []; const add = (f) => { if (/\.(ogg|oga|opus|mp3|m4a|wav)$/i.test(f) && !out.includes(f)) out.push(f); };
  const dir = path.join(mediaDir, 'voices');
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) add(path.join(dir, f));
  if (fs.existsSync(mediaDir)) for (const d of fs.readdirSync(mediaDir)) if (/-voice-\d+$/.test(d)) for (const f of fs.readdirSync(path.join(mediaDir, d))) if (/^voice\./.test(f)) add(path.join(mediaDir, d, f));
  return out.map((f) => ({ f, t: fs.statSync(f).mtimeMs })).sort((a, b) => b.t - a.t).map((x) => x.f);
}

/** Make the clone. Returns { id, files, seconds }. */
async function clone(env, mediaDir, { ffmpeg, audioSeconds, work }) {
  fs.mkdirSync(work, { recursive: true });
  const form = new FormData(); let seconds = 0, n = 0;
  for (const f of notes(mediaDir)) {
    if (n >= MAX_FILES) break;
    const s = await audioSeconds(ffmpeg, f).catch(() => 0);
    if (s < 4 || seconds + s > MAX_SECONDS) continue;
    const mp3 = path.join(work, `s${n}.mp3`);
    await ff(ffmpeg, ['-y', '-hide_banner', '-i', f, '-af', 'highpass=f=70,loudnorm=I=-18:TP=-2', '-ac', '1', '-ar', '44100', '-b:a', '160k', mp3]);
    form.append('files', new Blob([fs.readFileSync(mp3)], { type: 'audio/mpeg' }), `note-${n + 1}.mp3`); n++; seconds += s;
  }
  if (seconds < MIN_SECONDS) throw new Error(`Only ${Math.round(seconds)} seconds of your voice are saved here and a good clone needs at least ${MIN_SECONDS}. Send another voice note or two, then /myvoice again`);
  form.append('name', 'My voice ' + new Date().toISOString().slice(0, 10)); form.append('remove_background_noise', 'true');
  const j = await (await call(env, 'POST', '/voices/add', { form, timeoutMs: 180000 })).json();
  if (!j.voice_id) throw new Error('The voice service returned no voice');
  if (j.requires_verification) throw new Error('The voice service wants you to verify this voice on its website first');
  return { id: j.voice_id, files: n, seconds: Math.round(seconds) };
}

/** Read text aloud into an mp3 file. */
async function speak(env, voiceId, text, file) {
  const r = await call(env, 'POST', `/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, { json: {
    text: String(text).slice(0, 4000), model_id: env.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
    voice_settings: { stability: 0.45, similarity_boost: 0.9, style: 0, use_speaker_boost: true } } });
  const b = Buffer.from(await r.arrayBuffer()); if (b.length < 2000) throw new Error('The voice service returned no sound');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b, { mode: 0o600 }); return file;
}
const forget = (env, id) => call(env, 'DELETE', `/voices/${encodeURIComponent(id)}`, { timeoutMs: 30000 });

// Two videos in three use the cloned voice, the third goes out with captions and music only, per platform, so the two can be compared.
const turn = (n) => (n % 3 === 2 ? 'none' : 'clone');

module.exports = { notes, clone, speak, forget, turn, SAMPLE, MIN_SECONDS };
