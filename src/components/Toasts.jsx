import React from 'react';
import { X } from 'lucide-react';
import { useAppState } from '../AppState';

export default function Toasts() {
  const { toasts, dismissToast } = useAppState();
  if (!toasts.length) return null;
  return (
    <div className="vtw-toast-wrap" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`vtw-toast vtw-toast-${t.type || 'info'}`}
          onClick={() => dismissToast(t.id)}
        >
          <span className="min-w-0">{t.message}</span>
          <button
            type="button"
            className="shrink-0 opacity-70 hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              dismissToast(t.id);
            }}
            aria-label="Đóng"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
