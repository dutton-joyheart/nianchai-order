// 完成標記 API 與篩選（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const dbPath = require.resolve('../lib/db'); const q = [];
let row = { done: false, deleted: false };
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: async (sql, p) => {
  q.push(sql);
  if (/update nianchai.orders set completed_at/.test(sql)) {
    const wantDone = /completed_at = now\(\)/.test(sql);
    if (p[0] !== 5 || row.deleted || row.done === wantDone) return { rowCount: 0, rows: [] };
    row.done = wantDone; return { rowCount: 1, rows: [{ order_no: 'N1212-0005' }] };
  }
  return { rows: [] }; } }) } };
const h = require('../api/admin/complete'); const auth = require('../lib/auth'); const { fetchOrders } = require('../lib/admin-query');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const ck = { cookie: 'nc_admin=' + auth.makeToken() };
(async () => {
  let r = mkRes(); await h({ method: 'POST', headers: {}, body: { id: 5, done: true } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 'x', done: true } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 5, done: true } }, r); assert.strictEqual(r.code, 200); assert.ok(row.done);
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 5, done: true } }, r); assert.strictEqual(r.code, 409, '重複標示要回 409');
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 5, done: false } }, r); assert.strictEqual(r.code, 200); assert.ok(!row.done);
  row.deleted = true;
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { id: 5, done: true } }, r); assert.strictEqual(r.code, 409, '已刪除不可標示');
  q.length = 0; await fetchOrders({ s: 'open' }); assert.ok(/completed_at is null/.test(q[0]));
  q.length = 0; await fetchOrders({ s: 'done' }); assert.ok(/completed_at is not null/.test(q[0]));
  q.length = 0; await fetchOrders({ s: "done' or 1=1" }); assert.ok(!/o\.completed_at is/.test(q[0].split('where')[1].split('order by')[0]), '非法值不加條件');
  console.log('ok - 完成標記與篩選');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
