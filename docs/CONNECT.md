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

## X (built in worker 0.5.0: text, up to 4 images, or a video)

1. developer.x.com → Projects & Apps → your app → **User authentication settings** → App permissions **Read and write**.
2. **Keys and tokens** → regenerate **Access Token and Secret** (after step 1, or posting is refused).
3. `.env`: `X_API_KEY`, `X_API_SECRET` (API Key and Secret), `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`.
   To see which are there without showing values: `grep -o '^X_[A-Z_]*' ~/kora/server/.env`
4. Posts over 280 characters are refused before anything is sent (shorten them in the control room). With X Premium, add
   `X_LONG_POSTS=true`. The free API tier allows about 500 posts a month, far more than Kora drafts.
5. Control room → Accounts → **Check accounts**: it should say "X: @yourhandle".

## YouTube (Shorts)

Google's console now calls this "Google Auth Platform" (left menu: Overview, Branding, Audience, Clients, Data Access).
1. console.cloud.google.com → top bar project picker → **New project** "Kora" → Create, and select it.
2. Search bar → **YouTube Data API v3** → **Enable** (until this is on, its scopes don't appear in step 5).
3. Google Auth Platform → **Branding**: app name Kora, user support email, developer contact email → Save.
4. **Audience**: External (done). Under Test users → **Add users** → the Google account that owns your channel. Then press
   **Publish app** → In production. (In "Testing", Google ends Kora's sign-in every 7 days; in production it lasts. With
   no verification, Google shows "Google hasn't verified this app" when you sign in: tap Advanced → Go to Kora. Fine for you alone.)
5. **Data Access** → **Add or remove scopes** → type `youtube.upload` in the filter, tick
   `https://www.googleapis.com/auth/youtube.upload` (or paste it under "Manually add scopes") → Update → Save.
6. **Clients** → **Create client** → Application type: change "Web application" to **Desktop app** → name Kora → Create.
   (Desktop app needs no redirect URIs.) Copy the Client ID and Client secret from the box that opens.
7. `.env`: `YT_CLIENT_ID=…` and `YT_CLIENT_SECRET=…`. Kora's YouTube build adds a one-time sign-in command (like LinkedIn's).
8. Uploads from an unaudited app are private. After a first test upload, apply with the "YouTube API Services audit" form.

## TikTok

1. developers.tiktok.com → sign in with your TikTok account → **Manage apps → Connect an app** → name it Kora.
2. In the app, **Products → + Add products** → add **Login Kit** and **Content Posting API**. Only then do the scopes
   `user.info.basic`, `video.upload` and `video.publish` appear under **Scopes** (the list you saw before adding them doesn't
   have them). Tick those three; leave the others.
3. App details: website `https://theemmanuelohanwe.com`, privacy `https://www.theemmanuelohanwe.com/privacy`, terms
   `https://www.theemmanuelohanwe.com/terms`, category Social.
   Leave the redirect URI until Kora's TikTok build gives it. Submit for review.
4. `.env`: `TIKTOK_CLIENT_KEY=…` and `TIKTOK_CLIENT_SECRET=…`.
5. Until TikTok approves the app, posts can only be private ("Only me").

## Instagram

Needs an Instagram **professional** account linked to the Facebook Page; the same Page token then posts to it
(`instagram_content_publish`, added in step 1 of Facebook). Do it after Facebook works.
