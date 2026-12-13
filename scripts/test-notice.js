// 說明文字：API 與儲存規則（假資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const dbPath = require.resolve('../lib/db');
const state = { def: '預設', d: { d01: null, d02: '二號自訂' } }; const q = [];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: async (sql, p) => {
  q.push([sql, p]);
  if (/coalesce/.test(sql)) { const c = p[0]; const own = c && state.d[c]; return { rows: [{ text: own != null ? own : state.def }] }; }
  if (/select code, notice/.test(sql)) return { rows: Object.entries(state.d).map(([code, notice]) => ({ code, notice })) };
  if (/select value from nianchai.settings/.test(sql)) return { rows: [{ value: state.def }] };
  if (/update nianchai.settings/.test(sql)) { state.def = p[0]; return { rowCount: 1 }; }
  if (/update nianchai.distributors/.test(sql)) { if (!(p[1] in state.d)) return { rowCount: 0 }; state.d[p[1]] = p[0]; return { rowCount: 1 }; }
  return { rows: [] }; } }) } };
const { getNotice, saveNotice } = require('../lib/notice');
const pub = require('../api/notice'); const adm = require('../lib/handlers/admin/notices'); const auth = require('../lib/auth');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const ck = { cookie: 'nc_admin=' + auth.makeToken() };
(async () => {
  assert.strictEqual(await getNotice('d01'), '預設');
  assert.strictEqual(await getNotice('d02'), '二號自訂');
  assert.strictEqual(await getNotice(''), '預設');
  assert.strictEqual(await getNotice("d01' or 1=1"), '預設'); assert.strictEqual(q[q.length - 1][1][0], null, '非法代碼不進 SQL');
  let r = mkRes(); await pub({ method: 'GET', query: { d: 'd02' } }, r); assert.strictEqual(r.body.text, '二號自訂'); assert.ok(/s-maxage/.test(r.headers['Cache-Control']));
  r = mkRes(); await adm({ method: 'GET', headers: {} }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await adm({ method: 'POST', headers: {}, body: { target: 'default', text: 'x' } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await adm({ method: 'POST', headers: ck, body: { target: 'd01', text: '一號新說明\r\n第二行' } }, r); assert.strictEqual(r.code, 200); assert.strictEqual(state.d.d01, '一號新說明\n第二行');
  r = mkRes(); await adm({ method: 'POST', headers: ck, body: { target: 'd02', text: null } }, r); assert.strictEqual(r.code, 200); assert.strictEqual(state.d.d02, null);
  r = mkRes(); await adm({ method: 'POST', headers: ck, body: { target: 'default', text: '  ' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await adm({ method: 'POST', headers: ck, body: { target: 'default', text: 'z'.repeat(1001) } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await adm({ method: 'POST', headers: ck, body: { target: 'd99', text: 'x' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await adm({ method: 'POST', headers: ck, body: { target: 'default', text: '新預設' } }, r); assert.strictEqual(r.code, 200); assert.strictEqual(state.def, '新預設');
  r = mkRes(); await adm({ method: 'GET', headers: ck }, r); assert.strictEqual(r.body.default, '新預設');
  console.log('ok - 說明文字');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
