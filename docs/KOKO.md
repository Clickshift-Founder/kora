# Koko: Kobocent's agent on the same engine (0.12.0, 2026-12-31)

Koko is this repo run a second time, in its own folder, with `KORA_BRAND=koko` in its `.env`:
- Voice, facts and prompts: `brands/koko/` (voice.md, facts.md, persona.mjs). Kora keeps `brand/` and her prompts unchanged.
- Cards and videos: Kobocent colours and the Kobocent mark (`server/brand.js`), never Emmanuel's portrait.
- Telegram: its own bot; messages say "Koko".
- Control room: `KORA_API` defaults to https://koko.kobocent.com/api/kora (being built: same control room code, its own database).

## On the agents droplet (same droplet as Kora)
1. Find where Kora lives: `pm2 describe kora | grep "exec cwd"` → e.g. `/root/kora/server`. Koko goes beside it.
2. `git clone https://github.com/Clickshift-Founder/kora.git ~/koko && cd ~/koko/server && npm ci --omit=dev`
3. `touch .env && chmod 600 .env && nano .env` and type, one per line:
   `KORA_BRAND=koko`, `TELEGRAM_BOT_TOKEN=…` (the Koko bot), `X_CLIENT_ID=…`, `X_CLIENT_SECRET=…`, `ANTHROPIC_API_KEY=…`.
4. Telegram: send /start to the Koko bot, then `node telegram-chat-id.js` → add the `TELEGRAM_CHAT_ID=…` line it prints.
5. X: sign in to x.com as **@kobocent** in your browser first, then `node x-token.js` (callback http://127.0.0.1:8768).
6. Start only once the Koko control room is live and its worker token is in `.env` (`KORA_WORKER_TOKEN=…`):
   `pm2 start worker.js --name koko --cwd ~/koko/server && pm2 save`
