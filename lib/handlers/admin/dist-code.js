const { requireAdmin } = require('../../auth');
const { setAccessCode } = require('../../dist');

// POST { code: 'd01', action: 'new' | 'clear' } — 產生（或重新產生）／停用經銷商查詢代碼
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};
  if (!/^d[0-9]{2,3}$/.test(String(b.code || ''))) return res.status(400).json({ error: '經銷商代碼錯誤' });
  if (!['new', 'clear'].includes(b.action)) return res.status(400).json({ error: '動作錯誤' });
  try {
    const r = await setAccessCode(b.code, b.action);
    if (!r) return res.status(404).json({ error: '找不到這個經銷商' });
    res.status(200).json(r);
  } catch (e) {
    console.error('dist-code failed', e.message);
    res.status(500).json({ error: '更新失敗' });
  }
};
