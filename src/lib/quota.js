// Đếm quota YouTube API đã dùng — hiển thị ở thanh trạng thái dưới cùng.
// "Phiên này" nằm trong bộ nhớ (reset khi tải lại trang), "hôm nay" lưu localStorage
// và reset theo ngày giờ Pacific giống cách Google reset quota.

const KEY = 'tk_clone_quota_v1';
let sessionUnits = 0;

function pacificDay() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function readSaved() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function readQuota() {
  const day = pacificDay();
  const saved = readSaved();
  const total = saved && saved.day === day ? Number(saved.total || 0) : 0;
  return { session: sessionUnits, total };
}

export function addQuota(units) {
  const amount = Math.max(0, Math.round(Number(units) || 0));
  if (!amount) return;
  sessionUnits += amount;
  const day = pacificDay();
  const saved = readSaved();
  const total = (saved && saved.day === day ? Number(saved.total || 0) : 0) + amount;
  try {
    localStorage.setItem(KEY, JSON.stringify({ day, total }));
  } catch (_) {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent('tk-quota'));
  } catch (_) {
    /* ignore */
  }
}
