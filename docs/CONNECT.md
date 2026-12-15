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

## Facebook Page (token first; Kora's Facebook posting is the next build)

1. developers.facebook.com → app **Kora** → **Use cases** → add "Manage everything on your Page".
   Check `pages_manage_posts`, `pages_read_engagement` and `pages_show_list` are listed.
2. developers.facebook.com/tools/explorer → app Kora → **Get User Access Token** → tick those three → Generate → Allow.
3. Click ⓘ beside the token → Open in Access Token Tool → **Extend Access Token** → copy the long one.
4. Back in the Explorer: paste it, type `me/accounts?fields=id,name,access_token` → Submit.
5. Copy the `access_token` printed beside **Emmanuel Ohanwe** (Page id 225688882763133).
6. `.env`: `FB_PAGE_ID=225688882763133` and `FB_PAGE_TOKEN=<that Page token>`.
   (A Page token made from a long-lived user token does not expire.)

## X (token check; Kora's X posting is the next build after Facebook)

1. developer.x.com → Projects & Apps → your app → **User authentication settings** → App permissions **Read and write**.
2. **Keys and tokens** → regenerate **Access Token and Secret** (after step 1, or posting is refused).
3. `.env`: `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`.
   To see which are there without showing values: `grep -o '^X_[A-Z_]*' ~/kora/server/.env`

## YouTube (Shorts)

1. console.cloud.google.com → Select a project → **New project** "Kora" → Create.
2. APIs & Services → Library → **YouTube Data API v3** → Enable.
3. APIs & Services → **OAuth consent screen** → External → app name Kora, your email → Scopes: add
   `https://www.googleapis.com/auth/youtube.upload` → Test users: the Google account that owns your channel → Save.
4. Credentials → Create credentials → **OAuth client ID** → Application type **Desktop app** → copy the Client ID and Secret.
5. `.env`: `YT_CLIENT_ID=…` and `YT_CLIENT_SECRET=…`. Kora's YouTube build adds a one-time sign-in command (like LinkedIn's).
6. Until Google audits the app, uploads are private. After a first test upload, apply with the "YouTube API Services audit" form.

## TikTok

1. developers.tiktok.com → sign in with your TikTok account → **Manage apps → Connect an app** → name it Kora.
2. Add products **Login Kit** and **Content Posting API**; scopes `user.info.basic`, `video.upload`, `video.publish`.
3. App details: website `https://theemmanuelohanwe.com`, privacy and terms links on your site, category Social.
   Leave the redirect URI until Kora's TikTok build gives it. Submit for review.
4. `.env`: `TIKTOK_CLIENT_KEY=…` and `TIKTOK_CLIENT_SECRET=…`.
5. Until TikTok approves the app, posts can only be private ("Only me").

## Instagram

Needs an Instagram **professional** account linked to the Facebook Page; the same Page token then posts to it
(`instagram_content_publish`, added in step 1 of Facebook). Do it after Facebook works.
