// End-to-end test of the Vercel version: real server code (api/), real Postgres, signed cookies.
// Google sign-in is replaced by /dev/login and emails are captured instead of sent.
// Run: TEST_PG=postgres://user:pass@127.0.0.1/db node dev/e2e.js   (without TEST_PG it uses the memory store)
const {chromium} = require('playwright');
const {spawn} = require('child_process');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, {recursive: true});
const ADMIN_PW = 'test-admin-2027';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const seed = (() => { const salt = crypto.randomBytes(16).toString('hex'), iter = 4000; let h = sha(salt + ':' + ADMIN_PW); for (let i = 1; i < iter; i++) h = sha(h + salt); return {salt, iter, hash: h}; })();
const PORT = 4100 + Math.floor(Math.random() * 500), BASE = `http://127.0.0.1:${PORT}`;
const OWNER = 'owner@test.dev', FRIEND = 'friend@test.dev';
const env = Object.assign({}, process.env, {PORT: String(PORT), OWNER_EMAIL: OWNER, ADMIN_SEED: JSON.stringify(seed), MAIL_MOCK: '1', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret-' + crypto.randomBytes(8).toString('hex'), PGSSL: 'off'});
delete env.VERCEL;
if (process.env.TEST_PG) env.POSTGRES_URL = process.env.TEST_PG; else delete env.POSTGRES_URL;

// the virtual clock and typing simulator from the claude.ai test runtime
const MOCK = fs.readFileSync(path.join(ROOT, '../test/mock.js'), 'utf8');
const TYPING = '(() => {\n const q = new URLSearchParams(location.search);\n' + MOCK.slice(MOCK.indexOf('  // virtual clock'), MOCK.lastIndexOf('})();')) + '})();';
const FORBIDDEN = new Set(['raw', 'samples', 'vec', 'base', 'live', 'unit', 'pw']);
const plainFeatures = obj => { const out = []; const walk = (v, p) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (FORBIDDEN.has(k) && x != null) out.push(p + '.' + k); walk(x, p + '.' + k); } }; walk(obj, ''); return out; };
const A = {h: 95, hs: 18, f: 140, fs: 0.4, p: 0.04}, B = {h: 58, hs: 9, f: 280, fs: 0.5, p: 0.09}, C = {h: 120, hs: 24, f: 115, fs: 0.35, p: 0.03}, D = {h: 48, hs: 7, f: 330, fs: 0.5, p: 0.1}, E = {h: 85, hs: 15, f: 160, fs: 0.38, p: 0.04};
const PAS = [
  'The internet was originally developed as a decentralized communication network. Over several decades it evolved from a small academic experiment into a global infrastructure connecting billions of people across every nation on the planet.',
  'Machine learning enables computers to learn patterns from data without being explicitly programmed. Algorithms trained on large datasets can recognize images, translate languages, and detect fraud in financial transactions.',
  'Behavioral biometrics studies uniquely identifying patterns in human activity. Unlike physical biometrics such as fingerprints, behavioral signals like typing rhythm evolve continuously and remain uniquely your own.'];
const log = (...a) => console.log('•', ...a);
const errors = [], fails = [];
const check = (name, ok, extra = '') => { log((ok ? 'PASS ' : 'FAIL ') + name, extra); if (!ok) fails.push(name); };

