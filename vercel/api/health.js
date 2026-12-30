// What still needs setting up on the server. Names only, never values.
const {send} = require('../lib/core');
const {store} = require('../lib/store');
module.exports = async (req, res) => {
  const missing = [];
  if (!process.env.GOOGLE_CLIENT_ID) missing.push('GOOGLE_CLIENT_ID');
  if (!process.env.GOOGLE_CLIENT_SECRET) missing.push('GOOGLE_CLIENT_SECRET');
  if (!process.env.OWNER_EMAIL) missing.push('OWNER_EMAIL');
  if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) missing.push('database (POSTGRES_URL)');
  const mail = [];
  if (!process.env.GMAIL_USER) mail.push('GMAIL_USER');
  if (!process.env.GMAIL_APP_PASSWORD) mail.push('GMAIL_APP_PASSWORD');
  let db = 'not set up';
  if (process.env.POSTGRES_URL || process.env.DATABASE_URL) { try { await store.ping(); db = 'ok'; } catch (e) { db = 'error'; console.error('health db', e); } }
  send(res, 200, {ok: !missing.length && db === 'ok', missing, mailMissing: mail, db, adminPassword: !!process.env.ADMIN_SEED});
};
