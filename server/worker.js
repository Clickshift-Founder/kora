#!/usr/bin/env node
// Kora worker (agents droplet). Opens no ports: it calls OUT to the control room at kora.theemmanuelohanwe.com every minute,
// reports that it is alive, writes the day's drafts with Claude, renders their visuals, sends them to Telegram for approval,
// publishes approved posts that are due, and sends back results and logs. Nothing is ever posted without Emmanuel's approval.
// Run with:  pm2 start worker.js --name kora --cwd ~/kora/server
//
// server/.env (typed in nano on the droplet, never pasted into a chat):
//   KORA_API=https://kora.theemmanuelohanwe.com/api/kora      (optional; this is the default)
//   KORA_WORKER_TOKEN=...        control room → Security → Worker token
//   ANTHROPIC_API_KEY=...        for drafting (console.anthropic.com → API keys)
//   LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, then linkedin-token.js writes LINKEDIN_ACCESS_TOKEN, LINKEDIN_TOKEN_EXPIRES, LINKEDIN_PERSON_URN
//   FB_PAGE_ID, FB_PAGE_TOKEN    Facebook Page posting (docs/CONNECT.md)
//   X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET   X posting (docs/CONNECT.md); X_LONG_POSTS=true only with Premium
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID   (a new bot from @BotFather) for approvals on your phone
//   DRAFT_TIME=07:00             (optional) when the daily drafts are written, Abuja time
//
// 0.8.0 (2026-12-18): a monthly plan with Kora's thinking (Calendar in the control room), daily drafts follow it; a weekly
// self-review that writes lessons (rules wait for approval); replies to comments sent in from any channel (control room or
// Telegram, text or screenshot) and to new comments on the Facebook Page; numbers read from Facebook and X; live Kobocent
// numbers from the public summary; script-led videos (server/story.js) that take his own voice note.
// 0.9.0 (2026-12-19): news and trends radar in the plan, refreshed twice a week; every planned video's script sent once the plan is
// approved, voice notes matched by reply or by asking; moving nature (faceless) videos, new card layouts, a clean cut for TikTok;
// TikTok inbox when direct posting is refused; "what helped" on posts that did unusually well; series better + work.
//   PEXELS_API_KEY=...           (optional) free nature clips behind faceless videos; without it Kora draws the scenes
// Not built (the logs say so instead of pretending): posting to Instagram, and LinkedIn numbers (LinkedIn does not share them; type them in).

const fs = require('fs');
const path = require('path');
const linkedin = require('./linkedin');
const facebook = require('./facebook');
const xapi = require('./x');
const youtube = require('./youtube');
const tiktok = require('./tiktok');
const days = require('./days');
const PUBLISHERS = { linkedin: { name: 'LinkedIn', mod: linkedin }, facebook: { name: 'Facebook', mod: facebook }, x: { name: 'X', mod: xapi }, youtube: { name: 'YouTube', mod: youtube }, tiktok: { name: 'TikTok', mod: tiktok } };
const telegram = require('./telegram');
const VERSION = '0.12.0';
const KOBOCENT_NUMBERS = 'https://api.kobocent.com/api/stats/summary'; // public, read-only
const ENV_FILE = path.join(__dirname, '.env');
const OUTBOX = path.join(__dirname, 'outbox.json'); // results not yet delivered: a published post must never be published twice
const STATE = path.join(__dirname, 'state.json');   // { lastDraftDay, unsent: [draft ids waiting for Telegram] }
const MEDIA = path.join(__dirname, 'media');
const photos = require('./photos'); // the photo library (server/photos.js)
const voice = require('./voice'); // his own cloned voice (server/voice.js)

function readEnv() {
  const out = {};
  if (!fs.existsSync(ENV_FILE)) return out;
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
let env = readEnv();
// Writes keys into .env (mode 600) and reloads env. Used by TikTok's connect and token refresh; values are never logged.
function saveEnv(updates) {
  const lines = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => l.trim()) : [];
  const keep = lines.filter((l) => !Object.keys(updates).some((k) => l.startsWith(k + '=')));
  fs.writeFileSync(ENV_FILE, [...keep, ...Object.entries(updates).map(([k, v]) => `${k}=${v}`)].join('\n') + '\n', { mode: 0o600 });
  env = readEnv();
}
const API = () => (env.KORA_API || require('./brand').brand.api).replace(/\/+$/, ''); // Koko: koko.kobocent.com (2026-12-31)
const pending = [];
const log = (level, scope, message, data) => { pending.push({ at: Date.now(), level, scope, message: String(message).slice(0, 1900), data }); console.log(new Date().toISOString(), level, scope, message); };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v), { mode: 0o600 });

async function call(route, body, timeoutMs = 20000) {
  const r = await fetch(`${API()}/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.KORA_WORKER_TOKEN || '') }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(timeoutMs) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${route}: ${r.status} ${j.error || ''}`.trim());
  return j;
}
async function report(result) { const box = readJson(OUTBOX, []); box.push(result); writeJson(OUTBOX, box); await flushOutbox(); }
async function flushOutbox() {
  const box = readJson(OUTBOX, []); const left = [];
  for (const r of box) { try { await call('worker/result', r); } catch { left.push(r); } }
  writeJson(OUTBOX, left);
}

// ── time (Abuja is UTC+1 all year)
const lagos = (ms = Date.now()) => new Date(ms + 3600e3);
const today = () => lagos().toISOString().slice(0, 10);
const hhmm = () => lagos().toISOString().slice(11, 16);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const at = (day, time) => Date.parse(`${day}T${/^\d{2}:\d{2}$/.test(time || '') ? time : '09:00'}:00Z`) - 3600e3; // an Abuja day + time → epoch ms
const firstTime = (settings, p) => (settings.platforms?.[p]?.times || [])[0] || '09:00';
const weekday = () => lagos().getUTCDay(); // 0 Sunday … 1 Monday
function quiet(settings) {
  const { from = '22:00', to = '06:30' } = settings.quiet_hours || {}; const t = hhmm();
  return from > to ? t >= from || t < to : t >= from && t < to;
}

