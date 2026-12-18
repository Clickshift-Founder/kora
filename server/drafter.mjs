// Kora's writer: asks Claude for drafts in Emmanuel's voice. Every draft waits for his approval; nothing here publishes.
// Uses the official Anthropic SDK. The voice guide and facts are a stable, cached system prompt; the day's plan is the message.
import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BRAND = path.join(here, '..', 'brand');
export const MODEL = 'claude-opus-5-5';
// Every call streams and waits for the whole message: the SDK refuses a non-streamed call that may run past 10 minutes
// (the month plan, at 32k tokens with web search, did on 2026-12-18).
const send = (client, params) => client.beta.messages.stream(params).finalMessage();

const SERIES = ['bitya', 'from2045', 'build_notes', 'money_truths', 'nations', 'sunday', 'other'];
const PLATFORMS = ['linkedin', 'x', 'facebook', 'instagram', 'tiktok', 'youtube'];
const FORMATS = ['text', 'image', 'carousel', 'video'];

// Which platforms suit each series (voice guide §6), best first.
const SERIES_PLATFORMS = {
  bitya: ['linkedin', 'facebook', 'instagram'], from2045: ['linkedin', 'x'], build_notes: ['linkedin', 'x'],
  money_truths: ['facebook', 'linkedin', 'tiktok'], nations: ['linkedin', 'x'], sunday: ['facebook'], other: ['linkedin'],
};
// Formats Kora may choose per series. Video is a short text-slide video (no face, no voice).
// Founder, 2026-12-15: "our multimedia can be dynamic: image, carousel, video, my pictures, designs" — every series can carry a visual.
const SERIES_FORMATS = {
  bitya: ['text', 'image', 'carousel'], from2045: ['text', 'image', 'carousel', 'video'], build_notes: ['text', 'image', 'carousel', 'video'],
  money_truths: ['text', 'image', 'carousel', 'video'], nations: ['text', 'image', 'carousel'], sunday: ['text', 'image', 'carousel'], other: ['text', 'image', 'carousel'],
};

const SLIDE = {
  type: 'object', additionalProperties: false, required: ['kicker', 'heading', 'text'],
  properties: {
    kicker: { type: 'string', description: 'Tiny label above the heading, 1 to 4 words (e.g. "From 2045", "Bitya asks"). Empty string if none.' },
    heading: { type: 'string', description: 'The big line on the slide. At most 12 words.' },
    text: { type: 'string', description: 'Supporting text on the slide. At most 40 words. Empty string if none.' },
  },
};
// A script-led video (server/story.js renders it). Founder, 2026-12-18: "generate scripts for videos and build really powerful
// videos": the hook stops the scroll, each scene is one beat, captions carry the words for people watching without sound.
const VIDEO = {
  type: 'object', additionalProperties: false, required: ['hook', 'hook_caption', 'scenes', 'cta', 'music'],
  properties: {
    hook: { type: 'string', description: 'Video only: the first words on screen, at most 8, a sharp question or a surprising TRUE claim. Empty for other formats.' },
    hook_caption: { type: 'string', description: 'What he says over the hook, at most 16 words. Empty for other formats.' },
    scenes: {
      type: 'array', description: 'Video only: 4 to 7 scenes, one beat each, building to a payoff. Empty for other formats.',
      items: {
        type: 'object', additionalProperties: false, required: ['on_screen', 'caption', 'seconds', 'photo'],
        properties: {
          on_screen: { type: 'string', description: 'At most 7 words, big on screen.' },
          caption: { type: 'string', description: 'What he says in this scene (burned in as a subtitle), at most 20 words, his voice.' },
          seconds: { type: 'number', description: '2.5 to 6.' },
          photo: { type: 'string', description: 'File name of one of his real photos to sit behind this scene, or empty. At most 2 scenes with a photo.' },
        },
      },
    },
    cta: { type: 'string', description: 'The end card line: what to do next (follow, comment with one word, save, share). At most 12 words.' },
    music: { type: 'string', enum: ['hopeful', 'calm', 'upbeat', 'focus', 'none'] },
  },
};
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['drafts'],
  properties: {
    drafts: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['slot', 'platform', 'series', 'format', 'title', 'body', 'note', 'idea_id', 'alt_text', 'slides', 'photo', 'video'],
        properties: {
          slot: { type: 'integer', description: 'The slot number this draft fills.' },
          platform: { type: 'string', enum: PLATFORMS },
          series: { type: 'string', enum: SERIES },
          format: { type: 'string', enum: FORMATS },
          title: { type: 'string', description: 'A short internal title for the control room (not posted).' },
          body: { type: 'string', description: 'The post text exactly as it would be published.' },
          note: { type: 'string', description: 'One or two lines for Emmanuel: why this post, and any fact he should check or add.' },
          idea_id: { type: 'integer', description: 'The id of the idea this draft uses, or 0.' },
          alt_text: { type: 'string', description: 'Alt text for the image or slides. Empty for text posts.' },
          slides: { type: 'array', items: SLIDE, description: 'For image: exactly 1. For carousel: 4 to 8. For video: 5 to 8 (each shown about 4 seconds). For text: empty.' },
          photo: { type: 'string', description: 'For an image post: the file name of one of Emmanuel\'s real photos that fits this post (it is posted instead of a designed card). Empty string for none.' },
          video: VIDEO,
        },
      },
    },
  },
};

