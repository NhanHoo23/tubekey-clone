import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { KEYS, loadJSON, saveJSON } from './lib/store';
import { DEFAULT_GEMINI_SELECTION } from './lib/gemini';
import { normalizeKeys } from './lib/sequentialKeys';
import { INTERNAL_MODE, BUILTIN_YT_KEYS, BUILTIN_GEMINI_KEYS } from './lib/builtin-keys';

const AppStateContext = createContext(null);

let toastSeq = 0;

export function AppStateProvider({ children }) {
  // ---- Toasts ----
  const [toasts, setToasts] = useState([]);
  const toast = useCallback((message, type = 'info', timeout = 4200) => {
    const id = ++toastSeq;
    setToasts((prev) => [...prev, { id, message, type }]);
    if (timeout > 0) {
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), timeout);
    }
    return id;
  }, []);
  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ---- API keys & model ----
  const [ytKeysText, setYtKeysText] = useState(() => String(localStorage.getItem(KEYS.ytKeys) || ''));
  const [geminiKeysText, setGeminiKeysText] = useState(() => String(localStorage.getItem(KEYS.geminiKeys) || ''));
  const [geminiSelection, setGeminiSelection] = useState(
    () => String(localStorage.getItem(KEYS.geminiModel) || DEFAULT_GEMINI_SELECTION)
  );
  const [geminiRotationEnabled, setGeminiRotationEnabled] = useState(
    () => loadJSON(KEYS.geminiRotationEnabled, false)
  );
  const [geminiRotationModels, setGeminiRotationModels] = useState(() =>
    loadJSON(KEYS.geminiRotationModels, [])
  );
  const [apiModalOpenRaw, setApiModalOpenRaw] = useState(false);
  // Chế độ nội bộ: key được nướng sẵn — khóa luôn modal Cài đặt API.
  const apiModalOpen = INTERNAL_MODE ? false : apiModalOpenRaw;
  const setApiModalOpen = useCallback(
    (open) => {
      if (INTERNAL_MODE && open) return;
      setApiModalOpenRaw(open);
    },
    []
  );

  const ytKeys = useMemo(
    () => (INTERNAL_MODE && BUILTIN_YT_KEYS.length ? BUILTIN_YT_KEYS : normalizeKeys(ytKeysText)),
    [ytKeysText]
  );
  const geminiKeys = useMemo(
    () => (INTERNAL_MODE && BUILTIN_GEMINI_KEYS.length ? BUILTIN_GEMINI_KEYS : normalizeKeys(geminiKeysText)),
    [geminiKeysText]
  );

  const persistKeys = useCallback(
    ({ yt, gemini }) => {
      if (yt !== undefined) {
        localStorage.setItem(KEYS.ytKeys, yt);
      }
      if (gemini !== undefined) {
        localStorage.setItem(KEYS.geminiKeys, gemini);
      }
    },
    []
  );

  const setKeys = useCallback(
    ({ yt, gemini }) => {
      if (yt !== undefined) setYtKeysText(yt);
      if (gemini !== undefined) setGeminiKeysText(gemini);
      persistKeys({ yt, gemini });
    },
    [persistKeys]
  );

  const updateGeminiSelection = useCallback((selection) => {
    setGeminiSelection(selection);
    localStorage.setItem(KEYS.geminiModel, selection);
  }, []);

  const updateGeminiRotation = useCallback((enabled, models) => {
    if (enabled !== undefined) {
      setGeminiRotationEnabled(enabled);
      saveJSON(KEYS.geminiRotationEnabled, enabled);
    }
    if (models !== undefined) {
      setGeminiRotationModels(models);
      saveJSON(KEYS.geminiRotationModels, models);
    }
  }, []);

  // Modal xem video (dùng chung các tab).
  const [videoPreview, setVideoPreview] = useState(null);
  const openVideoPreview = useCallback((videoId, title) => {
    setVideoPreview({ videoId, title });
  }, []);
  const closeVideoPreview = useCallback(() => setVideoPreview(null), []);

  const value = useMemo(
    () => ({
      toast,
      dismissToast,
      toasts,
      ytKeys,
      ytKeysText,
      geminiKeys,
      geminiKeysText,
      geminiSelection,
      geminiRotationEnabled,
      geminiRotationModels,
      setKeys,
      updateGeminiSelection,
      updateGeminiRotation,
      apiModalOpen,
      setApiModalOpen,
      videoPreview,
      openVideoPreview,
      closeVideoPreview
    }),
    [
      toast,
      dismissToast,
      toasts,
      ytKeys,
      ytKeysText,
      geminiKeys,
      geminiKeysText,
      geminiSelection,
      geminiRotationEnabled,
      geminiRotationModels,
      setKeys,
      updateGeminiSelection,
      updateGeminiRotation,
      apiModalOpen,
      setApiModalOpen,
      videoPreview,
      openVideoPreview,
      closeVideoPreview
    ]
  );

  return React.createElement(AppStateContext.Provider, { value }, children);
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState phải dùng bên trong AppStateProvider');
  return ctx;
}

// Hook bọc AbortController: trả về ref + hàm cancel.
export function useAbort() {
  const controllerRef = useRef(null);
  const start = useCallback(() => {
    controllerRef.current = new AbortController();
    return controllerRef.current.signal;
  }, []);
  const cancel = useCallback(() => {
    if (controllerRef.current) controllerRef.current.abort();
  }, []);
  return { start, cancel, signalRef: controllerRef };
}
