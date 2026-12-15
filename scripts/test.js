const assert = require('assert');
const fs = require('fs'), path = require('path');
const { validate: _validate, shippingFee } = require('../lib/order');
const R = { start: '2027-01-18', end: '2027-01-27' };
const validate = b => _validate(b, R);
const dates = require('../lib/dates');
const catalog = require('../lib/catalog.json');

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const base = () => ({ ship: '快遞宅配', name: '王小明', phone: '0912-345678', same: true,
  zip: '300', addr: '新竹市東區某路1號', rdate: '2027-01-20', items: [{ id: 'S1', qty: 1 }] });

t('目錄與前台一致（70 項）', () => assert.strictEqual(Object.keys(catalog).length, 70));
t('伺服器價格為準，忽略前端傳來的價格', () => {
  const b = base(); b.items = [{ id: 'A01', qty: 2, price: 1, name: 'hack' }];
  const { value } = validate(b); assert.strictEqual(value.subtotal, 198); assert.strictEqual(value.items[0].name, '招牌豆干');
});
t('宅配與 7-11：1800 以下收 225，超過免運；自取免運', () => {
  assert.strictEqual(shippingFee('快遞宅配', 1800), 225);
  assert.strictEqual(shippingFee('快遞宅配', 1801), 0);
  assert.strictEqual(shippingFee('7-11 冷凍交貨便', 1800), 225);
  assert.strictEqual(shippingFee('7-11 冷凍交貨便', 1801), 0);
  assert.strictEqual(shippingFee('自取', 100), 0);
});
t('S1 2100 免運、S3 1700 收運費', () => {
  assert.strictEqual(validate(base()).value.total, 2100);
  const b = base(); b.items = [{ id: 'S3', qty: 1 }]; assert.strictEqual(validate(b).value.total, 1925);
});
t('未知商品、重複、數量不合法被拒', () => {
  let b = base(); b.items = [{ id: 'ZZ', qty: 1 }]; assert.ok(validate(b).error);
  b = base(); b.items = [{ id: 'S1', qty: 1 }, { id: 'S1', qty: 1 }]; assert.ok(validate(b).error);
  b = base(); b.items = [{ id: 'S1', qty: 0 }]; assert.ok(validate(b).error);
  b = base(); b.items = [{ id: 'S1', qty: 100 }]; assert.ok(validate(b).error);
  b = base(); b.items = [{ id: 'S1', qty: 1.5 }]; assert.ok(validate(b).error);
  b = base(); b.items = []; assert.ok(validate(b).error);
});
t('必填欄位檢查', () => {
  let b = base(); b.name = ''; assert.ok(validate(b).error);
  b = base(); b.phone = 'abc'; assert.ok(validate(b).error);
  b = base(); b.addr = ''; assert.ok(validate(b).error);
  b = base(); b.same = false; assert.ok(validate(b).error);
  b = base(); b.email = 'bad'; assert.ok(validate(b).error);
  b = base(); b.ship = '宅急便'; assert.ok(validate(b).error);
});
t('7-11 與自取', () => {
  let b = base(); b.ship = '7-11 冷凍交貨便'; assert.ok(validate(b).error);
  b.s1n = '星都心'; b.s1i = '123456'; assert.ok(validate(b).value);
  b = base(); b.ship = '自取（711 星都心門市門口）'; assert.strictEqual(validate(b).value.ship, '自取');
});
t('希望日期：三種取貨方式都必填、須在區間內', () => {
  for (const ship of ['快遞宅配', '7-11 冷凍交貨便', '自取']) {
    const b = { ...base(), ship, s1n: '星都心', s1i: '123' };
    assert.strictEqual(validate(b).value.wantDate, '2027-01-20');
    let x = { ...b, rdate: '' }; assert.ok(/請選擇希望/.test(validate(x).error), ship);
    x = { ...b, rdate: '2027-01-17' }; assert.ok(validate(x).error);
    x = { ...b, rdate: '2027-01-28' }; assert.ok(validate(x).error);
    x = { ...b, rdate: '2027-01-18' }; assert.ok(validate(x).value);
    x = { ...b, rdate: '2027-01-27' }; assert.ok(validate(x).value);
  }
  assert.ok(_validate(base(), null).error, '沒有區間時一律拒絕');
  assert.ok(/希望取貨日期/.test(validate({ ...base(), ship: '自取', rdate: '' }).error));
  assert.ok(/希望到店日期/.test(validate({ ...base(), ship: '7-11 冷凍交貨便', s1n: 'a', s1i: '1', rdate: '' }).error));
});
t('日期區間檢查', () => {
  assert.strictEqual(dates.checkRange('2027-01-18', '2027-01-27'), null);
  assert.ok(dates.checkRange('2027-01-27', '2027-01-18'));
  assert.ok(dates.checkRange('2027-02-30', '2027-03-01'), '不存在的日期');
  assert.ok(dates.checkRange('2027-01-01', '2027-03-15'), '超過 60 天');
  assert.strictEqual(dates.checkRange('2027-01-01', '2027-03-01'), null);
  assert.ok(dates.checkRange('x', '2027-01-01'));
  assert.ok(!dates.inRange("2027-01-20' or 1=1", R));
});
t('收件人同訂購人時複製訂購人資料', () => {
  const v = validate(base()).value; assert.strictEqual(v.rname, '王小明');
});
t('前台頁面不含密碼或金鑰', () => {
  const h = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8') + fs.readFileSync(path.join(__dirname, '../public/admin.html'), 'utf8');
  assert.ok(!/supabase|DATABASE_URL|service_role|postgres:/i.test(h));
});
t('前台價目表與 catalog.json 一致', () => {
  const before = fs.readFileSync(path.join(__dirname, '../lib/catalog.json'), 'utf8');
  require('child_process').execSync('node ' + path.join(__dirname, 'extract-catalog.js'));
  assert.strictEqual(fs.readFileSync(path.join(__dirname, '../lib/catalog.json'), 'utf8'), before);
});