function systemPrompt(lessons = []) {
  const voice = fs.readFileSync(path.join(BRAND, 'voice.md'), 'utf8');
  const facts = fs.readFileSync(path.join(BRAND, 'facts.md'), 'utf8');
  return `You are Kora, the writing assistant of Emmanuel Ohanwe. You draft social media posts in his voice, in the first person.
Emmanuel reads and approves every draft before anything is posted, so write the post you would be proud for him to publish,
and use the note to flag anything he should check.

How to work:
- Follow the voice guide below exactly: its rules for every draft, its series, and its wording rules.
- Use only facts from the facts file, from Emmanuel's ideas, or from a public source you name in the note. Never invent a
  number, quote, testimonial, user story, date or event. If a post would need one, write it without it.
- One idea per post. The first line must earn the second. End with a line worth quoting.
- Write for a phone screen: short paragraphs, plain words.
- Hashtags (founder, 2026-12-15): end every post with 3 to 5 hashtags people actually search and follow: one or two broad,
  high-reach tags (for example #Africa #Fintech #Stablecoins #AI #Nigeria #Leadership) and the rest specific to the post.
  On X at most 2. Never a trending tag that has nothing to do with the post just for reach, and never a pile mid-text.
- Every post should leave the reader knowing something useful they did not know: teach, explain, give the reason behind it.
- A slot marked TRENDING is about what is happening this week on Emmanuel's subjects (the naira and the cost of living,
  stablecoins and payments, African tech and trade, AI, education, leadership and governance). Use web search to find the
  story from the last 7 days that matters most to his audience, check it in a second source, and explain what it means for
  ordinary people and builders, from his experience. Put the source names and dates in the note. Never guess a rate or figure.
- LinkedIn posts: usually 80 to 220 words. X posts: at most 270 characters. Facebook: warm and community-minded.
- Do not repeat a topic, opening or closing line from the recent posts you are shown. Learn from their numbers when there are any.
- For ClickThinking with Bitya, write the child's imaginative question yourself (see 6a of the voice guide). Never claim Bitya
  literally said it.
- For image and carousel formats, the slides carry the visual; the body is the caption. Slides must make sense alone.
- For video, write the script in "video" (and 5 key slides as a fallback). Make people watch to the end: the hook is on screen in
  the first second (a question they want answered, or a true claim that surprises); open a loop early and close it at the end;
  one beat per scene and a change every 3 to 4 seconds; concrete over abstract (a market woman, a school fee, a transfer that
  failed); the payoff is the useful thing they learn; the end card invites one small action, ideally a comment. 20 to 45 seconds.
  Captions are what Emmanuel would say, in his voice: he may record them as a voice-over. Never a script for someone else's voice.
- Live Kobocent numbers may be given in the message: use only those, rounded down ("over 300 people"), say when they are from,
  and only in posts about building Kobocent. Never revenue, trading, yield or balance figures, and never Kobocent and ClickShift
  in the same post.
- A slot may come from this month's plan with a TOPIC: write about that topic, the plan already balanced the month.

<voice_guide>
${voice}
</voice_guide>

<facts>
${facts}
</facts>${lessons.length ? `

<lessons_learned>
From Kora's weekly reviews and Emmanuel's own rules. Follow them; they never override the wording rules or the facts rule.
${lessons.map((l) => `- ${l.kind === 'rule' ? 'Rule' : 'Lesson'}: ${l.text}`).join('\n')}
</lessons_learned>` : ''}`;
}

const lagosDate = (ms = Date.now()) => new Date(ms + 3600e3).toISOString().slice(0, 10);
const weekday = (ms = Date.now()) => new Date(ms + 3600e3).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