// ── drafting
// LinkedIn every day (founder, 2026-12-30: "Kora shouldn't miss creating a post for me to approve for LinkedIn"). When the day's
// slots have no LinkedIn post and none is already waiting or scheduled for tomorrow, one is added: the LinkedIn series used least
// lately, every other day as commentary on this week's news in his sectors.
const LINKEDIN_SERIES = ['build_notes', 'work', 'nations', 'from2045', 'other', 'money_truths', 'bitya'];
function linkedinSlot(sync, slots) {
  const settings = sync.settings;
  if (!settings.platforms?.linkedin?.enabled || slots.some((x) => x.platform === 'linkedin')) return null;
  const tomorrow = addDays(today(), 1);
  const covered = (sync.recent || []).some((p) => p.platform === 'linkedin' && ['draft', 'approved', 'posting'].includes(p.status)
    && (!p.scheduled_for || lagosDay(Number(p.scheduled_for)) >= tomorrow));
  if (covered) return null;
  const li = (sync.recent || []).filter((p) => p.platform === 'linkedin' && p.status !== 'skipped');
  const lastUse = (k) => { const i = li.findIndex((p) => p.series === k); return i === -1 ? 1e9 : i; };
  const ok = LINKEDIN_SERIES.filter((k) => settings.series?.[k]?.enabled !== false);
  const series = [...(ok.length ? ok : ['other'])].sort((a, b) => lastUse(b) - lastUse(a))[0];
  const trending = Number(today().slice(8)) % 2 === 0; // every other day: commentary on this week's news
  const visual = li.slice(0, 3).filter((p) => p.format && p.format !== 'text').length < 2;
  return { slot: slots.length + 1, series, platform: 'linkedin', formats: visual ? ['image', 'carousel'] : ['text'], trending, linkedin_daily: true,
    scheduled_for: at(tomorrow, firstTime(settings, 'linkedin')) };
}
const lagosDay = (ms) => new Date(ms + 3600e3).toISOString().slice(0, 10);

async function draft(sync, { count, extra, reason, platform, format, linkedinOnly = false }) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not in .env');
  const drafter = await import('./drafter.mjs');
  const settings = sync.settings;
  // This month's plan comes first: items for today and tomorrow (drafted a day ahead so there is time to approve), each
  // already carrying its day and time. Without a plan, the weekly targets decide (planSlots) and key days are added here.
  // "One for this platform now" (control room → Draft one now): a single slot on that platform in that format, outside the plan.
  const items = platform ? [] : (sync.planItems || []).filter((i) => i.day <= addDays(today(), 1));
  let slots, day = null;
  if (platform) {
    const series = drafter.planSlots(settings, sync.recent, 1)[0]?.series || 'build_notes';
    const fmt = ['youtube', 'tiktok'].includes(platform) ? 'video' : format || 'image';
    slots = [{ slot: 1, series, platform, formats: [fmt], ...(extra ? { topic: extra } : {}) }];
  } else if (items.length) {
    slots = items.slice(0, Math.max(count, 6)).map((it, k) => ({ slot: k + 1, series: it.series, platform: it.platform, formats: [it.format], topic: it.topic, why: it.why,
      ...(it.format === 'video' && it.script ? { script: it.script } : {}), trending: !!it.trending, plan_item_id: Number(it.id), scheduled_for: at(it.day, it.slot_time || firstTime(settings, it.platform)),
      ...(it.key_day ? { day: { name: it.key_day, date: it.day, angle: it.topic } } : {}) }));
  } else {
    slots = drafter.planSlots(settings, sync.recent, count);
    const monthPlanned = (sync.plans || []).some((p) => p.month === today().slice(0, 7));
    // A holiday or key day 0–3 days away gets one extra designed post, once, scheduled for the day itself (server/days.js).
    const done = new Set(readJson(STATE, {}).days_done || []);
    const on = (p) => settings.platforms?.[p]?.enabled;
    day = monthPlanned ? null : days.upcoming(today(), 3).find((d) => !done.has(d.key)) || null;
    if (day) { const platform = day.kind === 'industry' ? (on('linkedin') ? 'linkedin' : 'facebook') : (on('facebook') ? 'facebook' : 'linkedin');
      slots.push({ slot: slots.length + 1, series: day.kind === 'faith' ? 'sunday' : 'other', formats: ['image'], day, platform, scheduled_for: at(day.date, firstTime(settings, platform)) }); }
  }
  if (!platform) {
    if (linkedinOnly) slots = [];
    const li = linkedinSlot(sync, slots);
    if (li) { li.slot = slots.length + 1; slots.push(li); }
  }
  if (!slots.length) { log('info', 'drafts', 'No drafts needed: every series is on target this week, and LinkedIn already has a post waiting'); return 0; }
  log('info', 'drafts', `Writing ${slots.length} draft(s) (${reason})`, { slots: slots.map((s) => s.series) });
  const t0 = Date.now();
  const out = await drafter.writeDrafts({ apiKey: env.ANTHROPIC_API_KEY, settings, recent: sync.recent, ideas: sync.ideas, slots, extra, photos: photos.list(), lessons: sync.lessons || [], numbers: await kobocentNumbers() });
  const u = out.usage || {};
  log('info', 'drafts', `Claude wrote ${out.drafts.length} draft(s) in ${Math.round((Date.now() - t0) / 1000)} s`, { model: out.model, input: u.input_tokens, cached: u.cache_read_input_tokens, output: u.output_tokens });

  const ready = [];
  for (const d of out.drafts) {
    let media = []; let vo = null;
    if (d.photo) {
      try { media = await photoMedia(d.photo, d.alt_text); }
      catch (e) { log('warn', 'media', `Could not use the photo ${d.photo}: ${e.message}`); }
    }
    if (!media.length && d.format !== 'text' && (d.slides.length || d.video)) {
      try {
        if (d.format === 'video' && d.video) vo = await voiceOver(d.video, d.platform, voiceFor(d.plan_item_id, d.video));
        media = await renderMedia(d.format, d.slides, d.series, d.alt_text, d.slot, d.video, { voiceFile: vo?.file, voiceKind: vo?.kind, platform: d.platform });
      }
      catch (e) { log('warn', 'media', `Could not render the ${d.format} for "${d.title}", kept it as a text draft: ${e.message}`); d.format = 'text'; }
    }
    ready.push({ platform: d.platform, series: d.series, format: d.format, title: d.title, body: d.body, note: withCredits(d.note, media), idea_id: d.idea_id || null, media, scheduled_for: d.scheduled_for || null, plan_item_id: d.plan_item_id || null, compare: !!vo?.compare });
  }
  const { ids } = await call('worker/drafts', { drafts: ready }, 60000);
  const st = readJson(STATE, {}); st.unsent = [...(st.unsent || []), ...ids.map((id, i) => ({ id, ...ready[i] }))];
  if (day) st.days_done = [...(st.days_done || []), day.key].slice(-100);
  writeJson(STATE, st);
  return ids.length;
}

