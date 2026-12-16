const { getPool } = require('../../db');
const { clientIp, lockedOut } = require('../../login');
const { normalize, makeToken, setCookie } = require('../../dist');

// POST { code: '查詢代碼' }：經銷商登入（錯太多次會鎖 15 分鐘，紀錄以 "dist:" 前綴與後台分開計算）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const db = getPool();
  const ip = 'dist:' + clientIp(req);
  if (await lockedOut(db, ip)) return res.status(429).json({ error: '代碼錯誤次數過多，請 15 分鐘後再試。' });
  const c = normalize(req.body && req.body.code);
  await new Promise(r => setTimeout(r, 800));
  const r = c.length === 8
    ? await db.query('select code, name, access_ver from nianchai.distributors where access_code = $1 and is_active', [c])
    : { rowCount: 0 };
  await db.query('insert into nianchai.login_attempts (ip, ok) values ($1, $2)', [ip, !!r.rowCount]);
  if (!r.rowCount) return res.status(401).json({ error: '查詢代碼不正確，請向歡喜心集確認' });
  const d = r.rows[0];
  setCookie(res, makeToken(d.code, d.access_ver));
  res.status(200).json({ ok: true, code: d.code, name: d.name });
};