// Decide which drafts to ask for today: series that are behind their weekly target come first.
export function planSlots(settings, recent, count) {
  const weekAgo = Date.now() - 7 * 86400e3;
  const made = {};
  for (const p of recent || []) if (Number(p.created_at) > weekAgo && p.status !== 'skipped') made[p.series] = (made[p.series] || 0) + 1;
  const enabledPlatforms = PLATFORMS.filter((p) => settings.platforms?.[p]?.enabled);
  const isWeekend = ['Saturday', 'Sunday'].includes(weekday());
  const wants = Object.entries(settings.series || {})
    .filter(([k, v]) => v.enabled && v.per_week > 0 && (k !== 'sunday' || isWeekend))
    .map(([k, v]) => ({ series: k, behind: v.per_week - (made[k] || 0), share: (made[k] || 0) / v.per_week }))
    .filter((w) => w.behind > 0)
    .sort((a, b) => a.share - b.share || b.behind - a.behind);
  // About 60 % of posts carry a visual (Emmanuel wants images, carousels and videos, not only text).
  // Kora decides which slots get one, so it does not quietly default to text every time.
  const week = (recent || []).filter((p) => Number(p.created_at) > weekAgo && p.status !== 'skipped');
  let visuals = week.filter((p) => p.format && p.format !== 'text').length, total = week.length;
  // YouTube (2026-12-17): takes video only. A slot that comes out as a video goes to YouTube while it has had fewer than
  // its weekly share (3, or settings.platforms.youtube.per_week if that is ever added); the rest stay on the series' own platform.
  let ytWeek = week.filter((p) => p.platform === 'youtube').length;
  const ytTarget = Number(settings.platforms?.youtube?.per_week) || 3;
  // TikTok (2026-12-17) the same way: videos only, up to 3 a week, after YouTube has its share.
  let ttWeek = week.filter((p) => p.platform === 'tiktok').length;
  const ttTarget = Number(settings.platforms?.tiktok?.per_week) || 3;
  const slots = [];
  for (const w of wants) {
    if (slots.length >= count) break;
    const platform = (SERIES_PLATFORMS[w.series] || ['linkedin']).find((p) => enabledPlatforms.includes(p)) || enabledPlatforms[0] || 'linkedin';
    const options = SERIES_FORMATS[w.series] || ['text'];
    const visualOptions = options.filter((x) => x !== 'text');
    const wantVisual = visualOptions.length && platform !== 'x' && (total === 0 ? slots.length % 4 !== 3 : visuals / total < 0.75);
    const pickVisual = () => visualOptions[(total + slots.length) % visualOptions.length];
    let formats = wantVisual ? [pickVisual()] : ['text'];
    let to = platform;
    if (formats[0] === 'video' && enabledPlatforms.includes('youtube') && ytWeek < ytTarget) { to = 'youtube'; ytWeek++; }
    else if (formats[0] === 'video' && enabledPlatforms.includes('tiktok') && ttWeek < ttTarget) { to = 'tiktok'; ttWeek++; }
    if (to === 'tiktok' && formats[0] !== 'video') formats = options.includes('video') ? ['video'] : formats;
    if (to === 'tiktok' && formats[0] !== 'video') to = (SERIES_PLATFORMS[w.series] || ['linkedin']).find((p) => !['youtube', 'tiktok'].includes(p) && enabledPlatforms.includes(p)) || 'linkedin';
    if (to === 'youtube' && formats[0] !== 'video') formats = options.includes('video') ? ['video'] : formats;
    if (to === 'youtube' && formats[0] !== 'video') to = (SERIES_PLATFORMS[w.series] || ['linkedin']).find((p) => !['youtube', 'tiktok'].includes(p) && enabledPlatforms.includes(p)) || 'linkedin';
    total++; if (formats[0] !== 'text') visuals++;
    slots.push({ slot: slots.length + 1, series: w.series, platform: to, formats });
  }
  // One draft a day is about this week's news on his subjects (founder, 2026-12-15: "trending matters around my subject").
  const t = slots.find((s) => ['money_truths', 'nations', 'from2045', 'build_notes'].includes(s.series)) || slots[0];
  if (t) t.trending = true;
  return slots;
}

