import React from 'react';
import { Search, Crosshair, LineChart, FileVideo, Compass, BadgeCheck } from 'lucide-react';

const TABS = [
  { id: 1, icon: Search, full: 'TÌM KÊNH & ĐÁNH GIÁ TỪ KHÓA', short: 'Tìm kênh' },
  { id: 2, icon: Crosshair, full: 'PHÂN TÍCH KÊNH ĐỐI THỦ (SPY)', short: 'Spy' },
  { id: 3, icon: LineChart, full: 'THEO DÕI ĐỐI THỦ (TRACKING)', short: 'Tracking' },
  { id: 4, icon: FileVideo, full: 'KIỂM TRA VIDEO', short: 'Video' },
  { id: 6, icon: BadgeCheck, full: 'KIỂM TRA KÊNH', short: 'Kênh' },
  { id: 5, icon: Compass, full: 'TÌM NGÁCH YOUTUBE', short: 'Ngách' }
];

export default function Tabs({ tab, setTab }) {
  return (
    <div className="vtw-tabs" role="tablist">
      {TABS.map(({ id, icon: Icon, full, short }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={tab === id}
          onClick={() => setTab(id)}
          className={`vtw-tab-btn${tab === id ? ' vtw-tab-active' : ''}`}
        >
          <Icon size={15} />
          <span className="vtw-tab-full">{full}</span>
          <span className="vtw-tab-short">{short}</span>
        </button>
      ))}
    </div>
  );
}
