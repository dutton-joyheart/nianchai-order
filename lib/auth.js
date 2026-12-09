const crypto = require('crypto');

const COOKIE = 'nc_admin';
const TTL_SEC = 12 * 3600;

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

function checkPassword(input) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 16) throw new Error('ADMIN_PASSWORD 未設定或太短');
  return safeEqual(input || '', pw);
}

function makeToken() {
  const exp = Math.floor(Date.now() / 1000) + TTL_SEC;
  const p = String(exp);
  return `${p}.${sign(p)}`;
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(kv => {
    const i = kv.indexOf('=');
    if (i > 0) out[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  });
  return out;
}

function isAuthed(req) {
  const t = parseCookies(req)[COOKIE];
  if (!t) return false;
  const [p, sig] = t.split('.');
  if (!p || !sig) return false;
  if (!safeEqual(sig, sign(p))) return false;
  return Number(p) > Math.floor(Date.now() / 1000);
}

function setCookie(res, token) {
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${TTL_SEC}`);
}
function clearCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);
}

// 後台 API 共用：未登入回 401
function requireAdmin(req, res) {
  if (!isAuthed(req)) {
    res.status(401).json({ error: '未登入' });
    return false;
  }
  return true;
}

module.exports = { checkPassword, makeToken, isAuthed, setCookie, clearCookie, requireAdmin };
