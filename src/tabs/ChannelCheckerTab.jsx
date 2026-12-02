import React, { useState } from 'react';
import { BadgeCheck, Square, Users, Eye, Video, CalendarDays, ExternalLink, Plus, TrendingUp } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { getChannels, getChannelUploads, getVideos, parseChannelInput, searchChannels } from '../lib/youtube';
import { formatCompact, formatNumber, formatDate, channelAgeDays, vph, secondsToDuration } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

export default function ChannelCheckerTab() {
  const { ytKeys, toast, setApiModalOpen, openVideoPreview } = useAppState();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState(null);
  const [recent, setRecent] = useState([]);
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

  return (
    <div>
      <div className="vtw-spy-toolbar">
        <input
          type="text"
          className="vtw-main-input flex-1 min-w-[260px] h-9"
          placeholder="Dán link kênh (youtube.com/channel/UC..., /@handle, /c/tên) hoặc ID kênh"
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
            <BadgeCheck size={14} className="inline mr-1" /> KIỂM TRA KÊNH
          </button>
        )}
      </div>

      {status && <div className="text-[11px] text-[#555] mt-2">{status}</div>}

      {channel && (
        <>
          <div className="vtw-results-box mt-4">
            <div className="vtw-results-header">
              <div className="vtw-results-title">THÔNG TIN KÊNH</div>
              <a
                href={`https://youtube.com/channel/${channel.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-[10px] underline opacity-90 flex items-center gap-1"
              >
                Mở kênh <ExternalLink size={10} />
              </a>
            </div>
            <div className="p-4 flex flex-col md:flex-row gap-4">
              {snippet.thumbnails && snippet.thumbnails.medium ? (
                <img
                  src={snippet.thumbnails.medium.url}
                  alt=""
                  className="w-[80px] h-[80px] rounded-full object-cover border-2 border-[#e2e8f0] shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="font-black text-[15px] text-[#1e293b]">{snippet.title}</div>
                <div className="text-[11px] text-[#64748b] mt-1 leading-relaxed">
                  Tạo {formatDate(snippet.publishedAt)} · {formatNumber(ageDays)} ngày tuổi · Quốc gia:{' '}
                  {snippet.country || 'Không rõ'}
                </div>
                {(channel.brandingSettings && channel.brandingSettings.channel && channel.brandingSettings.channel.keywords) ? (
                  <div className="text-[10px] text-[#94a3b8] mt-1">
                    Từ khóa kênh: {channel.brandingSettings.channel.keywords.slice(0, 160)}
                  </div>
                ) : null}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mt-3">
                  <Stat label="Subscribers" value={formatCompact(st.subscriberCount)} icon={<Users size={12} />} color="#2563eb" />
                  <Stat label="Tổng view" value={formatCompact(st.viewCount)} icon={<Eye size={12} />} color="#e74c3c" />
                  <Stat label="Tổng video" value={formatNumber(st.videoCount)} icon={<Video size={12} />} color="#16a34a" />
                  <Stat label="View TB/video" value={formatCompact(avgViews)} icon={<Eye size={12} />} color="#f59e0b" />
                  <Stat label="Sub/ngày" value={formatCompact(ageDays ? Number(st.subscriberCount || 0) / ageDays : 0)} icon={<TrendingUp size={12} />} color="#9b59b6" />
                </div>
                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                    className="px-3 py-1.5 rounded-md bg-[#ecfdf5] text-[#059669] border border-[#a7f3d0] font-bold text-[11px] flex items-center gap-1 hover:bg-[#d1fae5]"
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
                    className="px-3 py-1.5 rounded-md bg-[#faf5ff] text-[#7c3aed] border border-[#ddd6fe] font-bold text-[11px] flex items-center gap-1 hover:bg-[#f3e8ff]"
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

          {!!recent.length && (
            <div className="vtw-results-box mt-4">
              <div className="vtw-results-header" style={{ background: '#842b25' }}>
                <div className="vtw-results-title">VIDEO MỚI NHẤT ({recent.length})</div>
              </div>
              <div className="vtw-tracking-table-box">
                <table className="vtw-tracking-table">
                  <thead>
                    <tr>
                      <th className="px-2 py-1 border-r border-[#ccc]">Video</th>
                      <th className="px-2 py-1 border-r border-[#ccc]">Ngày đăng</th>
                      <th className="px-2 py-1 border-r border-[#ccc]">Thời lượng</th>
                      <th className="px-2 py-1 border-r border-[#ccc] text-right">Views</th>
                      <th className="px-2 py-1 border-r border-[#ccc] text-right">VPH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((v) => (
                      <tr key={v.id}>
                        <td>
                          <button
                            type="button"
                            className="text-left text-[#2563eb] hover:underline font-bold truncate block max-w-[380px]"
                            onClick={() => openVideoPreview(v.id, v.title)}
                            title={v.title}
                          >
                            {v.title}
                          </button>
                        </td>
                        <td>{formatDate(v.publishedAt)}</td>
                        <td>{v.duration}</td>
                        <td className="text-right">{formatNumber(v.views)}</td>
                        <td className="text-right font-bold" style={{ color: v.vph >= 5000 ? '#16a34a' : v.vph >= 1000 ? '#f59e0b' : '#94a3b8' }}>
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

      <div className="mt-4 flex items-center gap-2 text-[10px] text-[#94a3b8]">
        <CalendarDays size={12} /> Kiểm tra kênh giúp đo nhanh: kênh đang tăng trưởng hay đã đứng, VPH video mới thế
        nào trước khi quyết định học format.
      </div>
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
