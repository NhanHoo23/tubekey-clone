import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Square,
  Download,
  Sparkles,
  Target,
  ExternalLink,
  Crosshair,
  LineChart,
  Trash2,
  ChevronDown,
  Settings,
  History,
  Play,
  KeyRound,
  Youtube,
  CircleMinus
} from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { COUNTRIES, PUBLISHED_OPTIONS } from '../lib/config';
import { searchVideos, getChannels, getVideos, publishedAfterFor } from '../lib/youtube';
import { generateContent, extractJson } from '../lib/gemini';
import { peekKey, maskKey } from '../lib/sequentialKeys';
import { KEYS, loadJSON, saveJSON } from '../lib/store';
import { formatCompact, formatNumber, formatDate, vph, channelAgeDays, toCSV, downloadText } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

const DEFAULT_FILTERS = {
  keyword: '',
  regions: ['VN'],
  publishedAfter: 'month',
  minSub: 0,
  maxSub: 100000,
  minVideo: 1,
  maxVideo: 1000,
  minViews: 10000,
  maxVideos: 30,
  autoNiche: true,
  deepDrillSmallTrend: false
};

export default function HunterTab() {
  const { ytKeys, geminiKeys, geminiSelection, geminiRotationEnabled, geminiRotationModels, toast, openVideoPreview, setApiModalOpen } = useAppState();
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_FILTERS, ...loadJSON(KEYS.hunterConfig, {}) }));
  const [results, setResults] = useState(() => loadJSON(KEYS.hunterResults, []));
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [keywordRows, setKeywordRows] = useState([]);
  const [analyzingKeywords, setAnalyzingKeywords] = useState(false);
  const [scanLimitOpen, setScanLimitOpen] = useState(false);
  const [targetChannels, setTargetChannels] = useState(() => Number(loadJSON(KEYS.hunterLimit, 20)) || 20);
  const [regionOpen, setRegionOpen] = useState(false);
  const abort = useAbort();
  const stopRef = useRef(false);

  useEffect(() => saveJSON(KEYS.hunterConfig, filters), [filters]);
  useEffect(() => saveJSON(KEYS.hunterResults, results.slice(0, 300)), [results]);

  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));

  const toggleRegion = (code) => {
    setFilters((f) => {
      let regions = f.regions.filter((r) => r !== 'ALL');
      if (code === 'ALL') {
        return { ...f, regions: regions.includes('ALL') ? [] : ['ALL'] };
      }
      if (regions.includes(code)) regions = regions.filter((r) => r !== code);
      else regions = [...regions, code];
      if (!regions.length) regions = ['VN'];
      return { ...f, regions };
    });
  };

  const regionLabel = filters.regions.includes('ALL')
    ? 'Tất cả khu vực'
    : filters.regions.map((c) => (COUNTRIES.find((x) => x.code === c) || { name: c }).name).join(', ') || 'Chọn khu vực';

  // ---------- Quy trình quét ----------
  const scan = async () => {
    if (!ytKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key YouTube nội bộ khả dụng (liên hệ quản trị viên).' : 'Chưa có key YouTube. Mở Cài đặt API để nhập key.', 'error');
      setApiModalOpen(true);
      return;
    }
    if (!String(filters.keyword || '').trim()) {
      toast('Vui lòng nhập từ khóa cần tìm.', 'error');
      return;
    }
    stopRef.current = false;
    setScanning(true);
    setProgress(5);
    abort.start();
    const signal = abort.signalRef.current.signal;
    const collected = [];
    const seenChannels = new Set();
    let currentKeyword = String(filters.keyword).trim();
    const triedKeywords = new Set();
    const regions = filters.regions.includes('ALL') ? COUNTRIES.map((c) => c.code) : filters.regions;
    const usedVideoIds = [];

    try {
      setStatus(
        filters.deepDrillSmallTrend
          ? 'Đang bật Deep Drill: săn kênh nhỏ/mới trend trong 30 ngày...'
          : 'Đang tìm kiếm video theo từ khóa...'
      );
      let rounds = 0;
      while (collected.length < targetChannels && !stopRef.current && rounds < 12) {
        rounds++;
        for (const region of regions) {
          if (stopRef.current || collected.length >= targetChannels) break;
          const search = await searchVideos({
            q: currentKeyword,
            regionCode: region,
            publishedAfter: filters.deepDrillSmallTrend
              ? new Date(Date.now() - 30 * 864e5).toISOString()
              : publishedAfterFor(filters.publishedAfter),
            order: filters.deepDrillSmallTrend ? 'date' : 'relevance',
            maxResults: Math.min(50, Math.max(10, filters.maxVideos)),
            keys: ytKeys,
            signal,
            onAttempt: (key) => setStatus(`Đang quét với key ${maskKey(key)} (khu vực ${region})…`),
            onRequest: (url) => {
              const q = url.searchParams.get('q');
              setStatus(`Đang tìm "${q}" tại ${region} bằng key ${maskKey(url.searchParams.get('key'))}…`);
            }
          });
          const items = (search && search.items) || [];
          usedVideoIds.push(...items.map((i) => i.id && i.id.videoId).filter(Boolean));
          const channelIds = Array.from(
            new Set(items.map((i) => i.snippet && i.snippet.channelId).filter(Boolean))
          ).filter((id) => !seenChannels.has(id));
          if (!channelIds.length) continue;
          setStatus(`Tìm thấy ${channelIds.length} kênh ứng viên ở ${region}, đang lấy thống kê…`);
          setProgress((p) => Math.min(80, p + 6));
          const channels = await getChannels({ ids: channelIds, keys: ytKeys, signal });
          for (const ch of channels) {
            const st = ch.statistics || {};
            const subs = Number(st.subscriberCount || 0);
            const videos = Number(st.videoCount || 0);
            const views = Number(st.viewCount || 0);
            if (subs < filters.minSub || subs > filters.maxSub) continue;
            if (videos < filters.minVideo || videos > filters.maxVideo) continue;
            if (views < filters.minViews) continue;
            if (filters.deepDrillSmallTrend && subs > 100000) continue;
            seenChannels.add(ch.id);
            collected.push({
              id: ch.id,
              name: (ch.snippet && ch.snippet.title) || '',
              url: `https://youtube.com/channel/${ch.id}`,
              country: (ch.snippet && ch.snippet.country) || region,
              publishedAt: (ch.snippet && ch.snippet.publishedAt) || '',
              age: Math.round(channelAgeDays(ch.snippet && ch.snippet.publishedAt)),
              subs,
              views,
              videos,
              avgViews: videos ? Math.round(views / videos) : 0,
              thumbnail:
                ch.snippet && ch.snippet.thumbnails && ch.snippet.thumbnails.default
                  ? ch.snippet.thumbnails.default.url
                  : '',
              keywords: (ch.brandingSettings && ch.brandingSettings.channel && ch.brandingSettings.channel.keywords) || '',
              keyword: currentKeyword,
              region
            });
            if (collected.length >= targetChannels) break;
          }
          setStatus(`Đã thu thập ${collected.length}/${targetChannels} kênh…`);
        }
        // Auto chuyển từ khóa: dùng AI gợi ý từ khóa mới từ dữ liệu đã có.
        if (collected.length < targetChannels && !stopRef.current && filters.autoNiche) {
          if (!geminiKeys.length) {
            setStatus('Hết kênh ứng viên với từ khóa này. Thêm key AI để tự chuyển từ khóa, hoặc đổi từ khóa.');
            break;
          }
          triedKeywords.add(currentKeyword.toLowerCase());
          setStatus(`Đủ điều kiện chưa đạt — đang hỏi AI từ khóa liên quan tiếp theo…`);
          setProgress((p) => Math.min(85, p + 4));
          const { text } = await generateContent({
            keys: geminiKeys,
            selection: geminiSelection,
            rotationModels: geminiRotationEnabled ? geminiRotationModels : null,
            prompt: [
              `Từ khóa gốc: "${filters.keyword}".`,
              `Khu vực: ${regions.join(', ')}.`,
              `Các từ khóa đã thử: ${[...triedKeywords].join('; ')}.`,
              'Hãy đề xuất 1 từ khóa tìm kiếm YouTube mới, sát chủ đề gốc, ngôn ngữ tự nhiên theo khu vực, giúp tìm thêm kênh nhỏ tiềm năng.',
              'Chỉ trả về đúng từ khóa, không thêm giải thích.'
            ].join('\n'),
            signal
          });
          const next = String(text || '').split('\n').map((l) => l.replace(/^[-*•\s"]+|["\s]+$/g, '')).filter(Boolean)[0] || '';
          if (!next || triedKeywords.has(next.toLowerCase())) break;
          currentKeyword = next;
          setStatus(`Tự động chuyển từ khóa: "${next}"…`);
        } else {
          break;
        }
      }

      if (stopRef.current) toast('Đã dừng quét theo yêu cầu.', 'info');
      if (collected.length) {
        // Lấy tags của video tìm được để suy ra chủ đề.
        setStatus('Đang lấy tags video để xác định chủ đề…');
        const uniqueVideoIds = Array.from(new Set(usedVideoIds)).slice(0, 100);
        const videoDetails = uniqueVideoIds.length
          ? await getVideos({ ids: uniqueVideoIds, keys: ytKeys, signal }).catch(() => [])
          : [];
        const tagMap = {};
        for (const v of videoDetails) {
          const cid = v.snippet && v.snippet.channelId;
          const tags = (v.snippet && v.snippet.tags) || [];
          if (cid) tagMap[cid] = [...(tagMap[cid] || []), ...tags].slice(0, 30);
        }
        const enriched = collected.map((c) => ({
          ...c,
          tags: tagMap[c.id] || [],
          topic: (tagMap[c.id] || []).slice(0, 3).join(', ') || c.keywords.split(/\s+/).slice(0, 4).join(' ')
        }));
        setResults(enriched);
        setProgress(100);
        toast(`Quét hoàn tất: ${enriched.length} kênh đạt điều kiện.`, 'success');
        setStatus(`Hoàn tất — ${enriched.length} kênh đạt điều kiện.`);
      } else {
        toast('Không tìm thấy kênh nào đạt điều kiện lọc. Thử nới điều kiện hoặc đổi từ khóa.', 'error');
        setStatus('Không có kết quả.');
        setProgress(0);
      }
    } catch (error) {
      if (error && error.name === 'AbortError') {
        toast('Đã dừng yêu cầu.', 'info');
        setStatus('Đã dừng.');
      } else {
        toast('Lỗi quét: ' + (error && error.message), 'error', 8000);
        setStatus('Lỗi: ' + (error && error.message));
      }
    } finally {
      setScanning(false);
    }
  };

  const stop = () => {
    stopRef.current = true;
    abort.cancel();
  };

  // ---------- Đánh giá từ khóa bằng AI ----------
  const analyzeKeywords = async () => {
    if (!geminiKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key AI nội bộ khả dụng (liên hệ quản trị viên).' : 'Lỗi: Vui lòng nhập ít nhất 1 key AI ở Cài đặt API.', 'error');
      setApiModalOpen(true);
      return;
    }
    if (!results.length) {
      toast('Chưa có dữ liệu kênh/video để đánh giá. Hãy quét trước.', 'error');
      return;
    }
    setAnalyzingKeywords(true);
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      setStatus('AI đang phân tích và xếp hạng từ khóa…');
      const sampleTags = Array.from(new Set(results.flatMap((r) => r.tags || []))).slice(0, 60);
      const avgVph = results.length
        ? Math.round(
            results.reduce((s, r) => s + r.avgViews / Math.max(30, r.age), 0) / results.length / 24
          )
        : 0;
      const prompt = [
        'Bạn là bộ lọc và xếp hạng từ khóa YouTube dựa trên DỮ LIỆU THẬT, không được bịa dữ liệu.',
        `Từ khóa gốc: "${filters.keyword}"`,
        `Khoảng thời gian quan sát: ${PUBLISHED_OPTIONS.find((p) => p.value === filters.publishedAfter)?.label || 'Toàn thời gian'}`,
        '',
        'Dữ liệu thực đo được:',
        `- Số kênh đạt điều kiện: ${results.length}`,
        `- Tổng view các kênh: ${formatNumber(results.reduce((s, r) => s + r.views, 0))}`,
        `- Tag thực gặp trong video: ${sampleTags.join(', ')}`,
        `- VPH (view/giờ) ước tính trung bình: ${avgVph}`,
        '',
        'Nhiệm vụ: sinh tối đa 15 từ khóa (tiếng Việt tự nhiên nếu khu vực VN), mỗi từ khóa kèm:',
        'text (từ khóa), score (điểm liên quan 0-100 so với từ khóa gốc), volume (khối lượng tìm kiếm 0-100),',
        'competition (cuộc thi 0-100, cao = cạnh tranh cao), overall (nhìn chung 0-100),',
        'vph (VPH ước tính từ dữ liệu trên), trendVideosCount (số video đang trending ước tính).',
        'Ưu tiên suy ra từ tag thật ở trên. Trả về JSON thuần: {"keywords":[{...}]}, không markdown.'
      ].join('\n');
      const { text } = await generateContent({
        keys: geminiKeys,
        selection: geminiSelection,
        rotationModels: geminiRotationEnabled ? geminiRotationModels : null,
        prompt,
        signal,
        json: true
      });
      const data = extractJson(text);
      const rows = data && Array.isArray(data.keywords)
        ? data.keywords
        : Array.isArray(data)
          ? data
          : [];
      if (!rows.length) {
        toast('AI không trả về dữ liệu từ khóa hợp lệ. Thử lại hoặc đổi model AI.', 'error');
        return;
      }
      setKeywordRows(
        rows.map((r, i) => {
          const score = Number(r.score) || 0;
          const competition = Math.max(0, Math.min(100, Number(r.competition) || 0));
          const vphValue = Number(r.vph) || 0;
          const trendVideosCount = Number(r.trendVideosCount) || 0;
          const words = String(r.text || '').trim().split(/\s+/).filter(Boolean).length;
          const potential = Math.max(
            1,
            Math.min(
              100,
              Math.round(score * 0.6 + (100 - competition) * 0.15 + Math.min(100, vphValue / 20) * 0.25)
            )
          );
          return {
            stt: i + 1,
            text: String(r.text || '').trim(),
            score,
            volume: Number(r.volume) || 0,
            competition,
            overall: Number(r.overall) || Math.round(score * 0.65 + Math.min(100, trendVideosCount * 18) * 0.35),
            words,
            vph: vphValue,
            trendVideosCount,
            potential
          };
        })
      );
      toast('Đã xếp hạng ' + rows.length + ' từ khóa tiềm năng.', 'success');
      setStatus('Đánh giá từ khóa hoàn tất.');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi AI: ' + (error && error.message), 'error', 8000);
    } finally {
      setAnalyzingKeywords(false);
    }
  };

  const exportCSV = () => {
    if (!results.length) return;
    const csv = toCSV(
      results.map((r) => [r.name, r.id, r.keyword, r.topic, r.subs, r.views, r.videos, r.avgViews, r.age, r.country, r.url]),
      ['Tên Kênh', 'Mã Kênh', 'Từ khóa', 'Chủ đề', 'Subs', 'Views', 'Videos', 'View TB/Video', 'Tuổi (ngày)', 'Quốc gia', 'URL']
    );
    downloadText('ket-qua-tim-kenh.csv', csv, 'text/csv;charset=utf-8');
    toast('Đã xuất CSV.', 'success');
  };

  const peek = peekKey('youtube', ytKeys);

  const openApiSettings = () => {
    if (INTERNAL_MODE) {
      toast('Key API đã được cấu hình sẵn trong bản nội bộ.', 'info');
      return;
    }
    setApiModalOpen(true);
  };

  const exportTXT = () => {
    if (!results.length) return;
    const text = results
      .map(
        (r, i) =>
          `${i + 1}. ${r.name}\n   ID: ${r.id}\n   Từ khóa: ${r.keyword || '—'}\n   Sub: ${formatNumber(
            r.subs
          )} · Views: ${formatNumber(r.views)} · Videos: ${formatNumber(r.videos)}\n   Quốc gia: ${
            r.country || '—'
          } · Ngày tạo: ${formatDate(r.publishedAt)}\n   URL: ${r.url}`
      )
      .join('\n\n');
    downloadText('ket-qua-tim-kenh.txt', text);
    toast('Đã tải file TXT.', 'success');
  };

  const followAll = () => {
    if (!results.length) return;
    results.forEach((r) => {
      window.dispatchEvent(
        new CustomEvent('tk-add-tracking', {
          detail: {
            id: r.id,
            name: r.name,
            url: r.url,
            icon: r.thumbnail,
            country: r.country,
            publishedAt: r.publishedAt,
            age: r.age,
            subs: r.subs,
            views: r.views
          }
        })
      );
    });
    toast(`Đã thêm ${results.length} kênh vào Theo dõi đối thủ.`, 'success');
  };

  const clearAll = () => {
    if (!results.length) return;
    setResults([]);
    setKeywordRows([]);
    setStatus('');
    setProgress(0);
    toast('Đã xóa tất cả kết quả.', 'info');
  };

  const incomeOf = (r) => {
    const days = Math.max(1, Number(r.age) || 1);
    const monthlyViews = ((Number(r.views) || 0) / days) * 30;
    return (monthlyViews / 1000) * 1.5;
  };

  const nicheScoreOf = (r) => {
    const engagement = r.subs ? (Number(r.avgViews) || 0) / Number(r.subs) : 0;
    const reach = Math.log10(Math.max(1, Number(r.avgViews) || 0)) / 6;
    return Math.max(0, Math.min(100, Math.round(engagement * 55 + reach * 45)));
  };

  return (
    <div>
      {/* ---- Filter panel ---- */}
      <div className="vtw-filter-grid">
        <div className="vtw-filter-fields">
          <div>
            <div className="vtw-field-row vtw-row-keyword">
              <label>Từ khóa:</label>
              <input
                type="text"
                className="vtw-main-input"
                value={filters.keyword}
                onChange={(e) => set({ keyword: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !scanning) {
                    e.preventDefault();
                    scan();
                  }
                }}
                placeholder="Ví dụ: công cụ AI, ChatGPT, tạo video bằng AI"
              />
            </div>
            <div className="vtw-field-row vtw-row-region relative">
              <label>Khu vực:</label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setRegionOpen((v) => !v)}
                  className="vtw-main-input vtw-region-button"
                >
                  <span className="truncate">{regionLabel}</span>
                  <span className="vtw-region-caret">▼</span>
                </button>
                {regionOpen && (
                  <div className="vtw-region-dropdown">
                    <div
                      onClick={() => toggleRegion('ALL')}
                      className={`vtw-region-option ${filters.regions.includes('ALL') ? 'is-active' : ''}`}
                    >
                      <input type="checkbox" checked={filters.regions.includes('ALL')} readOnly /> Tất cả khu vực (Toàn
                      cầu)
                    </div>
                    <div className="vtw-region-sep" />
                    {COUNTRIES.map((c) => (
                      <div
                        key={c.code}
                        onClick={() => toggleRegion(c.code)}
                        className={`vtw-region-option ${filters.regions.includes(c.code) ? 'is-active' : ''}`}
                      >
                        <input type="checkbox" checked={filters.regions.includes(c.code)} readOnly /> {c.name} ({c.code})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="vtw-field-row vtw-row-published">
              <label>Đăng trong:</label>
              <select
                className="vtw-main-input"
                value={filters.publishedAfter}
                onChange={(e) => set({ publishedAfter: e.target.value })}
              >
                {PUBLISHED_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="vtw-field-row vtw-row-minsub">
              <label>Đăng ký tối thiểu:</label>
              <input
                type="number"
                inputMode="numeric"
                className="vtw-main-input"
                value={filters.minSub}
                onChange={(e) => set({ minSub: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="vtw-field-row vtw-row-maxsub">
              <label>Đăng ký tối đa:</label>
              <input
                type="number"
                inputMode="numeric"
                className="vtw-main-input"
                value={filters.maxSub}
                onChange={(e) => set({ maxSub: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="vtw-field-row vtw-row-maxvideos">
              <label>Số lượng quét:</label>
              <input
                type="number"
                className="vtw-main-input"
                value={filters.maxVideos}
                onChange={(e) => set({ maxVideos: Number(e.target.value) || 0 })}
              />
            </div>
          </div>

          <div>
            <div className="vtw-field-row vtw-row-minvideo">
              <label>Video tối thiểu:</label>
              <input
                type="number"
                className="vtw-main-input"
                value={filters.minVideo}
                onChange={(e) => set({ minVideo: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="vtw-field-row vtw-row-maxvideo">
              <label>Video tối đa:</label>
              <input
                type="number"
                className="vtw-main-input"
                value={filters.maxVideo}
                onChange={(e) => set({ maxVideo: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="vtw-field-row vtw-row-minviews">
              <label>Lượt xem tối thiểu:</label>
              <input
                type="number"
                className="vtw-main-input"
                value={filters.minViews}
                onChange={(e) => set({ minViews: Number(e.target.value) || 0 })}
              />
            </div>
          </div>
        </div>

        {/* ---- API status card ---- */}
        <div className="vtw-api-wrap">
          <div className="vtw-api-card">
            <div className="vtw-api-card-deco" aria-hidden="true">
              <KeyRound size={58} />
            </div>
            <div className="vtw-api-head">
              <span className="vtw-api-head-title">Hệ thống API</span>
              <span className="vtw-api-dots" aria-hidden="true">
                <i className="vtw-api-dot" />
                <i className="vtw-api-dot" />
                <i className="vtw-api-dot" />
              </span>
            </div>
            <div className="vtw-api-rows">
              <div className="vtw-api-row">
                <span className="vtw-api-row-label is-youtube">
                  <Youtube size={12} /> YouTube V3:
                </span>
                <span className={`vtw-api-row-value${ytKeys.length ? '' : ' is-empty'}`}>
                  {ytKeys.length ? `Trial ${ytKeys.length} Key` : 'Chưa có key'}
                </span>
              </div>
              <div className="vtw-api-row">
                <span className="vtw-api-row-label is-ai">
                  <Sparkles size={12} /> AI:
                </span>
                <span className={`vtw-api-row-value${geminiKeys.length ? '' : ' is-empty'}`}>
                  {geminiKeys.length ? `Trial ${geminiKeys.length} Key` : 'Chưa có key'}
                </span>
              </div>
            </div>
            <div className="vtw-api-actions">
              <button type="button" className="vtw-api-btn vtw-api-btn--primary" onClick={openApiSettings}>
                <Settings size={12} /> Cài đặt
              </button>
              <button
                type="button"
                className="vtw-api-btn vtw-api-btn--ghost"
                onClick={() => toast('Chưa có lịch sử API trong phiên này.', 'info')}
              >
                <History size={12} /> Lịch sử
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ---- Action bar ---- */}
      <div className="vtw-bottom-actions">
        <div className="vtw-bottom-toggles">
          <label className="vtw-auto-hunt-wrap">
            <input
              type="checkbox"
              checked={filters.autoNiche}
              onChange={(e) => set({ autoNiche: e.target.checked })}
            />
            <span className="vtw-auto-hunt-text">
              <b>Tự động chuyển từ khóa</b>
              <span>đến khi đủ {targetChannels} Kênh</span>
            </span>
          </label>
          <label className="vtw-deep-drill-toggle">
            <input
              type="checkbox"
              checked={filters.deepDrillSmallTrend}
              onChange={(e) => set({ deepDrillSmallTrend: e.target.checked })}
            />
            <span className="vtw-deep-text">
              <span className="vtw-deep-full">Săn kênh nhỏ / Mới Trend</span>
              <span className="vtw-deep-sub">Deep Drill: dưới 50.000 sub, 30 ngày</span>
            </span>
          </label>
        </div>
        {scanning ? (
          <button type="button" className="vtw-start-button is-stop" onClick={stop}>
            <Square size={14} /> DỪNG TÌM KÊNH
          </button>
        ) : (
          <button type="button" className="vtw-start-button" onClick={scan}>
            <Play size={14} /> BẮT ĐẦU TÌM KÊNH
          </button>
        )}
      </div>

      {(scanning || analyzingKeywords || progress > 0) && (
        <div className="vtw-progress-wrap">
          <div className="vtw-progress">
            <div className="vtw-progress-bar" style={{ width: progress + '%' }} />
          </div>
          <div className="vtw-progress-text">
            {status}
            <span className="vtw-progress-key">
              Key tiếp theo: {peek.key ? maskKey(peek.key) : '—'} ({peek.index + 1}/{peek.total})
              {peek.exhausted ? ' — đang chờ cooldown' : ''}
            </span>
          </div>
        </div>
      )}

      {/* ---- Kết quả kênh ---- */}
      <div className="vtw-results-box">
        <div className="vtw-results-header">
          <div className="vtw-results-heading">
            <div className="vtw-results-title">
              <CircleMinus size={14} /> DANH SÁCH KÊNH QUÉT ĐƯỢC (TỰ ĐỘNG LỌC THEO ĐIỀU KIỆN)
            </div>
            <span className="vtw-results-count">TỔNG: {results.length}</span>
            <button type="button" className="vtw-scan-limit-button" onClick={() => setScanLimitOpen(true)}>
              <Settings size={12} /> Kết quả tối đa: {targetChannels}
            </button>
          </div>
          <div className="vtw-results-actions">
            <button type="button" className="vtw-action-btn vtw-action-btn--green" onClick={exportTXT}>
              <Download size={12} /> TẢI TXT
            </button>
            <button type="button" className="vtw-action-btn vtw-action-btn--blue" onClick={followAll}>
              <LineChart size={12} /> THEO DÕI TẤT CẢ
            </button>
            <button type="button" className="vtw-action-btn vtw-action-btn--red" onClick={clearAll}>
              <Trash2 size={12} /> XÓA TẤT CẢ
            </button>
            {!!results.length && (
              <button
                type="button"
                className="vtw-action-btn vtw-action-btn--purple"
                onClick={analyzeKeywords}
                disabled={analyzingKeywords}
              >
                <Sparkles size={12} /> {analyzingKeywords ? 'ĐANG PHÂN TÍCH…' : 'ĐÁNH GIÁ TỪ KHÓA (AI)'}
              </button>
            )}
          </div>
        </div>
        <div className="vtw-results-table-wrap">
          <table className="vtw-results-table">
            <thead>
              <tr>
                <th>STT</th>
                <th>Icon</th>
                <th>Tên Kênh</th>
                <th>Mã Kênh</th>
                <th>Từ khóa/Ngách</th>
                <th>Chủ đề</th>
                <th>Thu nhập ($)</th>
                <th>URL</th>
                <th>Quốc gia</th>
                <th>Ngày tạo</th>
                <th>Tuổi kênh (ngày)</th>
                <th>Sub</th>
                <th>Views</th>
                <th>Videos</th>
                <th>★ Điểm ngách</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {results.length ? (
                results.map((r, i) => (
                  <tr key={r.id}>
                    <td className="vtw-cell-center">{i + 1}</td>
                    <td className="vtw-cell-center">
                      {r.thumbnail ? (
                        <img
                          src={r.thumbnail}
                          alt=""
                          className="vtw-channel-avatar"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="vtw-channel-avatar">{(r.name || '?').slice(0, 2).toUpperCase()}</span>
                      )}
                    </td>
                    <td>
                      <a href={r.url} target="_blank" rel="noreferrer" className="vtw-channel-link" title={r.name}>
                        <span className="truncate">{r.name}</span>
                      </a>
                    </td>
                    <td>
                      <span className="vtw-mono" title={r.id}>{r.id}</span>
                    </td>
                    <td>{r.keyword || '—'}</td>
                    <td className="vtw-cell-topic">{r.topic || '—'}</td>
                    <td className="vtw-cell-right">${formatCompact(Math.round(incomeOf(r)))}</td>
                    <td>
                      <a href={r.url} target="_blank" rel="noreferrer" className="vtw-url-link" title={r.url}>
                        {String(r.url || '').replace('https://', '')} <ExternalLink size={10} />
                      </a>
                    </td>
                    <td className="vtw-cell-center">{r.country || '—'}</td>
                    <td className="vtw-cell-center">{formatDate(r.publishedAt)}</td>
                    <td className="vtw-cell-center">{formatNumber(r.age)}</td>
                    <td className="vtw-cell-right vtw-cell-strong">{formatCompact(r.subs)}</td>
                    <td className="vtw-cell-right">{formatCompact(r.views)}</td>
                    <td className="vtw-cell-right">{formatNumber(r.videos)}</td>
                    <td className="vtw-cell-center">{scoreBadge(nicheScoreOf(r))}</td>
                    <td>
                      <div className="vtw-row-actions">
                        <button
                          type="button"
                          title="Thêm vào theo dõi"
                          className="vtw-icon-btn vtw-icon-btn--green"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent('tk-add-tracking', {
                                detail: {
                                  id: r.id,
                                  name: r.name,
                                  url: r.url,
                                  icon: r.thumbnail,
                                  country: r.country,
                                  publishedAt: r.publishedAt,
                                  age: r.age,
                                  subs: r.subs,
                                  views: r.views
                                }
                              })
                            );
                            toast(`Đã thêm kênh "${r.name}" vào Theo dõi đối thủ.`, 'success');
                          }}
                        >
                          <LineChart size={13} />
                        </button>
                        <button
                          type="button"
                          title="Phân tích SPY"
                          className="vtw-icon-btn vtw-icon-btn--purple"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent('tk-open-spy', { detail: { channelId: r.id, name: r.name } })
                            );
                            toast(`Đã chuyển kênh "${r.name}" sang tab SPY.`, 'info');
                          }}
                        >
                          <Crosshair size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={16}>
                    <div className="vtw-results-empty">
                      Chưa có kết quả nào được tìm thấy. Bấm "Bắt đầu tìm kênh" để bắt đầu...
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ---- Bảng đánh giá từ khóa ---- */}
      {!!keywordRows.length && (
        <div className="vtw-results-box vtw-results-box--ai">
          <div className="vtw-results-header vtw-results-header--ai">
            <div className="vtw-results-heading">
              <div className="vtw-results-title">
                <Sparkles size={14} /> ĐÁNH GIÁ &amp; XẾP HẠNG TỪ KHÓA (AI)
              </div>
            </div>
            <div className="vtw-results-actions">
              <button
                type="button"
                className="vtw-action-btn vtw-action-btn--green"
                onClick={() => {
                  const lines = keywordRows.map((r) => [r.text, r.score, r.volume, r.competition, r.overall, r.words, r.vph, r.trendVideosCount, r.potential]);
                  downloadText(
                    'tu-khoa-ai.csv',
                    toCSV(lines, ['Từ khóa', 'Điểm liên quan', 'Khối lượng', 'Cuộc thi', 'Nhìn chung', 'Số từ', 'VPH', 'Video Trending', 'Tiềm năng']),
                    'text/csv;charset=utf-8'
                  );
                }}
              >
                <Download size={12} /> TẢI CSV
              </button>
            </div>
          </div>
          <div className="vtw-keyword-table-wrap">
            <table className="vtw-keyword-table">
              <thead>
                <tr>
                  <th>Từ khóa</th>
                  <th className="vtw-cell-center">Điểm liên quan</th>
                  <th className="vtw-cell-right">Khối lượng tìm kiếm</th>
                  <th className="vtw-cell-center">Cuộc thi</th>
                  <th className="vtw-cell-center">Nhìn chung</th>
                  <th className="vtw-cell-center">Số từ</th>
                  <th className="vtw-cell-right">Trung bình VPH</th>
                  <th className="vtw-cell-center">Video Trending</th>
                  <th className="vtw-cell-center">Tiềm năng</th>
                </tr>
              </thead>
              <tbody>
                {keywordRows.map((r, i) => (
                  <tr key={i}>
                    <td className="vtw-cell-strong">{r.text}</td>
                    <td className="vtw-cell-center">{scoreBadge(r.score)}</td>
                    <td className="vtw-cell-right vtw-cell-strong">{r.volume}</td>
                    <td className="vtw-cell-center">{competitionBadge(r.competition)}</td>
                    <td className="vtw-cell-center vtw-cell-strong">{r.overall}</td>
                    <td className="vtw-cell-center">{r.words}</td>
                    <td className="vtw-cell-right">{formatNumber(Math.round(r.vph))}</td>
                    <td className="vtw-cell-center">{r.trendVideosCount}</td>
                    <td className="vtw-cell-center">{potentialBadge(r.potential)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="vtw-footer-status">
            Điểm tổng hợp VPH trung bình từ dữ liệu video thật của {results.length} kênh.
          </div>
        </div>
      )}

      {scanLimitOpen && (
        <ScanLimitDialog
          value={targetChannels}
          presets={[10, 20, 30, 50, 100]}
          onClose={() => setScanLimitOpen(false)}
          onSave={(v) => {
            const n = Math.max(1, Math.min(300, Number(v) || 20));
            setTargetChannels(n);
            saveJSON(KEYS.hunterLimit, n);
            setScanLimitOpen(false);
            toast(`Đã đặt mục tiêu quét ${n} kênh.`, 'success');
          }}
        />
      )}
    </div>
  );
}

function scoreBadge(v) {
  const color = v >= 75 ? '#16a34a' : v >= 50 ? '#f59e0b' : '#94a3b8';
  return (
    <span className="vtw-badge" style={{ background: color + '1a', color }}>
      {Math.round(v)}
    </span>
  );
}
function competitionBadge(v) {
  const color = v >= 70 ? '#dc2626' : v >= 40 ? '#f59e0b' : '#16a34a';
  return (
    <span className="vtw-badge" style={{ background: color + '1a', color }}>
      {Math.round(v)}
    </span>
  );
}
function potentialBadge(v) {
  const color = v >= 70 ? '#16a34a' : v >= 40 ? '#f59e0b' : '#dc2626';
  return (
    <span className="vtw-badge" style={{ background: color + '1a', color }}>
      {Math.round(v)}
    </span>
  );
}

function ScanLimitDialog({ value, presets, onClose, onSave }) {
  const [v, setV] = useState(value);
  return (
    <div className="vtw-overlay" onClick={onClose}>
      <div
        className="vtw-scan-limit-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Số kênh mục tiêu"
      >
        <form
          className="vtw-scan-limit-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(v);
          }}
        >
          <div className="vtw-scan-limit-title">
            <Target size={20} /> Số kênh mục tiêu
          </div>
          <p className="vtw-scan-limit-help">
            Quét sẽ tự động chuyển từ khóa liên quan (nếu bật) cho đến khi đủ số kênh này hoặc hết vòng lặp.
          </p>
          <label className="vtw-scan-limit-label" htmlFor="tk-scan-limit">
            Số kênh cần thu thập:
          </label>
          <input
            id="tk-scan-limit"
            type="number"
            min="1"
            max="300"
            className="vtw-scan-limit-input"
            value={v}
            onChange={(e) => setV(e.target.value)}
          />
          <div className="vtw-scan-limit-presets">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                className="vtw-scan-limit-preset"
                aria-pressed={Number(v) === p}
                onClick={() => setV(p)}
              >
                {p}
              </button>
            ))}
          </div>
          <p className="vtw-scan-limit-note">Số lớn sẽ tốn nhiều quota YouTube hơn (mỗi lượt search ~100 unit).</p>
          <div className="vtw-scan-limit-actions">
            <button type="button" onClick={onClose}>
              Hủy
            </button>
            <button type="submit">Lưu mục tiêu</button>
          </div>
        </form>
      </div>
    </div>
  );
}
