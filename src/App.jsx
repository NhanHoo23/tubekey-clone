import React, { useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { AppStateProvider, useAppState } from './AppState';
import { readQuota } from './lib/quota';
import Header from './components/Header';
import Tabs from './components/Tabs';
import Toasts from './components/Toasts';
import ApiSettingsModal from './components/ApiSettingsModal';
import VideoPreviewModal from './components/VideoPreviewModal';
import HunterTab from './tabs/HunterTab';
import SpyTab from './tabs/SpyTab';
import TrackingTab from './tabs/TrackingTab';
import VideoCheckerTab from './tabs/VideoCheckerTab';
import ChannelCheckerTab from './tabs/ChannelCheckerTab';
import NicheTab from './tabs/NicheTab';

function AppInner() {
  const [tab, setTab] = useState(1);
  const { apiModalOpen, videoPreview } = useAppState();
  const [quota, setQuota] = useState(readQuota);

  useEffect(() => {
    const onQuota = () => setQuota(readQuota());
    window.addEventListener('tk-quota', onQuota);
    return () => window.removeEventListener('tk-quota', onQuota);
  }, []);

  const plainPanel = tab === 4 || tab === 6;
  const flushPanel = tab === 5;

  return (
    <div className="vtw-mobile-app">
      <Header />
      <div className="vtw-page-wrap">
        <Tabs tab={tab} setTab={setTab} />
        <div className="vtw-mobile-current-task" aria-live="polite">
          <span>{TAB_LABELS[tab]}</span>
        </div>
        <div
          className={`vtw-main-panel${plainPanel ? ' vtw-main-panel--plain' : ''}${
            flushPanel ? ' vtw-main-panel--flush' : ''
          }`}
        >
          {tab === 1 && <HunterTab />}
          {tab === 2 && <SpyTab />}
          {tab === 3 && <TrackingTab />}
          {tab === 4 && <VideoCheckerTab />}
          {tab === 5 && <NicheTab />}
          {tab === 6 && <ChannelCheckerTab />}
        </div>
      </div>

      <div className="vtw-footer-status">
        <div className="vtw-status-log">
          <CircleAlert size={14} />
          <span>Sẵn sàng.</span>
        </div>
        <div className="vtw-quota-box">
          <span className="vtw-quota-session">
            Quota phiên này: <b>{quota.session.toLocaleString('vi-VN')}</b> units
          </span>
          <span className="vtw-quota-sep">|</span>
          <span className="vtw-quota-badge">
            Tổng Quota hôm nay đã dùng: {quota.total.toLocaleString('vi-VN')} units
          </span>
        </div>
        <a href="#chinh-sach-bao-mat" className="vtw-privacy-link">Chính sách bảo mật</a>
      </div>

      {apiModalOpen && <ApiSettingsModal />}
      {videoPreview && <VideoPreviewModal />}
      <Toasts />
    </div>
  );
}

const TAB_LABELS = {
  1: 'TÌM KÊNH & ĐÁNH GIÁ TỪ KHÓA',
  2: 'PHÂN TÍCH KÊNH ĐỐI THỦ (SPY)',
  3: 'THEO DÕI ĐỐI THỦ (TRACKING)',
  4: 'KIỂM TRA VIDEO',
  5: 'TÌM NGÁCH YOUTUBE',
  6: 'KIỂM TRA KÊNH'
};

export default function App() {
  return React.createElement(
    AppStateProvider,
    null,
    React.createElement(AppInner, null)
  );
}
