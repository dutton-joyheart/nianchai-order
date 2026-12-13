const { getPool } = require('./db');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 60;
const DEFAULT = { start: '2027-01-18', end: '2027-01-27' };

// 是否為實際存在的日期（排除 2027-02-30 之類）
function isRealDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
}

// 檢查區間；回傳錯誤字串或 null
function checkRange(start, end) {
  if (!isRealDate(start) || !isRealDate(end)) return '日期格式不正確';
  if (start > end) return '開始日期不可晚於結束日期';
  if (daysBetween(start, end) + 1 > MAX_DAYS) return `區間最多 ${MAX_DAYS} 天`;
  return null;
}

// 日期是否落在區間內（字串比較即可，格式固定 YYYY-MM-DD）
function inRange(d, r) {
  return isRealDate(d) && d >= r.start && d <= r.end;
}

async function getRange(db = getPool()) {
  const r = await db.query(`select key, value from nianchai.settings where key in ('date_start', 'date_end')`);
  const m = Object.fromEntries(r.rows.map(x => [x.key, x.value]));
  const start = m.date_start || DEFAULT.start, end = m.date_end || DEFAULT.end;
  return checkRange(start, end) ? { ...DEFAULT } : { start, end };
}

async function saveRange(start, end) {
  const err = checkRange(start, end);
  if (err) return { error: err };
  const client = await getPool().connect();
  try {
    await client.query('begin');
    await client.query(`update nianchai.settings set value = $1, updated_at = now() where key = 'date_start'`, [start]);
    await client.query(`update nianchai.settings set value = $1, updated_at = now() where key = 'date_end'`, [end]);
    await client.query('commit');
    return { ok: true };
  } catch (e) { try { await client.query('rollback'); } catch (_) {} throw e; }
  finally { client.release(); }
}

module.exports = { isRealDate, checkRange, inRange, getRange, saveRange, MAX_DAYS, DEFAULT };
