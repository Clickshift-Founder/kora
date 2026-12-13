// Kora's writer: asks Claude for drafts in Emmanuel's voice. Every draft waits for his approval; nothing here publishes.
// Uses the official Anthropic SDK. The voice guide and facts are a stable, cached system prompt; the day's plan is the message.
import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BRAND = path.join(here, '..', 'brand');
export const MODEL = 'claude-opus-5-5';

const SERIES = ['bitya', 'from2045', 'build_notes', 'money_truths', 'nations', 'sunday', 'other'];
const PLATFORMS = ['linkedin', 'x', 'facebook', 'instagram', 'tiktok', 'youtube'];
const FORMATS = ['text', 'image', 'carousel', 'video'];

// Which platforms suit each series (voice guide §6), best first.
const SERIES_PLATFORMS = {
  bitya: ['linkedin', 'facebook', 'instagram'], from2045: ['linkedin', 'x'], build_notes: ['linkedin', 'x'],
  money_truths: ['facebook', 'linkedin', 'tiktok'], nations: ['linkedin', 'x'], sunday: ['facebook'], other: ['linkedin'],
};
// Formats Kora may choose per series. Video is a short text-slide video (no face, no voice).
const SERIES_FORMATS = {
  bitya: ['text', 'image'], from2045: ['text', 'image', 'carousel'], build_notes: ['text', 'carousel'],
  money_truths: ['text', 'image', 'carousel', 'video'], nations: ['text', 'carousel'], sunday: ['text', 'image'], other: ['text'],
};

const SLIDE = {
  type: 'object', additionalProperties: false, required: ['kicker', 'heading', 'text'],
  properties: {
    kicker: { type: 'string', description: 'Tiny label above the heading, 1 to 4 words (e.g. "From 2045", "Bitya asks"). Empty string if none.' },
    heading: { type: 'string', description: 'The big line on the slide. At most 12 words.' },
    text: { type: 'string', description: 'Supporting text on the slide. At most 40 words. Empty string if none.' },
  },
};
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['drafts'],
  properties: {
    drafts: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['slot', 'platform', 'series', 'format', 'title', 'body', 'note', 'idea_id', 'alt_text', 'slides'],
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
        },
      },
    },
  },
};

