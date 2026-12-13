// 刪除／復原 API（假資料，不連資料庫）
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const aq = require.resolve('../lib/admin-query');
let last;
require.cache[aq] = { id: aq, filename: aq, loaded: true, exports: { setDeleted: async (id, del) => { last = [id, del]; return id === 7 ? 'N1210-0007' : null; } } };
const del = require('../lib/handlers/admin/delete'); const auth = require('../lib/auth');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } });
const ck = { cookie: 'nc_admin=' + auth.makeToken() };
(async () => {
  let r = mkRes(); await del({ method: 'POST', headers: {}, body: { id: 7 } }, r); assert.strictEqual(r.code, 401);
  r = mkRes(); await del({ method: 'GET', headers: ck, body: {} }, r); assert.strictEqual(r.code, 405);
  r = mkRes(); await del({ method: 'POST', headers: ck, body: { id: 'x' } }, r); assert.strictEqual(r.code, 400);
  r = mkRes(); await del({ method: 'POST', headers: ck, body: { id: 7 } }, r); assert.strictEqual(r.code, 200); assert.deepStrictEqual(last, [7, true]);
  r = mkRes(); await del({ method: 'POST', headers: ck, body: { id: 7, restore: true } }, r); assert.strictEqual(r.code, 200); assert.deepStrictEqual(last, [7, false]);
  r = mkRes(); await del({ method: 'POST', headers: ck, body: { id: 8 } }, r); assert.strictEqual(r.code, 404);
  console.log('ok - 刪除／復原 API');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
