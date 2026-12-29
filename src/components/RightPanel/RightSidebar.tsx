import React, { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import { AlertsPanel } from './AlertsPanel';
import { BinanceMoversPanel } from './BinanceMoversPanel';
import { ObjectTreePanel } from './ObjectTreePanel';
import { QuickOrderPanel } from './QuickOrderPanel';
import { WatchlistPanel } from './WatchlistPanel';

export const RightSidebar: React.FC = () => {
  const { rightPanelTab, setRightPanelTab, rightSidebarWidth, setRightSidebarWidth } = useTradeStore(
    useShallow((s) => ({
      rightPanelTab: s.rightPanelTab,
      setRightPanelTab: s.setRightPanelTab,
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
    <>
      <div
        className="fixed inset-0 z-30 bg-black/50 md:hidden"
        onClick={() => setRightPanelTab(null)}
        aria-hidden="true"
      />
      <aside
        className="absolute bottom-0 right-[49px] top-0 z-40 flex h-full max-w-[calc(100vw-58px)] shrink-0 flex-col overflow-hidden md:relative md:bottom-auto md:right-auto md:top-auto md:z-auto md:max-w-none"
        style={{
          width: `${rightSidebarWidth}px`,
          backgroundColor: 'var(--tv-bg-panel)',
          borderRadius: '4px',
        }}
      >
        {/* Left resize handle */}
        <div
          className="absolute bottom-0 left-0 top-0 z-20 hidden w-[4px] cursor-ew-resize transition-colors hover:bg-[#2962FF]/45 md:block"
          onMouseDown={startResize}
          title="Drag to resize sidebar"
        />
        {rightPanelTab === 'watchlist' && <WatchlistPanel />}
        {rightPanelTab === 'alerts' && <AlertsPanel />}
        {rightPanelTab === 'order' && <QuickOrderPanel />}
        {rightPanelTab === 'objects' && <ObjectTreePanel />}
        {rightPanelTab === 'movers' && <BinanceMoversPanel />}
      </aside>
    </>
  );
};
