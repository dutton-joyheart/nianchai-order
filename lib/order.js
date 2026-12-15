const catalog = require('./catalog.json');

const FREE_SHIPPING_OVER = 1800; // 單筆超過 1800 元免運
const HOME_FEE = 225;

const SHIP_METHODS = {
  '快遞宅配': '快遞宅配',
  '7-11 冷凍交貨便': '7-11 冷凍交貨便',
};
function normalizeShip(v) {
  if (typeof v !== 'string') return null;
  if (SHIP_METHODS[v]) return SHIP_METHODS[v];
  if (v.startsWith('自取')) return '自取';
  return null;
}

// 運費規則：宅配與 7-11 冷凍交貨便，單筆超過 1800 免運，未達收 225；自取免運
const FEE_SHIPS = new Set(['快遞宅配', '7-11 冷凍交貨便']);
function shippingFee(ship, subtotal) {
  return FEE_SHIPS.has(ship) && subtotal > 0 && subtotal <= FREE_SHIPPING_OVER ? HOME_FEE : 0;
}

// 經銷商折扣：discount = 88 代表 88 折（付 88%），只打在商品上；運費依「折扣後」金額判斷。
// 若打折後加上運費反而比不打折還貴，就以不打折的金額為準（客人不吃虧）。
function price(ship, subtotal, discount) {
  const fee0 = shippingFee(ship, subtotal);
  const plain = { discount: null, discountAmount: 0, fee: fee0, total: subtotal + fee0 };
  if (!Number.isInteger(discount) || discount < 50 || discount > 99) return plain;
  const amt = Math.round(subtotal * (100 - discount) / 100);
  const after = subtotal - amt, fee = shippingFee(ship, after);
  const d = { discount, discountAmount: amt, fee, total: after + fee };
  return d.total <= plain.total ? d : plain;
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const PHONE_RE = /^[0-9+\-() #]{6,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const { inRange } = require('./dates');
const DATE_LABEL = { '快遞宅配': '希望到貨日期', '7-11 冷凍交貨便': '希望到店日期', '自取': '希望取貨日期' };

// 驗證並重算；回傳 { error } 或 { value }
// range: { start, end } 可選日期區間（必填日期須落在其中）
function validate(body, range) {
  if (!body || typeof body !== 'object') return { error: '資料格式錯誤' };

  const ship = normalizeShip(body.ship);
  if (!ship) return { error: '請選擇取貨方式' };

  const name = str(body.name, 50), phone = str(body.phone, 20), email = str(body.email, 100);
  if (!name || !phone) return { error: '請填寫訂購人姓名與電話' };
  if (!PHONE_RE.test(phone)) return { error: '訂購人電話格式不正確' };
  if (email && !EMAIL_RE.test(email)) return { error: 'Email 格式不正確' };

  const same = body.same !== false;
  let rname = name, rphone = phone;
  if (!same) {
    rname = str(body.rname, 50); rphone = str(body.rphone, 20);
    if (!rname || !rphone) return { error: '請填寫收件人姓名與電話，或勾選「同訂購人」' };
    if (!PHONE_RE.test(rphone)) return { error: '收件人電話格式不正確' };
  }

  const v = { ship, name, phone, email: email || null, same, rname, rphone,
    wantDate: null, zip: null, address: null,
    s1n: null, s1i: null, s2n: null, s2i: null,
    note: str(body.note, 500) || null };

  if (ship === '快遞宅配') {
    v.zip = str(body.zip, 5); v.address = str(body.addr, 200);
    if (!v.zip || !v.address) return { error: '請填寫宅配郵遞區號與地址' };
  } else if (ship === '7-11 冷凍交貨便') {
    v.s1n = str(body.s1n, 50); v.s1i = str(body.s1i, 20);
    if (!v.s1n || !v.s1i) return { error: '請填寫 7-11 門市店名與店號' };
    v.s2n = str(body.s2n, 50) || null; v.s2i = str(body.s2i, 20) || null;
  }

  // 希望日期：三種取貨方式都必填，且須在可選區間內
  const wd = str(body.rdate, 10);
  if (!wd) return { error: `請選擇${DATE_LABEL[ship]}` };
  if (!range || !inRange(wd, range)) return { error: `${DATE_LABEL[ship]}不在可選範圍內，請重新整理頁面後再選一次` };
  v.wantDate = wd;

  // 商品：只取 id 與數量，價格與名稱一律以伺服器價目表為準
  if (!Array.isArray(body.items) || body.items.length === 0) return { error: '請先選擇商品' };
  if (body.items.length > 80) return { error: '商品項目過多' };
  const seen = new Set(), items = [];
  for (const it of body.items) {
    const id = it && it.id, qty = it && it.qty;
    if (typeof id !== 'string' || !catalog[id]) return { error: '商品資料有誤，請重新整理頁面' };
    if (seen.has(id)) return { error: '商品重複，請重新整理頁面' };
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return { error: '商品數量有誤' };
    seen.add(id);
    const { name: n, price } = catalog[id];
    items.push({ code: id, name: n, price, qty, line: price * qty });
  }
  v.items = items;
  v.subtotal = items.reduce((a, i) => a + i.line, 0);
  v.fee = shippingFee(ship, v.subtotal);
  v.total = v.subtotal + v.fee;
  return { value: v };
}

module.exports = { DATE_LABEL, validate, shippingFee, price, normalizeShip, FREE_SHIPPING_OVER, HOME_FEE };
