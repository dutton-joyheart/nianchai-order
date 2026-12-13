const { getNotice } = require('../lib/notice');
const { getRange } = require('../lib/dates');

// 公開：GET /api/notice?d=d03 → { text, dateStart, dateEnd }（訂購頁的說明文字與可選日期區間）
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const [text, range] = await Promise.all([getNotice(String((req.query && req.query.d) || '')), getRange()]);
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
    res.status(200).json({ text, dateStart: range.start, dateEnd: range.end });
  } catch (e) {
    console.error('notice failed', e.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: '讀取失敗' });
  }
};
