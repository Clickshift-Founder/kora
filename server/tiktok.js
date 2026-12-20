// TikTok publishing for Kora (Content Posting API, Direct Post, push_by_file). Videos only.
// Connect: control room → Accounts → Connect TikTok → TikTok's consent page → https://kora.theemmanuelohanwe.com/tiktok/callback
// → the control room queues a tiktok_connect command with the one-time code → this worker swaps it for tokens with the
// client secret, which never leaves the droplet. Saved in .env: TIKTOK_REFRESH_TOKEN, TIKTOK_OPEN_ID, TIKTOK_NAME.
// Needs TIKTOK_CLIENT_KEY + TIKTOK_CLIENT_SECRET (the Sandbox pair while testing, the Production pair after approval).
// Until TikTok approves the app, Direct Post works only while the TikTok ACCOUNT is set to private (error
// unaudited_client_can_only_post_to_private_accounts). Then Kora sends the same video to the TikTok inbox instead (video.upload):
// Emmanuel opens the notification, pastes the caption and posts it himself. TIKTOK_MODE=inbox always does that.
// TIKTOK_PRIVACY: until TikTok approves the app, only SELF_ONLY ("Only me") is allowed, so that is the default.
const fs = require('fs');

const API = 'https://open.tiktokapis.com/v2';
const REDIRECT = 'https://kora.theemmanuelohanwe.com/tiktok/callback';
const SCOPES = 'user.info.basic,video.publish,video.upload';
let cached = { token: null, exp: 0, key: '' };

async function tokenCall(params) {
  const r = await fetch(`${API}/oauth/token/`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(30000),
    body: new URLSearchParams(params),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error(`TikTok sign-in: ${String(j.error_description || j.error || r.status).slice(0, 200)}`);
  return j;
}

// Swap the one-time code from the callback for tokens. Returns the .env values to save (never logged).
async function connect(env, code) {
  const j = await tokenCall({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, code, grant_type: 'authorization_code', redirect_uri: REDIRECT });
  cached = { token: j.access_token, exp: Date.now() + Number(j.expires_in || 86400) * 1000, key: j.refresh_token };
  const me = await userInfo(j.access_token).catch(() => ({}));
  const scopes = String(j.scope || '');
  return { save: { TIKTOK_REFRESH_TOKEN: j.refresh_token, TIKTOK_OPEN_ID: j.open_id || '', TIKTOK_NAME: String(me.display_name || '').replace(/[\r\n=]/g, ' ').slice(0, 80) },
    name: me.display_name || 'your account', canPost: scopes.includes('video.publish') };
}

// Access tokens last 24 h. A refresh may hand back a new refresh token: onSave writes it to .env so the next one works.
async function accessToken(env, onSave) {
  const key = env.TIKTOK_REFRESH_TOKEN || '';
  if (cached.token && (cached.key === key || !key) && Date.now() < cached.exp - 60000) return cached.token;
  const j = await tokenCall({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: key })
    .catch((e) => { throw new Error(e.message + ' (press Connect TikTok again in the control room)'); });
  cached = { token: j.access_token, exp: Date.now() + Number(j.expires_in || 86400) * 1000, key: j.refresh_token || key };
  if (j.refresh_token && j.refresh_token !== key && onSave) onSave({ TIKTOK_REFRESH_TOKEN: j.refresh_token });
  return j.access_token;
}

async function api(token, method, path, body) {
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.error && j.error.code && j.error.code !== 'ok')) throw new Error(`TikTok ${r.status} (${j.error?.code || 'error'}): ${String(j.error?.message || '').slice(0, 200)}`);
  return j.data || {};
}
const userInfo = async (token) => (await api(token, 'GET', '/user/info/?fields=open_id,display_name')).user || {};

function account(env) {
  const keys = !!(env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET);
  const ok = keys && !!env.TIKTOK_REFRESH_TOKEN;
  return { platform: 'tiktok', connected: ok, handle: env.TIKTOK_NAME || null, token_expires_at: null, can_publish: ok, can_read_metrics: false,
    last_error: ok ? null : !keys ? 'Put TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in .env (docs/CONNECT.md, TikTok)' : 'Not connected: press Connect TikTok here in Accounts' };
}

async function whoami(env, onSave) {
  const t = await accessToken(env, onSave);
  const c = await api(t, 'POST', '/post/publish/creator_info/query/');
  return `${c.creator_nickname || env.TIKTOK_NAME || 'connected'} · can post as: ${(c.privacy_level_options || []).join(', ') || 'unknown'}`;
}

