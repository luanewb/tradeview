import React, { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import { AlertsPanel } from './AlertsPanel';
import { ObjectTreePanel } from './ObjectTreePanel';
import { QuickOrderPanel } from './QuickOrderPanel';
import { WatchlistPanel } from './WatchlistPanel';

export const RightSidebar: React.FC = () => {
  const { rightPanelTab, rightSidebarWidth, setRightSidebarWidth } = useTradeStore(
    useShallow((s) => ({
      rightPanelTab: s.rightPanelTab,
      rightSidebarWidth: s.rightSidebarWidth,
      setRightSidebarWidth: s.setRightSidebarWidth,
    }))
  );

  const draggingRef = useRef(false);

  if (!rightPanelTab) return null;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startX = e.clientX;
    const startW = rightSidebarWidth;
    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      setRightSidebarWidth(startW + (startX - ev.clientX));
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <aside
      className="relative flex h-full shrink-0 flex-col overflow-hidden"
      style={{
        width: `${rightSidebarWidth}px`,
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      {/* Left resize handle */}
      <div
        className="absolute bottom-0 left-0 top-0 z-20 w-[4px] cursor-ew-resize transition-colors hover:bg-[#2962FF]/45"
        onMouseDown={startResize}
        title="Drag to resize sidebar"
      />
      {rightPanelTab === 'watchlist' && <WatchlistPanel />}
      {rightPanelTab === 'alerts' && <AlertsPanel />}
      {rightPanelTab === 'order' && <QuickOrderPanel />}
      {rightPanelTab === 'objects' && <ObjectTreePanel />}
    </aside>
  );
};