export async function writeDrafts({ apiKey, settings, recent, ideas, slots, extra, photos = [], lessons = [], numbers = null }) {
  if (!slots.length) return { drafts: [], usage: null, reason: 'Every series is on target this week.' };
  const client = new Anthropic({ apiKey });
  const recentLines = (recent || []).slice(0, 25).map((p) => {
    const nums = p.has_numbers ? ` | impressions ${p.impressions ?? '?'}, engagements ${p.engagements}` : '';
    return `- #${p.id} ${p.series} on ${p.platform} (${p.status}${nums}): ${String(p.body || '').replace(/\s+/g, ' ').slice(0, 220)}`;
  }).join('\n') || '(none yet)';
  const ideaLines = (ideas || []).map((i) => `- idea ${i.id}${i.series ? ` [${i.series}]` : ''}: ${String(i.text).replace(/\s+/g, ' ').slice(0, 600)}`).join('\n') || '(none)';
  const slotLines = slots.map((s) => `- slot ${s.slot}: series "${s.series}", platform "${s.platform}", format ${s.formats.length === 1 ? '"' + s.formats[0] + '" (required)' : 'one of ' + s.formats.join(' / ')}${s.trending ? ' — TRENDING: about this week\'s news' : ''}${s.day ? ` — DAY: ${s.day.name} on ${s.day.date}. Angle: ${s.day.angle} Mark the day in his voice as a thought leader; the image card names the day. Nothing that is not in the facts. It is already scheduled for that day.` : ''}${s.topic ? ` — TOPIC (this month's plan): ${s.topic}${s.why ? ` (why: ${s.why})` : ''}` : ''}`).join('\n');
  const photoLines = (photos || []).map((p) => `- ${p.file}: ${p.caption}${p.auto ? ' (auto)' : ''}`).join('\n');

  const user = `Today is ${weekday()}, ${lagosDate()} (Abuja).

Write exactly one draft for each slot:
${slotLines}

Emmanuel's ideas (use one where it fits a slot, and give its id; an idea that names a series belongs to that series):
${ideaLines}

Recent posts (avoid repeating them; numbers show what landed):
${recentLines}
${extra ? `\nNote from Emmanuel for this run: ${extra}\n` : ''}${numbersBlock(numbers)}
Use the format each slot asks for. For image, carousel and video, write slides that carry the idea on their own; the body is the caption.
${photoLines ? `\nEmmanuel's real photos (for an image post, set "photo" to one whose caption truly fits the post; still write the one slide as a fallback. A caption marked (auto) only describes what is visible: never name an event, place or date from it):\n${photoLines}\n` : ''}`;

  // Trending slots search the web (server-side web search). If the search tool is refused, the drafts are written without it.
  const wantSearch = slots.some((s) => s.trending);
  const base = {
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // if a safety classifier declines, the API retries on a suitable model in the same call
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: systemPrompt(lessons), cache_control: { type: 'ephemeral', ttl: '1h' } }],
  };
  const tools = wantSearch ? [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }] : null;
  const messages = [{ role: 'user', content: user }];
  let response;
  try {
    response = await send(client, { ...base, ...(tools ? { tools } : {}), messages });
    for (let i = 0; i < 4 && response.stop_reason === 'pause_turn'; i++) { // long searches pause; continue the same turn
      messages.push({ role: 'assistant', content: response.content });
      response = await send(client, { ...base, tools, messages });
    }
  } catch (e) {
    if (!tools || e?.status !== 400) throw e;
    messages.length = 1;
    response = await send(client, { ...base, messages: [{ role: 'user', content: user + '\n\n(Web search is unavailable today: write the TRENDING slot about a lasting theme instead, and say so in its note.)' }] });
  }

  if (response.stop_reason === 'refusal') throw new Error('Claude declined this request' + (response.stop_details?.category ? ` (${response.stop_details.category})` : ''));
  if (response.stop_reason === 'max_tokens') throw new Error('The drafts ran past the length limit; try fewer drafts per day.');
  const texts = response.content.filter((b) => b.type === 'text').map((b) => b.text);
  const text = texts.length ? texts[texts.length - 1] : '';
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Claude returned something that was not valid JSON.'); }
  const bySlot = new Map(slots.map((s) => [s.slot, s]));
  const drafts = (parsed.drafts || []).filter((d) => bySlot.has(d.slot) && String(d.body || '').trim()).map((d) => {
    const s = bySlot.get(d.slot);
    const format = s.formats.includes(d.format) ? d.format : 'text';
    const slides = Array.isArray(d.slides) ? d.slides.slice(0, format === 'image' ? 1 : 8) : [];
    const photo = format === 'image' && (photos || []).some((p) => p.file === d.photo) ? d.photo : '';
    const video = format === 'video' && d.video && String(d.video.hook || '').trim() && (d.video.scenes || []).length >= 2
      ? { ...d.video, scenes: d.video.scenes.slice(0, 7).map((x) => ({ ...x, photo: (photos || []).some((p) => p.file === x.photo) ? x.photo : '' })) } : null;
    const fmt = format === 'video' && !video && !slides.length ? 'text' : format !== 'text' && !slides.length && !photo && !video ? 'text' : format;
    return { ...d, series: s.series, platform: s.platform, format: fmt, slides, photo, video, scheduled_for: s.scheduled_for || null, plan_item_id: s.plan_item_id || null };
  });
  return { drafts, usage: response.usage, model: response.model };
}

