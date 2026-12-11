const { requireAdmin } = require('../../lib/auth');
const { listDistributors, saveNames } = require('../../lib/admin-query');

// GET：列出經銷商代碼與名稱；POST { names: { d01: '名稱', ... } }：儲存（空字串 = 清除）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    if (req.method === 'GET') return res.status(200).json({ distributors: await listDistributors() });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const r = await saveNames(req.body && req.body.names);
    if (r.error) return res.status(400).json(r);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('distributors failed', e.message);
    res.status(500).json({ error: '儲存失敗' });
  }
};