const withCredits = (note, media) => { const c = (media || []).flatMap((m) => m.credits || []); return c.length ? `Footage: ${c.join(', ')}. ${note || ''}`.slice(0, 500) : note; };
// ── voice notes recorded ahead, for a planned video: kept on the droplet until that video is drafted
const VOICES = path.join(MEDIA, 'voices');
const voiceFor = (item, script) => { const v = item && (readJson(STATE, {}).voices || {})[item]; return v && script && v.hook === script.hook && fs.existsSync(v.file) ? v.file : null; };
function saveVoice(file, name) { fs.mkdirSync(VOICES, { recursive: true }); const f = path.join(VOICES, name + (path.extname(file.path) || '.ogg')); fs.writeFileSync(f, file.data, { mode: 0o600 }); return f; }
// Which voice a video gets: his own recording first, then his cloned voice (two videos in three, per platform), else captions and music.
async function voiceOver(script, platform, own) {
  if (own) return { file: own, kind: 'own' };
  const st = readJson(STATE, {}); const v = st.myVoice;
  if (!v || !v.on || !env.ELEVENLABS_API_KEY) return { file: null, kind: 'none' };
  const n = (st.voiceTurn || {})[platform] || 0;
  if (voice.turn(n) === 'clone') {
    try {
      const file = await voice.speak(env, v.id, require('./story').narration(script), path.join(MEDIA, 'spoken', `${Date.now()}.mp3`));
      bumpTurn(platform); return { file, kind: 'clone' };
    } catch (e) { log('warn', 'voice', `Cloned voice not used, the video has captions and music: ${e.message}`); return { file: null, kind: 'none' }; }
  }
  bumpTurn(platform); return { file: null, kind: 'none', compare: true };
}
function bumpTurn(p) { const st = readJson(STATE, {}); st.voiceTurn = { ...(st.voiceTurn || {}), [p]: ((st.voiceTurn || {})[p] || 0) + 1 }; writeJson(STATE, st); }
const clonedVoice = () => { const v = readJson(STATE, {}).myVoice; return !!(v && v.on && env.ELEVENLABS_API_KEY); };
// /myvoice on Telegram: make (send the notes, get a sample), yes / no (the sample's buttons), on, off, delete.
async function myVoice(action) {
  const say = (t) => telegram.send(env, t);
  const save = (fn) => { const st = readJson(STATE, {}); fn(st); writeJson(STATE, st); };
  const st = readJson(STATE, {});
  if (action === 'on' || action === 'off') {
    if (!st.myVoice) return say('There is no approved copy of your voice yet. Send /myvoice to make one.');
    save((s) => { s.myVoice.on = action === 'on'; }); return say(action === 'on' ? 'Your cloned voice is on: two videos in three without a recording use it.' : 'Your cloned voice is off. Videos without a recording have captions and music.');
  }
  if (action === 'yes') {
    if (!st.trialVoice) return say('That sample is no longer waiting. Send /myvoice to make a new one.');
    const old = st.myVoice?.id; save((s) => { s.myVoice = { id: s.trialVoice, on: true, at: Date.now() }; delete s.trialVoice; });
    if (old) await voice.forget(env, old).catch((e) => log('warn', 'voice', `The older voice was not deleted: ${e.message}`));
    log('info', 'voice', 'Emmanuel approved his cloned voice');
    return say('Done. From the next video, Kora reads for you when you have not recorded. Two in three use your voice and one has captions and music only, so we can compare. A note you record always wins. /myvoice off stops it, /myvoice delete removes it from the voice service.');
  }
  if (action === 'no' || action === 'delete') {
    const key = action === 'no' ? 'trialVoice' : 'myVoice'; const id = action === 'no' ? st.trialVoice : st.myVoice?.id;
    if (!id) return say('There is nothing to delete.');
    if (action === 'delete') save((s) => { s.myVoice.on = false; });
    await voice.forget(env, id); save((s) => { delete s[key]; });
    return say(action === 'no' ? 'Deleted. A minute or two more of clear recordings, in a quiet room, helps most. Then /myvoice again.' : 'Your cloned voice is deleted from the voice service. Your own recordings here are untouched.');
  }
  if (action !== 'make') return say('Use /myvoice, /myvoice on, /myvoice off or /myvoice delete.');
  if (!env.ELEVENLABS_API_KEY) return say('To copy your voice Kora needs an ElevenLabs key. Put ELEVENLABS_API_KEY in server/.env on the droplet (steps in README, "Your cloned voice"), then send /myvoice again. Never paste the key here.');
  if (st.trialVoice) { await voice.forget(env, st.trialVoice).catch(() => {}); save((s) => { delete s.trialVoice; }); }
  await say('Sending your saved voice notes to ElevenLabs to make the copy, about a minute.');
  const { audioSeconds } = require('./story'); const work = path.join(MEDIA, `${Date.now()}-myvoice`);
  const made = await voice.clone(env, MEDIA, { ffmpeg: env.FFMPEG_PATH || 'ffmpeg', audioSeconds, work });
  save((s) => { s.trialVoice = made.id; });
  const f = await voice.speak(env, made.id, voice.SAMPLE, path.join(work, 'sample.mp3'));
  await telegram.sendVoiceSample(env, f, `Made from ${made.files} of your notes (${made.seconds} seconds). Listen: does it sound like you, accent included? Kora uses it only if you say yes.`);
  log('info', 'voice', `Cloned voice made from ${made.files} note(s), waiting for his ear`);
}
async function useVoice(target, file) { // target: 'i12' (a planned video) or 'p9' (a draft)
  const id = Number(target.slice(1));
  if (target[0] === 'p') { await telegram.send(env, `Got your voice for #${id}. Kora is re-cutting the video to it, about a minute.`); return telegramVoice(id, { data: fs.readFileSync(file), path: file }); }
  const { items } = await call('worker/voice-targets', {}); const it = items.find((x) => Number(x.id) === id);
  if (!it) throw new Error('That video is no longer waiting in the plan (it may be drafted already: reply to the draft instead)');
  const st = readJson(STATE, {}); st.voices = { ...(st.voices || {}), [id]: { file, hook: it.script.hook } }; writeJson(STATE, st);
  const left = items.filter((x) => !voiceFor(x.id, x.script)).length;
  await telegram.send(env, `🎙 Saved for ${telegram.scriptLabel(it)}. Kora puts your voice on it when she makes the video, the day before. ${left ? `${left} script(s) still without a voice note.` : 'Every script has your voice now.'}`);
}
async function looseVoice(item, file) {
  const st = readJson(STATE, {}); const n = (st.voiceN || 0) + 1; st.voiceN = n; writeJson(STATE, st);
  const saved = saveVoice(file, `note-${n}-${Date.now()}`);
  if (item) return useVoice('i' + item, saved);
  const { items, posts } = await call('worker/voice-targets', {});
  const targets = [...items.map((x) => ({ key: 'i' + x.id, label: (voiceFor(x.id, x.script) ? '✅ ' : '') + telegram.scriptLabel(x) })), ...posts.map((p) => ({ key: 'p' + p.id, label: `Draft #${p.id} · ${p.platform} · ${p.title || ''}` }))];
  if (!targets.length) return telegram.send(env, 'No video is waiting for a voice note right now. Scripts arrive when you approve the month plan.');
  const s2 = readJson(STATE, {}); s2.loose = { ...(s2.loose || {}), [n]: saved }; for (const k of Object.keys(s2.loose).slice(0, -40)) delete s2.loose[k]; writeJson(STATE, s2);
  await telegram.askWhichVideo(env, n, targets);
}
async function pickVoice(n, target) {
  if (!/^[ip]\d+$/.test(target)) return;
  const f = (readJson(STATE, {}).loose || {})[n]; if (!f || !fs.existsSync(f)) throw new Error('That voice note is no longer here, send it again');
  await useVoice(target, f);
}
// Writes the scripts that are missing for planned videos, saves them in the plan and sends them. resend: also the ones sent before.
async function scripts(sync, { all = false, resend = false } = {}) {
  const need = (sync.scriptItems || []).filter((i) => all || i.plan_status === 'approved').slice(0, 12); let made = [];
  if (need.length) {
    const drafter = await import('./drafter.mjs');
    made = await drafter.videoScripts({ apiKey: env.ANTHROPIC_API_KEY, lessons: sync.lessons || [], items: need, photos: photos.list(), numbers: await kobocentNumbers() });
    await call('worker/scripts', { items: made }, 30000); log('info', 'scripts', `Wrote ${made.length} video script(s)`);
  }
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return `${made.length} script(s) written (Calendar shows them)`;
  const { items } = await call('worker/voice-targets', {}); const ids = new Set(made.map((m) => Number(m.id))); const send = resend ? items : items.filter((i) => ids.has(Number(i.id)));
  if (send.length) await telegram.send(env, `🎬 ${send.length} video script(s) follow, one message each. Reply to each with a voice note, or record them all and send them in any order: Kora asks which video each one is for.`);
  for (const it of send) await telegram.sendScript(env, it, { recorded: !!voiceFor(it.id, it.script), cloned: clonedVoice() });
  return send.length ? `${send.length} script(s) sent to Telegram` : 'No planned videos need a script';
}

