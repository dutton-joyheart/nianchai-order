const { requireAdmin } = require('../../lib/auth');
const { setDeleted } = require('../../lib/admin-query');

// POST { id, restore? } — 標記刪除或復原訂單
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const id = Number(req.body && req.body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '訂單編號錯誤' });
  const restore = !!(req.body && req.body.restore);
  try {
    const no = await setDeleted(id, !restore);
    if (!no) return res.status(404).json({ error: restore ? '訂單不在已刪除清單中' : '訂單不存在或已刪除' });
    console.log(restore ? 'order restored' : 'order deleted', no);
    res.status(200).json({ ok: true, orderNo: no });
  } catch (e) {
    console.error('delete failed', e.message);
    res.status(500).json({ error: '操作失敗' });
  }
};
