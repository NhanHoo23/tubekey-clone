// Engine xoay vòng key tròn (circular failover) — tái hiện hành vi quan sát được
// của sequential-keys.js bản gốc: thứ tự cố định, không random; quota theo ngày
// giờ Pacific; cooldown 60s khi đã thử hết một vòng; persist localStorage.

import { addQuota } from './quota';

const SLOT_PREFIX = 'tk_clone_sequential_v1_';
const COOLDOWN_MS = 60000;
const memory = Object.create(null);
const queues = Object.create(null);

export function normalizeKeys(input) {
  const values = Array.isArray(input) ? input : String(input || '').split(/[\r\n,;]+/);
  return Array.from(
    new Set(values.map((v) => String(v || '').trim()).filter(Boolean))
  );
}

function fingerprint(keys) {
  const text = JSON.stringify(keys);
  let a = 2166136261;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ text.charCodeAt(i);
  }
  return (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16);
}

// Cả YouTube và Gemini reset quota hằng ngày theo giờ Mỹ (Pacific, có DST).
function quotaDay() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function slot(provider, keys) {
  return SLOT_PREFIX + provider + '_' + fingerprint(keys);
}

function readState(provider, keys) {
  const name = slot(provider, keys);
  let state = memory[name];
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(name) || 'null');
  } catch (_) {
    /* ignore */
  }
  if (saved && typeof saved === 'object' && (!state || Number(saved.revision || 0) >= Number(state.revision || 0))) {
    state = saved;
  }
  const day = quotaDay();
  if (!state || state.day !== day || state.count !== keys.length) {
    state = { day, count: keys.length, cursor: 0 };
  }
  const cursor = Number(state.cursor);
  state.cursor = keys.length && Number.isFinite(cursor) ? Math.max(0, Math.floor(cursor)) % keys.length : 0;
  state.retryAt = Number.isFinite(Number(state.retryAt)) ? Math.max(0, Number(state.retryAt)) : 0;
  memory[name] = state;
  return state;
}

function writeState(provider, keys, state) {
  const name = slot(provider, keys);
  state.revision = Math.max(Date.now(), Number(state.revision || 0) + 1);
  memory[name] = state;
  try {
    localStorage.setItem(name, JSON.stringify(state));
  } catch (_) {
    /* ignore */
  }
}

export function peekKey(provider, input) {
  const keys = normalizeKeys(input);
  const state = readState(provider, keys);
  const retryAfterMs = Math.max(0, state.retryAt - Date.now());
  return {
    key: keys[state.cursor] || '',
    index: state.cursor,
    total: keys.length,
    exhausted: !keys.length || retryAfterMs > 0,
    retryAfterMs
  };
}

export function resetRotation(provider, input) {
  const keys = normalizeKeys(input);
  const previous = readState(provider, keys);
  writeState(provider, keys, {
    day: quotaDay(),
    count: keys.length,
    cursor: 0,
    retryAt: 0,
    revision: previous.revision,
    resetRevision: Math.max(Date.now(), Number(previous.revision || 0) + 1)
  });
}

export function apiError(data, status) {
  const source = data && data.error ? data.error : data || {};
  const error = new Error(source.message || 'API HTTP ' + status);
  error.status = Number(status || source.code) || 0;
  error.apiData = data;
  return error;
}

// Phân loại lỗi: advance (chuyển key tiếp), retry (thử lại key này), model (đổi model).
export function classifyError(error) {
  const status = Number(error && (error.status || error.code)) || 0;
  const text =
    String((error && error.message) || error || '') +
    ' ' +
    JSON.stringify((error && (error.apiData || error.error)) || {});
  const lower = text.toLowerCase();
  if (error && error.name === 'AbortError') return { advance: false, retry: false, model: false };
  const invalidKey =
    /api_key_invalid|api key not valid|invalid api key|keyinvalid|api key expired|key expired|api_key_service_blocked|api_key_http_referrer_blocked|iprefererblocked|accessnotconfigured|service_disabled/.test(
      lower
    );
  const quota =
    status === 429 ||
    /quotaexceeded|dailylimitexceeded|ratelimitexceeded|resource_exhausted|exceeded.*quota|quota.*exceeded|too many requests/.test(
      lower
    );
  const unavailableKey = /api has not been used|api.*is disabled|key.*(?:blocked|revoked)|api key.*(?:permission|restriction)/.test(lower);
  // Model overload: "This model is currently experiencing high demand. Spikes in demand are usually temporary."
  const overloaded =
    status === 503 ||
    /high demand|demand spikes|service unavailable|temporarily unavailable|try again later|overloaded/i.test(lower);
  const model =
    (/model/.test(lower) && (/not found|not supported|unsupported|not available|permission|access|denied/.test(lower) || status === 404));
  return {
    advance: invalidKey || quota || unavailableKey,
    invalid: invalidKey || unavailableKey,
    retry: status === 408 || (status >= 500 && status <= 599) || overloaded,
    overloaded,
    model
  };
}