// A caption for a new photo in the library: what is visible only. Used to pick photos for posts, never quoted as fact.
export async function describePhoto({ apiKey, jpeg }) {
  const client = new Anthropic({ apiKey });
  const response = await send(client, {
    model: MODEL, max_tokens: 1000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } },
      { type: 'text', text: 'This photo is from Emmanuel Ohanwe\'s own library, for choosing images for his posts. In one sentence of at most 25 words, describe what is visible: the setting, what is happening, the mood (for example: "A man speaking at a lectern to a seated audience in a large hall"). Do not guess names, places, events or dates. Reply with the sentence only.' },
    ] }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to describe this photo');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
  if (!text) throw new Error('No caption came back');
  return text.replace(/^["']|["']$/g, '').slice(0, 300);
}

// A visual for a draft that already exists (the control room's "Add a visual"): Claude writes the slides, the worker renders them.
const VISUAL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['format', 'alt_text', 'slides', 'video'],
  properties: {
    format: { type: 'string', enum: ['image', 'carousel', 'video'] },
    alt_text: { type: 'string' },
    video: VIDEO,
    slides: { type: 'array', items: SLIDE, description: 'image: exactly 1. carousel: 4 to 8. video: 5 to 8.' },
  },
};
export async function makeVisual({ apiKey, post, format, lessons = [], photos = [] }) {
  const client = new Anthropic({ apiKey });
  const ask = format ? `Make it a "${format}".` : 'Choose image (one strong card), carousel (a short teaching sequence) or video (a slide video) — whichever makes this post land fastest.';
  const response = await send(client, {
    model: MODEL, max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: VISUAL_SCHEMA } },
    system: [{ type: 'text', text: systemPrompt(lessons), cache_control: { type: 'ephemeral', ttl: '1h' } }],
    messages: [{ role: 'user', content: `Write the slides (and for a video, the script in "video") for a visual that goes with this ${post.series} post on ${post.platform}. ${ask}
The slides must use only what the post says (no new facts), and make sense on their own in a feed.${photos.length ? `\nHis real photos you may put behind at most 2 video scenes:\n${photos.map((p) => `- ${p.file}: ${p.caption}`).join('\n')}` : ''}

<post>
${post.body}
</post>` }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined this request');
  if (response.stop_reason === 'max_tokens') throw new Error('The visual ran past the length limit');
  const out = JSON.parse(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  out.slides = (out.slides || []).slice(0, out.format === 'image' ? 1 : 8);
  if (out.format !== 'video' || !String(out.video?.hook || '').trim() || (out.video?.scenes || []).length < 2) out.video = null;
  if (!out.slides.length) throw new Error('Claude returned no slides');
  return out;
}

// ── Live Kobocent numbers (public GET api.kobocent.com/api/stats/summary), as a short block for prompts
export function numbersBlock(n) {
  if (!n || !n.grand) return '';
  const r = (x) => { x = Math.floor(Number(x) || 0); return x >= 1000 ? Math.floor(x / 100) * 100 : x >= 100 ? Math.floor(x / 10) * 10 : x; };
  const lines = [
    `people with a Kobocent account: ${r(n.users?.total ?? n.grand.total_users)}`, `new in the last 30 days: ${r(n.users?.new_30d)}`,
    `active in the last 7 days: ${r(n.grand.active_users_7d)}`, `payments to Nigerian banks: ${r(n.bank_transfers?.transactions)}`,
    `bills paid (airtime, data, electricity, TV): ${r(n.utility?.total_payments)}`, `naira deposits: ${r(n.fiat?.transactions)}`,
  ];
  const day = new Date(Number(n.generated_at) || Date.now()).toISOString().slice(0, 10);
  return `\nKobocent's live numbers (read ${day}, already rounded down; only for posts about building Kobocent; say "as of" the month):\n${lines.map((l) => '- ' + l).join('\n')}\n`;
}

// One structured call with adaptive thinking, the brand system prompt, optional web search (continues past pause_turn).
async function ask({ apiKey, lessons = [], user, schema, search = 0, effort = 'high', max_tokens = 16000, images = [] }) {
  const client = new Anthropic({ apiKey });
  const base = {
    model: MODEL, max_tokens, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', thinking: { type: 'adaptive' },
    output_config: { effort, format: { type: 'json_schema', schema } },
    system: [{ type: 'text', text: systemPrompt(lessons), cache_control: { type: 'ephemeral', ttl: '1h' } }],
  };
  const content = images.length ? [...images.map((b) => ({ type: 'image', source: { type: 'base64', media_type: b.mime || 'image/jpeg', data: b.data.toString('base64') } })), { type: 'text', text: user }] : user;
  const messages = [{ role: 'user', content }];
  const tools = search ? [{ type: 'web_search_20260318', name: 'web_search', max_uses: search }] : null;
  let response;
  try {
    response = await send(client, { ...base, ...(tools ? { tools } : {}), messages });
    for (let i = 0; i < 4 && response.stop_reason === 'pause_turn'; i++) { messages.push({ role: 'assistant', content: response.content }); response = await send(client, { ...base, tools, messages }); }
  } catch (e) {
    if (!tools || e?.status !== 400) throw e;
    response = await send(client, { ...base, messages: [{ role: 'user', content }] });
  }
  if (response.stop_reason === 'refusal') throw new Error('Claude declined this request');
  if (response.stop_reason === 'max_tokens') throw new Error('The answer ran past the length limit');
  const texts = response.content.filter((b) => b.type === 'text').map((b) => b.text);
  try { return { out: JSON.parse(texts[texts.length - 1] || ''), usage: response.usage }; } catch { throw new Error('Claude returned something that was not valid JSON'); }
}

const str = { type: 'string' };
// ── The month plan (founder, 2026-12-18: "every month I should see Kora's plan for the month and her thoughts behind it")
const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['thinking', 'summary', 'items'],
  properties: {
    thinking: { type: 'string', description: 'Kora\'s thoughts behind the plan, to Emmanuel, 200 to 450 words, plain paragraphs: what this month is for, what last month taught (with the numbers if any), why this mix of series, platforms and formats, which key days and why, the resources it will draw on (facts, his photos, his ideas, live Kobocent numbers, the news), and what it wants from him (a photo, a story, a voice-over).' },
    summary: {
      type: 'object', additionalProperties: false, required: ['goals', 'weekly_focus', 'resources', 'video_plan', 'asks'],
      properties: {
        goals: { type: 'array', items: str, description: '2 to 4 goals for the month, each one line.' },
        weekly_focus: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['week', 'focus'], properties: { week: str, focus: str } } },
        resources: { type: 'array', items: str, description: 'What the posts will draw on.' },
        video_plan: { type: 'string', description: 'One or two lines: how many videos, where, what kind.' },
        asks: { type: 'array', items: str, description: 'What Kora needs from Emmanuel this month (a photo of X, a story about Y, a voice-over). May be empty.' },
      },
    },
    items: {
      type: 'array', description: 'Every planned post from the first day given to the end of the month.',
      items: {
        type: 'object', additionalProperties: false, required: ['day', 'slot_time', 'platform', 'series', 'format', 'topic', 'why', 'key_day', 'trending'],
        properties: {
          day: { type: 'string', description: 'YYYY-MM-DD' }, slot_time: { type: 'string', description: 'HH:MM (Abuja) from the platform\'s posting times, or empty for the first one.' },
          platform: { type: 'string', enum: PLATFORMS }, series: { type: 'string', enum: SERIES }, format: { type: 'string', enum: FORMATS },
          topic: { type: 'string', description: 'What this post is about, specific enough to write from, one or two sentences. For a trending slot: the theme; the story is found on the day.' },
          why: { type: 'string', description: 'One line: why this post, on this day, on this platform.' },
          key_day: { type: 'string', description: 'The key day this post marks, or empty.' }, trending: { type: 'boolean' },
        },
      },
    },
  },
};
export async function planMonth({ apiKey, month, from, settings, days = [], lessons = [], review = null, numbers = null, ideas = [], notes = '', photos = [] }) {
  const enabled = PLATFORMS.filter((p) => settings.platforms?.[p]?.enabled);
  const plat = enabled.map((p) => { const x = settings.platforms[p]; return `- ${p}: at most ${x.daily_cap || 1} a day, times ${(x.times || []).join(', ') || 'any'}${p === 'youtube' || p === 'tiktok' ? ' (video only)' : p === 'x' ? ' (text or image)' : ''}`; }).join('\n') || '- linkedin';
  const series = Object.entries(settings.series || {}).filter(([, v]) => v.enabled).map(([k, v]) => `- ${k}: ${v.per_week} a week`).join('\n');
  const perf = review ? summarise(review) : '(no numbers yet)';
  const user = `Plan ${month} for Emmanuel, from ${from} to the end of the month. Today is ${lagosDate()}.

Platforms switched on:
${plat}

Series and their weekly targets (Sunday only on weekends; faith days stay free of product):
${series}

Key days this month (mark the ones that fit him; each gets one designed post, scheduled on the day):
${days.map((d) => `- ${d.date}: ${d.name} (${d.kind}): ${d.angle}`).join('\n') || '(none)'}

What the last four weeks showed:
${perf}

Emmanuel's ideas waiting to be used:
${(ideas || []).map((i) => `- idea ${i.id}: ${String(i.text).replace(/\s+/g, ' ').slice(0, 300)}`).join('\n') || '(none)'}
${notes ? `\nEmmanuel's notes for this plan (follow them): ${notes}\n` : ''}${numbersBlock(numbers)}
${photos.length ? `He has ${photos.length} real photos in his library (Kora can use them in image posts and video scenes).\n` : ''}
Rules for the plan: about ${Math.max(1, Number(settings.drafts_per_day) || 3)} posts on a busy day, fewer on quiet ones, never above a
platform's daily cap; meet each series' weekly target; about 60% carry a visual; when YouTube or TikTok is on, 2 to 3 videos a week
there; one trending slot a week on his subjects (its topic is the theme, the story is chosen on the day); vary openings and formats;
spread the month so it builds (a thread of ideas, not random posts). You may search the web for events in his fields this month
(fintech, stablecoins, African trade, AI, education, governance) that are worth a post, and say so in "why".`;
  const { out, usage } = await ask({ apiKey, lessons, user, schema: PLAN_SCHEMA, search: 4, effort: 'high', max_tokens: 32000 });
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const cap = Object.fromEntries(enabled.map((p) => [p, Number(settings.platforms[p].daily_cap) || 1])); const used = {};
  out.items = (out.items || []).filter((it) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(it.day) || it.day.slice(0, 7) !== month || it.day < from || Number(it.day.slice(8)) > last) return false;
    if (!enabled.includes(it.platform)) it.platform = enabled[0] || 'linkedin';
    if (['youtube', 'tiktok'].includes(it.platform)) it.format = 'video';
    if (it.platform === 'x' && !['text', 'image'].includes(it.format)) it.format = 'image';
    const k = it.day + it.platform; used[k] = (used[k] || 0) + 1; return used[k] <= (cap[it.platform] || 1);
  });
  return { ...out, usage };
}

function summarise(review) {
  const rows = (review.posts || []).filter((p) => p.status === 'published');
  const withN = rows.filter((p) => p.impressions != null || p.reactions != null);
  const eng = (p) => (Number(p.reactions) || 0) + (Number(p.comments) || 0) + (Number(p.shares) || 0) + (Number(p.saves) || 0);
  const by = (k) => { const m = {}; for (const p of withN) { const g = (m[p[k]] ||= { n: 0, imp: 0, eng: 0 }); g.n++; g.imp += Number(p.impressions) || 0; g.eng += eng(p); } return Object.entries(m).map(([key, g]) => `${key}: ${g.n} post(s), avg ${Math.round(g.imp / g.n)} views, avg ${Math.round(g.eng / g.n)} engagements`).join('; '); };
  const skipped = (review.posts || []).filter((p) => p.status === 'skipped').length, drafted = (review.posts || []).filter((p) => p.source === 'kora').length;
  return `${rows.length} published, ${withN.length} with numbers. By series: ${by('series') || '—'}. By platform: ${by('platform') || '—'}. By format: ${by('format') || '—'}. He skipped ${skipped} of ${drafted} drafts.`;
}

// ── Weekly self-review (founder, 2026-12-18: "a way that Kora self-improves")
const REVIEW_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'lessons'],
  properties: {
    summary: { type: 'string', description: 'Three to five sentences to Emmanuel: what worked, what did not, what Kora will do differently.' },
    lessons: {
      type: 'array', description: 'At most 6. "lesson" = an observation Kora uses at once. "rule" = a change to how Kora works (needs his approval).',
      items: { type: 'object', additionalProperties: false, required: ['kind', 'text', 'evidence'], properties: { kind: { type: 'string', enum: ['lesson', 'rule'] }, text: str, evidence: str } },
    },
  },
};
export async function weeklyReview({ apiKey, week, review, lessons = [] }) {
  const posts = (review.posts || []).map((p) => {
    const nums = p.impressions != null || p.reactions != null ? ` | views ${p.impressions ?? '?'}, reactions ${p.reactions ?? 0}, comments ${p.comments ?? 0}, shares ${p.shares ?? 0}, saves ${p.saves ?? 0}` : '';
    const edited = p.original_body && p.original_body !== p.body ? `\n  HE EDITED IT. Kora wrote: ${String(p.original_body).replace(/\s+/g, ' ').slice(0, 400)}\n  He published: ${String(p.body).replace(/\s+/g, ' ').slice(0, 400)}` : `\n  ${String(p.body || '').replace(/\s+/g, ' ').slice(0, 300)}`;
    return `- #${p.id} ${p.series} on ${p.platform}, ${p.format}, ${p.status}${p.source === 'admin' ? ' (written by him)' : ''}${nums}${edited}`;
  }).join('\n');
  const user = `Weekly review ${week}. Look at the last four weeks honestly and learn.

${posts || '(no posts yet)'}

Comments people left and how he answered:
${(review.comments || []).map((c) => `- ${c.channel}: "${c.comment}" → ${c.status}${c.chosen ? ': "' + c.chosen + '"' : ''}`).join('\n') || '(none)'}

Followers now: ${(review.followers || []).map((f) => `${f.platform} ${f.count}`).join(', ') || 'not recorded'}

Lessons and rules already in place (do not repeat them; you may propose retiring one that the numbers now contradict):
${(review.lessons || []).map((l) => `- [${l.status}] ${l.kind}: ${l.text}`).join('\n') || '(none)'}

How to judge: engagement per view beats raw views; a skipped draft means he did not want it; his edits show his real voice (what he
cuts, adds or softens is the strongest signal you have). With few numbers, say "early signal" and prefer lessons about his edits and
skips. Propose a "rule" only when it would change what Kora does (format mix, hooks, length, posting times, topics to drop or add).`;
  const { out } = await ask({ apiKey, lessons, user, schema: REVIEW_SCHEMA, effort: 'high', max_tokens: 12000 });
  return out;
}

