#!/usr/bin/env node
// Kora: get permission to post on Emmanuel's X account with OAuth 2.0, once, and save it to the server's .env. Node 18+, no packages.
// Needed because X no longer lets this app make new OAuth 1.0a access tokens (2026-12-22): Kora signs with OAuth 2.0 instead.
//
// Before running (docs/CONNECT.md, X):
//   - X console → your app → User authentication settings: App permissions Read and write, Type of App "Web App, Automated
//     App or Bot" (confidential client), Callback URI http://127.0.0.1:8768 , Website URL your site. Save.
//   - Keys and tokens → OAuth 2.0 Client ID and Client Secret into .env next to this file as X_CLIENT_ID=... and
//     X_CLIENT_SECRET=... (typed in nano, never pasted in a chat).
// Run:  node x-token.js
//   It prints a link. Open it on your laptop while signed in to X as the account Kora posts for, tap Authorize app. The browser
//   then goes to a 127.0.0.1 page that won't load: that's expected. Copy the whole address from the browser bar and paste it here.
//   It saves X_REFRESH_TOKEN. Kora renews it by itself (X gives a new one every time; Kora writes it back to .env).
//   It never prints the secret or the token.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ENV = path.join(__dirname, '.env');
const REDIRECT = 'http://127.0.0.1:8767';
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload';

function readEnv() {
  const out = {};
  if (!fs.existsSync(ENV)) return out;
  for (const line of fs.readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
function writeEnv(updates) {
  const lines = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8').split(/\r?\n/).filter((l) => l.trim()) : [];
  const keep = lines.filter((l) => !Object.keys(updates).some((k) => l.startsWith(k + '=')));
  fs.writeFileSync(ENV, [...keep, ...Object.entries(updates).map(([k, v]) => `${k}=${v}`)].join('\n') + '\n', { mode: 0o600 });
  try { fs.chmodSync(ENV, 0o600); } catch (_) { /* Windows */ }
}
const ask = (q) => new Promise((res) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); res(a.trim()); }); });
const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const REDIRECT_X = 'http://127.0.0.1:8768';
const SCOPES = 'tweet.read tweet.write users.read media.write offline.access';

(async () => {
  const env = readEnv();
  const id = env.X_CLIENT_ID, secret = env.X_CLIENT_SECRET;
  if (!id || !secret) {
    const near = Object.keys(env).filter((k) => /^x_|client/i.test(k)).join(', ');
    console.log(`Put X_CLIENT_ID and X_CLIENT_SECRET in ${ENV} first (exact names, capitals).${near ? ' Found: ' + near : ''}`);
    process.exit(1);
  }
  const state = crypto.randomBytes(16).toString('hex');
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const url = 'https://x.com/i/oauth2/authorize?' + new URLSearchParams({
    response_type: 'code', client_id: id, redirect_uri: REDIRECT_X, scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256',
  });
  console.log('\n1. Open this link on your laptop, signed in to X as the account Kora posts for, and tap Authorize app:\n\n' + url + '\n');
  const pasted = await ask('2. Paste the whole address your browser ends on (http://127.0.0.1:8768/?state=...&code=...): ');
  let back;
  try { back = new URL(pasted); } catch (_) { console.log('That is not an address. Run the script again.'); process.exit(1); }
  if (back.searchParams.get('error')) { console.log('X said: ' + back.searchParams.get('error')); process.exit(1); }
  if (back.searchParams.get('state') !== state) { console.log('That address is from another attempt. Run the script again and use the new link.'); process.exit(1); }
  const code = back.searchParams.get('code');
  if (!code) { console.log('No code in that address. Run the script again.'); process.exit(1); }
  const tok = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64') },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_X, code_verifier: verifier, client_id: id }),
  }).then((r) => r.json()).catch((e) => ({ error: 'network', error_description: e.message }));
  if (!tok.refresh_token) {
    console.log('X did not give a lasting permission: ' + (tok.error_description || tok.error || 'no refresh token') + '. Codes last 30 seconds; run the script again and paste quickly.');
    process.exit(1);
  }
  writeEnv({ X_REFRESH_TOKEN: tok.refresh_token });
  const sc = String(tok.scope || '');
  console.log(`\nSaved in ${ENV}.`);
  console.log('Posting: ' + (sc.includes('tweet.write') ? 'YES' : 'NO') + ' · images and videos: ' + (sc.includes('media.write') ? 'YES' : 'NO'));
  console.log('X granted: ' + (sc || '(X sent no list)'));
  if (!sc.includes('media.write')) console.log('Images and videos need "media.write". On x.com: Settings → Security and account access → Apps and sessions → Connected apps → remove this app, then run this script again so X asks afresh.');
  console.log('Next: pm2 restart kora --update-env, then Accounts → Check accounts in the control room.');
})();
