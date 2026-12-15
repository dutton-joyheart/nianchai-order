const { getPool } = require('./db');

// 讀取訂單（含明細），依經銷商與關鍵字篩選
// d: ''=全部、'direct'=直接下單、'd01'…=指定經銷商；q: 姓名/電話/訂單編號關鍵字
// d='deleted' 只看已刪除；其餘只看未刪除
// s: ''=全部、'new'=訂單成立、'picked'=撿貨完成、'shipped'=已出貨
// w: ''=全部日期、'none'=未指定、'YYYY-MM-DD'=指定希望日期
// p: ''=全部、'unpaid'=未付款、'paid'=已付款、'monthly'=月結（經銷商設為月結且未標記已付款）
const PAY_SQL = `case when o.paid_at is not null then 'paid' when coalesce(dist.monthly, false) then 'monthly' else 'unpaid' end`;
async function fetchOrders({ d = '', q = '', s = '', w = '', p = '' } = {}) {
  const where = [], params = [];
  if (p === 'unpaid' || p === 'paid' || p === 'monthly') where.push(`${PAY_SQL} = '${p}'`);
  if (w === 'none') where.push('o.want_date is null');
  else if (/^\d{4}-\d{2}-\d{2}$/.test(w)) { params.push(w); where.push(`o.want_date = $${params.length}::date`); }
  where.push(d === 'deleted' ? 'o.deleted_at is not null' : 'o.deleted_at is null');
  if (s === 'new') where.push('o.picked_at is null and o.shipped_at is null');
  else if (s === 'picked') where.push('o.picked_at is not null and o.shipped_at is null');
  else if (s === 'shipped') where.push('o.shipped_at is not null');
  if (d === 'direct') where.push('o.distributor_id is null');
  else if (/^d[0-9]{2,3}$/.test(d)) { params.push(d); where.push(`dist.code = $${params.length}`); }
  q = String(q || '').trim().slice(0, 50);
  if (q) {
    params.push('%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%');
    const p = `$${params.length}`;
    where.push(`(o.orderer_name ilike ${p} or o.receiver_name ilike ${p} or o.orderer_phone ilike ${p} or o.receiver_phone ilike ${p} or o.order_no ilike ${p} or o.admin_note ilike ${p})`);
  }
  const sql = `
    select o.id, o.order_no, o.created_at, dist.code as distributor_code, dist.name as distributor_name, o.ship_method,
           o.orderer_name, o.orderer_phone, o.orderer_email, o.receiver_same, o.receiver_name, o.receiver_phone,
           o.want_date::text as want_date, o.zip, o.address,
           o.store1_name, o.store1_no, o.store2_name, o.store2_no, o.note,
           o.subtotal, o.shipping_fee, o.total, o.deleted_at, o.picked_at, o.shipped_at,
           o.paid_at, o.pay_note, ${PAY_SQL} as pay, o.discount, o.discount_amount, o.admin_note,
           coalesce((select json_agg(p.id order by p.id) from nianchai.shipment_photos p where p.order_id = o.id), '[]'::json) as photos,
           coalesce((select json_agg(json_build_object('code', i.item_code, 'name', i.item_name,
                      'price', i.unit_price, 'qty', i.qty, 'line', i.line_total) order by i.id)
                     from nianchai.order_items i where i.order_id = o.id), '[]'::json) as items
    from nianchai.orders o
    left join nianchai.distributors dist on dist.id = o.distributor_id
    ${where.length ? 'where ' + where.join(' and ') : ''}
    order by o.created_at desc
    limit 3000`;
  const r = await getPool().query(sql, params);
  return r.rows;
}

