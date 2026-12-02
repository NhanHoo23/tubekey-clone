import React, { useEffect, useRef, useState } from 'react';
import { Compass, Square, Sparkles, Trash2, ExternalLink, Play, Users, Flame, Eye, Copy, History, Zap, LineChart } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { COUNTRIES, REGION_PROFILES, NICHE_CATEGORIES } from '../lib/config';
import { generateContent, extractJson } from '../lib/gemini';
import { searchVideos, getChannels, getVideos } from '../lib/youtube';
import { KEYS, loadJSON, saveJSON } from '../lib/store';
import { formatCompact, formatNumber, formatDate, vph, downloadText } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

export default function NicheTab() {
  const { ytKeys, geminiKeys, geminiSelection, geminiRotationEnabled, geminiRotationModels, toast, setApiModalOpen, openVideoPreview } = useAppState();
  const [region, setRegion] = useState(() => loadJSON(KEYS.nicheSettings, {}).region || 'VN');
  const [category, setCategory] = useState(() => loadJSON(KEYS.nicheSettings, {}).category || null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [niches, setNiches] = useState([]); // đề xuất ngách từ AI
  const [activeNiche, setActiveNiche] = useState(null);
  const [nicheData, setNicheData] = useState(null); // videos + channels + topic suggestions của ngách đang chọn
  const [history, setHistory] = useState(() => loadJSON(KEYS.nicheHistory, []));
  const [seedKeyword, setSeedKeyword] = useState(() => String(loadJSON(KEYS.lastNicheKeyword, '') || ''));
  const [targetCount, setTargetCount] = useState(100);
  const [keywordLimit, setKeywordLimit] = useState(50);
  const [timeRange, setTimeRange] = useState('30');
  const [chip, setChip] = useState(null);
  const [tool, setTool] = useState('Video xu hướng');
  const abort = useAbort();
  const stopRef = useRef(false);

  useEffect(() => {
    saveJSON(KEYS.nicheSettings, { region, category });
    saveJSON(KEYS.lastNicheKeyword, activeNiche ? activeNiche.keyword : '');
  }, [region, category, activeNiche]);

  const profile = REGION_PROFILES[region] || REGION_PROFILES.VN;
  const countryName = (COUNTRIES.find((c) => c.code === region) || {}).name || region;

  // ---------- Bước 1: AI sinh ngách ----------
  const generateNiches = async () => {
    if (!geminiKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key AI nội bộ khả dụng (liên hệ quản trị viên).' : 'Lỗi: Vui lòng nhập ít nhất 1 key AI ở Cài đặt API.', 'error');
      setApiModalOpen(true);
      return;
    }
    stopRef.current = false;
    setLoading(true);
    setNiches([]);
    setNicheData(null);
    setActiveNiche(null);
    setProgress(15);
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      setStatus(`AI đang phân tích ngách bằng key ${geminiKeys[0].slice(0, 6)}... cho khu vực ${countryName}...`);
      const cat = NICHE_CATEGORIES.find((c) => c.id === category);
      const prompt = [
        'Bạn là chuyên gia nghiên cứu ngách (niche) YouTube dựa trên xu hướng thật.',
        `Khu vực ưu tiên: ${countryName} (${region}).`,
        `Ngôn ngữ ưu tiên: ${profile.language} (${profile.note}).`,
        cat ? `Nhóm chủ đề bắt buộc: ${cat.label}. Seed gợi ý: ${cat.seeds.join(', ')}.` : `Seed gợi ý: ${profile.seed}.`,
        seedKeyword.trim() ? `Người dùng đang quan tâm tới: "${seedKeyword.trim()}". Ưu tiên các ngách xoay quanh chủ đề này.` : '',
        '',
        'Hãy đề xuất 6 ngách YouTube đang có tiềm năng cho khu vực trên. Mỗi ngách gồm:',
        '- keyword: 1 từ khóa tìm kiếm YouTube chính (viết bằng ngôn ngữ ưu tiên, tự nhiên)',
        '- title: tên ngách ngắn (ngôn ngữ ưu tiên)',
        '- reason: 1 câu vì sao ngách này tiềm năng (dựa đặc điểm thị trường, không bịa số liệu)',
        '- suggestedKeywords: 3 từ khóa phụ để khai thác',
        'Trả về JSON thuần dạng {"niches":[{...}]}, không markdown, không giải thích thêm.'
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
      const rows = (data && Array.isArray(data.niches) ? data.niches : Array.isArray(data) ? data : []).slice(0, 8);
      if (!rows.length) {
        toast('AI không trả về ngách hợp lệ. Thử lại hoặc đổi model AI.', 'error');
        return;
      }
      const normalized = rows.map((r, i) => ({
        id: i + 1,
        keyword: String(r.keyword || r.title || '').trim(),
        title: String(r.title || r.keyword || '').trim(),
        reason: String(r.reason || '').trim(),
        suggestedKeywords: Array.isArray(r.suggestedKeywords) ? r.suggestedKeywords.map(String) : []
      })).filter((r) => r.keyword);
      setNiches(normalized);
      setProgress(40);
      toast(`AI đề xuất ${normalized.length} ngách. Chọn 1 ngách để quét chi tiết.`, 'success');
      setStatus('Chọn 1 ngách ở danh sách bên phải để quét video & kênh thật.');
      // Lưu lịch sử nghiên cứu.
      const entry = {
        at: Date.now(),
        region,
        category: cat ? cat.label : '',
        count: normalized.length,
        niches: normalized.map((n) => ({ keyword: n.keyword, title: n.title }))
      };
      const next = [entry, ...history].slice(0, 15);
      setHistory(next);
      saveJSON(KEYS.nicheHistory, next);
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi AI: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setLoading(false);
    }
  };

  // ---------- Bước 2: quét dữ liệu thật cho 1 ngách ----------
  const scanNiche = async (niche) => {
    if (!ytKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key YouTube nội bộ khả dụng (liên hệ quản trị viên).' : 'Chưa có key YouTube. Mở Cài đặt API để nhập key.', 'error');
      setApiModalOpen(true);
      return;
    }
    stopRef.current = false;
    setActiveNiche(niche);
    setNicheData(null);
    setLoading(true);
    setProgress(10);
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      setStatus(`Đang quét video thật cho ngách "${niche.title}" tại ${countryName}…`);
      const search = await searchVideos({
        q: niche.keyword,
        regionCode: region,
        publishedAfter: new Date(Date.now() - (timeRange === 'any' ? 0 : Number(timeRange)) * 864e5).toISOString(),
        order: 'viewCount',
        maxResults: Math.min(50, Math.max(10, targetCount)),
        keys: ytKeys,
        signal
      });
      const items = (search && search.items) || [];
      const videos = items
        .map((i) => ({
          videoId: i.id && i.id.videoId,
          title: i.snippet.title,
          channelId: i.snippet.channelId,
          channelTitle: i.snippet.channelTitle,
          publishedAt: i.snippet.publishedAt,
          thumbnail: i.snippet.thumbnails && i.snippet.thumbnails.medium ? i.snippet.thumbnails.medium.url : ''
        }))
        .filter((v) => v.videoId);
      // Lấy stats video + kênh.
      setProgress(45);
      setStatus(`Đang lấy thống kê ${videos.length} video…`);
      const details = videos.length ? await getVideos({ ids: videos.map((v) => v.videoId), keys: ytKeys, signal }) : [];
      const statById = {};
      for (const d of details) {
        statById[d.id] = {
          views: Number(d.statistics.viewCount || 0),
          likes: Number(d.statistics.likeCount || 0),
          comments: Number(d.statistics.commentCount || 0)
        };
      }
      const fullVideos = videos.map((v) => ({
        ...v,
        ...(statById[v.videoId] || { views: 0, likes: 0, comments: 0 }),
        vph: Math.round(vph(statById[v.videoId] ? statById[v.videoId].views : 0, v.publishedAt))
      }));
      const channelIds = Array.from(new Set(videos.map((v) => v.channelId)));
      setProgress(75);
      setStatus(`Đang lấy thông tin ${channelIds.length} kênh cùng ngách…`);
      const channels = channelIds.length ? await getChannels({ ids: channelIds, keys: ytKeys, signal }) : [];
      const channelRows = channels.map((ch) => ({
        id: ch.id,
        title: ch.snippet.title,
        thumbnail: ch.snippet.thumbnails && ch.snippet.thumbnails.default ? ch.snippet.thumbnails.default.url : '',
        subs: Number(ch.statistics.subscriberCount || 0),
        views: Number(ch.statistics.viewCount || 0),
        videos: Number(ch.statistics.videoCount || 0),
        country: ch.snippet.country || ''
      })).sort((a, b) => b.subs - a.subs);

      const summary = {
        trendVideos: fullVideos.filter((v) => v.vph >= 1000).length,
        uniqueChannels: channelRows.length,
        totalViews: fullVideos.reduce((s, v) => s + v.views, 0)
      };
      // Gợi ý chủ đề từ tags video (AI tùy chọn nhưng dùng dữ liệu thật).
      const topicSuggestions = Array.from(
        new Set(
          fullVideos
            .slice()
            .sort((a, b) => b.views - a.views)
            .slice(0, 10)
            .map((v) => v.title.replace(/\s*[|\-–—].*$/, '').trim())
        )
      ).slice(0, 8);

      setNicheData({ videos: fullVideos, channels: channelRows, summary, topicSuggestions });
      setProgress(100);
      setStatus(`Hoàn tất ngách "${niche.title}": ${fullVideos.length} video, ${channelRows.length} kênh đối thủ.`);
      toast(`Quét ngách xong: ${summary.trendVideos} video đang trending, ${summary.uniqueChannels} đối thủ.`, 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi quét ngách: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setLoading(false);
    }
  };

  const stop = () => {
    stopRef.current = true;
    abort.cancel();
  };

  const analyzeNow = () => {
    if (loading) return;
    if (activeNiche) {
      scanNiche(activeNiche);
      return;
    }
    if (niches.length) {
      scanNiche(niches[0]);
      return;
    }
    generateNiches();
  };

  const resetFilters = () => {
    setSeedKeyword('');
    setCategory(null);
    setTargetCount(100);
    setKeywordLimit(50);
    setTimeRange('90');
    setNiches([]);
    setNicheData(null);
    setActiveNiche(null);
    setStatus('');
    setProgress(0);
  };

  return (
    <div className="vtw-niche-layout">
      {/* ---- Sidebar: bộ lọc & công cụ ---- */}
      <aside className="vtw-niche-sidebar">
        <div className="vtw-niche-brand">
          <Zap size={18} /> NICHE RESEARCH
        </div>

        <div className="vtw-niche-block">
          <div className="vtw-niche-block-head">
            <span className="vtw-niche-block-label">Từ khóa / Ngách research</span>
            <button
              type="button"
              className="vtw-niche-ai-btn"
              onClick={generateNiches}
              disabled={loading}
              title="AI gợi ý ngách theo khu vực và nhóm chủ đề"
            >
              <Sparkles size={10} /> Xem gợi ý ngách
            </button>
          </div>
          <textarea
            className="vtw-main-input vtw-niche-textarea"
            rows={2}
            placeholder="Ví dụ: nấu ăn, chăm sóc thú cưng..."
            value={seedKeyword}
            onChange={(e) => setSeedKeyword(e.target.value)}
          />
        </div>

        <div className="vtw-niche-two">
          <label className="vtw-niche-field">
            <span className="vtw-niche-block-label">Khu vực tìm kiếm</span>
            <select className="vtw-main-input" value={region} onChange={(e) => setRegion(e.target.value)}>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="vtw-niche-field">
            <span className="vtw-niche-block-label">Thời gian đăng</span>
            <select className="vtw-main-input" value={timeRange} onChange={(e) => setTimeRange(e.target.value)}>
              <option value="1">24 giờ qua</option>
              <option value="7">7 ngày qua</option>
              <option value="14">14 ngày qua</option>
              <option value="30">30 ngày qua</option>
              <option value="90">90 ngày qua</option>
              <option value="365">1 năm qua</option>
              <option value="any">Toàn thời gian</option>
            </select>
          </label>
        </div>

        <div className="vtw-niche-block">
          <div className="vtw-niche-block-head">
            <span className="vtw-niche-block-label">Mục tiêu kết quả</span>
            <span className="vtw-niche-block-value">{targetCount} mục</span>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            step="10"
            className="vtw-niche-range"
            value={targetCount}
            onChange={(e) => setTargetCount(Number(e.target.value))}
          />
          <div className="vtw-niche-range-legend">
            <span>10</span>
            <span>30</span>
            <span>50</span>
            <span>100</span>
          </div>
        </div>

        <div className="vtw-niche-block">
          <div className="vtw-niche-block-head">
            <span className="vtw-niche-block-label">Hiển thị từ khóa</span>
            <span className="vtw-niche-block-value">{keywordLimit === 50 ? '50 items' : keywordLimit === 100 ? '100 from' : 'all'}</span>
          </div>
          <select className="vtw-main-input" value={keywordLimit} onChange={(e) => setKeywordLimit(Number(e.target.value))}>
            <option value={50}>50 from</option>
            <option value={100}>100 from</option>
            <option value={200}>Toàn bộ (Tất cả)</option>
          </select>
        </div>

        {loading ? (
          <button type="button" className="vtw-niche-stop-btn" onClick={stop}>
            <Square size={14} /> DỪNG PHÂN TÍCH
          </button>
        ) : (
          <button type="button" className="vtw-niche-scan-btn" onClick={analyzeNow}>
            <Zap size={15} /> PHÂN TÍCH NGAY
          </button>
        )}

        <div className="vtw-niche-block">
          <div className="vtw-niche-block-label">Công cụ phân tích</div>
          <div className="vtw-niche-cat-list">
            <button type="button" className={`vtw-niche-cat-btn ${tool === 'Video xu hướng' ? 'is-active' : ''}`} onClick={() => setTool('Video xu hướng')}>
              <LineChart size={13} /> Video xu hướng
            </button>
            <button type="button" className={`vtw-niche-cat-btn ${tool === 'Kênh/ngách xu hướng' ? 'is-active' : ''}`} onClick={() => setTool('Kênh/ngách xu hướng')}>
              <Users size={13} /> Kênh/ngách xu hướng
            </button>
            <button type="button" className={`vtw-niche-cat-btn ${tool === 'Tổng quan' ? 'is-active' : ''}`} onClick={() => setTool('Tổng quan')}>
              <Compass size={13} /> Tổng quan
            </button>
            <button type="button" className={`vtw-niche-cat-btn ${tool === 'Khám phá Shorts' ? 'is-active' : ''}`} onClick={() => setTool('Khám phá Shorts')}>
              <Compass size={13} /> Khám phá Shorts
            </button>
            <button type="button" className={`vtw-niche-cat-btn ${tool === 'Từ Khóa' ? 'is-active' : ''}`} onClick={() => setTool('Từ Khóa')}>
              <Compass size={13} /> Từ Khóa
            </button>
            <button type="button" className={`vtw-niche-cat-btn ${tool === 'Mẫu ảnh thu nhỏ' ? 'is-active' : ''}`} onClick={() => setTool('Mẫu ảnh thu nhỏ')}>
              <Compass size={13} /> Mẫu ảnh thu nhỏ
            </button>
          </div>
        </div>

        <div className="vtw-niche-block">
          <div className="vtw-niche-block-label">Nhóm ngách</div>
          <div className="vtw-niche-cat-list">
            <button
              type="button"
              className={`vtw-niche-cat-btn ${!category ? 'is-active' : ''}`}
              onClick={() => setCategory(null)}
            >
              Tất cả / AI tự chọn
            </button>
            {NICHE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`vtw-niche-cat-btn ${category === cat.id ? 'is-active' : ''}`}
                onClick={() => setCategory(cat.id)}
                title={cat.seeds.join(', ')}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* ---- Content ---- */}
      <div className="vtw-niche-content">
        <div className="tk-niche-filters">
          <div className="tk-niche-scroll">
            <button
              type="button"
              className={`tk-niche-chip${chip === 'Lượt xem' ? ' is-active' : ''}`}
              onClick={() => setChip((prev) => (prev === 'Lượt xem' ? null : 'Lượt xem'))}
            >
              Lượt xem
            </button>
            <button
              type="button"
              className={`tk-niche-chip${chip === 'Người đăng ký ≤ 250.000' ? ' is-active' : ''}`}
              onClick={() => setChip((prev) => (prev === 'Người đăng ký ≤ 250.000' ? null : 'Người đăng ký ≤ 250.000'))}
            >
              Người đăng ký ≤ 250.000
            </button>
            <button
              type="button"
              className={`tk-niche-chip${chip === 'Loại nội dung' ? ' is-active' : ''}`}
              onClick={() => setChip((prev) => (prev === 'Loại nội dung' ? null : 'Loại nội dung'))}
            >
              Loại nội dung
            </button>
            <button
              type="button"
              className={`tk-niche-chip${chip === 'Quốc gia kênh' ? ' is-active' : ''}`}
              onClick={() => setChip((prev) => (prev === 'Quốc gia kênh' ? null : 'Quốc gia kênh'))}
            >
              Quốc gia kênh
            </button>
            <button
              type="button"
              className={`tk-niche-chip${chip === 'Lọc thêm' ? ' is-active' : ''}`}
              onClick={() => setChip((prev) => (prev === 'Lọc thêm' ? null : 'Lọc thêm'))}
            >
              Lọc thêm
            </button>
            <button
              type="button"
              className={`tk-niche-chip${chip === 'Sắp xếp' ? ' is-active' : ''}`}
              onClick={() => setChip((prev) => (prev === 'Sắp xếp' ? null : 'Sắp xếp'))}
            >
              Sắp xếp
            </button>
            <button type="button" className="tk-niche-chip tk-niche-chip--red" onClick={resetFilters}>
              Xóa bỏ lọc
            </button>
            <button type="button" className="tk-niche-scan-chip" onClick={analyzeNow} disabled={loading}>
              Quét
            </button>
          </div>
        </div>

        <div className="vtw-niche-body">
          {(loading || progress > 0) && status && (
            <div className="vtw-niche-progress">
              <div className="vtw-progress">
                <div className="vtw-progress-bar" style={{ width: progress + '%' }} />
              </div>
              <div className="vtw-progress-text">
                <span>{status}</span>
                <span className="vtw-progress-key">Ngôn ngữ AI: {profile.language}</span>
              </div>
            </div>
          )}

          {/* ---- Ngách AI đề xuất ---- */}
          {!!niches.length && (
            <div className="vtw-results-box">
              <div className="vtw-results-header">
                <div className="vtw-results-heading">
                  <div className="vtw-results-title">NGÁCH AI ĐỀ XUẤT — {countryName}</div>
                  <span className="vtw-results-count">{niches.length}</span>
                  <span className="vtw-results-note">{profile.note}</span>
                </div>
              </div>
              <div className="vtw-niche-suggestions">
                {niches.map((n) => (
                  <div
                    key={n.id}
                    className={`vtw-niche-suggestion${activeNiche && activeNiche.id === n.id ? ' is-active' : ''}`}
                  >
                    <div className="vtw-niche-suggestion-main">
                      <div className="vtw-niche-suggestion-title">
                        <Compass size={13} /> {n.title}
                      </div>
                      <div className="vtw-niche-suggestion-reason">{n.reason}</div>
                      {!!n.suggestedKeywords.length && (
                        <div className="vtw-tag-list">
                          {n.suggestedKeywords.map((k, i) => (
                            <span key={i} className="vtw-tag vtw-tag--green">{k}</span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="vtw-niche-suggestion-actions">
                      <button type="button" className="vtw-mini-btn vtw-mini-btn--green" onClick={() => scanNiche(n)}>
                        <Play size={11} /> Quét ngách
                      </button>
                      <button
                        type="button"
                        className="vtw-mini-btn vtw-mini-btn--gray"
                        title="Copy từ khóa chính"
                        onClick={() => {
                          navigator.clipboard
                            .writeText(n.keyword)
                            .then(() => toast('Đã copy từ khóa "' + n.keyword + '".', 'success'))
                            .catch(() => toast('Không copy được.', 'error'));
                        }}
                      >
                        <Copy size={10} /> {n.keyword}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ---- Dữ liệu ngách đang chọn ---- */}
          {nicheData && activeNiche && (
            <>
              <div className="vtw-stat-grid vtw-stat-grid--4">
                <SummaryCard label="Video Đang Trending" value={nicheData.summary.trendVideos} icon={<Flame size={13} />} color="#f1c40f" />
                <SummaryCard label="Đối Thủ Cùng Ngách" value={nicheData.summary.uniqueChannels} icon={<Users size={13} />} color="#9b59b6" />
                <SummaryCard
                  label="Tổng View Ngách (Item)"
                  value={(nicheData.summary.totalViews / 1e6).toFixed(1) + 'M'}
                  icon={<Eye size={13} />}
                  color="#e74c3c"
                />
                <SummaryCard
                  label="View TB / Video"
                  value={formatCompact(
                    nicheData.videos.length
                      ? nicheData.summary.totalViews / nicheData.videos.length
                      : 0
                  )}
                  icon={<Eye size={13} />}
                  color="#3498db"
                />
              </div>

              {!!nicheData.videos.length && (
                <div className="vtw-results-box">
                  <div className="vtw-results-header">
                    <div className="vtw-results-heading">
                      <div className="vtw-results-title">VIDEO NGÁCH "{activeNiche.title.toUpperCase()}"</div>
                      <span className="vtw-results-count">{nicheData.videos.length}</span>
                    </div>
                    <div className="vtw-results-actions">
                      <button
                        type="button"
                        className="vtw-action-btn vtw-action-btn--green"
                        onClick={() => {
                          const lines = nicheData.videos.map((v) => [v.title, v.channelTitle, formatNumber(v.views), formatDate(v.publishedAt), v.vph, 'https://www.youtube.com/watch?v=' + v.videoId]);
                          downloadText(
                            'ngach-video.csv',
                            '\uFEFF' + ['Tiêu đề,Kênh,Views,Ngày đăng,VPH,URL'].concat(lines.map((l) => l.map((x) => /[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x).join(','))).join('\n'),
                            'text/csv;charset=utf-8'
                          );
                          toast('Đã xuất video ngách ra CSV.', 'success');
                        }}
                      >
                        <ExternalLink size={11} /> XUẤT CSV
                      </button>
                    </div>
                  </div>
                  <div className="vtw-niche-video-pad">
                    <div className="tk-niche-video-grid">
                      {nicheData.videos.map((v) => (
                        <div key={v.videoId} className="tk-niche-video-card">
                          <button
                            type="button"
                            className="tk-niche-video-thumb"
                            onClick={() => openVideoPreview(v.videoId, v.title)}
                            title={v.title}
                          >
                            {v.thumbnail ? <img src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
                            <span className="tk-niche-video-views">{formatCompact(v.views)} views</span>
                          </button>
                          <div className="tk-niche-video-body">
                            <div className="tk-niche-video-title" title={v.title}>
                              {v.title}
                            </div>
                            <div className="tk-niche-video-channel">{v.channelTitle}</div>
                            <div className="tk-niche-video-foot">
                              <span>{formatDate(v.publishedAt)}</span>
                              <span
                                className="tk-niche-video-vph"
                                style={{ color: v.vph >= 1000 ? '#16a34a' : '#94a3b8' }}
                              >
                                VPH {formatNumber(v.vph)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {!!nicheData.channels.length && (
                <div className="vtw-results-box">
                  <div className="vtw-results-header">
                    <div className="vtw-results-heading">
                      <div className="vtw-results-title">KÊNH ĐỐI THỦ CÙNG NGÁCH</div>
                      <span className="vtw-results-count">{nicheData.channels.length}</span>
                    </div>
                  </div>
                  <div className="vtw-niche-video-pad">
                    <div className="tk-niche-channel-grid">
                      {nicheData.channels.map((ch) => (
                        <div key={ch.id} className="tk-niche-channel-card">
                          {ch.thumbnail ? (
                            <img src={ch.thumbnail} alt="" className="vtw-channel-avatar" referrerPolicy="no-referrer" loading="lazy" />
                          ) : null}
                          <div className="vtw-spy-profile-main">
                            <a
                              href={`https://youtube.com/channel/${ch.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="vtw-channel-link"
                              title={ch.title}
                            >
                              {ch.title}
                            </a>
                            <div className="vtw-subtext">
                              {formatCompact(ch.subs)} sub · {formatCompact(ch.views)} view · {formatNumber(ch.videos)} video
                            </div>
                            <button
                              type="button"
                              className="vtw-niche-link-btn"
                              onClick={() => {
                                window.dispatchEvent(
                                  new CustomEvent('tk-open-spy', { detail: { channelId: ch.id, name: ch.title } })
                                );
                                toast(`Đã chuyển "${ch.title}" sang tab SPY.`, 'info');
                              }}
                            >
                              → Phân tích SPY kênh này
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {!!nicheData.topicSuggestions.length && (
                <div className="vtw-results-box">
                  <div className="vtw-results-header">
                    <div className="vtw-results-heading">
                      <div className="vtw-results-title">GỢI Ý CHỦ ĐỀ TỪ VIDEO TOP VIEW</div>
                      <span className="vtw-results-note">Nguồn: tiêu đề video thật cùng ngách.</span>
                    </div>
                  </div>
                  <div className="vtw-niche-video-pad">
                    <div className="tk-nts-note">
                      Ngách lấy ưu tiên từ kênh khác cùng chủ đề. Nguồn: {activeNiche.keyword}
                    </div>
                    <div className="vtw-topic-list">
                      {nicheData.topicSuggestions.map((t, i) => (
                        <div key={i} className="vtw-topic-row">
                          <span className="vtw-topic-text" title={t}>{t}</span>
                          <button
                            type="button"
                            className="vtw-mini-btn vtw-mini-btn--orange"
                            title="Copy từ khóa"
                            onClick={() => {
                              navigator.clipboard
                                .writeText(t)
                                .then(() => toast('Đã copy: ' + t, 'success'))
                                .catch(() => toast('Không copy được.', 'error'));
                            }}
                          >
                            <Copy size={10} /> Copy
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {!niches.length && !nicheData && !loading && (
            <div className="vtw-niche-empty">
              <h3>Sẵn sàng phân tích ngách</h3>
              <p>Nhập từ khóa hoặc ngách bạn đang quan tâm vào sidebar để bắt đầu khai thác dữ liệu từ YouTube API.</p>
            </div>
          )}

          {/* ---- Lịch sử nghiên cứu ---- */}
          {!!history.length && (
            <div className="vtw-results-box">
              <div className="vtw-results-header">
                <div className="vtw-results-heading">
                  <div className="vtw-results-title">
                    <History size={12} /> LỊCH SỬ NGHIÊN CỨU GẦN ĐÂY
                  </div>
                  <span className="vtw-results-count">{history.length}</span>
                </div>
                <div className="vtw-results-actions">
                  <button
                    type="button"
                    className="vtw-action-btn vtw-action-btn--red"
                    onClick={() => {
                      setHistory([]);
                      saveJSON(KEYS.nicheHistory, []);
                    }}
                  >
                    <Trash2 size={11} /> XÓA LỊCH SỬ
                  </button>
                </div>
              </div>
              <div className="vtw-niche-history">
                {history.map((h, i) => (
                  <div key={i} className="vtw-niche-history-row">
                    <div className="vtw-niche-history-main">
                      <div className="vtw-niche-history-title">
                        {h.region} {h.category ? '· ' + h.category : ''} · {h.count} ngách
                      </div>
                      <div className="vtw-subtext">
                        {new Date(h.at).toLocaleString('vi-VN')} — {(h.niches || []).map((n) => n.title).join(', ')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, icon, color }) {
  return (
    <div className="vtw-stat-card">
      <span className="vtw-stat-label" style={{ color }}>
        {icon} {label}
      </span>
      <span className="vtw-stat-value">{value}</span>
    </div>
  );
}
