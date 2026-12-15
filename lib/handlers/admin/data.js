const { requireAdmin } = require('../../auth');
const { fetchOrders, fetchByDistributor, fetchByDate, itemTotals } = require('../../admin-query');
const { getRange } = require('../../dates');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    const { d = '', q = '', s = '', w = '', p = '' } = req.query;
    const [orders, byDistributor, byDate, range] = await Promise.all([fetchOrders({ d, q, s, w, p }), fetchByDistributor(), fetchByDate(), getRange()]);
    res.status(200).json({ orders, byDistributor, byDate, range, itemTotals: itemTotals(orders) });
  } catch (e) {
    console.error('admin data failed', e.message);
    res.status(500).json({ error: '讀取失敗' });
  }
};
