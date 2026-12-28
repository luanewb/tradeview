import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Minimize2 } from 'lucide-react';
import { type ChartPaneHandle } from './components/ChartPane/ChartPane';
import {
  isVisibleOnInterval,
  shiftDrawingPointTimeByBars,
} from './components/ChartPane/drawingGeometry';
import { TabTitleSync } from './components/Common/TabTitleSync';
import { DrawingToolbar } from './components/DrawingToolbar/DrawingToolbar';
import { FavoritesToolbar } from './components/DrawingToolbar/FavoritesToolbar';
import { MobileAlertsView } from './components/Mobile/MobileAlertsView';
import { MobileBottomNav, type MobileTab } from './components/Mobile/MobileBottomNav';
import { MobileChartBar } from './components/Mobile/MobileChartBar';
import { MobileDrawingSheet } from './components/Mobile/MobileDrawingSheet';
import { MobileMenuView } from './components/Mobile/MobileMenuView';
import { MobileTradeView } from './components/Mobile/MobileTradeView';
import { MobileWatchlistView } from './components/Mobile/MobileWatchlistView';
import { AlertModal } from './components/Modals/AlertModal';
import { AlertPopupModal } from './components/Modals/AlertPopupModal';
import { ApiSettingsModal } from './components/Modals/ApiSettingsModal';
import { AuthModal } from './components/Modals/AuthModal';
import { AutoTradeModal } from './components/Modals/AutoTradeModal';
import { DrawingSettingsModal } from './components/Modals/DrawingSettingsModal';
import { IndicatorsModal } from './components/Modals/IndicatorsModal';
import { IndicatorSettingsModal } from './components/Modals/IndicatorSettingsModal';
import { LayoutManagerModal } from './components/Modals/LayoutManagerModal';
import { OrderSettingsModal } from './components/Modals/OrderSettingsModal';
import { SymbolSearchModal } from './components/Modals/SymbolSearchModal';
import { ToastContainer } from './components/Modals/ToastContainer';
import { WatchlistManagerModal } from './components/Modals/WatchlistManagerModal';
import { RightIconRail } from './components/RightPanel/RightIconRail';
import { RightSidebar } from './components/RightPanel/RightSidebar';
import { TopBar } from './components/TopBar/TopBar';
import { TradingPanel } from './components/TradingPanel/TradingPanel';
import { MultiChartGrid } from './components/Workspace/MultiChartGrid';
import { INTERVAL_SECONDS } from './constants/defaults';
import { fetch24hTickers, fetchExchangeSymbols, fetchKlines, klineWS, tickerWS } from './services/binance';
import { evaluateAndExecuteAutoTradeBots } from './services/autoTradeEngine';
import { isApplyingRemoteSnapshot } from './services/accountSync';
import {
  flushPendingWatchlistPatch,
  publishLocalWatchlistChange,
  startWatchlistSync,
} from './services/watchlistSync';
import { useAuthStore } from './store/useAuthStore';
import { extractPersistedTradeSnapshot, getWatchlistSymbols, useTradeStore } from './store/useTradeStore';
import type { Candle, Interval } from './types/trading';
import { getSymbolCandles, setSymbolCandles } from './utils/activeCandlesRegistry';
import { isIndicatorOrStrategyAlert } from './utils/alerts';
import { decodeLayoutFromHash, getLayoutIdFromUrl, syncLayoutIdInUrl } from './utils/layoutShare';
import { initAudioUnlock } from './utils/sound';
import { onExternalSettingChange } from './utils/syncEvents';
import { useIsMobile } from './utils/useIsMobile';

