// Start "Sign in with Google": send the browser to Google's consent screen.
const crypto = require('crypto');
const {redirect, origin, cookie, send} = require('../../lib/core');
module.exports = (req, res) => {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id || !process.env.GOOGLE_CLIENT_SECRET) return send(res, 503, {error: {code: 'unavailable', message: 'Google sign-in is not set up yet'}});
  const state = crypto.randomBytes(18).toString('base64url');
  const q = new URLSearchParams({client_id: id, redirect_uri: origin(req) + '/api/auth/callback', response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account'});
  redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + q, [cookie(req, 'fnb_state', state, 600)]);
};
