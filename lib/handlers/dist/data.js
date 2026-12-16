const { requireDist } = require('../../dist');
const { fetchOrders } = require('../../admin-query');

// 只給經銷商看的欄位（不含後台備註、刪除資訊）；photos 只有照片編號，圖片要經 /api/dist/photo 取得（會再檢查歸屬）
const FIELDS = ['id', 'order_no', 'created_at', 'want_date', 'ship_method', 'orderer_name', 'orderer_phone', 'orderer_email',
  'receiver_same', 'receiver_name', 'receiver_phone', 'zip', 'address', 'store1_name', 'store1_no', 'store2_name', 'store2_no',
  'note', 'subtotal', 'discount', 'discount_amount', 'shipping_fee', 'total', 'picked_at', 'shipped_at', 'pay', 'paid_at', 'items', 'photos'];
const pick = o => Object.fromEntries(FIELDS.map(k => [k, k === 'items' ? (o.items || []).map(i => ({ name: i.name, price: i.price, qty: i.qty, line: i.line })) : o[k]]));

async function distOrders(req, dist) {
  const q = req.query || {};
  const s = ['new', 'picked', 'shipped'].includes(q.s) ? q.s : '';
  const w = /^\d{4}-\d{2}-\d{2}$/.test(q.w || '') || q.w === 'none' ? q.w : '';
  const p = ['unpaid', 'paid', 'monthly'].includes(q.p) ? q.p : '';
  const search = String(q.q || '').slice(0, 50);
  // 一律鎖定自己的經銷商代碼；fetchOrders 對非 'deleted' 的 d 只回有效訂單
  return (await fetchOrders({ d: dist.code, q: search, s, w, p })).map(pick);
}

// GET ?s=&w=&p=&q=
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const dist = await requireDist(req, res);
  if (!dist) return;
  try {
    res.status(200).json({ code: dist.code, name: dist.name, orders: await distOrders(req, dist) });
  } catch (e) {
    console.error('dist data failed', e.message);
    res.status(500).json({ error: '讀取失敗' });
  }
};
module.exports.distOrders = distOrders;
module.exports.FIELDS = FIELDS;
