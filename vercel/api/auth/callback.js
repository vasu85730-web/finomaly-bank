// Google sends the browser back here with a one-time code. The code is exchanged for the person's
// verified Google identity, which the bank remembers in a signed cookie.
const {redirect, origin, cookie, cookies, signSession, SESSION_DAYS} = require('../../lib/core');
const {store} = require('../../lib/store');
module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x'), code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const back = msg => redirect(res, '/?signin=' + encodeURIComponent(msg), [cookie(req, 'fnb_state', '', 0)]);
  if (url.searchParams.get('error')) return back('cancelled');
  if (!code || !state || state !== cookies(req).fnb_state) return back('expired');
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: origin(req) + '/api/auth/callback', grant_type: 'authorization_code'})});
    const t = await r.json();
    if (!r.ok || !t.id_token) return back('failed');
    // The ID token came straight from Google's token endpoint over TLS, so its claims can be read directly.
    const c = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString('utf8'));
    if (c.aud !== process.env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || !c.email || c.email_verified === false) return back('failed');
    const user = {uid: 'g' + c.sub, email: String(c.email).toLowerCase(), name: c.name || c.email.split('@')[0], picture: c.picture || ''};
    await store.set('_users/' + user.uid, {email: user.email, name: user.name, picture: user.picture, at: Date.now()});
    redirect(res, '/', [cookie(req, 'fnb_state', '', 0), cookie(req, 'fnb_sess', signSession(user), SESSION_DAYS * 86400)]);
  } catch (e) { console.error('callback', e); back('failed'); }
};
