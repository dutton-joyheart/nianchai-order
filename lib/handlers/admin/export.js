const ExcelJS = require('exceljs');
const { requireAdmin } = require('../../auth');
const { fetchOrders, fetchByDistributor, fetchByDate, itemTotals } = require('../../admin-query');

const tw = d => new Date(d).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
const label = c => c || '直接下單';
const nm = n => n || '';
const PAY_LABEL = { paid: '已付款', unpaid: '未付款', monthly: '月結' };

function styleHeader(ws) {
  const r = ws.getRow(1);
  r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB3261E' } };
  r.alignment = { vertical: 'middle' };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

module.exports = async (req, res) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { d = '', q = '', s = '', w = '', p = '' } = req.query;
    const [orders, byDist, byDate] = await Promise.all([fetchOrders({ d, q, s, w, p }), fetchByDistributor(), fetchByDate()]);

    const wb = new ExcelJS.Workbook();
    wb.created = new Date();

    const s1 = wb.addWorksheet('訂單');
    s1.columns = [
      { header: '訂單編號', key: 'no', width: 14 }, { header: '下單時間', key: 'at', width: 20 },
      { header: '經銷商', key: 'dist', width: 10 }, { header: '經銷商名稱', key: 'dname', width: 16 }, { header: '取貨方式', key: 'ship', width: 16 },
      { header: '訂購人', key: 'name', width: 12 }, { header: '訂購人電話', key: 'phone', width: 14 },
      { header: 'Email', key: 'email', width: 24 }, { header: '收件人', key: 'rname', width: 12 },
      { header: '收件人電話', key: 'rphone', width: 14 }, { header: '到貨日期', key: 'want', width: 12 },
      { header: '郵遞區號', key: 'zip', width: 10 }, { header: '地址', key: 'addr', width: 36 },
      { header: '7-11 門市①', key: 's1', width: 20 }, { header: '7-11 備選②', key: 's2', width: 20 },
      { header: '商品', key: 'items', width: 50 }, { header: '商品小計', key: 'sub', width: 10 },
      { header: '折扣', key: 'disc', width: 8 }, { header: '折扣金額', key: 'discAmt', width: 10 },
      { header: '運費', key: 'fee', width: 8 }, { header: '總計', key: 'tot', width: 10 },
      { header: '備註', key: 'note', width: 30 }, { header: '狀態', key: 'st', width: 10 },
      { header: '撿貨時間', key: 'picked', width: 20 }, { header: '出貨時間', key: 'shipped', width: 20 }, { header: '物流單照片', key: 'ph', width: 10 },
      { header: '付款', key: 'pay', width: 8 }, { header: '付款日期', key: 'paidAt', width: 20 }, { header: '付款備註', key: 'payNote', width: 24 }, { header: '後台備註', key: 'adminNote', width: 40 },
    ];
    orders.forEach(o => s1.addRow({
      no: o.order_no, at: tw(o.created_at), dist: label(o.distributor_code), dname: nm(o.distributor_name), ship: o.ship_method,
      name: o.orderer_name, phone: o.orderer_phone, email: o.orderer_email || '',
      rname: o.receiver_name, rphone: o.receiver_phone, want: o.want_date || '',
      zip: o.zip || '', addr: o.address || '',
      s1: o.store1_name ? `${o.store1_name}（${o.store1_no}）` : '',
      s2: o.store2_name ? `${o.store2_name}（${o.store2_no}）` : '',
      items: o.items.map(i => `${i.name}×${i.qty}`).join('、'),
      sub: o.subtotal, disc: o.discount ? `${o.discount} 折` : '', discAmt: o.discount_amount || 0, fee: o.shipping_fee, tot: o.total, note: o.note || '', st: o.shipped_at ? (o.ship_method === '自取' ? '已取貨' : '已出貨') : o.picked_at ? '撿貨完成' : '訂單成立',
      picked: o.picked_at ? tw(o.picked_at) : '', shipped: o.shipped_at ? tw(o.shipped_at) : '', ph: (o.photos || []).length,
      pay: PAY_LABEL[o.pay] || '', paidAt: o.paid_at ? tw(o.paid_at) : '', payNote: o.pay_note || '', adminNote: o.admin_note || '',
    }));
    // 電話、郵遞區號、店號等存成文字，避免開頭 0 被吃掉
    ['phone', 'rphone', 'zip'].forEach(k => { s1.getColumn(k).numFmt = '@'; });
    styleHeader(s1);

    const s2 = wb.addWorksheet('商品明細');
    s2.columns = [
      { header: '訂單編號', key: 'no', width: 14 }, { header: '經銷商', key: 'dist', width: 10 }, { header: '經銷商名稱', key: 'dname', width: 16 },
      { header: '商品代碼', key: 'code', width: 10 }, { header: '商品名稱', key: 'name', width: 34 },
      { header: '單價', key: 'price', width: 10 }, { header: '數量', key: 'qty', width: 8 },
      { header: '小計', key: 'line', width: 10 },
    ];
    orders.forEach(o => o.items.forEach(i => s2.addRow({
      no: o.order_no, dist: label(o.distributor_code), dname: nm(o.distributor_name), code: i.code, name: i.name,
      price: i.price, qty: i.qty, line: i.line,
    })));
    styleHeader(s2);

    const s3 = wb.addWorksheet('商品彙總');
    s3.columns = [
      { header: '商品代碼', key: 'code', width: 10 }, { header: '商品名稱', key: 'name', width: 34 },
      { header: '總數量', key: 'qty', width: 10 }, { header: '金額', key: 'amount', width: 12 },
    ];
    itemTotals(orders).forEach(r => s3.addRow(r));
    styleHeader(s3);

    const s4 = wb.addWorksheet('經銷商統計');
    s4.columns = [
      { header: '經銷商', key: 'dist', width: 12 }, { header: '經銷商名稱', key: 'dname', width: 16 }, { header: '訂單數', key: 'orders', width: 10 },
      { header: '商品小計', key: 'subtotal', width: 12 }, { header: '折扣金額', key: 'discT', width: 12 }, { header: '含運總額', key: 'amount', width: 12 },
      { header: '月結', key: 'monthly', width: 8 }, { header: '未付款筆數', key: 'unpaid', width: 12 }, { header: '未收款金額', key: 'unpaidAmt', width: 12 },
    ];
    byDist.forEach(r => s4.addRow({ dist: label(r.code), dname: nm(r.name), orders: r.orders, subtotal: r.subtotal, discT: r.discount_total, amount: r.amount,
      monthly: r.monthly ? '是' : '', unpaid: r.unpaid, unpaidAmt: r.unpaid_amount }));
    s4.addRow({ dist: '合計', orders: byDist.reduce((a, r) => a + r.orders, 0),
      subtotal: byDist.reduce((a, r) => a + r.subtotal, 0), discT: byDist.reduce((a, r) => a + r.discount_total, 0), amount: byDist.reduce((a, r) => a + r.amount, 0),
      unpaid: byDist.reduce((a, r) => a + r.unpaid, 0), unpaidAmt: byDist.reduce((a, r) => a + r.unpaid_amount, 0) })
      .font = { bold: true };
    styleHeader(s4);

    const s5 = wb.addWorksheet('各日期統計');
    s5.columns = [
      { header: '到貨日期', key: 'date', width: 14 }, { header: '訂單數', key: 'orders', width: 10 },
      { header: '訂單成立', key: 'new', width: 10 }, { header: '撿貨完成', key: 'picked', width: 10 }, { header: '已出貨', key: 'shipped', width: 10 },
      { header: '商品件數', key: 'qty', width: 10 }, { header: '含運總額', key: 'amount', width: 12 },
    ];
    byDate.forEach(r => s5.addRow({ date: r.date || '未指定', orders: r.orders, new: r.new, picked: r.picked, shipped: r.shipped, qty: r.qty, amount: r.amount }));
    styleHeader(s5);

    const buf = await wb.xlsx.writeBuffer();
    const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).replace(/[-: ]/g, '').slice(0, 12);
    const tag = (d === 'direct' ? '_直接下單' : /^d\d+$/.test(d) ? '_' + d : '') + ({ new: '_訂單成立', picked: '_撿貨完成', shipped: '_已出貨' }[s] || '') + (w === 'none' ? '_未指定日期' : /^\d{4}-\d{2}-\d{2}$/.test(w) ? '_' + w : '');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('年菜訂單' + tag + '_' + stamp + '.xlsx')}`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(Buffer.from(buf));
  } catch (e) {
    console.error('export failed', e.message);
    res.status(500).json({ error: '匯出失敗' });
  }
};
