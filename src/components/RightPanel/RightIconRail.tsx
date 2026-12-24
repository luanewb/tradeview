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
  const { rightPanelTab, setRightPanelTab, unreadAlertCount } = useTradeStore(
    useShallow((s) => ({
      rightPanelTab: s.rightPanelTab,
      setRightPanelTab: s.setRightPanelTab,
      unreadAlertCount: s.alertLogs.filter((l) => !l.read).length,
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
        {unreadAlertCount > 0 && (
          <span
            className="absolute right-0.5 top-0.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-none text-white"
            style={{ backgroundColor: '#F23645' }}
            data-testid="rail-alerts-badge"
          >
            {unreadAlertCount > 99 ? '99+' : unreadAlertCount}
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
