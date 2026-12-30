// X (Twitter) publishing for Kora: text, up to 4 images, or a video, as Emmanuel (API v2).
// Two ways to sign, OAuth 2.0 first:
//   OAuth 2.0 (since 2026-12-22, when X stopped making new OAuth 1.0a tokens for this app): X_CLIENT_ID, X_CLIENT_SECRET and
//     X_REFRESH_TOKEN (from node x-token.js). Access tokens last 2 hours; X hands out a NEW refresh token on every renewal and
//     the old one stops working, so the new one is written straight back to .env (and kept in memory).
//   OAuth 1.0a: X_API_KEY, X_API_SECRET and X_ACCESS_TOKEN, X_ACCESS_SECRET.
// See docs/CONNECT.md. Posts over 280 characters need X Premium: set X_LONG_POSTS=true if he has it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API = 'https://api.x.com/2';
const enc = (s) => encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// OAuth 1.0a header. JSON and multipart bodies are not part of the signature; query parameters are.
function authHeader(env, method, url) {
  const u = new URL(url);
  const oauth = {
    oauth_consumer_key: env.X_API_KEY, oauth_nonce: crypto.randomBytes(16).toString('hex'), oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)), oauth_token: env.X_ACCESS_TOKEN, oauth_version: '1.0',
  };
  const params = [...Object.entries(oauth), ...u.searchParams.entries()].map(([k, v]) => [enc(k), enc(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
  const base = [method.toUpperCase(), enc(u.origin + u.pathname), enc(params.map(([k, v]) => `${k}=${v}`).join('&'))].join('&');
  oauth.oauth_signature = crypto.createHmac('sha1', `${enc(env.X_API_SECRET)}&${enc(env.X_ACCESS_SECRET)}`).update(base).digest('base64');
  return 'OAuth ' + Object.entries(oauth).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ');
}

const ENV_FILE = path.join(__dirname, '.env');
const oauth2 = (env) => !!(env.X_CLIENT_ID && env.X_CLIENT_SECRET && (env.X_REFRESH_TOKEN || latest.refresh));
const latest = { refresh: null, token: null, exp: 0, renewing: null };

function saveRefresh(value) {
  latest.refresh = value;
  try {
    const lines = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('X_REFRESH_TOKEN=')) : [];
    const tmp = ENV_FILE + '.tmp';
    fs.writeFileSync(tmp, [...lines, `X_REFRESH_TOKEN=${value}`].join('\n') + '\n', { mode: 0o600 });
    fs.renameSync(tmp, ENV_FILE);
  } catch (e) { console.error('[x] could not save the renewed X sign-in to .env:', e.message); }
}

// A 2-hour access token, renewed 5 minutes early. One renewal at a time (a refresh token works once).
async function accessToken(env) {
  if (latest.token && Date.now() < latest.exp - 300000) return latest.token;
  if (latest.renewing) return latest.renewing;
  latest.renewing = (async () => {
    const refresh = latest.refresh || env.X_REFRESH_TOKEN;
    const r = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${encodeURIComponent(env.X_CLIENT_ID)}:${encodeURIComponent(env.X_CLIENT_SECRET)}`).toString('base64') },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: env.X_CLIENT_ID }),
      signal: AbortSignal.timeout(30000),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) throw new Error(`X sign-in ended (${String(j.error_description || j.error || r.status).slice(0, 160)}). On the droplet: cd ~/kora/server && node x-token.js`);
    if (j.refresh_token) saveRefresh(j.refresh_token);
    latest.token = j.access_token; latest.exp = Date.now() + Number(j.expires_in || 7200) * 1000;
    return latest.token;
  })().finally(() => { latest.renewing = null; });
  return latest.renewing;
}

async function call(env, method, url, { json, form } = {}) {
  const headers = { Authorization: oauth2(env) ? `Bearer ${await accessToken(env)}` : authHeader(env, method, url) };
  if (json) headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { method, headers, body: json ? JSON.stringify(json) : form, signal: AbortSignal.timeout(300000) });
  const t = await r.text().catch(() => '');
  let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (_) {}
  if (!r.ok) throw new Error(`X ${r.status} on ${new URL(url).pathname}: ${String(j.detail || j.title || j.errors?.[0]?.message || t).slice(0, 300)}`);
  return j;
}

function account(env) {
  const ok = oauth2(env) || !!(env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET);
  return { platform: 'x', connected: ok, handle: null, token_expires_at: null, can_publish: ok, can_read_metrics: false,
    last_error: ok ? null : 'X not signed in: put X_CLIENT_ID and X_CLIENT_SECRET in .env, then run node x-token.js (docs/CONNECT.md, X)' };
}

async function whoami(env) {
  const j = await call(env, 'GET', `${API}/users/me`);
  return j.data?.username ? '@' + j.data.username : 'connected';
}

async function uploadImage(env, file, alt) {
  const f = new FormData();
  f.append('media', new Blob([fs.readFileSync(file)], { type: file.endsWith('.png') ? 'image/png' : 'image/jpeg' }), path.basename(file));
  f.append('media_category', 'tweet_image');
  const j = await call(env, 'POST', `${API}/media/upload`, { form: f });
  const id = j.data?.id || j.media_id_string;
  if (!id) throw new Error('X did not return a media id');
  if (alt) await call(env, 'POST', `${API}/media/metadata`, { json: { id, metadata: { alt_text: { text: String(alt).slice(0, 1000) } } } }).catch(() => {});
  return id;
}

// Chunked upload (initialize → append 4 MB parts → finalize → wait while X processes).
async function uploadVideo(env, file) {
  const data = fs.readFileSync(file);
  const init = await call(env, 'POST', `${API}/media/upload/initialize`, { json: { media_type: 'video/mp4', total_bytes: data.length, media_category: 'tweet_video' } });
  const id = init.data?.id;
  if (!id) throw new Error('X did not start the video upload');
  const CHUNK = 4 * 1024 * 1024;
  for (let i = 0, seg = 0; i < data.length; i += CHUNK, seg++) {
    const f = new FormData();
    f.append('media', new Blob([data.subarray(i, i + CHUNK)], { type: 'application/octet-stream' }), 'chunk');
    f.append('segment_index', String(seg));
    await call(env, 'POST', `${API}/media/upload/${id}/append`, { form: f });
  }
  let s = await call(env, 'POST', `${API}/media/upload/${id}/finalize`, { json: {} });
  for (let n = 0; n < 40 && s.data?.processing_info && !['succeeded', 'failed'].includes(s.data.processing_info.state); n++) {
    await new Promise((r) => setTimeout(r, Math.min(10, s.data.processing_info.check_after_secs || 3) * 1000));
    s = await call(env, 'GET', `${API}/media/upload?command=STATUS&media_id=${id}`);
  }
  if (s.data?.processing_info?.state === 'failed') throw new Error('X could not process the video; nothing was posted');
  return id;
}

// A thread (2026-12-30): the body holds several posts separated by a line with only ---. Post 1 carries the media; each next post
// replies to the one before. Returns the first post's link.
const threadParts = (body) => String(body || '').split(/\n\s*---\s*\n/).map((t) => t.trim()).filter(Boolean);

// post: { body, format, media: [{ file, kind, alt }] }. Returns { external_id, external_url }.
async function publish(env, post) {
  const parts = threadParts(post.body);
  const text = parts[0] || '';
  const tooLong = parts.findIndex((t) => [...t].length > 280);
  if (tooLong !== -1 && env.X_LONG_POSTS !== 'true') throw new Error(`${parts.length > 1 ? `Post ${tooLong + 1} of this thread` : 'This post'} is ${[...parts[tooLong]].length} characters; X allows 280 without Premium. Shorten it in the control room, or set X_LONG_POSTS=true if the account has Premium`);
  const files = (post.media || []).filter((m) => m.file && fs.existsSync(m.file));
  if (post.format !== 'text' && !files.length) throw new Error('The media files for this post are not on the droplet any more; post it by hand');
  let media_ids = [];
  if (post.format === 'video') {
    const v = files.find((m) => m.kind === 'video');
    if (!v) throw new Error('No video file for this post');
    media_ids = [await uploadVideo(env, v.file)];
  } else {
    for (const m of files.filter((x) => x.kind === 'image').slice(0, 4)) media_ids.push(await uploadImage(env, m.file, m.alt || post.alt_text));
  }
  const j = await call(env, 'POST', `${API}/tweets`, { json: { text, ...(media_ids.length ? { media: { media_ids } } : {}) } });
  const id = j.data?.id;
  const out = { external_id: id || null, external_url: id ? `https://x.com/i/web/status/${id}` : null };
  // the rest of the thread. Post 1 is already live, so a failure here is reported in the note, never as "not posted"
  // (marking it failed could lead to the whole thread being posted twice).
  let prev = id;
  for (let i = 1; i < parts.length && prev; i++) {
    try {
      const r = await call(env, 'POST', `${API}/tweets`, { json: { text: parts[i], reply: { in_reply_to_tweet_id: prev } } });
      prev = r.data?.id;
    } catch (e) {
      out.note = `Thread stopped after post ${i} of ${parts.length}: ${e.message}. Add the rest by hand as replies.`;
      break;
    }
  }
  if (parts.length > 1 && !out.note) out.note = `Thread of ${parts.length} posts.`;
  return out;
}

module.exports = { account, whoami, publish, threadParts, _authHeader: authHeader };

// Numbers for Kora's posts on X (public_metrics: views, likes, replies, reposts, bookmarks). Reading costs API credits on X's
// pay-per-use plan, so the worker asks once a day for posts from the last 30 days only.
async function metrics(env, posts) {
  const ids = posts.map((p) => p.external_id).filter(Boolean).slice(0, 100);
  if (!ids.length) return [];
  const j = await call(env, 'GET', `${API}/tweets?ids=${ids.join(',')}&tweet.fields=public_metrics`);
  const byId = new Map((j.data || []).map((t) => [t.id, t.public_metrics || {}]));
  return posts.filter((p) => byId.has(p.external_id)).map((p) => { const m = byId.get(p.external_id);
    return { post_id: p.id, impressions: m.impression_count ?? null, reactions: m.like_count ?? null, comments: m.reply_count ?? null, shares: (m.retweet_count || 0) + (m.quote_count || 0), saves: m.bookmark_count ?? null }; });
}
module.exports.metrics = metrics;
