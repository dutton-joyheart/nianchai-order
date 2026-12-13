// 訂單狀態（後台）：status API 與篩選（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40); process.env.SHIP_PASSWORD = 'z'.repeat(12);
const dbPath = require.resolve('../lib/db'); const q = [];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: async (sql, p) => {
  q.push([sql, p]);
  if (/^\s*update nianchai.orders set/.test(sql)) return p[0] === 5 ? { rowCount: 1, rows: [{ order_no: 'N1213-0005' }] } : { rowCount: 0, rows: [] };
  return { rows: [] }; } }) } };
const st = require('../lib/handlers/admin/status'); const legacy = require('../lib/handlers/admin/complete'); const auth = require('../lib/auth');
const { fetchOrders } = require('../lib/admin-query');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const admin = { cookie: 'nc_admin=' + auth.makeToken('admin') }, ship = { cookie: 'nc_ship=' + auth.makeToken('ship') };
(async () => {
  let r = mkRes(); await st({ method: 'POST', headers: {}, body: { id: 5, status: 'shipped' } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await st({ method: 'POST', headers: ship, body: { id: 5, status: 'shipped' } }, r); assert.strictEqual(r.code, 401, '出貨身分不能用後台改狀態');
  r = mkRes(); await st({ method: 'POST', headers: admin, body: { id: 5, status: 'done' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await st({ method: 'POST', headers: admin, body: { id: 5, status: 'toString' } }, r); assert.strictEqual(r.code, 400);
  for (const [s, re] of [['new', /picked_at = null, shipped_at = null/], ['picked', /picked_at = coalesce\(picked_at, now\(\)\), shipped_at = null/], ['shipped', /shipped_at = coalesce\(shipped_at, now\(\)\)/]]) {
    q.length = 0; r = mkRes(); await st({ method: 'POST', headers: admin, body: { id: 5, status: s } }, r);
    assert.strictEqual(r.code, 200, s); assert.ok(re.test(q[0][0]), s); assert.ok(/deleted_at is null/.test(q[0][0]));
  }
  r = mkRes(); await st({ method: 'POST', headers: admin, body: { id: 9, status: 'new' } }, r); assert.strictEqual(r.code, 409);
  q.length = 0; r = mkRes(); await legacy({ method: 'POST', headers: admin, body: { id: 5, done: true } }, r); assert.strictEqual(r.code, 200); assert.ok(/shipped_at = coalesce/.test(q[0][0]), '舊介面 done=true → 已出貨');
  const where = async s => { q.length = 0; await fetchOrders({ s }); return q[0][0]; };
  assert.ok(/picked_at is null and o.shipped_at is null/.test(await where('new')));
  assert.ok(/picked_at is not null and o.shipped_at is null/.test(await where('picked')));
  assert.ok(/o.shipped_at is not null/.test(await where('shipped')));
  assert.ok(!/o\.shipped_at is/.test((await where("shipped' or 1=1")).split('where')[1].split('order by')[0]));
  console.log('ok - 訂單狀態（後台）');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
