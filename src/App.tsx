import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Check, Copy, Download, ExternalLink, Minimize2, X } from 'lucide-react';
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
import { fetch24hTickers, fetchExchangeSymbols, fetchKlines, klineWS, prefetchKlines, readDiskCachedKlines, syncKlinesDelta, tickerWS } from './services/binance';
import { evaluateAndExecuteAutoTradeBots } from './services/autoTradeEngine';
import { isApplyingRemoteSnapshot } from './services/accountSync';
import {
  flushPendingAlertPatch,
  publishLocalAlertChange,
  startAlertSync,
} from './services/alertSync';
import {
  flushPendingIndicatorPatch,
  publishLocalIndicatorChange,
  startIndicatorSync,
} from './services/indicatorSync';
import { startProfileEventStream } from './services/profileEvents';
import {
  flushPendingRightPanelPatch,
  publishLocalRightPanelChange,
  startRightPanelSync,
} from './services/rightPanelSync';
import {
  flushPendingPositionDrawingPatch,
  publishLocalPositionDrawingChange,
  startPositionDrawingSync,
} from './services/positionDrawingSync';
import {
  flushPendingPaperTradingPatch,
  publishLocalPaperTradingChange,
  startPaperTradingSync,
} from './services/paperTradingSync';
import {
  flushPendingWatchlistPatch,
  publishLocalWatchlistChange,
  startWatchlistSync,
} from './services/watchlistSync';
import { useAuthStore } from './store/useAuthStore';
import {
  extractPersistedTradeSnapshot,
  getNavigableWatchlistSymbols,
  getWatchlistSymbols,
  useTradeStore,
} from './store/useTradeStore';
import type { Candle, Interval } from './types/trading';
import {
  estimateLastBarConfirmed,
  getSymbolCandles,
  setSymbolCandles,
} from './utils/activeCandlesRegistry';
import { getMt5BridgeStatus, getSymbolInfo, isMt5BridgeEnabled } from './services/marketData';
import { isIndicatorOrStrategyAlert } from './utils/alerts';
import { precomputePineEvalsForAlerts } from './utils/indicatorAlerts';
import { copyTextToClipboard, createAndSaveSnapshot } from './utils/chartSnapshot';
import { decodeLayoutFromHash, getLayoutIdFromUrl, syncLayoutIdInUrl } from './utils/layoutShare';
import { initAudioUnlock } from './utils/sound';
import { onExternalSettingChange } from './utils/syncEvents';
import { useIsMobile } from './utils/useIsMobile';

type StoreAlerts = ReturnType<typeof useTradeStore.getState>['alerts'];
type StoreAutoTradeBots = ReturnType<typeof useTradeStore.getState>['autoTradeBots'];

let cachedAlertsRef: StoreAlerts | null = null;
let cachedAlertSymbolsKey = '';
function getActiveAlertSymbolsKey(alerts: StoreAlerts): string {
  if (alerts === cachedAlertsRef) return cachedAlertSymbolsKey;
  cachedAlertsRef = alerts;
  cachedAlertSymbolsKey = Array.from(
    new Set(alerts.filter((a) => a.active).map((a) => a.symbol))
  )
    .sort()
    .join(',');
  return cachedAlertSymbolsKey;
}

let cachedPriceAlertsRef: StoreAlerts | null = null;
let cachedPriceAlertSymbolsKey = '';
function getActivePriceAlertSymbolsKey(alerts: StoreAlerts): string {
  if (alerts === cachedPriceAlertsRef) return cachedPriceAlertSymbolsKey;
  cachedPriceAlertsRef = alerts;
  cachedPriceAlertSymbolsKey = Array.from(
    new Set(alerts.filter((a) => a.active && !isIndicatorOrStrategyAlert(a)).map((a) => a.symbol))
  )
    .sort()
    .join(',');
  return cachedPriceAlertSymbolsKey;
}

let cachedBotsRef: StoreAutoTradeBots | null = null;
let cachedAutoTradeSymbolsKey = '';
function getActiveAutoTradeSymbolsKey(bots: StoreAutoTradeBots): string {
  if (bots === cachedBotsRef) return cachedAutoTradeSymbolsKey;
  cachedBotsRef = bots;
  cachedAutoTradeSymbolsKey = Array.from(
    new Set(bots.filter((b) => b.enabled).map((b) => b.symbol))
  )
    .sort()
    .join(',');
  return cachedAutoTradeSymbolsKey;
}