// 各經銷商統計（不受篩選影響）；沒有訂單的經銷商也列出；code=null 代表直接下單
async function fetchByDistributor() {
  const r = await getPool().query(`
    select dist.code, dist.name, dist.monthly, count(o.id)::int as orders, coalesce(sum(o.total), 0)::int as amount,
           coalesce(sum(o.subtotal), 0)::int as subtotal, coalesce(sum(o.discount_amount), 0)::int as discount_total,
           count(o.id) filter (where o.paid_at is null and not dist.monthly)::int as unpaid,
           coalesce(sum(o.total) filter (where o.paid_at is null and not dist.monthly), 0)::int as unpaid_amount
    from nianchai.distributors dist
    left join nianchai.orders o on o.distributor_id = dist.id and o.deleted_at is null
    group by dist.code, dist.name, dist.monthly
    union all
    select null, null, false, count(*)::int, coalesce(sum(total), 0)::int, coalesce(sum(subtotal), 0)::int, coalesce(sum(discount_amount), 0)::int,
           count(*) filter (where paid_at is null)::int, coalesce(sum(total) filter (where paid_at is null), 0)::int
    from nianchai.orders where distributor_id is null and deleted_at is null
    order by 1 nulls last`);
  return r.rows;
}

// 商品彙總（依目前篩選的訂單）
function itemTotals(orders) {
  const m = new Map();
  for (const o of orders) for (const it of o.items) {
    const cur = m.get(it.code) || { code: it.code, name: it.name, qty: 0, amount: 0 };
    cur.qty += it.qty; cur.amount += it.line;
    m.set(it.code, cur);
  }
  return [...m.values()].sort((a, b) =>
    a.code.localeCompare(b.code, 'en', { numeric: true }));
}

// 刪除（標記）或復原
async function setDeleted(id, deleted) {
  const r = await getPool().query(
    `update nianchai.orders set deleted_at = ${deleted ? 'now()' : 'null'}
     where id = $1 and deleted_at is ${deleted ? 'null' : 'not null'} returning order_no`, [id]);
  return r.rowCount ? r.rows[0].order_no : null;
}

// 各希望日期統計（不含已刪除）；date=null 代表未指定
async function fetchByDate() {
  const r = await getPool().query(`
    select o.want_date::text as date, count(*)::int as orders,
           coalesce(sum(o.total), 0)::int as amount,
           coalesce(sum((select sum(i.qty) from nianchai.order_items i where i.order_id = o.id)), 0)::int as qty,
           count(*) filter (where o.picked_at is null and o.shipped_at is null)::int as new,
           count(*) filter (where o.picked_at is not null and o.shipped_at is null)::int as picked,
           count(o.shipped_at)::int as shipped
    from nianchai.orders o where o.deleted_at is null
    group by o.want_date order by o.want_date nulls last`);
  return r.rows;
}

// 修改希望日期（已刪除的訂單不可改）；回傳 order_no 或 null
async function setWantDate(id, date) {
  const r = await getPool().query(
    `update nianchai.orders set want_date = $2::date where id = $1 and deleted_at is null returning order_no`, [id, date]);
  return r.rowCount ? r.rows[0].order_no : null;
}

// 後台設定訂單狀態（可往前或往回；已刪除的訂單不可改）
// new=訂單成立、picked=撿貨完成、shipped=已出貨；已有的時間保留，往回時清除
const STATUS_SQL = {
  new: 'picked_at = null, shipped_at = null',
  picked: 'picked_at = coalesce(picked_at, now()), shipped_at = null',
  shipped: 'picked_at = coalesce(picked_at, now()), shipped_at = coalesce(shipped_at, now())',
};
async function setStatus(id, status) {
  const set = STATUS_SQL[status];
  if (!set) throw new Error('bad status');
  const r = await getPool().query(
    `update nianchai.orders set ${set} where id = $1 and deleted_at is null returning order_no`, [id]);
  return r.rowCount ? r.rows[0].order_no : null;
}

// 付款：批次標記已付款／未付款，及（或）修改付款備註；已刪除的訂單不改
// paid: true / false / undefined（不改）；note: 字串（'' = 清除）/ undefined（不改）
// 已付款的訂單再標記一次，保留原本的付款時間
async function setPaid(ids, paid, note) {
  const sets = [], params = [ids];
  if (paid === true) sets.push('paid_at = coalesce(paid_at, now())');
  else if (paid === false) sets.push('paid_at = null');
  if (note !== undefined) { params.push(note === '' ? null : note); sets.push(`pay_note = $${params.length}`); }
  if (!sets.length) throw new Error('nothing to set');
  const r = await getPool().query(
    `update nianchai.orders set ${sets.join(', ')} where id = any($1::bigint[]) and deleted_at is null returning order_no`, params);
  return r.rows.map(x => x.order_no);
}

