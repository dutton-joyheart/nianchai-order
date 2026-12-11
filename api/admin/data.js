const { requireAdmin } = require('../../lib/auth');
const { fetchOrders, fetchByDistributor, itemTotals } = require('../../lib/admin-query');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    const { d = '', q = '', s = '' } = req.query;
    const [orders, byDistributor] = await Promise.all([fetchOrders({ d, q, s }), fetchByDistributor()]);
    res.status(200).json({ orders, byDistributor, itemTotals: itemTotals(orders) });
  } catch (e) {
    console.error('admin data failed', e.message);
    res.status(500).json({ error: '讀取失敗' });
  }
};