// ── news and trends, Mondays and Thursdays: the plan's radar, and a real story for the trending slots of the coming days
async function radar(sync, force) {
  const st = readJson(STATE, {});
  if (!force && (![1, 4].includes(weekday()) || st.radarDay === today() || hhmm() < '05:30')) return null;
  const month = today().slice(0, 7); if (!(sync.plans || []).some((p) => p.month === month)) return 'No plan for this month yet';
  st.radarDay = today(); writeJson(STATE, st);
  const drafter = await import('./drafter.mjs');
  const slots = (sync.planItems || []).filter((i) => i.trending && i.source === 'kora' && i.day >= today());
  const out = await drafter.newsRadar({ apiKey: env.ANTHROPIC_API_KEY, lessons: sync.lessons || [], slots, recent: sync.recent || [] });
  await call('worker/radar', { month, radar: out.radar, fills: out.fills });
  for (const f of out.fills) { const it = (sync.planItems || []).find((i) => Number(i.id) === f.item_id); if (it) { it.topic = f.topic; it.why = f.why; } } // today's drafts use it too
  return `News scan: ${out.radar.length} stories, ${out.fills.length} trending slot(s) given a story`;
}

// ── a post at least 3 times the usual on its platform, with no reason given: ask once what helped
async function askOutliers(sync) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || quiet(sync.settings)) return;
  const st = readJson(STATE, {}); const asked = new Set(st.askedHelped || []);
  for (const p of outliers(sync.recent || [])) {
    if (p.helped || asked.has(Number(p.id))) continue;
    await telegram.askHelped(env, p); asked.add(Number(p.id)); log('info', 'learning', `#${p.id} did far better than usual: asked what helped`);
  }
  const s2 = readJson(STATE, {}); s2.askedHelped = [...asked].slice(-100); writeJson(STATE, s2);
}
function outliers(recent) {
  const out = [];
  for (const pf of new Set(recent.map((p) => p.platform))) {
    const rows = recent.filter((p) => p.platform === pf && p.status === 'published' && p.has_numbers); if (rows.length < 4) continue;
    const e = rows.map((p) => Number(p.engagements) || 0).sort((a, b) => a - b); const mid = e[Math.floor((e.length - 1) / 2)];
    out.push(...rows.filter((p) => Number(p.engagements) >= Math.max(10, 3 * mid)));
  }
  return out;
}

// One of Emmanuel's real photos as the post's image (copied, so the library file is never changed), with a preview in the control room.
async function photoMedia(file, alt) {
  const src = await photos.fileFor(file);
  const dir = path.join(MEDIA, `${Date.now()}-photo`); fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, path.basename(src)); fs.copyFileSync(src, dest);
  const mime = /\.png$/i.test(dest) ? 'image/png' : 'image/jpeg';
  const m = { kind: 'image', mime, file: dest, alt, photo: true };
  if (fs.statSync(dest).size <= 3e6) {
    const up = await call('worker/media', { mime, data: fs.readFileSync(dest).toString('base64') }, 60000).catch((e) => { log('warn', 'media', `Preview upload failed: ${e.message}`); return null; });
    if (up) m.url = up.url;
  }
  return [m];
}

// Renders slides into image(s) or a video on the droplet, and stores a preview copy in the control room.
async function renderMedia(format, slides, series, alt, tag = 0, video = null, { voiceFile = null, voiceKind = null, platform = '' } = {}) {
  const render = require('./render');
  const dir = path.join(MEDIA, `${Date.now()}-${tag}`); const media = [];
  if (format === 'video' && video) {
    const v = await require('./story').renderStory(video, dir, { series, look: video.look, voiceFile, clean: platform === 'tiktok', pexelsKey: env.PEXELS_API_KEY || '', photoFile: (f) => photos.fileFor(f) });
    const m = { kind: 'video', mime: 'video/mp4', file: v.file, alt, spec: v.spec, seconds: v.seconds, voice: !!voiceFile, voice_kind: voiceKind || (voiceFile ? 'own' : 'none'), credits: v.credits };
    const up = await call('worker/media', { mime: 'video/mp4', data: fs.readFileSync(v.preview).toString('base64') }, 60000).catch((e) => { log('warn', 'media', `Preview upload failed: ${e.message}`); return null; });
    if (up) m.url = up.url;
    return [m];
  }
  if (format === 'video') {
    const v = await render.renderVideo(slides, dir, { series });
    media.push({ kind: 'video', mime: 'video/mp4', file: v.file, alt });
  } else {
    for (const f of await render.renderSlides(slides, dir, { series })) media.push({ kind: 'image', mime: 'image/png', file: f.file, alt });
  }
  for (const m of media) {
    if (fs.statSync(m.file).size > 3e6) continue;
    const up = await call('worker/media', { mime: m.mime, data: fs.readFileSync(m.file).toString('base64') }, 60000).catch((e) => { log('warn', 'media', `Preview upload failed: ${e.message}`); return null; });
    if (up) m.url = up.url;
  }
  return media;
}