// 後台備註（只有後台看得到；空字串 = 清除）；已刪除的訂單也可以改，方便記錄刪除原因
async function setAdminNote(id, note) {
  const r = await getPool().query(
    'update nianchai.orders set admin_note = $2 where id = $1 returning order_no', [id, note === '' ? null : note]);
  return r.rowCount ? r.rows[0].order_no : null;
}

// 照片內容（後台檢視用）
async function getPhoto(id) {
  const r = await getPool().query('select mime, data from nianchai.shipment_photos where id = $1', [id]);
  return r.rows[0] || null;
}

// 經銷商名稱：列出與批次儲存（只改 name，空字串 = 清除）
async function listDistributors() {
  const r = await getPool().query('select code, name, is_active, monthly, discount from nianchai.distributors order by code');
  return r.rows;
}
// 折扣設定：{ d10: 88, d11: null, ... }（88 = 88 折，null = 不打折）
async function saveDiscounts(discounts) {
  if (!discounts || typeof discounts !== 'object' || Array.isArray(discounts)) return { error: '資料格式錯誤' };
  const entries = Object.entries(discounts);
  if (entries.length > 200) return { error: '資料過多' };
  for (const [code, v] of entries) {
    if (!/^d[0-9]{2,3}$/.test(code)) return { error: `經銷商代碼錯誤：${code}` };
    if (v !== null && !(Number.isInteger(v) && v >= 50 && v <= 99)) return { error: `${code} 的折扣請填 50～99（例：88 代表 88 折），不打折請留空` };
  }
  const client = await getPool().connect();
  try {
    await client.query('begin');
    for (const [code, v] of entries) await client.query('update nianchai.distributors set discount = $1 where code = $2', [v, code]);
    await client.query('commit');
    return { ok: true };
  } catch (e) { try { await client.query('rollback'); } catch (_) {} throw e; }
  finally { client.release(); }
}

// 月結設定：{ d01: true, d02: false, ... }
async function saveMonthly(monthly) {
  if (!monthly || typeof monthly !== 'object' || Array.isArray(monthly)) return { error: '資料格式錯誤' };
  const entries = Object.entries(monthly);
  if (entries.length > 200) return { error: '資料過多' };
  for (const [code, v] of entries) {
    if (!/^d[0-9]{2,3}$/.test(code)) return { error: `經銷商代碼錯誤：${code}` };
    if (typeof v !== 'boolean') return { error: '月結格式錯誤' };
  }
  const client = await getPool().connect();
  try {
    await client.query('begin');
    for (const [code, v] of entries) await client.query('update nianchai.distributors set monthly = $1 where code = $2', [v, code]);
    await client.query('commit');
    return { ok: true };
  } catch (e) { try { await client.query('rollback'); } catch (_) {} throw e; }
  finally { client.release(); }
}
async function saveNames(names) {
  if (!names || typeof names !== 'object' || Array.isArray(names)) return { error: '資料格式錯誤' };
  const entries = Object.entries(names);
  if (entries.length > 200) return { error: '資料過多' };
  for (const [code, v] of entries) {
    if (!/^d[0-9]{2,3}$/.test(code)) return { error: `經銷商代碼錯誤：${code}` };
    if (v !== null && typeof v !== 'string') return { error: '名稱格式錯誤' };
    if (v && v.trim().length > 50) return { error: `${code} 的名稱最多 50 字` };
  }
  const client = await getPool().connect();
  try {
    await client.query('begin');
    for (const [code, v] of entries) {
      await client.query('update nianchai.distributors set name = $1 where code = $2', [v && v.trim() ? v.trim() : null, code]);
    }
    await client.query('commit');
    return { ok: true };
  } catch (e) { try { await client.query('rollback'); } catch (_) {} throw e; }
  finally { client.release(); }
}

module.exports = { fetchOrders, fetchByDistributor, fetchByDate, itemTotals, setDeleted, setStatus, STATUS_SQL, getPhoto, setWantDate, listDistributors, saveNames, saveMonthly, saveDiscounts, setPaid, setAdminNote, PAY_SQL };
