const { getPool } = require('./db');

// 讀取訂單（含明細），依經銷商與關鍵字篩選
// d: ''=全部、'direct'=直接下單、'd01'…=指定經銷商；q: 姓名/電話/訂單編號關鍵字
// d='deleted' 只看已刪除；其餘只看未刪除
// s: ''=全部、'open'=未完成、'done'=已完成
// w: ''=全部日期、'none'=未指定、'YYYY-MM-DD'=指定希望日期
async function fetchOrders({ d = '', q = '', s = '', w = '' } = {}) {
  const where = [], params = [];
  if (w === 'none') where.push('o.want_date is null');
  else if (/^\d{4}-\d{2}-\d{2}$/.test(w)) { params.push(w); where.push(`o.want_date = $${params.length}::date`); }
  where.push(d === 'deleted' ? 'o.deleted_at is not null' : 'o.deleted_at is null');
  if (s === 'open') where.push('o.completed_at is null');
  else if (s === 'done') where.push('o.completed_at is not null');
  if (d === 'direct') where.push('o.distributor_id is null');
  else if (/^d[0-9]{2,3}$/.test(d)) { params.push(d); where.push(`dist.code = $${params.length}`); }
  q = String(q || '').trim().slice(0, 50);
  if (q) {
    params.push('%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%');
    const p = `$${params.length}`;
    where.push(`(o.orderer_name ilike ${p} or o.receiver_name ilike ${p} or o.orderer_phone ilike ${p} or o.receiver_phone ilike ${p} or o.order_no ilike ${p})`);
  }
  const sql = `
    select o.id, o.order_no, o.created_at, dist.code as distributor_code, dist.name as distributor_name, o.ship_method,
           o.orderer_name, o.orderer_phone, o.orderer_email, o.receiver_same, o.receiver_name, o.receiver_phone,
           o.want_date::text as want_date, o.zip, o.address,
           o.store1_name, o.store1_no, o.store2_name, o.store2_no, o.note,
           o.subtotal, o.shipping_fee, o.total, o.deleted_at, o.completed_at,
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
    select dist.code, dist.name, count(o.id)::int as orders, coalesce(sum(o.total), 0)::int as amount,
           coalesce(sum(o.subtotal), 0)::int as subtotal
    from nianchai.distributors dist
    left join nianchai.orders o on o.distributor_id = dist.id and o.deleted_at is null
    group by dist.code, dist.name
    union all
    select null, null, count(*)::int, coalesce(sum(total), 0)::int, coalesce(sum(subtotal), 0)::int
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
           count(o.completed_at)::int as done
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

// 標示完成或改回未完成（已刪除的訂單不可改）
async function setCompleted(id, done) {
  const r = await getPool().query(
    `update nianchai.orders set completed_at = ${done ? 'now()' : 'null'}
     where id = $1 and deleted_at is null and completed_at is ${done ? 'null' : 'not null'} returning order_no`, [id]);
  return r.rowCount ? r.rows[0].order_no : null;
}

// 經銷商名稱：列出與批次儲存（只改 name，空字串 = 清除）
async function listDistributors() {
  const r = await getPool().query('select code, name, is_active from nianchai.distributors order by code');
  return r.rows;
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

module.exports = { fetchOrders, fetchByDistributor, fetchByDate, itemTotals, setDeleted, setCompleted, setWantDate, listDistributors, saveNames };