// 登入 / Cookie
process.env.ADMIN_PASSWORD = 'x'.repeat(20); process.env.SESSION_SECRET = 'y'.repeat(40);
const auth = require('../lib/auth');
t('密碼比對與 session cookie', () => {
  assert.ok(auth.checkPassword('x'.repeat(20))); assert.ok(!auth.checkPassword('nope'));
  const tok = auth.makeToken();
  assert.ok(auth.isAuthed({ headers: { cookie: 'nc_admin=' + tok } }));
  assert.ok(!auth.isAuthed({ headers: { cookie: 'nc_admin=' + tok.slice(0, -2) + 'aa' } }));
  assert.ok(!auth.isAuthed({ headers: {} }));
  assert.ok(!auth.isAuthed({ headers: { cookie: 'nc_admin=1.' + 'a'.repeat(64) } }));
});
console.log(n + ' tests passed');

// 經銷商折扣計算
{
  const assert = require('assert'); const { price } = require('../lib/order');
  assert.deepStrictEqual(price('快遞宅配', 3800, null), { discount: null, discountAmount: 0, fee: 0, total: 3800 });
  assert.deepStrictEqual(price('快遞宅配', 3800, 88), { discount: 88, discountAmount: 456, fee: 0, total: 3344 });
  assert.deepStrictEqual(price('快遞宅配', 2100, 88), { discount: 88, discountAmount: 252, fee: 0, total: 1848 }, '折後 1848 仍超過 1800，免運');
  assert.deepStrictEqual(price('快遞宅配', 1898, 88), { discount: 88, discountAmount: 228, fee: 225, total: 1895 }, '折後 1670 未達 1800，收運費但仍比原價便宜');
  // 打折反而比較貴 → 不打折
  assert.strictEqual(price('7-11 冷凍交貨便', 1850, 88).discount, null);
  assert.strictEqual(price('7-11 冷凍交貨便', 1850, 88).total, 1850);
  // 自取不收運費，永遠打折
  assert.deepStrictEqual(price('自取', 1850, 88), { discount: 88, discountAmount: 222, fee: 0, total: 1628 });
  // 四捨五入；不合法折扣視為不打折
  assert.strictEqual(price('自取', 99, 88).discountAmount, 12);
  for (const bad of [0, 100, 8, '88', 88.5]) assert.strictEqual(price('自取', 1000, bad).discount, null);
  // 原價 1801~1874 的宅配都不會因打折變貴
  for (let s = 1700; s <= 2100; s++) assert.ok(price('快遞宅配', s, 88).total <= price('快遞宅配', s, null).total, s);
  console.log('ok - 經銷商折扣計算');
}
