const { requireShip } = require('../../lib/auth');
const { normalizeNo, getShipOrder } = require('../../lib/ship');

// GET ?no=N1213-0011 — 查單（出貨頁）
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireShip(req, res)) return;
  const no = normalizeNo(req.query && req.query.no);
  if (!no) return res.status(400).json({ error: '訂單編號格式不正確' });
  try {
    const o = await getShipOrder(no);
    if (!o) return res.status(404).json({ error: `找不到訂單 ${no}` });
    res.status(200).json({ order: o });
  } catch (e) {
    console.error('ship order failed', e.message);
    res.status(500).json({ error: '讀取失敗，請再試一次' });
  }
};
