const { isAuthed, passwordConfigured } = require('../../lib/auth');
// GET：目前是否已登入出貨頁（出貨或後台身分皆可）
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const ok = isAuthed(req, 'ship') || isAuthed(req, 'admin');
  res.status(ok ? 200 : 401).json({ ok, configured: passwordConfigured('ship') });
};
