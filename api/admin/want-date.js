const { requireAdmin } = require('../../lib/auth');
const { setWantDate } = require('../../lib/admin-query');
const { isRealDate } = require('../../lib/dates');

// POST { id, date: 'YYYY-MM-DD' } — 後台修改訂單希望日期（可設在區間外，由曉韻自行判斷）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};
  const id = Number(b.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '訂單編號錯誤' });
  if (!isRealDate(b.date)) return res.status(400).json({ error: '日期格式不正確' });
  try {
    const no = await setWantDate(id, b.date);
    if (!no) return res.status(409).json({ error: '訂單不存在或已刪除，請重新整理' });
    res.status(200).json({ ok: true, orderNo: no });
  } catch (e) {
    console.error('want-date failed', e.message);
    res.status(500).json({ error: '更新失敗' });
  }
};
