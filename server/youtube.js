// YouTube (Shorts) publishing for Kora: uploads a post's video to Emmanuel's channel (YouTube Data API v3, resumable upload).
// Needs YT_CLIENT_ID + YT_CLIENT_SECRET (Google Auth Platform, Desktop app client) and YT_REFRESH_TOKEN (written once by
// `node youtube-token.js`). Scopes: youtube.upload, plus youtube.readonly to read views (2026-12-31). See docs/CONNECT.md, YouTube.
// Optional: YT_PRIVACY=public|unlisted|private (default public), YT_CATEGORY (default 22, People & Blogs).
// Until Google audits the app, YouTube keeps API uploads private ("locked"): the post still goes up, you make it public by hand.
const fs = require('fs');

let cached = { token: null, exp: 0, key: '' };

async function accessToken(env) {
  const key = env.YT_REFRESH_TOKEN || '';
  if (cached.token && cached.key === key && Date.now() < cached.exp - 60000) return cached.token;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(30000),
    body: new URLSearchParams({ client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET, refresh_token: env.YT_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) {
    if (j.error === 'invalid_grant') throw new Error('YouTube sign-in has ended (or the app is still in Testing): run node youtube-token.js again');
    throw new Error(`Google token ${r.status}: ${String(j.error_description || j.error || 'error').slice(0, 200)}`);
  }
  cached = { token: j.access_token, exp: Date.now() + Number(j.expires_in || 3600) * 1000, key };
  return j.access_token;
}

function account(env) {
  const ok = !!(env.YT_CLIENT_ID && env.YT_CLIENT_SECRET && env.YT_REFRESH_TOKEN);
  return { platform: 'youtube', connected: ok, handle: env.YT_CHANNEL_NAME || null, token_expires_at: null, can_publish: ok, can_read_metrics: false,
    last_error: ok ? null
      : !(env.YT_CLIENT_ID && env.YT_CLIENT_SECRET) ? 'Put YT_CLIENT_ID and YT_CLIENT_SECRET in .env (docs/CONNECT.md, YouTube)'
      : 'Not signed in yet: run node youtube-token.js on the droplet' };
}

// youtube.upload can't read the channel's name, so this proves the sign-in works and the upload permission is there.
async function whoami(env) {
  const t = await accessToken(env);
  const j = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(t), { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => ({}));
  const can = String(j.scope || '').includes('youtube.upload');
  return `${env.YT_CHANNEL_NAME || 'signed in'} · upload permission: ${can ? 'yes' : 'NO (add youtube.upload in Data Access, then run youtube-token.js again)'}`;
}

const clean = (s) => String(s || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();

// post: { body, format, title, hashtags?, media: [{ file, kind }] }. Returns { external_id, external_url, note? }.
async function publish(env, post) {
  const v = (post.media || []).find((m) => m.kind === 'video' && m.file && fs.existsSync(m.file));
  if (!v) throw new Error(post.format === 'video' ? 'The video file for this post is not on the droplet any more; post it by hand' : 'YouTube takes videos only: add a video to this draft (Make a video) or post it elsewhere');
  const body = String(post.body || '').trim();
  let title = clean(post.title || body.split('\n')[0]).slice(0, 100);
  if (!title) title = 'Emmanuel Ohanwe';
  let description = body.slice(0, 4900);
  if (!/#shorts\b/i.test(description + ' ' + title)) description += (description ? '\n\n' : '') + '#Shorts';
  const privacy = ['public', 'unlisted', 'private'].includes(env.YT_PRIVACY) ? env.YT_PRIVACY : 'public';
  const bytes = fs.readFileSync(v.file);
  const t = await accessToken(env);
  const synthetic = v.voice_kind === 'clone'; // YouTube asks for this when a realistic voice was made by a computer, his own included

  // 1. Start a resumable upload with the details; Google answers with the upload address in Location.
  const start = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST', signal: AbortSignal.timeout(60000),
    headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(bytes.length) },
    body: JSON.stringify({ snippet: { title, description, categoryId: String(env.YT_CATEGORY || '22') }, status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, ...(synthetic ? { containsSyntheticMedia: true } : {}) } }),
  });
  if (!start.ok) throw new Error(await ytError(start));
  const where = start.headers.get('location');
  if (!where) throw new Error('YouTube did not return an upload address');

  // 2. Send the file. Nothing is on the channel until this succeeds.
  const up = await fetch(where, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length) }, body: bytes, signal: AbortSignal.timeout(600000) });
  if (!up.ok) throw new Error(await ytError(up));
  const j = await up.json().catch(() => ({}));
  if (!j.id) throw new Error('YouTube accepted the upload but returned no video id; check YouTube Studio before trying again');
  const locked = privacy !== 'private' && j.status?.privacyStatus === 'private';
  return { external_id: j.id, external_url: `https://youtube.com/shorts/${j.id}`,
    ...(locked ? { note: 'YouTube kept it private (the app is not audited yet): make it public in YouTube Studio' } : {}) };
}

async function ytError(r) {
  const j = await r.json().catch(() => ({}));
  const e = j.error || {};
  const reason = e.errors?.[0]?.reason;
  if (reason === 'quotaExceeded' || reason === 'uploadLimitExceeded') return 'YouTube upload limit reached for today: try again tomorrow';
  return `YouTube ${r.status}${reason ? ' (' + reason + ')' : ''}: ${String(e.message || 'error').slice(0, 300)}`;
}

// Numbers for Kora's Shorts (2026-12-31): views, likes, comments from the Data API (videos.list, part=statistics, 50 ids a call).
// Needs youtube.readonly; a refresh token made with youtube.upload alone gets 403 until youtube-token.js is run again.
async function metrics(env, posts) {
  const t = await accessToken(env);
  const out = [];
  for (let i = 0; i < posts.length; i += 50) {
    const batch = posts.slice(i, i + 50);
    const r = await fetch('https://www.googleapis.com/youtube/v3/videos?part=statistics&id=' + batch.map((p) => encodeURIComponent(p.external_id)).join(','),
      { headers: { Authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(20000) });
    if (r.status === 403) throw new Error('YouTube numbers need the youtube.readonly permission: add it under Data Access, then run node youtube-token.js again');
    if (!r.ok) throw new Error(await ytError(r));
    const j = await r.json();
    const byId = new Map((j.items || []).map((v) => [v.id, v.statistics || {}]));
    for (const p of batch) {
      const s = byId.get(p.external_id); if (!s) continue; // deleted or still private to the API
      const n = (v) => (v == null ? null : Number(v));
      out.push({ post_id: p.id, impressions: n(s.viewCount), reactions: n(s.likeCount), comments: n(s.commentCount) });
    }
  }
  return out;
}

module.exports = { account, whoami, publish, metrics };
