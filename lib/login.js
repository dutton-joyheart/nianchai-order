const { checkPassword, passwordConfigured, makeToken, setCookie, clearCookie } = require('./auth');
const { getPool } = require('./db');

const MAX_PER_IP = 5;       // 同一來源 15 分鐘內錯 5 次就鎖
const MAX_GLOBAL = 30;      // 全站 15 分鐘內錯 30 次就全部暫停（防分散攻擊）
const WINDOW = "interval '15 minutes'";

function clientIp(req) {
  const h = req.headers || {};
  const xf = String(h['x-forwarded-for'] || '').split(',')[0].trim();
  return (h['x-real-ip'] || xf || 'unknown').slice(0, 64);
}

// 登入處理（後台與出貨共用）；出貨的嘗試紀錄以 "ship:" 前綴區分，兩邊各自計算鎖定
function loginHandler(role) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!passwordConfigured(role)) return res.status(503).json({ error: role === 'ship' ? '出貨密碼尚未設定，請聯絡管理者' : '後台密碼尚未設定' });
    const ip = (role === 'admin' ? '' : role + ':') + clientIp(req);
    const db = getPool();

    if (await lockedOut(db, ip)) return res.status(429).json({ error: '密碼錯誤次數過多，請 15 分鐘後再試。' });

    const pw = req.body && typeof req.body.password === 'string' ? req.body.password : '';
    await new Promise(r => setTimeout(r, 800)); // 固定延遲，拖慢暴力嘗試
    const ok = checkPassword(pw, role);
    await db.query('insert into nianchai.login_attempts (ip, ok) values ($1, $2)', [ip, ok]);
    if (!ok) return res.status(401).json({ error: '密碼不正確' });
    setCookie(res, makeToken(role), role);
    res.status(200).json({ ok: true });
  };
}

// 是否鎖定：只計算該來源「最後一次成功登入之後」的失敗次數；另有全站上限（後台、出貨、經銷商查詢共用）
async function lockedOut(db, ip) {
    const c = await db.query(
      `select
         (select count(*) from nianchai.login_attempts a
           where a.ip = $1 and not a.ok and a.at > now() - ${WINDOW}
             and a.at > coalesce((select max(at) from nianchai.login_attempts where ip = $1 and ok), '-infinity'))::int as by_ip,
         (select count(*) from nianchai.login_attempts where not ok and at > now() - ${WINDOW})::int as all_fail`,
      [ip]);
    return c.rows[0].by_ip >= MAX_PER_IP || c.rows[0].all_fail >= MAX_GLOBAL;
}

function logoutHandler(role) {
  return (req, res) => { clearCookie(res, role); res.status(200).json({ ok: true }); };
}

module.exports = { loginHandler, logoutHandler, clientIp, lockedOut };
