// 後台 API 路由（Vercel Hobby 方案每次部署最多 12 個函式，所以集中成一個）
// /api/admin/<action> 經 vercel.json rewrite 到這裡
const H = {
  data: require('../../lib/handlers/admin/data'),
  export: require('../../lib/handlers/admin/export'),
  login: require('../../lib/handlers/admin/login'),
  logout: require('../../lib/handlers/admin/logout'),
  delete: require('../../lib/handlers/admin/delete'),
  complete: require('../../lib/handlers/admin/complete'),
  status: require('../../lib/handlers/admin/status'),
  photo: require('../../lib/handlers/admin/photo'),
  notices: require('../../lib/handlers/admin/notices'),
  distributors: require('../../lib/handlers/admin/distributors'),
  settings: require('../../lib/handlers/admin/settings'),
  'want-date': require('../../lib/handlers/admin/want-date'),
  paid: require('../../lib/handlers/admin/paid'),
  note: require('../../lib/handlers/admin/note'),
  'dist-code': require('../../lib/handlers/admin/dist-code'),
};
module.exports = (req, res) => {
  const a = String((req.query && req.query.action) || '');
  const h = Object.prototype.hasOwnProperty.call(H, a) ? H[a] : null;
  if (!h) return res.status(404).json({ error: 'Not found' });
  return h(req, res);
};