// ── Replies to comments (founder, 2026-12-18: "send in comments from different posts and channels so Kora sends me a response")
const REPLY_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['comment', 'author', 'options', 'advice', 'decision', 'reason', 'best'],
  properties: {
    comment: { type: 'string', description: 'The comment being answered, as written (read from the screenshot if there is one).' },
    author: { type: 'string', description: 'The commenter\'s name if known, else empty.' },
    options: { type: 'array', description: 'Exactly 3 replies he could post: short, warm, and one that adds something useful.', items: { type: 'object', additionalProperties: false, required: ['label', 'text'], properties: { label: str, text: str } } },
    advice: { type: 'string', description: 'One line: anything to know before replying (e.g. "looks like spam, no reply", "move this to a DM", "a Kobocent support issue: point to support@kobocent.com"). Empty if none.' },
    decision: { type: 'string', enum: ['reply', 'needs_emmanuel', 'no_reply'], description: 'reply: one of the options is safe to post as him without his look. needs_emmanuel: he should see it first. no_reply: spam, a scam, abuse or a bot.' },
    reason: { type: 'string', description: 'For needs_emmanuel or no_reply: one short line on why, to him (e.g. "Asks to meet you about an investment"). Empty for reply.' },
    best: { type: 'integer', description: 'The index (0, 1 or 2) of the option to post when decision is reply.' },
  },
};
export async function replyOptions({ apiKey, lessons = [], channel = 'linkedin', author = '', comment = '', postBody = '', context = '', note = '', image = null }) {
  const user = `Someone commented on Emmanuel's ${channel} post. Write 3 replies he could post, in his voice, first person.
${postBody ? `\nHis post:\n${String(postBody).slice(0, 1500)}\n` : ''}${context ? `\nContext from him: ${context}\n` : ''}
${image ? 'The comment (and maybe the post) is in the screenshot. Read it exactly.' : `The comment${author ? ` by ${author}` : ''}:\n${comment}`}
${note ? `\nHis note for these replies: ${note}\n` : ''}
Rules: thank people by first name when it is known; answer the actual point; one idea, no lecture; never argue, never promise a date,
a return or a feature; no number that is not in the facts; LinkedIn under 60 words, X under 270 characters, Facebook warm and plain.
If the comment is about a problem with Kobocent, be kind and point them to support@kobocent.com or @kobocentbot, never to a DM about
money. If it is spam, abuse or a scam, say so in advice and keep the options very short and neutral.

Then decide (Kora may post a "reply" as him without asking, so be careful; when unsure, choose needs_emmanuel):
- reply: thanks, praise, congratulations, "Amen", a simple question the facts answer, a fair point he would agree with, a
  Kobocent support question that only needs the kind pointer to support@kobocent.com or @kobocentbot.
- needs_emmanuel: they want to speak to him, meet, call, DM or work with him; an investment, partnership, press, speaking, job or
  business offer; criticism, anger, a complaint, a debate (politics, religion, tribe), or anything heated; money lost or stuck, an
  account in trouble, anything legal; a personal or painful matter (grief, illness, someone in distress); a question whose honest
  answer is not in the facts; a public figure, a partner or someone he clearly knows; anything where a wrong word could hurt his name.
- no_reply: spam, scams, "DM me to earn", bots, abuse, links to unknown sites.`;
  const { out } = await ask({ apiKey, lessons, user, schema: REPLY_SCHEMA, effort: 'medium', max_tokens: 6000, images: image ? [image] : [] });
  out.options = (out.options || []).slice(0, 3);
  if (!['reply', 'needs_emmanuel', 'no_reply'].includes(out.decision)) out.decision = 'needs_emmanuel';
  if (!(out.best >= 0 && out.best < out.options.length)) { out.best = 0; if (out.decision === 'reply') out.decision = 'needs_emmanuel'; }
  return out;
}
