// The bank's database API. Every read and write is checked against the access rules for the signed-in person:
// customers read and write only their own records; the owner (OWNER_EMAIL) reads and writes everything.
const {body, send, readSession, can, validPath} = require('../lib/core');
const {store} = require('../lib/store');
const OPS = new Set(['==', '!=', '<', '<=', '>', '>=', 'in', 'array-contains']);
function test(x, op, v) {
  switch (op) {
    case '==': return x === v; case '!=': return x !== v; case '<': return x < v; case '<=': return x <= v; case '>': return x > v; case '>=': return x >= v;
    case 'in': return Array.isArray(v) && v.includes(x); case 'array-contains': return Array.isArray(x) && x.includes(v);
  }
  return false;
}
async function run(user, op) {
  const t = op?.op;
  if (t === 'get') {
    if (!validPath(op.path, true)) return {error: {code: 'invalid_argument'}};
    if (!can(user, op.path, 'read')) return {exists: false};
    const r = await store.get(op.path); return r ? {exists: true, data: r.data, version: r.version} : {exists: false};
  }
  if (t === 'query') {
    if (!validPath(op.coll, false)) return {error: {code: 'invalid_argument'}};
    let docs = (await store.list(op.coll)).filter(d => can(user, d.path, 'read'));
    for (const w of Array.isArray(op.where) ? op.where.slice(0, 5) : []) { if (!OPS.has(w?.[1])) return {error: {code: 'invalid_argument'}}; docs = docs.filter(d => test(d.data?.[w[0]], w[1], w[2])); }
    if (op.orderBy?.[0]) { const [f, dir] = op.orderBy; docs.sort((a, b) => (a.data?.[f] > b.data?.[f] ? 1 : a.data?.[f] < b.data?.[f] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
    else docs.sort((a, b) => a.path < b.path ? -1 : 1);
    if (Number.isInteger(op.limit) && op.limit > 0) docs = docs.slice(0, op.limit);
    return {docs: docs.map(d => ({id: d.path.split('/').pop(), data: d.data, version: d.version}))};
  }
  if (t === 'set' || t === 'update' || t === 'delete') {
    if (!validPath(op.path, true)) return {error: {code: 'invalid_argument'}};
    if (!can(user, op.path, 'write')) return {error: {code: 'invalid_argument', message: 'not allowed'}};
    if (t !== 'delete' && (!op.data || typeof op.data !== 'object' || Array.isArray(op.data))) return {error: {code: 'invalid_argument'}};
    if (t === 'delete') { await store.del(op.path); return {ok: true}; }
    return {ok: true, version: t === 'set' ? await store.set(op.path, op.data) : await store.update(op.path, op.data)};
  }
  return {error: {code: 'invalid_argument'}};
}
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, {error: {code: 'invalid_argument'}});
  const user = readSession(req);
  if (!user) return send(res, 401, {error: {code: 'not_granted'}});
  let b; try { b = await body(req); } catch (e) { return send(res, 413, {error: e}); }
  const ops = Array.isArray(b.ops) ? b.ops.slice(0, 40) : [];
  const results = [];
  for (const op of ops) {
    try { results.push(await run(user, op)); }
    catch (e) { console.error('db', e); results.push({error: {code: e?.code && typeof e.code === 'string' && !/^[0-9A-Z]/.test(e.code) ? e.code : 'unavailable'}}); }
  }
  send(res, 200, {results});
};
