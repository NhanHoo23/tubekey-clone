import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, X, Youtube, Sparkles, Check, Trash2, Copy, Eye, EyeOff, Plus, HelpCircle } from 'lucide-react';
import { useAppState } from '../AppState';
import { GEMINI_MODELS, APP_CONFIG } from '../lib/config';
import { THINKING_PRESETS, DEFAULT_GEMINI_SELECTION, resolveSelection } from '../lib/gemini';
import { normalizeKeys, maskKey } from '../lib/sequentialKeys';
import { KEYS, loadJSON, saveJSON } from '../lib/store';

const TAB_IDS = { youtube: 'youtube', gemini: 'gemini', guide: 'guide' };

export default function ApiSettingsModal() {
  const {
    setApiModalOpen,
    ytKeysText,
    geminiKeysText,
    geminiSelection,
    geminiRotationEnabled,
    geminiRotationModels,
    setKeys,
    updateGeminiSelection,
    updateGeminiRotation,
    toast
  } = useAppState();

  const [tab, setTab] = useState(TAB_IDS.youtube);
  const [ytDraft, setYtDraft] = useState(ytKeysText);
  const [geminiDraft, setGeminiDraft] = useState(geminiKeysText);
  const [showYt, setShowYt] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [ytCheck, setYtCheck] = useState(null);
  const [geminiCheck, setGeminiCheck] = useState(null);
  const [ytChecking, setYtChecking] = useState(false);
  const [geminiChecking, setGeminiChecking] = useState(false);
  const [ytHistory, setYtHistory] = useState(() => loadJSON(KEYS.ytKeysHistory, []));
  const [geminiHistory, setGeminiHistory] = useState(() => loadJSON(KEYS.geminiKeysHistory, []));

  const ytKeys = useMemo(() => normalizeKeys(ytDraft), [ytDraft]);
  const geminiKeys = useMemo(() => normalizeKeys(geminiDraft), [geminiDraft]);

  useEffect(() => {
    setYtDraft(ytKeysText);
    setGeminiDraft(geminiKeysText);
  }, [ytKeysText, geminiKeysText]);

  const close = () => setApiModalOpen(false);

  const save = () => {
    setKeys({ yt: ytDraft, gemini: geminiDraft });
    toast('Đã lưu cài đặt API key.', 'success');
    close();
  };

  const pushHistory = (which, entry) => {
    if (which === 'youtube') {
      const next = [entry, ...ytHistory.filter((e) => e.keys !== entry.keys)].slice(0, 10);
      setYtHistory(next);
      saveJSON(KEYS.ytKeysHistory, next);
    } else {
      const next = [entry, ...geminiHistory.filter((e) => e.keys !== entry.keys)].slice(0, 10);
      setGeminiHistory(next);
      saveJSON(KEYS.geminiKeysHistory, next);
    }
  };

  const checkYoutube = async () => {
    if (!ytKeys.length) {
      setYtCheck({ ok: false, message: 'Chưa nhập key YouTube nào để kiểm tra.' });
      return;
    }
    setYtChecking(true);
    setYtCheck(null);
    const results = [];
    for (const key of ytKeys) {
      try {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&regionCode=VN&key=${encodeURIComponent(key)}`
        );
        if (res.ok) results.push({ key, ok: true, message: 'Key hoạt động, quota còn dùng tốt.' });
        else {
          const data = await res.clone().json().catch(() => ({}));
          const msg = data && data.error && data.error.message ? data.error.message : 'HTTP ' + res.status;
          results.push({ key, ok: false, message: msg });
        }
      } catch (e) {
        results.push({ key, ok: false, message: 'Lỗi mạng: ' + e.message });
      }
    }
    setYtCheck({ ok: results.every((r) => r.ok), results });
    setYtChecking(false);
  };

  const checkGemini = async () => {
    if (!geminiKeys.length) {
      setGeminiCheck({ ok: false, message: 'Chưa nhập key AI nào để kiểm tra.' });
      return;
    }
    setGeminiChecking(true);
    setGeminiCheck(null);
    const results = [];
    for (const key of geminiKeys) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
        );
        if (res.ok) results.push({ key, ok: true, message: 'Key Gemini hoạt động.' });
        else {
          const data = await res.clone().json().catch(() => ({}));
          const msg = data && data.error && data.error.message ? data.error.message : 'HTTP ' + res.status;
          results.push({ key, ok: false, message: msg });
        }
      } catch (e) {
        results.push({ key, ok: false, message: 'Lỗi mạng: ' + e.message });
      }
    }
    setGeminiCheck({ ok: results.every((r) => r.ok), results });
    setGeminiChecking(false);
  };

  const applyHistory = (which, entry) => {
    if (which === 'youtube') setYtDraft(entry.keys);
    else setGeminiDraft(entry.keys);
  };

  const removeHistory = (which, entry) => {
    if (which === 'youtube') {
      const next = ytHistory.filter((e) => e !== entry);
      setYtHistory(next);
      saveJSON(KEYS.ytKeysHistory, next);
    } else {
      const next = geminiHistory.filter((e) => e !== entry);
      setGeminiHistory(next);
      saveJSON(KEYS.geminiKeysHistory, next);
    }
  };

  return (
    <div className="vtw-overlay" onClick={close}>
      <div
        className="tk-api-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Cài đặt API"
      >
        <div className="tk-api-header">
          <div className="tk-api-header-title">
            <KeyRound size={22} />
            <h2>Cài đặt API Key</h2>
          </div>
          <div className="tk-api-header-actions">
            <button type="button" className="tk-api-mask-all" onClick={save}>
              <Check size={14} /> Lưu &amp; đóng
            </button>
            <button type="button" className="tk-api-close" onClick={close} aria-label="Đóng">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="tk-api-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === TAB_IDS.youtube}
            className="tk-api-tab"
            onClick={() => setTab(TAB_IDS.youtube)}
          >
            <Youtube size={14} /> YouTube API
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === TAB_IDS.gemini}
            className="tk-api-tab"
            onClick={() => setTab(TAB_IDS.gemini)}
          >
            <Sparkles size={14} /> Gemini AI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === TAB_IDS.guide}
            className="tk-api-tab"
            onClick={() => setTab(TAB_IDS.guide)}
          >
            <HelpCircle size={14} /> Hướng dẫn
          </button>
        </div>

        <div className="tk-api-content">
          {tab === TAB_IDS.youtube && (
            <div className="tk-api-key-grid">
              <section className="tk-api-youtube">
                <div className="tk-api-key-section">
                  <div className="tk-api-section-heading">
                    <h3>
                      <Youtube size={15} /> YouTube Data API keys
                    </h3>
                    <span className="tk-api-count">{ytKeys.length} key</span>
                  </div>
                  <div className="tk-api-section-tools">
                    <button type="button" className="tk-api-button tk-api-provider-button" onClick={checkYoutube} disabled={ytChecking}>
                      <Check size={13} /> {ytChecking ? 'Đang kiểm tra…' : 'Kiểm tra key'}
                    </button>
                    <button
                      type="button"
                      className="tk-api-button"
                      onClick={() => setShowYt((v) => !v)}
                      title="Ẩn/hiện key"
                    >
                      {showYt ? <EyeOff size={13} /> : <Eye size={13} />} {showYt ? 'Ẩn' : 'Hiện'}
                    </button>
                    <button
                      type="button"
                      className="tk-api-button"
                      onClick={() => pushHistory('youtube', { keys: ytDraft, savedAt: Date.now() })}
                      disabled={!ytKeys.length}
                    >
                      <Plus size={13} /> Lưu vào lịch sử
                    </button>
                  </div>
                  <label className="tk-api-field-label" htmlFor="tk-yt-keys">
                    Nhập key (mỗi key một dòng, hỗ trợ nhiều key để xoay vòng tự động):
                  </label>
                  <div className="tk-api-key-input-wrap">
                    <textarea
                      id="tk-yt-keys"
                      value={showYt ? ytDraft : maskTextarea(ytDraft)}
                      onChange={(e) => setYtDraft(e.target.value)}
                      readOnly={!showYt}
                      spellCheck={false}
                      placeholder={'AIza...key1\nAIza...key2'}
                    />
                  </div>
                  <p className="tk-api-note">
                    Các key được dùng theo thứ tự, tự động bỏ key lỗi/hết quota và chuyển key tiếp theo. Quota tính
                    theo ngày giờ Mỹ (Pacific).
                  </p>
                  {ytCheck && (
                    <div className="tk-api-check-results">
                      {ytCheck.message && !ytCheck.results && (
                        <div className={ytCheck.ok ? 'tk-api-check-ok' : 'tk-api-check-error'}>{ytCheck.message}</div>
                      )}
                      {(ytCheck.results || []).map((r, i) => (
                        <div key={i} className={r.ok ? 'tk-api-check-ok' : 'tk-api-check-error'}>
                          <strong>{maskKey(r.key)}</strong> — {r.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <HistoryList which="youtube" history={ytHistory} onApply={applyHistory} onRemove={removeHistory} />
              </section>

              <section className="tk-api-gemini">
                <div className="tk-api-key-section">
                  <div className="tk-api-section-heading">
                    <h3>
                      <Sparkles size={15} /> Gemini API keys
                    </h3>
                    <span className="tk-api-count">{geminiKeys.length} key</span>
                  </div>
                  <div className="tk-api-section-tools">
                    <button
                      type="button"
                      className="tk-api-button tk-api-provider-button"
                      onClick={checkGemini}
                      disabled={geminiChecking}
                    >
                      <Check size={13} /> {geminiChecking ? 'Đang kiểm tra…' : 'Kiểm tra key'}
                    </button>
                    <button
                      type="button"
                      className="tk-api-button"
                      onClick={() => setShowGemini((v) => !v)}
                      title="Ẩn/hiện key"
                    >
                      {showGemini ? <EyeOff size={13} /> : <Eye size={13} />} {showGemini ? 'Ẩn' : 'Hiện'}
                    </button>
                    <button
                      type="button"
                      className="tk-api-button"
                      onClick={() => pushHistory('gemini', { keys: geminiDraft, savedAt: Date.now() })}
                      disabled={!geminiKeys.length}
                    >
                      <Plus size={13} /> Lưu vào lịch sử
                    </button>
                  </div>
                  <label className="tk-api-field-label" htmlFor="tk-gemini-keys">
                    Nhập key AI (mỗi key một dòng, xoay vòng tự động như YouTube key):
                  </label>
                  <div className="tk-api-key-input-wrap">
                    <textarea
                      id="tk-gemini-keys"
                      value={showGemini ? geminiDraft : maskTextarea(geminiDraft)}
                      onChange={(e) => setGeminiDraft(e.target.value)}
                      readOnly={!showGemini}
                      spellCheck={false}
                      placeholder={'AIza...geminiKey1\nAIza...geminiKey2'}
                    />
                  </div>
                  <p className="tk-api-note">Key AI dùng cho phân tích từ khóa, SPY, sinh ngách.</p>
                  {geminiCheck && (
                    <div className="tk-api-check-results">
                      {geminiCheck.message && !geminiCheck.results && (
                        <div className={geminiCheck.ok ? 'tk-api-check-ok' : 'tk-api-check-error'}>
                          {geminiCheck.message}
                        </div>
                      )}
                      {(geminiCheck.results || []).map((r, i) => (
                        <div key={i} className={r.ok ? 'tk-api-check-ok' : 'tk-api-check-error'}>
                          <strong>{maskKey(r.key)}</strong> — {r.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <HistoryList which="gemini" history={geminiHistory} onApply={applyHistory} onRemove={removeHistory} />
              </section>
            </div>
          )}

          {tab === TAB_IDS.gemini && (
            <div className="space-y-3">
              <div className="tk-api-key-section" style={{ background: '#fff', borderColor: '#ddd6fe' }}>
                <div className="tk-api-section-heading">
                  <h3>
                    <Sparkles size={15} /> Chọn model AI
                  </h3>
                </div>
                <div className="tk-api-model-settings">
                  <label className="tk-api-field-label">Mức suy luận nhanh (preset):</label>
                  <select
                    value={THINKING_PRESETS.some((p) => p.id === geminiSelection) ? geminiSelection : ''}
                    onChange={(e) => {
                      if (e.target.value) updateGeminiSelection(e.target.value);
                    }}
                  >
                    <option value="">— Chọn preset mức suy luận —</option>
                    {THINKING_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <p className="tk-api-note">
                    {THINKING_PRESETS.find((p) => p.id === geminiSelection)?.description ||
                      'Preset gắn sẵn thinkingLevel cho model flash-lite; chọn phía dưới để đổi model khác.'}
                  </p>
                  <div className="mt-3" />
                  <label className="tk-api-field-label">Model tự nhập (AI Studio / API name):</label>
                  <input
                    type="text"
                    className="vtw-main-input w-full"
                    value={THINKING_PRESETS.some((p) => p.id === geminiSelection) ? '' : geminiSelection}
                    placeholder="vd: gemini-2.5-pro"
                    onChange={(e) => updateGeminiSelection(e.target.value.trim())}
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {GEMINI_MODELS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="tk-api-button"
                        onClick={() => updateGeminiSelection(m.id)}
                      >
                        {m.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="tk-api-button"
                      onClick={() => updateGeminiSelection(DEFAULT_GEMINI_SELECTION)}
                    >
                      Mặc định
                    </button>
                  </div>
                  <p className="tk-api-note">
                    Đang dùng:{' '}
                    <strong>
                      {resolveSelection(geminiSelection).model}
                      {resolveSelection(geminiSelection).level ? ' (#' + resolveSelection(geminiSelection).level + ')' : ''}
                    </strong>
                  </p>
                </div>

                <div className="tk-api-rotation">
                  <label className="tk-api-rotation-toggle">
                    <span>
                      <strong>Xoay vòng model AI</strong>
                      <small>Tự động thử lần lượt các model dưới đây khi model đầu lỗi/quota.</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={geminiRotationEnabled}
                      onChange={(e) => updateGeminiRotation(e.target.checked, undefined)}
                    />
                  </label>
                  {geminiRotationEnabled && (
                    <div className="mt-2 space-y-1">
                      <input
                        type="text"
                        className="vtw-main-input w-full"
                        placeholder="Danh sách model, cách nhau bằng dấu phẩy"
                        value={(geminiRotationModels || []).join(', ')}
                        onChange={(e) =>
                          updateGeminiRotation(
                            undefined,
                            normalizeKeys(e.target.value.replace(/,/g, '\n'))
                          )
                        }
                      />
                      <p className="tk-api-note">
                        VD: <code>gemini-2.5-flash, gemini-2.0-flash, gemini-2.5-flash-lite</code>
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === TAB_IDS.guide && (
            <div className="tk-api-guide">
              <h3 className="text-[15px] font-black mb-2">Hướng dẫn lấy API key</h3>
              <p className="text-[12px] leading-relaxed text-slate-600">
                Công cụ chạy hoàn toàn trên trình duyệt và dùng key của chính bạn (BYOK). Cần 2 loại key:
              </p>

              <details className="tk-api-guide-block tk-api-guide-youtube" open>
                <summary>🔑 Lấy YouTube Data API key (miễn phí)</summary>
                <ol>
                  <li>
                    Vào{' '}
                    <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">
                      Google Cloud Console
                    </a>{' '}
                    → tạo Project mới.
                  </li>
                  <li>
                    Vào <strong>APIs &amp; Services → Library</strong>, tìm <strong>YouTube Data API v3</strong> →
                    bấm <strong>Enable</strong>.
                  </li>
                  <li>
                    Vào <strong>APIs &amp; Services → Credentials → Create Credentials → API key</strong>.
                  </li>
                  <li>Copy key (dạng AIza...) dán vào ô YouTube API key của công cụ.</li>
                  <li>
                    Nên tạo nhiều project, mỗi project 1 key để tăng quota (mỗi key free 10.000 unit/ngày).
                  </li>
                </ol>
                <p className="tk-api-guide-tip">
                  💡 Quota YouTube tính theo ngày giờ Mỹ (Pacific), reset khoảng 0h-1h sáng giờ Việt Nam.
                </p>
              </details>

              <details className="tk-api-guide-block">
                <summary>✨ Lấy Gemini API key (miễn phí)</summary>
                <ol>
                  <li>
                    Vào{' '}
                    <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">
                      Google AI Studio
                    </a>{' '}
                    → đăng nhập Google.
                  </li>
                  <li>Bấm <strong>Create API key</strong> → copy key dán vào ô Gemini API key.</li>
                  <li>Gói free có giới hạn request/phút và request/ngày theo model.</li>
                </ol>
              </details>

              <p className="mt-3 text-[11px] text-slate-500">
                Toàn bộ key chỉ lưu trong <strong>localStorage</strong> trên máy bạn — không gửi đi server nào.
                Mọi câu hỏi hỗ trợ: {APP_CONFIG.supportEmail}.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HistoryList({ which, history, onApply, onRemove }) {
  if (!history || !history.length) {
    return <div className="tk-api-empty">Chưa có bộ key nào được lưu vào lịch sử.</div>;
  }
  return (
    <div className="mt-3">
      <div className="tk-api-history-title">
        <h3>Lịch sử bộ key</h3>
        <span>{history.length} bản ghi</span>
      </div>
      <div className="mt-2">
        {history.map((entry, i) => (
          <div
            key={i}
            className={`tk-api-history-row ${entry.keys === (which === 'youtube' ? '' : '') ? '' : ''}`}
          >
            <button
              type="button"
              className="tk-api-button tk-api-provider-outline"
              onClick={() => onApply(which, entry)}
            >
              <Copy size={12} /> Dùng lại
            </button>
            <div className="tk-api-history-copy">
              <div className="tk-api-history-labels">
                <strong>{which === 'youtube' ? 'YouTube' : 'Gemini'}</strong>
                <small>{new Date(entry.savedAt).toLocaleString('vi-VN')}</small>
                <small>
                  {normalizeKeys(entry.keys).length} key
                </small>
              </div>
              <code>{maskTextarea(entry.keys)}</code>
            </div>
            <button
              type="button"
              className="tk-api-remove-key"
              onClick={() => onRemove(which, entry)}
              aria-label="Xóa"
              title="Xóa bản ghi"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Mask key khi hiển thị (giữ first6 + last4).
function maskTextarea(text) {
  return String(text || '')
    .split(/[\r\n]+/)
    .map((line) => (line.trim() ? maskKey(line.trim()) : ''))
    .join('\n');
}
