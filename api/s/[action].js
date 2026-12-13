// 出貨 API 路由（/api/ship/<action> 經 vercel.json rewrite 到這裡）
const H = {
  login: require('../../lib/handlers/ship/login'),
  logout: require('../../lib/handlers/ship/logout'),
  me: require('../../lib/handlers/ship/me'),
  order: require('../../lib/handlers/ship/order'),
  act: require('../../lib/handlers/ship/act'),
  photo: require('../../lib/handlers/ship/photo'),
};
module.exports = (req, res) => {
  const a = String((req.query && req.query.action) || '');
  const h = Object.prototype.hasOwnProperty.call(H, a) ? H[a] : null;
  if (!h) return res.status(404).json({ error: 'Not found' });
  return h(req, res);
};
