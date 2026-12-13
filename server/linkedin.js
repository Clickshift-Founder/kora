// LinkedIn publishing for Kora: text, one image, several images (carousel) or a video, as Emmanuel (Posts API).
// Needs LINKEDIN_ACCESS_TOKEN (scope w_member_social) and LINKEDIN_PERSON_URN, written by linkedin-token.js.
const fs = require('fs');

const API = 'https://api.linkedin.com/rest';
const version = (env) => {
  if (env.LINKEDIN_VERSION) return env.LINKEDIN_VERSION;
  const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 2); // a recent, still-supported monthly version
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const headers = (env, extra = {}) => ({ Authorization: 'Bearer ' + env.LINKEDIN_ACCESS_TOKEN, 'LinkedIn-Version': version(env), 'X-Restli-Protocol-Version': '2.0.0', ...extra });
// Posts API "little text": these characters must be escaped or LinkedIn cuts the post short.
const littleText = (s) => String(s).replace(/[\\|{}@[\]()<>#*_~]/g, (m) => '\\' + m);

async function call(env, method, url, body, extraHeaders) {
  const r = await fetch(url, { method, headers: headers(env, { 'Content-Type': 'application/json', ...(extraHeaders || {}) }), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`LinkedIn ${r.status} on ${url.replace(API, '')}: ${t.slice(0, 300)}`); }
  return r;
}

function account(env) {
  const exp = Number(env.LINKEDIN_TOKEN_EXPIRES || 0);
  const ok = !!(env.LINKEDIN_ACCESS_TOKEN && env.LINKEDIN_PERSON_URN) && exp > Date.now();
  return { platform: 'linkedin', connected: ok, handle: null, token_expires_at: exp || null, can_publish: ok, can_read_metrics: false,
    last_error: !env.LINKEDIN_ACCESS_TOKEN ? 'No token yet: run node linkedin-token.js' : exp && exp <= Date.now() ? 'Token expired: run node linkedin-token.js again' : null };
}

async function whoami(env) {
  const r = await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: 'Bearer ' + env.LINKEDIN_ACCESS_TOKEN }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('LinkedIn said ' + r.status);
  return (await r.json()).name || 'connected';
}

async function uploadImage(env, file) {
  const init = await (await call(env, 'POST', `${API}/images?action=initializeUpload`, { initializeUploadRequest: { owner: env.LINKEDIN_PERSON_URN } })).json();
  const { uploadUrl, image } = init.value;
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { Authorization: 'Bearer ' + env.LINKEDIN_ACCESS_TOKEN }, body: fs.readFileSync(file), signal: AbortSignal.timeout(120000) });
  if (!put.ok) throw new Error(`LinkedIn image upload ${put.status}`);
  return image;
}

async function uploadVideo(env, file) {
  const size = fs.statSync(file).size; const data = fs.readFileSync(file);
  const init = await (await call(env, 'POST', `${API}/videos?action=initializeUpload`, { initializeUploadRequest: { owner: env.LINKEDIN_PERSON_URN, fileSizeBytes: size, uploadCaptions: false, uploadThumbnail: false } })).json();
  const { video, uploadToken, uploadInstructions } = init.value;
  const etags = [];
  for (const part of uploadInstructions) {
    const r = await fetch(part.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: data.subarray(part.firstByte, part.lastByte + 1), signal: AbortSignal.timeout(300000) });
    if (!r.ok) throw new Error(`LinkedIn video part upload ${r.status}`);
    etags.push(r.headers.get('etag'));
  }
  await call(env, 'POST', `${API}/videos?action=finalizeUpload`, { finalizeUploadRequest: { video, uploadToken: uploadToken || '', uploadedPartIds: etags } });
  // wait for LinkedIn to finish processing (usually under two minutes)
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const s = await (await call(env, 'GET', `${API}/videos/${encodeURIComponent(video)}`)).json().catch(() => ({}));
    if (s.status === 'AVAILABLE') return video;
    if (s.status === 'PROCESSING_FAILED') throw new Error('LinkedIn could not process the video');
  }
  throw new Error('LinkedIn was still processing the video after two minutes; nothing was posted');
}

// post: { body, format, media: [{ file, kind, alt }] }. Returns { external_id, external_url }.
async function publish(env, post) {
  const files = (post.media || []).filter((m) => m.file && fs.existsSync(m.file));
  if (post.format !== 'text' && !files.length) throw new Error('The media files for this post are not on the droplet any more; post it by hand');
  let content;
  if (post.format === 'video') {
    const v = files.find((m) => m.kind === 'video');
    if (!v) throw new Error('No video file for this post');
    content = { media: { id: await uploadVideo(env, v.file), title: String(post.title || 'Video').slice(0, 200) } };
  } else if (files.length === 1) {
    content = { media: { id: await uploadImage(env, files[0].file), altText: String(files[0].alt || post.alt_text || '').slice(0, 4000) } };
  } else if (files.length > 1) {
    const images = [];
    for (const m of files.filter((x) => x.kind === 'image').slice(0, 20)) images.push({ id: await uploadImage(env, m.file), altText: String(m.alt || '').slice(0, 4000) });
    content = { multiImage: { images } };
  }
  const r = await call(env, 'POST', `${API}/posts`, {
    author: env.LINKEDIN_PERSON_URN, commentary: littleText(post.body), visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    ...(content ? { content } : {}), lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
  });
  const urn = r.headers.get('x-restli-id') || '';
  return { external_id: urn, external_url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null };
}

module.exports = { account, whoami, publish };
