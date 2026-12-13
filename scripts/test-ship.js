// 出貨 API：登入身分分離、查單、撿貨/出貨、照片（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40); process.env.SHIP_PASSWORD = 'shippass123';
const dbPath = require.resolve('../lib/db');
const O = { id: 7, order_no: 'N1213-0007', picked_at: null, shipped_at: null, deleted_at: null, photo_count: 0 };
let photos = 0; const logins = [];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: async (sql, p) => {
  if (/by_ip/.test(sql)) return { rows: [{ by_ip: logins.filter(x => x[0] === p[0] && !x[1]).length, all_fail: 0 }] };
  if (/insert into nianchai.login_attempts/.test(sql)) { logins.push(p); return { rows: [] }; }
  if (/from nianchai.orders o left join/.test(sql)) return { rows: p[0] === O.order_no ? [{ ...O, photo_count: photos }] : [] };
  if (/set picked_at = now\(\)/.test(sql)) { if (p[0] === O.order_no && !O.deleted_at && !O.picked_at && !O.shipped_at) { O.picked_at = 't1'; return { rowCount: 1 }; } return { rowCount: 0 }; }
  if (/shipped_at = now\(\)/.test(sql)) { if (p[0] === O.order_no && !O.deleted_at && !O.shipped_at) { O.picked_at = O.picked_at || 't2'; O.shipped_at = 't2'; return { rowCount: 1 }; } return { rowCount: 0 }; }
  if (/insert into nianchai.shipment_photos/.test(sql)) { if (p[0] === O.order_no && !O.deleted_at && photos < 5) { photos++; return { rowCount: 1, rows: [{ id: photos }] }; } return { rowCount: 0, rows: [] }; }
  return { rows: [] }; } }) } };
const auth = require('../lib/auth'); const { normalizeNo } = require('../lib/ship');
const login = require('../lib/handlers/ship/login'), me = require('../lib/handlers/ship/me'), order = require('../lib/handlers/ship/order'), act = require('../lib/handlers/ship/act'), photo = require('../lib/handlers/ship/photo');
const adminData = require('../lib/handlers/admin/data');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, send(b) { this.body = b; return this } });
const H = { 'x-real-ip': '9.9.9.9' };
(async () => {
  assert.strictEqual(normalizeNo(' n1213-0007 '), 'N1213-0007'); assert.strictEqual(normalizeNo('1213-0007'), 'N1213-0007');
  assert.strictEqual(normalizeNo('N12130007'), 'N1213-0007'); assert.strictEqual(normalizeNo("N1213-0007' or 1=1"), null);
  // 登入：錯誤密碼、正確密碼取得 nc_ship cookie（7 天）
  let r = mkRes(); await login({ method: 'POST', headers: H, body: { password: 'nope' } }, r); assert.strictEqual(r.code, 401);
  assert.strictEqual(logins[0][0], 'ship:9.9.9.9', '出貨登入紀錄與後台分開計算');
  r = mkRes(); await login({ method: 'POST', headers: H, body: { password: 'shippass123' } }, r); assert.strictEqual(r.code, 200);
  assert.ok(/^nc_ship=ship\.\d+\.[0-9a-f]+; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=604800$/.test(r.headers['Set-Cookie']));
  const ship = { cookie: r.headers['Set-Cookie'].split(';')[0] };
  // 出貨身分不能進後台；後台 token 換名字也不能冒充
  r = mkRes(); await adminData({ headers: ship, query: {} }, r); assert.strictEqual(r.code, 401, '出貨 cookie 不能讀後台');
  const forged = { cookie: 'nc_admin=' + ship.cookie.split('=')[1] };
  r = mkRes(); await adminData({ headers: forged, query: {} }, r); assert.strictEqual(r.code, 401, '出貨 token 改名成 nc_admin 也不行');
  r = mkRes(); me({ headers: ship }, r); assert.strictEqual(r.code, 200);
  r = mkRes(); me({ headers: {} }, r); assert.strictEqual(r.code, 401);
  // 未登入一律 401
  for (const h of [order, act, photo]) { r = mkRes(); await h({ method: h === order ? 'GET' : 'POST', headers: {}, query: { no: 'N1213-0007' }, body: { no: 'N1213-0007', action: 'pick' } }, r); assert.strictEqual(r.code, 401); }
  // 查單
  r = mkRes(); await order({ headers: ship, query: { no: '1213-0007' } }, r); assert.strictEqual(r.code, 200); assert.strictEqual(r.body.order.order_no, 'N1213-0007');
  r = mkRes(); await order({ headers: ship, query: { no: 'N9999-0001' } }, r); assert.strictEqual(r.code, 404);
  r = mkRes(); await order({ headers: ship, query: { no: 'abc' } }, r); assert.strictEqual(r.code, 400);
  // 撿貨兩次：第二次 changed=false
  r = mkRes(); await act({ method: 'POST', headers: ship, body: { no: 'N1213-0007', action: 'pick' } }, r); assert.strictEqual(r.body.changed, true);
  r = mkRes(); await act({ method: 'POST', headers: ship, body: { no: 'N1213-0007', action: 'pick' } }, r); assert.strictEqual(r.body.changed, false);
  r = mkRes(); await act({ method: 'POST', headers: ship, body: { no: 'N1213-0007', action: 'delete' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await act({ method: 'POST', headers: ship, body: { no: 'N1213-0007', action: 'ship' } }, r); assert.strictEqual(r.body.changed, true);
  r = mkRes(); await act({ method: 'POST', headers: ship, body: { no: 'N1213-0007', action: 'ship' } }, r); assert.strictEqual(r.body.changed, false, '重複出貨只記一次');
  // 照片：格式、大小、最多 5 張
  const img = 'data:image/jpeg;base64,' + Buffer.from('fakejpeg').toString('base64');
  r = mkRes(); await photo({ method: 'POST', headers: ship, body: { no: 'N1213-0007', image: 'data:text/html;base64,PGI+' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await photo({ method: 'POST', headers: ship, body: { no: 'N1213-0007', image: 'data:image/jpeg;base64,' + Buffer.alloc(1600000).toString('base64') } }, r); assert.strictEqual(r.code, 413);
  for (let i = 0; i < 5; i++) { r = mkRes(); await photo({ method: 'POST', headers: ship, body: { no: 'N1213-0007', image: img } }, r); assert.strictEqual(r.code, 200); }
  r = mkRes(); await photo({ method: 'POST', headers: ship, body: { no: 'N1213-0007', image: img } }, r); assert.strictEqual(r.code, 409); assert.ok(/最多 5 張/.test(r.body.error));
  // 已刪除的訂單：不能出貨、不能拍照
  O.deleted_at = 'x'; O.shipped_at = null; O.picked_at = null; photos = 0;
  r = mkRes(); await act({ method: 'POST', headers: ship, body: { no: 'N1213-0007', action: 'ship' } }, r); assert.strictEqual(r.body.changed, false);
  r = mkRes(); await photo({ method: 'POST', headers: ship, body: { no: 'N1213-0007', image: img } }, r); assert.strictEqual(r.code, 409);
  // 出貨密碼未設定
  delete process.env.SHIP_PASSWORD;
  r = mkRes(); await login({ method: 'POST', headers: H, body: { password: 'x' } }, r); assert.strictEqual(r.code, 503);
  console.log('ok - 出貨 API');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
