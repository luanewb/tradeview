import React from 'react';
import { Plus } from 'lucide-react';
import { useTradeStore } from '../../store/useTradeStore';
import { AlertsPanel } from '../RightPanel/AlertsPanel';

export const MobileAlertsView: React.FC = () => {
  const openAlertModal = useTradeStore((s) => s.openAlertModal);

  const handleCreate = () => {
    const st = useTradeStore.getState();
    const pane = st.panes.find((p) => p.id === st.activePaneId) ?? st.panes[0];
    openAlertModal(st.tickers[pane.symbol]?.price ?? null, {
      symbol: pane.symbol,
      interval: pane.interval,
      sourcePaneId: pane.id,
    });
  };

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        paddingTop: 'var(--sat)',
      }}
      data-testid="mobile-alerts-view"
    >
      <div
        className="flex h-[48px] shrink-0 items-center justify-between border-b px-4"
        style={{ borderColor: 'var(--tv-border-subtle)' }}
      >
        <h2 className="text-[17px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
          Alerts
        </h2>
        <button
          type="button"
          onClick={handleCreate}
          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-white"
          style={{ backgroundColor: 'var(--tv-accent)' }}
        >
          <Plus size={15} />
          <span>Tạo mới</span>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <AlertsPanel />
      </div>
    </div>
  );
};
