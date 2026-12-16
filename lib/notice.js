const { getPool } = require('./db');

const MAX_LEN = 1000;
const CODE_RE = /^d[0-9]{2,3}$/;

// 取得某經銷商要顯示的說明；沒有另設或代碼無效時用預設
async function getNotice(code) {
  const db = getPool();
  const r = await db.query(
    `select coalesce(
       (select notice from nianchai.distributors where code = $1 and is_active and notice is not null),
       (select value from nianchai.settings where key = 'default_notice')) as text`,
    [CODE_RE.test(code || '') ? code : null]);
  return r.rows[0] ? r.rows[0].text || '' : '';
}

// 經銷商目前的折扣（88 = 88 折；沒有折扣或代碼無效回 null）
async function getDiscount(code) {
  if (!CODE_RE.test(code || '')) return null;
  const r = await getPool().query('select discount from nianchai.distributors where code = $1 and is_active', [code]);
  return r.rows[0] ? r.rows[0].discount : null;
}

// 後台：列出預設與各經銷商（notice 為 null 代表使用預設）
async function listNotices() {
  const db = getPool();
  const [d, s] = await Promise.all([
    db.query('select code, name, notice, monthly, discount, access_code from nianchai.distributors order by code'),
    db.query(`select value from nianchai.settings where key = 'default_notice'`),
  ]);
  return { default: s.rows[0] ? s.rows[0].value : '', distributors: d.rows.map(r => ({ ...r, access_code: r.access_code ? `${r.access_code.slice(0, 4)}-${r.access_code.slice(4)}` : null })) };
}

// target: 'default' 或經銷商代碼；text 為 null 代表該經銷商改回使用預設
async function saveNotice(target, text) {
  const db = getPool();
  if (text !== null) {
    if (typeof text !== 'string') return { error: '內容格式錯誤' };
    text = text.replace(/\r\n/g, '\n').trim();
    if (text.length > MAX_LEN) return { error: `內容最多 ${MAX_LEN} 字` };
  }
  if (target === 'default') {
    if (!text) return { error: '預設說明不可空白' };
    await db.query(`update nianchai.settings set value = $1, updated_at = now() where key = 'default_notice'`, [text]);
    return { ok: true };
  }
  if (!CODE_RE.test(target || '')) return { error: '經銷商代碼錯誤' };
  const r = await db.query('update nianchai.distributors set notice = $1 where code = $2', [text || null, target]);
  if (!r.rowCount) return { error: '找不到這個經銷商代碼' };
  return { ok: true };
}

module.exports = { getNotice, listNotices, saveNotice, MAX_LEN, getDiscount };
