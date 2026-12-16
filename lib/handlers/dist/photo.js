const { requireDist } = require('../../dist');
const { getPool } = require('../../db');

// GET ?id= — 物流單照片：只能看自己經銷商、未刪除訂單的照片
module.exports = async (req, res) => {
  const dist = await requireDist(req, res);
  if (!dist) return;
  const id = Number(req.query && req.query.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '編號錯誤' });
  try {
    const r = await getPool().query(
      `select p.mime, p.data from nianchai.shipment_photos p join nianchai.orders o on o.id = p.order_id
        where p.id = $1 and o.distributor_id = $2 and o.deleted_at is null`, [id, dist.id]);
    if (!r.rowCount) return res.status(404).json({ error: '找不到照片' });
    res.setHeader('Content-Type', r.rows[0].mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(r.rows[0].data);
  } catch (e) {
    console.error('dist photo failed', e.message);
    res.status(500).json({ error: '讀取失敗' });
  }
};
