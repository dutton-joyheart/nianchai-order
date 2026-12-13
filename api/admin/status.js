const { requireAdmin } = require('../../lib/auth');
const { setStatus, STATUS_SQL } = require('../../lib/admin-query');

// POST { id, status: 'new' | 'picked' | 'shipped' } — 後台調整訂單狀態（可往回）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};
  const id = Number(b.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '訂單編號錯誤' });
  if (!Object.prototype.hasOwnProperty.call(STATUS_SQL, b.status)) return res.status(400).json({ error: '狀態錯誤' });
  try {
    const no = await setStatus(id, b.status);
    if (!no) return res.status(409).json({ error: '訂單不存在或已刪除，請重新整理' });
    res.status(200).json({ ok: true, orderNo: no });
  } catch (e) {
    console.error('status failed', e.message);
    res.status(500).json({ error: '更新失敗' });
  }
};
