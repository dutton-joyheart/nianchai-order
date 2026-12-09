const { checkPassword, makeToken, setCookie } = require('../../lib/auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const pw = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  // 固定延遲，拖慢暴力嘗試
  await new Promise(r => setTimeout(r, 800));
  if (!checkPassword(pw)) return res.status(401).json({ error: '密碼不正確' });
  setCookie(res, makeToken());
  res.status(200).json({ ok: true });
};
