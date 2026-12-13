// 後台修改希望日期 API（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const dbPath = require.resolve('../lib/db'); let last = null;
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: async (sql, p) => {
  if (/set want_date/.test(sql)) { last = p; return p[0] === 11 ? { rowCount: 1, rows: [{ order_no: 'N1213-0011' }] } : { rowCount: 0, rows: [] }; }
  return { rows: [] }; } }) } };
const h = require('../lib/handlers/admin/want-date'); const auth = require('../lib/auth');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const ck = { cookie: 'nc_admin=' + auth.makeToken() };
(async () => {
  let r = mkRes(); await h({ method: 'POST', headers: {}, body: { id: 11, date: '2027-01-26' } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 11, date: '2027-02-30' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 11, date: "2027-01-26'; drop" } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 11, date: '2027-01-26' } }, r); assert.strictEqual(r.code, 200); assert.deepStrictEqual(last, [11, '2027-01-26']);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 99, date: '2027-01-20' } }, r); assert.strictEqual(r.code, 409);
  console.log('ok - 修改希望日期');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