(async () => {
  if (process.env.TEST_PG) { const pg = require('postgres')(process.env.TEST_PG); await pg`drop table if exists fnb_docs`; await pg.end(); }
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.js')], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let srvLog = ''; srv.stdout.on('data', d => srvLog += d); srv.stderr.on('data', d => srvLog += d);
  for (let i = 0; i < 50 && !srvLog.includes('dev server on'); i++) await new Promise(r => setTimeout(r, 100));
  const browser = await chromium.launch();
  try {
    const health = await (await fetch(BASE + '/api/health')).json();
    log('store:', process.env.TEST_PG ? 'postgres' : 'memory', '| health', JSON.stringify(health));
    check('signed-out db read refused', (await fetch(BASE + '/api/db', {method: 'POST', body: '{"ops":[{"op":"get","path":"config/admin"}]}'})).status === 401);

    const mk = async (email, name, vp = {width: 1360, height: 900}) => {
      const ctx = await browser.newContext({viewport: vp, deviceScaleFactor: 1});
      await ctx.addInitScript(TYPING);
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(email + ': ' + e.message));
      p.on('console', m => { if (m.type() === 'error' && !/401|Unauthorized/.test(m.text())) errors.push(email + ' console: ' + m.text()); });
      if (email) await p.goto(`${BASE}/dev/login?email=${encodeURIComponent(email)}&name=${encodeURIComponent(name)}`); else await p.goto(BASE);
      return p;
    };
    const typeAs = (p, sel, text, P) => p.evaluate(([s, t, P]) => window.__typeAs(s, t, P), [sel, text, P]);
    const shot = (p, n) => p.screenshot({path: `${OUT}/${n}.png`});
    const phrase = p => p.$eval('.phrase', e => e.textContent);
    const onboard = async (p, mobile, pw, prof) => {
      await p.waitForSelector('#startOnb'); await p.click('#startOnb');
      await p.fill('#oMobile', mobile); await p.click('#f1 button.btn');
      await p.fill('#oPw', pw); await p.fill('#oPw2', pw); await p.click('#f2 button.btn:not(.ghost)');
      for (let i = 0; i < 3; i++) { await p.waitForSelector('#bText'); await typeAs(p, '#bText', PAS[i], prof); await p.click('#bNext'); }
      await p.waitForSelector('#sGo'); await p.click('#sGo'); await p.waitForSelector('#dGo'); await p.click('#dGo');
      await p.waitForSelector('#bal');
    };
    const login = async (p, pw, prof) => {
      await p.waitForSelector('#lgPhrase'); await p.fill('#lgPw', pw); await typeAs(p, '#lgPhrase', await phrase(p), prof); await p.click('#lgBtn');
      await p.waitForFunction(() => document.querySelector('.block-card, #protect .score-big, #lgErr:not(:empty)'), null, {timeout: 20000});
      await p.waitForTimeout(300);
      return p.evaluate(() => document.querySelector('.block-card') ? 'blocked' : document.querySelector('#protect') ? (document.querySelector('#protect .score-big b')?.textContent + ' ' + document.querySelector('#protect .pill')?.textContent) : 'error: ' + document.querySelector('#lgErr').textContent);
    };

    // ---------- signed out ----------
    const anon = await mk(null);
    await anon.waitForSelector('a.gbtn'); await shot(anon, 'v01-signin');
    check('signed-out page shows Continue with Google', (await anon.getAttribute('a.gbtn', 'href')) === '/api/auth/login');

    // ---------- owner opens an account and logs in ----------
    const ow = await mk(OWNER, 'Asha Rao');
    await ow.waitForSelector('#startOnb'); await shot(ow, 'v02-welcome');
    check('welcome shows the Google account', (await ow.textContent('.idchip')).includes(OWNER));
    await onboard(ow, '9876543210', 'bank1234', A);
    log('owner balance', await ow.textContent('#bal'));
    await ow.click('#logoutBtn');
    const g1 = await login(ow, 'bank1234', A); check('owner genuine login verified', /Verified/.test(g1), g1);
    await ow.reload(); await ow.waitForSelector('#lgPhrase, #bal', {timeout: 15000});
    check('bank remembers the Google account after reload', (await ow.textContent('body')).includes('Asha'));

    // ---------- friend opens an account, pays the owner ----------
    const fr = await mk(FRIEND, 'Riya Mehta');
    await onboard(fr, '9123456780', 'riya5678', C);
    await fr.waitForSelector('[data-payto]', {timeout: 15000}); await fr.click('[data-payto]');
    await fr.waitForSelector('#pAmt'); await fr.fill('#pAmt', '2500'); await fr.fill('#pNote', 'Dinner split'); await fr.click('#payForm button.btn');
    await fr.waitForSelector('#pPhrase'); await typeAs(fr, '#pPhrase', await phrase(fr), C); await fr.fill('#pPw', 'riya5678'); await fr.click('#apGo');
    await fr.waitForSelector('.receipt', {timeout: 20000}); await shot(fr, 'v03-receipt');
    check('friend payment verified', /Verified|successful|sent/i.test(await fr.textContent('.receipt')), (await fr.textContent('.receipt h2')));

    // ---------- server-side rules ----------
    const ownerUid = 'g' + Buffer.from(OWNER).toString('hex').slice(0, 20);
    const leak = await fr.evaluate(async uid => {
      const r = await fetch('/api/db', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({ops: [
        {op: 'get', path: 'accounts/' + uid}, {op: 'get', path: 'config/admin'}, {op: 'query', coll: 'accounts'}, {op: 'query', coll: 'alerts'},
        {op: 'update', path: 'accounts/' + uid, data: {name: 'x'}}, {op: 'set', path: 'dispatch/x', data: {a: 1}}, {op: 'get', path: '_users/' + uid}, {op: 'set', path: 'config/admin', data: {hash: 'x'}}]})});
      return (await r.json()).results;
    }, ownerUid);
    check('friend cannot read owner account', leak[0].exists === false);
    check('friend cannot read admin password hash', leak[1].exists === false);
    check('friend lists only own account', leak[2].docs.length === 1 && leak[2].docs[0].id !== ownerUid, JSON.stringify(leak[2].docs.map(d => d.id)));
    check('friend cannot write owner account', !!leak[4].error);
    check('friend cannot write dispatch', !!leak[5].error);
    check('server-only records unreachable', !!leak[6].error);
    check('friend cannot replace admin password', !!leak[7].error);
    const mailTry = await fr.evaluate(async () => (await fetch('/api/mail', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({to: 'stranger@example.com', subject: 'Finomaly Bank: hi', body: 'x'})})).status);
    check('friend cannot email other addresses', mailTry === 403, String(mailTry));
    const forged = await fetch(BASE + '/api/me', {headers: {cookie: 'fnb_sess=' + Buffer.from(JSON.stringify({uid: 'gx', email: OWNER, exp: Date.now() + 1e9})).toString('base64url') + '.AAAA'}});
    check('forged session cookie refused', forged.status === 401);

    // ---------- owner sees the credit ----------
    await ow.waitForTimeout(3500);
    check('owner balance shows incoming credit', /52,500/.test(await ow.textContent('#bal')), await ow.textContent('#bal'));

    // ---------- imposter and warning ----------
    await ow.click('#logoutBtn');
    const imp = await login(ow, 'bank1234', B); check('imposter login blocked', imp === 'blocked', imp); await shot(ow, 'v04-blocked');
    const ad = await mk(OWNER, 'Asha Rao');
    await ad.waitForSelector('[data-mode=admin]'); await ad.click('[data-mode=admin]');
    await ad.fill('#admPw', 'wrongpass'); await ad.click('#admBtn'); await ad.waitForTimeout(300);
    check('wrong admin password refused', /incorrect/i.test(await ad.textContent('#admErr')));
    await ad.fill('#admPw', ADMIN_PW); await ad.click('#admBtn');
    await ad.waitForSelector('.kpis', {timeout: 15000}); await ad.waitForTimeout(2500); await shot(ad, 'v05-admin');
    const admText = await ad.textContent('#admBody');
    check('admin overview shows both customers', /Riya/.test(admText) && /Asha/.test(admText));
    await ad.click('[data-atab=customers]'); await ad.waitForTimeout(400);
    const lift = await ad.$(`tr[data-cust=${ownerUid}]`); if (lift) { await lift.click(); await ad.waitForSelector('.modal'); const b = await ad.$('[data-act=lift]'); if (b) { await b.click(); await ad.waitForTimeout(800); } await ad.click('[data-close]').catch(() => {}); }
    await ow.goto(BASE); await ow.waitForSelector('#lgPhrase', {timeout: 15000});
    const w = await login(ow, 'bank1234', E); log('owner off-rhythm login ->', w);
    await ad.click('[data-atab=alerts]'); await ad.waitForTimeout(3500); await shot(ad, 'v06-admin-alerts');
    check('admin sees alerts', (await ad.$$('#admBody tr.click')).length >= 1);

    // ---------- friend with the right admin password ----------
    const fr2 = await mk(FRIEND, 'Riya Mehta');
    await fr2.waitForSelector('[data-mode=admin]'); await fr2.click('[data-mode=admin]'); await fr2.waitForTimeout(300);
    await fr2.fill('#admPw', ADMIN_PW); await fr2.click('#admBtn'); await fr2.waitForTimeout(500);
    check('non-owner refused even with the admin password', !(await fr2.$('.kpis')), await fr2.textContent('#admErr'));

    // ---------- mobile ----------
    const mob = await mk(FRIEND, 'Riya Mehta', {width: 390, height: 844});
    await mob.waitForSelector('#lgPhrase', {timeout: 15000}); await shot(mob, 'v07-mobile-login');
    const mg = await login(mob, 'riya5678', C); check('friend login on phone verified', /Verified/.test(mg), mg); await shot(mob, 'v08-mobile-home');

    // ---------- what the database holds ----------
    let docs;
    if (process.env.TEST_PG) { const pg = require('postgres')(process.env.TEST_PG); docs = Object.fromEntries((await pg`select path, data from fnb_docs`).map(r => [r.path, r.data])); await pg.end(); }
    else docs = null;
    if (docs) {
      log('postgres rows:', Object.keys(docs).length, Object.keys(docs).map(k => k.split('/')[0]).sort().filter((x, i, a) => a.indexOf(x) === i).join(', '));
      check('no readable typing timings in the database', !plainFeatures(docs).length, plainFeatures(docs).slice(0, 5).join(' '));
      check('admin password stored only as a hash', docs['config/admin'] && !JSON.stringify(docs).includes(ADMIN_PW));
    }
    const mails = await (await fetch(BASE + '/dev/mail')).json();
    log('emails:', mails.map(m => m.to + ' | ' + m.subject).join(' ;; ') || 'none');
    check('alert emails sent to verified addresses only', mails.length > 0 && mails.every(m => [OWNER, FRIEND].includes(m.to)));
    check('emails contain no timings', mails.every(m => !/\d+\s?(ms|wpm)\b/.test(m.body)));
  } catch (e) { errors.push('TEST: ' + (e.stack || e)); }
  finally {
    await browser.close(); srv.kill();
    const se = srvLog.split('\n').filter(l => /Error|error/.test(l)).slice(0, 8);
    console.log('SERVER ERRORS:', se.length ? se.join('\n') : 'none');
    console.log('PAGE ERRORS:', errors.length ? errors.join('\n') : 'none');
    console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL CHECKS PASSED');
    process.exit(fails.length || errors.length ? 1 : 0);
  }
})();
