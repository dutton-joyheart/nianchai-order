const { requireAdmin } = require('../../auth');
const { setAdminNote } = require('../../admin-query');

// POST { id, note } — 後台備註（最多 500 字；空字串 = 清除）。客人與出貨人員看不到。
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};
  const id = Number(b.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: '訂單編號錯誤' });
  if (b.note !== null && typeof b.note !== 'string') return res.status(400).json({ error: '備註格式錯誤' });
  const note = String(b.note || '').trim();
  if (note.length > 500) return res.status(400).json({ error: '後台備註最多 500 字' });
  try {
    const no = await setAdminNote(id, note);
    if (!no) return res.status(409).json({ error: '訂單不存在，請重新整理' });
    res.status(200).json({ ok: true, orderNo: no });
  } catch (e) {
    console.error('note failed', e.message);
    res.status(500).json({ error: '儲存失敗' });
  }
};
