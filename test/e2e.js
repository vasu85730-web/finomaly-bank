// End-to-end test of the Finomaly Bank page against the mock runtime in mock.js.
// Run from anywhere: node test/e2e.js   (needs Playwright with Chromium)
// Screenshots and a dump of the mock database are written to test/shots/.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const DIR = __dirname, OUT = path.join(DIR, 'shots');
fs.mkdirSync(OUT, { recursive: true });
// test.html = index.html with the mock runtime loaded first
fs.writeFileSync(path.join(DIR, 'test.html'), fs.readFileSync(path.join(DIR, '..', 'index.html'), 'utf8').replace('<head>\n', '<head>\n<script src="mock.js"></script>\n'));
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
// A test-only admin password, hashed the same way the page hashes it (hashPw in index.html)
const ADMIN_PW = 'test-admin-2027';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const seed = (() => { const salt = crypto.randomBytes(16).toString('hex'), iter = 4000; let h = sha(salt + ':' + ADMIN_PW); for (let i = 1; i < iter; i++) h = sha(h + salt); return {salt, iter, hash: h}; })();
const server = http.createServer((req, res) => {
  const f = path.join(DIR, path.basename(new URL(req.url, 'http://x').pathname));
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html'}); fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
let BASE;
const PAGE = fs.readFileSync(path.join(DIR, '..', 'index.html'), 'utf8');
const vEnd = 'return {lock, unlock, sealBase, openBase, ITER, _: {seal, open, stretch}};\n})();';
globalThis.crypto = globalThis.crypto || crypto.webcrypto;
const PV = new Function(PAGE.slice(PAGE.indexOf('/* ================= SHA-256, HMAC'), PAGE.indexOf(vEnd) + vEnd.length) + '\nreturn {VAULT, sha256};')();
const legacyHash = (salt, pw, iter) => { let h = PV.sha256(salt + ':' + pw); for (let i = 1; i < iter; i++) h = PV.sha256(h + salt); return h; };
// timings in ms or wpm must never appear in saved data or emails
const FORBIDDEN = new Set(['raw', 'samples', 'vec', 'base', 'live', 'unit', 'pw']);
function plainFeatures(obj, at = '') {
  const out = [];
  const walk = (v, p) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (FORBIDDEN.has(k) && x != null) out.push(p + '.' + k); walk(x, p + '.' + k); } };
  walk(obj, at); return out;
}
const E = {h: 85, hs: 15, f: 160, fs: 0.38, p: 0.04};
const A = {h: 95, hs: 18, f: 140, fs: 0.4, p: 0.04}, B = {h: 58, hs: 9, f: 280, fs: 0.5, p: 0.09}, C = {h: 120, hs: 24, f: 115, fs: 0.35, p: 0.03}, D = {h: 48, hs: 7, f: 330, fs: 0.5, p: 0.1};
const PAS = [
  'The internet was originally developed as a decentralized communication network. Over several decades it evolved from a small academic experiment into a global infrastructure connecting billions of people across every nation on the planet.',
  'Machine learning enables computers to learn patterns from data without being explicitly programmed. Algorithms trained on large datasets can recognize images, translate languages, and detect fraud in financial transactions.',
  'Behavioral biometrics studies uniquely identifying patterns in human activity. Unlike physical biometrics such as fingerprints, behavioral signals like typing rhythm evolve continuously and remain uniquely your own.'];
