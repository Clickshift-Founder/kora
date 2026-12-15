// Telegram approvals for Kora (a separate bot made with @BotFather, not the Kobocent bots).
// Kora sends each new draft to Emmanuel's chat with Approve / Skip buttons; replying to the draft with new text rewrites it.
// Outbound only: long-polls getUpdates, opens no port. Only TELEGRAM_CHAT_ID is listened to; everyone else is ignored.
const fs = require('fs');
const path = require('path');

const STATE = path.join(__dirname, 'telegram-state.json'); // { offset, map: { messageId: postId } }
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { offset: 0, map: {} }; } };
const writeState = (s) => {
  const keys = Object.keys(s.map || {}); if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete s.map[k];
  fs.writeFileSync(STATE, JSON.stringify(s), { mode: 0o600 });
};

function client(env) {
  const base = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}`;
  async function api(method, body, timeoutMs = 20000) {
    const r = await fetch(`${base}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
    return j.result;
  }
  async function upload(method, field, file, extra) {
    const fd = new FormData();
    fd.append('chat_id', String(env.TELEGRAM_CHAT_ID));
    for (const [k, v] of Object.entries(extra || {})) fd.append(k, typeof v === 'string' ? v : JSON.stringify(v));
    fd.append(field, new Blob([fs.readFileSync(file)]), path.basename(file));
    const r = await fetch(`${base}/${method}`, { method: 'POST', body: fd, signal: AbortSignal.timeout(120000) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
    return j.result;
  }
  async function album(files) {
    const fd = new FormData(); fd.append('chat_id', String(env.TELEGRAM_CHAT_ID));
    fd.append('media', JSON.stringify(files.slice(0, 10).map((f, i) => ({ type: 'photo', media: `attach://f${i}` }))));
    files.slice(0, 10).forEach((f, i) => fd.append(`f${i}`, new Blob([fs.readFileSync(f)]), path.basename(f)));
    const r = await fetch(`${base}/sendMediaGroup`, { method: 'POST', body: fd, signal: AbortSignal.timeout(120000) });
    const j = await r.json().catch(() => ({})); if (!j.ok) throw new Error(`Telegram sendMediaGroup: ${j.description || r.status}`);
  }
  return { api, upload, album };
}

const SERIES = { bitya: 'ClickThinking with Bitya', from2045: 'From 2045', build_notes: 'Build notes', money_truths: 'Money truths', nations: 'Letters to nations', sunday: 'Sunday', other: 'Other' };
const buttons = (id) => ({ inline_keyboard: [[{ text: '✅ Approve', callback_data: `a:${id}` }, { text: '⏭ Skip', callback_data: `s:${id}` }]] });

// Sends one draft: its visual first (if any), then the text with the buttons. Returns nothing; throws on failure.
async function sendDraft(env, draft) {
  const tg = client(env); const st = readState();
  const files = (draft.media || []).filter((m) => m.file && fs.existsSync(m.file));
  const video = files.find((m) => m.kind === 'video');
  if (video) await tg.upload('sendVideo', 'video', video.file, { supports_streaming: 'true' });
  else if (files.length > 1) await tg.album(files.map((m) => m.file));
  else if (files.length === 1) await tg.upload('sendPhoto', 'photo', files[0].file);
  const head = `Draft #${draft.id} · ${SERIES[draft.series] || draft.series} · ${draft.platform}${draft.format !== 'text' ? ' · ' + draft.format : ''}`;
  const note = draft.note ? `\n\nNote: ${draft.note}` : '';
  const text = `${head}\n\n${draft.body}${note}\n\nReply to this message with new text to rewrite it.`.slice(0, 4096);
  const m = await tg.api('sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text, reply_markup: buttons(draft.id), link_preview_options: { is_disabled: true } });
  st.map[m.message_id] = draft.id; writeState(st);
}

// A draft approved, skipped or posted in the control room: its Telegram buttons change too, so nothing can be approved twice.
// lookup(ids) → posts with { id, status }. Checks the 20 newest messages whose buttons are still open.
const SETTLED = { approved: '✅ Approved', posting: '✅ Approved', published: '✅ Posted', skipped: '⏭ Skipped' };
async function settle(env, lookup) {
  const st = readState(); st.done ||= {};
  const open = Object.entries(st.map || {}).filter(([mid]) => !st.done[mid]).slice(-20);
  if (!open.length) return 0;
  const posts = await lookup([...new Set(open.map(([, id]) => Number(id)))]);
  const status = new Map(posts.map((p) => [Number(p.id), p.status]));
  const tg = client(env); let n = 0;
  for (const [mid, id] of open) {
    const label = SETTLED[status.get(Number(id))];
    if (!label) continue;
    await tg.api('editMessageReplyMarkup', { chat_id: env.TELEGRAM_CHAT_ID, message_id: Number(mid), reply_markup: { inline_keyboard: [[{ text: label, callback_data: 'x:0' }]] } })
      .catch(() => {}); // already edited, or too old to edit: either way it is settled
    st.done[mid] = 1; n++;
  }
  const keys = Object.keys(st.done); if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete st.done[k];
  writeState(st);
  return n;
}

async function send(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) throw new Error('TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not in .env');
  await client(env).api('sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text: String(text).slice(0, 4096) });
}

// Reads button taps and replies. decide(action, id, body) calls the control room and returns the updated post.
async function poll(env, decide, log, waitSecs = 25, onStart) {
  const tg = client(env); const st = readState();
  const updates = await tg.api('getUpdates', { offset: st.offset || 0, timeout: waitSecs, allowed_updates: ['message', 'callback_query'] }, (waitSecs + 10) * 1000);
  for (const u of updates) {
    st.offset = u.update_id + 1; writeState(st);
    const chat = String(u.callback_query?.message?.chat?.id ?? u.message?.chat?.id ?? '');
    if (chat !== String(env.TELEGRAM_CHAT_ID)) continue; // only Emmanuel's chat
    try {
      if (u.callback_query) {
        const cq = u.callback_query; const [a, raw] = String(cq.data || '').split(':'); const id = Number(raw);
        const action = a === 'a' ? 'approve' : a === 's' ? 'skip' : null;
        if (!action || !id) { await tg.api('answerCallbackQuery', { callback_query_id: cq.id }); continue; }
        let msg;
        try {
          const out = await decide(action, id);
          const when = out?.post?.scheduled_for ? new Date(Number(out.post.scheduled_for) + 3600e3).toISOString().replace('T', ' ').slice(0, 16) + ' (Abuja)' : '';
          msg = action === 'approve' ? `Approved. It goes out ${when || 'at the next free time'}.` : 'Skipped.';
          await tg.api('editMessageReplyMarkup', { chat_id: env.TELEGRAM_CHAT_ID, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [[{ text: action === 'approve' ? '✅ Approved' : '⏭ Skipped', callback_data: 'x:0' }]] } }).catch(() => {});
          { const s3 = readState(); s3.done ||= {}; s3.done[cq.message.message_id] = 1; writeState(s3); }
        } catch (e) { msg = e.message.replace(/^worker\/decision: \d+\s*/, ''); }
        await tg.api('answerCallbackQuery', { callback_query_id: cq.id, text: msg.slice(0, 190), show_alert: false });
        if (action === 'approve' && !/^Approved/.test(msg)) await send(env, `Draft #${id}: ${msg}`);
        log('info', 'telegram', `#${id} ${action} from Telegram: ${msg}`);
      } else if (u.message?.reply_to_message && u.message.text) {
        const id = st.map[u.message.reply_to_message.message_id];
        if (!id) { await send(env, 'Reply to the draft message itself (the one with the buttons) to rewrite it.'); continue; }
        await decide('edit', id, u.message.text);
        await tg.api('sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text: `Draft #${id} rewritten. Tap Approve when it is ready:\n\n${u.message.text}`.slice(0, 4096), reply_markup: buttons(id) })
          .then((m) => { const s2 = readState(); s2.map[m.message_id] = id; writeState(s2); });
        log('info', 'telegram', `#${id} rewritten from Telegram`);
      } else if (u.message?.photo?.length || /^image\//.test(u.message?.document?.mime_type || '')) {
        // A photo sent to Kora goes into the photo library (server/photos.js); its caption, if any, describes it.
        const fileId = u.message.photo?.length ? u.message.photo[u.message.photo.length - 1].file_id : u.message.document.file_id;
        const f = await tg.api('getFile', { file_id: fileId });
        const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`, { signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error('download failed ' + r.status);
        const caption = String(u.message.caption || '').trim();
        const name = await require('./photos').add(Buffer.from(await r.arrayBuffer()), caption);
        await send(env, caption ? `Saved to your photo library as ${name}: "${caption}". Kora can use it in image posts.`
          : `Saved to your photo library as ${name}. Kora will describe what it shows within a minute. Next time, add a caption (who, where, when) so posts can mention the event.`);
        log('info', 'photos', `New photo from Telegram: ${name}`);
      } else if (u.message?.text === '/start' || u.message?.text === '/help') {
        await send(env, 'Kora is here. New drafts arrive in this chat with Approve and Skip. Reply to a draft with new text to rewrite it. Send me a photo (with a caption saying who, where and when) to add it to your photo library. Everything else is in the control room.');
        if (onStart) await onStart(); // drafts written before this chat was opened arrive now
      }
    } catch (e) { log('warn', 'telegram', `Could not act on a Telegram update: ${e.message}`); }
  }
}

module.exports = {sendDraft, send, poll, settle };