async function attemptWithRetry(task, signal) {
  for (let retry = 0; ; retry++) {
    if (signal && signal.aborted) throw new DOMException('Đã dừng yêu cầu.', 'AbortError');
    try {
      return await task();
    } catch (error) {
      const reason = classifyError(error);
      if (!reason.retry || retry >= 1) throw error;
      const status = Number(error && (error.status || error.code)) || 0;
      const delay = status >= 500 || reason.overloaded ? 8000 : 600;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

function withLock(name, task, signal) {
  if (navigator && navigator.locks && navigator.locks.request) {
    const options = { mode: 'exclusive' };
    if (signal) options.signal = signal;
    return navigator.locks.request(name, options, task);
  }
  const previous = queues[name] || Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  queues[name] = current.catch(() => {});
  return current;
}

function exhaustedError(provider, total, retryAt, lastError) {
  const retryAfterMs = Math.max(0, retryAt - Date.now());
  const label = provider === 'youtube' ? 'YouTube' : 'AI';
  const error = new Error(
    `Đã thử một vòng ${total} key ${label} theo thứ tự nhưng chưa có key dùng được. Chờ ${Math.ceil(
      retryAfterMs / 1000
    )} giây rồi thử lại; hệ thống sẽ tiếp tục theo thứ tự, không chọn ngẫu nhiên.` +
      (lastError ? ' Lỗi cuối: ' + lastError.message : '')
  );
  error.keysExhausted = true;
  error.retryAfterMs = retryAfterMs;
  return error;
}

// Chạy task(key, index) xoay vòng qua tất cả key đúng thứ tự, mỗi key tối đa 1 lần/yêu cầu.
export async function runWithKeys(provider, input, task, options = {}) {
  const keys = normalizeKeys(input);
  if (!keys.length) throw new Error(`Chưa có key ${provider === 'youtube' ? 'YouTube' : 'AI'}.`);
  return withLock(
    slot(provider, keys),
    async () => {
      if (options.signal && options.signal.aborted) throw new DOMException('Đã dừng yêu cầu.', 'AbortError');
      const state = readState(provider, keys);
      const firstIndex = state.cursor;
      const startedDay = state.day;
      const resetRevision = state.resetRevision || 0;
      let lastError = null;
      let retryAt = 0;
      if (state.retryAt > Date.now()) throw exhaustedError(provider, keys.length, state.retryAt);

      for (let tried = 0; tried < keys.length; tried++) {
        if (options.signal && options.signal.aborted) throw new DOMException('Đã dừng yêu cầu.', 'AbortError');
        const index = (firstIndex + tried) % keys.length;
        const key = keys[index];
        if (options.onAttempt) options.onAttempt(key, index);
        try {
          const value = options.noRetry
            ? await task(key, index)
            : await attemptWithRetry(() => task(key, index), options.signal);
          return { value, key, index };
        } catch (error) {
          if (!classifyError(error).advance) throw error;
          lastError = error;
          const latest = readState(provider, keys);
          const nextIndex = (index + 1) % keys.length;
          const exhausted = tried + 1 === keys.length;
          retryAt = exhausted ? Date.now() + COOLDOWN_MS : 0;
          if (
            latest.day === startedDay &&
            (latest.resetRevision || 0) === resetRevision &&
            latest.cursor === index &&
            latest.revision === state.revision
          ) {
            latest.cursor = nextIndex;
            latest.retryAt = retryAt;
            writeState(provider, keys, latest);
          }
          state.revision = latest.revision;
          if (options.onAdvance) {
            options.onAdvance(error, key, index, { nextIndex, wrapped: nextIndex === 0, exhausted });
          }
        }
      }
      throw exhaustedError(provider, keys.length, retryAt, lastError);
    },
    options.signal
  );
}

// Fetch YouTube Data API kèm xoay key: tự gắn ?key= và bỏ key lỗi.
export async function fetchYoutube(url, init, keysInput, options = {}) {
  if (init && init.signal) options.signal = init.signal;
  const result = await runWithKeys(
    'youtube',
    keysInput,
    async (key) => {
      const target = new URL(String(url));
      target.searchParams.set('key', key);
      if (options.onRequest) options.onRequest(target);
      const response = await fetch(target.toString(), init);
      if (!response.ok) {
        const data = await response.clone().json().catch(() => ({}));
        throw apiError(data, response.status);
      }
      // search tốn 100 unit, các endpoint còn lại 1 unit.
      addQuota(target.pathname.endsWith('/search') ? 100 : 1);
      return response;
    },
    options
  );
  return result.value;
}

export function maskKey(key) {
  const text = String(key || '');
  if (!text) return '';
  if (text.length <= 10) return text.slice(0, 2) + '****';
  return text.slice(0, 6) + '...' + text.slice(-4);
}
