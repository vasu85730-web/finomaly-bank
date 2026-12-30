// Document store on Postgres (Supabase or any Postgres): one row per document path, data as jsonb.
// Without a database URL (local tests only) it keeps documents in memory.
const DB_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
const MAX_DOC = 900 * 1024;

const parentOf = path => path.split('/').slice(0, -1).join('/');
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function merge(a, b) {
  const o = Object.assign({}, a);
  for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : v;
  return o;
}
function checkSize(data) {
  const n = Buffer.byteLength(JSON.stringify(data));
  if (n > MAX_DOC) throw {code: 'resource_exhausted', message: 'document too large'};
}

let sql = null, ready = null;
function pg() {
  if (!sql) {
    const postgres = require('postgres');
    sql = postgres(DB_URL, {prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10, ssl: process.env.PGSSL === 'off' ? false : 'require'});
  }
  if (!ready) {
    ready = (async () => {
      await sql`create table if not exists fnb_docs (path text primary key, coll text not null, data jsonb not null, version integer not null default 1, updated_at bigint not null)`;
      await sql`create index if not exists fnb_docs_coll on fnb_docs (coll)`;
      // Supabase exposes public tables to its REST API: with row level security on and no policies, only this server reads them
      await sql`alter table fnb_docs enable row level security`.catch(() => {});
      if (process.env.ADMIN_SEED) {
        const seed = JSON.parse(process.env.ADMIN_SEED);
        await sql`insert into fnb_docs (path, coll, data, version, updated_at) values ('config/admin', 'config', ${sql.json(Object.assign({}, seed, {updatedAt: Date.now()}))}, 1, ${Date.now()}) on conflict (path) do nothing`;
      }
    })().catch(e => { ready = null; throw e; });
  }
  return ready.then(() => sql);
}

const MEM = new Map();
if (!DB_URL && process.env.ADMIN_SEED) MEM.set('config/admin', {data: Object.assign({}, JSON.parse(process.env.ADMIN_SEED), {updatedAt: Date.now()}), version: 1});

const store = {
  kind: DB_URL ? 'postgres' : 'memory',
  async get(path) {
    if (!DB_URL) { const r = MEM.get(path); return r ? {data: structuredClone(r.data), version: r.version} : null; }
    const s = await pg(); const [r] = await s`select data, version from fnb_docs where path = ${path}`;
    return r ? {data: r.data, version: r.version} : null;
  },
  async list(coll) {
    if (!DB_URL) return [...MEM].filter(([p]) => parentOf(p) === coll).map(([path, r]) => ({path, data: structuredClone(r.data), version: r.version}));
    const s = await pg(); return (await s`select path, data, version from fnb_docs where coll = ${coll}`).map(r => ({path: r.path, data: r.data, version: r.version}));
  },
  async set(path, data) {
    checkSize(data);
    if (!DB_URL) { const v = (MEM.get(path)?.version || 0) + 1; MEM.set(path, {data: structuredClone(data), version: v}); return v; }
    const s = await pg();
    const [r] = await s`insert into fnb_docs (path, coll, data, version, updated_at) values (${path}, ${parentOf(path)}, ${s.json(data)}, 1, ${Date.now()})
      on conflict (path) do update set data = excluded.data, version = fnb_docs.version + 1, updated_at = excluded.updated_at returning version`;
    return r.version;
  },
  // merge into an existing document; fails if it is missing
  async update(path, patch) {
    if (!DB_URL) { const r = MEM.get(path); if (!r) throw {code: 'not_found'}; const d = merge(r.data, structuredClone(patch)); checkSize(d); MEM.set(path, {data: d, version: r.version + 1}); return r.version + 1; }
    const s = await pg();
    return s.begin(async t => {
      const [r] = await t`select data, version from fnb_docs where path = ${path} for update`;
      if (!r) throw {code: 'not_found'};
      const d = merge(r.data, patch); checkSize(d);
      await t`update fnb_docs set data = ${t.json(d)}, version = ${r.version + 1}, updated_at = ${Date.now()} where path = ${path}`;
      return r.version + 1;
    });
  },
  async del(path) {
    if (!DB_URL) { MEM.delete(path); return; }
    const s = await pg(); await s`delete from fnb_docs where path = ${path}`;
  },
  async ping() { if (!DB_URL) return true; const s = await pg(); await s`select 1`; return true; }
};
module.exports = {store, merge};
