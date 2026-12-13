const { requireAdmin } = require('../../lib/auth');
const { fetchOrders, fetchByDistributor, fetchByDate, itemTotals } = require('../../lib/admin-query');
const { getRange } = require('../../lib/dates');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    const { d = '', q = '', s = '', w = '' } = req.query;
    const [orders, byDistributor, byDate, range] = await Promise.all([fetchOrders({ d, q, s, w }), fetchByDistributor(), fetchByDate(), getRange()]);
    res.status(200).json({ orders, byDistributor, byDate, range, itemTotals: itemTotals(orders) });
  } catch (e) {
    console.error('admin data failed', e.message);
    res.status(500).json({ error: '讀取失敗' });
  }
};
