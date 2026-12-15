const { requireAdmin } = require('../../auth');
const { listDistributors, saveNames, saveMonthly, saveDiscounts } = require('../../admin-query');

// GET：列出經銷商代碼、名稱、月結；POST { names: { d01: '名稱', ... }, monthly: { d01: true, ... } }：儲存（名稱空字串 = 清除；兩者可只給其一）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    if (req.method === 'GET') return res.status(200).json({ distributors: await listDistributors() });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};
    if (b.names === undefined && b.monthly === undefined && b.discounts === undefined) return res.status(400).json({ error: '沒有要儲存的資料' });
    if (b.names !== undefined) { const r = await saveNames(b.names); if (r.error) return res.status(400).json(r); }
    if (b.discounts !== undefined) { const r = await saveDiscounts(b.discounts); if (r.error) return res.status(400).json(r); }
    if (b.monthly !== undefined) { const r = await saveMonthly(b.monthly); if (r.error) return res.status(400).json(r); }
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('distributors failed', e.message);
    res.status(500).json({ error: '儲存失敗' });
  }
};
