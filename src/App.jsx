import React, { useState } from 'react';
import { AppStateProvider, useAppState } from './AppState';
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

  return (
    <div className="vtw-mobile-app min-h-screen bg-[#f4f4f4] text-[12px] font-[Tahoma,Arial,sans-serif]">
      <Header />
      <div className="vtw-page-wrap">
        <Tabs tab={tab} setTab={setTab} />
        <div className="vtw-mobile-current-task" aria-live="polite">
          <span>{TAB_LABELS[tab]}</span>
        </div>
        <div className="vtw-main-panel bg-[#d9d9d9] border border-[#999] p-4 shadow-[0_2px_10px_rgba(0,0,0,0.1)]">
          {tab === 1 && <HunterTab />}
          {tab === 2 && <SpyTab />}
          {tab === 3 && <TrackingTab />}
          {tab === 4 && <VideoCheckerTab />}
          {tab === 5 && <NicheTab />}
          {tab === 6 && <ChannelCheckerTab />}
        </div>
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
