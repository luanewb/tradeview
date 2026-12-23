import React from 'react';
import { Bell, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useTradeStore } from '../../store/useTradeStore';
import { formatPrice } from '../../utils/indicators';

export const AlertsPanel: React.FC = () => {
  const { alerts, toggleAlert, deleteAlert, openAlertModal, activePaneId, panes, tickers } =
    useTradeStore();
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex h-[38px] shrink-0 items-center justify-between px-3"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
          Alerts
        </span>
        <button
          className="tv-btn h-6 w-6"
          onClick={() => openAlertModal(tickers[activePane.symbol]?.price ?? null)}
          title="Create alert"
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {alerts.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <Bell size={28} style={{ color: 'var(--tv-text-muted)' }} />
            <p className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
              No price alerts yet. Create one to get notified when price crosses a level.
            </p>
            <button
              className="mt-1 rounded px-3 py-1.5 text-[12px] font-medium text-white"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              onClick={() => openAlertModal(tickers[activePane.symbol]?.price ?? null)}
            >
              Create Alert
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="rounded-md p-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border)',
                  opacity: a.active ? 1 : 0.65,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: a.active
                          ? '#089981'
                          : a.triggeredAt
                          ? '#FF9800'
                          : 'var(--tv-text-muted)',
                      }}
                    />
                    <span className="font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                      {a.symbol}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      className="tv-btn h-5 w-5"
                      onClick={() => toggleAlert(a.id)}
                      title={a.active ? 'Pause' : 'Reactivate'}
                    >
                      {a.active ? <Pause size={12} /> : <Play size={12} />}
                    </button>
                    <button
                      className="tv-btn h-5 w-5"
                      style={{ color: 'var(--tv-down)' }}
                      onClick={() => deleteAlert(a.id)}
                      title="Delete"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                <div
                  className="mt-1 flex items-center justify-between tabular-nums"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  <span>
                    {a.condition === 'crossing_up' ? 'Crossing Up ▲' : 'Crossing Down ▼'}
                  </span>
                  <span className="font-semibold" style={{ color: 'var(--tv-text-primary)' }}>
                    {formatPrice(a.price)}
                  </span>
                </div>
                {a.message && (
                  <p className="mt-1 truncate text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                    {a.message}
                  </p>
                )}
                {a.triggeredAt && (
                  <div className="mt-1 text-[10px]" style={{ color: '#FF9800' }}>
                    Triggered {new Date(a.triggeredAt).toLocaleTimeString()}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