// Every draft still waiting for approval goes to Telegram (used after /start, or from the control room).
async function sendWaiting(ids) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) throw new Error('TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not in .env');
  const { posts } = await call('worker/waiting', { ids: ids || [] });
  let n = 0;
  for (const p of posts) { if (p.status !== 'draft') continue; await telegram.sendDraft(env, p); n++; }
  const st = readJson(STATE, {}); st.unsent = []; writeJson(STATE, st);
  return n;
}

async function sendUnsent(settings) {
  const st = readJson(STATE, {}); if (!(st.unsent || []).length) return;
  if (!settings.telegram_approvals || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) { st.unsent = []; writeJson(STATE, st); return; }
  if (quiet(settings)) return; // they wait for the morning
  const left = [];
  for (const d of st.unsent) {
    try { await telegram.sendDraft(env, d); } catch (e) { log('warn', 'telegram', `Draft #${d.id} not sent to Telegram: ${e.message}`); if ((d.tries = (d.tries || 0) + 1) < 5) left.push(d); }
  }
  st.unsent = left; writeJson(STATE, st);
}

// ── publishing
async function publish(post) {
  const p = PUBLISHERS[post.platform];
  if (!p) return report({ id: post.id, ok: false, error: `Posting to ${post.platform} is not built yet. Post it by hand, then tap “I posted it by hand”.` });
  const acct = p.mod.account(env);
  if (!acct.connected) return report({ id: post.id, ok: false, error: acct.last_error || `${p.name} is not connected` });
  try {
    const out = await p.mod.publish(env, post, { onSave: saveEnv });
    const { note, ...ids } = out; // note is for Telegram only
    await report({ id: post.id, ok: true, ...ids });
    log('info', 'publish', `#${post.id} is live on ${p.name}`, out);
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) telegram.send(env, `#${post.id} is live on ${p.name}${out.external_url ? ': ' + out.external_url : ''}${note ? '\n' + note : ''}`).catch(() => {});
  } catch (e) {
    // The platform answered with an error before the post was created, so nothing went out: report failed (a person decides whether to retry)
    await report({ id: post.id, ok: false, error: e.message });
    if (e.inbox) { // TikTok: the video is in his inbox, he finishes it in the app
      log('info', 'publish', `#${post.id} is in the TikTok inbox`);
      if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) await telegram.send(env, `#${post.id}: ${e.message}\n\nThe caption is in the next message (long-press to copy).`).then(() => telegram.send(env, e.caption)).catch(() => {});
      return;
    }
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) telegram.send(env, `#${post.id} could not be posted: ${e.message}`).catch(() => {});
  }
}

async function command(c, sync) {
  let ok = true, result = '';
  try {
    if (c.command === 'check_accounts') {
      const lines = [];
      for (const { name, mod } of Object.values(PUBLISHERS)) {
        const a = mod.account(env);
        lines.push(name + ': ' + (a.connected ? await mod.whoami(env, saveEnv).catch((e) => 'not working: ' + e.message) : a.last_error));
      }
      result = lines.join(' · ');
    }
    else if (c.command === 'tiktok_connect') {
      // The one-time code from TikTok's callback (control room → Connect TikTok). Never logged; useless without the secret.
      if (!env.TIKTOK_CLIENT_KEY || !env.TIKTOK_CLIENT_SECRET) throw new Error('Put TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in .env first');
      const r = await tiktok.connect(env, String(c.args?.code || ''));
      saveEnv(r.save);
      result = `TikTok connected as ${r.name}. Posting permission: ${r.canPost ? 'yes' : 'NO (tick video.publish in the TikTok app)'}`;
    }
    else if (c.command === 'telegram_test') { await telegram.send(env, 'Kora: test message from the agents droplet.'); result = 'Sent'; }
    else if (c.command === 'draft_now') {
      const platform = ['linkedin', 'x', 'facebook', 'instagram', 'tiktok', 'youtube'].includes(c.args?.platform) ? c.args.platform : null;
      const format = ['text', 'image', 'carousel', 'video'].includes(c.args?.format) ? c.args.format : null;
      const n = await draft(sync, { count: Math.min(6, Number(c.args?.count) || sync.settings.drafts_per_day || 3), extra: c.args?.note, reason: platform ? `one ${format || ''} for ${platform}, asked now` : 'asked from the control room', platform, format });
      await sendUnsent({ ...sync.settings, quiet_hours: { from: '00:00', to: '00:00' } }); // asked for now: send now
      result = n ? `${n} new draft(s) waiting for approval` : 'No drafts needed: every series is on target this week';
    } else if (c.command === 'send_drafts') {
      const n = await sendWaiting(); result = n ? `Sent ${n} draft(s) to Telegram` : 'No drafts are waiting';
    } else if (c.command === 'make_visual') {
      if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not in .env');
      const id = Number(c.args?.post_id); const { posts } = await call('worker/waiting', { ids: [id] });
      const post = posts[0]; if (!post) throw new Error(`Post #${id} was not found`);
      const drafter = await import('./drafter.mjs');
      const v = await drafter.makeVisual({ apiKey: env.ANTHROPIC_API_KEY, post, format: c.args?.format, lessons: sync.lessons || [], photos: photos.list() });
      const vo = v.format === 'video' && v.video ? await voiceOver(v.video, post.platform, null) : null;
      const media = await renderMedia(v.format, v.slides, post.series, v.alt_text, id, v.video, { voiceFile: vo?.file, voiceKind: vo?.kind, platform: post.platform });
      await call('worker/post-media', { id, format: v.format, media }, 30000);
      result = `#${id} now has a ${v.format}`;
      if (post.status === 'draft' && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) await telegram.sendDraft(env, { ...post, format: v.format, media, compare: !!vo?.compare }).catch(() => {});
    } else if (c.command === 'plan_month') {
      const month = /^\d{4}-\d{2}$/.test(c.args?.month || '') ? c.args.month : today().slice(0, 7);
      result = await planMonth(sync, month);
    } else if (c.command === 'video_scripts') {
      result = await scripts(sync, { all: true, resend: true });
    } else if (c.command === 'scan_news') {
      result = await radar(sync, true);
    } else if (c.command === 'review_now') {
      result = await review(sync, true);
    } else if (c.command === 'refresh_metrics') {
      result = await refreshMetrics(sync);
    } else if (c.command === 'check_comments') {
      result = await pollFacebookComments(sync, true);
    } else { ok = false; result = `${c.command.replace(/_/g, ' ')} is not built yet in worker ${VERSION}.`; }
  } catch (e) { ok = false; result = e.message; }
  await call('worker/command', { id: c.id, ok, result }).catch(() => {});
  log(ok ? 'info' : 'warn', 'command', `${c.command}: ${result}`);
}

