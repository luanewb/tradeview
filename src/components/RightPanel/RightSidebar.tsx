import React from 'react';
import { useTradeStore } from '../../store/useTradeStore';
import { AlertsPanel } from './AlertsPanel';
import { ObjectTreePanel } from './ObjectTreePanel';
import { QuickOrderPanel } from './QuickOrderPanel';
import { WatchlistPanel } from './WatchlistPanel';

export const RightSidebar: React.FC = () => {
  const { rightPanelTab } = useTradeStore();
  if (!rightPanelTab) return null;

  return (
    <aside
      className="flex h-full w-[290px] shrink-0 flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      {rightPanelTab === 'watchlist' && <WatchlistPanel />}
      {rightPanelTab === 'alerts' && <AlertsPanel />}
      {rightPanelTab === 'order' && <QuickOrderPanel />}
      {rightPanelTab === 'objects' && <ObjectTreePanel />}
    </aside>
  );
};
