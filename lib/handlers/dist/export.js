const ExcelJS = require('exceljs');
const { requireDist } = require('../../dist');
const { distOrders } = require('./data');

const tw = d => new Date(d).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
const PAY = { paid: '已付款', unpaid: '未付款', monthly: '月結' };
const ST = o => o.shipped_at ? (o.ship_method === '自取' ? '已取貨' : '已出貨') : o.picked_at ? '撿貨完成' : '訂單成立';

// GET ?s=&w=&p=&q= → 該經銷商自己的訂單 Excel（不含後台備註）
module.exports = async (req, res) => {
  const dist = await requireDist(req, res);
  if (!dist) return;
  try {
    const orders = await distOrders(req, dist);
    const wb = new ExcelJS.Workbook(); wb.created = new Date();
    const s1 = wb.addWorksheet('訂單');
    s1.columns = [
      { header: '訂單編號', key: 'no', width: 14 }, { header: '下單時間', key: 'at', width: 20 }, { header: '取貨方式', key: 'ship', width: 16 },
      { header: '訂購人', key: 'name', width: 12 }, { header: '訂購人電話', key: 'phone', width: 14 }, { header: 'Email', key: 'email', width: 24 },
      { header: '收件人', key: 'rname', width: 12 }, { header: '收件人電話', key: 'rphone', width: 14 }, { header: '到貨日期', key: 'want', width: 12 },
      { header: '郵遞區號', key: 'zip', width: 10 }, { header: '地址', key: 'addr', width: 36 },
      { header: '7-11 門市①', key: 's1', width: 20 }, { header: '7-11 備選②', key: 's2', width: 20 },
      { header: '商品', key: 'items', width: 50 }, { header: '商品小計', key: 'sub', width: 10 }, { header: '折扣', key: 'disc', width: 8 },
      { header: '折扣金額', key: 'discAmt', width: 10 }, { header: '運費', key: 'fee', width: 8 }, { header: '總計', key: 'tot', width: 10 },
      { header: '客人備註', key: 'note', width: 30 }, { header: '出貨狀態', key: 'st', width: 10 }, { header: '出貨時間', key: 'shipped', width: 20 },
      { header: '付款', key: 'pay', width: 8 }, { header: '付款日期', key: 'paidAt', width: 20 }, { header: '物流單照片', key: 'ph', width: 10 },
    ];
    orders.forEach(o => s1.addRow({
      no: o.order_no, at: tw(o.created_at), ship: o.ship_method, name: o.orderer_name, phone: o.orderer_phone, email: o.orderer_email || '',
      rname: o.receiver_name, rphone: o.receiver_phone, want: o.want_date || '', zip: o.zip || '', addr: o.address || '',
      s1: o.store1_name ? `${o.store1_name}（${o.store1_no}）` : '', s2: o.store2_name ? `${o.store2_name}（${o.store2_no}）` : '',
      items: o.items.map(i => `${i.name}×${i.qty}`).join('、'), sub: o.subtotal, disc: o.discount ? `${o.discount} 折` : '', discAmt: o.discount_amount || 0,
      fee: o.shipping_fee, tot: o.total, note: o.note || '', st: ST(o), shipped: o.shipped_at ? tw(o.shipped_at) : '',
      pay: PAY[o.pay] || '', paidAt: o.paid_at ? tw(o.paid_at) : '', ph: (o.photos || []).length,
    }));
    ['phone', 'rphone', 'zip'].forEach(k => { s1.getColumn(k).numFmt = '@'; });
    const s2 = wb.addWorksheet('商品彙總');
    s2.columns = [{ header: '商品名稱', key: 'name', width: 34 }, { header: '總數量', key: 'qty', width: 10 }, { header: '金額（原價）', key: 'amt', width: 14 }];
    const m = new Map();
    orders.forEach(o => o.items.forEach(i => { const x = m.get(i.name) || { name: i.name, qty: 0, amt: 0 }; x.qty += i.qty; x.amt += i.line; m.set(i.name, x); }));
    [...m.values()].sort((a, b) => b.qty - a.qty).forEach(x => s2.addRow(x));
    [s1, s2].forEach(ws => { const r = ws.getRow(1); r.font = { bold: true, color: { argb: 'FFFFFFFF' } }; r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB3261E' } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; });
    const buf = await wb.xlsx.writeBuffer();
    const fname = `年菜訂單_${dist.code}_${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="dist-orders.xlsx"; filename*=UTF-8''${encodeURIComponent(fname)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(Buffer.from(buf));
  } catch (e) {
    console.error('dist export failed', e.message);
    res.status(500).json({ error: '匯出失敗' });
  }
};