async function upload(url, bytes) {
  const up = await fetch(url, { method: 'PUT', body: bytes, signal: AbortSignal.timeout(600000),
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length), 'Content-Range': `bytes 0-${bytes.length - 1}/${bytes.length}` } });
  if (!up.ok) throw new Error(`TikTok upload ${up.status}`);
}
// The video lands in his TikTok inbox as a draft. It is NOT posted yet, so this ends in an error the control room shows as
// "needs a look", with inbox=true and the caption for Telegram. TikTok takes no caption with a draft.
async function toInbox(t, bytes, caption, wait, cloned) {
  const init = await api(t, 'POST', '/post/publish/inbox/video/init/', { source_info: { source: 'FILE_UPLOAD', video_size: bytes.length, chunk_size: bytes.length, total_chunk_count: 1 } });
  if (!init.upload_url || !init.publish_id) throw new Error('TikTok did not return an upload address');
  await upload(init.upload_url, bytes);
  let seen = false;
  for (let i = 0; i < 12 && !seen; i++) {
    await wait(10000);
    const s = await api(t, 'POST', '/post/publish/status/fetch/', { publish_id: init.publish_id }).catch(() => ({}));
    if (s.status === 'FAILED') throw new Error(`TikTok could not take the draft: ${s.fail_reason || 'no reason given'}`);
    seen = ['SEND_TO_USER_INBOX', 'PUBLISH_COMPLETE'].includes(s.status);
  }
  const e = new Error(`${seen ? 'Waiting in your TikTok inbox' : 'Sent to your TikTok inbox (TikTok is still processing it)'}: open the TikTok app → Inbox, tap the notification, paste the caption, choose who can see it${cloned ? ', turn on "AI-generated content" (this video uses your cloned voice)' : ''} and post. Then tap "I posted it by hand" here. Do not press Post now again: it would send a second copy.`);
  e.inbox = true; e.caption = caption; throw e;
}

// post: { body, title, format, media: [{ file, kind }] }. Returns { external_id, external_url, note? }.
async function publish(env, post, { onSave, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const v = (post.media || []).find((m) => m.kind === 'video' && m.file && fs.existsSync(m.file));
  if (!v) throw new Error(post.format === 'video' ? 'The video file for this post is not on the droplet any more; post it by hand' : 'TikTok takes videos only: add a video to this draft (Make a video) or post it elsewhere');
  const bytes = fs.readFileSync(v.file);
  if (bytes.length > 64 * 1024 * 1024) throw new Error('This video is over 64 MB; post it by hand');
  const t = await accessToken(env, onSave);
  const caption = String(post.body || post.title || '').slice(0, 2200);
  const cloned = v.voice_kind === 'clone';
  if (env.TIKTOK_MODE === 'inbox') return toInbox(t, bytes, caption, wait, cloned);
  // TikTok asks apps to check the creator's options before every post (and to use only the privacy levels offered).
  const c = await api(t, 'POST', '/post/publish/creator_info/query/');
  const options = c.privacy_level_options || [];
  const wanted = env.TIKTOK_PRIVACY || 'SELF_ONLY';
  const privacy = options.includes(wanted) ? wanted : options.includes('SELF_ONLY') ? 'SELF_ONLY' : options[0];
  if (!privacy) throw new Error('TikTok offered no privacy level for this account right now; try again later');
  let init;
  try { init = await api(t, 'POST', '/post/publish/video/init/', {
    post_info: { title: caption, privacy_level: privacy, disable_duet: !!c.duet_disabled, disable_comment: !!c.comment_disabled, disable_stitch: !!c.stitch_disabled, video_cover_timestamp_ms: 1000, ...(cloned ? { is_aigc: true } : {}) },
    source_info: { source: 'FILE_UPLOAD', video_size: bytes.length, chunk_size: bytes.length, total_chunk_count: 1 },
  }); } catch (e) {
    if (/unaudited_client_can_only_post_to_private_accounts/.test(e.message)) return toInbox(t, bytes, caption, wait, cloned);
    throw e;
  }
  if (!init.upload_url || !init.publish_id) throw new Error('TikTok did not return an upload address');
  await upload(init.upload_url, bytes);
  // TikTok processes the video after the upload: ask for its status for up to about 3 minutes.
  for (let i = 0; i < 18; i++) {
    await wait(10000);
    const s = await api(t, 'POST', '/post/publish/status/fetch/', { publish_id: init.publish_id }).catch(() => ({}));
    if (s.status === 'FAILED') throw new Error(`TikTok could not publish it: ${s.fail_reason || 'no reason given'}`);
    if (s.status === 'PUBLISH_COMPLETE') {
      const id = (s.publicaly_available_post_id || [])[0];
      return { external_id: id ? String(id) : init.publish_id, external_url: null,
        note: privacy === 'SELF_ONLY' ? 'Posted as "Only me" (the app is not approved yet): open TikTok to see it' : 'Live on TikTok' };
    }
  }
  return { external_id: init.publish_id, external_url: null, note: 'Uploaded; TikTok is still processing it. Check the TikTok app in a few minutes.' };
}

module.exports = { account, whoami, publish, connect, SCOPES, REDIRECT };
