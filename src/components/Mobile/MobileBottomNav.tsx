import React from 'react';
import { Bell, Bookmark, CandlestickChart, LineChart, Menu } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';

export type MobileTab = 'watchlist' | 'chart' | 'trade' | 'alerts' | 'menu';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, onSelectTab }) => {
  const unreadAlertCount = useTradeStore((s) => s.alertLogs.filter((l) => !l.read).length);
  const activePositionsCount = useTradeStore(
    useShallow((s) => s.positions.length + (s.binanceAccount?.positions.length ?? 0))
  );

  const items: { id: MobileTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'watchlist', label: 'Watchlist', icon: <Bookmark size={21} strokeWidth={1.7} /> },
    { id: 'chart', label: 'Chart', icon: <CandlestickChart size={21} strokeWidth={1.7} /> },
    {
      id: 'trade',
      label: 'Trade',
      icon: <LineChart size={21} strokeWidth={1.7} />,
      badge: activePositionsCount > 0 ? activePositionsCount : undefined,
    },
    {
      id: 'alerts',
      label: 'Alerts',
      icon: <Bell size={21} strokeWidth={1.7} />,
      badge: unreadAlertCount > 0 ? unreadAlertCount : undefined,
    },
    { id: 'menu', label: 'Menu', icon: <Menu size={21} strokeWidth={1.7} /> },
  ];

  return (
    <nav
      className="relative z-40 flex w-full shrink-0 items-stretch justify-around"
      style={{
        height: 'calc(54px + var(--sab))',
        paddingBottom: 'var(--sab)',
        backgroundColor: 'var(--tv-bg-panel)',
        borderTop: '1px solid var(--tv-border-subtle)',
      }}
      data-testid="mobile-bottom-nav"
    >
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className="relative flex flex-1 flex-col items-center justify-center gap-0.5 transition-colors active:opacity-75"
            style={{
              color: active ? 'var(--tv-text-white)' : 'var(--tv-text-secondary)',
            }}
            data-testid={`mobile-nav-${item.id}`}
          >
            <span className="relative inline-flex items-center justify-center">
              {item.icon}
              {item.badge !== undefined && (
                <span
                  className="absolute -right-2 -top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-none text-white"
                  style={{
                    backgroundColor: item.id === 'alerts' ? '#F23645' : 'var(--tv-accent)',
                  }}
                >
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </span>
            <span className="text-[10.5px] font-medium leading-[12px]">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
