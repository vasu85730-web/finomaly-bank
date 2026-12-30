// Security alert emails, sent from the bank's Gmail account (GMAIL_USER with a Google app password).
// A customer can only email their own verified Google address; the owner can email any customer's.
const {body, send, readSession, isOwner} = require('../lib/core');
const {store} = require('../lib/store');
const DEV_MAIL = [];
async function deliver(to, subject, text) {
  if (process.env.MAIL_MOCK === '1' && !process.env.VERCEL) { DEV_MAIL.push({to, subject, body: text, at: Date.now()}); return; }
  const nodemailer = require('nodemailer');
  const t = nodemailer.createTransport({host: 'smtp.gmail.com', port: 465, secure: true, auth: {user: process.env.GMAIL_USER, pass: (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '')}});
  await t.sendMail({from: `"Finomaly Bank" <${process.env.GMAIL_USER}>`, to, subject, text});
}
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, {error: {code: 'invalid_argument'}});
  const user = readSession(req); if (!user) return send(res, 401, {error: {code: 'not_granted'}});
  const b = await body(req).catch(() => ({}));
  const to = String(b.to || '').trim().toLowerCase(), subject = String(b.subject || ''), text = String(b.body || '');
  if (!to || subject.length > 200 || text.length > 8000 || !subject.startsWith('Finomaly Bank')) return send(res, 400, {error: {code: 'blocked_by_policy'}});
  const owner = isOwner(user);
  let allowed = to === user.email;
  if (!allowed && owner) allowed = (await store.list('_users')).some(u => u.data.email === to);
  if (!allowed) return send(res, 403, {error: {code: 'blocked_by_policy', message: 'This address is not a verified customer email.'}});
  if (!(process.env.MAIL_MOCK === '1' && !process.env.VERCEL) && (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD)) return send(res, 503, {error: {code: 'server_not_connected'}});
  // at most 20 alert emails an hour per customer, 100 for the owner
  const hour = Math.floor(Date.now() / 36e5), key = '_mail/' + user.uid, cur = await store.get(key);
  const n = cur && cur.data.hour === hour ? cur.data.n : 0;
  if (n >= (owner ? 100 : 20)) return send(res, 429, {error: {code: 'rate_limited'}});
  await store.set(key, {hour, n: n + 1});
  try { await deliver(to, subject, text); }
  catch (e) { console.error('mail', e?.code || e); return send(res, 502, {error: {code: e?.code === 'EAUTH' || e?.responseCode === 535 ? 'needs_reauth' : 'tool_error'}}); }
  send(res, 200, {payload: {sent: true}});
};
module.exports.DEV_MAIL = DEV_MAIL;
