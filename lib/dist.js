// 經銷商查詢：曉韻在後台替經銷商產生查詢代碼，經銷商輸入代碼後只能「看」自己那家的訂單（含匯出 Excel）
const crypto = require('crypto');
const { getPool } = require('./db');

const COOKIE = 'nc_dist';
const TTL = 30 * 24 * 3600;                 // 登入維持 30 天
const ALPH = 'abcdefghjkmnpqrstuvwxyz23456789'; // 去掉容易看錯的 i l o 0 1

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET 未設定或太短');
  return s;
}
const sign = p => crypto.createHmac('sha256', secret()).update('dist|' + p).digest('hex');
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function genCode() { let s = ''; for (let i = 0; i < 8; i++) s += ALPH[crypto.randomInt(ALPH.length)]; return s; }
// 使用者輸入：不分大小寫，可含 - 或空白
const normalize = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pretty = c => c ? `${c.slice(0, 4)}-${c.slice(4)}` : null;

// token = 經銷商代碼.版本.到期.簽章；重新產生代碼時版本 +1，舊登入立即失效
function makeToken(code, ver) {
  const exp = Math.floor(Date.now() / 1000) + TTL;
  const p = `${code}.${ver}.${exp}`;
  return `${p}.${sign(p)}`;
}
function readToken(req) {
  const m = String((req.headers && req.headers.cookie) || '').match(/(?:^|;\s*)nc_dist=([^;]+)/);
  if (!m) return null;
  const parts = m[1].split('.');
  if (parts.length !== 4) return null;
  const [code, ver, exp, sig] = parts;
  if (!/^d[0-9]{2,3}$/.test(code) || !/^\d+$/.test(ver)) return null;
  if (!safeEqual(sig, sign(`${code}.${ver}.${exp}`))) return null;
  if (!(Number(exp) > Math.floor(Date.now() / 1000))) return null;
  return { code, ver: Number(ver) };
}
const setCookie = (res, t) => res.setHeader('Set-Cookie', `${COOKIE}=${t}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${TTL}`);
const clearCookie = res => res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);

// 確認登入仍有效：經銷商仍啟用、仍有代碼、版本相符（代碼被重新產生或停用就失效）
async function requireDist(req, res) {
  const t = readToken(req);
  if (t) {
    const r = await getPool().query(
      'select id, code, name from nianchai.distributors where code = $1 and is_active and access_code is not null and access_ver = $2', [t.code, t.ver]);
    if (r.rowCount) return r.rows[0];
  }
  clearCookie(res);
  res.status(401).json({ error: '請輸入查詢代碼' });
  return null;
}

// 後台：產生／重新產生／停用某經銷商的查詢代碼
async function setAccessCode(code, action) {
  const db = getPool();
  if (action === 'clear') {
    const r = await db.query('update nianchai.distributors set access_code = null, access_ver = access_ver + 1 where code = $1 returning code', [code]);
    return r.rowCount ? { ok: true, accessCode: null } : null;
  }
  for (let i = 0; i < 5; i++) {
    try {
      const c = genCode();
      const r = await db.query('update nianchai.distributors set access_code = $2, access_ver = access_ver + 1 where code = $1 returning code', [code, c]);
      return r.rowCount ? { ok: true, accessCode: pretty(c) } : null;
    } catch (e) { if (e.code !== '23505') throw e; } // 極少數撞號就重抽
  }
  throw new Error('無法產生不重複的代碼');
}

module.exports = { COOKIE, TTL, genCode, normalize, pretty, makeToken, readToken, setCookie, clearCookie, requireDist, setAccessCode };