const log = (...a) => console.log('•', ...a);
const errors = [];
(async () => {
  await new Promise(r => server.listening ? r() : server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}/test.html`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addInitScript(([rules, seed]) => {
    if (!localStorage.getItem('mockrules')) localStorage.setItem('mockrules', JSON.stringify(rules));
    if (!localStorage.getItem('mockdb')) localStorage.setItem('mockdb', JSON.stringify({'config/admin': seed}));
  }, [RULES, seed]);
  const open = async (q) => { const p = await ctx.newPage(); p.on('pageerror', e => errors.push(q + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(q + ' console: ' + m.text()); }); await p.goto(BASE + '?' + q); return p; };
  const typeAs = (p, sel, text, P) => p.evaluate(([s, t, P]) => window.__typeAs(s, t, P), [sel, text, P]);
  const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
  const phrase = p => p.$eval('.phrase', e => e.textContent);

  // ---------- owner opens an account ----------
  const ow = await open('uid=u_owner&owner=1&name=Asha%20Rao&email=asha%40example.com&mcp=1&seed=11');
  await ow.waitForSelector('#startOnb'); await shot(ow, '01-welcome');
  await ow.click('#startOnb');
  await ow.fill('#oMobile', '9876543210'); await ow.click('#f1 button.btn');
  await ow.fill('#oPw', 'bank1234'); await ow.fill('#oPw2', 'bank1234'); await ow.click('#f2 button.btn:not(.ghost)');
  for (let i = 0; i < 3; i++) {
    await ow.waitForSelector('#bText');
    if (i === 1) await shot(ow, '02-baseline');
    await typeAs(ow, '#bText', PAS[i], A); await ow.click('#bNext');
  }
  await ow.waitForSelector('#sGo'); await shot(ow, '03-baseline-summary'); await ow.click('#sGo');
  await ow.waitForSelector('#dGo'); await ow.click('#dGo');
  await ow.waitForSelector('#bal'); await ow.waitForTimeout(300); await shot(ow, '04-home-new');
  log('owner balance', await ow.textContent('#bal'));

  // ---------- owner logs out, logs in typing normally ----------
  await ow.click('#logoutBtn'); await ow.waitForSelector('#lgPhrase');
  await ow.fill('#lgPw', 'bank1234'); await typeAs(ow, '#lgPhrase', await phrase(ow), A);
  await shot(ow, '05-login'); await ow.click('#lgBtn');
  await ow.waitForSelector('#protect .score-big'); await ow.waitForTimeout(300);
  log('owner genuine login:', await ow.textContent('#protect .score-big b'), await ow.textContent('#protect .pill'));
  await shot(ow, '06-home-verified');

  // ---------- friend opens an account (no Gmail connector) ----------
  const fr = await open('uid=u_friend&name=Riya%20Mehta&email=&mcp=0&seed=23');
  await fr.waitForSelector('#startOnb'); await fr.click('#startOnb');
  await fr.fill('#oEmail', 'riya@example.com'); await fr.click('#f1 button.btn');
  await fr.fill('#oPw', 'riya5678'); await fr.fill('#oPw2', 'riya5678'); await fr.click('#f2 button.btn:not(.ghost)');
  for (let i = 0; i < 3; i++) { await fr.waitForSelector('#bText'); await typeAs(fr, '#bText', PAS[i], C); await fr.click('#bNext'); }
  await fr.waitForSelector('#sGo'); await fr.click('#sGo'); await fr.waitForSelector('#dGo'); await fr.click('#dGo');
  await fr.waitForSelector('#people');
  // friend pays owner 2500
  await fr.waitForSelector('[data-payto]'); await fr.click('[data-payto]');
  await fr.waitForSelector('#pAmt'); await fr.fill('#pAmt', '2500'); await fr.fill('#pNote', 'Dinner split'); await fr.click('#payForm button.btn');
  await fr.waitForSelector('#pPhrase'); await typeAs(fr, '#pPhrase', await phrase(fr), C); await fr.fill('#pPw', 'riya5678');
  await shot(fr, '07-pay-review'); await fr.click('#apGo');
  await fr.waitForSelector('.receipt'); await shot(fr, '08-pay-receipt');
  log('friend payment:', (await fr.textContent('.receipt h2')), '|', (await fr.textContent('.review')).replace(/\s+/g, ' ').slice(0, 160));
  // friend tries to read owner's account (rules)
  const leak = await fr.evaluate(async () => { const db = await window.claude.use('db'); const a = await db.doc('accounts/u_owner').get(); const c = await db.doc('config/admin').get(); let w = 'ok'; try { await db.doc('accounts/u_owner').update({name: 'x'}); } catch (e) { w = e.code; } return [a.exists, c.exists, w]; });
  log('friend sees owner account / config / can write owner account:', leak);

  // ---------- owner sees incoming credit ----------
  await ow.waitForTimeout(400);
  log('owner balance after credit', await ow.textContent('#bal'));
  await ow.click('[data-tab=statements]'); await ow.waitForSelector('#stBody tr'); await shot(ow, '09-statements');

  // ---------- imposter on owner's account: logs in ----------
  await ow.click('#logoutBtn'); await ow.waitForSelector('#lgPhrase');
  await ow.fill('#lgPw', 'bank1234'); await typeAs(ow, '#lgPhrase', await phrase(ow), B); await ow.click('#lgBtn');
  await ow.waitForTimeout(800);
  const where = await ow.evaluate(() => document.querySelector('.block-card') ? 'blocked' : document.querySelector('#banner .banner') ? 'warned' : document.querySelector('#protect') ? 'home' : 'auth:' + (document.querySelector('#lgErr')?.textContent || ''));
  log('owner imposter login ->', where);
  await shot(ow, '10-imposter-' + where);

  // ---------- imposter on friend's account at payment ----------
  await fr.click('#rAgain'); await fr.waitForSelector('#pAmt');
  await fr.selectOption('#pTo', 'u_owner'); await fr.fill('#pAmt', '9000'); await fr.click('#payForm button.btn');
  await fr.waitForSelector('#pPhrase'); await typeAs(fr, '#pPhrase', await phrase(fr), D); await fr.fill('#pPw', 'riya5678'); await fr.click('#apGo');
  await fr.waitForTimeout(800);
  const fwhere = await fr.evaluate(() => document.querySelector('.block-card') ? 'blocked' : document.querySelector('.receipt') ? 'paid:' + document.querySelector('.receipt').textContent.slice(0, 80) : 'other');
  log('friend imposter payment ->', fwhere);
  await shot(fr, '11-friend-payment-' + fwhere.split(':')[0]);

  // ---------- owner: warned login (slightly different rhythm) ----------
  await ow.waitForTimeout(200);
  await ow.evaluate(() => { const d = JSON.parse(localStorage.getItem('mockdb')); d['accounts/u_owner'].holdUntil = 0; localStorage.setItem('mockdb', JSON.stringify(d)); });
  await ow.reload(); await ow.waitForSelector('#lgPhrase');
  await ow.fill('#lgPw', 'bank1234'); await typeAs(ow, '#lgPhrase', await phrase(ow), {h: 80, hs: 14, f: 175, fs: 0.42, p: 0.05}); await ow.click('#lgBtn');
  await ow.waitForTimeout(800);
  log('owner off-rhythm login ->', await ow.evaluate(() => document.querySelector('.block-card') ? 'blocked' : (document.querySelector('#protect .score-big b')?.textContent + ' ' + document.querySelector('#protect .pill')?.textContent)));
  await shot(ow, '10b-owner-warn');
  await ow.evaluate(() => document.documentElement.dataset.theme = 'dark'); await ow.waitForTimeout(100); await shot(ow, '10c-owner-dark');
  await ow.evaluate(() => delete document.documentElement.dataset.theme);
  await ow.click('#logoutBtn'); await ow.waitForSelector('#lgPhrase');
  // ---------- owner changes the banking password ----------
  await ow.fill('#lgPw', 'bank1234'); await typeAs(ow, '#lgPhrase', await phrase(ow), A); await ow.click('#lgBtn');
  await ow.waitForSelector('#protect'); await ow.click('[data-tab=security]'); await ow.waitForTimeout(300); await shot(ow, '10d-security-encrypted');
  log('security page baseline card:', (await ow.textContent('#secBase')).replace(/\s+/g, ' ').slice(0, 120));
  await ow.click('[data-tab=profile]'); await ow.waitForSelector('#pwOld');
  await ow.fill('#pwOld', 'bank1234'); await ow.fill('#pwNew', 'vault2027x'); await ow.fill('#pwNew2', 'vault2027x'); await ow.click('#fp button.btn');
  await ow.waitForTimeout(600); log('password change:', await ow.textContent('#fpErr') || 'ok');
  await ow.click('#logoutBtn'); await ow.waitForSelector('#lgPhrase');
  await ow.fill('#lgPw', 'bank1234'); await typeAs(ow, '#lgPhrase', await phrase(ow), A); await ow.click('#lgBtn'); await ow.waitForTimeout(500);
  log('old password after change:', await ow.textContent('#lgErr'));
  await ow.fill('#lgPw', 'vault2027x'); await typeAs(ow, '#lgPhrase', await phrase(ow), A); await ow.click('#lgBtn');
  await ow.waitForSelector('#protect .score-big'); log('new password login:', await ow.textContent('#protect .score-big b'), await ow.textContent('#protect .pill'));
  await ow.click('#logoutBtn'); await ow.waitForSelector('#lgPhrase');

  // ---------- an account saved before encryption is converted at its next login ----------
  const lg = await open('uid=u_legacy&name=Dev%20Old&email=dev%40example.com&mcp=0');
  await lg.waitForSelector('#startOnb'); await lg.click('#startOnb'); await lg.click('#f1 button.btn');
  await lg.fill('#oPw', 'legacy123'); await lg.fill('#oPw2', 'legacy123'); await lg.click('#f2 button.btn:not(.ghost)');
  for (let i = 0; i < 3; i++) { await lg.waitForSelector('#bText'); await typeAs(lg, '#bText', PAS[i], E); await lg.click('#bNext'); }
  await lg.waitForSelector('#sGo'); await lg.click('#sGo'); await lg.waitForSelector('#dGo'); await lg.click('#dGo'); await lg.waitForSelector('#bal');
  await lg.click('#logoutBtn'); await lg.waitForSelector('#lgPhrase');
  {
    const d = await lg.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));
    const acc = d['accounts/u_legacy'], dek = await PV.VAULT.unlock('u_legacy', 'legacy123', acc.key), raw = PV.VAULT.openBase('u_legacy', dek, acc.baseline.enc);
    const old = Object.assign({}, acc, {pw: {salt: 'aa11bb22cc33dd44', iter: 3000, hash: legacyHash('aa11bb22cc33dd44', 'legacy123', 3000)}, baseline: {raw, samples: [raw, raw, raw], device: 'desktop', createdAt: acc.createdAt, updatedAt: acc.createdAt, updates: 0}});
    delete old.key;
    const oldDeltas = raw.map((v, i) => ({name: ['Key hold time', 'Time between keys', 'Typing speed', 'Hold-time spread', 'Rhythm spread'][i], unit: i === 2 ? 'wpm' : 'ms', base: v, live: v * 1.3, d: 0.12, off: false}));
    const oldSession = {id: 'FNB-OLD1-OLD1', startedAt: Date.now() - 864e5, lastSeenAt: Date.now() - 864e5, endedAt: Date.now() - 864e5, endReason: 'logout', device: {type: 'desktop', browser: 'Chrome', os: 'Linux', tz: 'UTC'}, status: 'flagged', login: {score: 0.8, band: 'warn', pwOk: true, at: Date.now() - 864e5, deltas: oldDeltas}, checks: [], events: [], bg: {keys: 60, score: 0.9, vec: raw, at: Date.now() - 864e5}};
    const oldAlert = {id: 'AOLD1', at: Date.now() - 864e5, sessionId: 'FNB-OLD1-OLD1', kind: 'login', score: 0.8, band: 'warn', outcome: 'allowed', deltas: oldDeltas, device: oldSession.device, payment: null, emailTo: 'dev@example.com', email: {status: 'sent', via: 'customer'}};
    d['accounts/u_legacy'] = old;
    d['activity/u_legacy'] = {sessions: [oldSession, ...(d['activity/u_legacy']?.sessions || [])]};
    d['alerts/u_legacy'] = {items: [oldAlert]};
    // a second old-style customer who never logs in again: only the admin console can tidy their history
    d['accounts/u_old2'] = Object.assign({}, old, {name: 'Old Two', email: 'two@example.com'}); d['directory/u_old2'] = {name: 'Old Two', accountNo: '5099999999', upi: 'two.9999@finomaly', createdAt: Date.now()};
    d['activity/u_old2'] = {sessions: [Object.assign({}, oldSession, {id: 'FNB-OLD2-OLD2'})]}; d['alerts/u_old2'] = {items: [Object.assign({}, oldAlert, {id: 'AOLD2', sessionId: 'FNB-OLD2-OLD2'})]};
    await lg.evaluate(x => localStorage.setItem('mockdb', x), JSON.stringify(d));
    log('built old-style records with readable timings:', plainFeatures({a: d['accounts/u_legacy'], s: d['activity/u_legacy'], al: d['alerts/u_legacy']}).length, 'fields');
  }
  await lg.reload(); await lg.waitForSelector('#lgPhrase');
  await lg.fill('#lgPw', 'legacy123'); await typeAs(lg, '#lgPhrase', await phrase(lg), E); await lg.click('#lgBtn');
  await lg.waitForSelector('#protect .score-big'); await lg.waitForTimeout(800);
  log('old-style account login:', await lg.textContent('#protect .score-big b'), await lg.textContent('#protect .pill'));
  {
    const d = await lg.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));
    const a = d['accounts/u_legacy'];
    log('converted account: has key', !!a.key?.dek, '| baseline sealed', typeof a.baseline?.enc === 'string', '| readable fields left', JSON.stringify(plainFeatures({a, s: d['activity/u_legacy'], al: d['alerts/u_legacy']})));
  }
  await lg.click('#logoutBtn'); await lg.waitForSelector('#lgPhrase');
  // five wrong passwords: refused without any typing check, then blocked and emailed
  for (let i = 0; i < 5; i++) { await lg.fill('#lgPw', 'wrongpass' + i); await typeAs(lg, '#lgPhrase', await phrase(lg), E); await lg.click('#lgBtn'); await lg.waitForTimeout(350); }
  log('five wrong passwords ->', await lg.evaluate(() => document.querySelector('.block-card') ? 'blocked: ' + document.querySelector('.block-card p').textContent : document.querySelector('#lgErr')?.textContent));
  await shot(lg, '10e-wrong-passwords');
  // ---------- admin ----------
  const ad = await open('uid=u_owner&owner=1&name=Asha%20Rao&email=asha%40example.com&mcp=1');
  await ad.waitForSelector('[data-mode=admin]'); await ad.click('[data-mode=admin]');
  await ad.fill('#admPw', 'wrongpass'); await ad.click('#admBtn'); await ad.waitForTimeout(200);
  log('admin wrong pw:', await ad.textContent('#admErr'));
  await shot(ad, '12-admin-login');
  await ad.fill('#admPw', ADMIN_PW); await ad.click('#admBtn');
  await ad.waitForSelector('.kpis'); await ad.waitForTimeout(1500); await shot(ad, '13-admin-overview');
  const mails = await ad.evaluate(() => JSON.parse(localStorage.getItem('mockmail') || '[]').map(m => [m.from, m.input.to[0], m.input.subject]));
  log('mails sent:', JSON.stringify(mails));
  await ad.click('[data-atab=alerts]'); await ad.waitForTimeout(300); await shot(ad, '14-admin-alerts');
  await ad.locator('#admBody tr.click', {hasText: '%'}).first().click(); await ad.waitForSelector('.modal'); await ad.waitForTimeout(200);
  await shot(ad, '14b-admin-alert-modal'); log('alert modal shows timings:', /\d+\s?(ms|wpm)\b/.test(await ad.textContent('.modal'))); await ad.click('[data-close]');
  await ad.click('[data-atab=sessions]'); await ad.waitForTimeout(200); await shot(ad, '15-admin-sessions');
  await ad.click('#admBody tr.click'); await ad.waitForSelector('.modal'); await ad.waitForTimeout(200); await shot(ad, '16-admin-session-modal'); await ad.click('[data-close]');
  await ad.click('[data-atab=customers]'); await ad.waitForTimeout(200); await shot(ad, '17-admin-customers');
  await ad.click('tr[data-cust=u_old2]'); await ad.waitForSelector('.modal'); await ad.waitForTimeout(200); await shot(ad, '17b-admin-old-customer');
  {
    const d = await ad.evaluate(() => JSON.parse(localStorage.getItem('mockdb'))), txt = await ad.textContent('.modal');
    const nums = d['accounts/u_old2'].baseline.raw.map(v => String(Math.round(v)));
    log('admin tidied old history:', JSON.stringify(plainFeatures({s: d['activity/u_old2'], al: d['alerts/u_old2']})), '| modal says', /Not encrypted yet|Saved before encryption/.test(txt) ? 'not encrypted yet' : '??', '| shows timings', /\d+\s?(ms|wpm)\b/.test(txt));
  }
  await ad.click('[data-close]');
  await ad.click('tr[data-cust=u_friend]'); await ad.waitForSelector('.modal'); await ad.waitForTimeout(200); await shot(ad, '18-admin-customer');
  const lift = await ad.$('[data-act=lift]'); if (lift) { await lift.click(); await ad.waitForTimeout(400); log('lift hold -> friend holdUntil', await ad.evaluate(() => JSON.parse(localStorage.getItem('mockdb'))['accounts/u_friend'].holdUntil)); }
  await ad.click('tr[data-cust=u_friend]').catch(() => {}); await ad.waitForSelector('.modal');
  await ad.click('[data-act=resetpw]'); await ad.click('[data-act=resetpw]'); await ad.waitForTimeout(400);
  log('admin reset friend password -> key/baseline cleared:', await ad.evaluate(() => { const a = JSON.parse(localStorage.getItem('mockdb'))['accounts/u_friend']; return !a.key && !a.baseline; }));
  await ad.click('[data-close]').catch(() => {});
  await ad.click('[data-atab=transactions]'); await ad.waitForTimeout(200); await shot(ad, '19-admin-transactions');
  // non-owner with the right admin password
  const fr2 = await open('uid=u_friend&name=Riya%20Mehta&mcp=0');
  await fr2.waitForSelector('[data-mode=admin]'); await fr2.click('[data-mode=admin]'); await fr2.waitForTimeout(300);
  await fr2.fill('#admPw', ADMIN_PW); await fr2.click('#admBtn'); await fr2.waitForTimeout(300);
  log('friend with correct admin pw:', await fr2.textContent('#admErr'));
  // mobile
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, storageState: await ctx.storageState() });
  await mob.addInitScript(() => {});
  const mp = await mob.newPage(); mp.on('pageerror', e => errors.push('mobile: ' + e.message));
  await mp.goto(BASE + '?uid=u_friend&name=Riya%20Mehta&mcp=0&nosubtle=1'); await mp.waitForSelector('#lgPhrase'); await shot(mp, '20-mobile-login');
  await mp.fill('#lgPw', 'riya9999z'); await mp.fill('#lgPw2', 'riya9999z'); await typeAs(mp, '#lgPhrase', await phrase(mp), C); await mp.click('#lgBtn');
  for (let i = 0; i < 3; i++) { await mp.waitForSelector('#bText'); await typeAs(mp, '#bText', PAS[i], C); await mp.click('#bNext'); }
  await mp.waitForSelector('#sGo'); await shot(mp, '20b-mobile-baseline-summary'); await mp.click('#sGo'); await mp.waitForSelector('#dGo'); await mp.click('#dGo');
  await mp.waitForSelector('#logoutBtn'); await mp.click('#logoutBtn'); await mp.waitForSelector('#lgPhrase');
  await mp.fill('#lgPw', 'riya9999z'); await typeAs(mp, '#lgPhrase', await phrase(mp), C); await mp.click('#lgBtn');
  await mp.waitForTimeout(1200); await shot(mp, '21-mobile-after-login');
  log('friend after password reset, new baseline, pure-JS crypto:', await mp.evaluate(() => document.querySelector('#protect .score-big b')?.textContent + ' ' + document.querySelector('#protect .pill')?.textContent));
  await mp.screenshot({ path: `${OUT}/22-mobile-home-full.png`, fullPage: true });
  console.log('ERRORS:', errors.length ? errors : 'none');
  const db = await ad.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));
  fs.writeFileSync(OUT + '/db.json', JSON.stringify(db, null, 1));
  const leaks = Object.entries(db).filter(([k]) => k !== 'accounts/u_old2').flatMap(([k, v]) => plainFeatures(v, k));
  log('readable typing features saved anywhere (excluding the never-logged-in old account):', leaks.length ? leaks : 'none');
  const bodies = JSON.parse(await ad.evaluate(() => localStorage.getItem('mockmail') || '[]')).map(m => m.input.body);
  log('emails:', bodies.length, '| emails containing timings:', bodies.filter(b => /\b\d+(\.\d+)?\s?(ms|wpm)\b/.test(b)).length);
  const pwMail = bodies.find(b => /not checked, because the password was wrong/.test(b));
  log('wrong-password email sample:\n' + (pwMail || bodies[0] || '').split('\n').slice(0, 16).join('\n'));
  const warnMail = bodies.find(b => /What was different/.test(b)); if (warnMail) log('typing email excerpt:\n' + warnMail.split('What was different')[1].split('If this was you')[0].trim());
  await browser.close(); server.close();
})().catch(e => { console.error('FAILED', e); console.log('ERRORS:', errors); server.close(); process.exit(1); });
