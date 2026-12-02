import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, Trash2, Download, ExternalLink, TrendingUp } from 'lucide-react';
import { useAppState, useAbort } from '../AppState';
import { getChannels, parseChannelInput } from '../lib/youtube';
import { KEYS, loadJSON, saveJSON } from '../lib/store';
import { formatCompact, formatNumber, formatDate, channelAgeDays, toCSV, downloadText } from '../lib/format';
import { INTERNAL_MODE } from '../lib/builtin-keys';

// Thu nhập ước tính ($/tháng) từ view: RPM ~ $1.2 / 1000 view.
const EST_RPM = 1.2;

export default function TrackingTab() {
  const { ytKeys, toast, setApiModalOpen } = useAppState();
  const [channels, setChannels] = useState(() => loadJSON(KEYS.trackingChannels, []));
  const [input, setInput] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const abort = useAbort();

  useEffect(() => saveJSON(KEYS.trackingChannels, channels), [channels]);

  // Nhận kênh gửi sang từ tab khác.
  useEffect(() => {
    const handler = (e) => {
      const d = e.detail || {};
      if (!d.id) return;
      setChannels((prev) => {
        if (prev.some((c) => c.id === d.id)) {
          toast('Kênh này đã có trong danh sách theo dõi.', 'info');
          return prev;
        }
        return [
          {
            id: d.id,
            name: d.name || d.id,
            url: d.url || `https://youtube.com/channel/${d.id}`,
            icon: d.icon || '',
            country: d.country || '',
            publishedAt: d.publishedAt || '',
            age: d.age || 0,
            niche: d.niche || d.topic || '',
            topic: d.topic || d.niche || '',
            history: [{ at: Date.now(), subs: Number(d.subs) || 0, views: Number(d.views) || 0 }]
          },
          ...prev
        ];
      });
    };
    window.addEventListener('tk-add-tracking', handler);
    return () => window.removeEventListener('tk-add-tracking', handler);
  }, [toast]);

  const addManual = () => {
    const id = parseChannelInput(input);
    if (!id) {
      toast('Dán link hoặc ID kênh YouTube cần theo dõi.', 'error');
      return;
    }
    if (channels.some((c) => c.id === id)) {
      toast('Kênh này đã có trong danh sách theo dõi.', 'info');
      return;
    }
    setChannels((prev) => [
      {
        id,
        name: id,
        url: `https://youtube.com/channel/${id}`,
        icon: '',
        country: '',
        publishedAt: '',
        age: 0,
        niche: '',
        topic: '',
        history: []
      },
      ...prev
    ]);
    setInput('');
    toast('Đã thêm kênh. Bấm "Chụp số liệu" để lấy snapshot đầu tiên.', 'success');
    refreshAll();
  };

  const refreshAll = async () => {
    if (!ytKeys.length) {
      toast(INTERNAL_MODE ? 'Chưa có key YouTube nội bộ khả dụng (liên hệ quản trị viên).' : 'Chưa có key YouTube. Mở Cài đặt API để nhập key.', 'error');
      setApiModalOpen(true);
      return;
    }
    if (!channels.length) {
      toast('Danh sách theo dõi đang trống.', 'error');
      return;
    }
    setRefreshing(true);
    abort.start();
    const signal = abort.signalRef.current.signal;
    try {
      const ids = channels.map((c) => c.id);
      const items = await getChannels({ ids, keys: ytKeys, signal });
      const byId = {};
      for (const ch of items) {
        byId[ch.id] = {
          name: ch.snippet.title,
          icon: ch.snippet.thumbnails && ch.snippet.thumbnails.default ? ch.snippet.thumbnails.default.url : '',
          country: ch.snippet.country || '',
          publishedAt: ch.snippet.publishedAt,
          subs: Number(ch.statistics.subscriberCount || 0),
          views: Number(ch.statistics.viewCount || 0),
          videos: Number(ch.statistics.videoCount || 0),
          keywords: (ch.brandingSettings && ch.brandingSettings.channel && ch.brandingSettings.channel.keywords) || ''
        };
      }
      setChannels((prev) =>
        prev.map((c) => {
          const info = byId[c.id];
          if (!info) return c;
          const last = c.history[c.history.length - 1];
          return {
            ...c,
            name: info.name,
            icon: info.icon,
            country: info.country,
            publishedAt: info.publishedAt,
            age: Math.round(channelAgeDays(info.publishedAt)),
            niche: c.niche || info.keywords,
            topic: c.topic || info.keywords,
            history: [...c.history, { at: Date.now(), subs: info.subs, views: info.views }].slice(-30)
          };
        })
      );
      toast(`Đã chụp snapshot ${items.length}/${channels.length} kênh lúc ${new Date().toLocaleTimeString('vi-VN')}.`, 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') toast('Đã dừng yêu cầu.', 'info');
      else toast('Lỗi làm mới: ' + (error && error.message), 'error', 8000);
    } finally {
      setRefreshing(false);
    }
  };

  const removeChannel = (id) => {
    setChannels((prev) => prev.filter((c) => c.id !== id));
    toast('Đã bỏ theo dõi kênh.', 'info');
  };

  const exportCSV = () => {
    if (!channels.length) return;
    const rows = channels.map((c) => {
      const last = c.history[c.history.length - 1] || {};
      const growth = growthPerDay(c);
      return [
        c.name,
        c.id,
        c.niche || c.topic,
        last.subs,
        last.views,
        historyText(c, 'subs'),
        Math.round(growth.subs),
        historyText(c, 'views'),
        Math.round(growth.views),
        estimateRevenue(c),
        c.url
      ];
    });
    downloadText(
      'theo-doi-doi-thu.csv',
      toCSV(rows, ['Tên Kênh', 'Mã Kênh', 'Ngách/Kênh', 'Subs hiện tại', 'Views hiện tại', 'Lịch Sử Sub (Cũ → Mới)', 'Tăng Sub/Ngày', 'Lịch Sử View (Cũ → Mới)', 'Tăng View/Ngày', 'Thu nhập ước tính ($/tháng)', 'URL']),
      'text/csv;charset=utf-8'
    );
    toast('Đã xuất CSV danh sách theo dõi.', 'success');
  };

  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const clearAll = () => {
    if (!channels.length) return;
    setChannels([]);
    toast('Đã xóa toàn bộ danh sách theo dõi.', 'info');
  };

  const exportTXT = () => {
    if (!channels.length) return;
    const text = channels
      .map((c, i) => {
        const g = growthPerDay(c);
        return `${i + 1}. ${c.name}\n   ID: ${c.id}\n   Ngách: ${c.niche || c.topic || '—'}\n   Sub: ${formatNumber(
          (c.history[c.history.length - 1] || {}).subs || 0
        )} (tăng ${formatNumber(Math.round(g.subs))}/ngày)\n   View: ${formatNumber(
          (c.history[c.history.length - 1] || {}).views || 0
        )} (tăng ${formatCompact(g.views)}/ngày)\n   Thu nhập ~ $${estimateRevenue(c)}/tháng\n   URL: ${c.url}`;
      })
      .join('\n\n');
    downloadText('theo-doi-doi-thu.txt', text);
    toast('Đã tải file TXT.', 'success');
  };

  const filtered = useMemo(
    () =>
      channels.filter(
        (c) => c.name.toLowerCase().includes(search.toLowerCase()) || c.id.toLowerCase().includes(search.toLowerCase())
      ),
    [channels, search]
  );

  return (
    <div>
      <div className="vtw-toolbar-card vtw-tracking-card">
        <button
          type="button"
          className="vtw-tk-btn vtw-tk-btn--blue"
          onClick={refreshAll}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> CẬP NHẬT SỐ LIỆU HÔM NAY
        </button>
        <button
          type="button"
          className="vtw-tk-btn vtw-tk-btn--red"
          onClick={clearAll}
          disabled={!channels.length}
        >
          <Trash2 size={14} /> XÓA TẤT CẢ
        </button>
        <button
          type="button"
          className="vtw-tk-btn vtw-tk-btn--green"
          onClick={exportTXT}
          disabled={!channels.length}
        >
          <Download size={14} /> TẢI TXT
        </button>
        <button
          type="button"
          className="vtw-tk-count"
          onClick={() => setAddOpen((v) => !v)}
          title="Bấm để thêm kênh cần theo dõi"
          aria-expanded={addOpen}
        >
          <TrendingUp size={13} /> KÊNH: {filtered.length}
        </button>
        <input
          type="text"
          className="vtw-main-input vtw-tk-search"
          placeholder="Tìm nhanh tên kênh..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="vtw-toolbar-note">
          Ghi chú: Tool tự động tính toán mức độ tăng trưởng trung bình mỗi ngày dựa trên lịch sử đã lưu.
        </span>
      </div>

      {addOpen && (
        <div className="vtw-toolbar-card vtw-toolbar-card--gray vtw-tracking-add">
          <input
            type="text"
            className="vtw-main-input vtw-tk-add-input"
            placeholder="Dán link/ID kênh cần theo dõi (UC... hoặc youtube.com/@handle)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addManual();
            }}
          />
          <button type="button" className="vtw-tk-btn vtw-tk-btn--blue" onClick={addManual}>
            <Plus size={14} /> THÊM KÊNH
          </button>
        </div>
      )}

      <div className="vtw-tracking-table-box vtw-tracking-table-box--panel">
        <table className="vtw-tracking-table">
          <thead>
            <tr>
              <th>STT</th>
              <th>Tên Kênh</th>
              <th>Mã Kênh</th>
              <th>Ngách/Kênh</th>
              <th>Chủ đề</th>
              <th>Thu nhập ($)</th>
              <th>Lịch Sử Sub (Cũ → Mới)</th>
              <th>Tăng Sub/Ngày</th>
              <th>Lịch Sử View (Cũ → Mới)</th>
              <th>Tăng View/Ngày</th>
              <th className="vtw-cell-center">Xóa</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c, i) => {
              const g = growthPerDay(c);
              return (
                <tr key={c.id}>
                  <td className="vtw-cell-center">{i + 1}</td>
                  <td>
                    <a href={c.url} target="_blank" rel="noreferrer" className="vtw-channel-link" title={c.name}>
                      {c.icon ? (
                        <img src={c.icon} alt="" className="vtw-channel-avatar" referrerPolicy="no-referrer" loading="lazy" />
                      ) : null}
                      <span className="truncate">{c.name}</span>
                      <ExternalLink size={10} />
                    </a>
                  </td>
                  <td className="vtw-mono">{c.id}</td>
                  <td className="vtw-cell-topic" title={c.niche}>{c.niche || '—'}</td>
                  <td className="vtw-cell-topic" title={c.topic}>{c.topic || '—'}</td>
                  <td className="vtw-cell-right vtw-cell-strong" style={{ color: '#16a34a' }}>${estimateRevenue(c)}</td>
                  <td className="vtw-cell-history">{historyText(c, 'subs')}</td>
                  <td className="vtw-cell-strong" style={{ color: g.subs > 0 ? '#16a34a' : '#94a3b8' }}>
                    {formatNumber(Math.round(g.subs))}
                  </td>
                  <td className="vtw-cell-history">{historyText(c, 'views')}</td>
                  <td className="vtw-cell-strong" style={{ color: g.views > 0 ? '#16a34a' : '#94a3b8' }}>
                    {formatCompact(g.views)}
                  </td>
                  <td className="vtw-cell-center">
                    <button
                      type="button"
                      className="vtw-icon-btn vtw-icon-btn--red"
                      onClick={() => removeChannel(c.id)}
                      aria-label="Xóa"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan={11}>
                  <div className="vtw-results-empty">
                    {channels.length
                      ? 'Không có kênh nào khớp với từ khóa tìm kiếm.'
                      : 'Chưa có kênh nào được theo dõi. Bấm "THÊM KÊNH" hoặc thêm từ tab Tìm kênh.'}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function historyText(c, field) {
  if (!c.history || !c.history.length) return '—';
  return c.history
    .map((h) => formatCompact(h[field]))
    .join(' → ');
}

function growthPerDay(c) {
  if (!c.history || c.history.length < 2) return { subs: 0, views: 0 };
  const first = c.history[0];
  const last = c.history[c.history.length - 1];
  const days = Math.max(1, (last.at - first.at) / 864e5);
  return {
    subs: (last.subs - first.subs) / days,
    views: (last.views - first.views) / days
  };
}

function estimateRevenue(c) {
  if (!c.history || c.history.length < 2) return 0;
  const first = c.history[0];
  const last = c.history[c.history.length - 1];
  const days = Math.max(1, (last.at - first.at) / 864e5);
  const viewsPerMonth = ((last.views - first.views) / days) * 30;
  return Math.round((viewsPerMonth / 1000) * EST_RPM);
}
