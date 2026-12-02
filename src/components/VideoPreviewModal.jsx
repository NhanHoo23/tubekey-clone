import React from 'react';
import { useAppState } from '../AppState';

export default function VideoPreviewModal() {
  const { videoPreview, closeVideoPreview } = useAppState();
  if (!videoPreview) return null;
  const { videoId, title } = videoPreview;
  return (
    <div className="vtw-overlay" onClick={closeVideoPreview}>
      <div
        className="flex flex-col w-[min(920px,100%)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Xem trước video"
      >
        <div className="vtw-video-preview">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
            title={title || 'Video preview'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="bg-[#0f172a] text-[#e2e8f0] rounded-b-xl px-4 py-3 text-[12px] flex items-center justify-between gap-3">
          <span className="min-w-0 truncate font-bold">{title || videoId}</span>
          <button
            type="button"
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 shrink-0 font-bold"
            onClick={closeVideoPreview}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
