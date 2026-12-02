import React, { useState, useEffect, useMemo } from 'react';
import { FileVideo, Sparkles, Copy, Square, ExternalLink, ThumbsUp, MessageSquare, Eye, Clock, Trash2, Search, RotateCcw } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { getVideos, parseVideoInput, getChannels } from '../lib/youtube';
import { generateContent } from '../lib/gemini';
import { splitReportSections } from '../lib/report';
import { KEYS, loadJSON, saveJSON } from '../lib/store';
import { formatCompact, formatNumber, formatDate, vph, secondsToDuration } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

const VIDEO_AI_SECTIONS = [
  { key: 'TỔNG QUAN', label: 'Tổng quan' },
  { key: 'CHI TIẾT', label: 'Chi tiết' },
  { key: 'SEO', label: 'SEO' },
  { key: 'ĐÁNH GIÁ', label: 'Đánh giá' },
  { key: 'NỘI DUNG', label: 'Nội dung' },
  { key: 'KẾT LUẬN', label: 'Kết luận' }
];

export default function VideoCheckerTab() {
  const { ytKeys, geminiKeys, geminiSelection, geminiRotationEnabled, geminiRotationModels, toast, setApiModalOpen, openVideoPreview } = useAppState();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [status, setStatus] = useState('');
  const [video, setVideo] = useState(null);
  const [channelInfo, setChannelInfo] = useState(null);
  const [analysis, setAnalysis] = useState('');
  const [videoAiTab, setVideoAiTab] = useState(VIDEO_AI_SECTIONS[0].key);
  const [history, setHistory] = useState(() => loadJSON(KEYS.videoHistory, []));
  const abort = useAbort();

  const check = async () => {
    const id = parseVideoInput(input);
    if (!id) {
      toast('Dán link video YouTube hoặc Video ID (11 ký tự).', 'error');
      return;
    }
    if (!ytKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key YouTube nội bộ khả dụng (liên hệ quản trị viên).' : 'Chưa có key YouTube. Mở Cài đặt API để nhập key.', 'error');
      setApiModalOpen(true);
      return;
    }
    setLoading(true);
    setVideo(null);
    setChannelInfo(null);
    setAnalysis('');
    setStatus('Đang kiểm tra video…');
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      const items = await getVideos({ ids: [id], keys: ytKeys, signal });
      if (!items.length) throw new Error('Không tìm thấy video (riêng tư hoặc ID sai).');
      const v = items[0];
      setVideo({
        id: v.id,
        title: v.snippet.title,
        channelId: v.snippet.channelId,
        channelTitle: v.snippet.channelTitle,
        publishedAt: v.snippet.publishedAt,
        views: Number(v.statistics.viewCount || 0),
        likes: Number(v.statistics.likeCount || 0),
        comments: Number(v.statistics.commentCount || 0),
        tags: v.snippet.tags || [],
        description: (v.snippet.description || '').slice(0, 600),
        duration: secondsToDuration(v.contentDetails && v.contentDetails.duration),
        thumbnail: v.snippet.thumbnails && v.snippet.thumbnails.medium ? v.snippet.thumbnails.medium.url : ''
      });
      // Thông tin kênh chủ video.
      const chs = await getChannels({ ids: [v.snippet.channelId], keys: ytKeys, signal }).catch(() => []);
      if (chs[0]) setChannelInfo(chs[0]);
      // Lịch sử.
      const entry = { id: v.id, title: v.snippet.title, views: Number(v.statistics.viewCount || 0), checkedAt: Date.now() };
      const next = [entry, ...history.filter((h) => h.id !== v.id)].slice(0, 20);
      setHistory(next);
      saveJSON(KEYS.videoHistory, next);
      setStatus('Đã kiểm tra video. Có thể bấm "PHÂN TÍCH AI" để bóc tách.');
      toast('Đã kiểm tra video thành công.', 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setLoading(false);
    }
  };

  const analyze = async () => {
    if (!video) return;
    if (!geminiKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key AI nội bộ khả dụng (liên hệ quản trị viên).' : 'Lỗi: Vui lòng nhập ít nhất 1 key AI ở Cài đặt API.', 'error');
      setApiModalOpen(true);
      return;
    }
    setAnalyzing(true);
    setStatus('AI đang phân tích video…');
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      const prompt = [
        'Bạn là chuyên gia nghiên cứu nội dung YouTube. Phân tích video sau (dữ liệu thật):',
        `Tiêu đề: "${video.title}"`,
        `Kênh: ${video.channelTitle}`,
        `Ngày đăng: ${formatDate(video.publishedAt)}`,
        `Lượt xem: ${formatNumber(video.views)} | Like: ${formatNumber(video.likes)} | Bình luận: ${formatNumber(video.comments)}`,
        `Thời lượng: ${video.duration} | VPH (view/giờ): ${Math.round(vph(video.views, video.publishedAt))}`,
        video.tags.length ? `Tags (${video.tags.length}): ${video.tags.slice(0, 40).join(', ')}` : 'Video không có tags.',
        `Mô tả (cắt ngắn): ${video.description.slice(0, 300)}`,
        '',
        'YÊU CẦU BÁO CÁO (viết bằng tiếng Việt, không markdown):',
        'Viết đúng 6 phần sau, mỗi phần bắt đầu bằng TÊN PHẦN trên một dòng riêng, không thêm số thứ tự, không tiêu đề phụ lề:',
        'TỔNG QUAN: vì sao video này có/không có lượng view như vậy.',
        'CHI TIẾT: phân tích chi tiết các chỉ số (views, likes, comments, VPH, tags, thời lượng).',
        'SEO: nhận xét tag, từ khóa, tiêu đề, thumbnail; gợi ý cải thiện SEO.',
        'ĐÁNH GIÁ: đánh giá mức độ hấp dẫn, chất lượng nội dung, vị thế video.',
        'NỘI DUNG: tóm tắt nội dung chính và gợi ý cấu trúc video.',
        'KẾT LUẬN: 1 câu IN HOA kèm emoji (🚀 Video mẫu đáng học / ⚠️ Bình thường / 💀 Yếu), kèm lý do ngắn.'
      ].join('\n');
      const { text } = await generateContent({
        keys: geminiKeys,
        selection: geminiSelection,
        rotationModels: geminiRotationEnabled ? geminiRotationModels : null,
        prompt,
        signal
      });
      setAnalysis(String(text || '').trim());
      setStatus('Phân tích video hoàn tất.');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi AI: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setAnalyzing(false);
    }
  };

  const copyTags = () => {
    if (!video || !video.tags.length) return;
    const text = video.tags.join(', ');
    navigator.clipboard
      .writeText(text)
      .then(() => toast('Đã copy ' + video.tags.length + ' tags vào clipboard.', 'success'))
      .catch(() => toast('Không copy được — trình duyệt chặn clipboard.', 'error'));
  };

  const vphValue = video ? Math.round(vph(video.views, video.publishedAt)) : 0;

  // Báo cáo AI tách theo 6 mục (tabs).
  const videoSections = useMemo(
    () => splitReportSections(analysis, VIDEO_AI_SECTIONS.map((s) => s.key)),
    [analysis]
  );
  useEffect(() => {
    const firstFilled = VIDEO_AI_SECTIONS.find((s) => (videoSections[s.key] || '').trim());
    if (firstFilled) setVideoAiTab(firstFilled.key);
  }, [analysis, videoSections]);
  const activeVideoAi = VIDEO_AI_SECTIONS.find((s) => s.key === videoAiTab) || VIDEO_AI_SECTIONS[0];
  const videoAiBody = (videoSections[activeVideoAi.key] || '').trim() || (analysis || '').trim();

  return (
    <div>
      <div className="vtw-hero-card vtw-hero-card--video">
        <div className="vtw-hero-head">
          <span className="vtw-hero-icon">
            <FileVideo size={20} />
          </span>
          <h2 className="vtw-hero-title">KIỂM TRA THÔNG TIN VIDEO</h2>
        </div>
        <p className="vtw-hero-desc">
          Phân tích nhanh dữ liệu video: lượt xem, lượt thích, bình luận, thời lượng, giả đăng, RPM ước tính và gợi ý tối ưu.
        </p>
        <div className="vtw-hero-form">
          <div className="vtw-hero-input">
            <Search size={17} />
            <input
              type="text"
              placeholder="Dán link YouTube hoặc Video ID"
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
            <button type="button" className="vtw-hero-btn" onClick={check}>
              <RotateCcw size={16} /> Kiểm tra Video
            </button>
          )}
        </div>
      </div>

      {status && <div className="vtw-toolbar-status">{status}</div>}

      {video && (
        <>
          <div className="vtw-results-box">
            <div className="vtw-results-header">
              <div className="vtw-results-heading">
                <div className="vtw-results-title">THÔNG TIN VIDEO</div>
                <a
                  href={`https://www.youtube.com/watch?v=${video.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="vtw-results-link"
                >
                  Mở trên YouTube <ExternalLink size={10} />
                </a>
              </div>
              <div className="vtw-results-actions">
                <button
                  type="button"
                  className="vtw-action-btn vtw-action-btn--purple"
                  onClick={analyze}
                  disabled={analyzing || !video}
                >
                  <Sparkles size={12} /> {analyzing ? 'ĐANG PHÂN TÍCH…' : 'PHÂN TÍCH AI'}
                </button>
              </div>
            </div>
            <div className="vtw-video-detail">
              <button
                type="button"
                className="vtw-video-thumb"
                onClick={() => openVideoPreview(video.id, video.title)}
                title="Xem trước video"
              >
                {video.thumbnail ? (
                  <img src={video.thumbnail} alt="" referrerPolicy="no-referrer" />
                ) : null}
              </button>
              <div className="vtw-video-info">
                <div className="vtw-video-title">{video.title}</div>
                <div className="vtw-video-meta">
                  Kênh: <strong>{video.channelTitle}</strong>
                  {channelInfo ? ` · ${formatCompact(channelInfo.statistics.subscriberCount)} sub` : ''}
                  {' '}· Đăng {formatDate(video.publishedAt)} · Thời lượng {video.duration}
                </div>
                <div className="vtw-video-stats">
                  <Stat label="Views" value={formatNumber(video.views)} icon={<Eye size={12} />} color="#e74c3c" />
                  <Stat label="Likes" value={formatNumber(video.likes)} icon={<ThumbsUp size={12} />} color="#2563eb" />
                  <Stat label="Comments" value={formatNumber(video.comments)} icon={<MessageSquare size={12} />} color="#16a34a" />
                  <Stat label="VPH" value={formatNumber(vphValue)} icon={<Clock size={12} />} color="#9b59b6" />
                </div>
              </div>
            </div>

            <div className="vtw-video-tags">
              <div className="vtw-video-tags-head">
                <div className="vtw-video-tags-title">Tags ({video.tags.length}) — bấm copy để dùng lại</div>
                <button
                  type="button"
                  className="vtw-mini-btn vtw-mini-btn--blue"
                  onClick={copyTags}
                  disabled={!video.tags.length}
                >
                  <Copy size={12} /> Copy tags
                </button>
              </div>
              {video.tags.length ? (
                <div className="vtw-tag-list">
                  {video.tags.map((t, i) => (
                    <span key={i} className="vtw-tag">{t}</span>
                  ))}
                </div>
              ) : (
                <div className="vtw-subtext">Video không có tags.</div>
              )}
            </div>
          </div>

          {analysis && (
            <div className="vtw-report-block">
              <div className="vtw-ai-tabs" role="tablist">
                {VIDEO_AI_SECTIONS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    role="tab"
                    aria-selected={videoAiTab === s.key}
                    className={`vtw-ai-tab${videoAiTab === s.key ? ' vtw-tab-active' : ''}`}
                    onClick={() => setVideoAiTab(s.key)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="vtw-report-label">Phân tích video (AI) — {activeVideoAi.label}</div>
              <div className="vtw-spy-report">{videoAiBody}</div>
            </div>
          )}
        </>
      )}

      {!!history.length && (
        <div className="vtw-results-box">
          <div className="vtw-results-header">
            <div className="vtw-results-heading">
              <div className="vtw-results-title">VIDEO ĐÃ KIỂM TRA GẦN ĐÂY</div>
              <span className="vtw-results-count">{history.length}</span>
            </div>
          </div>
          <div className="vtw-tracking-table-box">
            <table className="vtw-tracking-table">
              <thead>
                <tr>
                  <th>Video</th>
                  <th className="vtw-cell-right">Views</th>
                  <th>Kiểm tra lúc</th>
                  <th className="vtw-cell-center">Xóa</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="vtw-cell-video">
                      <button
                        type="button"
                        className="vtw-video-link"
                        onClick={() => setInput(h.id)}
                        title={h.title}
                      >
                        {h.title}
                      </button>
                    </td>
                    <td className="vtw-cell-right">{formatCompact(h.views)}</td>
                    <td>{new Date(h.checkedAt).toLocaleString('vi-VN')}</td>
                    <td className="vtw-cell-center">
                      <button
                        type="button"
                        className="vtw-icon-btn vtw-icon-btn--red"
                        onClick={() => {
                          const next = history.filter((x) => x.id !== h.id);
                          setHistory(next);
                          saveJSON(KEYS.videoHistory, next);
                        }}
                        aria-label="Xóa"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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
