// Chế độ nội bộ điều khiển bằng file .env.local (KHÔNG commit) — xem .env.example.
// Không có .env.local → app chạy chế độ BYOK (người dùng tự nhập key qua Cài đặt API).
// Có .env.local với VITE_INTERNAL_MODE=true → key được nướng sẵn, UI Cài đặt API bị ẩn.

const env = import.meta.env || {};
const parseList = (value) =>
  String(value || '')
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export const INTERNAL_MODE = String(env.VITE_INTERNAL_MODE || '').toLowerCase() === 'true';
export const BUILTIN_YT_KEYS = parseList(env.VITE_YT_KEYS);
export const BUILTIN_GEMINI_KEYS = parseList(env.VITE_GEMINI_KEYS);
