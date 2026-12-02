import React from 'react';
import { PlayCircle, LifeBuoy, KeyRound, RefreshCw } from 'lucide-react';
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

  const refresh = () => {
    window.location.reload();
  };

  return (
    <div className="vtw-app-header">
      <div className="vtw-app-header-row">
        <h1 className="vtw-app-title">
          <span className="vtw-logo" aria-hidden="true">TK</span>
          <span className="vtw-app-title-text">{APP_CONFIG.toolNameUpper}</span>
        </h1>
        <div className="vtw-header-actions">
          <button type="button" onClick={openGuide} className="vtw-hbtn vtw-hbtn--guide" title="Video hướng dẫn">
            <PlayCircle size={15} />
            <span className="vtw-hbtn-label-full">Video hướng dẫn</span>
            <span className="vtw-hbtn-label-short">Video</span>
          </button>
          <button type="button" onClick={openSupport} className="vtw-hbtn vtw-hbtn--support" title="Hỗ trợ">
            <LifeBuoy size={15} />
            <span>Hỗ trợ</span>
          </button>
          {!INTERNAL_MODE && (
            <button
              type="button"
              onClick={() => setApiModalOpen(true)}
              className="vtw-hbtn vtw-hbtn--api"
              title="Cài đặt API"
            >
              <KeyRound size={15} />
              <span className="vtw-hbtn-label-full">Cài đặt API</span>
              <span className="vtw-hbtn-label-short">API</span>
            </button>
          )}
          <button type="button" onClick={refresh} className="vtw-hbtn vtw-hbtn--refresh" title="Làm mới">
            <RefreshCw size={14} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>
    </div>
  );
}
