// Shared server pieces: sessions, access rules and request helpers.
const crypto = require('crypto');

/* ---------- requests ---------- */
async function body(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 2e6) throw {code: 'resource_exhausted'}; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}
function send(res, status, obj, headers) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers || {})) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
}
function redirect(res, to, cookies) {
  res.statusCode = 302; res.setHeader('Location', to); res.setHeader('Cache-Control', 'no-store');
  if (cookies) res.setHeader('Set-Cookie', cookies);
  res.end();
}
const origin = req => process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || (req.socket?.encrypted ? 'https' : 'http')}://${req.headers['x-forwarded-host'] || req.headers.host}`;
const secure = req => origin(req).startsWith('https://');
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}
const cookie = (req, name, value, maxAge) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`;

/* ---------- sessions: a signed cookie that remembers the Google account for 30 days ---------- */
const SESSION_DAYS = 30;
function secret() {
  const base = process.env.SESSION_SECRET || process.env.GOOGLE_CLIENT_SECRET || (process.env.VERCEL ? '' : 'local-dev-only');
  if (!base) throw {code: 'unavailable', message: 'sign-in is not set up'};
  return crypto.createHmac('sha256', base).update('finomaly-bank-session-v1').digest();
}
const b64u = b => Buffer.from(b).toString('base64url');
function signSession(user) {
  const payload = b64u(JSON.stringify(Object.assign({}, user, {exp: Date.now() + SESSION_DAYS * 864e5})));
  return payload + '.' + b64u(crypto.createHmac('sha256', secret()).update(payload).digest());
}
function readSession(req) {
  const raw = cookies(req).fnb_sess; if (!raw) return null;
  const [payload, sig] = raw.split('.'); if (!payload || !sig) return null;
  let want; try { want = b64u(crypto.createHmac('sha256', secret()).update(payload).digest()); } catch { return null; }
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const u = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); return u.exp > Date.now() && u.uid ? u : null; } catch { return null; }
}
const isOwner = u => !!(u && u.email && process.env.OWNER_EMAIL && u.email.toLowerCase() === process.env.OWNER_EMAIL.trim().toLowerCase());

/* ---------- access rules: the same table the claude.ai version declared ---------- */
const RULES = [
  {path: '', read: 'interact', write: 'interact'},
  {path: 'config', read: 'owner', write: 'owner'},
  {path: 'accounts', read: 'owner', write: 'owner'}, {path: 'accounts/{self}', read: 'interact', write: 'interact'},
  {path: 'activity', read: 'owner', write: 'owner'}, {path: 'activity/{self}', read: 'interact', write: 'interact'},
  {path: 'alerts', read: 'owner', write: 'owner'}, {path: 'alerts/{self}', read: 'interact', write: 'interact'},
  {path: 'ledger', read: 'owner', write: 'owner'}, {path: 'ledger/{self}', read: 'interact', write: 'interact'},
  {path: 'dispatch', read: 'owner', write: 'owner'}, {path: 'dispatch/{self}', read: 'interact', write: 'owner'},
  {path: 'directory', read: 'interact', write: 'owner'}, {path: 'directory/{self}', read: 'interact', write: 'interact'},
  {path: 'transfers', read: 'interact', write: 'interact'}
];
const RANK = {view: 0, interact: 1, admin: 2, owner: 3};
const segs = p => p ? p.split('/') : [];
function need(path, action, uid) {
  const P = segs(path); let base = null, self = null, depth = -1;
  for (const r of RULES) {
    const R = segs(r.path), isSelf = R[R.length - 1] === '{self}';
    if (R.length > P.length) continue;
    let ok = true;
    for (let i = 0; i < R.length; i++) if (R[i] === '{self}' ? P[i] !== uid : R[i] !== P[i]) ok = false;
    if (!ok) continue;
    if (isSelf) self = r; else if (R.length > depth) { base = r; depth = R.length; }
  }
  let n = RANK[base ? base[action] : (action === 'read' ? 'view' : 'interact')];
  if (self) n = Math.min(n, RANK[self[action]]);
  return n;
}
// paths are plain segments; anything starting with "_" belongs to the server alone
const SEG = /^[A-Za-z0-9][A-Za-z0-9_.@-]{0,127}$/;
const validPath = (p, even) => typeof p === 'string' && p.length < 400 && segs(p).length > 0 && segs(p).every(s => SEG.test(s)) && (segs(p).length % 2 === 0) === even;
const can = (user, path, action) => (isOwner(user) ? RANK.owner : RANK.interact) >= need(path, action, user.uid);

module.exports = {body, send, redirect, origin, cookies, cookie, signSession, readSession, isOwner, can, validPath, SESSION_DAYS};
