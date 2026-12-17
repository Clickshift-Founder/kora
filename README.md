# Kora: Emmanuel's social media agent (server side)

Kora runs on the **agents droplet** (DigitalOcean, 134.209.175.137). It opens **no ports**: the worker calls out to the control
room at **kora.theemmanuelohanwe.com** (code in the `theemmanuelohanwe` repo: `kora.html`, `kora/`, `api/kora.js`), to Claude,
to LinkedIn and to Telegram.

**This repo is not a website.** Do not import it into Vercel: there it can only show "404 NOT_FOUND". The control room is part of
the `theemmanuelohanwe` Vercel project, and its database and settings go there.

Rules that never change:
- **Approval before every post.** Kora drafts; only posts Emmanuel approves (control room or Telegram) go out.
- Real photos of Emmanuel only. No AI likeness or voice clone. Kora's visuals are text cards and text-slide videos.
- Every fact comes from `brand/facts.md`, an idea Emmanuel typed, or a named public source. Nothing invented.
- Kobocent and ClickShift never in the same post; Kobocent wording rules apply; the payments partner is never named.
- Never read or use private messages from the Facebook export.
- Secrets live only in `server/.env` on the droplet, typed in `nano`. Never in git, never pasted into a chat.

## What is built (worker 0.7.0, 2026-12-17)

| Piece | State |
| --- | --- |
| Control room (approve, edit, schedule, pause, ideas, results, accounts, logs, two-step sign-in, previews of visuals) | Built |
| Drafting with Claude (Opus 5.5) in `brand/voice.md`, from `brand/facts.md` and your ideas, every morning at 07:00 and on "Draft now" | Built |
| Series planning: series behind their weekly target come first; recent posts and their numbers are shown to the writer so it does not repeat | Built |
| Quote cards, carousels (1080×1350) and short text-slide videos in your personal brand; about 60 % of drafts get one, and any draft can get one with **Add a visual** | Built |
| Telegram: each draft arrives with Approve / Skip; reply to it with new text to rewrite it; "is live" and failure messages. Sending /start (or **Send drafts to Telegram**) delivers every draft still waiting | Built |
| LinkedIn: publish approved text, image, carousel and video posts at their time | Built |
| Facebook Page: text, one photo, several photos in one post, video, as the Page (`server/facebook.js`) | Built 0.5.0 |
| X: text (280, or long with X_LONG_POSTS=true), up to 4 images, video (`server/x.js`, OAuth 1.0a) | Built 0.5.0 |
| Visual looks: cream, sand, blush, camel and espresso, with background illustrations (sun, waves, arches, blobs, rings); one look per post, varied across the feed | Built 0.5.0 |
| Portrait logo, small, in every slide header (`server/assets/eo-portrait-240.png`) | Built 0.5.1 |
| YouTube Shorts: slide videos uploaded to the channel (`server/youtube.js`, one-time sign-in `server/youtube-token.js`); about 3 video slots a week go to YouTube | Built 0.6.0 |
| TikTok: Connect button in the control room (Login Kit, web), video posting by file upload with creator-info check and status polling (`server/tiktok.js`); Only me until approved | Built 0.7.0 |
| Key days: holidays and industry days (`server/days.js`); a day 0–2 days away gets one extra image post, faith days in Sunday | Built 0.7.0 |
| Facts: Kobocent features, build hurdles, automation work by sector (`brand/facts.md`) | 0.7.0 |
| Photos: a photo sent to the Telegram bot is saved; its message text is the caption; with no text, Claude writes a what-is-visible caption (marked auto) | Built 0.4.1 |
| LinkedIn numbers | Not possible through the API for personal posts: typed in the control room |
| Instagram, TikTok, YouTube publishing | Not built (post by hand, then "I posted it by hand"). Each needs its own developer app; see "Other platforms" below |

## First setup on the droplet

1. Open the droplet's console: DigitalOcean → Droplets → the agents droplet → **Access → Launch Droplet Console**.
   A black window opens, logged in as `root`, in the home folder (`/root`, also written `~`).
2. Copy the code onto the droplet and run the one-time setup (firewall, swap, Node 22, pm2, ffmpeg, fonts):

```bash
git clone https://github.com/Clickshift-Founder/kora.git ~/kora
bash ~/kora/server/setup-agents-droplet.sh
```

3. **Go into Kora's folder.** `cd` means "change folder". Every command after this runs inside it:

```bash
cd ~/kora/server
npm install --omit=dev
```

   If the console is ever closed and reopened, type `cd ~/kora/server` again first. `pwd` prints the folder you are in
   (it should say `/root/kora/server`).

4. Create the secrets file: `nano .env`, type these lines, then save with **Ctrl+O, Enter, Ctrl+X**:

```
LINKEDIN_CLIENT_ID=...          LinkedIn developer app → Auth tab
LINKEDIN_CLIENT_SECRET=...      same place
ANTHROPIC_API_KEY=...           console.anthropic.com → API keys
TELEGRAM_BOT_TOKEN=...          from @BotFather (step 6)
TELEGRAM_CHAT_ID=...            from step 6
KORA_WORKER_TOKEN=...           from the control room (step 7)
```

   (Only the `NAME=value` part goes in the file; the words after it are notes for you.)

5. Connect LinkedIn: `node linkedin-token.js`, open the link it prints on your laptop, approve, and paste back the address
   the browser lands on. It writes the token lines into `.env` for you.

6. Telegram (a new bot, only for Kora):
   - In Telegram open **@BotFather** → `/newbot` → name it (e.g. "Kora") → it gives a token: put it in `.env` as `TELEGRAM_BOT_TOKEN`.
   - Open your new bot and send it `/start`.
   - On the droplet run `node telegram-chat-id.js`: it prints your chat id. Put it in `.env` as `TELEGRAM_CHAT_ID`.
   Only that chat can approve anything; messages from anyone else are ignored.

7. In the control room → **Security → Worker token → Create token**, put the value in `.env` as `KORA_WORKER_TOKEN`, then start Kora:

```bash
pm2 start worker.js --name kora && pm2 save && pm2 startup
pm2 logs kora --lines 30 --nostream
```

The control room's status pill turns green ("Kora is running") within a minute. **Controls → Draft now** writes drafts
straight away and sends them to Telegram.

## Updating

```bash
cd ~/kora && git pull --ff-only && cd server && npm install --omit=dev && npm run check && pm2 restart kora
```

The LinkedIn token lasts about 60 days. The control room warns 10 days before; renew with `node linkedin-token.js`.

## Other platforms (what each one needs before Kora can post on its own)

- **Facebook Page and Instagram**: one Meta developer app; the Page access token (pages_manage_posts) and an Instagram professional account linked to the Page (instagram_content_publish). Personal Facebook profiles cannot be posted to by any app.
- **X**: a developer account and an app with write access; posting through the API is a paid or limited plan, check the developer portal.
- **YouTube**: a Google Cloud project with the YouTube Data API. Uploads from an unverified app stay private until Google audits it.
- **TikTok**: the Content Posting API. Until TikTok audits the app, posts can only be private.

## Files

- `brand/voice.md`: how Kora writes (series, rules). `brand/facts.md`: the only facts Kora may use. Edit both freely.
- `server/worker.js`: the minute cycle, daily drafts, publishing. `server/drafter.mjs`: the Claude call.
- `server/render.js`: cards, carousels, video. `server/linkedin.js`, `server/telegram.js`: the two services.
- `server/state.json`, `telegram-state.json`, `outbox.json`, `media/`: made on the droplet, never committed.
