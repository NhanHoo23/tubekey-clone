import React, { useEffect, useRef, useState } from 'react';
import { Compass, Square, Sparkles, Trash2, ExternalLink, Play, Users, Flame, Eye, Copy, History } from 'lucide-react';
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
        publishedAfter: new Date(Date.now() - 90 * 864e5).toISOString(),
        order: 'viewCount',
        maxResults: 24,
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

  return (
    <div className="vtw-niche-layout">
      {/* ---- Sidebar: nhóm ngách ---- */}
      <aside className="vtw-niche-sidebar">
        <div className="text-[11px] font-black uppercase text-[#294463] px-1">Nhóm ngách</div>
        <button
          type="button"
          className={`tk-niche-cat-btn w-full justify-start ${!category ? 'is-active' : ''}`}
          onClick={() => setCategory(null)}
        >
          🌍 Tất cả / AI tự chọn
        </button>
        {NICHE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`tk-niche-cat-btn w-full justify-start ${category === cat.id ? 'is-active' : ''}`}
            onClick={() => setCategory(cat.id)}
            title={cat.seeds.join(', ')}
          >
            {cat.label}
          </button>
        ))}
      </aside>

      {/* ---- Content ---- */}
      <div className="vtw-niche-content">
        <div className="tk-niche-filters">
          <div className="tk-niche-scroll">
            <div className="tk-niche-toolbar">
              <span className="tk-niche-label font-bold text-[12px]">Khu vực:</span>
              <select
                className="vtw-main-input h-7"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              <span className="text-[10px] text-[#94a3b8] hidden md:inline">
                Ngôn ngữ AI: {profile.language}
              </span>
            </div>
            <div className="tk-niche-scan" style={{ marginLeft: 'auto' }}>
              {loading ? (
                <button type="button" className="vtw-stop-btn !py-1.5 !px-4" onClick={stop}>
                  <Square size={12} className="inline mr-1" /> DỪNG
                </button>
              ) : (
                <button type="button" className="vtw-scan-btn !py-1.5 !px-5" onClick={generateNiches}>
                  <Sparkles size={13} className="inline mr-1" /> SINH NGÁCH (AI)
                </button>
              )}
            </div>
          </div>
        </div>

        {(loading || progress > 0) && status && (
          <div className="px-1 mb-2">
            <div className="vtw-progress">
              <div className="vtw-progress-bar" style={{ width: progress + '%' }} />
            </div>
            <div className="text-[10px] text-[#555] mt-1">{status}</div>
          </div>
        )}

        {/* ---- Ngách AI đề xuất ---- */}
        {!!niches.length && (
          <div className="vtw-results-box mb-3">
            <div className="vtw-results-header" style={{ background: '#16a34a' }}>
              <div className="vtw-results-title">NGÁCH AI ĐỀ XUẤT — {countryName}</div>
              <div className="text-[10px] opacity-90">{profile.note}</div>
            </div>
            <div className="p-3 grid gap-2">
              {niches.map((n) => (
                <div
                  key={n.id}
                  className={`border rounded-xl p-3 transition-all ${
                    activeNiche && activeNiche.id === n.id
                      ? 'border-[#16a34a] bg-[#f0fdf4] shadow-sm'
                      : 'border-[#e2e8f0] bg-white hover:border-[#86efac]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-black text-[13px] text-[#166534] flex items-center gap-2">
                        <Compass size={13} /> {n.title}
                      </div>
                      <div className="text-[11px] text-[#475569] mt-1 leading-relaxed">{n.reason}</div>
                      {!!n.suggestedKeywords.length && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {n.suggestedKeywords.map((k, i) => (
                            <span key={i} className="vtw-badge bg-[#f0fdf4] text-[#15803d] border border-[#bbf7d0]">
                              {k}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        className="px-3 py-1.5 rounded-lg bg-[#16a34a] text-white font-bold text-[11px] hover:brightness-110 flex items-center gap-1"
                        onClick={() => scanNiche(n)}
                      >
                        <Play size={11} /> Quét ngách
                      </button>
                      <button
                        type="button"
                        className="px-2 py-1 rounded-lg bg-[#f1f5f9] text-[#475569] border border-[#e2e8f0] text-[10px] font-bold flex items-center gap-1"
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
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ---- Dữ liệu ngách đang chọn ---- */}
        {nicheData && activeNiche && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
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
              <div className="vtw-results-box mb-3">
                <div className="vtw-results-header">
                  <div className="vtw-results-title">VIDEO NGÁCH "{activeNiche.title.toUpperCase()}" ({nicheData.videos.length})</div>
                  <button
                    type="button"
                    className="vtw-scan-limit-button"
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
                    <ExternalLink size={11} /> Xuất CSV
                  </button>
                </div>
                <div className="p-3">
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
                          <span className="absolute bottom-1 right-1 bg-black/80 text-white text-[9px] px-1.5 py-0.5 rounded font-bold">
                            {formatCompact(v.views)} views
                          </span>
                        </button>
                        <div className="p-2 min-w-0">
                          <div className="text-[11px] font-bold text-[#1e293b] leading-snug line-clamp-2" title={v.title}>
                            {v.title}
                          </div>
                          <div className="text-[9px] text-[#94a3b8] mt-1 truncate">{v.channelTitle}</div>
                          <div className="flex items-center justify-between mt-1">
                            <span className="text-[9px] text-[#64748b]">{formatDate(v.publishedAt)}</span>
                            <span
                              className="text-[9px] font-black"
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
              <div className="vtw-results-box mb-3">
                <div className="vtw-results-header" style={{ background: '#6d256d' }}>
                  <div className="vtw-results-title">KÊNH ĐỐI THỦ CÙNG NGÁCH ({nicheData.channels.length})</div>
                </div>
                <div className="p-3">
                  <div className="tk-niche-channel-grid">
                    {nicheData.channels.map((ch) => (
                      <div key={ch.id} className="tk-niche-channel-card">
                        {ch.thumbnail ? (
                          <img src={ch.thumbnail} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" loading="lazy" />
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <a
                            href={`https://youtube.com/channel/${ch.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[12px] font-bold text-[#2563eb] hover:underline truncate block"
                            title={ch.title}
                          >
                            {ch.title}
                          </a>
                          <div className="text-[10px] text-[#64748b] mt-0.5">
                            {formatCompact(ch.subs)} sub · {formatCompact(ch.views)} view · {formatNumber(ch.videos)}{' '}
                            video
                          </div>
                          <button
                            type="button"
                            className="mt-1.5 text-[9px] font-bold text-[#7c3aed] hover:underline"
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
                <div className="vtw-results-header" style={{ background: '#704416' }}>
                  <div className="vtw-results-title">GỢI Ý CHỦ ĐỀ TỪ VIDEO TOP VIEW</div>
                  <div className="text-[10px] opacity-90">Nguồn: tiêu đề video thật cùng ngách.</div>
                </div>
                <div className="p-3">
                  <div className="tk-nts-note text-[10px] text-[#64748b] mb-2">
                    Ngách lấy ưu tiên từ kênh khác cùng chủ đề. Nguồn: {activeNiche.keyword}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {nicheData.topicSuggestions.map((t, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 border border-[#e2e8f0] rounded-lg px-3 py-2 bg-white hover:border-[#fdba74]"
                      >
                        <span className="text-[11px] font-bold text-[#431407] min-w-0 truncate">{t}</span>
                        <button
                          type="button"
                          className="shrink-0 px-2 py-1 rounded-md bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa] text-[10px] font-bold flex items-center gap-1"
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

        {/* ---- Lịch sử nghiên cứu ---- */}
        {!!history.length && (
          <div className="vtw-results-box mt-3">
            <div className="vtw-results-header" style={{ background: '#183b59' }}>
              <div className="vtw-results-title flex items-center gap-1.5">
                <History size={12} /> LỊCH SỬ NGHIÊN CỨU GẦN ĐÂY
              </div>
              <button
                type="button"
                className="vtw-scan-limit-button"
                onClick={() => {
                  setHistory([]);
                  saveJSON(KEYS.nicheHistory, []);
                }}
              >
                <Trash2 size={11} /> Xóa lịch sử
              </button>
            </div>
            <div className="p-3 flex flex-col gap-1.5">
              {history.map((h, i) => (
                <div key={i} className="flex items-center justify-between gap-2 border border-[#e2e8f0] rounded-lg px-3 py-2 bg-white">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#1e293b]">
                      {h.region} {h.category ? '· ' + h.category : ''} · {h.count} ngách
                    </div>
                    <div className="text-[9px] text-[#94a3b8] truncate max-w-[480px]">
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
