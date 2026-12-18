// Facebook Page publishing for Kora: text, one photo, several photos (one post) or a video, as the Page (Graph API).
// Needs FB_PAGE_ID and FB_PAGE_TOKEN (a Page token from me/accounts, made from a long-lived user token, so it does not expire;
// permissions pages_manage_posts + pages_read_engagement + pages_show_list). See docs/CONNECT.md.
const fs = require('fs');
const path = require('path');

const ver = (env) => env.FB_GRAPH_VERSION || 'v24.0';
const graph = (env) => `https://graph.facebook.com/${ver(env)}`;

async function call(env, method, url, form) {
  const body = form || undefined;
  const sep = url.includes('?') ? '&' : '?';
  const r = await fetch(method === 'GET' ? `${url}${sep}access_token=${encodeURIComponent(env.FB_PAGE_TOKEN)}` : url, {
    method, body, headers: method === 'GET' ? {} : { Authorization: 'Bearer ' + env.FB_PAGE_TOKEN }, signal: AbortSignal.timeout(300000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    // Never echo the token: Graph errors don't contain it, and the URL is printed without its query.
    throw new Error(`Facebook ${r.status}${e.code ? ' (' + e.code + ')' : ''}: ${String(e.message || 'error').slice(0, 300)}`);
  }
  return j;
}

function account(env) {
  const ok = !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN);
  return { platform: 'facebook', connected: ok, handle: null, token_expires_at: null, can_publish: ok, can_read_metrics: false,
    last_error: ok ? null : 'No Page token yet: put FB_PAGE_ID and FB_PAGE_TOKEN in .env (docs/CONNECT.md, Facebook)' };
}

async function whoami(env) {
  const j = await call(env, 'GET', `${graph(env)}/${env.FB_PAGE_ID}?fields=name`);
  return j.name || 'connected';
}

const fileBlob = (file, mime) => new Blob([fs.readFileSync(file)], { type: mime || (file.endsWith('.mp4') ? 'video/mp4' : file.endsWith('.png') ? 'image/png' : 'image/jpeg') });

async function photo(env, file, { published, message, alt }) {
  const f = new FormData();
  f.append('source', fileBlob(file), path.basename(file));
  f.append('published', published ? 'true' : 'false');
  if (message) f.append('message', message);
  if (alt) f.append('alt_text_custom', String(alt).slice(0, 1000));
  return call(env, 'POST', `${graph(env)}/${env.FB_PAGE_ID}/photos`, f);
}

// post: { body, format, title, media: [{ file, kind, alt }] }. Returns { external_id, external_url }.
async function publish(env, post) {
  const files = (post.media || []).filter((m) => m.file && fs.existsSync(m.file));
  if (post.format !== 'text' && !files.length) throw new Error('The media files for this post are not on the droplet any more; post it by hand');
  const message = String(post.body || '');
  let id;
  if (post.format === 'video') {
    const v = files.find((m) => m.kind === 'video');
    if (!v) throw new Error('No video file for this post');
    const f = new FormData();
    f.append('source', fileBlob(v.file, 'video/mp4'), path.basename(v.file));
    f.append('description', message);
    if (post.title) f.append('title', String(post.title).slice(0, 250));
    const j = await call(env, 'POST', `https://graph-video.facebook.com/${ver(env)}/${env.FB_PAGE_ID}/videos`, f);
    return { external_id: j.id, external_url: j.id ? `https://www.facebook.com/${env.FB_PAGE_ID}/videos/${j.id}` : null };
  }
  const images = files.filter((m) => m.kind === 'image');
  if (images.length === 1) {
    const j = await photo(env, images[0].file, { published: true, message, alt: images[0].alt || post.alt_text });
    id = j.post_id || j.id;
  } else if (images.length > 1) {
    // Several photos in one post: upload each unpublished, then one feed post that attaches them in order.
    const f = new FormData();
    f.append('message', message);
    let i = 0;
    for (const m of images.slice(0, 10)) {
      const j = await photo(env, m.file, { published: false, alt: m.alt });
      f.append(`attached_media[${i++}]`, JSON.stringify({ media_fbid: j.id }));
    }
    id = (await call(env, 'POST', `${graph(env)}/${env.FB_PAGE_ID}/feed`, f)).id;
  } else {
    const f = new FormData();
    f.append('message', message);
    id = (await call(env, 'POST', `${graph(env)}/${env.FB_PAGE_ID}/feed`, f)).id;
  }
  return { external_id: id || null, external_url: id ? `https://www.facebook.com/${id}` : null };
}

module.exports = { account, whoami, publish };

// ── Comments on Kora's Page posts (2026-12-18). Reading needs pages_read_engagement + pages_read_user_content; replying as the
// Page needs pages_manage_engagement (docs/CONNECT.md, Facebook step for comments). Nothing is replied without his approval.
async function newComments(env, posts, sinceMs) {
  const out = [];
  for (const p of posts) {
    let j;
    try { j = await call(env, 'GET', `${graph(env)}/${p.external_id}/comments?fields=id,from{name,id},message,created_time&filter=stream&order=reverse_chronological&limit=25`); }
    catch (e) { if (/\(10\)|\(200\)|permission/i.test(e.message)) throw new Error('Reading comments needs pages_read_user_content and pages_read_engagement on the Page token (docs/CONNECT.md)'); continue; }
    for (const c of j.data || []) {
      if (!c.message || (c.from && String(c.from.id) === String(env.FB_PAGE_ID))) continue; // skip the Page's own replies
      if (sinceMs && Date.parse(c.created_time) < sinceMs) continue;
      out.push({ external_comment_id: c.id, post_id: p.id, author: c.from?.name || '', comment: c.message });
    }
  }
  return out;
}
async function replyToComment(env, commentId, text) {
  const f = new FormData(); f.append('message', String(text).slice(0, 8000));
  const j = await call(env, 'POST', `${graph(env)}/${commentId}/comments`, f);
  return { external_reply_id: j.id || null };
}
// Numbers for Kora's Page posts: reactions, comments, shares (always), and views/clicks where Meta still offers them.
async function metrics(env, posts) {
  const out = [];
  for (const p of posts) {
    try {
      const j = await call(env, 'GET', `${graph(env)}/${p.external_id}?fields=reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares`);
      const m = { post_id: p.id, reactions: j.reactions?.summary?.total_count ?? null, comments: j.comments?.summary?.total_count ?? null, shares: j.shares?.count ?? 0 };
      try {
        const ins = await call(env, 'GET', `${graph(env)}/${p.external_id}/insights?metric=post_impressions_unique,post_clicks`);
        for (const x of ins.data || []) { const v = x.values?.[0]?.value; if (x.name === 'post_impressions_unique') m.impressions = v; if (x.name === 'post_clicks') m.clicks = v; }
      } catch { /* insights not available for this post or token: keep the counts */ }
      out.push(m);
    } catch { /* deleted or not readable: skip */ }
  }
  return out;
}

module.exports.newComments = newComments;
module.exports.replyToComment = replyToComment;
module.exports.metrics = metrics;