function systemPrompt() {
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
- Write for a phone screen: short paragraphs, plain words, no hashtag piles (at most 3 relevant hashtags on LinkedIn, none on Facebook).
- LinkedIn posts: usually 80 to 220 words. X posts: at most 270 characters. Facebook: warm and community-minded.
- Do not repeat a topic, opening or closing line from the recent posts you are shown. Learn from their numbers when there are any.
- For ClickThinking with Bitya, write the child's imaginative question yourself (see 6a of the voice guide). Never claim Bitya
  literally said it.
- For image, carousel and video formats, the slides carry the visual; the body is the caption. Slides must make sense alone.

<voice_guide>
${voice}
</voice_guide>

<facts>
${facts}
</facts>`;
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
  const slots = [];
  for (const w of wants) {
    if (slots.length >= count) break;
    const platform = (SERIES_PLATFORMS[w.series] || ['linkedin']).find((p) => enabledPlatforms.includes(p)) || enabledPlatforms[0] || 'linkedin';
    const options = SERIES_FORMATS[w.series] || ['text'];
    const visualOptions = options.filter((x) => x !== 'text');
    const wantVisual = visualOptions.length && platform !== 'x' && (total === 0 ? slots.length % 2 === 0 : visuals / total < 0.6);
    const pickVisual = () => visualOptions[(total + slots.length) % visualOptions.length];
    const formats = wantVisual ? [pickVisual()] : ['text'];
    total++; if (wantVisual) visuals++;
    slots.push({ slot: slots.length + 1, series: w.series, platform, formats });
  }
  return slots;
}

export async function writeDrafts({ apiKey, settings, recent, ideas, slots, extra }) {
  if (!slots.length) return { drafts: [], usage: null, reason: 'Every series is on target this week.' };
  const client = new Anthropic({ apiKey });
  const recentLines = (recent || []).slice(0, 25).map((p) => {
    const nums = p.has_numbers ? ` | impressions ${p.impressions ?? '?'}, engagements ${p.engagements}` : '';
    return `- #${p.id} ${p.series} on ${p.platform} (${p.status}${nums}): ${String(p.body || '').replace(/\s+/g, ' ').slice(0, 220)}`;
  }).join('\n') || '(none yet)';
  const ideaLines = (ideas || []).map((i) => `- idea ${i.id}${i.series ? ` [${i.series}]` : ''}: ${String(i.text).replace(/\s+/g, ' ').slice(0, 600)}`).join('\n') || '(none)';
  const slotLines = slots.map((s) => `- slot ${s.slot}: series "${s.series}", platform "${s.platform}", format ${s.formats.length === 1 ? '"' + s.formats[0] + '" (required)' : 'one of ' + s.formats.join(' / ')}`).join('\n');

  const user = `Today is ${weekday()}, ${lagosDate()} (Abuja).

Write exactly one draft for each slot:
${slotLines}

Emmanuel's ideas (use one where it fits a slot, and give its id; an idea that names a series belongs to that series):
${ideaLines}

Recent posts (avoid repeating them; numbers show what landed):
${recentLines}
${extra ? `\nNote from Emmanuel for this run: ${extra}\n` : ''}
Use the format each slot asks for. For image, carousel and video, write slides that carry the idea on their own; the body is the caption.`;

  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // if a safety classifier declines, the API retries on a suitable model in the same call
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral', ttl: '1h' } }],
    messages: [{ role: 'user', content: user }],
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude declined this request' + (response.stop_details?.category ? ` (${response.stop_details.category})` : ''));
  if (response.stop_reason === 'max_tokens') throw new Error('The drafts ran past the length limit; try fewer drafts per day.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Claude returned something that was not valid JSON.'); }
  const bySlot = new Map(slots.map((s) => [s.slot, s]));
  const drafts = (parsed.drafts || []).filter((d) => bySlot.has(d.slot) && String(d.body || '').trim()).map((d) => {
    const s = bySlot.get(d.slot);
    const format = s.formats.includes(d.format) ? d.format : 'text';
    const slides = Array.isArray(d.slides) ? d.slides.slice(0, format === 'image' ? 1 : 8) : [];
    return { ...d, series: s.series, platform: s.platform, format: format !== 'text' && !slides.length ? 'text' : format, slides };
  });
  return { drafts, usage: response.usage, model: response.model };
}

// A visual for a draft that already exists (the control room's "Add a visual"): Claude writes the slides, the worker renders them.
const VISUAL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['format', 'alt_text', 'slides'],
  properties: {
    format: { type: 'string', enum: ['image', 'carousel', 'video'] },
    alt_text: { type: 'string' },
    slides: { type: 'array', items: SLIDE, description: 'image: exactly 1. carousel: 4 to 8. video: 5 to 8.' },
  },
};
export async function makeVisual({ apiKey, post, format }) {
  const client = new Anthropic({ apiKey });
  const ask = format ? `Make it a "${format}".` : 'Choose image (one strong card), carousel (a short teaching sequence) or video (a slide video) — whichever makes this post land fastest.';
  const response = await client.beta.messages.create({
    model: MODEL, max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: VISUAL_SCHEMA } },
    system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral', ttl: '1h' } }],
    messages: [{ role: 'user', content: `Write the slides for a visual that goes with this ${post.series} post on ${post.platform}. ${ask}
The slides must use only what the post says (no new facts), and make sense on their own in a feed.

<post>
${post.body}
</post>` }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined this request');
  if (response.stop_reason === 'max_tokens') throw new Error('The visual ran past the length limit');
  const out = JSON.parse(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  out.slides = (out.slides || []).slice(0, out.format === 'image' ? 1 : 8);
  if (!out.slides.length) throw new Error('Claude returned no slides');
  return out;
}
