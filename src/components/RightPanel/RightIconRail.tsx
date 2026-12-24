import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import {
  AlertClockIcon,
  ObjectTreeIcon,
  OrderTicketIcon,
  WatchlistRailIcon,
} from '../icons/TvIcons';

export const RightIconRail: React.FC = () => {
  const { rightPanelTab, setRightPanelTab, activeAlertCount } = useTradeStore(
    useShallow((s) => ({
      rightPanelTab: s.rightPanelTab,
      setRightPanelTab: s.setRightPanelTab,
      activeAlertCount: s.alerts.filter((a) => a.active).length,
    }))
  );

  const btnCls = (active: boolean) =>
    `tv-btn relative h-[38px] w-[40px] rounded-[6px] ${active ? 'tv-tool-active' : ''}`;

  return (
    <aside
      className="flex w-[48px] shrink-0 flex-col items-center gap-1 py-1.5"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      <button
        className={btnCls(rightPanelTab === 'watchlist')}
        onClick={() => setRightPanelTab('watchlist')}
        title="Watchlist and details"
        data-testid="rail-watchlist"
      >
        <WatchlistRailIcon size={26} />
      </button>

      <button
        className={btnCls(rightPanelTab === 'alerts')}
        onClick={() => setRightPanelTab('alerts')}
        title="Alerts"
        data-testid="rail-alerts"
      >
        <AlertClockIcon size={26} />
        {activeAlertCount > 0 && (
          <span
            className="absolute right-1 top-1 flex h-[14px] min-w-[14px] items-center justify-center rounded-full px-0.5 text-[9px] font-bold text-white"
            style={{ backgroundColor: '#F23645' }}
          >
            {activeAlertCount}
          </span>
        )}
      </button>

      <button
        className={btnCls(rightPanelTab === 'order')}
        onClick={() => setRightPanelTab('order')}
        title="Order panel"
        data-testid="rail-order"
      >
        <OrderTicketIcon size={26} />
      </button>

      <button
        className={btnCls(rightPanelTab === 'objects')}
        onClick={() => setRightPanelTab('objects')}
        title="Object tree"
        data-testid="rail-objects"
      >
        <ObjectTreeIcon size={26} />
      </button>
    </aside>
  );
};
