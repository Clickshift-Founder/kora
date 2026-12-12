#!/usr/bin/env node
// Kora worker (agents droplet). Opens no ports: every minute it calls OUT to the control room at kora.theemmanuelohanwe.com,
// reports that it is alive, picks up commands and approved posts that are due, publishes them, and sends back results and logs.
// Node 22, no packages. Run with:  pm2 start worker.js --name kora --cwd ~/kora/server
//
// server/.env (typed in nano on the droplet, never pasted into a chat):
//   KORA_API=https://kora.theemmanuelohanwe.com/api/kora      (optional; this is the default)
//   KORA_WORKER_TOKEN=...      from the control room → Security → Worker token
//   LINKEDIN_ACCESS_TOKEN, LINKEDIN_TOKEN_EXPIRES, LINKEDIN_PERSON_URN   written by linkedin-token.js
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID                     (optional) for "Test Telegram" and alerts
//
// Not built yet (says so in the logs instead of pretending): drafting with AI, images, video, X/Facebook/Instagram/TikTok/YouTube
// publishing, reading numbers. Only approved LinkedIn text posts are published by this version.

const fs = require('fs');
const path = require('path');
const VERSION = '0.1.0';
const ENV_FILE = path.join(__dirname, '.env');
const OUTBOX = path.join(__dirname, 'outbox.json'); // results not yet delivered: a published post must never be published twice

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
const API = () => (env.KORA_API || 'https://kora.theemmanuelohanwe.com/api/kora').replace(/\/+$/, '');
const pending = [];
const log = (level, scope, message, data) => { pending.push({ at: Date.now(), level, scope, message: String(message).slice(0, 1900), data }); console.log(new Date().toISOString(), level, scope, message); };

async function call(route, body) {
  const r = await fetch(`${API()}/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.KORA_WORKER_TOKEN || '') }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${route}: ${r.status} ${j.error || ''}`.trim());
  return j;
}
const readOutbox = () => { try { return JSON.parse(fs.readFileSync(OUTBOX, 'utf8')); } catch { return []; } };
const writeOutbox = (a) => fs.writeFileSync(OUTBOX, JSON.stringify(a), { mode: 0o600 });
async function report(result) {
  const box = readOutbox(); box.push(result); writeOutbox(box);
  await flushOutbox();
}
async function flushOutbox() {
  const box = readOutbox(); const left = [];
  for (const r of box) { try { await call('worker/result', r); } catch { left.push(r); } }
  writeOutbox(left);
}

