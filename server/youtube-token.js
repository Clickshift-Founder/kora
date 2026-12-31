#!/usr/bin/env node
// Kora: get permission to upload to Emmanuel's YouTube channel, once, and save it to the server's .env. Node 18+, no packages.
//
// Before running (docs/CONNECT.md, YouTube):
//   - Google Auth Platform: YouTube Data API v3 enabled, scope youtube.upload in Data Access, app published (In production),
//     a Desktop app client. Desktop clients need no redirect URI.
//   - .env next to this file has YT_CLIENT_ID=... and YT_CLIENT_SECRET=... (typed in nano, never pasted in a chat).
// Run:  node youtube-token.js
//   It prints a link. Open it on your laptop, choose the Google account that owns the channel (and the channel, if asked),
//   tap Advanced → Go to Kora (the app isn't verified: fine for you alone), Continue. Your browser then goes to a
//   127.0.0.1 page that won't load: that's expected. Copy the whole address from the browser bar and paste it here.
//   It saves YT_REFRESH_TOKEN (and YT_CHANNEL_NAME if you type one). It never prints the secret or the token.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ENV = path.join(__dirname, '.env');
const REDIRECT = 'http://127.0.0.1:8767';
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly'; // readonly: views for Results (2026-12-31)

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

(async () => {
  const env = readEnv();
  const id = env.YT_CLIENT_ID, secret = env.YT_CLIENT_SECRET;
  if (!id || !secret) {
    const near = Object.keys(env).filter((k) => /google|yt_|client/i.test(k)).join(', ');
    console.log(`Put YT_CLIENT_ID and YT_CLIENT_SECRET in ${ENV} first (exact names, capitals).${near ? ' Found instead: ' + near : ''}`);
    process.exit(1);
  }
  const state = crypto.randomBytes(16).toString('hex');
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: id, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPE, state,
    access_type: 'offline', prompt: 'consent', code_challenge: challenge, code_challenge_method: 'S256',
  });
  console.log('\n1. Open this link on your laptop, as the Google account that owns your YouTube channel:\n\n' + url + '\n');
  const pasted = await ask('2. Paste the whole address your browser ends on (http://127.0.0.1:8767/?state=...&code=...): ');

  let back;
  try { back = new URL(pasted); } catch (_) { console.log('That is not an address. Run the script again.'); process.exit(1); }
  if (back.searchParams.get('error')) { console.log('Google said: ' + back.searchParams.get('error')); process.exit(1); }
  if (back.searchParams.get('state') !== state) { console.log('That address is from another attempt. Run the script again and use the new link.'); process.exit(1); }
  const code = back.searchParams.get('code');
  if (!code) { console.log('No code in that address. Run the script again.'); process.exit(1); }

  const tok = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: id, client_secret: secret, code_verifier: verifier }),
  }).then((r) => r.json()).catch((e) => ({ error: 'network', error_description: e.message }));
  if (!tok.refresh_token) {
    console.log('Google did not give a lasting permission: ' + (tok.error_description || tok.error || 'no refresh token') + '. Codes last a few minutes; run the script again.');
    process.exit(1);
  }
  const upload = String(tok.scope || '').includes('youtube.upload');
  const read = String(tok.scope || '').includes('youtube.readonly');
  const name = await ask('3. Your channel name, to show in the control room (Enter to skip): ');
  writeEnv({ YT_REFRESH_TOKEN: tok.refresh_token, ...(name ? { YT_CHANNEL_NAME: name.replace(/[\r\n=]/g, ' ').slice(0, 80) } : {}) });
  console.log(`\nSaved in ${ENV}.`);
  console.log(upload ? 'Upload permission: YES.' : 'Upload permission: NO. Add youtube.upload under Data Access, then run this again.');
  console.log(read ? 'Read numbers: YES.' : 'Read numbers: NO. Add youtube.readonly under Data Access, then run this again (posting still works).');
  console.log('Next: pm2 restart kora --update-env, then Accounts → Check accounts in the control room.');
})();
