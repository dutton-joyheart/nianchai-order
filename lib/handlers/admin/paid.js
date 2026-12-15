const { requireAdmin } = require('../../auth');
const { setPaid } = require('../../admin-query');

// POST { ids: [訂單 id, ...], paid?: true|false, note?: '付款備註' }
// 標記已付款／未付款（可多筆），及（或）修改付款備註（備註空字串 = 清除）。只有後台能改。
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};
  const ids = Array.isArray(b.ids) ? b.ids.map(Number) : [];
  if (!ids.length || ids.length > 500 || !ids.every(n => Number.isSafeInteger(n) && n > 0)) return res.status(400).json({ error: '訂單編號錯誤' });
  if (b.paid !== undefined && typeof b.paid !== 'boolean') return res.status(400).json({ error: '付款狀態錯誤' });
  let note;
  if (b.note !== undefined) {
    if (b.note !== null && typeof b.note !== 'string') return res.status(400).json({ error: '備註格式錯誤' });
    note = String(b.note || '').trim();
    if (note.length > 100) return res.status(400).json({ error: '付款備註最多 100 字' });
  }
  if (b.paid === undefined && note === undefined) return res.status(400).json({ error: '沒有要更新的資料' });
  try {
    const nos = await setPaid([...new Set(ids)], b.paid, note);
    if (!nos.length) return res.status(409).json({ error: '訂單不存在或已刪除，請重新整理' });
    res.status(200).json({ ok: true, updated: nos.length, orderNos: nos });
  } catch (e) {
    console.error('paid failed', e.message);
    res.status(500).json({ error: '更新失敗' });
  }
};
