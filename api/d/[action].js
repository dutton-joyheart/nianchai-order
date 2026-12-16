// 經銷商查詢 API 路由（/api/dist/<action> 經 vercel.json rewrite 到這裡）
const H = {
  login: require('../../lib/handlers/dist/login'),
  logout: require('../../lib/handlers/dist/logout'),
  data: require('../../lib/handlers/dist/data'),
  export: require('../../lib/handlers/dist/export'),
  photo: require('../../lib/handlers/dist/photo'),
};
module.exports = (req, res) => {
  const a = String((req.query && req.query.action) || '');
  const h = Object.prototype.hasOwnProperty.call(H, a) ? H[a] : null;
  if (!h) return res.status(404).json({ error: 'Not found' });
  return h(req, res);
};
