#!/usr/bin/env node
// Kora: get LinkedIn permission to post as Emmanuel, once, and save it to the server's .env. Node 18+, no packages.
//
// Before running:
//   1. LinkedIn developer app → Products: "Sign In with LinkedIn using OpenID Connect" (done) AND "Share on LinkedIn".
//   2. Auth tab → Authorized redirect URLs → add exactly:  http://localhost:8765/callback
//   3. In the same folder as this script, create .env with two lines (typed in nano, never pasted in a chat):
//        LINKEDIN_CLIENT_ID=...
//        LINKEDIN_CLIENT_SECRET=...
// Run:  node linkedin-token.js
//   It prints a link. Open it on your laptop, approve, and your browser goes to a localhost page that won't load: that's fine.
//   Copy the whole address from the browser bar and paste it here. The script saves LINKEDIN_ACCESS_TOKEN, its expiry and
//   LINKEDIN_PERSON_URN into .env (readable only by you). It never prints the secret or the token.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ENV = path.join(__dirname, '.env');
const REDIRECT = 'http://localhost:8765/callback';
const SCOPES = 'openid profile email w_member_social';

function readEnv() {
    const out = {};
    if (!fs.existsSync(ENV)) return out;
    for (const line of fs.readFileSync(ENV, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    return out;
}
function writeEnv(updates) {
    const lines = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8').split(/\r?\n/).filter(l => l.trim()) : [];
    const keep = lines.filter(l => !Object.keys(updates).some(k => l.startsWith(k + '=')));
    fs.writeFileSync(ENV, [...keep, ...Object.entries(updates).map(([k, v]) => `${k}=${v}`)].join('\n') + '\n', { mode: 0o600 });
    try { fs.chmodSync(ENV, 0o600); } catch (_) { /* Windows */ }
}
const ask = (q) => new Promise(res => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); res(a.trim()); }); });

(async () => {
    const env = readEnv();
    const id = env.LINKEDIN_CLIENT_ID, secret = env.LINKEDIN_CLIENT_SECRET;
    if (!id || !secret) { console.log(`Put LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in ${ENV} first (see the top of this file).`); process.exit(1); }

    const state = crypto.randomBytes(16).toString('hex');
    const url = 'https://www.linkedin.com/oauth/v2/authorization?' + new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: REDIRECT, state, scope: SCOPES });
    console.log('\n1. Open this link on your laptop, signed in to LinkedIn as yourself, and tap Allow:\n\n' + url + '\n');
    const pasted = await ask('2. Paste the whole address your browser ends on (http://localhost:8765/callback?code=...): ');

    let back;
    try { back = new URL(pasted); } catch (_) { console.log('That is not an address. Run the script again.'); process.exit(1); }
    if (back.searchParams.get('error')) { console.log('LinkedIn said: ' + (back.searchParams.get('error_description') || back.searchParams.get('error'))); process.exit(1); }
    if (back.searchParams.get('state') !== state) { console.log('That address is from another attempt. Run the script again and use the new link.'); process.exit(1); }
    const code = back.searchParams.get('code');
    if (!code) { console.log('No code in that address. Run the script again.'); process.exit(1); }

    const tok = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: id, client_secret: secret }),
    }).then(r => r.json()).catch(e => ({ error: 'network', error_description: e.message }));
    if (!tok.access_token) { console.log('LinkedIn refused the code: ' + (tok.error_description || tok.error || 'unknown') + '. Codes last a few minutes; run the script again.'); process.exit(1); }

    // Who the token belongs to: the person URN is what a post is published as.
    const me = await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: 'Bearer ' + tok.access_token } }).then(r => r.json()).catch(() => ({}));
    if (!me.sub) { console.log('Got a token but could not read your profile. Check that "Sign In with LinkedIn using OpenID Connect" is added to the app.'); process.exit(1); }

    const expires = Date.now() + Number(tok.expires_in || 0) * 1000;
    writeEnv({ LINKEDIN_ACCESS_TOKEN: tok.access_token, LINKEDIN_TOKEN_EXPIRES: String(expires), LINKEDIN_PERSON_URN: 'urn:li:person:' + me.sub });
    const posting = String(tok.scope || '').includes('w_member_social');
    console.log(`\nSaved for ${me.name || 'you'} in ${ENV}.`);
    console.log(`Expires ${new Date(expires).toISOString().slice(0, 10)}: run this script again before then.`);
    console.log(posting ? 'Posting permission: YES.' : 'Posting permission: NO. Add the "Share on LinkedIn" product to the app, then run this again.');
})();
