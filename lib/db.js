const { Pool } = require('pg');

// 連線字串使用專用角色 nianchai_app，只能碰 nianchai schema。
// Supabase pooler 主機分 aws-0 / aws-1 兩種；兩個同時試，用先連上的那個。
let pool, chosen;

function candidates(url) {
  const out = [url];
  const m = url.match(/@aws-(\d)-/);
  if (m) for (const n of ['0', '1']) if (n !== m[1]) out.push(url.replace(/@aws-\d-/, `@aws-${n}-`));
  return out;
}

function makePool(url) {
  return new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 1,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000,
  });
}

// 所有候選主機同時嘗試，用最先連上的那台（不必等錯的那台失敗才換下一台）
let resolving;
async function resolvePool() {
  if (pool) return pool;
  if (resolving) return resolving;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL 未設定');
  const tries = candidates(url).map(u => {
    const p = makePool(u);
    return p.connect().then(c => { c.release(); return { p, u }; }, e => {
      console.error('db host failed', u.split('@')[1], e.message);
      p.end().catch(() => {});
      throw e;
    });
  });
  resolving = Promise.any(tries).then(({ p, u }) => {
    pool = p; chosen = u.replace(/:[^:@/]+@/, ':***@');
    console.log('db host ok', chosen.split('@')[1]);
    // 其他也連上的主機關掉
    tries.forEach(t => t.then(r => { if (r.p !== p) r.p.end().catch(() => {}); }, () => {}));
    return pool;
  }, agg => { resolving = null; throw (agg.errors && agg.errors[agg.errors.length - 1]) || agg; });
  return resolving;
}

// 與原介面相容：getPool() 回傳有 connect / query 的物件
function getPool() {
  return {
    connect: async () => (await resolvePool()).connect(),
    query: async (...a) => (await resolvePool()).query(...a),
  };
}

module.exports = { getPool };
