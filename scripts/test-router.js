// 路由：/api/admin/<action> 與 /api/ship/<action> 對應到正確的處理程式；未知動作 404
const assert = require('assert');
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40); process.env.SHIP_PASSWORD = 'z'.repeat(12);
const dbPath = require.resolve('../lib/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getPool: () => ({ query: async () => ({ rows: [] }) }) } };
const A = require('../api/a/[action].js'), S = require('../api/s/[action].js');
const fs = require('fs'), path = require('path'), vj = require('../vercel.json');
const mkRes = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, send(b) { this.body = b; return this } });
(async () => {
  // 每個後台動作未登入都是 401（代表有對應到處理程式）；未知動作 404
  for (const a of ['data', 'export', 'delete', 'complete', 'status', 'photo', 'notices', 'distributors', 'settings', 'want-date', 'paid', 'note', 'dist-code']) {
    const r = mkRes(); await A({ method: 'POST', headers: {}, query: { action: a, id: '1' }, body: {} }, r); assert.strictEqual(r.code, 401, a);
  }
  for (const a of ['order', 'act', 'photo']) { const r = mkRes(); await S({ method: 'POST', headers: {}, query: { action: a }, body: {} }, r); assert.strictEqual(r.code, 401, a); }
  let r = mkRes(); S({ headers: {}, query: { action: 'me' } }, r); assert.strictEqual(r.code, 401);
  for (const [R, a] of [[A, 'nope'], [A, '__proto__'], [A, 'constructor'], [S, 'toString'], [S, '']]) { r = mkRes(); await R({ headers: {}, query: { action: a } }, r); assert.strictEqual(r.code, 404, a); }
  // Vercel Hobby：函式數量 ≤ 12
  const count = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : e.name.endsWith('.js') ? 1 : 0), 0);
  const n = count(path.join(__dirname, '../api')); assert.ok(n <= 12, 'functions: ' + n);
  assert.ok(vj.rewrites.some(x => x.source === '/api/admin/:action' && x.destination === '/api/a/:action'));
  assert.ok(vj.rewrites.some(x => x.source === '/api/ship/:action' && x.destination === '/api/s/:action'));
  console.log('ok - 路由（函式數量 ' + n + '）');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
