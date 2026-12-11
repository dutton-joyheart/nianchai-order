const { getNotice } = require('../lib/notice');

// 公開：GET /api/notice?d=d03 → { text }
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const text = await getNotice(String((req.query && req.query.d) || ''));
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
    res.status(200).json({ text });
  } catch (e) {
    console.error('notice failed', e.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: '讀取失敗' });
  }
};