// New photos without a caption get one from Claude (what is visible only), a few per minute.
async function captionNewPhotos() {
  if (!env.ANTHROPIC_API_KEY) return;
  const todo = photos.uncaptioned().slice(0, 3); if (!todo.length) return;
  const drafter = await import('./drafter.mjs');
  for (const f of todo) {
    const caption = await drafter.describePhoto({ apiKey: env.ANTHROPIC_API_KEY, jpeg: await photos.preview(f) });
    photos.setCaption(f, caption, true);
    log('info', 'photos', `Captioned ${f}: ${caption}`);
  }
}

// ── live Kobocent numbers (public summary), at most every 6 hours
async function kobocentNumbers() {
  const st = readJson(STATE, {});
  if (st.numbers && Date.now() - (st.numbersAt || 0) < 6 * 3600e3) return st.numbers;
  try {
    const r = await fetch(env.KOBOCENT_NUMBERS_URL || KOBOCENT_NUMBERS, { headers: { 'User-Agent': 'kora-worker' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const n = await r.json(); const s2 = readJson(STATE, {}); s2.numbers = n; s2.numbersAt = Date.now(); writeJson(STATE, s2); return n;
  } catch (e) { log('warn', 'numbers', `Kobocent numbers not read: ${e.message}`); return st.numbers || null; }
}

// ── the month plan
async function planMonth(sync, month) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not in .env');
  const drafter = await import('./drafter.mjs');
  const from = month === today().slice(0, 7) ? today() : month + '-01';
  const [y, m] = month.split('-').map(Number);
  const keyDays = days.inMonth(y, m).filter((d) => d.date >= from);
  const review = await call('worker/review-data', {}, 30000).catch(() => null);
  const notes = (sync.plans || []).find((p) => p.month === month)?.notes || '';
  const t0 = Date.now();
  const plan = await drafter.planMonth({ apiKey: env.ANTHROPIC_API_KEY, month, from, settings: sync.settings, days: keyDays, lessons: sync.lessons || [], review, numbers: await kobocentNumbers(), ideas: sync.ideas, notes, photos: photos.list() });
  await call('worker/plan', { month, thinking: plan.thinking, summary: { ...plan.summary, key_days: keyDays.map(({ date, name, kind }) => ({ date, name, kind })) }, items: plan.items }, 60000);
  log('info', 'plan', `Planned ${month}: ${plan.items.length} posts in ${Math.round((Date.now() - t0) / 1000)} s`);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) telegram.send(env, `Kora planned ${month}: ${plan.items.length} posts.\n\n${String(plan.thinking).slice(0, 1500)}\n\nOpen Calendar in the control room to read the whole plan, move or change posts, and approve it. When you approve it, every video script comes here so you can record your voice-overs.`).catch(() => {});
  return `Planned ${month}: ${plan.items.length} posts`;
}

// ── weekly self-review (Mondays, once a week)
async function review(sync, force) {
  const st = readJson(STATE, {});
  if (!force && (weekday() !== 1 || st.reviewWeek === sync.week || hhmm() < (env.DRAFT_TIME || '07:00'))) return null;
  st.reviewWeek = sync.week; writeJson(STATE, st);
  const drafter = await import('./drafter.mjs');
  const data = await call('worker/review-data', {}, 30000);
  const out = await drafter.weeklyReview({ apiKey: env.ANTHROPIC_API_KEY, week: sync.week, review: data, lessons: sync.lessons || [] });
  await call('worker/lessons', { week: sync.week, lessons: out.lessons });
  const rules = out.lessons.filter((l) => l.kind === 'rule').length;
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) telegram.send(env, `Kora's weekly review (${sync.week}):\n\n${out.summary}${rules ? `\n\n${rules} proposed rule change(s) wait for you in the control room → Learning.` : ''}`).catch(() => {});
  return `Review ${sync.week}: ${out.lessons.length} lesson(s), ${rules} rule(s) to approve`;
}

// ── numbers from Facebook, X and YouTube (once a day, or when asked)
async function refreshMetrics(sync) {
  const out = []; const notes = [];
  for (const [p, mod] of [['facebook', facebook], ['x', xapi], ['youtube', youtube]]) {
    const posts = (sync.tracked || []).filter((x) => x.platform === p);
    if (!posts.length || !mod.account(env).connected || !mod.metrics) continue;
    try { const m = await mod.metrics(env, posts); out.push(...m); notes.push(`${p}: ${m.length}`); } catch (e) { notes.push(`${p}: ${e.message.slice(0, 120)}`); }
  }
  if (out.length) await call('worker/metrics', { metrics: out });
  const st = readJson(STATE, {}); st.metricsDay = today(); writeJson(STATE, st);
  return notes.length ? 'Numbers read: ' + notes.join(' · ') : 'No Facebook or X posts from Kora in the last 30 days';
}

