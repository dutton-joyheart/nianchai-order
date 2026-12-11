const { requireAdmin } = require('../../lib/auth');
const { setCompleted } = require('../../lib/admin-query');

// POST { id, done } — 標示訂單完成（done=true）或改回未完成（done=false）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const id = Number(req.body && req.body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '訂單編號錯誤' });
  const done = !!(req.body && req.body.done);
  try {
    const no = await setCompleted(id, done);
    if (!no) return res.status(409).json({ error: done ? '訂單已完成、已刪除或不存在，請重新整理' : '訂單不是已完成狀態，請重新整理' });
    res.status(200).json({ ok: true, orderNo: no });
  } catch (e) {
    console.error('complete failed', e.message);
    res.status(500).json({ error: '操作失敗' });
  }
};
