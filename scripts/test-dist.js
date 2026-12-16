// 經銷商查詢：代碼登入、只看得到自己的訂單、看不到後台備註、代碼重新產生後舊登入失效
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const DB = { d01: { id: 1, code: 'd01', name: '暇滿齋', access_code: 'abcd2345', access_ver: 3, is_active: true },
             d02: { id: 2, code: 'd02', name: '阿婆', access_code: null, access_ver: 0, is_active: true } };
const attempts = []; let fetched = null; let photoQ = null;
const q = async (sql, p) => {
  if (/select code, name, access_ver from nianchai.distributors where access_code = \$1/.test(sql)) { const d = Object.values(DB).find(x => x.access_code === p[0] && x.is_active); return { rowCount: d ? 1 : 0, rows: d ? [d] : [] }; }
  if (/select id, code, name from nianchai.distributors where code = \$1 and is_active and access_code is not null and access_ver = \$2/.test(sql)) { const d = DB[p[0]]; const ok = d && d.is_active && d.access_code && d.access_ver === p[1]; return { rowCount: ok ? 1 : 0, rows: ok ? [d] : [] }; }
  if (/from nianchai.shipment_photos p join nianchai.orders o/.test(sql)) { photoQ = p; return p[0] === 5 && p[1] === 1 ? { rowCount: 1, rows: [{ mime: 'image/jpeg', data: Buffer.from('x') }] } : { rowCount: 0, rows: [] }; }
  if (/insert into nianchai.login_attempts/.test(sql)) { attempts.push(p); return { rowCount: 1 }; }
  if (/count\(\*\) from nianchai.login_attempts/.test(sql)) { const fails = attempts.filter(a => a[0] === p[0] && !a[1]).length; return { rows: [{ by_ip: fails, all_fail: fails }] }; }
  if (/update nianchai.distributors set access_code/.test(sql)) { const d = DB[p[0]]; if (!d) return { rowCount: 0 }; d.access_code = p[1] === undefined ? null : p[1]; d.access_ver++; return { rowCount: 1, rows: [{ code: d.code }] }; }
  throw new Error('unexpected sql ' + sql.slice(0, 80));
};
const dbPath = require.resolve('../lib/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: q }) } };
const aqPath = require.resolve('../lib/admin-query');
require.cache[aqPath] = { id: aqPath, filename: aqPath, loaded: true, exports: { fetchOrders: async (f) => { fetched = f; return [{ id: '9', order_no: 'N1', created_at: '2026-12-14T00:00:00Z', ship_method: '快遞宅配', orderer_name: '王', orderer_phone: '09', admin_note: '秘密', photos: ['5'], deleted_at: null, pay: 'unpaid', subtotal: 100, total: 100, shipping_fee: 0, items: [{ code: 'A01', name: '豆干', price: 99, qty: 1, line: 99 }] }]; } } };
const R = require('../api/d/[action].js'); const dist = require('../lib/dist'); const dc = require('../lib/handlers/admin/dist-code'); const auth = require('../lib/auth');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, send(b) { this.body = b; return this } });
const call = async (action, req) => { const r = mkRes(); await R({ query: { action, ...(req.query || {}) }, headers: req.headers || {}, method: req.method || 'GET', body: req.body }, r); return r; };
const cookieOf = r => (String(r.headers['Set-Cookie'] || '').match(/nc_dist=([^;]*)/) || [])[1];
(async () => {
  // 未登入
  assert.strictEqual((await call('data', {})).code, 401);
  assert.strictEqual((await call('nope', {})).code, 404);
  // 代碼格式寬鬆（大小寫、連字號），錯的代碼 401
  let r = await call('login', { method: 'POST', body: { code: 'zzzz-zzzz' }, headers: { 'x-real-ip': '1.1.1.1' } }); assert.strictEqual(r.code, 401);
  r = await call('login', { method: 'POST', body: { code: ' ABCD-2345 ' }, headers: { 'x-real-ip': '1.1.1.2' } }); assert.strictEqual(r.code, 200); assert.strictEqual(r.body.code, 'd01');
  const tok = cookieOf(r); assert.ok(tok && tok.startsWith('d01.3.'));
  assert.ok(attempts.every(a => a[0].startsWith('dist:')));
  // 有效登入：只查自己的；客戶端給的 d 參數無效；看不到後台備註與照片
  r = await call('data', { headers: { cookie: 'nc_dist=' + tok }, query: { d: 'd02', s: 'picked', p: 'x', w: "2027-01-18' or 1=1" } });
  assert.strictEqual(r.code, 200); assert.strictEqual(fetched.d, 'd01'); assert.strictEqual(fetched.s, 'picked'); assert.strictEqual(fetched.p, ''); assert.strictEqual(fetched.w, '');
  assert.ok(!('admin_note' in r.body.orders[0]) && !('deleted_at' in r.body.orders[0])); assert.deepStrictEqual(r.body.orders[0].photos, ['5']);
  // 照片：只能拿自己經銷商、未刪除訂單的照片
  r = await call('photo', { headers: { cookie: 'nc_dist=' + tok }, query: { id: '5' } }); assert.strictEqual(r.code, 200); assert.deepStrictEqual(photoQ, ['5', 1].map((v, i) => i ? v : 5));
  r = await call('photo', { headers: { cookie: 'nc_dist=' + tok }, query: { id: '6' } }); assert.strictEqual(r.code, 404);
  r = await call('photo', { headers: { cookie: 'nc_dist=' + tok }, query: { id: 'x' } }); assert.strictEqual(r.code, 400);
  assert.strictEqual((await call('photo', { query: { id: '5' } })).code, 401);
  r = await call('data', { headers: { cookie: 'nc_dist=' + tok } }); assert.deepStrictEqual(Object.keys(r.body.orders[0].items[0]).sort(), ['line', 'name', 'price', 'qty']);
  // 竄改 token（改成別家）→ 401
  const forged = tok.replace(/^d01/, 'd02'); assert.strictEqual((await call('data', { headers: { cookie: 'nc_dist=' + forged } })).code, 401);
  // 後台 cookie 不能當經銷商
  assert.strictEqual((await call('data', { headers: { cookie: 'nc_dist=' + auth.makeToken('admin') } })).code, 401);
  // 匯出
  r = await call('export', { headers: { cookie: 'nc_dist=' + tok } }); assert.strictEqual(r.code, 200); assert.match(r.headers['Content-Type'], /spreadsheetml/);
  // 後台重新產生代碼 → 舊登入失效
  const ck = { cookie: 'nc_admin=' + auth.makeToken('admin') };
  let a = mkRes(); await dc({ method: 'POST', headers: {}, body: { code: 'd01', action: 'new' } }, a); assert.strictEqual(a.code, 401);
  a = mkRes(); await dc({ method: 'POST', headers: ck, body: { code: 'd01', action: 'new' } }, a); assert.strictEqual(a.code, 200); assert.match(a.body.accessCode, /^[a-z0-9]{4}-[a-z0-9]{4}$/);
  assert.strictEqual((await call('data', { headers: { cookie: 'nc_dist=' + tok } })).code, 401, '重新產生後舊登入失效');
  // 停用 → 該代碼不能登入
  const old = DB.d01.access_code;
  a = mkRes(); await dc({ method: 'POST', headers: ck, body: { code: 'd01', action: 'clear' } }, a); assert.strictEqual(a.body.accessCode, null); assert.strictEqual(DB.d01.access_code, null);
  r = await call('login', { method: 'POST', body: { code: old }, headers: { 'x-real-ip': '1.1.1.3' } }); assert.strictEqual(r.code, 401);
  a = mkRes(); await dc({ method: 'POST', headers: ck, body: { code: 'x; drop', action: 'new' } }, a); assert.strictEqual(a.code, 400);
  // 錯 5 次鎖 15 分鐘
  for (let i = 0; i < 5; i++) await call('login', { method: 'POST', body: { code: 'wrongwrong' }, headers: { 'x-real-ip': '9.9.9.9' } });
  assert.strictEqual((await call('login', { method: 'POST', body: { code: 'wrongwrong' }, headers: { 'x-real-ip': '9.9.9.9' } })).code, 429);
  // 產生的代碼不含易混淆字元
  for (let i = 0; i < 200; i++) assert.match(dist.genCode(), /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/);
  console.log('ok - 經銷商查詢');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
