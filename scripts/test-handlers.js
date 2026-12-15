// 以假資料測試 API 處理器與 Excel 匯出（不連資料庫）
const assert = require('assert'), path = require('path');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const dbPath = require.resolve('../lib/db'), aqPath = require.resolve('../lib/admin-query');

const calls = [];
const fakeClient = {
  query: async (sql, p) => { calls.push([sql.trim().split(/\s+/)[0], p]);
    if (/by_phone/.test(sql)) return { rows: [{ by_phone: 0, all_recent: 0 }] };
    if (/from nianchai.distributors where code/.test(sql)) { const m = { d03: { id: 3, discount: null }, d05: { id: 5, discount: 88 } }[p[0]]; return { rowCount: m ? 1 : 0, rows: m ? [m] : [] }; }
    if (/insert into nianchai.orders/.test(sql)) return { rows: [{ id: 1, order_no: 'N1209-0001' }] };
    return { rows: [], rowCount: 0 };
  },
  release() {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ connect: async () => fakeClient,
  query: async (sql) => /date_start/.test(sql) ? { rows: [{ key: 'date_start', value: '2027-01-18' }, { key: 'date_end', value: '2027-01-27' }] } : { rows: [] } }) } };

const mkRes = () => { const r = { headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, send(b) { this.body = b; return this } }; return r; };
const order = require('../api/order');
const body = (o = {}) => ({ d: 'd03', ship: '快遞宅配', name: '王', phone: '0912345678', same: true, zip: '300', addr: '新竹', rdate: '2027-01-20', items: [{ id: 'S1', qty: 1 }], ...o });

