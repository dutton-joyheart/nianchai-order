const { requireAdmin } = require('../../lib/auth');
const { getPhoto } = require('../../lib/admin-query');

// GET ?id= — 物流單照片（僅後台）
module.exports = async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const id = Number(req.query && req.query.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '編號錯誤' });
  try {
    const p = await getPhoto(id);
    if (!p) return res.status(404).json({ error: '找不到照片' });
    res.setHeader('Content-Type', p.mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(p.data);
  } catch (e) {
    console.error('photo failed', e.message);
    res.status(500).json({ error: '讀取失敗' });
  }
};
