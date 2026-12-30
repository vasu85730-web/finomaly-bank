// Mock of the claude.ai artifact runtime (db + user + mcp) for local testing only.
(() => {
  const q = new URLSearchParams(location.search);
  const uid = q.get('uid') || 'u_test', owner = q.get('owner') === '1';
  const level = owner ? 'owner' : (q.get('level') || 'admin');
  // nosubtle=1 hides WebCrypto, to exercise the page's pure-JS PBKDF2
  if (q.get('nosubtle') === '1') try { Object.defineProperty(Crypto.prototype, 'subtle', {get: () => undefined, configurable: true}); } catch {}
  const RANK = {view: 0, interact: 1, admin: 2, owner: 3, self: 9};
  const RULES = JSON.parse(localStorage.getItem('mockrules') || '[]');
  const segs = p => p ? p.split('/') : [];
  function need(path, action) {
    const P = segs(path); let base = null, self = null, bd = -1;
    for (const r of RULES) {
      const R = segs(r.path); const isSelf = R[R.length - 1] === '{self}';
      if (R.length > P.length) continue;
      let ok = true;
      for (let i = 0; i < R.length; i++) { if (R[i] === '{self}') { if (P[i] !== uid) ok = false; } else if (R[i] !== P[i]) ok = false; }
      if (!ok) continue;
      if (isSelf) self = r; else if (R.length > bd) { base = r; bd = R.length; }
    }
    let n = RANK[base ? base[action] : (action === 'read' ? 'view' : 'interact')];
    if (self) n = Math.min(n, RANK[self[action]]);
    return n;
  }
  const can = (path, action) => RANK[level] >= need(path, action);
  const load = () => JSON.parse(localStorage.getItem('mockdb') || '{}');
  const store = s => { localStorage.setItem('mockdb', JSON.stringify(s)); notify(); };
  const listeners = new Set();
  const notify = () => { for (const l of [...listeners]) try { l(); } catch (e) { console.error(e); } };
  addEventListener('storage', e => { if (e.key === 'mockdb') notify(); });
  const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
  const merge = (a, b) => { const o = Object.assign({}, a); for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? merge(a[k], v) : v; return o; };
  const meta = {fromCache: false, hasPendingWrites: false};
  const snapOf = (path, s) => { const d = can(path, 'read') ? s[path] : undefined; const data = d === undefined ? undefined : deepFreeze(JSON.parse(JSON.stringify(d))); return {id: path.split('/').pop(), exists: data !== undefined, data: () => data, metadata: meta}; };
  const deny = () => Promise.reject({code: 'invalid_argument', message: 'denied by rules (mock)'});
  const writes = [];
  function doc(path) {
    if (segs(path).length % 2) throw new TypeError('doc path needs even segments: ' + path);
    return {id: path.split('/').pop(), path,
      get: async () => snapOf(path, load()),
      set: async d => { if (!can(path, 'write')) return deny(); writes.push(['set', path]); const s = load(); s[path] = JSON.parse(JSON.stringify(d)); store(s); },
      update: async d => { if (!can(path, 'write')) return deny(); const s = load(); if (s[path] === undefined) return Promise.reject({code: 'invalid_argument', message: 'missing'}); writes.push(['update', path]); s[path] = merge(s[path], JSON.parse(JSON.stringify(d))); store(s); },
      delete: async () => { if (!can(path, 'write')) return deny(); const s = load(); delete s[path]; store(s); },
      onSnapshot(next, err) { let last; const l = () => { const sn = snapOf(path, load()); const j = JSON.stringify(sn.data()); if (j !== last) { last = j; next(sn); } }; listeners.add(l); setTimeout(l, 5); return () => listeners.delete(l); },
      collection: sub => collection(path + '/' + sub)};
  }
  function collection(path, filters = [], ord = null, lim = null) {
    if (segs(path).length % 2 === 0) throw new TypeError('collection path needs odd segments: ' + path);
    const n = segs(path).length + 1;
    const run = () => { const s = load(); let docs = Object.keys(s).filter(k => k.startsWith(path + '/') && segs(k).length === n && can(k, 'read')).map(k => snapOf(k, s));
      for (const [f, op, v] of filters) docs = docs.filter(d => { const x = d.data()[f]; return op === '==' ? x === v : op === '!=' ? x !== v : op === '>' ? x > v : op === '<' ? x < v : true; });
      if (ord) docs.sort((a, b) => (a.data()[ord[0]] > b.data()[ord[0]] ? 1 : -1) * (ord[1] === 'desc' ? -1 : 1));
      if (lim) docs = docs.slice(0, lim);
      return {docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: meta}; };
    return {path, where: (f, op, v) => collection(path, [...filters, [f, op, v]], ord, lim), orderBy: (f, d) => collection(path, filters, [f, d], lim), limit: k => collection(path, filters, ord, k),
      get: async () => run(), doc: id => doc(path + '/' + (id || Math.random().toString(36).slice(2))), add: async d => { const r = doc(path + '/' + Math.random().toString(36).slice(2)); await r.set(d); return r; },
      onSnapshot(next) { let last; const l = () => { const r = run(); const j = JSON.stringify(r.docs.map(d => [d.id, d.data()])); if (j !== last) { last = j; next(r); } }; listeners.add(l); setTimeout(l, 5); return () => listeners.delete(l); }};
  }
  const db = {doc, collection};
  const name = q.get('name') || 'Test User', email = q.get('email') || null;
  const user = {isOwner: async () => owner, canEdit: async () => RANK[level] >= 2, can: async () => RANK[level] >= 1, id: async () => uid,
    me: async () => ({id: uid, name, email, avatarUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="40"%3E%3Crect width="40" height="40" fill="%23c7d2fe"/%3E%3C/svg%3E', color: '#c7d2fe', isOwner: owner, canEdit: RANK[level] >= 2})};
  const mcp = q.get('mcp') === '1' ? {callTool: async (server, tool, input) => { const m = JSON.parse(localStorage.getItem('mockmail') || '[]'); m.push({from: uid, server, tool, input, at: Date.now()}); localStorage.setItem('mockmail', JSON.stringify(m)); return {payload: {id: 'msg' + m.length}}; }} : null;
  const ns = {db, user, mcp};
  window.claude = {use: async n => { await new Promise(r => setTimeout(r, 30)); return ns[n] ?? null; }};
  window.__writes = writes;
  // virtual clock so simulated typing runs instantly with realistic timings
  let clock = 1000; const realNow = performance.now.bind(performance);
  performance.now = () => clock;
  let seed = Number(q.get('seed') || 7);
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const randn = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  window.__typeAs = (sel, text, P) => {
    const el = document.querySelector(sel); el.focus();
    for (const ch of text) {
      let f = P.f * Math.exp(P.fs * randn()); if (rnd() < P.p) f += 300 + rnd() * 1200;
      clock += f;
      const key = ch, code = ch === ' ' ? 'Space' : /[a-z]/i.test(ch) ? 'Key' + ch.toUpperCase() : 'Other' + ch;
      el.dispatchEvent(new KeyboardEvent('keydown', {key, code, bubbles: true}));
      el.value += ch; el.dispatchEvent(new Event('input', {bubbles: true}));
      clock += Math.max(15, P.h + P.hs * randn());
      el.dispatchEvent(new KeyboardEvent('keyup', {key, code, bubbles: true}));
    }
    clock += 400;
  };
})();
