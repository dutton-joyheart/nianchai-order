// 經銷商名稱 API（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const dbPath = require.resolve('../lib/db');
const names = { d01: null, d02: null }; const tx = [];
const client = { query: async (sql, p) => { tx.push(sql.trim().split(/\s/)[0]);
  if (/update nianchai.distributors set name/.test(sql)) names[p[1]] = p[0]; return { rows: [] }; }, release() {} };
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ connect: async () => client,
  query: async () => ({ rows: Object.entries(names).map(([code, name]) => ({ code, name, is_active: true })) }) }) } };
const h = require('../lib/handlers/admin/distributors'); const auth = require('../lib/auth');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const ck = { cookie: 'nc_admin=' + auth.makeToken() };
(async () => {
  let r = mkRes(); await h({ method: 'GET', headers: {} }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { names: { d01: '  王記商行 ', d02: '' } } }, r); assert.strictEqual(r.code, 200);
  assert.strictEqual(names.d01, '王記商行'); assert.strictEqual(names.d02, null);
  assert.deepStrictEqual([tx[0], tx[tx.length - 1]], ['begin', 'commit']);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { names: { 'x1': 'a' } } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { names: { d01: 'z'.repeat(51) } } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { names: ['d01'] } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await h({ method: 'GET', headers: ck }, r); assert.strictEqual(r.body.distributors[0].name, '王記商行');
  console.log('ok - 經銷商名稱');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
