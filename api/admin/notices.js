const { requireAdmin } = require('../../lib/auth');
const { listNotices, saveNotice } = require('../../lib/notice');

// GET：列出預設與各經銷商說明；POST { target, text }：儲存（text 為 null = 改回使用預設）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    if (req.method === 'GET') return res.status(200).json(await listNotices());
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};
    const r = await saveNotice(String(b.target || ''), b.text === null ? null : b.text);
    if (r.error) return res.status(400).json(r);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('notices failed', e.message);
    res.status(500).json({ error: '操作失敗' });
  }
};
