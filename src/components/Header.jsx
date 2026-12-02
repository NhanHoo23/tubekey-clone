import React from 'react';
import { PlayCircle, LifeBuoy, KeyRound } from 'lucide-react';
import { useAppState } from '../AppState';
import { APP_CONFIG } from '../lib/config';
import { INTERNAL_MODE } from '../lib/builtin-keys';

export default function Header() {
  const { setApiModalOpen, toast } = useAppState();

  const openGuide = () => {
    if (APP_CONFIG.guideUrl) {
      window.open(APP_CONFIG.guideUrl, '_blank', 'noreferrer');
    } else {
      toast('Admin chưa cấu hình link Video hướng dẫn hoặc link YouTube chưa hợp lệ.', 'info');
    }
  };

  const openSupport = () => {
    window.open(`mailto:${APP_CONFIG.supportEmail}?subject=[${APP_CONFIG.brand}] Hỗ trợ sử dụng`, '_self');
  };

  return (
    <div className="vtw-app-header bg-white border-b border-[#ccc] px-3 py-1.5 shadow-sm">
      <div className="flex items-center justify-between gap-3 max-w-[1280px] mx-auto">
        <h1 className="vtw-app-title">
          <span className="vtw-logo" aria-hidden="true">TK</span>
          <span className="vtw-app-title-text">{APP_CONFIG.toolNameUpper}</span>
        </h1>
        <div className="vtw-header-actions flex items-center gap-2 min-w-0 flex-1 justify-end">
          <button
            type="button"
            onClick={openGuide}
            className="px-4 py-2 rounded-xl bg-orange-50 text-orange-600 border border-orange-200 hover:bg-orange-100 flex items-center gap-2 transition-all active:scale-95 shadow-sm font-black uppercase text-[10px] shrink-0"
            title="Video hướng dẫn"
          >
            <PlayCircle size={15} />
            <span className="vtw-guide-label-full">Video hướng dẫn</span>
            <span className="vtw-guide-label-mobile">Video</span>
          </button>
          <button
            type="button"
            onClick={openSupport}
            className="px-4 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 flex items-center gap-2 transition-all active:scale-95 shadow-sm font-black uppercase text-[10px] shrink-0"
            title="Hỗ trợ"
          >
            <LifeBuoy size={15} />
            <span className="vtw-support-label-full">Hỗ trợ</span>
            <span className="vtw-support-label-mobile">Hỗ trợ</span>
          </button>
          {!INTERNAL_MODE && (
            <button
              type="button"
              onClick={() => setApiModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 flex items-center gap-2 transition-all active:scale-95 shadow-sm font-black uppercase text-[10px] shrink-0"
              title="Cài đặt API"
            >
              <KeyRound size={15} />
              <span className="vtw-support-label-full">Cài đặt API</span>
              <span className="vtw-support-label-mobile">API</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
