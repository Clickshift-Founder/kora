# Kora: Emmanuel's social media agent (server side)

Kora runs on the **agents droplet** (DigitalOcean, 134.209.175.137). It opens **no ports**: the worker calls out to the control
room at **kora.theemmanuelohanwe.com** (code in the `theemmanuelohanwe` repo: `kora.html`, `kora/`, `api/kora.js`).

Rules that never change:
- **Approval before every post.** Kora drafts; only posts Emmanuel approves (control room or Telegram) go out.
- Real photos of Emmanuel only. No AI likeness or voice clone.
- Kobocent and ClickShift never in the same post; Kobocent wording rules apply; the payments partner is never named.
- Never read or use private messages from the Facebook export.
- Secrets live only in `server/.env` on the droplet, typed in `nano`. Never in git, never pasted into a chat.

## What is built (worker 0.1.0, 2026-12-12)

| Piece | State |
| --- | --- |
| Control room (approve, edit, schedule, pause, ideas, results, accounts, logs, two-step sign-in) | Built |
| Worker check-in every minute, commands, logs, outbox so a result is never lost | Built |
| LinkedIn: publish approved **text** posts at their time | Built |
| LinkedIn numbers | Not possible through the API for personal posts: typed in the control room |
| Drafting with AI in the voice guide | Not built |
| Images, carousels, video | Not built |
| X, Facebook, Instagram, TikTok, YouTube publishing | Not built (post by hand, then "I posted it by hand") |
| Telegram approve/edit/skip | Only "Test Telegram" so far |

## First setup on the droplet

Open the droplet's console: DigitalOcean → Droplets → social-media-agents → **Access → Launch Droplet Console** (no SSH key needed).

```bash
git clone https://github.com/Clickshift-Founder/kora.git ~/kora
bash ~/kora/server/setup-agents-droplet.sh        # once: firewall (SSH only), swap, Node 22, pm2, ffmpeg
cd ~/kora/server && nano .env                     # add the two LinkedIn lines below, save with Ctrl+O, Enter, Ctrl+X
```

`.env` lines (values from the LinkedIn developer app → Auth tab):

```
LINKEDIN_CLIENT_ID=...
LINKEDIN_CLIENT_SECRET=...
```

```bash
node linkedin-token.js                            # open the link on your laptop, approve, paste back the address it lands on
```

Then in the control room → **Security → Worker token → Create token**, and add the line it shows to the same `.env`
(`nano .env`), then:

```bash
pm2 start worker.js --name kora && pm2 save && pm2 startup
pm2 logs kora --lines 30 --nostream
```

The control room's status pill turns green ("Kora is running") within a minute.

## Updating

```bash
cd ~/kora && git pull --ff-only && node --check server/worker.js && pm2 restart kora
```

The LinkedIn token lasts about 60 days. The control room warns 10 days before; renew with `node linkedin-token.js`.
