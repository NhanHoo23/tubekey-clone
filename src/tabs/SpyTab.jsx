import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Square, Download, Trash2, FileText, ExternalLink, Users, Eye, Video } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { getChannels, getChannelUploads, getVideos, searchChannels, parseChannelInput } from '../lib/youtube';
import { generateContent } from '../lib/gemini';
import { maskKey } from '../lib/sequentialKeys';
import { KEYS, loadJSON, saveJSON } from '../lib/store';
import { formatCompact, formatNumber, formatDate, vph, secondsToDuration, downloadText } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

const MAX_UPLOADS = 25;

export default function SpyTab() {
  const { ytKeys, geminiKeys, geminiSelection, geminiRotationEnabled, geminiRotationModels, toast, setApiModalOpen, openVideoPreview } = useAppState();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [report, setReport] = useState('');
  const [projects, setProjects] = useState(() => loadJSON(KEYS.spyProjects, []));
  const abort = useAbort();
  const pendingSpy = useRef(null);

  // Nhận kênh gửi sang từ tab Tìm kênh.
  useEffect(() => {
    const handler = (e) => {
      const { channelId, name } = e.detail || {};
      if (channelId) {
        pendingSpy.current = channelId;
        setInput(name || channelId);
        toast(`Đã nhận kênh "${name || channelId}" — bấm SPY để phân tích.`, 'info');
      }
    };
    window.addEventListener('tk-open-spy', handler);
    return () => window.removeEventListener('tk-open-spy', handler);
  }, [toast]);

  const runSpy = async () => {
    const channelId = parseChannelInput(input);
    if (!channelId) {
      toast('Vui lòng dán link hoặc ID kênh YouTube.', 'error');
      return;
    }
    if (!ytKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key YouTube nội bộ khả dụng (liên hệ quản trị viên).' : 'Chưa có key YouTube. Mở Cài đặt API để nhập key.', 'error');
      setApiModalOpen(true);
      return;
    }
    setLoading(true);
    setChannel(null);
    setUploads([]);
    setReport('');
    setStatus('Đang lấy thông tin kênh…');
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      const channels = await getChannels({ ids: [channelId.startsWith('UC') ? channelId : ''], keys: ytKeys, signal }).catch(() => []);
      let ch = channels[0];
      if (!ch) {
        setStatus('ID không dạng UC — đang tìm kênh theo tên/handle…');
        const found = await searchChannels({ q: input.trim(), maxResults: 5, keys: ytKeys, signal });
        const first = (found.items || [])[0];
        if (!first) throw new Error('Không tìm thấy kênh phù hợp với đầu vào.');
        const id = first.snippet.channelId || first.id.channelId;
        ch = (await getChannels({ ids: [id], keys: ytKeys, signal }))[0];
      }
      setChannel(ch);
      setStatus('Đang lấy danh sách video mới nhất…');
      const playlistItems = await getChannelUploads({ channelId: ch.id, maxResults: MAX_UPLOADS, keys: ytKeys, signal });
      const videoIds = playlistItems.map((i) => i.contentDetails.videoId).filter(Boolean);
      const videos = videoIds.length ? await getVideos({ ids: videoIds, keys: ytKeys, signal }) : [];
      const rows = videos.map((v) => ({
        id: v.id,
        title: v.snippet.title,
        publishedAt: v.snippet.publishedAt,
        views: Number(v.statistics.viewCount || 0),
        likes: Number(v.statistics.likeCount || 0),
        comments: Number(v.statistics.commentCount || 0),
        duration: secondsToDuration(
          (v.contentDetails && v.contentDetails.duration) || ''
        ),
        tags: v.snippet.tags || [],
        vph: Math.round(vph(v.statistics.viewCount, v.snippet.publishedAt)),
        thumbnail: v.snippet.thumbnails && v.snippet.thumbnails.medium ? v.snippet.thumbnails.medium.url : ''
      }));
      rows.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
      setUploads(rows);
      setStatus(`Đã lấy ${rows.length} video mới nhất. Sẵn sàng phân tích AI.`);
      toast('Đã tải dữ liệu kênh + video. Bấm "PHÂN TÍCH AI" để có báo cáo SPY.', 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setLoading(false);
    }
  };

  const analyzeAI = async () => {
    if (!channel) {
      toast('Chưa có dữ liệu kênh. Chạy SPY trước.', 'error');
      return;
    }
    if (!geminiKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key AI nội bộ khả dụng (liên hệ quản trị viên).' : 'Lỗi: Vui lòng nhập ít nhất 1 key AI ở Cài đặt API.', 'error');
      setApiModalOpen(true);
      return;
    }
    setAnalyzing(true);
    setStatus(`AI đang phân tích kênh bằng key ${maskKey(geminiKeys[0])}…`);
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      const st = channel.statistics || {};
      const recentPerf = uploads.map(
        (u) => `- "${u.title}" | ${formatDate(u.publishedAt)} | ${formatNumber(u.views)} view | VPH ${formatNumber(u.vph)} | ${u.duration}`
      );
      const prompt = [
        `Bạn là chuyên gia phân tích kênh YouTube. Hãy viết BÁO CÁO PHÂN TÍCH SPY KÊNH cho kênh: ${channel.snippet.title}`,
        `ID Kênh: ${channel.id}`,
        `Thời gian: ${new Date().toLocaleString('vi-VN')}`,
        '',
        'THỐNG KÊ TỔNG:',
        `- Subscribers: ${formatNumber(st.subscriberCount)}`,
        `- Tổng view: ${formatNumber(st.viewCount)}`,
        `- Tổng số video: ${formatNumber(st.videoCount)}`,
        `- Ngày tạo kênh: ${formatDate(channel.snippet.publishedAt)}`,
        `- Quốc kê: ${channel.snippet.country || 'Không rõ'}`,
        '',
        `DANH SÁCH ${uploads.length} VIDEO MỚI NHẤT (dữ liệu thật):`,
        ...recentPerf,
        '',
        'YÊU CẦU BÁO CÁO (viết bằng tiếng Việt, font chữ sạch, không markdown):',
        '1. ĐÁNH GIÁ TỔNG QUAN: điểm mạnh, điểm yếu của kênh.',
        '2. NỘI DUNG & FORMAT: dạng video chủ đạo, tần suất đăng, format nào đang bùng.',
        '3. HIỆU SUẤT VIDEO: VPH trung bình, video nào nổi bật nhất và vì sao.',
        '4. BÓC TÁCH MẪU: mô tả format có thể học lại (tiêu đề, thumbnail, cấu trúc).',
        '5. KẾT LUẬN: viết 1 câu IN HOA, dứt khoát, có emoji mạnh ở đầu. Chỉ chọn một trong các hướng:',
        '   🚀 KÊNH NGON NÊN SPY / 🎯 ĐÁNG BÓC TÁCH / ⚠️ CẦN TEST THÊM / 💀 BỎ QUA DO QUÁ NÁT.',
        '   Câu kết luận phải kèm 1-2 câu lý do dựa trên số liệu thật phía trên.'
      ].join('\n');
      const { text } = await generateContent({
        keys: geminiKeys,
        selection: geminiSelection,
        rotationModels: geminiRotationEnabled ? geminiRotationModels : null,
        prompt,
        signal
      });
      setReport(String(text || '').trim());
      setStatus('Phân tích SPY hoàn tất.');
      toast('Đã xong báo cáo SPY.', 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi AI: ' + (error && error.message), 'error', 8000);
      setStatus('');
    } finally {
      setAnalyzing(false);
    }
  };

  const saveProject = () => {
    if (!channel) return;
    const entry = {
      channelId: channel.id,
      name: channel.snippet.title,
      thumbnail: channel.snippet.thumbnails && channel.snippet.thumbnails.default ? channel.snippet.thumbnails.default.url : '',
      savedAt: Date.now(),
      report,
      stats: channel.statistics
    };
    const next = [entry, ...projects.filter((p) => p.channelId !== channel.id)].slice(0, 20);
    setProjects(next);
    saveJSON(KEYS.spyProjects, next);
    toast('Đã lưu dự án SPY cho kênh này.', 'success');
  };

  const exportReport = () => {
    if (!channel) return;
    const line = '='.repeat(50);
    const text = [
      line,
      `   BÁO CÁO PHÂN TÍCH SPY KÊNH: ${(channel.snippet.title || '').toUpperCase()}`,
      `   ID Kênh: ${channel.id}`,
      `   Thời gian: ${new Date().toLocaleString('vi-VN')}`,
      line,
      report || '(Chưa có báo cáo AI)',
      '',
      'DANH SÁCH VIDEO MỚI NHẤT:',
      ...uploads.map(
        (u) => `- ${u.title} | ${formatDate(u.publishedAt)} | ${formatNumber(u.views)} views | VPH ${formatNumber(u.vph)}`
      )
    ].join('\n');
    downloadText(`spy-${channel.id}.txt`, text);
  };

  const stop = () => abort.cancel();
  const st = (channel && channel.statistics) || {};
  const avgViews = uploads.length ? Math.round(uploads.reduce((s, u) => s + u.views, 0) / uploads.length) : 0;
  const avgVph = uploads.length ? Math.round(uploads.reduce((s, u) => s + u.vph, 0) / uploads.length) : 0;
  const recentViral = uploads.filter((u) => u.vph >= 5000).length;

  return (
    <div>
      <div className="vtw-spy-toolbar">
        <input
          type="text"
          className="vtw-main-input flex-1 min-w-[260px] h-9"
          placeholder="Dán link kênh YouTube (youtube.com/channel/UC... hoặc @handle) hoặc ID kênh"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !loading) runSpy();
          }}
        />
        {loading ? (
          <button type="button" className="vtw-stop-btn h-9" onClick={stop}>
            <Square size={13} className="inline mr-1" /> DỪNG
          </button>
        ) : (
          <button
            type="button"
            className="vtw-scan-btn h-9"
            onClick={runSpy}
          >
            <Crosshair size={14} className="inline mr-1" /> SPY KÊNH
          </button>
        )}
        <button
          type="button"
          className="px-5 h-9 rounded-[10px] bg-[#8e44ad] text-white font-black uppercase shadow-md hover:brightness-110 disabled:opacity-50"
          onClick={analyzeAI}
          disabled={analyzing || !channel}
        >
          {analyzing ? 'ĐANG PHÂN TÍCH…' : 'PHÂN TÍCH AI'}
        </button>
        <button
          type="button"
          className="px-4 h-9 rounded-[10px] bg-[#16a34a] text-white font-bold text-[11px] hover:brightness-110 disabled:opacity-50 flex items-center gap-1"
          onClick={exportReport}
          disabled={!channel}
        >
          <Download size={13} /> Xuất báo cáo
        </button>
        <button
          type="button"
          className="px-4 h-9 rounded-[10px] bg-[#0ea5e9] text-white font-bold text-[11px] hover:brightness-110 disabled:opacity-50 flex items-center gap-1"
          onClick={saveProject}
          disabled={!channel}
        >
          <FileText size={13} /> Lưu dự án
        </button>
      </div>

      {(loading || analyzing) && (
        <div className="text-[11px] text-[#555] mt-2">{status}</div>
      )}
      {!loading && !analyzing && status && (
        <div className="text-[10px] text-[#777] mt-2">{status}</div>
      )}

      {channel && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 mt-4">
            <StatCard label="Kênh" value={channel.snippet.title} icon={<Crosshair size={13} />} color="#8e44ad" small />
            <StatCard label="Subscribers" value={formatCompact(st.subscriberCount)} icon={<Users size={13} />} color="#2563eb" />
            <StatCard label="Tổng View" value={formatCompact(st.viewCount)} icon={<Eye size={13} />} color="#e74c3c" />
            <StatCard label="Tổng Video" value={formatNumber(st.videoCount)} icon={<Video size={13} />} color="#16a34a" />
            <StatCard label="View TB (mới)" value={formatCompact(avgViews)} icon={<Eye size={13} />} color="#f59e0b" />
            <StatCard label="VPH TB (mới)" value={formatNumber(avgVph)} icon={<Video size={13} />} color="#9b59b6" />
          </div>

          <div className="vtw-results-box mt-4">
            <div className="vtw-results-header">
              <div className="vtw-results-title">DANH SÁCH VIDEO MỚI NHẤT ({uploads.length})</div>
              <div className="text-[10px] opacity-90">
                Video VPH ≥ 5000: <strong>{recentViral}</strong> — {recentViral >= 5 ? 'Kênh có lực kéo thật' : 'cần theo dõi thêm'}
              </div>
            </div>
            <div className="vtw-tracking-table-box">
              <table className="vtw-tracking-table">
                <thead>
                  <tr>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc]">Video</th>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc]">Ngày đăng</th>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc] text-right">Views</th>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc] text-right">Likes</th>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc] text-right">Comments</th>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc]">Thời lượng</th>
                    <th className="px-2 py-1 font-normal text-[11px] border-r border-[#ccc] text-right">VPH</th>
                  </tr>
                </thead>
                <tbody>
                  {uploads.map((u) => (
                    <tr key={u.id}>
                      <td className="max-w-[340px]">
                        <button
                          type="button"
                          className="text-left text-[#2563eb] hover:underline font-bold truncate block max-w-[340px]"
                          onClick={() => openVideoPreview(u.id, u.title)}
                          title={u.title}
                        >
                          {u.title}
                        </button>
                      </td>
                      <td>{formatDate(u.publishedAt)}</td>
                      <td className="text-right">{formatNumber(u.views)}</td>
                      <td className="text-right">{formatCompact(u.likes)}</td>
                      <td className="text-right">{formatCompact(u.comments)}</td>
                      <td>{u.duration}</td>
                      <td className="text-right font-bold" style={{ color: u.vph >= 5000 ? '#16a34a' : u.vph >= 1000 ? '#f59e0b' : '#94a3b8' }}>
                        {formatNumber(u.vph)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {report && (
            <div className="mt-4">
              <div className="text-[11px] font-black uppercase text-[#8e44ad] mb-2">Báo cáo SPY (AI)</div>
              <div className="vtw-spy-report">{report}</div>
            </div>
          )}
        </>
      )}

      {!!projects.length && (
        <div className="vtw-results-box mt-4">
          <div className="vtw-results-header" style={{ background: '#6d28d9' }}>
            <div className="vtw-results-title">DỰ ÁN SPY ĐÃ LƯU ({projects.length})</div>
          </div>
          <div className="p-3 grid gap-2">
            {projects.map((p) => (
              <div key={p.channelId} className="vtw-spy-profile">
                {p.thumbnail ? (
                  <img src={p.thumbnail} alt="" className="w-9 h-9 rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : null}
                <div className="min-w-0 flex-1">
                  <a
                    href={`https://youtube.com/channel/${p.channelId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-[#2563eb] hover:underline truncate block"
                  >
                    {p.name} <ExternalLink size={10} className="inline" />
                  </a>
                  <div className="text-[9px] text-[#94a3b8]">
                    Lưu: {new Date(p.savedAt).toLocaleString('vi-VN')} ·{' '}
                    {p.stats ? formatCompact(p.stats.subscriberCount) + ' sub' : ''}
                  </div>
                  {p.report && (
                    <div className="text-[10px] text-[#64748b] truncate max-w-[560px]" title={p.report}>
                      {p.report.split('\n').find((l) => /^[🚀🎯⚠️💀]/.test(l.trim())) || p.report.slice(0, 90) + '…'}
                    </div>
                  )}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button
                    type="button"
                    className="px-2 py-1 rounded-md bg-[#ecfdf5] text-[#059669] border border-[#a7f3d0] text-[10px] font-bold"
                    onClick={() => setInput(p.channelId)}
                  >
                    SPY lại
                  </button>
                  <button
                    type="button"
                    className="px-1.5 py-1 rounded-md bg-[#fff1f2] text-[#dc2626] border border-[#fecaca]"
                    onClick={() => {
                      const next = projects.filter((x) => x.channelId !== p.channelId);
                      setProjects(next);
                      saveJSON(KEYS.spyProjects, next);
                    }}
                    aria-label="Xóa"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, icon, color, small }) {
  return (
    <div className="vtw-stat-card">
      <span className="vtw-stat-label" style={{ color }}>
        {icon} {label}
      </span>
      <span className={`vtw-stat-value ${small ? 'text-[13px] truncate' : ''}`} title={value}>
        {value}
      </span>
    </div>
  );
}