export const App: React.FC = () => {
  const {
    theme,
    activeWatchlist,
    panes,
    activePaneId,
    activeLayoutId,
    upsertTickers,
    setActiveTool,
    selectedDrawingId,
    deleteDrawing,
    undoDrawing,
    redoDrawing,
    setSymbolSearchOpen,
    setWatchlistManagerOpen,
    setLayoutManagerOpen,
    setApiSettingsModalOpen,
    openAlertModal,
    activeAlertSymbolsKey,
    activeBgIndicatorAlertStreamsKey,
    activeAutoTradeSymbolsKey,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      activeWatchlist: s.watchlists.find((w) => w.id === s.activeWatchlistId) ?? s.watchlists[0],
      panes: s.panes,
      activePaneId: s.activePaneId,
      activeLayoutId: s.activeLayoutId,
      upsertTickers: s.upsertTickers,
      setActiveTool: s.setActiveTool,
      selectedDrawingId: s.selectedDrawingId,
      deleteDrawing: s.deleteDrawing,
      undoDrawing: s.undoDrawing,
      redoDrawing: s.redoDrawing,
      setSymbolSearchOpen: s.setSymbolSearchOpen,
      setWatchlistManagerOpen: s.setWatchlistManagerOpen,
      setLayoutManagerOpen: s.setLayoutManagerOpen,
      setApiSettingsModalOpen: s.setApiSettingsModalOpen,
      openAlertModal: s.openAlertModal,
      activeAlertSymbolsKey: Array.from(
        new Set(s.alerts.filter((a) => a.active).map((a) => a.symbol))
      )
        .sort()
        .join(','),
      activeAutoTradeSymbolsKey: Array.from(
        new Set(s.autoTradeBots.filter((b) => b.enabled).map((b) => b.symbol))
      )
        .sort()
        .join(','),
      activeBgIndicatorAlertStreamsKey: Array.from(
        new Set([
          ...s.alerts
            .filter((a) => a.active && isIndicatorOrStrategyAlert(a) && a.interval)
            .map((a) => `${a.symbol}:${a.interval}`),
          ...s.autoTradeBots
            .filter((b) => b.enabled)
            .map((b) => `${b.symbol}:${b.interval}`),
        ])
      )
        .sort()
        .join(','),
    }))
  );

  const paneRefs = useRef<Record<string, ChartPaneHandle | null>>({});
  const lastArrowNudgeRef = useRef<{ drawingId: string; ts: number } | null>(null);
  const initialUrlLayoutIdRef = useRef<string | null>(getLayoutIdFromUrl());
  const isMobile = useIsMobile();
  const [mobileDrawingsOpen, setMobileDrawingsOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('chart');
  const [mobileImmersive, setMobileImmersive] = useState(false);
  const authInitialized = useAuthStore((s) => s.initialized);
  const watchlistSymbols = useMemo(() => getWatchlistSymbols(activeWatchlist), [activeWatchlist]);
  const paneSymbolsKey = panes.map((p) => p.symbol).join(',');
  const subscribedSymbols = useMemo(
    () =>
      Array.from(
        new Set([
          ...watchlistSymbols,
          ...panes.map((p) => p.symbol),
          ...(activeAlertSymbolsKey ? activeAlertSymbolsKey.split(',') : []),
          ...(activeAutoTradeSymbolsKey ? activeAutoTradeSymbolsKey.split(',') : []),
        ])
      ),
    [watchlistSymbols, paneSymbolsKey, activeAlertSymbolsKey, activeAutoTradeSymbolsKey]
  );
  const subscribedKey = subscribedSymbols.join(',');

  // Sync theme attribute and mobile status/address-bar theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#000000' : '#ffffff');
    }
  }, [theme]);

  // Collapse right sidebar by default on small mobile screens so chart is unobstructed
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      useTradeStore.getState().setRightPanelTab(null);
    }
  }, []);

  // Unlock Web Audio on first user interaction so alert chimes always play
  useEffect(() => initAudioUnlock(), []);

  // Bootstrap initial 24h tickers + live multi-market ticker streams + preload exchange catalog
  useEffect(() => {
    void fetchExchangeSymbols();
    tickerWS.setSubscribedSymbols(subscribedSymbols);
    if (subscribedSymbols.length > 0) {
      fetch24hTickers(subscribedSymbols).then((initial) => upsertTickers(initial));
    }

    tickerWS.start((updates) => {
      upsertTickers(updates);
    });
    return () => {
      tickerWS.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update subscribed streams & fetch tickers whenever active watchlist or pane symbols change
  useEffect(() => {
    tickerWS.setSubscribedSymbols(subscribedSymbols);
    if (subscribedSymbols.length > 0) {
      fetch24hTickers(subscribedSymbols).then((list) => upsertTickers(list));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribedKey]);

  // Background kline monitor for active Indicator/Strategy/Plot alerts whose (symbol, interval) is not visible in any pane
  const visiblePaneStreamKey = panes.map((p) => `${p.symbol}:${p.interval}`).sort().join(',');
  useEffect(() => {
    if (!activeBgIndicatorAlertStreamsKey) return;
    const visibleSet = new Set(visiblePaneStreamKey ? visiblePaneStreamKey.split(',') : []);
    const targets = activeBgIndicatorAlertStreamsKey
      .split(',')
      .filter((k) => k && !visibleSet.has(k));
    if (targets.length === 0) return;

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    for (const pair of targets) {
      const [sym, tfRaw] = pair.split(':');
      const tf = tfRaw as Interval;
      if (!sym || !tf) continue;

      let candles: Candle[] = [];
      let lastEval = 0;

      void fetchKlines(sym, tf, 300).then((hist) => {
        if (cancelled || hist.candles.length === 0) return;
        candles = hist.candles;
        setSymbolCandles(sym, candles, tf);
      });

      const unsub = klineWS.subscribe(sym, tf, (liveCandle) => {
        if (cancelled || candles.length === 0) return;
        const last = candles[candles.length - 1];
        if (liveCandle.time < last.time) return;
        const isBarClose = liveCandle.time > last.time;
        if (isBarClose) {
          candles.push(liveCandle);
          if (candles.length > 500) candles.shift();
        } else {
          candles[candles.length - 1] = liveCandle;
        }
        setSymbolCandles(sym, candles, tf);
        const now = Date.now();
        if (isBarClose || now - lastEval >= 2000) {
          lastEval = now;
          useTradeStore.getState().evaluateIndicatorAlertsForCandles(sym, tf, candles, isBarClose);
          void evaluateAndExecuteAutoTradeBots(sym, tf, candles, isBarClose);
        }
      });
      unsubs.push(unsub);
    }

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [activeBgIndicatorAlertStreamsKey, visiblePaneStreamKey]);

  // Import shared layout if URL hash contains #layout=..., then bootstrap account session
  useEffect(() => {
    let importedFromHash = false;
    if (window.location.hash.startsWith('#layout=')) {
      const decoded = decodeLayoutFromHash(window.location.hash);
      if (decoded) {
        const store = useTradeStore.getState();
        const importedId = store.importSavedLayout(decoded);
        if (importedId) {
          importedFromHash = true;
          store.pushNotification(
            'Shared layout loaded',
            `Opened "${decoded.name || 'Imported Layout'}"`,
            'info'
          );
        }
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      syncLayoutIdInUrl(useTradeStore.getState().activeLayoutId);
    }
    void useAuthStore.getState().bootstrapSession({
      preserveCurrentLocalLayout: importedFromHash,
      preferredLayoutId: initialUrlLayoutIdRef.current,
    });
  }, []);

  // Keep watchlist synchronized in real time across tabs & signed-in devices
  useEffect(() => startWatchlistSync(), []);

  // Automatically sync persisted chart settings to the signed-in account
  useEffect(() => {
    const WATCHLIST_SYNC_KEYS = new Set([
      'watchlists',
      'activeWatchlistId',
      'showWatchlistChg',
      'watchlistSort',
      'watchlistSortDir',
      'watchlistsUpdatedAt',
    ]);
    let prevSnapshot = extractPersistedTradeSnapshot(useTradeStore.getState());
    const keys = Object.keys(prevSnapshot);

    const unsubStore = useTradeStore.subscribe((nextState) => {
      const nextSnapshot = extractPersistedTradeSnapshot(nextState);
      let watchlistChanged = false;
      let otherChanged = false;
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (prevSnapshot[k] !== nextSnapshot[k]) {
          if (WATCHLIST_SYNC_KEYS.has(k)) {
            watchlistChanged = true;
          } else {
            otherChanged = true;
          }
        }
      }
      if (!watchlistChanged && !otherChanged) return;
      prevSnapshot = nextSnapshot;
      if (isApplyingRemoteSnapshot()) return;
      if (watchlistChanged) {
        publishLocalWatchlistChange();
      }
      if (otherChanged) {
        useAuthStore.getState().scheduleAutoSync();
      }
    });

    const unsubExternal = onExternalSettingChange(() => {
      if (isApplyingRemoteSnapshot()) return;
      useAuthStore.getState().scheduleAutoSync();
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        useTradeStore.getState().flushPaneViewports();
        flushPendingWatchlistPatch();
        useAuthStore.getState().flushBeaconSync();
      }
    };
    const onPageHide = () => {
      useTradeStore.getState().flushPaneViewports();
      flushPendingWatchlistPatch();
      useAuthStore.getState().flushBeaconSync();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      unsubStore();
      unsubExternal();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Keep URL ?layout=<id> aligned with active layout in this tab
  useEffect(() => {
    if (
      !authInitialized &&
      initialUrlLayoutIdRef.current &&
      initialUrlLayoutIdRef.current !== activeLayoutId
    ) {
      return;
    }
    syncLayoutIdInUrl(activeLayoutId);
  }, [activeLayoutId, authInitialized]);

  // Sync savedLayouts and drawingToolDefaults across browser tabs without clobbering this tab's active layout
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'tradeview-storage-v1' || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as {
          state?: {
            savedLayouts?: unknown;
            drawingToolDefaults?: unknown;
          };
        };
        if (Array.isArray(parsed?.state?.savedLayouts)) {
          useTradeStore.getState().syncSavedLayoutsFromStorage(parsed.state.savedLayouts);
        }
        if (
          parsed?.state?.drawingToolDefaults &&
          typeof parsed.state.drawingToolDefaults === 'object' &&
          !Array.isArray(parsed.state.drawingToolDefaults)
        ) {
          useTradeStore
            .getState()
            .syncDrawingToolDefaultsFromStorage(
              parsed.state.drawingToolDefaults as Parameters<
                ReturnType<typeof useTradeStore.getState>['syncDrawingToolDefaultsFromStorage']
              >[0]
            );
        }
      } catch {
        // Ignore malformed storage payload
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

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

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (target?.dataset?.pineEditor === 'true') return;
        e.preventDefault();
        useTradeStore.getState().saveCurrentLayout();
        return;
      }

      if (e.key === 'Escape') {
        setActiveTool('cursor');
        setSymbolSearchOpen(false);
        setWatchlistManagerOpen(false);
        setLayoutManagerOpen(false);
        setApiSettingsModalOpen(false);
        useAuthStore.getState().closeAuthModal();
        useAuthStore.getState().setChangePasswordModalOpen(false);
        useTradeStore.getState().closeAlertModal();
        useTradeStore.getState().closeAutoTradeModal();
        useTradeStore.getState().clearAlertPopups();
        useTradeStore.getState().setSelectedDrawingId(null);
        return;
      }

      if (inInput) return;

      if (e.key === '.') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setLayoutManagerOpen(true);
        }
      } else if (e.key === '/') {
        e.preventDefault();
        setSymbolSearchOpen(true, 'chart');
      } else if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        setWatchlistManagerOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        lastArrowNudgeRef.current = null;
        undoDrawing();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        lastArrowNudgeRef.current = null;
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
      } else if (e.altKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setActiveTool('hray');
      } else if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setActiveTool('vline');
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setActiveTool('crossline');
      } else if (e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setActiveTool('fibonacci');
      } else if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setActiveTool('rectangle');
      } else if (e.altKey && e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        paneRefs.current[activePaneId]?.scrollToRecent();
      } else if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const active = panes.find((p) => p.id === activePaneId) ?? panes[0];
        openAlertModal(useTradeStore.getState().tickers[active.symbol]?.price ?? null, {
          symbol: active.symbol,
          interval: active.interval,
          sourcePaneId: active.id,
        });
      } else if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key.toLowerCase() === 'i' || e.code === 'KeyI')
      ) {
        e.preventDefault();
        const state = useTradeStore.getState();
        const active = state.panes.find((p) => p.id === state.activePaneId) ?? state.panes[0];
        if (active) {
          state.updatePane(active.id, { invertScale: !active.invertScale });
        }
      } else if (
        !e.defaultPrevented &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        const state = useTradeStore.getState();
        const hasOpenModal =
          state.symbolSearchOpen ||
          state.indicatorsModalOpen ||
          state.alertModalOpen ||
          state.autoTradeModalOpen ||
          state.watchlistManagerOpen ||
          state.layoutManagerOpen ||
          state.apiSettingsModalOpen ||
          state.editingIndicator !== null ||
          state.editingDrawingId !== null;
        if (hasOpenModal) return;

        const activePane = state.panes.find((p) => p.id === state.activePaneId) ?? state.panes[0];
        const selectedDrawing =
          state.selectedDrawingId && !state.hideDrawings && activePane
            ? state.drawings.find(
                (d) =>
                  d.id === state.selectedDrawingId &&
                  d.visible &&
                  d.symbol === activePane.symbol &&
                  isVisibleOnInterval(d, activePane.interval) &&
                  d.points.length > 0
              )
            : undefined;

        if (selectedDrawing && activePane) {
          e.preventDefault();
          if (state.lockDrawings || selectedDrawing.locked || selectedDrawing.linkedPositionId) return;

          let nextPoints = null;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const deltaBars = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1);
            const candles = getSymbolCandles(activePane.symbol, activePane.interval)?.candles ?? [];
            const stepSec = INTERVAL_SECONDS[activePane.interval];
            nextPoints = selectedDrawing.points.map((pt) =>
              shiftDrawingPointTimeByBars(pt, deltaBars, candles, stepSec)
            );
          } else {
            if (selectedDrawing.tool === 'vline' || selectedDrawing.tool === 'volume_profile') {
              return;
            }
            const deltaY = (e.key === 'ArrowUp' ? -1 : 1) * (e.shiftKey ? 20 : 2);
            nextPoints =
              paneRefs.current[activePane.id]?.shiftPointsVertically(
                selectedDrawing.points,
                deltaY
              ) ?? null;
          }

          if (!nextPoints) return;
          const now = Date.now();
          const prevNudge = lastArrowNudgeRef.current;
          const shouldRecordUndo =
            !e.repeat &&
            (!prevNudge || prevNudge.drawingId !== selectedDrawing.id || now - prevNudge.ts > 400);
          lastArrowNudgeRef.current = { drawingId: selectedDrawing.id, ts: now };
          state.updateDrawing(selectedDrawing.id, { points: nextPoints }, shouldRecordUndo);
        } else if (!e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          e.preventDefault();
          state.stepWatchlistSymbol(e.key === 'ArrowDown' ? 'next' : 'prev');
        }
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
    setLayoutManagerOpen,
    setApiSettingsModalOpen,
    setSymbolSearchOpen,
    setWatchlistManagerOpen,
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

  return isMobile ? (
    <div
      className="flex h-dvh w-screen flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--tv-bg-panel)' }}
    >
      <TabTitleSync />

      {/* Main Content Stack (Chart stays mounted for instant tab switching) */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className="flex h-full w-full flex-col overflow-hidden"
          style={{ paddingTop: 'var(--sat)' }}
        >
          <MultiChartGrid paneRefs={paneRefs} />
        </div>

        {mobileTab === 'watchlist' && (
          <MobileWatchlistView onSelectSymbol={() => setMobileTab('chart')} />
        )}
        {mobileTab === 'trade' && <MobileTradeView />}
        {mobileTab === 'alerts' && <MobileAlertsView />}
        {mobileTab === 'menu' && <MobileMenuView />}

        {/* Floating exit-fullscreen button when in immersive chart mode */}
        {mobileTab === 'chart' && mobileImmersive && (
          <button
            type="button"
            onClick={() => setMobileImmersive(false)}
            className="absolute bottom-4 right-4 z-40 flex h-10 w-10 items-center justify-center rounded-full"
            style={{
              backgroundColor: 'rgba(20, 24, 33, 0.85)',
              border: '1px solid var(--tv-border-strong)',
              color: '#ffffff',
              boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
            }}
            aria-label="Exit fullscreen chart"
          >
            <Minimize2 size={18} />
          </button>
        )}
      </div>

      {/* Chart Bottom Action Bar (Symbol / TF / Draw / Indicators / More / Undo / Fullscreen) */}
      {mobileTab === 'chart' && !mobileImmersive && (
        <MobileChartBar
          onOpenDrawingSheet={() => setMobileDrawingsOpen(true)}
          onEnterImmersive={() => setMobileImmersive(true)}
          onScreenshot={handleScreenshot}
        />
      )}

      {/* 5-Tab Bottom Navigation Bar */}
      {!(mobileTab === 'chart' && mobileImmersive) && (
        <MobileBottomNav
          activeTab={mobileTab}
          onSelectTab={(tab) => {
            setMobileTab(tab);
            if (tab !== 'chart') {
              setMobileImmersive(false);
              useTradeStore.getState().setSelectedDrawingId(null);
            }
          }}
        />
      )}

      {/* Vertical Floating Favorites Drawing Toolbar on Mobile Chart */}
      <FavoritesToolbar hiddenOnMobile={mobileTab !== 'chart'} />

      {/* Mobile Drawing Tools Bottom Sheet */}
      <MobileDrawingSheet
        open={mobileDrawingsOpen}
        onClose={() => setMobileDrawingsOpen(false)}
      />

      {/* Modals & Toasts */}
      <SymbolSearchModal />
      <IndicatorsModal />
      <IndicatorSettingsModal />
      <AlertModal />
      <AutoTradeModal />
      <DrawingSettingsModal />
      <WatchlistManagerModal />
      <LayoutManagerModal onLayoutSelected={() => setMobileTab('chart')} />
      <ApiSettingsModal />
      <OrderSettingsModal />
      <AuthModal />
      <AlertPopupModal />
      <ToastContainer />
    </div>
  ) : (
    <div
      className="flex h-dvh w-screen flex-col gap-[4px] overflow-hidden p-[4px]"
      style={{ backgroundColor: 'var(--tv-gutter)' }}
    >
      {/* Top Toolbar */}
      <TabTitleSync />
      <TopBar
        onScreenshot={handleScreenshot}
        mobileDrawingsOpen={mobileDrawingsOpen}
        onToggleMobileDrawings={() => setMobileDrawingsOpen((v) => !v)}
      />

      {/* Main Content Area */}
      <div className="relative flex min-h-0 flex-1 gap-[4px] overflow-hidden">
        {/* Left Drawing Toolbar */}
        <DrawingToolbar
          mobileOpen={mobileDrawingsOpen}
          onCloseMobile={() => setMobileDrawingsOpen(false)}
        />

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

      {/* Floating Favorites Drawing Toolbar */}
      <FavoritesToolbar />

      {/* Modals & Toasts */}
      <SymbolSearchModal />
      <IndicatorsModal />
      <IndicatorSettingsModal />
      <AlertModal />
      <AutoTradeModal />
      <DrawingSettingsModal />
      <WatchlistManagerModal />
      <LayoutManagerModal />
      <ApiSettingsModal />
      <OrderSettingsModal />
      <AuthModal />
      <AlertPopupModal />
      <ToastContainer />
    </div>
  );
};

export default App;
