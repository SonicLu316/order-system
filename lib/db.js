/* 資料庫連線：只在後端使用，金鑰從 .env 讀取 */
const { createClient } = require('@supabase/supabase-js');

let client = null;

// 取得 Supabase 連線（第一次呼叫時建立，之後共用同一個）
function getDb() {
  if (!client) {
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

module.exports = { getDb };
