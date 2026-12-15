// 付款狀態 API 與月結設定（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const dbPath = require.resolve('../lib/db'); const log = [];
const q = async (sql, p) => {
  log.push({ sql, p });
  if (/set admin_note/.test(sql)) return { rowCount: 1, rows: [{ order_no: 'N' + p[0] }] };
  if (/update nianchai\.orders set/.test(sql)) return { rowCount: p[0].filter(i => i < 90).length, rows: p[0].filter(i => i < 90).map(i => ({ order_no: 'N' + i })) };
  return { rows: [], rowCount: 1 };
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: q, connect: async () => ({ query: q, release() {} }) }) } };
const h = require('../lib/handlers/admin/paid'); const nh = require('../lib/handlers/admin/note'); const dh = require('../lib/handlers/admin/distributors');
const aq = require('../lib/admin-query'); const auth = require('../lib/auth');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const ck = { cookie: 'nc_admin=' + auth.makeToken() };
const last = () => log[log.length - 1];
(async () => {
  let r = mkRes(); await h({ method: 'POST', headers: {}, body: { ids: [1], paid: true } }, r); assert.strictEqual(r.code, 401);
  for (const body of [{ ids: [], paid: true }, { ids: ['x'], paid: true }, { ids: [1], paid: 'yes' }, { ids: [1] }, { ids: [1], note: 'x'.repeat(101) }, { ids: Array(501).fill(1), paid: true }]) {
    r = mkRes(); await h({ method: 'POST', headers: ck, body }, r); assert.strictEqual(r.code, 400, JSON.stringify(body).slice(0, 60));
  }
  // 批次標記已付款：保留原付款時間、不動備註
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { ids: ['14', 17, 17], paid: true } }, r);
  assert.strictEqual(r.code, 200); assert.strictEqual(r.body.updated, 2);
  assert.match(last().sql, /paid_at = coalesce\(paid_at, now\(\)\)/); assert.doesNotMatch(last().sql, /pay_note/);
  assert.deepStrictEqual(last().p, [[14, 17]]); assert.match(last().sql, /deleted_at is null/);
  // 改回未付款＋備註
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { ids: [14], paid: false, note: '  匯款末五碼 12345 ' } }, r);
  assert.strictEqual(r.code, 200); assert.match(last().sql, /paid_at = null, pay_note = \$2/); assert.deepStrictEqual(last().p, [[14], '匯款末五碼 12345']);
  // 只改備註；空字串 = 清除
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { ids: [14], note: '' } }, r);
  assert.strictEqual(r.code, 200); assert.doesNotMatch(last().sql, /paid_at/); assert.deepStrictEqual(last().p, [[14], null]);
  // 找不到（已刪除）
  r = mkRes(); await h({ method: 'POST', headers: ck, body: { ids: [95], paid: true } }, r); assert.strictEqual(r.code, 409);
  // 篩選：付款狀態用固定字串，不吃使用者輸入
  log.length = 0; await aq.fetchOrders({ p: 'unpaid' }); assert.match(log[0].sql, /= 'unpaid'/);
  log.length = 0; await aq.fetchOrders({ p: "x' or 1=1" }); assert.doesNotMatch(log[0].sql, /1=1/);
  // 月結設定
  r = mkRes(); await dh({ method: 'POST', headers: ck, body: { monthly: { d01: true, d02: false } } }, r); assert.strictEqual(r.code, 200);
  assert.ok(log.some(x => /set monthly = \$1/.test(x.sql) && x.p[0] === true && x.p[1] === 'd01'));
  r = mkRes(); await dh({ method: 'POST', headers: ck, body: { monthly: { d01: 'yes' } } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await dh({ method: 'POST', headers: ck, body: { monthly: { 'x; drop': true } } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await dh({ method: 'POST', headers: ck, body: {} }, r); assert.strictEqual(r.code, 400);
  // 折扣設定
  r = mkRes(); await dh({ method: 'POST', headers: ck, body: { discounts: { d10: 88, d11: null } } }, r); assert.strictEqual(r.code, 200);
  assert.ok(log.some(x => /set discount = \$1/.test(x.sql) && x.p[0] === 88 && x.p[1] === 'd10'));
  assert.ok(log.some(x => /set discount = \$1/.test(x.sql) && x.p[0] === null && x.p[1] === 'd11'));
  for (const v of [8, 100, '88', 88.5, 49]) { r = mkRes(); await dh({ method: 'POST', headers: ck, body: { discounts: { d10: v } } }, r); assert.strictEqual(r.code, 400, String(v)); }
  // 後台備註
  r = mkRes(); await nh({ method: 'POST', headers: {}, body: { id: 14, note: 'x' } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await nh({ method: 'POST', headers: ck, body: { id: 14, note: 'x'.repeat(501) } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await nh({ method: 'POST', headers: ck, body: { id: 'a', note: 'x' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await nh({ method: 'POST', headers: ck, body: { id: '14', note: '  分兩箱寄  ' } }, r); assert.strictEqual(r.code, 200);
  assert.match(last().sql, /set admin_note = \$2 where id = \$1/); assert.deepStrictEqual(last().p, [14, '分兩箱寄']);
  r = mkRes(); await nh({ method: 'POST', headers: ck, body: { id: 14, note: '' } }, r); assert.deepStrictEqual(last().p, [14, null]);
  console.log('ok - 付款狀態與月結');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
