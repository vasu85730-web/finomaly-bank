// Finomaly Bank on Vercel: the page was written for claude.ai's runtime (claude.use("db" | "user" | "mcp")).
// This file provides the same interface on top of this site's own server: Google sign-in, the Postgres
// database behind /api/db, and alert emails through /api/mail. Live updates are polled every few seconds.
(() => {
  const FNB = window.FNB = {host: 'vercel', signIn: '/api/auth/login', signOut: '/api/auth/logout', missing: null};
  const api = async (url, payload) => {
    let r;
    try { r = await fetch(url, payload === undefined ? {credentials: 'same-origin', cache: 'no-store'} : {method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: {'content-type': 'application/json'}, body: JSON.stringify(payload)}); }
    catch { throw {code: 'unavailable', message: 'network'}; }
    let j = null; try { j = await r.json(); } catch {}
    if (!r.ok) throw (j && j.error) || {code: r.status === 401 ? 'revoked' : 'unavailable'};
    return j;
  };
  const freeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
  const plain = v => JSON.parse(JSON.stringify(v));
  const META = Object.freeze({fromCache: false, hasPendingWrites: false});
  const docSnap = (path, r) => { const data = r.exists ? freeze(r.data) : undefined; return {id: path.split('/').pop(), ref: {path}, exists: !!r.exists, data: () => data, metadata: META}; };
  const qSnap = (coll, r) => { const docs = (r.docs || []).map(d => docSnap(coll + '/' + d.id, {exists: true, data: d.data})); return {docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: META, forEach: f => docs.forEach(f)}; };

  // ops made in the same moment travel together in one request
  let queue = [], timer = null;
  const call = op => new Promise((res, rej) => { queue.push({op, res, rej}); if (!timer) timer = setTimeout(flush, 0); });
  async function flush() {
    const q = queue; queue = []; timer = null;
    try { const r = await api('/api/db', {ops: q.map(x => x.op)}); r.results.forEach((x, i) => x && x.error ? q[i].rej(x.error) : q[i].res(x)); }
    catch (e) { q.forEach(x => x.rej(e)); }
  }

  // live listeners: every listener's read is repeated on a timer, and sooner after this page writes
  const subs = new Set();
  let pollT = null, busy = false;
  const schedule = ms => { clearTimeout(pollT); pollT = setTimeout(poll, ms); };
  async function poll() {
    if (busy) return schedule(300);
    busy = true;
    try { await Promise.all([...subs].map(s => s.read())); } finally { busy = false; }
    schedule(document.hidden ? 15000 : 3000);
  }
  const nudge = () => schedule(120);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) nudge(); });
  function listen(op, wrap, next, err) {
    let last = null, alive = true;
    const s = {read: async () => {
      try { const r = await call(op); if (!alive) return; const j = JSON.stringify(r); if (j !== last) { last = j; next(wrap(r)); } }
      catch (e) { if (alive && (e.code === 'revoked' || e.code === 'not_granted') && err) err({code: 'revoked'}); }
    }};
    subs.add(s); s.read(); if (!pollT) schedule(3000);
    return () => { alive = false; subs.delete(s); };
  }

  const write = async op => { const r = await call(op); nudge(); return r; };
  function doc(path) {
    return {id: path.split('/').pop(), path,
      get: async () => docSnap(path, await call({op: 'get', path})),
      set: d => write({op: 'set', path, data: plain(d)}).then(() => {}),
      update: d => write({op: 'update', path, data: plain(d)}).then(() => {}),
      delete: () => write({op: 'delete', path}).then(() => {}),
      onSnapshot: (next, err) => listen({op: 'get', path}, r => docSnap(path, r), next, err),
      collection: sub => collection(path + '/' + sub)};
  }
  function collection(coll, where = [], orderBy = null, limit = null) {
    const op = () => ({op: 'query', coll, where, orderBy, limit});
    return {path: coll,
      where: (f, o, v) => collection(coll, [...where, [f, o, v]], orderBy, limit),
      orderBy: (f, d) => collection(coll, where, [f, d || 'asc'], limit),
      limit: n => collection(coll, where, orderBy, n),
      get: async () => qSnap(coll, await call(op())),
      onSnapshot: (next, err) => listen(op(), r => qSnap(coll, r), next, err),
      doc: id => doc(coll + '/' + (id || Math.random().toString(36).slice(2, 12))),
      add: async d => { const r = doc(coll + '/' + Math.random().toString(36).slice(2, 12)); await r.set(d); return r; }};
  }

  let meP = null;
  const me = () => meP || (meP = api('/api/me').catch(() => null));
  const ns = {
    db: async () => (await me()) ? Object.freeze({doc, collection}) : null,
    user: async () => {
      const m = await me(); if (!m) return null;
      const info = Object.freeze({id: m.id, name: m.name, email: m.email, avatarUrl: m.avatarUrl, color: '#c7d2fe', isOwner: !!m.isOwner, canEdit: true});
      return Object.freeze({me: async () => info, id: async () => m.id, isOwner: async () => !!m.isOwner, canEdit: async () => true, can: async () => true});
    },
    mcp: async () => (await me()) ? Object.freeze({callTool: async (server, tool, input) => {
      if (server !== 'Gmail' || tool !== 'send_message') throw {code: 'not_in_manifest'};
      return api('/api/mail', {to: (input.to || [])[0], subject: input.subject, body: input.body});
    }}) : null
  };
  const cache = {};
  window.claude = Object.freeze({use: name => cache[name] || (cache[name] = ns[name] ? ns[name]() : Promise.resolve(null))});
  FNB.ready = api('/api/health').then(h => { FNB.missing = h.missing || []; FNB.health = h; }).catch(() => { FNB.missing = []; });
  const sp = new URLSearchParams(location.search).get('signin');
  if (sp) { FNB.signinError = sp; history.replaceState(null, '', location.pathname); }
})();