// ── comments: reply options for comments sent in; new comments on the Facebook Page; posting approved Page replies
async function answerComments(sync) {
  if (!env.ANTHROPIC_API_KEY) return;
  const drafter = await import('./drafter.mjs');
  // Facebook comments on Kora's posts: Kora answers the safe ones herself and brings only those that need Emmanuel (founder,
  // 2026-12-18). A comment he sent in himself (any channel) always comes back to him with options: Kora cannot post there.
  const tg = env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID;
  const st = readJson(STATE, {}); const day = today();
  if (st.autoDay !== day) { st.autoDay = day; st.autoN = 0; }
  st.autoThread = st.autoThread || {};
  for (const c of sync.comments || []) {
    try {
      const r = await drafter.replyOptions({ apiKey: env.ANTHROPIC_API_KEY, lessons: sync.lessons || [], channel: c.channel, author: c.author || '', comment: c.comment, postBody: c.post_body || c.post_ref || '', context: c.context || '', note: c.note || '' });
      const onFb = c.channel === 'facebook' && c.external_comment_id && c.source === 'kora' && !c.note; // "Try again" with a note means he is handling it
      const thread = `${c.post_id}:${String(c.author || '').toLowerCase()}`;
      let decision = r.decision, reason = r.reason || '';
      if (onFb && decision === 'reply' && sync.settings?.auto_reply?.facebook === false) { decision = 'needs_emmanuel'; reason = 'Auto replies are off (Controls)'; }
      if (onFb && decision === 'reply' && (st.autoThread[thread] || 0) >= 2) { decision = 'needs_emmanuel'; reason = 'A back-and-forth with the same person: your turn'; }
      if (onFb && decision === 'reply' && st.autoN >= 30) { decision = 'needs_emmanuel'; reason = '30 automatic replies today already'; }
      const auto = onFb && decision === 'reply' ? r.options[r.best]?.text : null;
      await call('worker/comment-replies', { id: c.id, replies: r.options, author: r.author || c.author || null, decision, attention: decision === 'reply' ? null : reason, auto_text: auto, skip: onFb && decision === 'no_reply' });
      if (auto) { st.autoN++; st.autoThread[thread] = (st.autoThread[thread] || 0) + 1; log('info', 'comments', `Kora will answer Facebook comment #${c.id} herself`); }
      else if (onFb && decision === 'no_reply') log('info', 'comments', `No reply to Facebook comment #${c.id}: ${reason || 'spam'}`);
      else {
        if (tg) await telegram.sendComment(env, { ...c, replies: r.options, advice: decision === 'needs_emmanuel' && reason ? `Needs you: ${reason}${r.advice ? '. ' + r.advice : ''}` : r.advice }).catch((e) => log('warn', 'telegram', e.message));
        log('info', 'comments', `Replies ready for comment #${c.id} (${c.channel})${decision === 'needs_emmanuel' ? ': needs you' : ''}`);
      }
    } catch (e) { await call('worker/comment-replies', { id: c.id, error: e.message }).catch(() => {}); log('warn', 'comments', `Comment #${c.id}: ${e.message}`); }
  }
  const keys = Object.keys(st.autoThread); if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete st.autoThread[k];
  writeJson(STATE, st);
  for (const c of sync.fbReplies || []) {
    try {
      const r = await facebook.replyToComment(env, c.external_comment_id, c.chosen); await call('worker/comment-posted', { id: c.id, ok: true, ...r });
      log('info', 'comments', `Replied to Facebook comment #${c.id}${c.replied_by === 'kora' ? ' (Kora, on her own)' : ''}`);
      if (tg && c.replied_by === 'kora' && !quiet(sync.settings || {})) telegram.send(env, `Kora replied on Facebook\n${c.author || 'Someone'}: "${String(c.comment || '').slice(0, 200)}"\nKora: "${String(c.chosen).slice(0, 400)}"\n(Control room → Replies → Kora replied)`).catch(() => {});
    } catch (e) { await call('worker/comment-posted', { id: c.id, ok: false, error: e.message }).catch(() => {}); if (tg) telegram.send(env, `The reply to comment #${c.id} was not posted: ${e.message}`).catch(() => {}); }
  }
}
async function pollFacebookComments(sync, force) {
  const st = readJson(STATE, {});
  if (!force && Date.now() - (st.fbCommentsAt || 0) < 30 * 60e3) return null;
  st.fbCommentsAt = Date.now(); writeJson(STATE, st);
  if (!facebook.account(env).connected) return 'Facebook is not connected';
  const posts = (sync.tracked || []).filter((p) => p.platform === 'facebook' && Number(p.published_at) > Date.now() - 14 * 86400e3);
  if (!posts.length) return 'No Facebook posts from Kora in the last 14 days';
  const found = await facebook.newComments(env, posts);
  const r = found.length ? await call('worker/comments-found', { comments: found }) : { ids: [] };
  return `Facebook: ${r.ids.length} new comment(s) on ${posts.length} post(s)`;
}
// From Telegram: a comment pasted or screenshotted
async function telegramComment({ channel, comment = '', context = '', image = null }) {
  const drafter = await import('./drafter.mjs');
  const sync = lastSync || {};
  const r = await drafter.replyOptions({ apiKey: env.ANTHROPIC_API_KEY, lessons: sync.lessons || [], channel, comment, context, image });
  const { id } = await call('worker/comment-new', { channel, author: r.author || null, comment: r.comment || comment, context, replies: r.options });
  await telegram.sendComment(env, { id, channel, author: r.author, comment: r.comment || comment, replies: r.options, advice: r.advice });
}
// From Telegram: his voice on a video draft
async function telegramVoice(id, file) {
  const { posts } = await call('worker/waiting', { ids: [id] });
  const post = posts[0]; if (!post) throw new Error(`Draft #${id} was not found`);
  const v = (post.media || []).find((m) => m.kind === 'video' && m.spec && fs.existsSync(m.spec));
  if (!v) { await telegram.send(env, `#${id} has no script video on the server to re-cut. Tap "New visual" → video in the control room first.`); return; }
  const spec = JSON.parse(fs.readFileSync(v.spec, 'utf8'));
  const dir = path.join(MEDIA, `${Date.now()}-voice-${id}`); fs.mkdirSync(dir, { recursive: true });
  const voiceFile = path.join(dir, 'voice' + (path.extname(file.path) || '.ogg')); fs.writeFileSync(voiceFile, file.data);
  const media = await renderMedia('video', [], post.series, v.alt, id, spec, { voiceFile, platform: post.platform });
  await call('worker/post-media', { id, format: 'video', media }, 30000);
  log('info', 'media', `#${id} re-cut to Emmanuel's voice (${media[0].seconds} s)`);
  await telegram.sendDraft(env, { ...post, format: 'video', media });
}

