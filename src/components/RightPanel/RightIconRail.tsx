import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import {
  AlertClockIcon,
  BinanceMoversIcon,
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
    `tv-btn tv-rail-btn relative h-[38px] w-[38px] rounded-[8px] ${active ? 'tv-tool-active' : ''}`;

  return (
    <aside
      className="flex w-[45px] shrink-0 flex-col items-center gap-[2px] py-0.5"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      <div className="flex h-[44px] w-[44px] items-center justify-center">
        <button
          className={btnCls(rightPanelTab === 'watchlist')}
          onClick={() => setRightPanelTab('watchlist')}
          title="Watchlist and details"
          data-testid="rail-watchlist"
        >
          <WatchlistRailIcon size={28} />
        </button>
      </div>

      <div className="flex h-[44px] w-[44px] items-center justify-center">
        <button
          className={btnCls(rightPanelTab === 'alerts')}
          onClick={() => setRightPanelTab('alerts')}
          title="Alerts"
          data-testid="rail-alerts"
        >
          <AlertClockIcon size={28} />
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
      </div>

      <div className="flex h-[44px] w-[44px] items-center justify-center">
        <button
          className={btnCls(rightPanelTab === 'order')}
          onClick={() => setRightPanelTab('order')}
          title="Order panel"
          data-testid="rail-order"
        >
          <OrderTicketIcon size={28} />
        </button>
      </div>

      <div className="flex h-[44px] w-[44px] items-center justify-center">
        <button
          className={btnCls(rightPanelTab === 'objects')}
          onClick={() => setRightPanelTab('objects')}
          title="Object tree"
          data-testid="rail-objects"
        >
          <ObjectTreeIcon size={28} />
        </button>
      </div>

      <div className="flex h-[44px] w-[44px] items-center justify-center">
        <button
          className={btnCls(rightPanelTab === 'movers')}
          onClick={() => setRightPanelTab('movers')}
          title="Binance 24h Gainers & Volume"
          data-testid="rail-movers"
        >
          <BinanceMoversIcon size={28} />
        </button>
      </div>
    </aside>
  );
};
