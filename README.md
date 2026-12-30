# Kora: Emmanuel's social media agent (server side)

Kora runs on the **agents droplet** (DigitalOcean, 134.209.175.137). It opens **no ports**: the worker calls out to the control
room at **kora.theemmanuelohanwe.com** (code in the `theemmanuelohanwe` repo: `kora.html`, `kora/`, `api/kora.js`), to Claude,
to LinkedIn and to Telegram.

**This repo is not a website.** Do not import it into Vercel: there it can only show "404 NOT_FOUND". The control room is part of
the `theemmanuelohanwe` Vercel project, and its database and settings go there.

Rules that never change:
- **Approval before every post.** Kora drafts; only posts Emmanuel approves (control room or Telegram) go out.
- Real photos of Emmanuel only. No AI likeness. The only cloned voice is his own, made from notes he recorded, used after he approved a sample (his decision, 2026-12-20). Kora's visuals are text cards and text-slide videos.
- Every fact comes from `brand/facts.md`, an idea Emmanuel typed, or a named public source. Nothing invented.
- Kobocent and ClickShift never in the same post; Kobocent wording rules apply; the payments partner is never named.
- Never read or use private messages from the Facebook export.
- Secrets live only in `server/.env` on the droplet, typed in `nano`. Never in git, never pasted into a chat.

## What is built (worker 0.10.0, 2026-12-20)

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
| Month plan: Kora plans each month (the next one from the 24th) with her thinking, goals, weekly focus, resources, video plan and what she needs from you; key days scheduled on the day itself (no Eid days); daily drafts follow the plan, a day ahead, each with its suggested time. Calendar in the control room: week and month, every channel, approve, notes, plan again, move, add, drop (`planMonth` in `server/drafter.mjs`) | Built 0.8.0 |
| Weekly self-review (Mondays, or **Review now**): lessons from numbers, skips and your edits are used at once; rule changes wait for your OK in **Learning**; your own rules too | Built 0.8.0 |
| Replies: paste a comment from any channel (control room → Replies, or Telegram, text or a screenshot captioned "reply") → 3 replies in your voice. Facebook comments on Kora's posts are found every 30 min and replied to as the Page after you tap one | Built 0.8.0 |
| Script videos (`server/story.js` + original music, `server/music.js`): vertical 1080×1920, hook in the first second, scenes that move, burned-in captions, your real photos behind scenes, end card; reply to a video draft in Telegram with a voice note and Kora re-cuts it to your voice | Built 0.8.0 |
| Facebook comments: Kora answers the safe ones herself as the Page (thanks, praise, simple questions, the support pointer) and tells you on Telegram; anything that needs you (someone asking for you, offers, complaints, money, criticism, sensitive matters, a long back-and-forth) waits in Replies → Needs you; spam gets no reply. At most 30 a day; switch in Controls | Built 0.8.1 |
| Draft one now (Today): one post for one channel in a chosen format, outside the plan; TikTok and YouTube are always a script video | Built 0.8.1 |
| Every Claude call streams (the month plan ran past the SDK's 10-minute limit for a non-streamed call) | Fixed 0.8.1 |
| News and trends: the month plan searches the news first and keeps a radar (story, source, date, his angle); refreshed Mondays and Thursdays, when the coming trending slots get a real story; **Scan the news now** in Calendar | Built 0.9.0 |
| Video scripts up front: approving the plan sends every planned video's script to Telegram, one message each (also in Calendar; /scripts or **Send me the video scripts** sends them again). Voice notes: reply to a script, reply to a draft, or send them all in any order and Kora asks which video each one is for | Built 0.9.0 |
| Two new series: **Better every day** (motivation with an action, life hacks, AI-era building; Facebook first) and **The future of work** (home of QuantumHire). Thought-leadership series go to Facebook too | Built 0.9.0 |
| Card layouts: classic, quote, number, versus, steps, nature (`server/render.js`); faceless nature videos with moving rain, dust and stars (`server/nature.js`), or free Pexels clips when PEXELS_API_KEY is set (`server/footage.js`) | Built 0.9.0 |
| What helped: a note on a published post ("I tagged CBN Nigeria"); those posts are left out of series averages and Kora learns the tactic. She asks on Telegram when a post does 3x the usual | Built 0.9.0 |
| TikTok: videos carry no name, logo, portrait or website; when direct posting is refused the video goes to your TikTok inbox and Telegram sends the caption | Built 0.9.0 |
| Numbers: Facebook (reactions, comments, shares, views where Meta gives them) and X (views, likes, replies, reposts, bookmarks) read daily; Kobocent's live public numbers (users, payments, bills) read every 6 hours, used only in posts about building Kobocent | Built 0.8.0 |
| Photos: a photo sent to the Telegram bot is saved; its message text is the caption; with no text, Claude writes a what-is-visible caption (marked auto) | Built 0.4.1 |
| Your cloned voice (`server/voice.js`): **/myvoice** on Telegram makes it from your saved voice notes and sends a sample; used only after you tap Use this voice; a note you record always wins; /myvoice on, off, delete | Built 0.10.0 |
| Sound: your voice is levelled, the music sits well under it, dips while you speak and comes back after | Built 0.10.0 |
| Voice against no voice: with the cloned voice on, one video in three per platform goes out with captions and music only; **Results → Videos: voice or no voice** compares them once each kind has 5 videos with numbers on a platform | Built 0.10.0 |
| AI-voice labels on videos with the cloned voice: set on YouTube and on direct TikTok posts; for the TikTok inbox, Telegram reminds you to turn on "AI-generated content" | Built 0.10.0 |
| Telegram albums: one caption covers every photo in the album | Built 0.10.0 |
| Kora 0.11.0 (2026-12-30): X threads (one X slot becomes a 4 to 7 post thread when X has had none for 4 days; post 1 carries the image; `---` lines split the posts), X images about one post in three, LinkedIn every day (a DAILY slot when nothing is waiting or scheduled for tomorrow, even when other drafts are piling up), worker checks in every 20 minutes (SYNC_MINUTES) and wakes for a due post or a Telegram approval, so the Neon database can sleep | Built 0.11.0 |
| LinkedIn numbers | Not possible through the API for personal posts: typed in the control room |
| Instagram publishing | Not built (post by hand, then "I posted it by hand"). Needs an Instagram professional account linked to the Page |

## Your cloned voice

1. On elevenlabs.io create an account on a paid plan that lists instant voice cloning and commercial use. Make an API key limited to
   voices and text to speech, with a monthly credit limit.
2. On the droplet: `cd ~/kora/server && nano .env`, add `ELEVENLABS_API_KEY=...`, save (Ctrl+O, Enter, Ctrl+X). Never paste the key in a chat.
3. Send **/myvoice** to the Kora bot. Your notes go to ElevenLabs only at that moment. It needs at least 45 seconds of you speaking;
   2 to 3 minutes is better. Listen to the sample, then choose.

Optional: `ELEVENLABS_MODEL=eleven_v4` tries another model (the default is `eleven_multilingual_v2`).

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
- `server/render.js`: cards, carousels, slide video. `server/story.js`: script videos. `server/music.js`: music beds.
- `server/drafter.mjs` also plans the month (`planMonth`), reviews the week (`weeklyReview`) and writes comment replies (`replyOptions`).
- `server/linkedin.js`, `facebook.js`, `x.js`, `youtube.js`, `tiktok.js`: the platforms. `server/telegram.js`: approvals, comments, voice notes.
- `server/state.json`, `telegram-state.json`, `outbox.json`, `media/`: made on the droplet, never committed.
