import React from 'react';
import { Radar, Crosshair, LineChart, FileVideo, Compass, BadgeCheck } from 'lucide-react';

const TABS = [
  { id: 1, icon: Radar, full: 'TÌM KÊNH & ĐÁNH GIÁ TỪ KHÓA', short: 'Tìm kênh' },
  { id: 2, icon: Crosshair, full: 'PHÂN TÍCH KÊNH ĐỐI THỦ (SPY)', short: 'Spy' },
  { id: 3, icon: LineChart, full: 'THEO DÕI ĐỐI THỦ (TRACKING)', short: 'Tracking' },
  { id: 4, icon: FileVideo, full: 'KIỂM TRA VIDEO', short: 'Video' },
  { id: 6, icon: BadgeCheck, full: 'KIỂM TRA KÊNH', short: 'Kênh' },
  { id: 5, icon: Compass, full: 'TÌM NGÁCH YOUTUBE', short: 'Ngách' }
];

export default function Tabs({ tab, setTab }) {
  return (
    <div className="vtw-tabs flex justify-center gap-1 mb-0 relative z-10">
      {TABS.map(({ id, icon: Icon, full, short }) => (
        <button
          key={id}
          onClick={() => setTab(id)}
          className={`vtw-tab-btn px-6 py-2.5 rounded-t-xl flex items-center gap-2 transition-all font-bold border-t border-x ${
            tab === id
              ? 'bg-[#3498db] text-white border-[#2980b9] shadow-[0_-2px_5px_rgba(0,0,0,0.1)]'
              : 'bg-[#bdc3c7] text-[#555] border-[#95a5a6] hover:bg-[#b0b7bb]'
          }`}
        >
          <Icon size={16} />
          <span className="vtw-tab-full">{full}</span>
          <span className="vtw-tab-short">{short}</span>
        </button>
      ))}
    </div>
  );
}
