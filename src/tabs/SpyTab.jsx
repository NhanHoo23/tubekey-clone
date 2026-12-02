import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Square, Download, Trash2, FileText, ExternalLink, Users, Eye, Video, History, Sparkles } from 'lucide-react';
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
  const [historyOpen, setHistoryOpen] = useState(false);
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
      <div className="vtw-toolbar-card vtw-spy-card">
        <label className="vtw-toolbar-label" htmlFor="spy-channel-input">Channel ID:</label>
        <input
          id="spy-channel-input"
          type="text"
          className="vtw-main-input vtw-spy-input"
          placeholder="UC... hoặc URL kênh"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !loading) runSpy();
          }}
        />
        {loading ? (
          <button type="button" className="vtw-spy-action vtw-spy-action--stop" onClick={stop}>
            <Square size={13} /> DỪNG
          </button>
        ) : (
          <button type="button" className="vtw-spy-action vtw-spy-action--green" onClick={runSpy}>
            <Crosshair size={14} /> PHÂN TÍCH SPY
          </button>
        )}
        <button
          type="button"
          className="vtw-history-btn"
          onClick={() => setHistoryOpen((v) => !v)}
          aria-expanded={historyOpen}
        >
          <History size={14} /> LỊCH SỬ DỰ ÁN ({projects.length})
        </button>
      </div>

      {status && <div className="vtw-toolbar-status">{status}</div>}

      {channel && (
        <>
          <div className="vtw-stat-grid">
            <StatCard label="Kênh" value={channel.snippet.title} icon={<Crosshair size={13} />} color="#8e44ad" small />
            <StatCard label="Subscribers" value={formatCompact(st.subscriberCount)} icon={<Users size={13} />} color="#2563eb" />
            <StatCard label="Tổng View" value={formatCompact(st.viewCount)} icon={<Eye size={13} />} color="#e74c3c" />
            <StatCard label="Tổng Video" value={formatNumber(st.videoCount)} icon={<Video size={13} />} color="#16a34a" />
            <StatCard label="View TB (mới)" value={formatCompact(avgViews)} icon={<Eye size={13} />} color="#f59e0b" />
            <StatCard label="VPH TB (mới)" value={formatNumber(avgVph)} icon={<Video size={13} />} color="#9b59b6" />
          </div>

          <div className="vtw-results-box">
            <div className="vtw-results-header">
              <div className="vtw-results-heading">
                <div className="vtw-results-title">DANH SÁCH VIDEO MỚI NHẤT</div>
                <span className="vtw-results-count">{uploads.length}</span>
                <span className="vtw-results-note">
                  Video VPH ≥ 5000: <strong>{recentViral}</strong> —{' '}
                  {recentViral >= 5 ? 'Kênh có lực kéo thật' : 'cần theo dõi thêm'}
                </span>
              </div>
              <div className="vtw-results-actions">
                <button
                  type="button"
                  className="vtw-action-btn vtw-action-btn--purple"
                  onClick={analyzeAI}
                  disabled={analyzing || !channel}
                >
                  <Sparkles size={12} /> {analyzing ? 'ĐANG PHÂN TÍCH…' : 'PHÂN TÍCH AI'}
                </button>
                <button
                  type="button"
                  className="vtw-action-btn vtw-action-btn--green"
                  onClick={exportReport}
                  disabled={!channel}
                >
                  <Download size={12} /> XUẤT BÁO CÁO
                </button>
                <button
                  type="button"
                  className="vtw-action-btn vtw-action-btn--blue"
                  onClick={saveProject}
                  disabled={!channel}
                >
                  <FileText size={12} /> LƯU DỰ ÁN
                </button>
              </div>
            </div>
            <div className="vtw-tracking-table-box">
              <table className="vtw-tracking-table">
                <thead>
                  <tr>
                    <th>Video</th>
                    <th>Ngày đăng</th>
                    <th className="vtw-cell-right">Views</th>
                    <th className="vtw-cell-right">Likes</th>
                    <th className="vtw-cell-right">Comments</th>
                    <th>Thời lượng</th>
                    <th className="vtw-cell-right">VPH</th>
                  </tr>
                </thead>
                <tbody>
                  {uploads.map((u) => (
                    <tr key={u.id}>
                      <td className="vtw-cell-video">
                        <button
                          type="button"
                          className="vtw-video-link"
                          onClick={() => openVideoPreview(u.id, u.title)}
                          title={u.title}
                        >
                          {u.title}
                        </button>
                      </td>
                      <td>{formatDate(u.publishedAt)}</td>
                      <td className="vtw-cell-right">{formatNumber(u.views)}</td>
                      <td className="vtw-cell-right">{formatCompact(u.likes)}</td>
                      <td className="vtw-cell-right">{formatCompact(u.comments)}</td>
                      <td>{u.duration}</td>
                      <td
                        className="vtw-cell-right vtw-cell-strong"
                        style={{ color: u.vph >= 5000 ? '#16a34a' : u.vph >= 1000 ? '#f59e0b' : '#94a3b8' }}
                      >
                        {formatNumber(u.vph)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {report && (
            <div className="vtw-report-block">
              <div className="vtw-report-label">Báo cáo SPY (AI)</div>
              <div className="vtw-spy-report">{report}</div>
            </div>
          )}
        </>
      )}

      {historyOpen && (
        <div className="vtw-results-box">
          <div className="vtw-results-header">
            <div className="vtw-results-heading">
              <div className="vtw-results-title">DỰ ÁN SPY ĐÃ LƯU</div>
              <span className="vtw-results-count">{projects.length}</span>
            </div>
            <div className="vtw-results-actions">
              <button type="button" className="vtw-action-btn vtw-action-btn--red" onClick={() => setHistoryOpen(false)}>
                ĐÓNG
              </button>
            </div>
          </div>
          {projects.length ? (
            <div className="vtw-spy-projects">
              {projects.map((p) => (
                <div key={p.channelId} className="vtw-spy-profile">
                  {p.thumbnail ? (
                    <img src={p.thumbnail} alt="" className="vtw-channel-avatar" referrerPolicy="no-referrer" />
                  ) : null}
                  <div className="vtw-spy-profile-main">
                    <a
                      href={`https://youtube.com/channel/${p.channelId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="vtw-channel-link"
                    >
                      {p.name} <ExternalLink size={10} />
                    </a>
                    <div className="vtw-subtext">
                      Lưu: {new Date(p.savedAt).toLocaleString('vi-VN')} ·{' '}
                      {p.stats ? formatCompact(p.stats.subscriberCount) + ' sub' : ''}
                    </div>
                    {p.report && (
                      <div className="vtw-spy-profile-note" title={p.report}>
                        {p.report.split('\n').find((l) => /^[🚀🎯⚠️💀]/.test(l.trim())) || p.report.slice(0, 90) + '…'}
                      </div>
                    )}
                  </div>
                  <div className="vtw-row-actions">
                    <button
                      type="button"
                      className="vtw-mini-btn vtw-mini-btn--green"
                      onClick={() => {
                        setInput(p.channelId);
                        setHistoryOpen(false);
                      }}
                    >
                      SPY LẠI
                    </button>
                    <button
                      type="button"
                      className="vtw-icon-btn vtw-icon-btn--red"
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
          ) : (
            <div className="vtw-results-empty">Chưa có dự án SPY nào được lưu.</div>
          )}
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
