#!/usr/bin/env node
// Prints the chat id of whoever last messaged Kora's Telegram bot. Send the bot /start first, then run: node telegram-chat-id.js
const fs = require('fs');
const path = require('path');
const env = {};
for (const line of (fs.existsSync(path.join(__dirname, '.env')) ? fs.readFileSync(path.join(__dirname, '.env'), 'utf8') : '').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
if (!env.TELEGRAM_BOT_TOKEN) { console.log('Put TELEGRAM_BOT_TOKEN in .env first (nano .env).'); process.exit(1); }
(async () => {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getUpdates`);
  const j = await r.json();
  if (!j.ok) { console.log('Telegram refused the token: ' + (j.description || r.status)); process.exit(1); }
  const chats = new Map();
  for (const u of j.result) { const c = u.message?.chat; if (c) chats.set(c.id, c.first_name || c.title || ''); }
  if (!chats.size) { console.log('No messages yet. Open your bot in Telegram, send /start, then run this again.'); return; }
  for (const [id, name] of chats) console.log(`TELEGRAM_CHAT_ID=${id}    (${name})`);
  console.log('Copy the line for your own name into .env.');
})().catch((e) => { console.log('Could not reach Telegram: ' + e.message); process.exit(1); });
