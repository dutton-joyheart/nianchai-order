const { getPool } = require('../lib/db');
const { validate, price } = require('../lib/order');
const { getRange } = require('../lib/dates');

const CODE_RE = /^d[0-9]{2,3}$/;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const body = req.body;

  // 防機器人：隱藏欄位被填就假裝成功，不寫入
  if (body && typeof body.website === 'string' && body.website.trim() !== '') {
    return res.status(200).json({ ok: true, orderNo: 'N0000-0000' });
  }

  let range;
  try { range = await getRange(); }
  catch (e) { console.error('range failed', e.message); return res.status(500).json({ error: '系統忙碌，訂單未送出，請稍後再試或來電訂購。' }); }
  const { error, value: v } = validate(body, range);
  if (error) return res.status(400).json({ error });

  const code = body && typeof body.d === 'string' && CODE_RE.test(body.d) ? body.d : null;

  const client = await getPool().connect();
  try {
    // 簡易頻率限制：同一電話 10 分鐘內最多 5 筆；全站 1 分鐘內最多 60 筆
    const rl = await client.query(
      `select
         (select count(*) from nianchai.orders where orderer_phone = $1 and created_at > now() - interval '10 minutes')::int as by_phone,
         (select count(*) from nianchai.orders where created_at > now() - interval '1 minute')::int as all_recent`,
      [v.phone]);
    if (rl.rows[0].by_phone >= 5 || rl.rows[0].all_recent >= 60) {
      return res.status(429).json({ error: '送出太頻繁，請稍後再試，或來電訂購。' });
    }

    await client.query('begin');
    // 代碼不存在或已停用 → 歸「直接下單」（distributor_id 為空），不讓下單失敗
    let distributorId = null, discount = null;
    if (code) {
      const d = await client.query('select id, discount from nianchai.distributors where code = $1 and is_active', [code]);
      if (d.rowCount) { distributorId = d.rows[0].id; discount = d.rows[0].discount; }
    }
    // 折扣以下單當下的經銷商設定為準，記在訂單上（之後改設定不影響這張）
    const p = price(v.ship, v.subtotal, discount);
    const o = await client.query(
      `insert into nianchai.orders
        (distributor_id, ship_method, orderer_name, orderer_phone, orderer_email, receiver_same,
         receiver_name, receiver_phone, want_date, zip, address,
         store1_name, store1_no, store2_name, store2_no, note, subtotal, shipping_fee, total, discount, discount_amount)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       returning id, order_no`,
      [distributorId, v.ship, v.name, v.phone, v.email, v.same, v.rname, v.rphone, v.wantDate,
       v.zip, v.address, v.s1n, v.s1i, v.s2n, v.s2i, v.note, v.subtotal, p.fee, p.total, p.discount, p.discountAmount]);
    const orderId = o.rows[0].id;
    for (const it of v.items) {
      await client.query(
        `insert into nianchai.order_items (order_id, item_code, item_name, unit_price, qty, line_total)
         values ($1,$2,$3,$4,$5,$6)`,
        [orderId, it.code, it.name, it.price, it.qty, it.line]);
    }
    await client.query('commit');
    return res.status(200).json({
      ok: true, orderNo: o.rows[0].order_no,
      subtotal: v.subtotal, fee: p.fee, total: p.total, discount: p.discount, discountAmount: p.discountAmount,
    });
  } catch (e) {
    try { await client.query('rollback'); } catch (_) {}
    console.error('order failed', e.message);
    return res.status(500).json({ error: '系統忙碌，訂單未送出，請稍後再試或來電訂購。' });
  } finally {
    client.release();
  }
};