// ── LinkedIn
function linkedinAccount() {
  const exp = Number(env.LINKEDIN_TOKEN_EXPIRES || 0);
  const ok = !!(env.LINKEDIN_ACCESS_TOKEN && env.LINKEDIN_PERSON_URN) && exp > Date.now();
  return { platform: 'linkedin', connected: ok, handle: null, token_expires_at: exp || null, can_publish: ok, can_read_metrics: false,
    last_error: !env.LINKEDIN_ACCESS_TOKEN ? 'No token yet: run node linkedin-token.js' : exp && exp <= Date.now() ? 'Token expired: run node linkedin-token.js again' : null };
}
async function linkedinCheck() {
  const r = await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: 'Bearer ' + env.LINKEDIN_ACCESS_TOKEN }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('LinkedIn said ' + r.status);
  const me = await r.json(); return me.name || 'connected';
}
const liVersion = () => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 2); return env.LINKEDIN_VERSION || `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
// Posts API "little text": these characters must be escaped or LinkedIn cuts the post short.
const littleText = (s) => s.replace(/[\\|{}@[\]()<>#*_~]/g, (m) => '\\' + m);
async function linkedinPublish(post) {
  const author = env.LINKEDIN_PERSON_URN;
  let r = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Bearer ' + env.LINKEDIN_ACCESS_TOKEN, 'Content-Type': 'application/json', 'LinkedIn-Version': liVersion(), 'X-Restli-Protocol-Version': '2.0.0' },
    body: JSON.stringify({ author, commentary: littleText(post.body), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false }),
  });
  if (r.status === 426 || (r.status === 400 && /version/i.test(await r.clone().text()))) {
    // the dated API refused our version header: fall back to the older share endpoint
    r = await fetch('https://api.linkedin.com/v2/ugcPosts', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + env.LINKEDIN_ACCESS_TOKEN, 'Content-Type': 'application/json', 'X-Restli-Protocol-Version': '2.0.0' },
      body: JSON.stringify({ author, lifecycleState: 'PUBLISHED', specificContent: { 'com.linkedin.ugc.ShareContent': { shareCommentary: { text: post.body }, shareMediaCategory: 'NONE' } }, visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' } }),
    });
  }
  if (r.status !== 201 && r.status !== 200) { const t = await r.text().catch(() => ''); throw new Error(`LinkedIn ${r.status}: ${t.slice(0, 300)}`); }
  const urn = r.headers.get('x-restli-id') || (await r.json().catch(() => ({}))).id || '';
  return { external_id: urn, external_url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null };
}

// ── Telegram (optional)
async function telegram(text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) throw new Error('TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not in .env');
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('Telegram said ' + r.status);
}

// ── one cycle
async function publish(post) {
  if (post.platform !== 'linkedin') return report({ id: post.id, ok: false, error: `Posting to ${post.platform} is not built yet. Post it by hand, then tap “I posted it by hand”.` });
  if ((post.media || []).length) return report({ id: post.id, ok: false, error: 'Posts with images or video are not built yet. Post it by hand, then tap “I posted it by hand”.' });
  if (!linkedinAccount().connected) return report({ id: post.id, ok: false, error: linkedinAccount().last_error || 'LinkedIn is not connected' });
  try {
    const out = await linkedinPublish(post);
    await report({ id: post.id, ok: true, ...out });
    log('info', 'publish', `#${post.id} is live on LinkedIn`, out);
  } catch (e) {
    // LinkedIn answered with an error, so nothing went out: safe to report failed (a person decides whether to retry)
    await report({ id: post.id, ok: false, error: e.message });
  }
}
async function command(c) {
  let ok = true, result = '';
  try {
    if (c.command === 'check_accounts') result = env.LINKEDIN_ACCESS_TOKEN ? 'LinkedIn: ' + (await linkedinCheck()) : 'LinkedIn: no token yet';
    else if (c.command === 'telegram_test') { await telegram('Kora: test message from the agents droplet.'); result = 'Sent'; }
    else { ok = false; result = `${c.command.replace(/_/g, ' ')} is not built yet in worker ${VERSION}.`; }
  } catch (e) { ok = false; result = e.message; }
  await call('worker/command', { id: c.id, ok, result }).catch(() => {});
  log(ok ? 'info' : 'warn', 'command', `${c.command}: ${result}`);
}
async function cycle() {
  env = readEnv();
  if (!env.KORA_WORKER_TOKEN) { console.log('KORA_WORKER_TOKEN is missing from .env (control room → Security → Worker token).'); return; }
  await flushOutbox();
  const s = await call('worker/sync', { worker: 'agents', version: VERSION, info: { node: process.version, uptime_s: Math.round(process.uptime()), mem_mb: Math.round(process.memoryUsage().rss / 1048576) }, accounts: [linkedinAccount()] });
  for (const c of s.commands || []) await command(c);
  for (const p of s.due || []) await publish(p);
  if (pending.length) { const batch = pending.splice(0, 100); await call('worker/logs', { logs: batch }).catch(() => pending.unshift(...batch)); }
}

let running = false;
async function tick() {
  if (running) return; running = true;
  try { await cycle(); } catch (e) { console.error(new Date().toISOString(), 'cycle failed:', e.message); }
  finally { running = false; }
}
log('info', 'worker', `Kora worker ${VERSION} started`);
tick(); setInterval(tick, 60e3);
