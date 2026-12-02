// Client Gemini API — hỗ trợ nhiều key xoay vòng + chọn model + preset mức suy luận.
import { runWithKeys, classifyError, apiError } from './sequentialKeys';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

// Preset mức suy luận gắn kèm model flash-lite (tương tự gemini-profiles.js gốc).
// gemini-2.5-flash-lite đã bị Google retire cho user mới → dùng 3.5 như bản gốc.
const PROFILE_MODEL = 'gemini-3.5-flash-lite';
export const THINKING_PRESETS = [
  { id: PROFILE_MODEL + '#high', name: '3.5 Flash-Lite (HIGH) — phân tích sâu', level: 'HIGH', model: PROFILE_MODEL, description: 'Suy luận cao; có thể chậm và tốn token hơn.' },
  { id: PROFILE_MODEL + '#medium', name: '3.5 Flash-Lite (MEDIUM) — cân bằng', level: 'MEDIUM', model: PROFILE_MODEL, description: 'Cân bằng độ sâu suy luận và tốc độ.' },
  { id: PROFILE_MODEL + '#low', name: '3.5 Flash-Lite (LOW) — nhanh, nhẹ', level: 'LOW', model: PROFILE_MODEL, description: 'Suy luận nhẹ, ưu tiên tốc độ.' }
];
export const DEFAULT_GEMINI_SELECTION = THINKING_PRESETS[2].id;

export function resolveSelection(selection) {
  const id = String(selection || DEFAULT_GEMINI_SELECTION);
  const preset = THINKING_PRESETS.find((p) => p.id === id);
  return preset
    ? { id, model: preset.model, level: preset.level }
    : { id, model: id, level: null };
}

function generationConfig(selection, base) {
  const profile = resolveSelection(selection);
  const config = { ...(base || {}) };
  if (profile.level) {
    config.thinkingConfig = { ...(config.thinkingConfig || {}) };
    delete config.thinkingConfig.thinkingBudget;
    config.thinkingConfig.thinkingLevel = profile.level;
  }
  return config;
}

export async function generateContent({
  keys,
  selection,
  rotationModels,
  prompt,
  systemInstruction,
  signal,
  onAttempt,
  json = false
}) {
  const profile = resolveSelection(selection);
  // Danh sách model: preset hiện thời, hoặc danh sách xoay model do người dùng chọn.
  const models = rotationModels && rotationModels.length ? rotationModels : [profile.model];
  const result = await runWithKeys(
    'gemini',
    keys,
    async (key) => {
      let quotaError = null;
      let modelError = null;
      for (const model of models) {
        try {
          const body = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: generationConfig(selection, json ? { responseMimeType: 'application/json' } : {})
          };
          if (systemInstruction) {
            body.systemInstruction = { parts: [{ text: systemInstruction }] };
          }
          const response = await fetch(`${BASE}/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal
          });
          if (!response.ok) {
            const data = await response.clone().json().catch(() => ({}));
            throw apiError(data, response.status);
          }
          const data = await response.json();
          const text =
            data &&
            data.candidates &&
            data.candidates[0] &&
            data.candidates[0].content &&
            data.candidates[0].content.parts
              ? data.candidates[0].content.parts.map((p) => p.text || '').join('')
              : '';
          return { text, model };
        } catch (error) {
          const reason = classifyError(error);
          if (reason.invalid) throw error;
          if (reason.advance) {
            quotaError = error;
            continue;
          }
          if (reason.model) {
            modelError = error;
            continue;
          }
          throw error;
        }
      }
      const failure = quotaError || modelError;
      if (failure) {
        const failureText = String(failure.message || '');
        if (/high demand|overloaded|service unavailable|try again later/i.test(failureText)) {
          const error = new Error('Model AI đang quá tải lúc này (high demand), vui lòng thử lại sau.');
          error.status = failure.status;
          throw error;
        }
      }
      throw failure || new Error('Không gọi được model AI đã chọn.');
    },
    { signal, onAttempt, noRetry: false }
  );
  return result.value;
}

// Trích JSON từ câu trả lời AI (chấp nhận ```json ...``` hoặc văn bản xung quanh).
export function extractJson(text) {
  if (!text) return null;
  const trimmed = String(text).trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(raw);
  } catch (_) {
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    const firstArr = raw.indexOf('[');
    if (first !== -1 && (firstArr === -1 || first < firstArr)) {
      try {
        return JSON.parse(raw.slice(first, last + 1));
      } catch (_) {
        /* ignore */
      }
    }
    if (firstArr !== -1) {
      const lastArr = raw.lastIndexOf(']');
      try {
        return JSON.parse(raw.slice(firstArr, lastArr + 1));
      } catch (_) {
        /* ignore */
      }
    }
    return null;
  }
}
