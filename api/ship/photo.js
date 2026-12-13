const { requireShip } = require('../../lib/auth');
const { normalizeNo, addPhoto, MAX_PHOTO_BYTES } = require('../../lib/ship');

// POST { no, image: 'data:image/jpeg;base64,...' } — 上傳物流單照片
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireShip(req, res)) return;
  const b = req.body || {};
  const no = normalizeNo(b.no);
  if (!no) return res.status(400).json({ error: '訂單編號格式不正確' });
  const m = typeof b.image === 'string' && b.image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return res.status(400).json({ error: '照片格式不正確' });
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_PHOTO_BYTES) return res.status(413).json({ error: '照片太大，請重拍' });
  try {
    const r = await addPhoto(no, m[1], buf);
    if (r.error) return res.status(r.code || 400).json({ error: r.error });
    res.status(200).json({ ok: true, id: r.id });
  } catch (e) {
    console.error('ship photo failed', e.message);
    res.status(500).json({ error: '上傳失敗，請再試一次' });
  }
};
