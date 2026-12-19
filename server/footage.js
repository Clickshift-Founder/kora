// Free stock clips for faceless videos, from Pexels (https://www.pexels.com/api/documentation/). Optional: works only when
// PEXELS_API_KEY is in server/.env; without it Kora draws the nature scene herself (server/nature.js).
// Pexels: free to use, credit appreciated (Kora puts the credit in the draft's note). Limits: 200 searches an hour.
const fs = require('fs');
const path = require('path');
const MAX = 60e6; // bytes per clip

// used: a Set of Pexels ids already in this video. Returns { file, id, credit } or null (nothing suitable found).
async function clip(key, query, secs, dir, used = new Set()) {
  if (!key || !String(query || '').trim()) return null;
  const u = new URL('https://api.pexels.com/v1/videos/search');
  u.search = new URLSearchParams({ query: String(query).slice(0, 80), orientation: 'portrait', size: 'small', per_page: '15' });
  const r = await fetch(u, { headers: { Authorization: key }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Pexels ${r.status}`);
  const { videos = [] } = await r.json();
  for (const v of videos) {
    if (used.has(v.id) || Number(v.duration) < secs) continue;
    const f = (v.video_files || []).filter((x) => x.file_type === 'video/mp4' && x.height > x.width && x.height >= 1200 && x.height <= 2600)
      .sort((a, b) => Math.abs(a.height - 1920) - Math.abs(b.height - 1920))[0];
    if (!f || !/^https:\/\/[a-z0-9.-]+\.pexels\.com\//.test(f.link)) continue;
    const d = await fetch(f.link, { signal: AbortSignal.timeout(90000) });
    if (!d.ok || Number(d.headers.get('content-length') || 0) > MAX) continue;
    const data = Buffer.from(await d.arrayBuffer()); if (data.length > MAX) continue;
    const file = path.join(dir, `pexels-${v.id}.mp4`); fs.writeFileSync(file, data); used.add(v.id);
    return { file, id: v.id, credit: `${v.user?.name || 'Pexels'} (pexels.com)` };
  }
  return null;
}
module.exports = { clip };
