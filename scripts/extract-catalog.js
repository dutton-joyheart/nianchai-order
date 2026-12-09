// 從前台 public/index.html 抽出價目表，產生 lib/catalog.json（伺服器端驗價用）
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const m = html.match(/const SETS=[\s\S]*?const ALL=[\s\S]*?\];\n/);
if (!m) throw new Error('找不到價目表');
const ctx = {};
vm.runInNewContext(m[0] + ';this.SETS=SETS;this.PICKS=PICKS;this.ALL=ALL;', ctx);
const cat = {};
ctx.SETS.forEach(s => cat[s.id] = { name: s.n, price: s.p });
ctx.PICKS.forEach(([i, n, p]) => cat['P' + i] = { name: n, price: p });
ctx.ALL.forEach(([, arr]) => arr.forEach(([id, n, p]) => cat[id] = { name: n, price: p }));
fs.writeFileSync(path.join(__dirname, '../lib/catalog.json'), JSON.stringify(cat, null, 1));
console.log('items:', Object.keys(cat).length);