// ── one cycle
async function cycle() {
  env = readEnv();
  if (!env.KORA_WORKER_TOKEN) { console.log('KORA_WORKER_TOKEN is missing from .env (control room → Security → Worker token).'); return; }
  await flushOutbox();
  const sync = await call('worker/sync', { worker: 'agents', version: VERSION, info: { node: process.version, uptime_s: Math.round(process.uptime()), mem_mb: Math.round(process.memoryUsage().rss / 1048576), drafting: !!env.ANTHROPIC_API_KEY, telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID), tiktok_client_key: env.TIKTOK_CLIENT_KEY || null }, accounts: Object.values(PUBLISHERS).map(({ mod }) => mod.account(env)) });
  lastSync = sync;
  for (const c of sync.commands || []) await command(c, sync);
  for (const p of sync.due || []) await publish(p);

  if (!sync.settings.paused && env.ANTHROPIC_API_KEY) await radar(sync).then((r) => r && log('info', 'radar', r)).catch((e) => log('warn', 'radar', `News scan failed: ${e.message}`));

  // the daily drafts: once a day after DRAFT_TIME, unless paused or drafts are already piling up unread
  const s = sync.settings; const st = readJson(STATE, {});
  const due = hhmm() >= (env.DRAFT_TIME || '07:00') && st.lastDraftDay !== today();
  if (due && !s.paused && s.drafts_per_day > 0 && env.ANTHROPIC_API_KEY) {
    st.lastDraftDay = today(); writeJson(STATE, st); // set first: a failure is not retried every minute
    if (sync.waitingDrafts >= s.drafts_per_day * 3) { log('info', 'drafts', `Skipped today's drafts: ${sync.waitingDrafts} are still waiting for you (LinkedIn still gets its daily one)`);
      await draft(sync, { count: 0, reason: 'linkedin daily', linkedinOnly: true }).catch((e) => log('error', 'drafts', `LinkedIn draft failed: ${e.message}`)); }
    else await draft(sync, { count: s.drafts_per_day, reason: 'daily' }).catch((e) => log('error', 'drafts', `Drafting failed: ${e.message}`));
  }
  await sendUnsent(s);
  if (!s.paused && env.ANTHROPIC_API_KEY) {
    // a plan for this month (or next, from the 24th), once a day at most if it fails
    const st2 = readJson(STATE, {});
    if (sync.needPlan && (st2.planTried || {})[sync.needPlan] !== today()) {
      st2.planTried = { ...(st2.planTried || {}), [sync.needPlan]: today() }; writeJson(STATE, st2);
      await planMonth(sync, sync.needPlan).catch((e) => log('error', 'plan', `Planning ${sync.needPlan} failed: ${e.message}`));
    }
    // scripts for the approved plan's videos (a failed try waits for the next day)
    const need = (sync.scriptItems || []).filter((i) => i.plan_status === 'approved').map((i) => i.id).join(',');
    const st3 = readJson(STATE, {});
    if (need && st3.scriptsTried !== today() + ':' + need) {
      st3.scriptsTried = today() + ':' + need; writeJson(STATE, st3);
      await scripts(sync).catch((e) => log('error', 'scripts', `Writing video scripts failed: ${e.message}`));
    }
    await askOutliers(sync).catch((e) => log('warn', 'learning', e.message));
    await review(sync).catch((e) => log('error', 'review', `Weekly review failed: ${e.message}`));
    await answerComments(sync).catch((e) => log('warn', 'comments', e.message));
  }
  await pollFacebookComments(sync).catch((e) => log('warn', 'comments', e.message));
  if (readJson(STATE, {}).metricsDay !== today() && hhmm() >= '06:00') await refreshMetrics(sync).then((r) => log('info', 'metrics', r)).catch((e) => log('warn', 'metrics', e.message));
  await captionNewPhotos().catch((e) => log('warn', 'photos', `Captioning failed: ${e.message}`));
  // drafts approved, skipped or posted in the control room: their Telegram buttons close too
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) await telegram.settle(env, (ids) => call('worker/waiting', { ids }).then((r) => r.posts || [])).catch((e) => log('warn', 'telegram', `Could not update approved drafts: ${e.message}`));
  if (pending.length) { const batch = pending.splice(0, 100); await call('worker/logs', { logs: batch }).catch(() => pending.unshift(...batch)); }
}

let running = false;
let lastSync = null;
// The control room's database (Neon) sleeps after 5 quiet minutes. Asked every minute it never slept and used the whole month's
// free compute (2026-12-30). So the worker checks in every SYNC_MINUTES (default 20), and earlier when an approved post is due or
// something just happened (a Telegram approval, commands, posts going out). Telegram taps are still read at once.
let nextRun = 0;
const wakeSoon = () => { nextRun = 0; };
async function tick() {
  if (running || Date.now() < nextRun) return; running = true;
  try { await cycle(); } catch (e) { console.error(new Date().toISOString(), 'cycle failed:', e.message); }
  finally {
    running = false;
    const every = Math.max(1, Number(readEnv().SYNC_MINUTES) || 20) * 60e3;
    const busy = lastSync && ((lastSync.commands || []).length || (lastSync.due || []).length);
    const due = Number(lastSync?.nextDue) || 0;
    nextRun = busy ? Date.now() + 60e3 : Math.min(Date.now() + every, due > Date.now() ? due + 5e3 : Infinity);
  }
}
// Telegram taps and replies are read continuously (long poll), separately from the minute cycle.
async function telegramLoop() {
  for (;;) {
    env = readEnv();
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || !env.KORA_WORKER_TOKEN) { await new Promise((r) => setTimeout(r, 60e3)); continue; }
    try {
      await telegram.poll(env, (action, id, body) => call('worker/decision', { action, id, body }).then((r) => { if (action === 'approve') wakeSoon(); return r; }), log, 25, () => sendWaiting().catch((e) => log('warn', 'telegram', e.message)), {
        commentDecision: (id, action, n, text) => call('worker/comment-decision', { id, action: action === 'pick' ? 'pick' : action, n, text }),
        onComment: (c) => telegramComment(c).catch((e) => telegram.send(env, 'Kora could not answer that comment: ' + e.message).catch(() => {})),
        onLooseVoice: (item, file) => looseVoice(item, file).catch((e) => telegram.send(env, `Could not use that voice note: ${e.message}`).catch(() => {})),
        onVoicePick: (n, target) => pickVoice(n, target).catch((e) => telegram.send(env, `Could not use that voice note: ${e.message}`).catch(() => {})),
        onHelped: (id, text) => call('worker/helped', { id, text }),
        onScripts: async () => { const { items } = await call('worker/voice-targets', {}); if (!items.length) return telegram.send(env, 'No planned video has a script yet. They are written when you approve the month plan.'); for (const it of items) await telegram.sendScript(env, it, { recorded: !!voiceFor(it.id, it.script), cloned: clonedVoice() }); },
        onMyVoice: (a) => myVoice(a).catch((e) => { log('warn', 'voice', e.message); return telegram.send(env, `Your voice: ${e.message}`).catch(() => {}); }),
        onVoice: (id, file) => telegramVoice(id, file).catch((e) => telegram.send(env, `Could not put your voice on #${id}: ${e.message}`).catch(() => {})),
      });
    }
    catch (e) { console.error(new Date().toISOString(), 'telegram poll:', e.message); await new Promise((r) => setTimeout(r, 15e3)); }
  }
}
log('info', 'worker', `Kora worker ${VERSION} started`);
tick(); setInterval(tick, 60e3);
telegramLoop();
