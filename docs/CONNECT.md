# Connecting Kora to each platform

Every key goes into `~/kora/server/.env` on the agents droplet, typed in `nano`, never pasted into a chat.
After any change to .env: `pm2 restart kora --update-env`.

## LinkedIn (built: Kora posts text, one image, carousels and videos)

1. developers.linkedin.com → your app → **Auth** → Authorized redirect URLs → `http://localhost:8765/callback` (exactly).
2. **Products**: "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect" both show *Added*.
3. `.env` has `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` (a secret ending in `==` is normal: keep it).
4. On the droplet: `cd ~/kora/server && node linkedin-token.js`. Open the link it prints on your laptop, tap **Allow**.
   The browser then shows "This site can't be reached" at `localhost:8765/callback?code=…`: that is expected.
   Copy the whole address from the address bar, paste it into the droplet terminal, press Enter.
5. It writes `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_TOKEN_EXPIRES` and `LINKEDIN_PERSON_URN`. Then `pm2 restart kora --update-env`.
6. The token lasts about 60 days; the control room shows when it ends. Run step 4 again before then.

## Facebook Page (built in worker 0.5.0: Kora posts text, one photo, several photos and videos as the Page)

1. developers.facebook.com → app **Kora** → **Use cases** → "Manage everything on your Page" → **Customise** → Permissions and
   features. Click **+ Add** beside `pages_manage_posts` and beside `pages_read_engagement`. (`pages_show_list`,
   `business_management` and `public_profile` already say "Ready for testing".) Without `pages_manage_posts` nothing can be posted.
2. developers.facebook.com/tools/explorer → Meta App **Kora** → User or Page **User Token** → under Permissions, open
   **Add a Permission** and tick `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, `business_management`
   → **Generate Access Token** → choose the Emmanuel Ohanwe Page → Allow.
3. Click ⓘ beside the token → Open in Access Token Tool → **Extend Access Token** → copy the long one.
4. Back in the Explorer: paste the long token into the **Access Token** box (top right; replace what is there). Then click in the
   long box beside **v27.0 /** (it shows `me?fields=id,name`), replace that text with `me/accounts?fields=id,name,access_token`,
   and press **Submit**.
5. Copy the `access_token` printed beside **Emmanuel Ohanwe** (id 225688882763133). That is the Page token.
6. `.env`: `FB_PAGE_ID=225688882763133` and `FB_PAGE_TOKEN=<that Page token>` → `pm2 restart kora --update-env`.
   (A Page token made from a long-lived user token does not expire.) A token made before step 1 can't post: redo 2–6.
7. Control room → Accounts → **Check accounts**: it should say "Facebook: Emmanuel Ohanwe".
Never paste a token into a chat or a screenshot; if one was shown, generate a new one (steps 2–5) and replace it.

**Comments (worker 0.8.0).** To read comments on Kora's Page posts and post the replies you approve, the Page token also needs
`pages_read_user_content` (read comments) and `pages_manage_engagement` (reply as the Page). In step 1 click **+ Add** beside both,
in step 2 tick them too, then redo steps 3–6 for a new Page token. Kora checks for new comments every 30 minutes on posts from
the last 14 days; each arrives in Telegram and in the control room (**Replies**) with three replies; nothing is posted until you
tap one. Without these two permissions, posting still works and the logs say comments can't be read.

## X (built in worker 0.5.0: text, up to 4 images, or a video; OAuth 2.0 sign-in since 0.10.1)

On 2026-12-22 X stopped making new OAuth 1.0a access tokens for this app ("OAuth 1.0a is not available for apps created on or
after December 1, 2026"; revoking the old token left no Generate button). Kora now signs with OAuth 2.0:
1. console.x.com → Apps → your app → **User authentication settings** → Edit: App permissions **Read and write**; Type of App
   **Web App, Automated App or Bot**; Callback URI / Redirect URL `http://127.0.0.1:8768`; Website URL your site → Save.
