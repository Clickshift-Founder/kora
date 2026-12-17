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
// Not built yet (the logs say so instead of pretending): publishing to Instagram, TikTok and YouTube (post those by
// hand and mark them posted), and reading numbers (LinkedIn does not share personal post numbers with apps; type them in).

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
const VERSION = '0.7.0';
const ENV_FILE = path.join(__dirname, '.env');
const OUTBOX = path.join(__dirname, 'outbox.json'); // results not yet delivered: a published post must never be published twice
const STATE = path.join(__dirname, 'state.json');   // { lastDraftDay, unsent: [draft ids waiting for Telegram] }
const MEDIA = path.join(__dirname, 'media');
const photos = require('./photos'); // the photo library (server/photos.js)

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
const API = () => (env.KORA_API || 'https://kora.theemmanuelohanwe.com/api/kora').replace(/\/+$/, '');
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
function quiet(settings) {
  const { from = '22:00', to = '06:30' } = settings.quiet_hours || {}; const t = hhmm();
  return from > to ? t >= from || t < to : t >= from && t < to;
}

// ── drafting
async function draft(sync, { count, extra, reason }) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not in .env');
  const drafter = await import('./drafter.mjs');
  const settings = sync.settings;
  const slots = drafter.planSlots(settings, sync.recent, count);
  // A holiday or key day 0–2 days away gets one extra designed post, once (server/days.js).
  const done = new Set(readJson(STATE, {}).days_done || []);
  const on = (p) => settings.platforms?.[p]?.enabled;
  const day = days.upcoming(today(), 2).find((d) => !done.has(d.key));
  if (day) slots.push({ slot: slots.length + 1, series: day.kind === 'faith' ? 'sunday' : 'other', formats: ['image'], day,
    platform: day.kind === 'industry' ? (on('linkedin') ? 'linkedin' : 'facebook') : (on('facebook') ? 'facebook' : 'linkedin') });
  if (!slots.length) { log('info', 'drafts', 'No drafts needed: every series is on target this week'); return 0; }
  log('info', 'drafts', `Writing ${slots.length} draft(s) (${reason})`, { slots: slots.map((s) => s.series) });
  const t0 = Date.now();
  const out = await drafter.writeDrafts({ apiKey: env.ANTHROPIC_API_KEY, settings, recent: sync.recent, ideas: sync.ideas, slots, extra, photos: photos.list() });
  const u = out.usage || {};
  log('info', 'drafts', `Claude wrote ${out.drafts.length} draft(s) in ${Math.round((Date.now() - t0) / 1000)} s`, { model: out.model, input: u.input_tokens, cached: u.cache_read_input_tokens, output: u.output_tokens });

  const ready = [];
  for (const d of out.drafts) {
    let media = [];
    if (d.photo) {
      try { media = await photoMedia(d.photo, d.alt_text); }
      catch (e) { log('warn', 'media', `Could not use the photo ${d.photo}: ${e.message}`); }
    }
    if (!media.length && d.format !== 'text' && d.slides.length) {
      try { media = await renderMedia(d.format, d.slides, d.series, d.alt_text, d.slot); }
      catch (e) { log('warn', 'media', `Could not render the ${d.format} for "${d.title}", kept it as a text draft: ${e.message}`); d.format = 'text'; }
    }
    ready.push({ platform: d.platform, series: d.series, format: d.format, title: d.title, body: d.body, note: d.note, idea_id: d.idea_id || null, media });
  }
  const { ids } = await call('worker/drafts', { drafts: ready }, 60000);
  const st = readJson(STATE, {}); st.unsent = [...(st.unsent || []), ...ids.map((id, i) => ({ id, ...ready[i] }))];
  if (day) st.days_done = [...(st.days_done || []), day.key].slice(-100);
  writeJson(STATE, st);
  return ids.length;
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
async function renderMedia(format, slides, series, alt, tag = 0) {
  const render = require('./render');
  const dir = path.join(MEDIA, `${Date.now()}-${tag}`); const media = [];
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
      const n = await draft(sync, { count: Math.min(6, Number(c.args?.count) || sync.settings.drafts_per_day || 3), extra: c.args?.note, reason: 'asked from the control room' });
      await sendUnsent({ ...sync.settings, quiet_hours: { from: '00:00', to: '00:00' } }); // asked for now: send now
      result = n ? `${n} new draft(s) waiting for approval` : 'No drafts needed: every series is on target this week';
    } else if (c.command === 'send_drafts') {
      const n = await sendWaiting(); result = n ? `Sent ${n} draft(s) to Telegram` : 'No drafts are waiting';
    } else if (c.command === 'make_visual') {
      if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not in .env');
      const id = Number(c.args?.post_id); const { posts } = await call('worker/waiting', { ids: [id] });
      const post = posts[0]; if (!post) throw new Error(`Post #${id} was not found`);
      const drafter = await import('./drafter.mjs');
      const v = await drafter.makeVisual({ apiKey: env.ANTHROPIC_API_KEY, post, format: c.args?.format });
      const media = await renderMedia(v.format, v.slides, post.series, v.alt_text, id);
      await call('worker/post-media', { id, format: v.format, media }, 30000);
      result = `#${id} now has a ${v.format}`;
      if (post.status === 'draft' && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) await telegram.sendDraft(env, { ...post, format: v.format, media }).catch(() => {});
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

// ── one cycle
async function cycle() {
  env = readEnv();
  if (!env.KORA_WORKER_TOKEN) { console.log('KORA_WORKER_TOKEN is missing from .env (control room → Security → Worker token).'); return; }
  await flushOutbox();
  const sync = await call('worker/sync', { worker: 'agents', version: VERSION, info: { node: process.version, uptime_s: Math.round(process.uptime()), mem_mb: Math.round(process.memoryUsage().rss / 1048576), drafting: !!env.ANTHROPIC_API_KEY, telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID), tiktok_client_key: env.TIKTOK_CLIENT_KEY || null }, accounts: Object.values(PUBLISHERS).map(({ mod }) => mod.account(env)) });
  for (const c of sync.commands || []) await command(c, sync);
  for (const p of sync.due || []) await publish(p);

  // the daily drafts: once a day after DRAFT_TIME, unless paused or drafts are already piling up unread
  const s = sync.settings; const st = readJson(STATE, {});
  const due = hhmm() >= (env.DRAFT_TIME || '07:00') && st.lastDraftDay !== today();
  if (due && !s.paused && s.drafts_per_day > 0 && env.ANTHROPIC_API_KEY) {
    st.lastDraftDay = today(); writeJson(STATE, st); // set first: a failure is not retried every minute
    if (sync.waitingDrafts >= s.drafts_per_day * 3) log('info', 'drafts', `Skipped today's drafts: ${sync.waitingDrafts} are still waiting for you`);
    else await draft(sync, { count: s.drafts_per_day, reason: 'daily' }).catch((e) => log('error', 'drafts', `Drafting failed: ${e.message}`));
  }
  await sendUnsent(s);
  await captionNewPhotos().catch((e) => log('warn', 'photos', `Captioning failed: ${e.message}`));
  // drafts approved, skipped or posted in the control room: their Telegram buttons close too
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) await telegram.settle(env, (ids) => call('worker/waiting', { ids }).then((r) => r.posts || [])).catch((e) => log('warn', 'telegram', `Could not update approved drafts: ${e.message}`));
  if (pending.length) { const batch = pending.splice(0, 100); await call('worker/logs', { logs: batch }).catch(() => pending.unshift(...batch)); }
}

let running = false;
async function tick() {
  if (running) return; running = true;
  try { await cycle(); } catch (e) { console.error(new Date().toISOString(), 'cycle failed:', e.message); }
  finally { running = false; }
}
// Telegram taps and replies are read continuously (long poll), separately from the minute cycle.
async function telegramLoop() {
  for (;;) {
    env = readEnv();
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || !env.KORA_WORKER_TOKEN) { await new Promise((r) => setTimeout(r, 60e3)); continue; }
    try { await telegram.poll(env, (action, id, body) => call('worker/decision', { action, id, body }), log, 25, () => sendWaiting().catch((e) => log('warn', 'telegram', e.message))); }
    catch (e) { console.error(new Date().toISOString(), 'telegram poll:', e.message); await new Promise((r) => setTimeout(r, 15e3)); }
  }
}
log('info', 'worker', `Kora worker ${VERSION} started`);
tick(); setInterval(tick, 60e3);
telegramLoop();
