import React, { useState, useMemo, useEffect } from 'react';
import { BadgeCheck, Square, Users, Eye, Video, CalendarDays, ExternalLink, Plus, TrendingUp, Zap, Search, RotateCcw, Sparkles } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { getChannels, getChannelUploads, getVideos, parseChannelInput, searchChannels } from '../lib/youtube';
import { generateContent } from '../lib/gemini';
import { splitReportSections } from '../lib/report';
import { formatCompact, formatNumber, formatDate, channelAgeDays, vph, secondsToDuration } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

const CHANNEL_AI_SECTIONS = [
  { key: 'THÔNG TIN', label: 'Thông tin' },
  { key: 'KIẾM TIỀN', label: 'Kiếm tiền' },
  { key: 'VIDEO', label: 'Video' },
  { key: 'ĐỊNH VỊ', label: 'Định vị' },
  { key: 'CẬI THIỆN', label: 'Cải thiện' },
  { key: 'KẾT LUẬN', label: 'Kết luận' }
];

export default function ChannelCheckerTab() {
  const { ytKeys, geminiKeys, geminiSelection, geminiRotationEnabled, geminiRotationModels, toast, setApiModalOpen, openVideoPreview } = useAppState();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState(null);
  const [recent, setRecent] = useState([]);
  const [channelReport, setChannelReport] = useState('');
  const [channelAiTab, setChannelAiTab] = useState(CHANNEL_AI_SECTIONS[0].key);
  const [analyzingChannel, setAnalyzingChannel] = useState(false);
  const abort = useAbort();

  const check = async () => {
    const raw = String(input || '').trim();
    if (!raw) {
      toast('Dán link hoặc ID kênh YouTube cần kiểm tra.', 'error');
      return;
    }
    if (!ytKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key YouTube nội bộ khả dụng (liên hệ quản trị viên).' : 'Chưa có key YouTube. Mở Cài đặt API để nhập key.', 'error');
      setApiModalOpen(true);
      return;
    }
    setLoading(true);
    setChannel(null);
    setRecent([]);
    setChannelReport('');
    setStatus('Đang kiểm tra kênh…');
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      let id = parseChannelInput(raw);
      let channels = id.startsWith('UC') ? await getChannels({ ids: [id], keys: ytKeys, signal }) : [];
      if (!channels.length) {
        setStatus('Đang tìm kênh theo tên/handle…');
        const found = await searchChannels({ q: raw, maxResults: 5, keys: ytKeys, signal });
        const first = (found.items || [])[0];
        if (!first) throw new Error('Không tìm thấy kênh phù hợp.');
        const cid = (first.snippet && first.snippet.channelId) || (first.id && first.id.channelId);
        channels = await getChannels({ ids: [cid], keys: ytKeys, signal });
      }
      const ch = channels[0];
      setChannel(ch);
      setStatus('Đang lấy video mới nhất của kênh…');
      const playlistItems = await getChannelUploads({ channelId: ch.id, maxResults: 12, keys: ytKeys, signal });
      const ids = playlistItems.map((i) => i.contentDetails.videoId).filter(Boolean);
      const videos = ids.length ? await getVideos({ ids, keys: ytKeys, signal }) : [];
      setRecent(
        videos
          .map((v) => ({
            id: v.id,
            title: v.snippet.title,
            publishedAt: v.snippet.publishedAt,
            views: Number(v.statistics.viewCount || 0),
            duration: secondsToDuration(v.contentDetails && v.contentDetails.duration),
            vph: Math.round(vph(v.statistics.viewCount, v.snippet.publishedAt)),
            thumbnail: v.snippet.thumbnails && v.snippet.thumbnails.medium ? v.snippet.thumbnails.medium.url : ''
          }))
          .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
      );
      setStatus('Đã kiểm tra xong kênh.');
      toast('Đã kiểm tra kênh thành công.', 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setLoading(false);
    }
  };

  const st = (channel && channel.statistics) || {};
  const snippet = (channel && channel.snippet) || {};
  const avgViews = st.videoCount ? Math.round(Number(st.viewCount || 0) / Number(st.videoCount)) : 0;
  const ageDays = channel ? Math.round(channelAgeDays(snippet.publishedAt)) : 0;

  // Báo cáo AI kênh tách theo 6 mục (tabs).
  const channelSections = useMemo(
    () => splitReportSections(channelReport, CHANNEL_AI_SECTIONS.map((s) => s.key)),
    [channelReport]
  );
  const activeChannelAi = CHANNEL_AI_SECTIONS.find((s) => s.key === channelAiTab) || CHANNEL_AI_SECTIONS[0];
  const channelAiBody = (channelSections[activeChannelAi.key] || '').trim() || (channelReport || '').trim();

  // ---------- PHÂN TÍCH AI KÊNH ----------
  const analyzeChannelAI = async () => {
    if (!channel) {
      toast('Chưa có dữ liệu kênh. Kiểm tra kênh trước.', 'error');
      return;
    }
    if (!geminiKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key AI nội bộ khả dụng (liên hệ quản trị viên).' : 'Lỗi: Vui lòng nhập ít nhất 1 key AI ở Cài đặt API.', 'error');
      setApiModalOpen(true);
      return;
    }
    setAnalyzingChannel(true);
    setStatus('AI đang phân tích kênh…');
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      const recentPerf = recent.map(
        (u) => `- "${u.title}" | ${formatDate(u.publishedAt)} | ${formatNumber(u.views)} view | VPH ${formatNumber(u.vph)} | ${u.duration}`
      );
      const kw = channel.brandingSettings && channel.brandingSettings.channel && channel.brandingSettings.channel.keywords;
      const prompt = [
        `Bạn là chuyên gia phân tích kênh YouTube. Hãy viết BÁO CÁO PHÂN TÍCH kênh: ${snippet.title}`,
        `ID Kênh: ${channel.id}`,
        `Thời gian: ${new Date().toLocaleString('vi-VN')}`,
        '',
        'THỐNG KÊ TỔNG:',
        `- Subscribers: ${formatNumber(st.subscriberCount)}`,
        `- Tổng view: ${formatNumber(st.viewCount)}`,
        `- Tổng số video: ${formatNumber(st.videoCount)}`,
        `- Ngày tạo kênh: ${formatDate(snippet.publishedAt)}`,
        `- Tuổi kênh (ngày): ${formatNumber(ageDays)}`,
        `- Quốc gia: ${snippet.country || 'Không rõ'}`,
        `- View TB/video: ${formatCompact(avgViews)}`,
        kw ? `- Từ khóa kênh: ${String(kw).slice(0, 160)}` : '',
        '',
        `VIDEO MỚI NHẤT (${recent.length}, dữ liệu thật):`,
        ...recentPerf,
        '',
        'YÊU CẦU BÁO CÁO (viết bằng tiếng Việt, không markdown):',
        'Viết đúng 6 phần sau, mỗi phần bắt đầu bằng TÊN PHẦN trên một dòng riêng, không thêm số thứ tự, không tiêu đề phụ lề:',
        'THÔNG TIN: tổng hợp chân dung kênh (tên, ngày tạo, quốc gia, sub, view, số video, định vị).',
        'KIẾM TIỀN: đánh giá khả năng kiếm tiền/monetize tiềm năng, RPM giả định, hướng thu nhập.',
        'VIDEO: phân tích hiệu suất video (VPH trung bình, video nổi bật, format, tần suất đăng).',
        'ĐỊNH VỊ: đánh giá vị thế kênh trong ngách/thị trường, điểm mạnh/điểm yếu.',
        'CẬI THIỆN: gợi ý cải thiện cụ thể để tăng trưởng.',
        'KẾT LUẬN: 1 câu IN HOA kèm emoji (🚀/🎯/⚠️/💀), kèm lý do dựa trên số liệu.',
        '',
        'Dựa trên dữ liệu thật phía trên, không được bịa số.'
      ].filter(Boolean).join('\n');
      const { text } = await generateContent({
        keys: geminiKeys,
        selection: geminiSelection,
        rotationModels: geminiRotationEnabled ? geminiRotationModels : null,
        prompt,
        signal
      });
      const report = String(text || '').trim();
      setChannelReport(report);
      const secs = splitReportSections(report, CHANNEL_AI_SECTIONS.map((s) => s.key));
      const firstFilled = CHANNEL_AI_SECTIONS.find((s) => (secs[s.key] || '').trim());
      setChannelAiTab((firstFilled || CHANNEL_AI_SECTIONS[0]).key);
      setStatus('Phân tích AI kênh hoàn tất.');
      toast('Đã xong báo cáo AI cho kênh.', 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi AI: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setAnalyzingChannel(false);
    }
  };

  useEffect(() => {
    if (!channel) return;
    setChannelAiTab(CHANNEL_AI_SECTIONS[0].key);
  }, [channel]);

  return (
    <div>
      <div className="vtw-hero-card vtw-hero-card--channel">
        <div className="vtw-hero-head">
          <span className="vtw-hero-icon">
            <Zap size={20} />
          </span>
          <h2 className="vtw-hero-title">KIỂM TRA THÔNG TIN KÊNH</h2>
        </div>
        <p className="vtw-hero-desc">
          Phân tích toàn diện stats kênh: Subscriber, Views, Region và khả năng Monetization.
        </p>
        <div className="vtw-hero-form vtw-hero-form--channel">
          <div className="vtw-hero-input vtw-hero-input--channel">
            <Search size={17} />
            <input
              type="text"
              placeholder="Dán link kênh (ví dụ: youtube.com/@TenKenh)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !loading) check();
              }}
            />
          </div>
          {loading ? (
            <button type="button" className="vtw-hero-btn vtw-hero-btn--stop" onClick={() => abort.cancel()}>
              <Square size={15} /> Dừng
            </button>
          ) : (
            <button type="button" className="vtw-hero-btn vtw-hero-btn--orange" onClick={check}>
              <Search size={16} /> Kiểm tra Kênh
            </button>
          )}
        </div>
      </div>

      {status && <div className="vtw-toolbar-status">{status}</div>}

      {channel && (
        <>
          <div className="vtw-results-box">
            <div className="vtw-results-header">
              <div className="vtw-results-heading">
                <div className="vtw-results-title">THÔNG TIN KÊNH</div>
                <a
                  href={`https://youtube.com/channel/${channel.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="vtw-results-link"
                >
                  Mở kênh <ExternalLink size={10} />
                </a>
              </div>
              <div className="vtw-results-actions">
                <button
                  type="button"
                  className="vtw-action-btn vtw-action-btn--purple"
                  onClick={analyzeChannelAI}
                  disabled={analyzingChannel || !channel}
                >
                  <Sparkles size={12} /> {analyzingChannel ? 'ĐANG PHÂN TÍCH…' : 'PHÂN TÍCH AI'}
                </button>
              </div>
            </div>
            <div className="vtw-channel-detail">
              {snippet.thumbnails && snippet.thumbnails.medium ? (
                <img
                  src={snippet.thumbnails.medium.url}
                  alt=""
                  className="vtw-channel-detail-avatar"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              <div className="vtw-channel-detail-main">
                <div className="vtw-channel-detail-name">{snippet.title}</div>
                <div className="vtw-channel-detail-meta">
                  Tạo {formatDate(snippet.publishedAt)} · {formatNumber(ageDays)} ngày tuổi · Quốc gia:{' '}
                  {snippet.country || 'Không rõ'}
                </div>
                {(channel.brandingSettings && channel.brandingSettings.channel && channel.brandingSettings.channel.keywords) ? (
                  <div className="vtw-subtext vtw-channel-keywords">
                    Từ khóa kênh: {channel.brandingSettings.channel.keywords.slice(0, 160)}
                  </div>
                ) : null}
                <div className="vtw-channel-stats">
                  <Stat label="Subscribers" value={formatCompact(st.subscriberCount)} icon={<Users size={12} />} color="#2563eb" />
                  <Stat label="Tổng view" value={formatCompact(st.viewCount)} icon={<Eye size={12} />} color="#e74c3c" />
                  <Stat label="Tổng video" value={formatNumber(st.videoCount)} icon={<Video size={12} />} color="#16a34a" />
                  <Stat label="View TB/video" value={formatCompact(avgViews)} icon={<Eye size={12} />} color="#f59e0b" />
                  <Stat label="Sub/ngày" value={formatCompact(ageDays ? Number(st.subscriberCount || 0) / ageDays : 0)} icon={<TrendingUp size={12} />} color="#9b59b6" />
                </div>
                <div className="vtw-channel-actions">
                  <button
                    type="button"
                    className="vtw-mini-btn vtw-mini-btn--green"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent('tk-add-tracking', {
                          detail: {
                            id: channel.id,
                            name: snippet.title,
                            url: `https://youtube.com/channel/${channel.id}`,
                            icon: snippet.thumbnails && snippet.thumbnails.default ? snippet.thumbnails.default.url : '',
                            country: snippet.country || '',
                            publishedAt: snippet.publishedAt,
                            age: ageDays,
                            subs: Number(st.subscriberCount || 0),
                            views: Number(st.viewCount || 0)
                          }
                        })
                      );
                      toast(`Đã thêm kênh "${snippet.title}" vào Theo dõi đối thủ.`, 'success');
                    }}
                  >
                    <Plus size={12} /> Thêm vào Tracking
                  </button>
                  <button
                    type="button"
                    className="vtw-mini-btn vtw-mini-btn--purple"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent('tk-open-spy', { detail: { channelId: channel.id, name: snippet.title } })
                      );
                      toast(`Đã chuyển kênh "${snippet.title}" sang tab SPY để phân tích sâu.`, 'info');
                    }}
                  >
                    Phân tích SPY
                  </button>
                </div>
              </div>
            </div>
          </div>

          {channelReport && (
            <div className="vtw-report-block">
              <div className="vtw-ai-tabs" role="tablist">
                {CHANNEL_AI_SECTIONS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    role="tab"
                    aria-selected={channelAiTab === s.key}
                    className={`vtw-ai-tab${channelAiTab === s.key ? ' vtw-tab-active' : ''}`}
                    onClick={() => setChannelAiTab(s.key)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="vtw-report-label">Báo cáo AI kênh (AI) — {activeChannelAi.label}</div>
              <div className="vtw-spy-report">{channelAiBody}</div>
            </div>
          )}

          {!!recent.length && (
            <div className="vtw-results-box">
              <div className="vtw-results-header">
                <div className="vtw-results-heading">
                  <div className="vtw-results-title">VIDEO MỚI NHẤT</div>
                  <span className="vtw-results-count">{recent.length}</span>
                </div>
              </div>
              <div className="vtw-tracking-table-box">
                <table className="vtw-tracking-table">
                  <thead>
                    <tr>
                      <th>Video</th>
                      <th>Ngày đăng</th>
                      <th>Thời lượng</th>
                      <th className="vtw-cell-right">Views</th>
                      <th className="vtw-cell-right">VPH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((v) => (
                      <tr key={v.id}>
                        <td className="vtw-cell-video">
                          <button
                            type="button"
                            className="vtw-video-link"
                            onClick={() => openVideoPreview(v.id, v.title)}
                            title={v.title}
                          >
                            {v.title}
                          </button>
                        </td>
                        <td>{formatDate(v.publishedAt)}</td>
                        <td>{v.duration}</td>
                        <td className="vtw-cell-right">{formatNumber(v.views)}</td>
                        <td
                          className="vtw-cell-right vtw-cell-strong"
                          style={{ color: v.vph >= 5000 ? '#16a34a' : v.vph >= 1000 ? '#f59e0b' : '#94a3b8' }}
                        >
                          {formatNumber(v.vph)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

    </div>
  );
}

function Stat({ label, value, icon, color }) {
  return (
    <div className="vtw-stat-card !p-2.5">
      <span className="vtw-stat-label" style={{ color }}>
        {icon} {label}
      </span>
      <span className="vtw-stat-value !text-[14px]">{value}</span>
    </div>
  );
}
