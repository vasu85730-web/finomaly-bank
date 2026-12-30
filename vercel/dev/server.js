// Local test server: serves public/ and runs the api/ functions the way Vercel does.
// /dev/login signs in a made-up Google account, for tests only; it does not exist on Vercel.
const http = require('http'), fs = require('fs'), path = require('path');
const {cookie, signSession} = require('../lib/core');
const ROOT = path.join(__dirname, '..'), PUB = path.join(ROOT, 'public');
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png'};
const fn = name => { const f = path.join(ROOT, 'api', name + '.js'); return fs.existsSync(f) ? require(f) : null; };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/dev/login') {
      const email = url.searchParams.get('email'), user = {uid: 'g' + Buffer.from(email).toString('hex').slice(0, 20), email, name: url.searchParams.get('name') || email.split('@')[0], picture: ''};
      await require('../lib/store').store.set('_users/' + user.uid, {email, name: user.name, at: Date.now()});
      res.writeHead(302, {Location: '/', 'Set-Cookie': cookie(req, 'fnb_sess', signSession(user), 3600)}); return res.end();
    }
    if (url.pathname === '/dev/mail') { res.writeHead(200, {'content-type': 'application/json'}); return res.end(JSON.stringify(require('../api/mail').DEV_MAIL)); }
    if (url.pathname.startsWith('/api/')) {
      const h = fn(url.pathname.slice(5).replace(/\/$/, ''));
      if (!h) { res.writeHead(404); return res.end(); }
      return await h(req, res);
    }
    let f = path.join(PUB, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); res.statusCode = 500; res.end('error'); }
});
server.listen(Number(process.env.PORT || 4100), () => console.log('dev server on', server.address().port));
