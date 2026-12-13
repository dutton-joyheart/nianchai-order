const { requireAdmin } = require('../../lib/auth');
const { getRange, saveRange } = require('../../lib/dates');

// GET：{ dateStart, dateEnd }；POST { dateStart, dateEnd }：儲存可選希望日期區間
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  try {
    if (req.method === 'GET') { const r = await getRange(); return res.status(200).json({ dateStart: r.start, dateEnd: r.end }); }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};
    const r = await saveRange(String(b.dateStart || ''), String(b.dateEnd || ''));
    if (r.error) return res.status(400).json(r);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('settings failed', e.message);
    res.status(500).json({ error: '儲存失敗' });
  }
};
