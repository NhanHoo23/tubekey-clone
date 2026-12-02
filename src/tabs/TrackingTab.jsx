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
  const filtered = useMemo(
    () =>
      channels.filter(
        (c) => c.name.toLowerCase().includes(search.toLowerCase()) || c.id.toLowerCase().includes(search.toLowerCase())
      ),
    [channels, search]
  );

  return (
    <div>
      <div className="vtw-tracking-toolbar">
        <input
          type="text"
          className="vtw-main-input flex-1 min-w-[220px] h-9"
          placeholder="Dán link/ID kênh cần theo dõi (UC... hoặc youtube.com/@handle)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addManual();
          }}
        />
        <button
          type="button"
          className="px-4 h-9 rounded-[10px] bg-[#2563eb] text-white font-bold text-[11px] hover:brightness-110 flex items-center gap-1"
          onClick={addManual}
        >
          <Plus size={14} /> Thêm kênh
        </button>
        <button
          type="button"
          className="vtw-scan-btn h-9 flex items-center gap-1.5"
          onClick={refreshAll}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'ĐANG CHỤP…' : 'CHỤP SỐ LIỆU'}
        </button>
        <button
          type="button"
          className="px-4 h-9 rounded-[10px] bg-[#16a34a] text-white font-bold text-[11px] hover:brightness-110 flex items-center gap-1 disabled:opacity-50"
          onClick={exportCSV}
          disabled={!channels.length}
        >
          <Download size={13} /> Xuất CSV
        </button>
        <input
          type="text"
          className="vtw-main-input h-9 w-44"
          placeholder="Lọc theo tên/mã kênh…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="vtw-results-box mt-4">
        <div className="vtw-results-header" style={{ background: '#0e7490' }}>
          <div className="vtw-results-title">DANH SÁCH THEO DÕI ({filtered.length})</div>
          <div className="text-[10px] opacity-90">Chụp số liệu định kỳ (mỗi ngày 1 lần) để thấy tốc độ tăng trưởng.</div>
        </div>
        {!filtered.length ? (
          <div className="p-8 text-center text-[#94a3b8] text-[12px]">
            Chưa có kênh nào. Thêm kênh bằng ô phía trên, hoặc bấm icon{' '}
            <TrendingUp size={12} className="inline" /> ở tab Tìm kênh.
          </div>
        ) : (
          <div className="vtw-tracking-table-box">
            <table className="vtw-tracking-table">
              <thead>
                <tr>
                  <th className="px-2 py-1 border-r border-[#ccc]">Tên Kênh</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Mã Kênh</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Ngách/Kênh</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Chủ đề</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Thu nhập ($)</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Lịch Sử Sub (Cũ → Mới)</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Tăng Sub/Ngày</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Lịch Sử View (Cũ → Mới)</th>
                  <th className="px-2 py-1 border-r border-[#ccc]">Tăng View/Ngày</th>
                  <th className="px-2 py-1 text-center w-12">XÓA</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const g = growthPerDay(c);
                  return (
                    <tr key={c.id}>
                      <td>
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2 text-[#2563eb] font-bold hover:underline max-w-[200px]"
                          title={c.name}
                        >
                          {c.icon ? (
                            <img src={c.icon} alt="" className="w-6 h-6 rounded-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                          ) : null}
                          <span className="truncate">{c.name}</span>
                          <ExternalLink size={10} className="shrink-0 opacity-60" />
                        </a>
                      </td>
                      <td className="text-[#94a3b8]">{c.id}</td>
                      <td className="max-w-[160px]">
                        <span className="block truncate" title={c.niche}>{c.niche || '—'}</span>
                      </td>
                      <td className="max-w-[160px]">
                        <span className="block truncate" title={c.topic}>{c.topic || '—'}</span>
                      </td>
                      <td className="font-bold text-[#16a34a]">${estimateRevenue(c)}</td>
                      <td className="text-[#475569]">{historyText(c, 'subs')}</td>
                      <td className="font-bold" style={{ color: g.subs > 0 ? '#16a34a' : '#94a3b8' }}>
                        {formatNumber(Math.round(g.subs))}
                      </td>
                      <td className="text-[#475569]">{historyText(c, 'views')}</td>
                      <td className="font-bold" style={{ color: g.views > 0 ? '#16a34a' : '#94a3b8' }}>
                        {formatCompact(g.views)}
                      </td>
                      <td className="text-center">
                        <button
                          type="button"
                          className="p-1 rounded hover:bg-[#fee2e2] text-[#dc2626]"
                          onClick={() => removeChannel(c.id)}
                          aria-label="Xóa"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="vtw-footer-status">
          Thu nhập ước tính = view mới tăng trong 30 ngày × RPM ${EST_RPM}/1000 view (chỉ để tham khảo). Snapshot lưu
          tối đa 30 điểm gần nhất.
        </div>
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