2. **Keys and tokens** → OAuth 2.0 **Client ID** and **Client Secret** (Rotate if you never saved the secret).
3. `.env` (nano): `X_CLIENT_ID=…`, `X_CLIENT_SECRET=…`. The Bearer Token, the OAuth 2.0 "Access Token / Refresh Token" popup and the
   Consumer Key are not needed (the popup's tokens lack image/video upload permission).
4. On the droplet: `cd ~/kora/server && node x-token.js`. Open the link on your laptop (signed in to X as you) → **Authorize app**.
   The browser lands on a `127.0.0.1` page that won't load: copy the whole address and paste it within 30 seconds. It saves
   `X_REFRESH_TOKEN` and says "Posting: YES · images and videos: YES".
5. `pm2 restart kora --update-env` → control room → Accounts → **Check accounts**: "X: @yourhandle".
Kora renews the 2-hour access token itself; X gives a new refresh token each time and Kora writes it back to `.env`. Don't copy an
old `.env` over the droplet's, or the saved one stops working (then run x-token.js again).
Posts over 280 characters are refused before anything is sent (shorten them in the control room). With X Premium, add
`X_LONG_POSTS=true`. To see which X lines are there without showing values: `grep -o '^X_[A-Z_]*' ~/kora/server/.env`

## YouTube (Shorts) (built in worker 0.6.0: slide videos as Shorts)

Google's console now calls this "Google Auth Platform" (left menu: Overview, Branding, Audience, Clients, Data Access).
1. console.cloud.google.com → top bar project picker → **New project** "Kora" → Create, and select it.
2. Search bar → **YouTube Data API v3** → **Enable** (until this is on, its scopes don't appear in step 5).
3. Google Auth Platform → **Branding**: app name Kora, user support email, developer contact email → Save.
4. **Audience**: External (done). Under Test users → **Add users** → the Google account that owns your channel. Then press
   **Publish app** → In production. (In "Testing", Google ends Kora's sign-in every 7 days; in production it lasts. With
   no verification, Google shows "Google hasn't verified this app" when you sign in: tap Advanced → Go to Kora. Fine for you alone.)
5. **Data Access** → **Add or remove scopes** → type `youtube.upload` in the filter, tick
   `https://www.googleapis.com/auth/youtube.upload` (or paste it under "Manually add scopes") → Update → Save.
   **Also tick `https://www.googleapis.com/auth/youtube.readonly` (2026-12-31)** so Kora can read views, likes and comments
   for Results. Already signed in with upload only? Add it here, then run `node youtube-token.js` again and restart Kora.
6. **Clients** → **Create client** → Application type: change "Web application" to **Desktop app** → name Kora → Create.
   (Desktop app needs no redirect URIs.) Copy the Client ID and Client secret from the box that opens.
7. `.env`: `YT_CLIENT_ID=…` and `YT_CLIENT_SECRET=…` (exact names, capitals). The "Advanced settings are available for
   verified apps" banner can be ignored: verification only matters for other people signing in.
8. **Sign in once (built in worker 0.6.0):** on the droplet `cd ~/kora/server && node youtube-token.js`. Open the link it prints on
   your laptop, pick the Google account (and channel) that owns YouTube, tap **Advanced → Go to Kora** → Continue. The browser
   lands on a `127.0.0.1` page that won't load: copy that whole address and paste it into the droplet. Type your channel name
   when asked. Then `pm2 restart kora --update-env` → control room → Accounts → **Check accounts** (shows "upload permission: yes").
   The sign-in lasts while the app stays In production; if Check accounts ever says it ended, run the script again.
9. Control room → Settings → switch **YouTube** on. Kora then sends up to 3 slide videos a week to YouTube (the rest of the week's videos stay on LinkedIn / Facebook).
   Uploads from an unaudited app stay **private**: Kora tells you in Telegram, and you make each one public in YouTube Studio.
   After a first upload, apply with the "YouTube API Services audit" form so uploads can go public by themselves.

## TikTok

1. developers.tiktok.com → sign in with your TikTok account → **Manage apps → Connect an app** → name it Kora.
2. In the app, **Products → + Add products** → add **Login Kit** and **Content Posting API**. Only then do the scopes
   `user.info.basic`, `video.upload` and `video.publish` appear under **Scopes** (the list you saw before adding them doesn't
   have them). Tick those three; leave the others.
3. Basic information (2026-12-15, from the real form):
   - App icon: `Desktop\Kora\brand\eo-monogram-1024.png` (1024×1024). Category: not Finance (Kora posts content; pick the
     closest to social media / productivity).
   - Description (120 max): `Kora posts Emmanuel Ohanwe's own videos to his own TikTok account, only after he approves each one.`
   - All three URLs on the same host (`www`): terms `https://www.theemmanuelohanwe.com/terms`, privacy
     `https://www.theemmanuelohanwe.com/privacy`, Web/Desktop URL `https://www.theemmanuelohanwe.com/`.
   - **"This URL is not verified" is normal and part of the flow.** Click **Verify URL properties** → **Domain** →
     `theemmanuelohanwe.com` → TikTok shows a TXT value → Cloudflare (the domain's DNS is there) → DNS → Add record:
     Type TXT, Name `@`, Content = that value → Save → back in TikTok press **Verify**. One domain check covers all three URLs.
4. Scopes: keep `user.info.basic`, `video.upload`, `video.publish`; **remove `user.info.profile`** (unused scopes delay review).
5. Platforms: tick **Web** (untick Desktop). Login Kit → Redirect URI → Web: `https://kora.theemmanuelohanwe.com/tiktok/callback`.
   You connect TikTok from a button in the control room, so the review video shows it on your own site.
6. Content Posting API: turn **Direct Post** on. Do **not** verify domains for `pull_by_url`: Kora uploads the file itself
   (`push_by_file`), so that verification isn't needed.
7. **Test in the Sandbox (built in worker 0.7.0).** Developer Portal → top toggle **Sandbox** → create a sandbox → in it set the
   same Web redirect URI (`https://kora.theemmanuelohanwe.com/tiktok/callback`), the same products and scopes → **Target users** →
   add your TikTok account. Copy the **sandbox** Client key and Client secret.
   **Error `non_sandbox_target`** (2026-12-18) means the TikTok account that signed in is not in the sandbox's **Target users**.
   Fix: Sandbox → Target users → **Add account** → sign in with the TikTok account Kora should post to (the same one you will use
   in step 9). Before pressing **Connect TikTok** again, open tiktok.com in the same browser and make sure you are signed in to
   that account (or signed out, so TikTok asks). Up to 10 target users; the change applies at once.
8. Droplet `.env`: `TIKTOK_CLIENT_KEY=…` and `TIKTOK_CLIENT_SECRET=…` (the sandbox pair now; swap to the Production pair after
   approval and press Connect again) → `pm2 restart kora --update-env`.
9. Control room → **Accounts** → TikTok → **Connect TikTok** (it appears once the worker has the client key) → TikTok asks you
   to approve Kora → you land back in the control room → within a minute Recent commands says "TikTok connected as …".
   Then **Settings** → switch **TikTok** on. Up to 3 video drafts a week go to TikTok (after YouTube's 3).
10. **How videos get out before approval (checked against TikTok's docs, 2026-12-19).** TikTok lets an unapproved app post directly only
   while the TikTok *account* is private (error `unaudited_client_can_only_post_to_private_accounts`). Kora then sends the video to your
   **TikTok inbox** instead: open the app → Inbox → tap the notification → paste the caption Telegram sent you → post. Then tap
   **I posted it by hand** in the control room. At most 5 unfinished drafts in 24 hours. `TIKTOK_MODE=inbox` in .env skips the direct try.
   **Keys:** Sandbox and Production are two different pairs. Keep the sandbox pair in .env until TikTok approves the app.
   **Approval is unlikely for Kora as it is:** TikTok's guidelines refuse apps for personal use, and give "a utility tool to help upload
   contents to the account(s) you or your team manages" as their example. The inbox route does not depend on that approval in their
   docs, but they do not say so outright: the first real post will tell.
11. **The review video** (Snipping Tool → Record, Win + Shift + R), one take: the control room at kora.theemmanuelohanwe.com →
   Accounts → Connect TikTok → TikTok's consent screen showing the three permissions → back in Kora, connected → open a
   TikTok video draft → Approve → Post now → open TikTok and show the video on your profile. Save as mp4 under 50 MB, replace
   the placeholder video in App review, then **Submit for review**.

## Instagram

Needs an Instagram **professional** account linked to the Facebook Page; the same Page token then posts to it
(`instagram_content_publish`, added in step 1 of Facebook). Do it after Facebook works.
