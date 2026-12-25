import React from 'react';
import { Bell, CheckCircle2, Info, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';

export const ToastContainer: React.FC = () => {
  const { notifications, dismissNotification } = useTradeStore(
    useShallow((s) => ({
      notifications: s.notifications,
      dismissNotification: s.dismissNotification,
    }))
  );
  if (notifications.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-12 left-[62px] z-[100] flex flex-col gap-2">
      {notifications.map((n) => (
        <div
          key={n.id}
          className="tv-toast-enter pointer-events-auto flex w-[290px] items-start gap-2.5 rounded-md p-3 text-[12px]"
          style={{
            backgroundColor: 'var(--tv-bg-elevated)',
            border: `1px solid ${
              n.type === 'alert'
                ? '#FF9800'
                : n.type === 'order'
                ? '#089981'
                : 'var(--tv-border-strong)'
            }`,
            boxShadow: 'var(--tv-shadow)',
          }}
        >
          <div className="mt-0.5 shrink-0">
            {n.type === 'alert' ? (
              <Bell size={16} style={{ color: '#FF9800' }} />
            ) : n.type === 'order' ? (
              <CheckCircle2 size={16} style={{ color: '#089981' }} />
            ) : (
              <Info size={16} style={{ color: '#2962FF' }} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
              {n.title}
            </div>
            <div className="mt-0.5" style={{ color: 'var(--tv-text-secondary)' }}>
              {n.body}
            </div>
          </div>
          <button
            className="tv-btn h-5 w-5 shrink-0"
            onClick={() => dismissNotification(n.id)}
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
};
