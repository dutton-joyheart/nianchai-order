const { requireShip } = require('../../lib/auth');
const { normalizeNo, act } = require('../../lib/ship');

// POST { no, action: 'pick' | 'ship' } — 確認撿貨或出貨
// 回傳 changed=false 代表狀態沒有改變（已處理過、已取消等），前端依 order 目前狀態判斷
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireShip(req, res)) return;
  const b = req.body || {};
  const no = normalizeNo(b.no);
  if (!no) return res.status(400).json({ error: '訂單編號格式不正確' });
  if (b.action !== 'pick' && b.action !== 'ship') return res.status(400).json({ error: '動作錯誤' });
  try {
    const r = await act(no, b.action);
    if (!r.order) return res.status(404).json({ error: `找不到訂單 ${no}` });
    res.status(200).json(r);
  } catch (e) {
    console.error('ship act failed', e.message);
    res.status(500).json({ error: '沒有送出，請再按一次' });
  }
};
