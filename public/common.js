/* 三個頁面共用的小工具：狀態文字、金額、台灣時間、呼叫後端 */

const POLL_MS = 5000; // 客人頁、廚房頁每 5 秒查一次

/* 訂單狀態：只能照順序往下走（沿用原型 data.js） */
const STATUS = {
  pending:   { label: '待接單', customerText: '訂單已送出，等廚房接單', next: 'preparing', action: '接單' },
  preparing: { label: '準備中', customerText: '準備中',                 next: 'completed', action: '已送餐' },
  completed: { label: '已完成', customerText: '訂單已完成，請到櫃檯結帳', next: null,        action: null },
};

// 把金額顯示成 NT$180
function money(n) { return 'NT$' + n; }

const twFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// 把時間顯示成台灣時間的「時:分」，例如 12:05
function timeText(iso) {
  const parts = twFormat.formatToParts(iso ? new Date(iso) : new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return get('hour') + ':' + get('minute');
}

// 把文字裡的特殊符號換掉，避免資料庫裡的文字被當成網頁程式碼
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 呼叫後端 API：成功回傳資料；失敗丟出錯誤，network＝連不上，status＝後端回的狀態碼
async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      ...options,
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch (_) {
    const e = new Error('連不上伺服器'); e.network = true; throw e;
  }
  let data = null;
  try { data = await res.json(); } catch (_) { /* 回應不是 JSON */ }
  if (!res.ok) {
    const e = new Error((data && data.error) || '伺服器發生問題');
    e.status = res.status;
    throw e;
  }
  return data;
}
