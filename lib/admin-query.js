const { getPool } = require('./db');

// 讀取訂單（含明細），依經銷商與關鍵字篩選
// d: ''=全部、'direct'=直接下單、'd01'…=指定經銷商；q: 姓名/電話/訂單編號關鍵字
// d='deleted' 只看已刪除；其餘只看未刪除
async function fetchOrders({ d = '', q = '' } = {}) {
  const where = [], params = [];
  where.push(d === 'deleted' ? 'o.deleted_at is not null' : 'o.deleted_at is null');
  if (d === 'direct') where.push('o.distributor_id is null');
  else if (/^d[0-9]{2,3}$/.test(d)) { params.push(d); where.push(`dist.code = $${params.length}`); }
  q = String(q || '').trim().slice(0, 50);
  if (q) {
    params.push('%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%');
    const p = `$${params.length}`;
    where.push(`(o.orderer_name ilike ${p} or o.receiver_name ilike ${p} or o.orderer_phone ilike ${p} or o.receiver_phone ilike ${p} or o.order_no ilike ${p})`);
  }
  const sql = `
    select o.id, o.order_no, o.created_at, dist.code as distributor_code, o.ship_method,
           o.orderer_name, o.orderer_phone, o.orderer_email, o.receiver_same, o.receiver_name, o.receiver_phone,
           o.want_date::text as want_date, o.zip, o.address,
           o.store1_name, o.store1_no, o.store2_name, o.store2_no, o.note,
           o.subtotal, o.shipping_fee, o.total, o.deleted_at,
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
    select dist.code, count(o.id)::int as orders, coalesce(sum(o.total), 0)::int as amount,
           coalesce(sum(o.subtotal), 0)::int as subtotal
    from nianchai.distributors dist
    left join nianchai.orders o on o.distributor_id = dist.id and o.deleted_at is null
    group by dist.code
    union all
    select null, count(*)::int, coalesce(sum(total), 0)::int, coalesce(sum(subtotal), 0)::int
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

module.exports = { fetchOrders, fetchByDistributor, itemTotals, setDeleted };
