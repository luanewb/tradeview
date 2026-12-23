import React, { useEffect, useRef } from 'react';
import { type ChartPaneHandle } from './components/ChartPane/ChartPane';
import { DrawingToolbar } from './components/DrawingToolbar/DrawingToolbar';
import { AlertModal } from './components/Modals/AlertModal';
import { IndicatorsModal } from './components/Modals/IndicatorsModal';
import { IndicatorSettingsModal } from './components/Modals/IndicatorSettingsModal';
import { SymbolSearchModal } from './components/Modals/SymbolSearchModal';
import { ToastContainer } from './components/Modals/ToastContainer';
import { RightIconRail } from './components/RightPanel/RightIconRail';
import { RightSidebar } from './components/RightPanel/RightSidebar';
import { TopBar } from './components/TopBar/TopBar';
import { TradingPanel } from './components/TradingPanel/TradingPanel';
import { MultiChartGrid } from './components/Workspace/MultiChartGrid';
import { fetch24hTickers, tickerWS } from './services/binance';
import { useTradeStore } from './store/useTradeStore';

export const App: React.FC = () => {
  const {
    theme,
    watchlist,
    panes,
    activePaneId,
    upsertTickers,
    setActiveTool,
    selectedDrawingId,
    deleteDrawing,
    undoDrawing,
    redoDrawing,
    setSymbolSearchOpen,
    openAlertModal,
    tickers,
  } = useTradeStore();

  const paneRefs = useRef<Record<string, ChartPaneHandle | null>>({});

  // Sync theme attribute on root HTML element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Bootstrap initial 24h tickers + live miniTicker stream
  useEffect(() => {
    const syms = Array.from(new Set([...watchlist, ...panes.map((p) => p.symbol)]));
    fetch24hTickers(syms).then((initial) => upsertTickers(initial));

    tickerWS.start((updates) => {
      upsertTickers(updates);
    });
    return () => {
      tickerWS.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch ticker whenever watchlist changes
  useEffect(() => {
    fetch24hTickers(watchlist).then((list) => upsertTickers(list));
  }, [watchlist, upsertTickers]);

  // Global TradingView keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setActiveTool('cursor');
        setSymbolSearchOpen(false);
        return;
      }

      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setSymbolSearchOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoDrawing();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        redoDrawing();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        e.preventDefault();
        deleteDrawing(selectedDrawingId);
      } else if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setActiveTool('trendline');
      } else if (e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setActiveTool('hline');
      } else if (e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setActiveTool('fibonacci');
      } else if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const active = panes.find((p) => p.id === activePaneId) ?? panes[0];
        openAlertModal(tickers[active.symbol]?.price ?? null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePaneId,
    deleteDrawing,
    openAlertModal,
    panes,
    redoDrawing,
    selectedDrawingId,
    setActiveTool,
    setSymbolSearchOpen,
    tickers,
    undoDrawing,
  ]);

  const handleScreenshot = () => {
    const activeHandle = paneRefs.current[activePaneId];
    const canvas = activeHandle?.takeScreenshot();
    if (!canvas) return;
    const active = panes.find((p) => p.id === activePaneId) ?? panes[0];
    const link = document.createElement('a');
    link.download = `${active.symbol}_${active.interval}_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div
      className="flex h-screen w-screen flex-col gap-[4px] overflow-hidden p-[4px]"
      style={{ backgroundColor: 'var(--tv-gutter)' }}
    >
      {/* Top Toolbar */}
      <TopBar onScreenshot={handleScreenshot} />

      {/* Main Content Area */}
      <div className="flex min-h-0 flex-1 gap-[4px] overflow-hidden">
        {/* Left Drawing Toolbar */}
        <DrawingToolbar />

        {/* Center Chart + Bottom Paper Trading Drawer */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[4px] overflow-hidden">
          <MultiChartGrid paneRefs={paneRefs} />
          <TradingPanel />
        </div>

        {/* Right Collapsible Sidebar */}
        <RightSidebar />

        {/* Far-Right Icon Rail */}
        <RightIconRail />
      </div>

      {/* Modals & Toasts */}
      <SymbolSearchModal />
      <IndicatorsModal />
      <IndicatorSettingsModal />
      <AlertModal />
      <ToastContainer />
    </div>
  );
};

export default App;
