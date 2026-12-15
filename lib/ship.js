const { getPool } = require('./db');

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 1500000;

// 訂單編號正規化：接受 N1213-0011、n1213-0011、1213-0011、N12130011
function normalizeNo(s) {
  const m = String(s || '').trim().toUpperCase().replace(/\s+/g, '').match(/^N?(\d{4})-?(\d{4,6})$/);
  return m ? `N${m[1]}-${m[2]}` : null;
}

// 出貨人員看到的訂單資料（撿貨／出貨所需）
async function getShipOrder(no, db = getPool()) {
  const r = await db.query(`
    select o.id, o.order_no, o.want_date::text as want_date, o.ship_method,
           o.receiver_name, o.receiver_phone, o.zip, o.address,
           o.store1_name, o.store1_no, o.store2_name, o.store2_no, o.note,
           o.subtotal, o.shipping_fee, o.total,
           o.picked_at, o.shipped_at, o.deleted_at,
           case when o.paid_at is not null then 'paid' when coalesce(dist.monthly, false) then 'monthly' else 'unpaid' end as pay,
           dist.code as distributor_code, dist.name as distributor_name,
           coalesce((select json_agg(json_build_object('name', i.item_name, 'qty', i.qty) order by i.id)
                     from nianchai.order_items i where i.order_id = o.id), '[]'::json) as items,
           (select count(*) from nianchai.shipment_photos p where p.order_id = o.id)::int as photo_count
    from nianchai.orders o left join nianchai.distributors dist on dist.id = o.distributor_id
    where o.order_no = $1`, [no]);
  return r.rows[0] || null;
}

// 撿貨／出貨：條件式更新，重複送出只會記錄一次（changed=false）
const ACT_SQL = {
  pick: `update nianchai.orders set picked_at = now()
         where order_no = $1 and deleted_at is null and picked_at is null and shipped_at is null`,
  ship: `update nianchai.orders set picked_at = coalesce(picked_at, now()), shipped_at = now()
         where order_no = $1 and deleted_at is null and shipped_at is null`,
};
async function act(no, action) {
  const sql = ACT_SQL[action];
  if (!sql) throw new Error('bad action');
  const db = getPool();
  const r = await db.query(sql, [no]);
  return { changed: r.rowCount > 0, order: await getShipOrder(no, db) };
}

// 新增物流單照片；回傳 { id } 或 { error }
async function addPhoto(no, mime, buf) {
  const db = getPool();
  const r = await db.query(`
    insert into nianchai.shipment_photos (order_id, mime, data)
    select o.id, $2, $3 from nianchai.orders o
    where o.order_no = $1 and o.deleted_at is null
      and (select count(*) from nianchai.shipment_photos p where p.order_id = o.id) < ${MAX_PHOTOS}
    returning id`, [no, mime, buf]);
  if (r.rowCount) return { id: r.rows[0].id };
  const o = await getShipOrder(no, db);
  if (!o) return { error: '找不到這張訂單', code: 404 };
  if (o.deleted_at) return { error: '此訂單已取消，不能上傳照片', code: 409 };
  return { error: `每張訂單最多 ${MAX_PHOTOS} 張照片`, code: 409 };
}

module.exports = { normalizeNo, getShipOrder, act, addPhoto, MAX_PHOTOS, MAX_PHOTO_BYTES };