(async () => {
  let r = mkRes(); await order({ method: 'GET' }, r); assert.strictEqual(r.code, 405);
  r = mkRes(); await order({ method: 'POST', body: body({ items: [] }) }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await order({ method: 'POST', body: body({ website: 'bot' }) }, r); assert.strictEqual(r.code, 200); assert.strictEqual(calls.length, 0, '機器人不應寫入');
  r = mkRes(); await order({ method: 'POST', body: body() }, r);
  assert.strictEqual(r.code, 200); assert.strictEqual(r.body.total, 2100); assert.strictEqual(r.body.orderNo, 'N1209-0001');
  r = mkRes(); await order({ method: 'POST', body: body({ rdate: '2027-02-01' }) }, r); assert.strictEqual(r.code, 400, '區間外日期要擋');
  const ins = calls.find(c => c[0] === 'insert' && Array.isArray(c[1]) && c[1].length === 21); assert.strictEqual(ins[1][0], 3, 'd03 應對到 distributor_id=3');
  calls.length = 0;
  r = mkRes(); await order({ method: 'POST', body: body({ d: 'd99' }) }, r);
  assert.strictEqual(r.code, 200); assert.strictEqual(calls.find(c => c[0] === 'insert' && c[1] && c[1].length === 21)[1][0], null, '無效代碼歸直接下單');
  r = mkRes(); await order({ method: 'POST', body: body({ d: "d01'; drop table x;--" }) }, r);
  assert.strictEqual(r.code, 200); // 非法代碼字串被忽略
  // 經銷商折扣：d05 打 88 折，記在訂單上
  calls.length = 0;
  r = mkRes(); await order({ method: 'POST', body: body({ d: 'd05', items: [{ id: 'S1', qty: 1 }, { id: 'S3', qty: 1 }] }) }, r);
  assert.strictEqual(r.code, 200); assert.strictEqual(r.body.discount, 88); assert.strictEqual(r.body.discountAmount, 456);
  assert.strictEqual(r.body.fee, 0); assert.strictEqual(r.body.total, 3344);
  let ins2 = calls.find(c => c[0] === 'insert' && c[1] && c[1].length === 21)[1];
  assert.deepStrictEqual(ins2.slice(16), [3800, 0, 3344, 88, 456], '訂單存原價小計、運費、折後總計、折扣與折扣金額');
  // 折後落到 1800 以下 → 收運費
  r = mkRes(); await order({ method: 'POST', body: body({ d: 'd05', items: [{ id: 'S3', qty: 1 }, { id: 'A01', qty: 1 }, { id: 'A07', qty: 1 }] }) }, r);
  assert.strictEqual(r.body.discountAmount, 228); assert.strictEqual(r.body.fee, 225); assert.strictEqual(r.body.total, 1895);
  // 打折反而比較貴（原價 1801~1874）→ 以不打折為準
  r = mkRes(); await order({ method: 'POST', body: body({ d: 'd05', items: [{ id: 'S3', qty: 1 }, { id: 'A05', qty: 1 }] }) }, r);
  assert.strictEqual(r.body.discount, null); assert.strictEqual(r.body.discountAmount, 0); assert.strictEqual(r.body.total, 1840);
  console.log('ok - order API');

  // Excel 匯出
  const orders = [{ order_no: 'N1209-0001', created_at: new Date().toISOString(), distributor_code: 'd03', ship_method: '快遞宅配',
    orderer_name: '王', orderer_phone: '0912345678', orderer_email: null, receiver_name: '王', receiver_phone: '0912345678', want_date: null,
    zip: '300', address: '新竹', store1_name: null, store2_name: null, note: null, subtotal: 2100, shipping_fee: 0, total: 2100,
    items: [{ code: 'S1', name: '福氣圓滿', price: 2100, qty: 1, line: 2100 }] }];
  const real = require('../lib/admin-query');
  require.cache[aqPath].exports = { fetchOrders: async () => orders, fetchByDistributor: async () => [{ code: 'd03', orders: 1, subtotal: 2100, amount: 2100 }, { code: null, orders: 0, subtotal: 0, amount: 0 }], fetchByDate: async () => [{ date: '2027-01-20', orders: 1, new: 1, picked: 0, shipped: 0, qty: 1, amount: 2100 }, { date: null, orders: 2, new: 0, picked: 1, shipped: 1, qty: 3, amount: 300 }], itemTotals: real.itemTotals };
  const auth = require('../lib/auth'); const exp = require('../lib/handlers/admin/export');
  r = mkRes(); await exp({ headers: {}, query: {} }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await exp({ headers: { cookie: 'nc_admin=' + auth.makeToken() }, query: { d: 'd03' } }, r);
  assert.strictEqual(r.code, 200); assert.ok(/spreadsheetml/.test(r.headers['Content-Type']));
  const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.body);
  assert.deepStrictEqual(wb.worksheets.map(w => w.name), ['訂單', '商品明細', '商品彙總', '經銷商統計', '各日期統計']);
  assert.strictEqual(wb.getWorksheet('各日期統計').getRow(3).getCell(1).value, '未指定');
  assert.strictEqual(wb.getWorksheet('訂單').getRow(2).getCell(3).value, 'd03'); assert.strictEqual(wb.getWorksheet('訂單').getRow(1).getCell(4).value, '經銷商名稱');
  assert.strictEqual(wb.getWorksheet('經銷商統計').getRow(4).getCell(1).value, '合計'); assert.ok(wb.getWorksheet('訂單').getRow(1).values.includes('出貨時間')); assert.strictEqual(wb.getWorksheet('訂單').getRow(2).getCell(wb.getWorksheet('訂單').getRow(1).values.indexOf('狀態')).value, '訂單成立');
  console.log('ok - Excel 匯出（5 個工作表）', decodeURIComponent(r.headers['Content-Disposition']).slice(0, 80));

  // 後台 API 未登入一律 401
  for (const f of ['data']) { r = mkRes(); await require('../lib/handlers/admin/' + f)({ headers: {}, query: {} }, r); assert.strictEqual(r.code, 401); }
  // 登入：以假 DB 控制失敗次數
  let fails = 0; const logged = [];
  require.cache[dbPath].exports = { getPool: () => ({ query: async (sql, p) => {
    if (/by_ip/.test(sql)) return { rows: [{ by_ip: fails, all_fail: fails }] };
    if (/insert into nianchai.login_attempts/.test(sql)) { logged.push(p); if (!p[1]) fails++; return { rows: [] }; }
    return { rows: [] }; } }) };
  delete require.cache[require.resolve('../lib/handlers/admin/login')];
  const login = require('../lib/handlers/admin/login');
  const H = { 'x-real-ip': '1.2.3.4' };
  r = mkRes(); await login({ method: 'POST', headers: H, body: { password: 'wrong' } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await login({ method: 'POST', headers: H, body: { password: 'x'.repeat(20) } }, r); assert.strictEqual(r.code, 200); assert.ok(/HttpOnly/.test(r.headers['Set-Cookie']));
  fails = 5;
  r = mkRes(); await login({ method: 'POST', headers: H, body: { password: 'x'.repeat(20) } }, r); assert.strictEqual(r.code, 429, '錯 5 次後連正確密碼也要擋');
  assert.strictEqual(logged[0][0], '1.2.3.4');
  console.log('ok - 後台驗證');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

