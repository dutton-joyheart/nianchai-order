const { Pool } = require('pg');

// 連線字串使用專用角色 nianchai_app，只能碰 nianchai schema。
// Supabase pooler 主機分 aws-0 / aws-1 兩種，若設定的主機回報 tenant not found，自動改試另一個。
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

async function resolvePool() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL 未設定');
  let lastErr;
  for (const u of candidates(url)) {
    const p = makePool(u);
    try {
      const c = await p.connect();
      c.release();
      pool = p; chosen = u.replace(/:[^:@/]+@/, ':***@');
      console.log('db host ok', chosen.split('@')[1]);
      return pool;
    } catch (e) {
      lastErr = e;
      console.error('db host failed', u.split('@')[1], e.message);
      p.end().catch(() => {});
    }
  }
  throw lastErr;
}

// 與原介面相容：getPool() 回傳有 connect / query 的物件
function getPool() {
  return {
    connect: async () => (await resolvePool()).connect(),
    query: async (...a) => (await resolvePool()).query(...a),
  };
}

module.exports = { getPool };
