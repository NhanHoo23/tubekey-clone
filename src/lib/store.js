// Helper lưu state vào localStorage (tương ứng các key youtube_* của bản gốc).

export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {
    /* ignore */
  }
}

export const KEYS = {
  ytKeys: 'youtube_api_keys',
  ytKeysHistory: 'youtube_api_keys_history',
  geminiKeys: 'youtube_gemini_api_key',
  geminiKeysHistory: 'youtube_gemini_api_keys_history',
  geminiModel: 'youtube_gemini_model',
  geminiRotationEnabled: 'youtube_gemini_model_rotation_enabled',
  geminiRotationModels: 'youtube_gemini_rotation_models',
  hunterConfig: 'youtube_hunter_config',
  hunterResults: 'youtube_hunter_results',
  hunterLimit: 'youtube_hunter_result_limit',
  trackingChannels: 'youtube_tracking_channels',
  spyProjects: 'youtube_spy_projects',
  videoHistory: 'youtube_video_projects',
  nicheHistory: 'youtube_niche_history',
  nicheSettings: 'youtube_niche_research_settings',
  lastNicheKeyword: 'youtube_last_niche_keyword'
};