let cachedBgAlertsRef: StoreAlerts | null = null;
let cachedBgBotsRef: StoreAutoTradeBots | null = null;
let cachedBgStreamsKey = '';
function getActiveBgStreamsKey(alerts: StoreAlerts, bots: StoreAutoTradeBots): string {
  if (alerts === cachedBgAlertsRef && bots === cachedBgBotsRef) return cachedBgStreamsKey;
  cachedBgAlertsRef = alerts;
  cachedBgBotsRef = bots;
  cachedBgStreamsKey = Array.from(
    new Set([
      ...alerts
        .filter((a) => a.active && isIndicatorOrStrategyAlert(a) && a.interval)
        .map((a) => `${a.symbol}:${a.interval}`),
      ...bots.filter((b) => b.enabled).map((b) => `${b.symbol}:${b.interval}`),
    ])
  )
    .sort()
    .join(',');
  return cachedBgStreamsKey;
}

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
    activePriceAlertSymbolsKey,
    activeBgIndicatorAlertStreamsKey,
    activeAutoTradeSymbolsKey,
    watchlistSort,
    watchlistSortDir,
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
      watchlistSort: s.watchlistSort,
      watchlistSortDir: s.watchlistSortDir,
      activeAlertSymbolsKey: getActiveAlertSymbolsKey(s.alerts),
      activePriceAlertSymbolsKey: getActivePriceAlertSymbolsKey(s.alerts),
      activeAutoTradeSymbolsKey: getActiveAutoTradeSymbolsKey(s.autoTradeBots),
      activeBgIndicatorAlertStreamsKey: getActiveBgStreamsKey(s.alerts, s.autoTradeBots),
    }))
  );

  const paneRefs = useRef<Record<string, ChartPaneHandle | null>>({});
  const lastArrowNudgeRef = useRef<{ drawingId: string; ts: number } | null>(null);
  const initialUrlLayoutIdRef = useRef<string | null>(getLayoutIdFromUrl());
  const initialLaunchParamsRef = useRef<{ symbol: string | null; interval: Interval | null }>(
    (() => {
      try {
        const sp = new URLSearchParams(window.location.search);
        const rawSymbol = sp.get('symbol')?.trim() || null;
        const rawInterval = sp.get('interval')?.trim() || null;
        const validInterval =
          rawInterval && rawInterval in INTERVAL_SECONDS ? (rawInterval as Interval) : null;
        return { symbol: rawSymbol, interval: validInterval };
      } catch {
        return { symbol: null, interval: null };
      }
    })()
  );
  const handleScreenshotRef = useRef<() => void>(() => {});
  const snapshotToastTimerRef = useRef<number | null>(null);
  const isMobile = useIsMobile();
  const [mobileDrawingsOpen, setMobileDrawingsOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('chart');
  const [mobileImmersive, setMobileImmersive] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [lastSnapshot, setLastSnapshot] = useState<{
    id: string;
    fullUrl: string;
    imageUrl: string;
    filename: string;
    symbol: string;
    intervalLabel: string;
    copied: boolean;
  } | null>(null);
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

  // Smart watchlist prefetch: prioritize neighbors (+1, -1, +2, -2, +3), then remaining (max 30)
  const activePaneForPrefetch = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const prefetchSymbol = activePaneForPrefetch?.symbol ?? '';
  const prefetchInterval = activePaneForPrefetch?.interval ?? '1h';
  useEffect(() => {
    if (!prefetchSymbol || !activeWatchlist) return;

    let cancelled = false;
    const startTimer = window.setTimeout(() => {
      if (cancelled) return;
      const ordered = getNavigableWatchlistSymbols(
        activeWatchlist,
        useTradeStore.getState().tickers,
        watchlistSort,
        watchlistSortDir
      );
      if (ordered.length <= 1) return;

      const queue: string[] = [];
      const seen = new Set<string>([prefetchSymbol]);
      const addSym = (sym: string | undefined) => {
        if (!sym || seen.has(sym) || queue.length >= 30) return;
        seen.add(sym);
        queue.push(sym);
      };

      const curIdx = ordered.indexOf(prefetchSymbol);
      if (curIdx !== -1) {
        const offsets = [1, -1, 2, -2, 3];
        for (const off of offsets) {
          const idx = (curIdx + off + ordered.length) % ordered.length;
          addSym(ordered[idx]);
        }
      }
      for (const sym of ordered) {
        addSym(sym);
      }

      if (queue.length === 0) return;

      let cursor = 0;
      const sleep = (ms: number) =>
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, ms);
        });

      const worker = async () => {
        while (!cancelled && cursor < queue.length) {
          if (typeof document !== 'undefined' && document.hidden) {
            return;
          }
          const sym = queue[cursor++];
          const source = await prefetchKlines(sym, prefetchInterval).catch(() => 'skipped' as const);
          if (cancelled) return;
          if (source === 'network') {
            await sleep(150);
          }
        }
      };

      const concurrency = Math.min(2, queue.length);
      for (let i = 0; i < concurrency; i += 1) {
        void worker();
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
    };
  }, [prefetchSymbol, prefetchInterval, activeWatchlist, watchlistSort, watchlistSortDir]);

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
      let activeExchange = '';
      let lastClosedBarTime = 0;
      let liveUnconfirmedBarTime = 0;

      const resolveBgLastBarConfirmed = (list: Candle[]): boolean => {
        if (list.length === 0) return true;
        const lastBar = list[list.length - 1];
        if (lastClosedBarTime === lastBar.time) return true;
        if (liveUnconfirmedBarTime === lastBar.time) return false;
        const mt5Offset =
          activeExchange === 'MT5' ? getMt5BridgeStatus().utcOffsetSec : 0;
        return estimateLastBarConfirmed(
          list,
          tf,
          Math.floor(Date.now() / 1000),
          mt5Offset
        );
      };

      const applyLoadedCandles = (loaded: Candle[], exchange?: string) => {
        if (cancelled || loaded.length === 0) return;
        activeExchange = exchange ?? '';
        candles = loaded.length > 2000 ? loaded.slice(-2000) : loaded;
        setSymbolCandles(sym, candles, tf, resolveBgLastBarConfirmed(candles));
      };

      void (async () => {
        const diskHit = await readDiskCachedKlines(sym, tf).catch(() => null);
        if (cancelled) return;
        if (diskHit && diskHit.candles.length > 0) {
          applyLoadedCandles(diskHit.candles, diskHit.activeExchange);
          const updated = await syncKlinesDelta(sym, tf, diskHit).catch(() => null);
          if (cancelled || !updated || updated.candles.length === 0) return;
          applyLoadedCandles(updated.candles, updated.activeExchange);
          return;
        }
        const hist = await fetchKlines(sym, tf, 500).catch(() => null);
        if (cancelled || !hist || hist.candles.length === 0) return;
        applyLoadedCandles(hist.candles, hist.activeExchange);
      })();

      const unsub = klineWS.subscribe(sym, tf, (liveCandle, isClosed, isDemoTick) => {
        if (cancelled || candles.length === 0 || isDemoTick) return;
        const last = candles[candles.length - 1];
        if (liveCandle.time < last.time) return;
        if (isClosed) {
          lastClosedBarTime = liveCandle.time;
          if (liveUnconfirmedBarTime === liveCandle.time) {
            liveUnconfirmedBarTime = 0;
          }
        } else {
          liveUnconfirmedBarTime = liveCandle.time;
        }
        const isBarClose = liveCandle.time > last.time;
        if (isBarClose) {
          candles.push(liveCandle);
          if (candles.length > 2000) candles.shift();
        } else {
          candles[candles.length - 1] = liveCandle;
        }
        setSymbolCandles(sym, candles, tf, resolveBgLastBarConfirmed(candles));
        const now = Date.now();
        if (isBarClose || isClosed || now - lastEval >= 2000) {
          lastEval = now;
          const stBg = useTradeStore.getState();
          void precomputePineEvalsForAlerts(stBg.alerts, sym, tf, candles, isBarClose).then(
            (precomputed) => {
              if (precomputed === null) return;
              useTradeStore
                .getState()
                .evaluateIndicatorAlertsForCandles(sym, tf, candles, isBarClose, precomputed);
            }
          );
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

  // Background 1m kline monitor for active Price Alerts so fast wicks are captured across symbols/timeframes
  useEffect(() => {
    if (!activePriceAlertSymbolsKey) return;
    const symbols = activePriceAlertSymbolsKey.split(',').filter(Boolean);
    if (symbols.length === 0) return;

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    for (const sym of symbols) {
      const info = getSymbolInfo(sym);
      const isBinance =
        info.source === 'binance_spot' ||
        info.source === 'binance_fapi' ||
        info.source === 'binance_dapi';
      const isMt5 = info.source === 'mt5' && isMt5BridgeEnabled();
      if (!isBinance && !isMt5) continue;

      let lastBar: { time: number; high: number; low: number } | null = null;
      const unsub = klineWS.subscribe(sym, '1m', (liveCandle, _isClosed, isDemoTick) => {
        if (cancelled || isDemoTick) return;
        if (lastBar && liveCandle.time < lastBar.time) return;
        const isSameBar = lastBar !== null && lastBar.time === liveCandle.time;
        const prevHigh = isSameBar ? lastBar!.high : undefined;
        const prevLow = isSameBar ? lastBar!.low : undefined;
        lastBar = { time: liveCandle.time, high: liveCandle.high, low: liveCandle.low };
        const timeOffsetSec = isMt5 ? getMt5BridgeStatus().utcOffsetSec : 0;
        useTradeStore.getState().processPriceTick(sym, liveCandle.close, {
          time: liveCandle.time,
          open: liveCandle.open,
          high: liveCandle.high,
          low: liveCandle.low,
          close: liveCandle.close,
          prevHigh,
          prevLow,
          timeOffsetSec,
        });
      });
      unsubs.push(unsub);
    }

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [activePriceAlertSymbolsKey]);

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
    if (initialLaunchParamsRef.current.symbol || initialLaunchParamsRef.current.interval) {
      const url = new URL(window.location.href);
      url.searchParams.delete('symbol');
      url.searchParams.delete('interval');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    void useAuthStore
      .getState()
      .bootstrapSession({
        preserveCurrentLocalLayout: importedFromHash,
        preferredLayoutId: initialUrlLayoutIdRef.current,
      })
      .finally(() => {
        const launch = initialLaunchParamsRef.current;
        if (launch.symbol || launch.interval) {
          const store = useTradeStore.getState();
          if (launch.symbol) {
            store.setActiveSymbol(launch.symbol);
          }
          if (launch.interval) {
            store.setActiveInterval(launch.interval);
          }
          initialLaunchParamsRef.current = { symbol: null, interval: null };
        }
      });
  }, []);

  // Share a single SSE leader connection for watchlist and alert sync
  useEffect(() => startProfileEventStream(), []);

  // Keep watchlist synchronized in real time across tabs & signed-in devices
  useEffect(() => startWatchlistSync(), []);

  // Keep alerts & alert logs synchronized in real time across tabs & signed-in devices
  useEffect(() => startAlertSync(), []);

  // Keep favorite indicators/strategies & My scripts synchronized in real time across tabs & devices
  useEffect(() => startIndicatorSync(), []);

  // Keep right panel tab & width synchronized in real time across tabs & devices
  useEffect(() => startRightPanelSync(), []);

  // Keep filled-order SL/Entry/TP position boxes synchronized across layouts, tabs & devices
  useEffect(() => startPositionDrawingSync(), []);

  // Keep paper trading positions/orders/history/balance synchronized across tabs & devices
  useEffect(() => startPaperTradingSync(), []);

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
    const ALERT_SYNC_KEYS = new Set([
      'alerts',
      'alertLogs',
      'alertsUpdatedAt',
      'telegramConfig',
      'alertSort',
      'alertLogSort',
      'alertStatusFilter',
      'alertCurrentSymbolOnly',
      'alertNotificationDefaults',
    ]);
    const INDICATOR_SYNC_KEYS = new Set([
      'favoriteIndicators',
      'pineScripts',
      'indicatorsUpdatedAt',
    ]);
    const RIGHT_PANEL_SYNC_KEYS = new Set([
      'rightPanelTab',
      'rightSidebarWidth',
      'rightPanelUpdatedAt',
    ]);
    const POSITION_DRAWING_SYNC_KEYS = new Set([
      'positionDrawingsUpdatedAt',
    ]);
    const PAPER_TRADING_SYNC_KEYS = new Set([
      'balance',
      'realizedPnl',
      'positions',
      'openOrders',
      'orderHistory',
      'paperTradingUpdatedAt',
    ]);
    let prevSnapshot = extractPersistedTradeSnapshot(useTradeStore.getState());
    const keys = Object.keys(prevSnapshot);

    const unsubStore = useTradeStore.subscribe((nextState) => {
      const nextSnapshot = extractPersistedTradeSnapshot(nextState);
      let watchlistChanged = false;
      let alertChanged = false;
      let indicatorChanged = false;
      let rightPanelChanged = false;
      let positionDrawingsChanged = false;
      let paperTradingChanged = false;
      let otherChanged = false;
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (prevSnapshot[k] !== nextSnapshot[k]) {
          if (WATCHLIST_SYNC_KEYS.has(k)) {
            watchlistChanged = true;
          } else if (ALERT_SYNC_KEYS.has(k)) {
            alertChanged = true;
          } else if (INDICATOR_SYNC_KEYS.has(k)) {
            indicatorChanged = true;
          } else if (RIGHT_PANEL_SYNC_KEYS.has(k)) {
            rightPanelChanged = true;
          } else if (POSITION_DRAWING_SYNC_KEYS.has(k)) {
            positionDrawingsChanged = true;
          } else if (PAPER_TRADING_SYNC_KEYS.has(k)) {
            paperTradingChanged = true;
          } else {
            otherChanged = true;
          }
        }
      }
      if (
        !watchlistChanged &&
        !alertChanged &&
        !indicatorChanged &&
        !rightPanelChanged &&
        !positionDrawingsChanged &&
        !paperTradingChanged &&
        !otherChanged
      )
        return;
      prevSnapshot = nextSnapshot;
      if (isApplyingRemoteSnapshot()) return;
      if (watchlistChanged) {
        publishLocalWatchlistChange();
      }
      if (alertChanged) {
        publishLocalAlertChange();
      }
      if (indicatorChanged) {
        publishLocalIndicatorChange();
      }
      if (rightPanelChanged) {
        publishLocalRightPanelChange();
      }
      if (positionDrawingsChanged) {
        publishLocalPositionDrawingChange();
      }
      if (paperTradingChanged) {
        publishLocalPaperTradingChange();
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
        flushPendingAlertPatch();
        flushPendingIndicatorPatch();
        flushPendingRightPanelPatch();
        flushPendingPositionDrawingPatch();
        flushPendingPaperTradingPatch();
        useAuthStore.getState().flushBeaconSync();
      }
    };
    const onPageHide = () => {
      useTradeStore.getState().flushPaneViewports();
      flushPendingWatchlistPatch();
      flushPendingAlertPatch();
      flushPendingIndicatorPatch();
      flushPendingRightPanelPatch();
      flushPendingPositionDrawingPatch();
      flushPendingPaperTradingPatch();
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
        (e.key.toLowerCase() === 's' || e.code === 'KeyS')
      ) {
        e.preventDefault();
        handleScreenshotRef.current();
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

  const dismissSnapshotToast = () => {
    if (snapshotToastTimerRef.current !== null) {
      window.clearTimeout(snapshotToastTimerRef.current);
      snapshotToastTimerRef.current = null;
    }
    setLastSnapshot(null);
  };

  const scheduleSnapshotToastDismiss = () => {
    if (snapshotToastTimerRef.current !== null) {
      window.clearTimeout(snapshotToastTimerRef.current);
    }
    snapshotToastTimerRef.current = window.setTimeout(() => {
      setLastSnapshot(null);
      snapshotToastTimerRef.current = null;
    }, 10000);
  };

  useEffect(() => {
    return () => {
      if (snapshotToastTimerRef.current !== null) {
        window.clearTimeout(snapshotToastTimerRef.current);
      }
    };
  }, []);

  const handleScreenshot = async () => {
    if (snapshotBusy) return;
    const activeHandle = paneRefs.current[activePaneId];
    const authUser = useAuthStore.getState().user;
    const author = authUser?.displayName || authUser?.username || '';
    const captured = activeHandle?.takeScreenshot({ author });
    if (!captured) return;

    setSnapshotBusy(true);
    try {
      const saved = await createAndSaveSnapshot(captured.canvas, captured.meta);
      const copied = await copyTextToClipboard(saved.fullUrl);
      setLastSnapshot({
        id: saved.id,
        fullUrl: saved.fullUrl,
        imageUrl: saved.imageUrl,
        filename: saved.filename,
        symbol: captured.meta.symbol,
        intervalLabel: captured.meta.intervalLabel,
        copied,
      });
      scheduleSnapshotToastDismiss();
    } catch (err) {
      // Fallback to direct download if snapshot server endpoint is unavailable
      try {
        const link = document.createElement('a');
        link.download = `${captured.meta.symbol}_${captured.meta.interval}_${Date.now()}.png`;
        link.href = captured.canvas.toDataURL('image/png');
        link.click();
      } catch {
        // ignore fallback failure
      }
      useTradeStore.getState().pushNotification(
        'Không tạo được link ảnh',
        err instanceof Error
          ? `${err.message} (đã tải ảnh xuống thay thế)`
          : 'Đã tải ảnh xuống thay thế',
        'info'
      );
    } finally {
      setSnapshotBusy(false);
    }
  };
  handleScreenshotRef.current = () => {
    void handleScreenshot();
  };

  const snapshotCard = lastSnapshot ? (
    <div
      className="tv-toast-enter fixed bottom-[108px] left-3 right-3 z-[105] rounded-[8px] p-3 text-[12px] md:bottom-12 md:left-[62px] md:right-auto md:w-[356px]"
      style={{
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid #089981',
        boxShadow: 'var(--tv-shadow)',
      }}
      onMouseEnter={() => {
        if (snapshotToastTimerRef.current !== null) {
          window.clearTimeout(snapshotToastTimerRef.current);
          snapshotToastTimerRef.current = null;
        }
      }}
      onMouseLeave={scheduleSnapshotToastDismiss}
      data-testid="snapshot-link-toast"
    >
      <div className="flex items-start gap-2.5">
        <Check size={16} className="mt-0.5 shrink-0" style={{ color: '#089981' }} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            {lastSnapshot.copied
              ? 'Đã copy link ảnh biểu đồ'
              : 'Đã tạo link ảnh biểu đồ'}
          </div>
          <div
            className="mt-1 truncate rounded px-2 py-1 font-mono text-[11px]"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              color: 'var(--tv-text-primary)',
              border: '1px solid var(--tv-border)',
            }}
            title={lastSnapshot.fullUrl}
          >
            {lastSnapshot.fullUrl}
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <a
              href={lastSnapshot.imageUrl.replace(/\.png$/, '/')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-[26px] items-center gap-1 rounded px-2.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--tv-accent)' }}
            >
              <ExternalLink size={12} />
              Mở link
            </a>
            <button
              type="button"
              className="inline-flex h-[26px] cursor-pointer items-center gap-1 rounded px-2.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-bright)',
              }}
              onClick={async () => {
                const ok = await copyTextToClipboard(lastSnapshot.fullUrl);
                if (ok) {
                  setLastSnapshot((prev) => (prev ? { ...prev, copied: true } : prev));
                }
              }}
            >
              <Copy size={12} />
              Copy
            </button>
            <a
              href={`${lastSnapshot.imageUrl}?download=1`}
              download={lastSnapshot.filename}
              className="inline-flex h-[26px] items-center gap-1 rounded px-2.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-bright)',
              }}
            >
              <Download size={12} />
              Tải ảnh
            </a>
          </div>
        </div>
        <button
          type="button"
          className="tv-btn h-5 w-5 shrink-0"
          onClick={dismissSnapshotToast}
          aria-label="Close snapshot notification"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  ) : null;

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
      {snapshotCard}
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
        snapshotBusy={snapshotBusy}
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
      {snapshotCard}
    </div>
  );
};

export default App;
