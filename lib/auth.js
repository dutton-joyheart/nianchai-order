const crypto = require('crypto');

// 兩種登入身分：admin（後台，曉韻）與 ship（出貨人員，只能查單、改撿貨/出貨、拍照）
const ROLES = {
  admin: { cookie: 'nc_admin', ttl: 12 * 3600, env: 'ADMIN_PASSWORD' },
  ship: { cookie: 'nc_ship', ttl: 7 * 24 * 3600, env: 'SHIP_PASSWORD' },
};

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET 未設定或太短');
  return s;
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('hex');
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// 密碼是否已設定（出貨密碼可能還沒設）
function passwordConfigured(role = 'admin') {
  const pw = process.env[ROLES[role].env];
  return !!pw && pw.length >= 8;
}

function checkPassword(input, role = 'admin') {
  const pw = process.env[ROLES[role].env];
  if (!pw || pw.length < 8) throw new Error(`${ROLES[role].env} 未設定或太短`);
  return safeEqual(input || '', pw);
}

// token = role.exp.sig（簽章涵蓋 role，出貨的 cookie 無法冒充後台）
function makeToken(role = 'admin') {
  const exp = Math.floor(Date.now() / 1000) + ROLES[role].ttl;
  const p = `${role}.${exp}`;
  return `${p}.${sign(p)}`;
}

function parseCookies(req) {
  const out = {};
  ((req.headers && req.headers.cookie) || '').split(';').forEach(kv => {
    const i = kv.indexOf('=');
    if (i > 0) out[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  });
  return out;
}

function isAuthed(req, role = 'admin') {
  const t = parseCookies(req)[ROLES[role].cookie];
  if (!t) return false;
  const parts = t.split('.');
  if (parts.length !== 3) return false;
  const [r, exp, sig] = parts;
  if (r !== role) return false;
  if (!safeEqual(sig, sign(`${r}.${exp}`))) return false;
  return Number(exp) > Math.floor(Date.now() / 1000);
}

function setCookie(res, token, role = 'admin') {
  const { cookie, ttl } = ROLES[role];
  res.setHeader('Set-Cookie', `${cookie}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${ttl}`);
}
function clearCookie(res, role = 'admin') {
  res.setHeader('Set-Cookie', `${ROLES[role].cookie}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);
}

// 後台 API：只接受 admin
function requireAdmin(req, res) {
  if (!isAuthed(req, 'admin')) { res.status(401).json({ error: '未登入' }); return false; }
  return true;
}
// 出貨 API：出貨人員或後台都可以
function requireShip(req, res) {
  if (!isAuthed(req, 'ship') && !isAuthed(req, 'admin')) { res.status(401).json({ error: '未登入' }); return false; }
  return true;
}

module.exports = { ROLES, passwordConfigured, checkPassword, makeToken, isAuthed, setCookie, clearCookie, requireAdmin, requireShip };
