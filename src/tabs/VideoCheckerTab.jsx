import React, { useState } from 'react';
import { FileVideo, Sparkles, Copy, Square, ExternalLink, ThumbsUp, MessageSquare, Eye, Clock, Trash2 } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { getVideos, parseVideoInput, getChannels } from '../lib/youtube';
import { generateContent } from '../lib/gemini';
import { KEYS, loadJSON, saveJSON } from '../lib/store';
import { formatCompact, formatNumber, formatDate, vph, secondsToDuration } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

export default function VideoCheckerTab() {
  const { ytKeys, geminiKeys, geminiSelection, geminiRotationEnabled, geminiRotationModels, toast, setApiModalOpen, openVideoPreview } = useAppState();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [status, setStatus] = useState('');
  const [video, setVideo] = useState(null);
  const [channelInfo, setChannelInfo] = useState(null);
  const [analysis, setAnalysis] = useState('');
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
        'Viết phân tích bằng tiếng Việt, không markdown, gồm các phần:',
        '1. TỔNG QUAN: vì sao video này có/không có lượng view như vậy.',
        '2. TAGS & TỪ KHÓA: tag nào tốt, tag nào nên thêm nếu làm video tương tự.',
        '3. TIÊU ĐỀ & THUMBNAIL: nhận xét cấu trúc tiêu đề, gợi ý cải thiện.',
        '4. KẾT LUẬN: 1 câu IN HOA kèm emoji (🚀 Video mẫu đáng học / ⚠️ Bình thường / 💀 Yếu), kèm lý do ngắn.'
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

  return (
    <div>
      <div className="vtw-spy-toolbar">
        <input
          type="text"
          className="vtw-main-input flex-1 min-w-[260px] h-9"
          placeholder="Dán link video YouTube (youtube.com/watch?v=... hoặc youtu.be/... hoặc shorts/...)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !loading) check();
          }}
        />
        {loading ? (
          <button type="button" className="vtw-stop-btn h-9" onClick={() => abort.cancel()}>
            <Square size={13} className="inline mr-1" /> DỪNG
          </button>
        ) : (
          <button type="button" className="vtw-scan-btn h-9" onClick={check}>
            <FileVideo size={14} className="inline mr-1" /> KIỂM TRA VIDEO
          </button>
        )}
        <button
          type="button"
          className="px-5 h-9 rounded-[10px] bg-[#8e44ad] text-white font-black uppercase shadow-md hover:brightness-110 disabled:opacity-50"
          onClick={analyze}
          disabled={analyzing || !video}
        >
          <Sparkles size={13} className="inline mr-1" /> {analyzing ? 'ĐANG PHÂN TÍCH…' : 'PHÂN TÍCH AI'}
        </button>
      </div>

      {status && <div className="text-[11px] text-[#555] mt-2">{status}</div>}

      {video && (
        <>
          <div className="vtw-results-box mt-4">
            <div className="vtw-results-header">
              <div className="vtw-results-title">THÔNG TIN VIDEO</div>
              <a
                href={`https://www.youtube.com/watch?v=${video.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-[10px] underline opacity-90 flex items-center gap-1"
              >
                Mở trên YouTube <ExternalLink size={10} />
              </a>
            </div>
            <div className="p-4 flex flex-col md:flex-row gap-4">
              <button
                type="button"
                className="md:w-[280px] shrink-0 rounded-lg overflow-hidden border border-[#e2e8f0] bg-black"
                onClick={() => openVideoPreview(video.id, video.title)}
                title="Xem trước video"
              >
                {video.thumbnail ? (
                  <img src={video.thumbnail} alt="" className="w-full aspect-video object-cover" referrerPolicy="no-referrer" />
                ) : null}
              </button>
              <div className="min-w-0 flex-1">
                <div className="font-black text-[13px] text-[#1e293b] leading-snug">{video.title}</div>
                <div className="text-[11px] text-[#64748b] mt-1">
                  Kênh: <strong>{video.channelTitle}</strong>
                  {channelInfo ? ` · ${formatCompact(channelInfo.statistics.subscriberCount)} sub` : ''}
                  {' '}· Đăng {formatDate(video.publishedAt)} · Thời lượng {video.duration}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
                  <Stat label="Views" value={formatNumber(video.views)} icon={<Eye size={12} />} color="#e74c3c" />
                  <Stat label="Likes" value={formatNumber(video.likes)} icon={<ThumbsUp size={12} />} color="#2563eb" />
                  <Stat label="Comments" value={formatNumber(video.comments)} icon={<MessageSquare size={12} />} color="#16a34a" />
                  <Stat label="VPH" value={formatNumber(vphValue)} icon={<Clock size={12} />} color="#9b59b6" />
                </div>
              </div>
            </div>

            <div className="border-t border-[#eee] p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-black text-[11px] text-[#2c3e50] uppercase">
                  Tags ({video.tags.length}) — bấm copy để dùng lại
                </div>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-md bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe] font-bold text-[11px] flex items-center gap-1 hover:bg-[#dbeafe] disabled:opacity-50"
                  onClick={copyTags}
                  disabled={!video.tags.length}
                >
                  <Copy size={12} /> Copy tags
                </button>
              </div>
              {video.tags.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {video.tags.map((t, i) => (
                    <span key={i} className="vtw-badge bg-[#f1f5f9] text-[#475569]">
                      {t}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-[#94a3b8]">Video không có tags.</div>
              )}
            </div>
          </div>

          {analysis && (
            <div className="mt-4">
              <div className="text-[11px] font-black uppercase text-[#8e44ad] mb-2">Phân tích video (AI)</div>
              <div className="vtw-spy-report">{analysis}</div>
            </div>
          )}
        </>
      )}

      {!!history.length && (
        <div className="vtw-results-box mt-4">
          <div className="vtw-results-header" style={{ background: '#475569' }}>
            <div className="vtw-results-title">VIDEO ĐÃ KIỂM TRA GẦN ĐÂY ({history.length})</div>
          </div>
          <div className="vtw-tracking-table-box">
            <table className="vtw-tracking-table">
              <thead>
                <tr>
                  <th className="px-2 py-1 border-r border-[#ccc]">Video</th>
                  <th className="px-2 py-1 border-r border-[#ccc] text-right">Views</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Kiểm tra lúc</th>
                  <th className="px-2 py-1 text-center w-16">Xóa</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <button
                        type="button"
                        className="text-left text-[#2563eb] hover:underline font-bold truncate block max-w-[420px]"
                        onClick={() => setInput(h.id)}
                        title={h.title}
                      >
                        {h.title}
                      </button>
                    </td>
                    <td className="text-right">{formatCompact(h.views)}</td>
                    <td>{new Date(h.checkedAt).toLocaleString('vi-VN')}</td>
                    <td className="text-center">
                      <button
                        type="button"
                        className="text-[#dc2626] p-1 rounded hover:bg-[#fee2e2]"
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
