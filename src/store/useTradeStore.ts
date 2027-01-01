import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import {
  DEFAULT_PANES,
  DEFAULT_WATCHLIST,
  INTERVAL_SECONDS,
  createFreshPanes,
  createIndicatorConfig,
  createPineIndicatorConfig,
  isOscillatorIndicator,
} from '../constants/defaults';
import { PINE_TEMPLATES } from '../constants/pineTemplates';
import {
  extractDrawingStyleDefaults,
  isSyncedOrderPositionDrawing,
  resolveDrawingStyle,
} from '../constants/drawingTools';
import { getSymbolInfo, mergePersistedCustomSymbols, resolveUserSymbolInput } from '../constants/markets';
import {
  claimAlertTriggerOnServer,
  runWithRemoteSnapshotGuard,
  type AlertSyncData,
  type IndicatorSyncData,
  type PaperTradingSyncData,
  type PositionDrawingSyncData,
  type RightPanelSyncData,
  type WatchlistSyncData,
} from '../services/accountSync';
import { getLayoutIdFromUrl, syncLayoutIdInUrl } from '../utils/layoutShare';
import { runPineEvalInWorker, type PineEvalResult } from '../utils/pineWorkerClient';
import {
  DEFAULT_POSITION_ORDER_SETTINGS,
  computeBreakevenPrice,
  fetchBinanceAccount,
  fetchBinanceConfig,
  isSlOnLossSide,
} from '../services/binanceTrade';
import {
  DEFAULT_MT5_POSITION_ORDER_SETTINGS,
  fetchMt5Account,
  getMt5OrderSettings,
  isMt5TradingEnabled,
  normalizeMt5OrderSettings,
  setMt5TradingEnabled as persistMt5TradingEnabled,
} from '../services/mt5Trade';
import type {
  AlertLogEntry,
  AlertLogSortKey,
  AlertNotification,
  AlertNotificationsConfig,
  AlertPopupItem,
  AlertsPanelTab,
  AlertSortKey,
  AlertStatusFilter,
  AutoTradeLogEntry,
  AutoTradeModalDefaults,
  BinanceAccountSnapshot,
  BinanceConfigStatus,
  Mt5AccountSnapshot,
  Mt5PositionOrderSettings,
  BottomPanelTab,
  Candle,
  ChartPaneConfig,
  ChartStyle,
  ChartTimezone,
  ChartViewportState,
  DrawingObject,
  DrawingSettingsTabId,
  DrawingTemplate,
  DrawingTool,
  DrawingToolStyleDefaults,
  FavoriteDrawingTool,
  IndicatorConfig,
  IndicatorType,
  Interval,
  LayoutMode,
  MagnetStrength,
  OrderSide,
  OrderType,
  PaperOrder,
  PaperPosition,
  PaperTradeHistory,
  PineScriptItem,
  PositionOrderSettings,
  PriceAlert,
  PriceTickCandleContext,
  RightPanelTab,
  SavedChartLayout,
  StrategyAutoTradeBot,
  StrategyTestingPeriod,
  SymbolSearchMode,
  TelegramConfig,
  ThemeMode,
  TickerData,
  TradingBroker,
  WatchlistDragKey,
  WatchlistItem,
  WatchlistList,
  WatchlistSortKey,
} from '../types/trading';
import {
  getAlertConditionMeta,
  getAlertConditionSummary,
  getAlertDisplayTitle,
  isIndicatorOrStrategyAlert,
} from '../utils/alerts';
import { claimAlertTrigger } from '../utils/alertTriggerLock';
import { getSymbolCandles } from '../utils/activeCandlesRegistry';
import {
  cloneIndicatorSnapshot,
  evaluateIndicatorAlertOnCandles,
  resolveAlertPlaceholders,
  seedPineAlertStateFast,
  seedPineAutoTradeBotStateFast,
} from '../utils/indicatorAlerts';
import { formatPrice } from '../utils/indicators';
import { playChime } from '../utils/sound';
import { getDefaultTimezone } from '../utils/timezones';
import {
  applyLivePaneViewportsToPanes,
  areViewportsEqual,
  captureAllPaneViewports,
  cloneViewportMap,
  cloneViewportState,
  makeViewportKey,
  upsertPaneViewportMap,
} from '../utils/paneViewportRegistry';
import {
  consumeBinanceBotFill,
  consumeBinanceManualClose,
  formatTelegramAlertHtml,
  sendBrowserNotification,
  sendTelegramMessage,
  sendTelegramOrderNotification,
} from '../services/notifications';

const INITIAL_BALANCE = 100000;

function resolveFillCandleTime(
  candles: Candle[] | undefined,
  timestampMs: number | undefined,
  stepSec: number
): number {
  const safeStep = stepSec > 0 ? stepSec : 3600;
  if (candles && candles.length > 0) {
    if (timestampMs && Number.isFinite(timestampMs) && timestampMs > 0) {
      const tsSec = Math.floor(timestampMs / 1000);
      if (tsSec >= candles[candles.length - 1].time) return candles[candles.length - 1].time;
      if (tsSec >= candles[0].time) {
        for (let i = candles.length - 1; i >= 0; i--) {
          if (candles[i].time <= tsSec) return candles[i].time;
        }
      }
      return Math.floor(tsSec / safeStep) * safeStep;
    }
    return candles[candles.length - 1].time;
  }
  const sec =
    timestampMs && Number.isFinite(timestampMs) && timestampMs > 0
      ? Math.floor(timestampMs / 1000)
      : Math.floor(Date.now() / 1000);
  return Math.floor(sec / safeStep) * safeStep;
}

let suppressPersistWrite = false;

const WATCHLIST_SYNC_STORAGE_KEY = 'tradeview-watchlist-sync-v1';
const ALERT_SYNC_STORAGE_KEY = 'tradeview-alert-sync-v1';
const INDICATOR_SYNC_STORAGE_KEY = 'tradeview-indicator-sync-v1';
const RIGHT_PANEL_SYNC_STORAGE_KEY = 'tradeview-right-panel-sync-v1';
const POSITION_DRAWING_SYNC_STORAGE_KEY = 'tradeview-position-drawing-sync-v1';
const PAPER_TRADING_SYNC_STORAGE_KEY = 'tradeview-paper-trading-sync-v1';

function nextPositionDrawingsUpdatedAt(current: number): number {
  const safe = typeof current === 'number' && Number.isFinite(current) ? current : 0;
  return Math.max(Date.now(), safe + 1);
}

function nextPaperTradingUpdatedAt(current: number): number {
  const safe = typeof current === 'number' && Number.isFinite(current) ? current : 0;
  return Math.max(Date.now(), safe + 1);
}

function nextRightPanelUpdatedAt(current: number): number {
  const safe = typeof current === 'number' && Number.isFinite(current) ? current : 0;
  return Math.max(Date.now(), safe + 1);
}

function isValidRightPanelTab(raw: unknown): raw is RightPanelTab {
  return (
    raw === null ||
    raw === 'watchlist' ||
    raw === 'alerts' ||
    raw === 'order' ||
    raw === 'objects' ||
    raw === 'movers'
  );
}

function normalizeRightPanelTab(
  raw: unknown,
  fallback: RightPanelTab = 'watchlist'
): RightPanelTab {
  return isValidRightPanelTab(raw) ? raw : fallback;
}

function normalizeRightSidebarWidth(raw: unknown, fallback = 315): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(260, Math.min(480, Math.round(raw)));
  }
  return fallback;
}

function nextWatchlistUpdatedAt(current: number): number {
  const safe = typeof current === 'number' && Number.isFinite(current) ? current : 0;
  return Math.max(Date.now(), safe + 1);
}

function nextAlertsUpdatedAt(current: number): number {
  const safe = typeof current === 'number' && Number.isFinite(current) ? current : 0;
  return Math.max(Date.now(), safe + 1);
}

function nextIndicatorsUpdatedAt(current: number): number {
  const safe = typeof current === 'number' && Number.isFinite(current) ? current : 0;
  return Math.max(Date.now(), safe + 1);
}

function normalizeFavoriteIndicators(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function normalizePineScripts(raw: unknown, fallback: PineScriptItem[]): PineScriptItem[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: PineScriptItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Partial<PineScriptItem>;
    if (
      typeof obj.id !== 'string' ||
      !obj.id.trim() ||
      typeof obj.name !== 'string' ||
      typeof obj.code !== 'string'
    ) {
      continue;
    }
    if (seen.has(obj.id)) continue;
    seen.add(obj.id);
    const createdAt =
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : 0;
    const updatedAt =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : createdAt;
    out.push({
      id: obj.id,
      name: obj.name,
      code: obj.code,
      createdAt,
      updatedAt,
    });
  }
  return out;
}

function normalizeTelegramConfig(raw: unknown, fallback: TelegramConfig): TelegramConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }
  const obj = raw as Partial<TelegramConfig>;
  return {
    botToken: String(obj.botToken ?? ''),
    chatId: String(obj.chatId ?? ''),
    enabled: Boolean(obj.enabled),
    notifyOrders: obj.notifyOrders !== false,
  };
}

function normalizeAlertSort(raw: unknown, fallback: AlertSortKey = 'created_desc'): AlertSortKey {
  if (
    raw === 'created_desc' ||
    raw === 'created_asc' ||
    raw === 'ticker_asc' ||
    raw === 'ticker_desc' ||
    raw === 'name_asc' ||
    raw === 'triggered_desc' ||
    raw === 'status'
  ) {
    return raw;
  }
  return fallback;
}

function normalizeAlertLogSort(raw: unknown, fallback: AlertLogSortKey = 'date_desc'): AlertLogSortKey {
  if (raw === 'date_desc' || raw === 'date_asc' || raw === 'ticker_asc') {
    return raw;
  }
  return fallback;
}

function normalizeAlertStatusFilter(
  raw: unknown,
  fallback: AlertStatusFilter = 'all'
): AlertStatusFilter {
  if (raw === 'all' || raw === 'active' || raw === 'inactive') {
    return raw;
  }
  return fallback;
}

const DEFAULT_ALERT_NOTIFICATION_DEFAULTS: AlertNotificationsConfig = {
  toast: false,
  sound: true,
};

function normalizeAlertNotificationDefaults(
  raw: unknown,
  fallback: AlertNotificationsConfig = DEFAULT_ALERT_NOTIFICATION_DEFAULTS
): AlertNotificationsConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  return {
    toast: typeof obj.toast === 'boolean' ? obj.toast : fallback.toast ?? false,
    sound: typeof obj.sound === 'boolean' ? obj.sound : fallback.sound ?? true,
    ...(typeof obj.browser === 'boolean'
      ? { browser: obj.browser }
      : typeof fallback.browser === 'boolean'
      ? { browser: fallback.browser }
      : {}),
    ...(typeof obj.telegram === 'boolean'
      ? { telegram: obj.telegram }
      : typeof fallback.telegram === 'boolean'
      ? { telegram: fallback.telegram }
      : {}),
  };
}

const PERSIST_DEBOUNCE_MS = 400;
let lastPersistedState: Record<string, unknown> | null = null;
let pendingPersist: { name: string; value: StorageValue<Record<string, unknown>> } | null = null;
let persistTimer: number | null = null;
let persistListenersBound = false;

function arePersistedSnapshotsShallowEqual(
  a: Record<string, unknown> | null,
  b: Record<string, unknown>
): boolean {
  if (!a) return false;
  const keys = Object.keys(b);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function flushPendingPersist(): void {
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!pendingPersist) return;
  const { name, value } = pendingPersist;
  pendingPersist = null;
  try {
    localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function bindPersistFlushListeners(): void {
  if (persistListenersBound || typeof window === 'undefined') return;
  persistListenersBound = true;
  window.addEventListener('pagehide', flushPendingPersist);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPendingPersist();
    });
  }
}

const tabSafeStorage: PersistStorage<Record<string, unknown>> = {
  getItem: (name: string) => {
    try {
      const raw = localStorage.getItem(name);
      if (raw === null) return null;
      const parsed = JSON.parse(raw) as StorageValue<Record<string, unknown>> | null;
      if (parsed && parsed.state && typeof parsed.state === 'object') {
        lastPersistedState = parsed.state;
      }
      return parsed;
    } catch {
      return null;
    }
  },
  setItem: (name: string, newValue: StorageValue<Record<string, unknown>>) => {
    bindPersistFlushListeners();
    if (suppressPersistWrite) {
      // Keep baseline in sync so subsequent non-persisted set() calls (e.g. tickers)
      // do not detect a phantom diff and write stale data back to localStorage.
      lastPersistedState = newValue.state;
      return;
    }
    if (arePersistedSnapshotsShallowEqual(lastPersistedState, newValue.state)) {
      return;
    }
    lastPersistedState = newValue.state;
    pendingPersist = { name, value: newValue };
    if (persistTimer !== null) {
      window.clearTimeout(persistTimer);
    }
    persistTimer = window.setTimeout(flushPendingPersist, PERSIST_DEBOUNCE_MS);
  },
  removeItem: (name: string) => {
    if (persistTimer !== null) {
      window.clearTimeout(persistTimer);
      persistTimer = null;
    }
    pendingPersist = null;
    lastPersistedState = null;
    localStorage.removeItem(name);
  },
};

export function getWatchlistSymbols(list: WatchlistList | undefined): string[] {
  if (!list) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list.items) {
    if (item.type === 'symbol' && !seen.has(item.symbol)) {
      seen.add(item.symbol);
      out.push(item.symbol);
    }
  }
  return out;
}

export function sortWatchlistItemsPerSection(
  items: WatchlistItem[],
  tickers: Record<string, TickerData>,
  sort: WatchlistSortKey,
  sortDir: 'asc' | 'desc'
): WatchlistItem[] {
  if (sort === 'manual') return [...items];

  const compareSymbols = (
    a: { type: 'symbol'; symbol: string },
    b: { type: 'symbol'; symbol: string }
  ) => {
    const ta = tickers[a.symbol];
    const tb = tickers[b.symbol];
    let cmp = 0;
    if (sort === 'symbol') cmp = a.symbol.localeCompare(b.symbol);
    else if (sort === 'price') cmp = (ta?.price ?? 0) - (tb?.price ?? 0);
    else cmp = (ta?.priceChangePercent ?? 0) - (tb?.priceChangePercent ?? 0);
    return sortDir === 'asc' ? cmp : -cmp;
  };

  const out: WatchlistItem[] = [];
  let currentRun: Array<{ type: 'symbol'; symbol: string }> = [];

  const flushRun = () => {
    if (currentRun.length > 0) {
      currentRun.sort(compareSymbols);
      out.push(...currentRun);
      currentRun = [];
    }
  };

  for (const item of items) {
    if (item.type === 'section') {
      flushRun();
      out.push(item);
    } else {
      currentRun.push(item);
    }
  }
  flushRun();

  return out;
}

export function getDisplayWatchlistRows(
  list: WatchlistList | undefined,
  tickers: Record<string, TickerData>,
  sort: WatchlistSortKey,
  sortDir: 'asc' | 'desc'
): WatchlistItem[] {
  if (!list) return [];
  const ordered = sortWatchlistItemsPerSection(list.items, tickers, sort, sortDir);
  const out: WatchlistItem[] = [];
  let isCollapsed = false;
  for (const item of ordered) {
    if (item.type === 'section') {
      out.push(item);
      isCollapsed = Boolean(item.collapsed);
    } else if (!isCollapsed) {
      out.push(item);
    }
  }
  return out;
}

export function getNavigableWatchlistSymbols(
  list: WatchlistList | undefined,
  tickers: Record<string, TickerData>,
  sort: WatchlistSortKey,
  sortDir: 'asc' | 'desc'
): string[] {
  const rows = getDisplayWatchlistRows(list, tickers, sort, sortDir);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rows) {
    if (item.type === 'symbol' && !seen.has(item.symbol)) {
      seen.add(item.symbol);
      out.push(item.symbol);
    }
  }
  return out;
}

function createDefaultWatchlist(symbols: string[] = DEFAULT_WATCHLIST): WatchlistList {
  return {
    id: 'wl-default',
    name: 'Watchlist',
    items: symbols.map((s) => ({ type: 'symbol', symbol: s })),
    starred: true,
    lastUsedAt: Date.now(),
  };
}

function clonePlotStyles(
  ps: IndicatorConfig['plotStyles']
): IndicatorConfig['plotStyles'] {
  if (!ps) return undefined;
  const out: NonNullable<IndicatorConfig['plotStyles']> = {};
  for (const [k, v] of Object.entries(ps)) out[k] = { ...v };
  return out;
}

function cloneIndicatorVisibility(
  vis: IndicatorConfig['visibility']
): IndicatorConfig['visibility'] {
  if (!vis) return undefined;
  return {
    seconds: { ...vis.seconds },
    minutes: { ...vis.minutes },
    hours: { ...vis.hours },
    days: { ...vis.days },
    weeks: { ...vis.weeks },
    months: { ...vis.months },
  };
}

function cloneIndicator(ind: IndicatorConfig): IndicatorConfig {
  return {
    ...ind,
    params: { ...ind.params },
    smoothing: ind.smoothing ? { ...ind.smoothing } : undefined,
    plotStyles: clonePlotStyles(ind.plotStyles),
    graphicObjects: ind.graphicObjects ? { ...ind.graphicObjects } : undefined,
    visibility: cloneIndicatorVisibility(ind.visibility),
    pineInputs: ind.pineInputs ? { ...ind.pineInputs } : undefined,
  };
}

function hasVisibleOscillator(indicators: IndicatorConfig[]): boolean {
  return indicators.some((ind) => ind.visible && isOscillatorIndicator(ind));
}

function clonePanes(panes: ChartPaneConfig[]): ChartPaneConfig[] {
  return panes.map((p) => {
    const autoScale = typeof p.autoScale === 'boolean' ? p.autoScale : true;
    const viewport = cloneViewportState(p.viewport);
    let viewportByKey = cloneViewportMap(p.viewportByKey);
    if (
      viewport &&
      (!viewport.symbol || viewport.symbol.toUpperCase() === p.symbol.toUpperCase()) &&
      (!viewport.interval || viewport.interval === p.interval) &&
      !viewportByKey?.[makeViewportKey(p.symbol, p.interval)]
    ) {
      viewportByKey = upsertPaneViewportMap(
        viewportByKey,
        p.symbol,
        p.interval,
        viewport,
        autoScale
      );
    }
    return {
      ...p,
      autoScale,
      invertScale: Boolean(p.invertScale),
      mainPaneMaximized: Boolean(p.mainPaneMaximized),
      viewport,
      viewportByKey,
      indicators: p.indicators.map(cloneIndicator),
    };
  });
}

function resolveNextPaneViewportForSwitch(
  pane: ChartPaneConfig,
  nextSymbol: string,
  nextInterval: Interval
): {
  autoScale: boolean;
  viewport: ChartViewportState | undefined;
  viewportByKey: Record<string, ChartViewportState> | undefined;
} {
  const now = Date.now();
  const upperNext = nextSymbol.toUpperCase();
  let nextMap = upsertPaneViewportMap(
    pane.viewportByKey,
    pane.symbol,
    pane.interval,
    pane.viewport,
    pane.autoScale
  );
  const targetKey = makeViewportKey(upperNext, nextInterval);
  const saved = nextMap?.[targetKey];
  if (saved) {
    const hasManualRange = Boolean(
      saved.priceRange &&
        Number.isFinite(saved.priceRange.from) &&
        Number.isFinite(saved.priceRange.to) &&
        saved.priceRange.from < saved.priceRange.to
    );
    const nextAutoScale =
      typeof saved.autoScale === 'boolean' ? saved.autoScale : !hasManualRange;
    const nextViewport = cloneViewportState({
      ...saved,
      symbol: upperNext,
      interval: nextInterval,
      autoScale: nextAutoScale,
      updatedAt: now,
    });
    nextMap = upsertPaneViewportMap(
      nextMap,
      upperNext,
      nextInterval,
      nextViewport,
      nextAutoScale
    );
    return {
      autoScale: nextAutoScale,
      viewport: nextViewport,
      viewportByKey: nextMap,
    };
  }

  const inheritedViewport: ChartViewportState | undefined =
    pane.viewport &&
    typeof pane.viewport.rightOffset === 'number' &&
    Number.isFinite(pane.viewport.rightOffset) &&
    pane.viewport.rightOffset >= -0.5 &&
    typeof pane.viewport.barSpan === 'number' &&
    Number.isFinite(pane.viewport.barSpan) &&
    pane.viewport.barSpan > 1
      ? {
          symbol: upperNext,
          interval: nextInterval,
          rightOffset: pane.viewport.rightOffset,
          barSpan: pane.viewport.barSpan,
          autoScale: true,
          priceRange: null,
          updatedAt: now,
        }
      : undefined;

  return {
    autoScale: true,
    viewport: inheritedViewport,
    viewportByKey: nextMap,
  };
}

function createInitialPineScripts(): PineScriptItem[] {
  const now = Date.now();
  const tpl = PINE_TEMPLATES.find((t) => t.id === 'ema-cross-signals') ?? PINE_TEMPLATES[0];
  return [
    {
      id: 'pine-sample-ema-cross',
      name: 'My EMA Cross Signals',
      code: tpl.code,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

const DEFAULT_FAVORITE_INDICATORS = ['EMA', 'BB', 'SUPERTREND', 'RSI', 'MACD', 'VOL_24H'];

const NON_INTRADAY_INTERVALS = new Set<Interval>(['1d', '3d', '1w', '1M']);

function isNonBinanceSymbol(symbol: string): boolean {
  const src = getSymbolInfo(symbol).source;
  return src !== 'binance_spot' && src !== 'binance_fapi' && src !== 'binance_dapi';
}

function normalizeMt5CalendarDrawingTime(time: number): number {
  if (!Number.isFinite(time)) return time;
  const rem = ((time % 86400) + 86400) % 86400;
  // Old MT5 bridge subtracted broker UTC+offset (e.g. +2h/+3h -> 22:00/21:00 UTC) from 00:00:00 dates.
  // Round exact 15-min offsets in [20:00..23:45 UTC] up to the true 00:00:00 UTC calendar boundary.
  if (rem >= 72000 && rem < 86400 && rem % 900 === 0) {
    return time + (86400 - rem);
  }
  return time;
}

function normalizeMt5CalendarDrawings(
  drawings: DrawingObject[],
  panes: ChartPaneConfig[]
): DrawingObject[] {
  if (!Array.isArray(drawings) || drawings.length === 0) return drawings;
  const nonIntradaySymbols = new Set<string>();
  for (const p of panes ?? []) {
    if (p && NON_INTRADAY_INTERVALS.has(p.interval) && isNonBinanceSymbol(p.symbol)) {
      nonIntradaySymbols.add(p.symbol.toUpperCase());
    }
  }
  if (nonIntradaySymbols.size === 0) return drawings;
  return drawings.map((d) => {
    if (!nonIntradaySymbols.has(d.symbol.toUpperCase())) return d;
    let changed = false;
    const nextPoints = d.points.map((pt) => {
      const nextTime = normalizeMt5CalendarDrawingTime(pt.time);
      if (nextTime !== pt.time) changed = true;
      return nextTime !== pt.time ? { ...pt, time: nextTime } : pt;
    });
    return changed ? { ...d, points: nextPoints } : d;
  });
}

function cloneDrawings(drawings: DrawingObject[]): DrawingObject[] {
  return drawings.map((d) => ({
    ...d,
    points: d.points.map((pt) => ({ ...pt })),
    customLevels: d.customLevels ? d.customLevels.map((lvl) => ({ ...lvl })) : undefined,
    visibility: d.visibility ? { ...d.visibility } : undefined,
  }));
}

function extractSyncedOrderPositionDrawings(drawings: DrawingObject[]): DrawingObject[] {
  if (!Array.isArray(drawings) || drawings.length === 0) return [];
  return cloneDrawings(drawings.filter(isSyncedOrderPositionDrawing)).map((d) => ({
    ...d,
    fromFilledOrder: true,
  }));
}

function pricesMatchClose(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= Math.max(1e-9, Math.abs(a) * 1e-7);
}

function dedupeSyncedOrderPositionDrawings(lists: DrawingObject[][]): DrawingObject[] {
  const out: DrawingObject[] = [];
  const seenIds = new Set<string>();
  const seenLinkedIds = new Set<string>();

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!isSyncedOrderPositionDrawing(raw)) continue;
      if (raw.id && seenIds.has(raw.id)) continue;
      if (raw.linkedPositionId && seenLinkedIds.has(raw.linkedPositionId)) continue;

      if (raw.points && raw.points.length >= 3) {
        const sym = raw.symbol.toUpperCase();
        const entry = raw.points[0].price;
        const tp = raw.points[1].price;
        const sl = raw.points[2].price;
        const isDup = out.some(
          (existing) =>
            existing.symbol.toUpperCase() === sym &&
            existing.tool === raw.tool &&
            existing.points.length >= 3 &&
            pricesMatchClose(existing.points[0].price, entry) &&
            pricesMatchClose(existing.points[1].price, tp) &&
            pricesMatchClose(existing.points[2].price, sl)
        );
        if (isDup) continue;
      }

      if (raw.id) seenIds.add(raw.id);
      if (raw.linkedPositionId) seenLinkedIds.add(raw.linkedPositionId);
      const cloned = cloneDrawings([raw])[0];
      cloned.fromFilledOrder = true;
      out.push(cloned);
    }
  }

  return out;
}

function replaceSyncedOrderPositionDrawingsInList(
  drawings: DrawingObject[],
  syncedPositionDrawings: DrawingObject[]
): DrawingObject[] {
  const manual = Array.isArray(drawings)
    ? drawings.filter((d) => !isSyncedOrderPositionDrawing(d))
    : [];
  if (syncedPositionDrawings.length === 0) return manual;
  return [
    ...manual,
    ...cloneDrawings(syncedPositionDrawings).map((d) => ({ ...d, fromFilledOrder: true })),
  ];
}

function haveSyncedOrderPositionDrawingsChanged(
  prev: DrawingObject[],
  next: DrawingObject[]
): boolean {
  const prevSynced = prev.filter(isSyncedOrderPositionDrawing);
  const nextSynced = next.filter(isSyncedOrderPositionDrawing);
  if (prevSynced.length !== nextSynced.length) return true;
  if (prevSynced.length === 0) return false;
  return JSON.stringify(prevSynced) !== JSON.stringify(nextSynced);
}

function createDefaultSavedLayout(seed?: {
  layout?: LayoutMode;
  syncCrosshair?: boolean;
  activePaneId?: string;
  panes?: ChartPaneConfig[];
  drawings?: DrawingObject[];
}): SavedChartLayout {
  const now = Date.now();
  const panes = seed?.panes && seed.panes.length > 0 ? clonePanes(seed.panes) : clonePanes(DEFAULT_PANES);
  const activePaneId =
    seed?.activePaneId && panes.some((p) => p.id === seed.activePaneId)
      ? seed.activePaneId
      : panes[0].id;
  return {
    id: 'layout-default',
    name: 'Unnamed',
    starred: true,
    shared: false,
    layout: seed?.layout ?? '1',
    syncCrosshair: seed?.syncCrosshair ?? true,
    activePaneId,
    panes,
    drawings: seed?.drawings ? cloneDrawings(seed.drawings) : [],
    updatedAt: now,
    lastUsedAt: now,
  };
}

function withLayoutSync(state: TradeStore, patch: Partial<TradeStore>): Partial<TradeStore> {
  const nextLayout = patch.layout ?? state.layout;
  const nextSyncCrosshair = patch.syncCrosshair ?? state.syncCrosshair;
  const nextActivePaneId = patch.activePaneId ?? state.activePaneId;
  const nextPanes = patch.panes ?? state.panes;
  const nextDrawings = patch.drawings ?? state.drawings;
  const orderPosChanged =
    patch.drawings !== undefined &&
    haveSyncedOrderPositionDrawingsChanged(state.drawings, patch.drawings);
  const nextSyncedPos = orderPosChanged
    ? extractSyncedOrderPositionDrawings(patch.drawings!)
    : null;
  const posMeta = orderPosChanged
    ? { positionDrawingsUpdatedAt: nextPositionDrawingsUpdatedAt(state.positionDrawingsUpdatedAt) }
    : {};

  if (state.layoutAutosave) {
    const now = Date.now();
    return {
      ...patch,
      ...posMeta,
      layoutHasUnsavedChanges: false,
      savedLayouts: state.savedLayouts.map((entry) => {
        if (entry.id === state.activeLayoutId) {
          return {
            ...entry,
            layout: nextLayout,
            syncCrosshair: nextSyncCrosshair,
            activePaneId: nextActivePaneId,
            panes: clonePanes(nextPanes),
            drawings: cloneDrawings(nextDrawings),
            updatedAt: now,
          };
        }
        if (orderPosChanged && nextSyncedPos) {
          return {
            ...entry,
            drawings: replaceSyncedOrderPositionDrawingsInList(entry.drawings, nextSyncedPos),
          };
        }
        return entry;
      }),
    };
  }

  return {
    ...patch,
    ...posMeta,
    layoutHasUnsavedChanges: true,
    ...(orderPosChanged && nextSyncedPos
      ? {
          savedLayouts: state.savedLayouts.map((entry) => ({
            ...entry,
            drawings: replaceSyncedOrderPositionDrawingsInList(entry.drawings, nextSyncedPos),
          })),
        }
      : {}),
  };
}

function parseWatchlistText(rawText: string): WatchlistItem[] {
  const items: WatchlistItem[] = [];
  const seen = new Set<string>();
  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('###')) {
      const title = trimmed.slice(3).trim() || 'Section';
      items.push({
        type: 'section',
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        collapsed: false,
      });
      continue;
    }
    const tokens = trimmed.split(/[,;\t]+/);
    for (const token of tokens) {
      let cleaned = token.trim().toUpperCase();
      if (!cleaned) continue;
      if (cleaned.startsWith('###')) {
        items.push({
          type: 'section',
          id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleaned.slice(3).trim() || 'Section',
          collapsed: false,
        });
        continue;
      }
      cleaned = resolveUserSymbolInput(token);
      if (!cleaned || cleaned === 'SYMBOL') continue;
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        items.push({ type: 'symbol', symbol: cleaned });
      }
    }
  }
  return items;
}

interface TradeStore {
  // UI & Theme
  theme: ThemeMode;
  timezone: ChartTimezone;
  layout: LayoutMode;
  syncCrosshair: boolean;
  rightPanelTab: RightPanelTab;
  alertsPanelTab: AlertsPanelTab;
  rightSidebarWidth: number;
  rightPanelUpdatedAt: number;
  bottomPanelOpen: boolean;
  bottomPanelTab: BottomPanelTab;
  bottomPanelHeight: number;
  strategyTestingPeriod: StrategyTestingPeriod;
  showBuySellButtons: boolean;
  showChartOrders: boolean;
  isDemoMode: boolean;

  // Modals (transient)
  symbolSearchOpen: boolean;
  symbolSearchMode: SymbolSearchMode;
  indicatorsModalOpen: boolean;
  alertModalOpen: boolean;
  alertModalDefaultPrice: number | null;
  alertModalDefaults: {
    symbol?: string;
    interval?: Interval;
    sourceDrawingId?: string;
    sourceDrawingTool?: Exclude<DrawingTool, 'cursor'>;
    sourcePaneId?: string;
    sourceIndicatorId?: string;
  } | null;
  editingAlertId: string | null;
  autoTradeModalOpen: boolean;
  autoTradeModalDefaults: AutoTradeModalDefaults | null;
  editingAutoTradeBotId: string | null;
  autoTradeBots: StrategyAutoTradeBot[];
  autoTradeLogs: AutoTradeLogEntry[];
  watchlistManagerOpen: boolean;
  layoutManagerOpen: boolean;
  apiSettingsModalOpen: boolean;
  orderSettingsModalOpen: boolean;
  editingIndicator: { paneId: string; indicatorId: string } | null;
  editingDrawingId: string | null;
  editingDrawingInitialTab: DrawingSettingsTabId | null;

  // Saved chart layouts
  savedLayouts: SavedChartLayout[];
  activeLayoutId: string;
  layoutAutosave: boolean;
  layoutHasUnsavedChanges: boolean;
  layoutLoadVersion: number;

  // Chart panes
  activePaneId: string;
  panes: ChartPaneConfig[];

  // Drawing tools
  activeTool: DrawingTool;
  magnetMode: boolean;
  magnetStrength: MagnetStrength;
  stayInDrawingMode: boolean;
  lockDrawings: boolean;
  hideDrawings: boolean;
  favoriteTools: FavoriteDrawingTool[];
  showFavoritesToolbar: boolean;
  showFtmoEvents: boolean;
  favoritesToolbarPos: { x: number; y: number };
  customColors: string[];
  drawingTemplates: DrawingTemplate[];
  drawingToolDefaults: Partial<Record<FavoriteDrawingTool, DrawingToolStyleDefaults>>;
  drawingToolbarPos: { x: number; y: number } | null;
  drawings: DrawingObject[];
  positionDrawingsUpdatedAt: number;
  selectedDrawingId: string | null;
  undoStack: DrawingObject[][];
  redoStack: DrawingObject[][];

  // Multi-watchlist & market data
  watchlists: WatchlistList[];
  activeWatchlistId: string;
  showWatchlistChg: boolean;
  watchlistSort: WatchlistSortKey;
  watchlistSortDir: 'asc' | 'desc';
  watchlistsUpdatedAt: number;
  tickers: Record<string, TickerData>;

  // Alerts
  alerts: PriceAlert[];
  alertLogs: AlertLogEntry[];
  alertSort: AlertSortKey;
  alertLogSort: AlertLogSortKey;
  alertStatusFilter: AlertStatusFilter;
  alertCurrentSymbolOnly: boolean;
  alertNotificationDefaults: AlertNotificationsConfig;
  alertsUpdatedAt: number;
  highlightedAlertLogIds: string[];
  alertPopups: AlertPopupItem[];
  notifications: AlertNotification[];
  telegramConfig: TelegramConfig;

  // Indicators & Pine Script
  favoriteIndicators: string[];
  pineScripts: PineScriptItem[];
  indicatorsUpdatedAt: number;
  activePineScriptId: string | null;
  pineDraftName: string;
  pineDraftCode: string;

  // Paper, Binance & MT5 Trading
  isAdminSession: boolean;
  tradingBroker: TradingBroker;
  positionOrderSettings: PositionOrderSettings;
  binanceConfig: BinanceConfigStatus | null;
  binanceAccount: BinanceAccountSnapshot | null;
  binanceLoading: boolean;
  binanceError: string | null;
  binanceRateLimitedUntil: number | null;
  mt5TradingEnabled: boolean;
  mt5Account: Mt5AccountSnapshot | null;
  mt5Loading: boolean;
  mt5Error: string | null;
  balance: number;
  realizedPnl: number;
  positions: PaperPosition[];
  openOrders: PaperOrder[];
  orderHistory: PaperTradeHistory[];
  paperTradingUpdatedAt: number;

  // Actions
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setTimezone: (timezone: ChartTimezone) => void;
  setLayout: (layout: LayoutMode) => void;
  setSyncCrosshair: (sync: boolean) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  setAlertsPanelTab: (tab: AlertsPanelTab) => void;
  setRightSidebarWidth: (width: number) => void;
  setBottomPanelOpen: (open: boolean) => void;
  setBottomPanelTab: (tab: BottomPanelTab) => void;
  setBottomPanelHeight: (height: number) => void;
  setStrategyTestingPeriod: (period: StrategyTestingPeriod) => void;
  resetStrategyTestingPeriod: () => void;
  setShowBuySellButtons: (show: boolean) => void;
  setShowChartOrders: (show: boolean) => void;
  toggleShowChartOrders: () => void;
  setDemoMode: (isDemo: boolean) => void;

  setSymbolSearchOpen: (open: boolean, mode?: SymbolSearchMode) => void;
  setIndicatorsModalOpen: (open: boolean) => void;
  openAlertModal: (
    defaultPrice?: number | null,
    options?: {
      symbol?: string;
      interval?: Interval;
      sourceDrawingId?: string;
      sourceDrawingTool?: Exclude<DrawingTool, 'cursor'>;
      sourcePaneId?: string;
      sourceIndicatorId?: string;
    }
  ) => void;
  openEditAlertModal: (alertId: string) => void;
  closeAlertModal: () => void;
  openAutoTradeModal: (defaults?: AutoTradeModalDefaults) => void;
  openEditAutoTradeBotModal: (botId: string) => void;
  closeAutoTradeModal: () => void;
  addAutoTradeBot: (
    input: Omit<
      StrategyAutoTradeBot,
      | 'id'
      | 'consecutiveErrors'
      | 'totalExecutions'
      | 'createdAt'
      | 'updatedAt'
      | 'lastProcessedBarTime'
      | 'lastProcessedEventKey'
      | 'processedEventKeys'
    >
  ) => string;
  updateAutoTradeBot: (
    id: string,
    patch: Partial<StrategyAutoTradeBot>
  ) => void;
  toggleAutoTradeBot: (id: string) => void;
  deleteAutoTradeBot: (id: string) => void;
  recordAutoTradeLog: (entry: Omit<AutoTradeLogEntry, 'id'>) => void;
  clearAutoTradeLogs: () => void;
  setWatchlistManagerOpen: (open: boolean) => void;
  setLayoutManagerOpen: (open: boolean) => void;
  setApiSettingsModalOpen: (open: boolean) => void;
  setOrderSettingsModalOpen: (open: boolean) => void;
  setEditingIndicator: (payload: { paneId: string; indicatorId: string } | null) => void;
  setEditingDrawingId: (id: string | null, initialTab?: DrawingSettingsTabId | null) => void;

  // Saved chart layout actions
  setLayoutAutosave: (enabled: boolean) => void;
  saveCurrentLayout: (silent?: boolean) => void;
  selectSavedLayout: (id: string) => void;
  createSavedLayout: (name: string, options?: { copyCurrent?: boolean }) => string;
  duplicateSavedLayout: (id: string, newName: string) => string | null;
  renameSavedLayout: (id: string, name: string) => void;
  deleteSavedLayout: (id: string) => void;
  toggleStarSavedLayout: (id: string) => void;
  toggleShareSavedLayout: (id: string) => boolean;
  importSavedLayout: (payload: Partial<SavedChartLayout> & { name?: string }) => string | null;
  touchSavedLayout: (id: string) => void;
  syncSavedLayoutsFromStorage: (incomingLayouts: SavedChartLayout[]) => void;

  setActivePaneId: (id: string) => void;
  updatePane: (id: string, patch: Partial<ChartPaneConfig>) => void;
  updatePaneViewport: (
    id: string,
    patch: { autoScale?: boolean; viewport?: ChartViewportState | undefined }
  ) => void;
  flushPaneViewports: () => void;
  setActiveSymbol: (symbol: string) => void;
  setActiveInterval: (interval: Interval) => void;
  setActiveChartStyle: (style: ChartStyle) => void;
  addIndicator: (type: IndicatorType, paneId?: string) => void;
  updateIndicator: (paneId: string, indicatorId: string, patch: Partial<IndicatorConfig>) => void;
  removeIndicator: (paneId: string, indicatorId: string) => void;
  toggleIndicatorVisibility: (paneId: string, indicatorId: string) => void;
  duplicateIndicator: (paneId: string, indicatorId: string) => void;
  resetIndicatorSettings: (paneId: string, indicatorId: string) => void;
  clearPaneIndicators: (paneId: string) => void;

  toggleFavoriteIndicator: (key: string) => void;
  openPineEditor: (options?: { scriptId?: string | null; name?: string; code?: string }) => void;
  setPineDraft: (patch: { name?: string; code?: string; scriptId?: string | null }) => void;
  savePineScript: (name: string, code: string, existingId?: string | null) => PineScriptItem;
  deletePineScript: (id: string) => void;
  addPineIndicatorToChart: (
    payload: {
      scriptId?: string;
      name: string;
      code: string;
      overlay: boolean;
      inputs?: Record<string, number | boolean | string>;
    },
    paneId?: string
  ) => string;

  setActiveTool: (tool: DrawingTool) => void;
  toggleMagnetMode: () => void;
  setMagnetStrength: (strength: MagnetStrength) => void;
  toggleStayInDrawingMode: () => void;
  toggleLockDrawings: () => void;
  toggleHideDrawings: () => void;
  toggleFavoriteTool: (tool: FavoriteDrawingTool) => void;
  toggleShowFavoritesToolbar: () => void;
  toggleShowFtmoEvents: () => void;
  setFavoritesToolbarPos: (pos: { x: number; y: number }) => void;
  addCustomColor: (hex: string) => void;
  saveDrawingTemplate: (name: string, drawing: DrawingObject) => void;
  deleteDrawingTemplate: (id: string) => void;
  applyDrawingTemplate: (drawingId: string, template: DrawingTemplate) => void;
  saveDrawingToolDefaults: (tool: FavoriteDrawingTool, style: DrawingToolStyleDefaults) => void;
  resetDrawingToolDefaults: (tool: FavoriteDrawingTool) => void;
  syncDrawingToolDefaultsFromStorage: (
    incoming: Partial<Record<FavoriteDrawingTool, DrawingToolStyleDefaults>>
  ) => void;
  cloneDrawing: (id: string) => void;
  setDrawingToolbarPos: (pos: { x: number; y: number } | null) => void;
  addDrawing: (drawing: DrawingObject) => void;
  updateDrawing: (id: string, patch: Partial<DrawingObject>, recordUndo?: boolean) => void;
  deleteDrawing: (id: string) => void;
  clearDrawingsForSymbol: (symbol: string) => void;
  setSelectedDrawingId: (id: string | null) => void;
  undoDrawing: () => void;
  redoDrawing: () => void;

  // Multi-watchlist actions
  createWatchlist: (name: string, items?: WatchlistItem[]) => string;
  selectWatchlist: (id: string) => void;
  renameWatchlist: (id: string, name: string) => void;
  duplicateWatchlist: (id: string, newName: string) => string | null;
  deleteWatchlist: (id: string) => void;
  toggleStarWatchlist: (id: string) => void;
  clearWatchlist: (id: string) => void;
  addSectionToWatchlist: (listId: string, title?: string) => string;
  renameSection: (listId: string, sectionId: string, title: string) => void;
  toggleSectionCollapsed: (listId: string, sectionId: string) => void;
  removeSection: (listId: string, sectionId: string) => void;
  addToWatchlist: (symbol: string) => void;
  removeFromWatchlist: (symbol: string) => void;
  importSymbolsToWatchlist: (listId: string, rawText: string) => number;
  setShowWatchlistChg: (show: boolean) => void;
  setWatchlistSort: (key: WatchlistSortKey, dir?: 'asc' | 'desc') => void;
  reorderWatchlistItem: (
    listId: string,
    dragged: WatchlistDragKey,
    targetBefore: WatchlistDragKey | null
  ) => void;
  syncWatchlistsFromRemote: (
    incoming: Partial<WatchlistSyncData>,
    options?: { force?: boolean }
  ) => boolean;
  stepWatchlistSymbol: (direction: 'prev' | 'next') => void;
  upsertTickers: (updates: Partial<TickerData>[]) => void;

  addAlert: (alert: Omit<PriceAlert, 'id' | 'active' | 'createdAt'>) => void;
  updateAlert: (
    id: string,
    patch: Partial<Omit<PriceAlert, 'id' | 'createdAt'>>
  ) => void;
  toggleAlert: (id: string) => void;
  deleteAlert: (id: string) => void;
  restartAllAlerts: () => void;
  stopAllAlerts: () => void;
  removeInactiveAlerts: () => void;
  removeAllAlerts: () => void;
  markAllAlertLogsRead: () => void;
  deleteAlertLog: (id: string) => void;
  clearAlertLogs: () => void;
  setAlertSort: (sort: AlertSortKey) => void;
  setAlertLogSort: (sort: AlertLogSortKey) => void;
  setAlertStatusFilter: (filter: AlertStatusFilter) => void;
  setAlertCurrentSymbolOnly: (enabled: boolean) => void;
  setAlertNotificationDefaults: (patch: Partial<AlertNotificationsConfig>) => void;
  syncAlertsFromRemote: (
    incoming: Partial<AlertSyncData>,
    options?: { force?: boolean }
  ) => boolean;
  syncIndicatorsFromRemote: (
    incoming: Partial<IndicatorSyncData>,
    options?: { force?: boolean }
  ) => boolean;
  syncRightPanelFromRemote: (
    incoming: Partial<RightPanelSyncData>,
    options?: { force?: boolean }
  ) => boolean;
  syncPositionDrawingsFromRemote: (
    incoming: Partial<PositionDrawingSyncData>,
    options?: { force?: boolean }
  ) => boolean;
  syncPaperTradingFromRemote: (
    incoming: Partial<PaperTradingSyncData>,
    options?: { force?: boolean }
  ) => boolean;
  setTelegramConfig: (patch: Partial<TelegramConfig>) => void;
  evaluateIndicatorAlertsForCandles: (
    symbol: string,
    interval: Interval,
    candles: Candle[],
    isBarClose: boolean,
    precomputedPineByAlertId?: Map<string, PineEvalResult>
  ) => void;
  pushAlertPopup: (item: Omit<AlertPopupItem, 'id'>) => void;
  dismissAlertPopup: (id: string) => void;
  clearAlertPopups: () => void;
  pushNotification: (title: string, body: string, type?: AlertNotification['type']) => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;

  setAdminSession: (isAdmin: boolean) => void;
  setTradingBroker: (broker: TradingBroker) => void;
  setPositionOrderSettings: (patch: Partial<PositionOrderSettings>) => void;
  setMt5PositionOrderSettings: (patch: Partial<Mt5PositionOrderSettings>) => void;
  setBinanceConfig: (cfg: BinanceConfigStatus | null) => void;
  loadBinanceConfig: () => Promise<BinanceConfigStatus | null>;
  refreshBinanceAccount: (
    symbol?: string,
    options?: { includeTrades?: boolean; force?: boolean }
  ) => Promise<BinanceAccountSnapshot | null>;
  setMt5TradingEnabled: (enabled: boolean) => void;
  refreshMt5Account: (options?: {
    includeHistory?: boolean;
    days?: number;
    force?: boolean;
  }) => Promise<Mt5AccountSnapshot | null>;
  unlinkClosedMt5PositionDrawings: (symbol: string, activePositionKeys: string[]) => void;
  placeOrder: (params: {
    symbol: string;
    side: OrderSide;
    type: OrderType;
    qty: number;
    price: number;
    takeProfit?: number;
    stopLoss?: number;
    breakevenOnSl?: boolean;
    openBottomPanel?: boolean;
    skipOrderTelegram?: boolean;
  }) => void;
  closePosition: (positionId: string, exitPrice: number, reason?: PaperTradeHistory['reason']) => void;
  cancelOrder: (orderId: string) => void;
  updateOrderPrice: (orderId: string, newPrice: number) => void;
  updatePositionTpSl: (
    positionId: string,
    patch: {
      takeProfit?: number | null;
      stopLoss?: number | null;
      breakevenOnSl?: boolean;
      breakevenLimitPrice?: number | null;
    }
  ) => void;
  ensurePositionDrawing: (params: {
    linkedPositionId: string;
    symbol: string;
    side: OrderSide;
    entryPrice: number;
    takeProfit?: number;
    stopLoss?: number;
    entryTime?: number;
    stepSec?: number;
  }) => string;
  unlinkClosedBinancePositionDrawings: (
    symbol: string,
    binanceSymbol: string,
    activePositionKeys: string[]
  ) => void;
  resetPaperAccount: () => void;
  processPriceTick: (symbol: string, price: number, candle?: PriceTickCandleContext) => void;
  hydrateFromAccountSnapshot: (
    snapshot: Record<string, unknown>,
    options?: { respectUrlLayoutId?: boolean; preferredLayoutId?: string | null }
  ) => void;
  resetWorkspaceToDefaults: () => void;
}

export function extractPersistedTradeSnapshot(state: TradeStore): Record<string, unknown> {
  return {
    theme: state.theme,
    timezone: state.timezone,
    layout: state.layout,
    syncCrosshair: state.syncCrosshair,
    rightPanelTab: state.rightPanelTab,
    rightSidebarWidth: state.rightSidebarWidth,
    rightPanelUpdatedAt: state.rightPanelUpdatedAt,
    bottomPanelOpen: state.bottomPanelOpen,
    bottomPanelTab: state.bottomPanelTab,
    bottomPanelHeight: state.bottomPanelHeight,
    showBuySellButtons: state.showBuySellButtons,
    showChartOrders: state.showChartOrders,
    savedLayouts: state.savedLayouts,
    activeLayoutId: state.activeLayoutId,
    layoutAutosave: state.layoutAutosave,
    activePaneId: state.activePaneId,
    panes: state.panes,
    magnetMode: state.magnetMode,
    magnetStrength: state.magnetStrength,
    stayInDrawingMode: state.stayInDrawingMode,
    lockDrawings: state.lockDrawings,
    hideDrawings: state.hideDrawings,
    favoriteTools: state.favoriteTools,
    showFavoritesToolbar: state.showFavoritesToolbar,
    showFtmoEvents: state.showFtmoEvents,
    favoritesToolbarPos: state.favoritesToolbarPos,
    customColors: state.customColors,
    drawingTemplates: state.drawingTemplates,
    drawingToolDefaults: state.drawingToolDefaults,
    drawingToolbarPos: state.drawingToolbarPos,
    drawings: state.drawings,
    positionDrawingsUpdatedAt: state.positionDrawingsUpdatedAt,
    watchlists: state.watchlists,
    activeWatchlistId: state.activeWatchlistId,
    showWatchlistChg: state.showWatchlistChg,
    watchlistSort: state.watchlistSort,
    watchlistSortDir: state.watchlistSortDir,
    watchlistsUpdatedAt: state.watchlistsUpdatedAt,
    alerts: state.alerts,
    alertLogs: state.alertLogs,
    alertSort: state.alertSort,
    alertLogSort: state.alertLogSort,
    alertStatusFilter: state.alertStatusFilter,
    alertCurrentSymbolOnly: state.alertCurrentSymbolOnly,
    alertNotificationDefaults: state.alertNotificationDefaults,
    alertsUpdatedAt: state.alertsUpdatedAt,
    telegramConfig: state.telegramConfig,
    autoTradeBots: state.autoTradeBots,
    autoTradeLogs: state.autoTradeLogs,
    favoriteIndicators: state.favoriteIndicators,
    pineScripts: state.pineScripts,
    indicatorsUpdatedAt: state.indicatorsUpdatedAt,
    activePineScriptId: state.activePineScriptId,
    tradingBroker: state.tradingBroker,
    positionOrderSettings: state.positionOrderSettings,
    balance: state.balance,
    realizedPnl: state.realizedPnl,
    positions: state.positions,
    openOrders: state.openOrders,
    orderHistory: state.orderHistory,
    paperTradingUpdatedAt: state.paperTradingUpdatedAt,
  };
}

function normalizePersistedSnapshot(
  persisted: Record<string, unknown>,
  baseState: TradeStore,
  options: {
    respectUrlLayoutId: boolean;
    preferredLayoutId?: string | null;
    fromAccountSnapshot?: boolean;
  }
): TradeStore {
  const merged = { ...baseState, ...persisted } as TradeStore;

  if (merged.theme !== 'light' && merged.theme !== 'dark') {
    merged.theme = 'dark';
  }

  merged.rightPanelTab = normalizeRightPanelTab(persisted.rightPanelTab, 'watchlist');
  merged.rightSidebarWidth = normalizeRightSidebarWidth(persisted.rightSidebarWidth, 315);
  merged.rightPanelUpdatedAt =
    typeof persisted.rightPanelUpdatedAt === 'number' &&
    Number.isFinite(persisted.rightPanelUpdatedAt) &&
    persisted.rightPanelUpdatedAt >= 0
      ? persisted.rightPanelUpdatedAt
      : 0;

  if (!options.fromAccountSnapshot && typeof localStorage !== 'undefined') {
    try {
      const rawRightPanelSync = localStorage.getItem(RIGHT_PANEL_SYNC_STORAGE_KEY);
      if (rawRightPanelSync) {
        const packet = JSON.parse(rawRightPanelSync) as Partial<RightPanelSyncData>;
        if (
          packet &&
          typeof packet === 'object' &&
          isValidRightPanelTab(packet.rightPanelTab) &&
          typeof packet.rightPanelUpdatedAt === 'number' &&
          Number.isFinite(packet.rightPanelUpdatedAt) &&
          packet.rightPanelUpdatedAt > merged.rightPanelUpdatedAt
        ) {
          merged.rightPanelTab = packet.rightPanelTab;
          merged.rightSidebarWidth = normalizeRightSidebarWidth(
            packet.rightSidebarWidth,
            merged.rightSidebarWidth
          );
          merged.rightPanelUpdatedAt = packet.rightPanelUpdatedAt;
        }
      }
    } catch {
      // Ignore malformed right panel sync cache
    }
  }

  // Migrate legacy v1.0.0 watchlist: string[] -> watchlists: WatchlistList[]
  if (!Array.isArray(persisted.watchlists) || persisted.watchlists.length === 0) {
    const legacy = Array.isArray(persisted.watchlist)
      ? (persisted.watchlist as string[])
      : DEFAULT_WATCHLIST;
    const wl = createDefaultWatchlist(legacy.length > 0 ? legacy : DEFAULT_WATCHLIST);
    merged.watchlists = [wl];
    merged.activeWatchlistId = wl.id;
  } else {
    merged.watchlists = merged.watchlists.map((w) => ({
      ...w,
      starred: Boolean(w.starred),
    }));
    if (!merged.watchlists.some((w) => w.id === merged.activeWatchlistId)) {
      merged.activeWatchlistId = merged.watchlists[0].id;
    }
  }

  merged.watchlistsUpdatedAt =
    typeof persisted.watchlistsUpdatedAt === 'number' &&
    Number.isFinite(persisted.watchlistsUpdatedAt) &&
    persisted.watchlistsUpdatedAt >= 0
      ? persisted.watchlistsUpdatedAt
      : 0;

  if (!options.fromAccountSnapshot && typeof localStorage !== 'undefined') {
    try {
      const rawSync = localStorage.getItem(WATCHLIST_SYNC_STORAGE_KEY);
      if (rawSync) {
        const packet = JSON.parse(rawSync) as Partial<WatchlistSyncData>;
        if (
          packet &&
          Array.isArray(packet.watchlists) &&
          packet.watchlists.length > 0 &&
          typeof packet.watchlistsUpdatedAt === 'number' &&
          Number.isFinite(packet.watchlistsUpdatedAt) &&
          packet.watchlistsUpdatedAt > merged.watchlistsUpdatedAt
        ) {
          merged.watchlists = packet.watchlists.map((w) => ({
            ...w,
            starred: Boolean(w.starred),
          }));
          merged.activeWatchlistId =
            typeof packet.activeWatchlistId === 'string' &&
            packet.watchlists.some((w) => w.id === packet.activeWatchlistId)
              ? packet.activeWatchlistId
              : packet.watchlists.some((w) => w.id === merged.activeWatchlistId)
              ? merged.activeWatchlistId
              : packet.watchlists[0].id;
          if (typeof packet.showWatchlistChg === 'boolean') {
            merged.showWatchlistChg = packet.showWatchlistChg;
          }
          if (
            packet.watchlistSort === 'manual' ||
            packet.watchlistSort === 'symbol' ||
            packet.watchlistSort === 'price' ||
            packet.watchlistSort === 'changePercent'
          ) {
            merged.watchlistSort = packet.watchlistSort;
          }
          if (packet.watchlistSortDir === 'asc' || packet.watchlistSortDir === 'desc') {
            merged.watchlistSortDir = packet.watchlistSortDir;
          }
          merged.watchlistsUpdatedAt = packet.watchlistsUpdatedAt;
          if (Array.isArray(packet.customSymbols) && packet.customSymbols.length > 0) {
            mergePersistedCustomSymbols(packet.customSymbols);
          }
        }
      }
    } catch {
      // Ignore malformed watchlist sync cache
    }
  }

  // Migrate legacy single workspace -> savedLayouts: SavedChartLayout[]
  if (!Array.isArray(persisted.savedLayouts) || persisted.savedLayouts.length === 0) {
    const def = createDefaultSavedLayout({
      layout: merged.layout,
      syncCrosshair: merged.syncCrosshair,
      activePaneId: merged.activePaneId,
      panes: Array.isArray(merged.panes) ? merged.panes : DEFAULT_PANES,
      drawings: Array.isArray(merged.drawings) ? merged.drawings : [],
    });
    merged.savedLayouts = [def];
    merged.activeLayoutId = def.id;
  } else if (!merged.savedLayouts.some((l) => l.id === merged.activeLayoutId)) {
    merged.activeLayoutId = merged.savedLayouts[0].id;
  }

  merged.savedLayouts = merged.savedLayouts.map((l) => ({
    ...l,
    drawings: normalizeMt5CalendarDrawings(l.drawings ?? [], l.panes ?? []),
  }));

  const urlLayoutId = options.respectUrlLayoutId
    ? (options.preferredLayoutId ?? getLayoutIdFromUrl())
    : null;
  let panesNormalized = false;
  const matchedUrlTarget = urlLayoutId
    ? merged.savedLayouts.find((l) => l.id === urlLayoutId)
    : undefined;
  if (matchedUrlTarget) {
    const nextPanes = clonePanes(
      matchedUrlTarget.panes.length > 0 ? matchedUrlTarget.panes : DEFAULT_PANES
    );
    const nextActivePaneId = nextPanes.some((p) => p.id === matchedUrlTarget.activePaneId)
      ? matchedUrlTarget.activePaneId
      : nextPanes[0].id;
    merged.activeLayoutId = matchedUrlTarget.id;
    merged.layout = matchedUrlTarget.layout;
    merged.syncCrosshair = matchedUrlTarget.syncCrosshair;
    merged.panes = nextPanes;
    merged.activePaneId = nextActivePaneId;
    merged.drawings = cloneDrawings(matchedUrlTarget.drawings);
    panesNormalized = true;
  } else {
    const target = merged.savedLayouts.find((l) => l.id === merged.activeLayoutId) ?? merged.savedLayouts[0];
    if (target) {
      const sourcePanes =
        Array.isArray(persisted.panes) && persisted.panes.length > 0
          ? (persisted.panes as ChartPaneConfig[])
          : target.panes.length > 0
          ? target.panes
          : DEFAULT_PANES;
      const nextPanes = clonePanes(sourcePanes);
      const candidateActivePaneId =
        typeof persisted.activePaneId === 'string' ? persisted.activePaneId : target.activePaneId;
      const nextActivePaneId = nextPanes.some((p) => p.id === candidateActivePaneId)
        ? candidateActivePaneId
        : nextPanes[0].id;
      merged.activeLayoutId = target.id;
      merged.layout = persisted.layout ? merged.layout : target.layout;
      merged.syncCrosshair =
        typeof persisted.syncCrosshair === 'boolean'
          ? persisted.syncCrosshair
          : target.syncCrosshair;
      merged.panes = nextPanes;
      merged.activePaneId = nextActivePaneId;
      merged.drawings = Array.isArray(persisted.drawings)
        ? cloneDrawings(persisted.drawings as DrawingObject[])
        : cloneDrawings(target.drawings ?? []);
      panesNormalized = true;
    }
  }

  if (!panesNormalized && Array.isArray(merged.panes)) {
    merged.panes = clonePanes(merged.panes.length > 0 ? merged.panes : DEFAULT_PANES);
  }
  merged.panes = clonePanes(merged.panes);
  merged.drawings = normalizeMt5CalendarDrawings(merged.drawings ?? [], merged.panes ?? []);
  merged.positionDrawingsUpdatedAt =
    typeof persisted.positionDrawingsUpdatedAt === 'number' &&
    Number.isFinite(persisted.positionDrawingsUpdatedAt) &&
    persisted.positionDrawingsUpdatedAt >= 0
      ? persisted.positionDrawingsUpdatedAt
      : 0;

  let cachedPositionDrawings: DrawingObject[] | null = null;
  if (!options.fromAccountSnapshot && typeof localStorage !== 'undefined') {
    try {
      const rawPosSync = localStorage.getItem(POSITION_DRAWING_SYNC_STORAGE_KEY);
      if (rawPosSync) {
        const packet = JSON.parse(rawPosSync) as Partial<PositionDrawingSyncData>;
        if (
          packet &&
          typeof packet === 'object' &&
          Array.isArray(packet.positionDrawings) &&
          typeof packet.positionDrawingsUpdatedAt === 'number' &&
          Number.isFinite(packet.positionDrawingsUpdatedAt) &&
          packet.positionDrawingsUpdatedAt > merged.positionDrawingsUpdatedAt
        ) {
          cachedPositionDrawings = dedupeSyncedOrderPositionDrawings([packet.positionDrawings]);
          merged.positionDrawingsUpdatedAt = packet.positionDrawingsUpdatedAt;
        }
      }
    } catch {
      // Ignore malformed position drawing sync cache
    }
  }

  const canonicalSyncedOrderDrawings = cachedPositionDrawings
    ? cachedPositionDrawings
    : merged.positionDrawingsUpdatedAt > 0
    ? dedupeSyncedOrderPositionDrawings([merged.drawings ?? []])
    : dedupeSyncedOrderPositionDrawings([
        merged.drawings ?? [],
        ...merged.savedLayouts.map((l) => l.drawings ?? []),
      ]);

  merged.drawings = replaceSyncedOrderPositionDrawingsInList(
    merged.drawings ?? [],
    canonicalSyncedOrderDrawings
  );
  merged.savedLayouts = merged.savedLayouts.map((l) => ({
    ...l,
    drawings: replaceSyncedOrderPositionDrawingsInList(
      l.drawings ?? [],
      canonicalSyncedOrderDrawings
    ),
  }));

  merged.paperTradingUpdatedAt =
    typeof persisted.paperTradingUpdatedAt === 'number' &&
    Number.isFinite(persisted.paperTradingUpdatedAt) &&
    persisted.paperTradingUpdatedAt >= 0
      ? persisted.paperTradingUpdatedAt
      : 0;

  if (!options.fromAccountSnapshot && typeof localStorage !== 'undefined') {
    try {
      const rawPaperSync = localStorage.getItem(PAPER_TRADING_SYNC_STORAGE_KEY);
      if (rawPaperSync) {
        const packet = JSON.parse(rawPaperSync) as Partial<PaperTradingSyncData>;
        if (
          packet &&
          typeof packet === 'object' &&
          typeof packet.balance === 'number' &&
          Number.isFinite(packet.balance) &&
          typeof packet.realizedPnl === 'number' &&
          Number.isFinite(packet.realizedPnl) &&
          Array.isArray(packet.positions) &&
          Array.isArray(packet.openOrders) &&
          Array.isArray(packet.orderHistory) &&
          typeof packet.paperTradingUpdatedAt === 'number' &&
          Number.isFinite(packet.paperTradingUpdatedAt) &&
          packet.paperTradingUpdatedAt > merged.paperTradingUpdatedAt
        ) {
          merged.balance = packet.balance;
          merged.realizedPnl = packet.realizedPnl;
          merged.positions = packet.positions.map((p) => ({ ...p }));
          merged.openOrders = packet.openOrders.map((o) => ({ ...o }));
          merged.orderHistory = packet.orderHistory.slice(0, 200).map((h) => ({ ...h }));
          merged.paperTradingUpdatedAt = packet.paperTradingUpdatedAt;
        }
      }
    } catch {
      // Ignore malformed paper trading sync cache
    }
  }

  if (!merged.panes.some((p) => p.id === merged.activePaneId)) {
    merged.activePaneId = merged.panes[0].id;
  }

  if (typeof persisted.layoutAutosave !== 'boolean') {
    merged.layoutAutosave = true;
  }
  if (typeof persisted.showChartOrders !== 'boolean') {
    merged.showChartOrders = true;
  }
  merged.layoutHasUnsavedChanges = false;
  merged.layoutManagerOpen = false;
  merged.drawingToolDefaults =
    persisted.drawingToolDefaults &&
    typeof persisted.drawingToolDefaults === 'object' &&
    !Array.isArray(persisted.drawingToolDefaults)
      ? (persisted.drawingToolDefaults as TradeStore['drawingToolDefaults'])
      : {};
  merged.magnetStrength = persisted.magnetStrength === 'strong' ? 'strong' : 'weak';
  merged.timezone =
    typeof persisted.timezone === 'string' && persisted.timezone.trim().length > 0
      ? persisted.timezone
      : getDefaultTimezone();
  merged.alerts = Array.isArray(persisted.alerts) ? (persisted.alerts as PriceAlert[]) : [];
  merged.alertLogs = Array.isArray(persisted.alertLogs)
    ? (persisted.alertLogs as AlertLogEntry[]).slice(0, 200)
    : [];
  merged.alertSort = normalizeAlertSort(persisted.alertSort, 'created_desc');
  merged.alertLogSort = normalizeAlertLogSort(persisted.alertLogSort, 'date_desc');
  merged.alertStatusFilter = normalizeAlertStatusFilter(persisted.alertStatusFilter, 'all');
  merged.alertCurrentSymbolOnly = Boolean(persisted.alertCurrentSymbolOnly);
  merged.alertNotificationDefaults = normalizeAlertNotificationDefaults(
    persisted.alertNotificationDefaults,
    DEFAULT_ALERT_NOTIFICATION_DEFAULTS
  );
  merged.alertsUpdatedAt =
    typeof persisted.alertsUpdatedAt === 'number' &&
    Number.isFinite(persisted.alertsUpdatedAt) &&
    persisted.alertsUpdatedAt >= 0
      ? persisted.alertsUpdatedAt
      : 0;
  merged.telegramConfig = normalizeTelegramConfig(persisted.telegramConfig, {
    botToken: '',
    chatId: '',
    enabled: false,
    notifyOrders: true,
  });

  if (!options.fromAccountSnapshot && typeof localStorage !== 'undefined') {
    try {
      const rawAlertSync = localStorage.getItem(ALERT_SYNC_STORAGE_KEY);
      if (rawAlertSync) {
        const packet = JSON.parse(rawAlertSync) as Partial<AlertSyncData>;
        if (
          packet &&
          Array.isArray(packet.alerts) &&
          Array.isArray(packet.alertLogs) &&
          typeof packet.alertsUpdatedAt === 'number' &&
          Number.isFinite(packet.alertsUpdatedAt) &&
          packet.alertsUpdatedAt > merged.alertsUpdatedAt
        ) {
          merged.alerts = packet.alerts;
          merged.alertLogs = packet.alertLogs.slice(0, 200);
          if (packet.alertSort !== undefined) {
            merged.alertSort = normalizeAlertSort(packet.alertSort, merged.alertSort);
          }
          if (packet.alertLogSort !== undefined) {
            merged.alertLogSort = normalizeAlertLogSort(packet.alertLogSort, merged.alertLogSort);
          }
          if (packet.alertStatusFilter !== undefined) {
            merged.alertStatusFilter = normalizeAlertStatusFilter(
              packet.alertStatusFilter,
              merged.alertStatusFilter
            );
          }
          if (typeof packet.alertCurrentSymbolOnly === 'boolean') {
            merged.alertCurrentSymbolOnly = packet.alertCurrentSymbolOnly;
          }
          if (packet.alertNotificationDefaults !== undefined) {
            merged.alertNotificationDefaults = normalizeAlertNotificationDefaults(
              packet.alertNotificationDefaults,
              merged.alertNotificationDefaults
            );
          }
          merged.alertsUpdatedAt = packet.alertsUpdatedAt;
          if (packet.telegramConfig !== undefined) {
            merged.telegramConfig = normalizeTelegramConfig(
              packet.telegramConfig,
              merged.telegramConfig
            );
          }
        }
      }
    } catch {
      // Ignore malformed alert sync cache
    }
  }
  merged.alertsPanelTab = 'alerts';
  merged.editingAlertId = null;
  merged.alertModalDefaults = null;
  merged.autoTradeModalOpen = false;
  merged.autoTradeModalDefaults = null;
  merged.editingAutoTradeBotId = null;
  merged.autoTradeBots = Array.isArray(persisted.autoTradeBots)
    ? (persisted.autoTradeBots as StrategyAutoTradeBot[])
    : [];
  merged.autoTradeLogs = Array.isArray(persisted.autoTradeLogs)
    ? (persisted.autoTradeLogs as AutoTradeLogEntry[])
    : [];
  merged.highlightedAlertLogIds = [];
  merged.editingDrawingInitialTab = null;
  merged.tradingBroker =
    persisted.tradingBroker === 'binance' || persisted.tradingBroker === 'mt5'
      ? persisted.tradingBroker
      : 'paper';
  merged.positionOrderSettings =
    persisted.positionOrderSettings &&
    typeof persisted.positionOrderSettings === 'object' &&
    !Array.isArray(persisted.positionOrderSettings)
      ? (() => {
          const rawPos = persisted.positionOrderSettings as Partial<PositionOrderSettings>;
          const legacyWorking =
            rawPos.workingType === 'CONTRACT_PRICE' ? 'CONTRACT_PRICE' : 'MARK_PRICE';
          const slWorkingType =
            rawPos.slWorkingType === 'CONTRACT_PRICE' || rawPos.slWorkingType === 'MARK_PRICE'
              ? rawPos.slWorkingType
              : legacyWorking;
          const tpWorkingType =
            rawPos.tpWorkingType === 'CONTRACT_PRICE' || rawPos.tpWorkingType === 'MARK_PRICE'
              ? rawPos.tpWorkingType
              : DEFAULT_POSITION_ORDER_SETTINGS.tpWorkingType;
          return {
            ...DEFAULT_POSITION_ORDER_SETTINGS,
            ...rawPos,
            workingType: slWorkingType,
            tpWorkingType,
            slWorkingType,
            mt5:
              rawPos.mt5 && typeof rawPos.mt5 === 'object' && !Array.isArray(rawPos.mt5)
                ? normalizeMt5OrderSettings(rawPos.mt5)
                : normalizeMt5OrderSettings(rawPos),
          };
        })()
      : {
          ...DEFAULT_POSITION_ORDER_SETTINGS,
          mt5: { ...DEFAULT_MT5_POSITION_ORDER_SETTINGS },
        };
  merged.favoriteIndicators = normalizeFavoriteIndicators(
    persisted.favoriteIndicators,
    DEFAULT_FAVORITE_INDICATORS
  );
  merged.pineScripts = normalizePineScripts(persisted.pineScripts, createInitialPineScripts());
  merged.indicatorsUpdatedAt =
    typeof persisted.indicatorsUpdatedAt === 'number' &&
    Number.isFinite(persisted.indicatorsUpdatedAt) &&
    persisted.indicatorsUpdatedAt >= 0
      ? persisted.indicatorsUpdatedAt
      : 0;

  if (!options.fromAccountSnapshot && typeof localStorage !== 'undefined') {
    try {
      const rawIndicatorSync = localStorage.getItem(INDICATOR_SYNC_STORAGE_KEY);
      if (rawIndicatorSync) {
        const packet = JSON.parse(rawIndicatorSync) as Partial<IndicatorSyncData>;
        if (
          packet &&
          Array.isArray(packet.favoriteIndicators) &&
          typeof packet.indicatorsUpdatedAt === 'number' &&
          Number.isFinite(packet.indicatorsUpdatedAt) &&
          packet.indicatorsUpdatedAt > merged.indicatorsUpdatedAt
        ) {
          merged.favoriteIndicators = normalizeFavoriteIndicators(
            packet.favoriteIndicators,
            merged.favoriteIndicators
          );
          if (Array.isArray(packet.pineScripts)) {
            merged.pineScripts = normalizePineScripts(packet.pineScripts, merged.pineScripts);
          }
          merged.indicatorsUpdatedAt = packet.indicatorsUpdatedAt;
        }
      }
    } catch {
      // Ignore malformed indicator sync cache
    }
  }

  const activePine =
    merged.pineScripts.find((p) => p.id === merged.activePineScriptId) ?? merged.pineScripts[0];
  if (options.fromAccountSnapshot || typeof merged.pineDraftCode !== 'string' || !merged.pineDraftCode) {
    if (activePine) {
      merged.activePineScriptId = activePine.id;
      merged.pineDraftName = activePine.name;
      merged.pineDraftCode = activePine.code;
    } else {
      const tpl = PINE_TEMPLATES[0];
      merged.activePineScriptId = null;
      merged.pineDraftName = 'My Indicator';
      merged.pineDraftCode = tpl.code;
    }
  }

  return merged;
}

const lastPriceSeen = new Map<string, number>();

export const useTradeStore = create<TradeStore>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      timezone: getDefaultTimezone(),
      layout: '1',
      syncCrosshair: true,
      rightPanelTab: 'watchlist',
      alertsPanelTab: 'alerts',
      rightSidebarWidth: 315,
      rightPanelUpdatedAt: 0,
      bottomPanelOpen: false,
      bottomPanelTab: 'positions',
      bottomPanelHeight: 220,
      strategyTestingPeriod: { preset: 'available' },
      showBuySellButtons: true,
      showChartOrders: true,
      isDemoMode: false,

      symbolSearchOpen: false,
      symbolSearchMode: 'chart',
      indicatorsModalOpen: false,
      alertModalOpen: false,
      alertModalDefaultPrice: null,
      alertModalDefaults: null,
      editingAlertId: null,
      autoTradeModalOpen: false,
      autoTradeModalDefaults: null,
      editingAutoTradeBotId: null,
      autoTradeBots: [],
      autoTradeLogs: [],
      watchlistManagerOpen: false,
      layoutManagerOpen: false,
      apiSettingsModalOpen: false,
      orderSettingsModalOpen: false,
      editingIndicator: null,
      editingDrawingId: null,
      editingDrawingInitialTab: null,

      savedLayouts: [createDefaultSavedLayout()],
      activeLayoutId: 'layout-default',
      layoutAutosave: true,
      layoutHasUnsavedChanges: false,
      layoutLoadVersion: 0,

      activePaneId: 'pane-1',
      panes: DEFAULT_PANES,

      activeTool: 'cursor',
      magnetMode: false,
      magnetStrength: 'weak',
      stayInDrawingMode: false,
      lockDrawings: false,
      hideDrawings: false,
      favoriteTools: ['trendline', 'ray', 'hray'],
      showFavoritesToolbar: true,
      showFtmoEvents: true,
      favoritesToolbarPos: { x: 268, y: 74 },
      customColors: ['#FF00FF', '#206B50', '#6E2634'],
      drawingTemplates: [],
      drawingToolDefaults: {},
      drawingToolbarPos: null,
      drawings: [],
      positionDrawingsUpdatedAt: 0,
      selectedDrawingId: null,
      undoStack: [],
      redoStack: [],

      watchlists: [createDefaultWatchlist()],
      activeWatchlistId: 'wl-default',
      showWatchlistChg: true,
      watchlistSort: 'manual',
      watchlistSortDir: 'asc',
      watchlistsUpdatedAt: 0,
      tickers: {},

      alerts: [],
      alertLogs: [],
      alertSort: 'created_desc',
      alertLogSort: 'date_desc',
      alertStatusFilter: 'all',
      alertCurrentSymbolOnly: false,
      alertNotificationDefaults: { ...DEFAULT_ALERT_NOTIFICATION_DEFAULTS },
      alertsUpdatedAt: 0,
      highlightedAlertLogIds: [],
      alertPopups: [],
      notifications: [],
      telegramConfig: { botToken: '', chatId: '', enabled: false, notifyOrders: true },

      favoriteIndicators: DEFAULT_FAVORITE_INDICATORS,
      pineScripts: createInitialPineScripts(),
      indicatorsUpdatedAt: 0,
      activePineScriptId: 'pine-sample-ema-cross',
      pineDraftName: 'My EMA Cross Signals',
      pineDraftCode:
        (PINE_TEMPLATES.find((t) => t.id === 'ema-cross-signals') ?? PINE_TEMPLATES[0]).code,

      isAdminSession: false,
      tradingBroker: 'paper',
      positionOrderSettings: {
        ...DEFAULT_POSITION_ORDER_SETTINGS,
        mt5: { ...DEFAULT_MT5_POSITION_ORDER_SETTINGS },
      },
      binanceConfig: null,
      binanceAccount: null,
      binanceLoading: false,
      binanceError: null,
      binanceRateLimitedUntil: null,
      mt5TradingEnabled: isMt5TradingEnabled(),
      mt5Account: null,
      mt5Loading: false,
      mt5Error: null,
      balance: INITIAL_BALANCE,
      realizedPnl: 0,
      positions: [],
      openOrders: [],
      orderHistory: [],
      paperTradingUpdatedAt: 0,

      setTheme: (theme) => {
        document.documentElement.setAttribute('data-theme', theme);
        set({ theme });
      },
      toggleTheme: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        set({ theme: next });
      },
      setTimezone: (timezone) => set({ timezone }),
      setLayout: (layout) => set((s) => withLayoutSync(s, { layout })),
      setSyncCrosshair: (syncCrosshair) => set((s) => withLayoutSync(s, { syncCrosshair })),
      setRightPanelTab: (tab) =>
        set((s) => {
          const next = s.rightPanelTab === tab ? null : tab;
          if (next === s.rightPanelTab) {
            return s;
          }
          const updatedAt = nextRightPanelUpdatedAt(s.rightPanelUpdatedAt);
          if (next === 'alerts') {
            const unreadIds = s.alertLogs.filter((l) => !l.read).map((l) => l.id);
            if (unreadIds.length > 0) {
              return {
                rightPanelTab: 'alerts',
                rightPanelUpdatedAt: updatedAt,
                alertsPanelTab: 'log',
                highlightedAlertLogIds: unreadIds,
                alertLogs: s.alertLogs.map((l) => (l.read ? l : { ...l, read: true })),
                alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
              };
            }
            if (s.alertsPanelTab === 'log') {
              return {
                rightPanelTab: 'alerts',
                rightPanelUpdatedAt: updatedAt,
                highlightedAlertLogIds: [],
              };
            }
            return { rightPanelTab: 'alerts', rightPanelUpdatedAt: updatedAt };
          }
          return {
            rightPanelTab: next,
            rightPanelUpdatedAt: updatedAt,
            highlightedAlertLogIds: [],
          };
        }),
      setAlertsPanelTab: (tab) =>
        set((s) => {
          if (tab === 'log') {
            const unreadIds = s.alertLogs.filter((l) => !l.read).map((l) => l.id);
            return {
              alertsPanelTab: 'log',
              highlightedAlertLogIds:
                unreadIds.length > 0 ? unreadIds : s.highlightedAlertLogIds,
              alertLogs:
                unreadIds.length > 0
                  ? s.alertLogs.map((l) => (l.read ? l : { ...l, read: true }))
                  : s.alertLogs,
              ...(unreadIds.length > 0
                ? { alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt) }
                : {}),
            };
          }
          return {
            alertsPanelTab: 'alerts',
            highlightedAlertLogIds: [],
          };
        }),
      setRightSidebarWidth: (width) =>
        set((s) => {
          const next = normalizeRightSidebarWidth(width, s.rightSidebarWidth);
          if (next === s.rightSidebarWidth) {
            return s;
          }
          return {
            rightSidebarWidth: next,
            rightPanelUpdatedAt: nextRightPanelUpdatedAt(s.rightPanelUpdatedAt),
          };
        }),
      setBottomPanelOpen: (bottomPanelOpen) => set({ bottomPanelOpen }),
      setBottomPanelTab: (bottomPanelTab) =>
        set((s) => ({
          bottomPanelTab,
          bottomPanelOpen: true,
          bottomPanelHeight:
            bottomPanelTab === 'strategy' && s.bottomPanelHeight < 380
              ? 420
              : bottomPanelTab === 'pine' && s.bottomPanelHeight < 280
              ? 320
              : s.bottomPanelHeight,
        })),
      setBottomPanelHeight: (bottomPanelHeight) => {
        const maxH = Math.max(680, typeof window !== 'undefined' ? window.innerHeight - 100 : 720);
        set({ bottomPanelHeight: Math.max(140, Math.min(maxH, bottomPanelHeight)) });
      },
      setStrategyTestingPeriod: (strategyTestingPeriod) => set({ strategyTestingPeriod }),
      resetStrategyTestingPeriod: () => set({ strategyTestingPeriod: { preset: 'available' } }),
      setShowBuySellButtons: (showBuySellButtons) => set({ showBuySellButtons }),
      setShowChartOrders: (showChartOrders) => set({ showChartOrders }),
      toggleShowChartOrders: () => set((s) => ({ showChartOrders: !s.showChartOrders })),
      setDemoMode: (isDemoMode) => set({ isDemoMode }),

      setSymbolSearchOpen: (symbolSearchOpen, mode) =>
        set((s) => ({
          symbolSearchOpen,
          symbolSearchMode: symbolSearchOpen ? (mode ?? 'chart') : s.symbolSearchMode,
        })),
      setIndicatorsModalOpen: (indicatorsModalOpen) => set({ indicatorsModalOpen }),
      openAlertModal: (defaultPrice = null, options) =>
        set({
          alertModalOpen: true,
          editingAlertId: null,
          alertModalDefaultPrice: defaultPrice,
          alertModalDefaults: options ?? null,
        }),
      openEditAlertModal: (alertId) =>
        set({
          alertModalOpen: true,
          editingAlertId: alertId,
          alertModalDefaultPrice: null,
          alertModalDefaults: null,
        }),
      closeAlertModal: () =>
        set({
          alertModalOpen: false,
          editingAlertId: null,
          alertModalDefaultPrice: null,
          alertModalDefaults: null,
        }),
      setWatchlistManagerOpen: (watchlistManagerOpen) => set({ watchlistManagerOpen }),
      setLayoutManagerOpen: (layoutManagerOpen) => set({ layoutManagerOpen }),
      setApiSettingsModalOpen: (apiSettingsModalOpen) => set({ apiSettingsModalOpen }),
      setOrderSettingsModalOpen: (orderSettingsModalOpen) => set({ orderSettingsModalOpen }),
      setEditingIndicator: (editingIndicator) => set({ editingIndicator }),
      setEditingDrawingId: (editingDrawingId, initialTab = null) =>
        set({
          editingDrawingId,
          editingDrawingInitialTab: editingDrawingId ? initialTab : null,
        }),

      setLayoutAutosave: (enabled) => {
        set({ layoutAutosave: enabled });
        if (enabled && get().layoutHasUnsavedChanges) {
          get().saveCurrentLayout(true);
        }
      },
      saveCurrentLayout: (silent = false) => {
        const state = get();
        const now = Date.now();
        const activeEntry = state.savedLayouts.find((l) => l.id === state.activeLayoutId);
        if (!activeEntry) return;
        const livePanes = applyLivePaneViewportsToPanes(state.panes, captureAllPaneViewports());
        set({
          panes: livePanes,
          layoutHasUnsavedChanges: false,
          savedLayouts: state.savedLayouts.map((entry) =>
            entry.id === state.activeLayoutId
              ? {
                  ...entry,
                  layout: state.layout,
                  syncCrosshair: state.syncCrosshair,
                  activePaneId: state.activePaneId,
                  panes: clonePanes(livePanes),
                  drawings: cloneDrawings(state.drawings),
                  updatedAt: now,
                }
              : entry
          ),
        });
        if (!silent) {
          state.pushNotification('Layout saved', `"${activeEntry.name}" saved`, 'info');
        }
      },
      selectSavedLayout: (id) => {
        const state = get();
        const target = state.savedLayouts.find((l) => l.id === id);
        if (!target) return;
        const now = Date.now();
        const livePanes = applyLivePaneViewportsToPanes(state.panes, captureAllPaneViewports());
        if (id === state.activeLayoutId) {
          set({
            panes: state.layoutAutosave ? livePanes : state.panes,
            savedLayouts: state.savedLayouts.map((l) => {
              if (l.id !== id) return l;
              return state.layoutAutosave
                ? {
                    ...l,
                    panes: clonePanes(livePanes),
                    lastUsedAt: now,
                  }
                : { ...l, lastUsedAt: now };
            }),
          });
          return;
        }
        const nextLayouts = state.savedLayouts.map((entry) => {
          if (entry.id === state.activeLayoutId && state.layoutAutosave) {
            return {
              ...entry,
              layout: state.layout,
              syncCrosshair: state.syncCrosshair,
              activePaneId: state.activePaneId,
              panes: clonePanes(livePanes),
              drawings: cloneDrawings(state.drawings),
              updatedAt: now,
            };
          }
          if (entry.id === id) {
            return { ...entry, lastUsedAt: now };
          }
          return entry;
        });
        const currentSyncedPos = extractSyncedOrderPositionDrawings(state.drawings);
        const nextPanes = clonePanes(target.panes.length > 0 ? target.panes : DEFAULT_PANES);
        const nextActivePaneId = nextPanes.some((p) => p.id === target.activePaneId)
          ? target.activePaneId
          : nextPanes[0].id;
        set({
          savedLayouts: nextLayouts,
          activeLayoutId: target.id,
          layout: target.layout,
          syncCrosshair: target.syncCrosshair,
          activePaneId: nextActivePaneId,
          panes: nextPanes,
          drawings: replaceSyncedOrderPositionDrawingsInList(target.drawings, currentSyncedPos),
          selectedDrawingId: null,
          undoStack: [],
          redoStack: [],
          layoutHasUnsavedChanges: false,
          layoutLoadVersion: state.layoutLoadVersion + 1,
        });
      },
      createSavedLayout: (name, options) => {
        const state = get();
        const now = Date.now();
        const cleanName = name.trim() || 'New Layout';
        const copyCurrent = Boolean(options?.copyCurrent);
        const livePanes = applyLivePaneViewportsToPanes(state.panes, captureAllPaneViewports());
        const activePane = livePanes.find((p) => p.id === state.activePaneId) ?? livePanes[0];

        const savedBeforeCreate = state.layoutAutosave
          ? state.savedLayouts.map((entry) =>
              entry.id === state.activeLayoutId
                ? {
                    ...entry,
                    layout: state.layout,
                    syncCrosshair: state.syncCrosshair,
                    activePaneId: state.activePaneId,
                    panes: clonePanes(livePanes),
                    drawings: cloneDrawings(state.drawings),
                    updatedAt: now,
                  }
                : entry
            )
          : state.savedLayouts;

        const nextPanes = copyCurrent
          ? clonePanes(livePanes)
          : createFreshPanes(activePane.symbol, activePane.interval);
        const nextLayout: LayoutMode = copyCurrent ? state.layout : '1';
        const nextSyncCrosshair = copyCurrent ? state.syncCrosshair : true;
        const nextActivePaneId =
          copyCurrent && nextPanes.some((p) => p.id === state.activePaneId)
            ? state.activePaneId
            : nextPanes[0].id;

        const syncedOrderDrawings = extractSyncedOrderPositionDrawings(state.drawings);
        const newId = `layout-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const created: SavedChartLayout = {
          id: newId,
          name: cleanName,
          starred: false,
          shared: false,
          layout: nextLayout,
          syncCrosshair: nextSyncCrosshair,
          activePaneId: nextActivePaneId,
          panes: nextPanes,
          drawings: cloneDrawings(syncedOrderDrawings),
          updatedAt: now,
          lastUsedAt: now,
        };

        set({
          savedLayouts: [created, ...savedBeforeCreate],
          activeLayoutId: newId,
          layout: nextLayout,
          syncCrosshair: nextSyncCrosshair,
          activePaneId: nextActivePaneId,
          panes: clonePanes(nextPanes),
          drawings: cloneDrawings(syncedOrderDrawings),
          selectedDrawingId: null,
          undoStack: [],
          redoStack: [],
          layoutHasUnsavedChanges: false,
          layoutLoadVersion: state.layoutLoadVersion + 1,
        });
        return newId;
      },
      duplicateSavedLayout: (id, newName) => {
        const state = get();
        const src = state.savedLayouts.find((l) => l.id === id);
        if (!src) return null;
        const now = Date.now();
        const livePanes = applyLivePaneViewportsToPanes(state.panes, captureAllPaneViewports());
        const isSrcActive = id === state.activeLayoutId;
        const srcLayout = isSrcActive ? state.layout : src.layout;
        const srcSync = isSrcActive ? state.syncCrosshair : src.syncCrosshair;
        const srcPanes = clonePanes(isSrcActive ? livePanes : src.panes);
        const srcDrawings = cloneDrawings(isSrcActive ? state.drawings : src.drawings);
        const srcActivePaneId = isSrcActive ? state.activePaneId : src.activePaneId;
        const nextActivePaneId = srcPanes.some((p) => p.id === srcActivePaneId)
          ? srcActivePaneId
          : srcPanes[0].id;

        const savedBeforeCopy = state.layoutAutosave
          ? state.savedLayouts.map((entry) =>
              entry.id === state.activeLayoutId
                ? {
                    ...entry,
                    layout: state.layout,
                    syncCrosshair: state.syncCrosshair,
                    activePaneId: state.activePaneId,
                    panes: clonePanes(livePanes),
                    drawings: cloneDrawings(state.drawings),
                    updatedAt: now,
                  }
                : entry
            )
          : state.savedLayouts;

        const newId = `layout-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const copy: SavedChartLayout = {
          id: newId,
          name: newName.trim() || `${src.name} Copy`,
          starred: false,
          shared: false,
          layout: srcLayout,
          syncCrosshair: srcSync,
          activePaneId: nextActivePaneId,
          panes: srcPanes,
          drawings: srcDrawings,
          updatedAt: now,
          lastUsedAt: now,
        };

        set({
          savedLayouts: [copy, ...savedBeforeCopy],
          activeLayoutId: newId,
          layout: srcLayout,
          syncCrosshair: srcSync,
          activePaneId: nextActivePaneId,
          panes: clonePanes(srcPanes),
          drawings: cloneDrawings(srcDrawings),
          selectedDrawingId: null,
          undoStack: [],
          redoStack: [],
          layoutHasUnsavedChanges: false,
          layoutLoadVersion: state.layoutLoadVersion + 1,
        });
        return newId;
      },
      renameSavedLayout: (id, name) => {
        const clean = name.trim();
        if (!clean) return;
        const now = Date.now();
        set((s) => ({
          savedLayouts: s.savedLayouts.map((l) =>
            l.id === id ? { ...l, name: clean, updatedAt: now } : l
          ),
        }));
      },
      touchSavedLayout: (id) => {
        const now = Date.now();
        set((s) => ({
          savedLayouts: s.savedLayouts.map((l) =>
            l.id === id ? { ...l, lastUsedAt: now } : l
          ),
        }));
      },
      syncSavedLayoutsFromStorage: (incomingLayouts) => {
        if (!Array.isArray(incomingLayouts) || incomingLayouts.length === 0) return;
        const state = get();
        const currentSyncedPos = extractSyncedOrderPositionDrawings(state.drawings);
        const localActive = state.savedLayouts.find((l) => l.id === state.activeLayoutId);
        let hasActive = false;

        const nextSavedLayouts = incomingLayouts.map((incoming) => {
          if (incoming.id === state.activeLayoutId && localActive) {
            hasActive = true;
            return {
              ...localActive,
              name: incoming.name,
              starred: incoming.starred,
              shared: incoming.shared,
              drawings: replaceSyncedOrderPositionDrawingsInList(
                localActive.drawings,
                currentSyncedPos
              ),
            };
          }
          const incomingDrawings = Array.isArray(incoming.drawings)
            ? cloneDrawings(incoming.drawings)
            : [];
          return {
            ...incoming,
            panes: Array.isArray(incoming.panes) ? clonePanes(incoming.panes) : clonePanes(DEFAULT_PANES),
            drawings: replaceSyncedOrderPositionDrawingsInList(incomingDrawings, currentSyncedPos),
          };
        });

        if (!hasActive && localActive) {
          nextSavedLayouts.push({
            ...localActive,
            drawings: replaceSyncedOrderPositionDrawingsInList(
              localActive.drawings,
              currentSyncedPos
            ),
          });
        }

        if (JSON.stringify(nextSavedLayouts) === JSON.stringify(state.savedLayouts)) {
          return;
        }

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({ savedLayouts: nextSavedLayouts });
          });
        } finally {
          suppressPersistWrite = false;
        }
      },
      deleteSavedLayout: (id) => {
        const state = get();
        if (state.savedLayouts.length <= 1) return;
        const remaining = state.savedLayouts.filter((l) => l.id !== id);
        if (remaining.length === state.savedLayouts.length) return;
        if (id !== state.activeLayoutId) {
          set({ savedLayouts: remaining });
          return;
        }
        const currentSyncedPos = extractSyncedOrderPositionDrawings(state.drawings);
        const nextTarget = [...remaining].sort((a, b) => b.lastUsedAt - a.lastUsedAt)[0];
        const nextPanes = clonePanes(nextTarget.panes.length > 0 ? nextTarget.panes : DEFAULT_PANES);
        const nextActivePaneId = nextPanes.some((p) => p.id === nextTarget.activePaneId)
          ? nextTarget.activePaneId
          : nextPanes[0].id;
        set({
          savedLayouts: remaining.map((l) =>
            l.id === nextTarget.id ? { ...l, lastUsedAt: Date.now() } : l
          ),
          activeLayoutId: nextTarget.id,
          layout: nextTarget.layout,
          syncCrosshair: nextTarget.syncCrosshair,
          activePaneId: nextActivePaneId,
          panes: nextPanes,
          drawings: replaceSyncedOrderPositionDrawingsInList(nextTarget.drawings, currentSyncedPos),
          selectedDrawingId: null,
          undoStack: [],
          redoStack: [],
          layoutHasUnsavedChanges: false,
          layoutLoadVersion: state.layoutLoadVersion + 1,
        });
      },
      toggleStarSavedLayout: (id) =>
        set((s) => ({
          savedLayouts: s.savedLayouts.map((l) =>
            l.id === id ? { ...l, starred: !l.starred } : l
          ),
        })),
      toggleShareSavedLayout: (id) => {
        let nextVal = false;
        set((s) => ({
          savedLayouts: s.savedLayouts.map((l) => {
            if (l.id !== id) return l;
            nextVal = !l.shared;
            return { ...l, shared: nextVal, updatedAt: Date.now() };
          }),
        }));
        return nextVal;
      },
      importSavedLayout: (payload) => {
        if (!payload || !Array.isArray(payload.panes) || payload.panes.length === 0) {
          return null;
        }
        const state = get();
        const now = Date.now();
        const validModes: LayoutMode[] = ['1', '2v', '2h', '2x2'];
        const nextLayout: LayoutMode =
          payload.layout && validModes.includes(payload.layout) ? payload.layout : '1';
        const nextSyncCrosshair =
          typeof payload.syncCrosshair === 'boolean' ? payload.syncCrosshair : true;
        const normalizedPanes: ChartPaneConfig[] = payload.panes.map((p, idx) => ({
          id: p.id || `pane-${idx + 1}`,
          symbol: (p.symbol || 'BTCUSDT').toUpperCase(),
          interval: p.interval || '15m',
          style: p.style || 'candles',
          indicators: Array.isArray(p.indicators)
            ? p.indicators.map((ind) => ({
                ...ind,
                params: ind.params ? { ...ind.params } : {},
              }))
            : [],
          logScale: Boolean(p.logScale),
          percentScale: Boolean(p.percentScale),
          autoScale: typeof p.autoScale === 'boolean' ? p.autoScale : true,
          invertScale: Boolean(p.invertScale),
          mainPaneMaximized: Boolean(p.mainPaneMaximized),
          viewport: cloneViewportState(p.viewport),
          viewportByKey: cloneViewportMap(p.viewportByKey),
        }));
        const nextActivePaneId =
          payload.activePaneId && normalizedPanes.some((p) => p.id === payload.activePaneId)
            ? payload.activePaneId
            : normalizedPanes[0].id;
        const currentSyncedPos = extractSyncedOrderPositionDrawings(state.drawings);
        const rawNextDrawings = Array.isArray(payload.drawings) ? cloneDrawings(payload.drawings) : [];
        const mergedSyncedPos = dedupeSyncedOrderPositionDrawings([
          currentSyncedPos,
          rawNextDrawings,
        ]);
        const importedPosChanged =
          JSON.stringify(currentSyncedPos) !== JSON.stringify(mergedSyncedPos);
        const nextDrawings = replaceSyncedOrderPositionDrawingsInList(
          rawNextDrawings,
          mergedSyncedPos
        );
        const newId = `layout-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const cleanName = (payload.name || 'Imported Layout').trim() || 'Imported Layout';

        const livePanes = applyLivePaneViewportsToPanes(state.panes, captureAllPaneViewports());
        const savedBeforeImport = (state.layoutAutosave
          ? state.savedLayouts.map((entry) =>
              entry.id === state.activeLayoutId
                ? {
                    ...entry,
                    layout: state.layout,
                    syncCrosshair: state.syncCrosshair,
                    activePaneId: state.activePaneId,
                    panes: clonePanes(livePanes),
                    drawings: cloneDrawings(state.drawings),
                    updatedAt: now,
                  }
                : entry
            )
          : state.savedLayouts
        ).map((entry) =>
          importedPosChanged
            ? {
                ...entry,
                drawings: replaceSyncedOrderPositionDrawingsInList(
                  entry.drawings,
                  mergedSyncedPos
                ),
              }
            : entry
        );

        const imported: SavedChartLayout = {
          id: newId,
          name: cleanName,
          starred: false,
          shared: false,
          layout: nextLayout,
          syncCrosshair: nextSyncCrosshair,
          activePaneId: nextActivePaneId,
          panes: normalizedPanes,
          drawings: nextDrawings,
          updatedAt: now,
          lastUsedAt: now,
        };

        set({
          savedLayouts: [imported, ...savedBeforeImport],
          activeLayoutId: newId,
          layout: nextLayout,
          syncCrosshair: nextSyncCrosshair,
          activePaneId: nextActivePaneId,
          panes: clonePanes(normalizedPanes),
          drawings: cloneDrawings(nextDrawings),
          ...(importedPosChanged
            ? {
                positionDrawingsUpdatedAt: nextPositionDrawingsUpdatedAt(
                  state.positionDrawingsUpdatedAt
                ),
              }
            : {}),
          selectedDrawingId: null,
          undoStack: [],
          redoStack: [],
          layoutHasUnsavedChanges: false,
          layoutLoadVersion: state.layoutLoadVersion + 1,
        });
        return newId;
      },

      setActivePaneId: (activePaneId) => set((s) => withLayoutSync(s, { activePaneId })),
      updatePane: (id, patch) =>
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          })
        ),
      updatePaneViewport: (id, patch) =>
        set((s) => {
          const existing = s.panes.find((p) => p.id === id);
          if (!existing) return s;
          const nextAutoScale =
            typeof patch.autoScale === 'boolean' ? patch.autoScale : existing.autoScale;
          const rawNextViewport =
            'viewport' in patch ? cloneViewportState(patch.viewport) : existing.viewport;
          const nextViewport = rawNextViewport
            ? cloneViewportState({
                ...rawNextViewport,
                symbol: existing.symbol.toUpperCase(),
                interval: existing.interval,
                autoScale: nextAutoScale,
              })
            : undefined;
          const key = makeViewportKey(existing.symbol, existing.interval);
          const existingMapEntry = existing.viewportByKey?.[key];
          if (
            existing.autoScale === nextAutoScale &&
            areViewportsEqual(existing.viewport, nextViewport) &&
            (!nextViewport || (existingMapEntry && areViewportsEqual(existingMapEntry, nextViewport)))
          ) {
            return s;
          }
          const now = Date.now();
          const stampedViewport = nextViewport ? { ...nextViewport, updatedAt: now } : undefined;
          const nextMap = upsertPaneViewportMap(
            existing.viewportByKey,
            existing.symbol,
            existing.interval,
            stampedViewport,
            nextAutoScale
          );
          const nextPanes = s.panes.map((p) =>
            p.id === id
              ? {
                  ...p,
                  autoScale: nextAutoScale,
                  viewport: stampedViewport,
                  viewportByKey: nextMap,
                }
              : p
          );
          if (s.layoutAutosave) {
            return withLayoutSync(s, { panes: nextPanes });
          }
          return { panes: nextPanes };
        }),
      flushPaneViewports: () => {
        const snapshots = captureAllPaneViewports();
        if (Object.keys(snapshots).length === 0) return;
        const state = get();
        const nextPanes = applyLivePaneViewportsToPanes(state.panes, snapshots);
        const changed = nextPanes.some((p, i) => p !== state.panes[i]);
        if (!changed) return;
        if (state.layoutAutosave) {
          set(withLayoutSync(state, { panes: nextPanes }));
        } else {
          set({ panes: nextPanes });
        }
      },
      setActiveSymbol: (symbol) => {
        const upper = symbol.toUpperCase();
        const liveSnapshots = captureAllPaneViewports();
        set((s) => {
          const livePanes = applyLivePaneViewportsToPanes(s.panes, liveSnapshots);
          const active = livePanes.find((p) => p.id === s.activePaneId);
          if (!active || active.symbol === upper) {
            return s;
          }
          const resolved = resolveNextPaneViewportForSwitch(active, upper, active.interval);
          return withLayoutSync(s, {
            panes: livePanes.map((p) =>
              p.id === s.activePaneId
                ? {
                    ...p,
                    symbol: upper,
                    autoScale: resolved.autoScale,
                    viewport: resolved.viewport,
                    viewportByKey: resolved.viewportByKey,
                  }
                : p
            ),
            selectedDrawingId: null,
          });
        });
      },
      setActiveInterval: (interval) => {
        const liveSnapshots = captureAllPaneViewports();
        set((s) => {
          const livePanes = applyLivePaneViewportsToPanes(s.panes, liveSnapshots);
          const active = livePanes.find((p) => p.id === s.activePaneId);
          if (!active || active.interval === interval) {
            return s;
          }
          const resolved = resolveNextPaneViewportForSwitch(active, active.symbol, interval);
          return withLayoutSync(s, {
            panes: livePanes.map((p) =>
              p.id === s.activePaneId
                ? {
                    ...p,
                    interval,
                    autoScale: resolved.autoScale,
                    viewport: resolved.viewport,
                    viewportByKey: resolved.viewportByKey,
                  }
                : p
            ),
          });
        });
      },
      setActiveChartStyle: (style) => {
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => (p.id === s.activePaneId ? { ...p, style } : p)),
          })
        );
      },
      addIndicator: (type, paneId) => {
        const targetId = paneId ?? get().activePaneId;
        const cfg = createIndicatorConfig(type);
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => {
              if (p.id !== targetId) return p;
              if (type === 'VOLUME' && p.indicators.some((i) => i.type === 'VOLUME')) {
                return p;
              }
              return {
                ...p,
                indicators: [...p.indicators, cfg],
                ...(isOscillatorIndicator(cfg) ? { mainPaneMaximized: false } : {}),
              };
            }),
          })
        );
      },
      updateIndicator: (paneId, indicatorId, patch) =>
        set((s) => {
          let updatedInd: IndicatorConfig | null = null;
          const nextPanes = s.panes.map((p) => {
            if (p.id !== paneId) return p;
            let becameVisibleOscillator = false;
            const nextIndicators = p.indicators.map((i) => {
              if (i.id !== indicatorId) return i;
              const nextInd = { ...i, ...patch };
              updatedInd = nextInd;
              if (
                !(i.visible && isOscillatorIndicator(i)) &&
                nextInd.visible &&
                isOscillatorIndicator(nextInd)
              ) {
                becameVisibleOscillator = true;
              }
              return nextInd;
            });
            const shouldUnmaximize = becameVisibleOscillator || !hasVisibleOscillator(nextIndicators);
            return {
              ...p,
              indicators: nextIndicators,
              ...(shouldUnmaximize ? { mainPaneMaximized: false } : {}),
            };
          });
          const nextBots = updatedInd
            ? s.autoTradeBots.map((b) =>
                b.indicatorId === indicatorId
                  ? { ...b, indicatorSnapshot: cloneIndicatorSnapshot(updatedInd!) }
                  : b
              )
            : s.autoTradeBots;
          return withLayoutSync(s, {
            panes: nextPanes,
            ...(updatedInd && nextBots.some((b, idx) => b !== s.autoTradeBots[idx])
              ? { autoTradeBots: nextBots }
              : {}),
          });
        }),
      removeIndicator: (paneId, indicatorId) =>
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => {
              if (p.id !== paneId) return p;
              const nextIndicators = p.indicators.filter((i) => i.id !== indicatorId);
              return {
                ...p,
                indicators: nextIndicators,
                ...(!hasVisibleOscillator(nextIndicators) ? { mainPaneMaximized: false } : {}),
              };
            }),
          })
        ),
      toggleIndicatorVisibility: (paneId, indicatorId) =>
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => {
              if (p.id !== paneId) return p;
              const target = p.indicators.find((i) => i.id === indicatorId);
              const nextIndicators = p.indicators.map((i) =>
                i.id === indicatorId ? { ...i, visible: !i.visible } : i
              );
              const shouldUnmaximize =
                Boolean(target && !target.visible && isOscillatorIndicator(target)) ||
                !hasVisibleOscillator(nextIndicators);
              return {
                ...p,
                indicators: nextIndicators,
                ...(shouldUnmaximize ? { mainPaneMaximized: false } : {}),
              };
            }),
          })
        ),
      duplicateIndicator: (paneId, indicatorId) =>
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => {
              if (p.id !== paneId) return p;
              const idx = p.indicators.findIndex((i) => i.id === indicatorId);
              if (idx < 0) return p;
              const orig = p.indicators[idx];
              const copy: IndicatorConfig = {
                ...cloneIndicator(orig),
                id: `${orig.type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              };
              const next = [...p.indicators];
              next.splice(idx + 1, 0, copy);
              return {
                ...p,
                indicators: next,
                ...(copy.visible && isOscillatorIndicator(copy) ? { mainPaneMaximized: false } : {}),
              };
            }),
          })
        ),
      resetIndicatorSettings: (paneId, indicatorId) =>
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) => {
              if (p.id !== paneId) return p;
              return {
                ...p,
                indicators: p.indicators.map((i) => {
                  if (i.id !== indicatorId) return i;
                  if (i.type === 'PINE') {
                    return {
                      ...i,
                      pineInputs: {},
                      plotStyles: undefined,
                      graphicObjects: undefined,
                      precision: 'default',
                      showPriceScaleLabels: undefined,
                      showStatusLineValues: true,
                      showStatusLineInputs: true,
                      visibility: undefined,
                    };
                  }
                  const fresh = createIndicatorConfig(i.type);
                  return {
                    ...fresh,
                    id: i.id,
                    visible: i.visible,
                  };
                }),
              };
            }),
          })
        ),
      clearPaneIndicators: (paneId) =>
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) =>
              p.id === paneId ? { ...p, indicators: [], mainPaneMaximized: false } : p
            ),
          })
        ),

      toggleFavoriteIndicator: (key) =>
        set((s) => {
          const exists = s.favoriteIndicators.includes(key);
          return {
            favoriteIndicators: exists
              ? s.favoriteIndicators.filter((k) => k !== key)
              : [...s.favoriteIndicators, key],
            indicatorsUpdatedAt: nextIndicatorsUpdatedAt(s.indicatorsUpdatedAt),
          };
        }),
      openPineEditor: (options) =>
        set((s) => {
          let nextId = s.activePineScriptId;
          let nextName = s.pineDraftName;
          let nextCode = s.pineDraftCode;

          if (options?.scriptId) {
            const found = s.pineScripts.find((p) => p.id === options.scriptId);
            if (found) {
              nextId = found.id;
              nextName = found.name;
              nextCode = found.code;
            }
          } else if (options?.code !== undefined) {
            nextId = options.scriptId === null ? null : null;
            nextName = options.name ?? 'Untitled Script';
            nextCode = options.code;
          }

          return {
            bottomPanelOpen: true,
            bottomPanelTab: 'pine',
            bottomPanelHeight: Math.max(s.bottomPanelHeight, 320),
            activePineScriptId: nextId,
            pineDraftName: nextName,
            pineDraftCode: nextCode,
          };
        }),
      setPineDraft: (patch) =>
        set((s) => ({
          pineDraftName: patch.name !== undefined ? patch.name : s.pineDraftName,
          pineDraftCode: patch.code !== undefined ? patch.code : s.pineDraftCode,
          activePineScriptId:
            patch.scriptId !== undefined ? patch.scriptId : s.activePineScriptId,
        })),
      savePineScript: (name, code, existingId) => {
        const cleanName = name.trim() || 'Untitled Script';
        const now = Date.now();
        const state = get();
        const targetId = existingId ?? state.activePineScriptId;
        const existing = targetId ? state.pineScripts.find((p) => p.id === targetId) : undefined;

        if (existing) {
          const updated: PineScriptItem = {
            ...existing,
            name: cleanName,
            code,
            updatedAt: now,
          };
          set((s) =>
            withLayoutSync(s, {
              pineScripts: s.pineScripts.map((p) => (p.id === existing.id ? updated : p)),
              indicatorsUpdatedAt: nextIndicatorsUpdatedAt(s.indicatorsUpdatedAt),
              activePineScriptId: existing.id,
              pineDraftName: cleanName,
              pineDraftCode: code,
              panes: s.panes.map((pane) => {
                if (
                  !pane.indicators.some(
                    (ind) => ind.type === 'PINE' && ind.pineScriptId === existing.id
                  )
                ) {
                  return pane;
                }
                return {
                  ...pane,
                  indicators: pane.indicators.map((ind) =>
                    ind.type === 'PINE' && ind.pineScriptId === existing.id
                      ? { ...ind, pineName: cleanName, pineCode: code }
                      : ind
                  ),
                };
              }),
            })
          );
          return updated;
        }

        const created: PineScriptItem = {
          id: `pine-${now}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          code,
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({
          pineScripts: [created, ...s.pineScripts],
          indicatorsUpdatedAt: nextIndicatorsUpdatedAt(s.indicatorsUpdatedAt),
          activePineScriptId: created.id,
          pineDraftName: cleanName,
          pineDraftCode: code,
        }));
        return created;
      },
      deletePineScript: (id) =>
        set((s) => {
          const next = s.pineScripts.filter((p) => p.id !== id);
          const nextActive = s.activePineScriptId === id ? (next[0]?.id ?? null) : s.activePineScriptId;
          const nextDraft =
            s.activePineScriptId === id && next[0]
              ? { pineDraftName: next[0].name, pineDraftCode: next[0].code }
              : {};
          return {
            pineScripts: next,
            indicatorsUpdatedAt: nextIndicatorsUpdatedAt(s.indicatorsUpdatedAt),
            activePineScriptId: nextActive,
            favoriteIndicators: s.favoriteIndicators.filter((k) => k !== `pine:${id}`),
            ...nextDraft,
          };
        }),
      syncIndicatorsFromRemote: (incoming, options) => {
        if (!incoming || !Array.isArray(incoming.favoriteIndicators)) {
          return false;
        }
        const state = get();
        const incomingTs =
          typeof incoming.indicatorsUpdatedAt === 'number' &&
          Number.isFinite(incoming.indicatorsUpdatedAt)
            ? incoming.indicatorsUpdatedAt
            : 0;
        if (!options?.force && incomingTs <= state.indicatorsUpdatedAt) {
          return false;
        }

        const nextFavorites = normalizeFavoriteIndicators(
          incoming.favoriteIndicators,
          state.favoriteIndicators
        );
        const nextPineScripts = Array.isArray(incoming.pineScripts)
          ? normalizePineScripts(incoming.pineScripts, state.pineScripts)
          : state.pineScripts;

        const sameState =
          incomingTs === state.indicatorsUpdatedAt &&
          JSON.stringify(nextFavorites) === JSON.stringify(state.favoriteIndicators) &&
          JSON.stringify(nextPineScripts) === JSON.stringify(state.pineScripts);
        if (sameState) {
          return false;
        }

        const activeStillExists =
          !state.activePineScriptId ||
          nextPineScripts.some((p) => p.id === state.activePineScriptId);

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({
              favoriteIndicators: nextFavorites,
              pineScripts: nextPineScripts,
              indicatorsUpdatedAt: incomingTs,
              ...(activeStillExists ? {} : { activePineScriptId: null }),
            });
          });
        } finally {
          suppressPersistWrite = false;
        }
        return true;
      },
      syncRightPanelFromRemote: (incoming, options) => {
        if (!incoming || !isValidRightPanelTab(incoming.rightPanelTab)) {
          return false;
        }
        const state = get();
        const incomingTs =
          typeof incoming.rightPanelUpdatedAt === 'number' &&
          Number.isFinite(incoming.rightPanelUpdatedAt)
            ? incoming.rightPanelUpdatedAt
            : 0;
        if (!options?.force && incomingTs <= state.rightPanelUpdatedAt) {
          return false;
        }

        const nextTab = incoming.rightPanelTab;
        const nextWidth = normalizeRightSidebarWidth(
          incoming.rightSidebarWidth,
          state.rightSidebarWidth
        );
        const nextTs = options?.force
          ? Math.max(incomingTs, state.rightPanelUpdatedAt)
          : incomingTs;

        if (
          nextTab === state.rightPanelTab &&
          nextWidth === state.rightSidebarWidth &&
          nextTs === state.rightPanelUpdatedAt
        ) {
          return false;
        }

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({
              rightPanelTab: nextTab,
              rightSidebarWidth: nextWidth,
              rightPanelUpdatedAt: nextTs,
              ...(nextTab !== 'alerts' ? { highlightedAlertLogIds: [] } : {}),
            });
          });
        } finally {
          suppressPersistWrite = false;
        }
        return true;
      },
      syncPositionDrawingsFromRemote: (incoming, options) => {
        if (!incoming || !Array.isArray(incoming.positionDrawings)) {
          return false;
        }
        const state = get();
        const incomingTs =
          typeof incoming.positionDrawingsUpdatedAt === 'number' &&
          Number.isFinite(incoming.positionDrawingsUpdatedAt)
            ? incoming.positionDrawingsUpdatedAt
            : 0;
        if (!options?.force && incomingTs <= state.positionDrawingsUpdatedAt) {
          return false;
        }

        const nextSyncedPos = dedupeSyncedOrderPositionDrawings([incoming.positionDrawings]);
        const nextDrawings = replaceSyncedOrderPositionDrawingsInList(
          state.drawings,
          nextSyncedPos
        );
        const nextSavedLayouts = state.savedLayouts.map((l) => ({
          ...l,
          drawings: replaceSyncedOrderPositionDrawingsInList(l.drawings, nextSyncedPos),
        }));
        const nextTs = options?.force
          ? Math.max(incomingTs, state.positionDrawingsUpdatedAt)
          : incomingTs;

        const layoutsChanged = state.savedLayouts.some(
          (l, idx) =>
            JSON.stringify(l.drawings.filter(isSyncedOrderPositionDrawing)) !==
            JSON.stringify(nextSavedLayouts[idx].drawings.filter(isSyncedOrderPositionDrawing))
        );
        const activeChanged = haveSyncedOrderPositionDrawingsChanged(state.drawings, nextDrawings);
        if (!activeChanged && !layoutsChanged && nextTs === state.positionDrawingsUpdatedAt) {
          return false;
        }

        const selectedStillExists =
          !state.selectedDrawingId || nextDrawings.some((d) => d.id === state.selectedDrawingId);
        const editingStillExists =
          !state.editingDrawingId || nextDrawings.some((d) => d.id === state.editingDrawingId);

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({
              drawings: nextDrawings,
              savedLayouts: nextSavedLayouts,
              positionDrawingsUpdatedAt: nextTs,
              ...(selectedStillExists ? {} : { selectedDrawingId: null }),
              ...(editingStillExists
                ? {}
                : { editingDrawingId: null, editingDrawingInitialTab: null }),
            });
          });
        } finally {
          suppressPersistWrite = false;
        }
        return true;
      },
      syncPaperTradingFromRemote: (incoming, options) => {
        if (
          !incoming ||
          typeof incoming.balance !== 'number' ||
          !Number.isFinite(incoming.balance) ||
          typeof incoming.realizedPnl !== 'number' ||
          !Number.isFinite(incoming.realizedPnl) ||
          !Array.isArray(incoming.positions) ||
          !Array.isArray(incoming.openOrders) ||
          !Array.isArray(incoming.orderHistory)
        ) {
          return false;
        }
        const state = get();
        const incomingTs =
          typeof incoming.paperTradingUpdatedAt === 'number' &&
          Number.isFinite(incoming.paperTradingUpdatedAt)
            ? incoming.paperTradingUpdatedAt
            : 0;
        if (!options?.force && incomingTs <= state.paperTradingUpdatedAt) {
          return false;
        }

        const nextPositions = incoming.positions.map((p) => ({ ...p }));
        const nextOpenOrders = incoming.openOrders.map((o) => ({ ...o }));
        const nextOrderHistory = incoming.orderHistory.slice(0, 200).map((h) => ({ ...h }));
        const nextTs = options?.force
          ? Math.max(incomingTs, state.paperTradingUpdatedAt)
          : incomingTs;

        const changed =
          incoming.balance !== state.balance ||
          incoming.realizedPnl !== state.realizedPnl ||
          JSON.stringify(nextPositions) !== JSON.stringify(state.positions) ||
          JSON.stringify(nextOpenOrders) !== JSON.stringify(state.openOrders) ||
          JSON.stringify(nextOrderHistory) !== JSON.stringify(state.orderHistory);
        if (!changed && nextTs === state.paperTradingUpdatedAt) {
          return false;
        }

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({
              balance: incoming.balance,
              realizedPnl: incoming.realizedPnl,
              positions: nextPositions,
              openOrders: nextOpenOrders,
              orderHistory: nextOrderHistory,
              paperTradingUpdatedAt: nextTs,
            });
          });
        } finally {
          suppressPersistWrite = false;
        }
        return true;
      },
      addPineIndicatorToChart: (payload, paneId) => {
        const targetId = paneId ?? get().activePaneId;
        const state = get();
        const pane = state.panes.find((p) => p.id === targetId);
        const existingInd =
          payload.scriptId && pane
            ? pane.indicators.find(
                (ind) => ind.type === 'PINE' && ind.pineScriptId === payload.scriptId
              )
            : undefined;

        if (existingInd) {
          set((s) =>
            withLayoutSync(s, {
              panes: s.panes.map((p) => {
                if (p.id !== targetId) return p;
                const nextIndicators = p.indicators.map((ind) =>
                  ind.id === existingInd.id
                    ? {
                        ...ind,
                        pineName: payload.name,
                        pineCode: payload.code,
                        pineOverlay: payload.overlay,
                        pineInputs: payload.inputs
                          ? { ...(ind.pineInputs ?? {}), ...payload.inputs }
                          : ind.pineInputs,
                      }
                    : ind
                );
                const shouldUnmaximize =
                  (existingInd.visible &&
                    existingInd.pineOverlay !== false &&
                    payload.overlay === false) ||
                  !hasVisibleOscillator(nextIndicators);
                return {
                  ...p,
                  indicators: nextIndicators,
                  ...(shouldUnmaximize ? { mainPaneMaximized: false } : {}),
                };
              }),
            })
          );
          return existingInd.id;
        }

        const cfg = createPineIndicatorConfig({
          id: payload.scriptId,
          name: payload.name,
          code: payload.code,
          overlay: payload.overlay,
          inputs: payload.inputs,
        });
        set((s) =>
          withLayoutSync(s, {
            panes: s.panes.map((p) =>
              p.id === targetId
                ? {
                    ...p,
                    indicators: [...p.indicators, cfg],
                    ...(isOscillatorIndicator(cfg) ? { mainPaneMaximized: false } : {}),
                  }
                : p
            ),
          })
        );
        return cfg.id;
      },

      setActiveTool: (activeTool) => set({ activeTool }),
      toggleMagnetMode: () => set((s) => ({ magnetMode: !s.magnetMode })),
      setMagnetStrength: (magnetStrength) => set({ magnetStrength, magnetMode: true }),
      toggleStayInDrawingMode: () => set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode })),
      toggleLockDrawings: () => set((s) => ({ lockDrawings: !s.lockDrawings })),
      toggleHideDrawings: () => set((s) => ({ hideDrawings: !s.hideDrawings })),
      toggleFavoriteTool: (tool) =>
        set((s) => {
          const exists = s.favoriteTools.includes(tool);
          const next = exists
            ? s.favoriteTools.filter((t) => t !== tool)
            : [...s.favoriteTools, tool];
          return {
            favoriteTools: next,
            showFavoritesToolbar: !exists ? true : s.showFavoritesToolbar,
          };
        }),
      toggleShowFavoritesToolbar: () =>
        set((s) => ({ showFavoritesToolbar: !s.showFavoritesToolbar })),
      toggleShowFtmoEvents: () =>
        set((s) => ({ showFtmoEvents: !s.showFtmoEvents })),
      setFavoritesToolbarPos: (pos) =>
        set({
          favoritesToolbarPos: {
            x: Math.max(0, Math.round(pos.x)),
            y: Math.max(0, Math.round(pos.y)),
          },
        }),
      addCustomColor: (hex) => {
        const clean = hex.toUpperCase();
        set((s) => ({
          customColors: s.customColors.includes(clean)
            ? s.customColors
            : [...s.customColors, clean].slice(-12),
        }));
      },
      saveDrawingTemplate: (name, drawing) => {
        const clean = name.trim();
        if (!clean) return;
        const fields: Omit<DrawingTemplate, 'id' | 'name'> = {
          color: drawing.color,
          opacity: drawing.opacity ?? 100,
          lineWidth: drawing.lineWidth,
          lineStyle: drawing.lineStyle,
          textColor: drawing.textColor,
          textOpacity: drawing.textOpacity ?? 100,
          fontSize: drawing.fontSize ?? 12,
          fontBold: drawing.fontBold,
          fontItalic: drawing.fontItalic,
          textVAlign: drawing.textVAlign,
          textHAlign: drawing.textHAlign,
          text: drawing.text ?? '',
          showText: drawing.showText ?? Boolean(drawing.text),
          visibility: drawing.visibility ? { ...drawing.visibility } : undefined,
          showPriceLabel: drawing.showPriceLabel ?? true,
          ...(drawing.showBackground !== undefined ? { showBackground: drawing.showBackground } : {}),
          ...(drawing.bgColor !== undefined ? { bgColor: drawing.bgColor } : {}),
          ...(drawing.bgOpacity !== undefined ? { bgOpacity: drawing.bgOpacity } : {}),
          ...(drawing.showMidline !== undefined ? { showMidline: drawing.showMidline } : {}),
          ...(drawing.midlineColor !== undefined ? { midlineColor: drawing.midlineColor } : {}),
          ...(drawing.midlineOpacity !== undefined ? { midlineOpacity: drawing.midlineOpacity } : {}),
          ...(drawing.midlineWidth !== undefined ? { midlineWidth: drawing.midlineWidth } : {}),
          ...(drawing.midlineStyle !== undefined ? { midlineStyle: drawing.midlineStyle } : {}),
          ...(drawing.extendLeft !== undefined ? { extendLeft: drawing.extendLeft } : {}),
          ...(drawing.extendRight !== undefined ? { extendRight: drawing.extendRight } : {}),
        };
        const targetKey = clean.toLowerCase();
        set((s) => {
          let replaced = false;
          const next: DrawingTemplate[] = [];
          for (const t of s.drawingTemplates) {
            if (t.name.trim().toLowerCase() === targetKey) {
              if (!replaced) {
                next.push({ id: t.id, name: clean, ...fields });
                replaced = true;
              }
              continue;
            }
            next.push(t);
          }
          if (!replaced) {
            next.push({
              id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: clean,
              ...fields,
            });
          }
          return { drawingTemplates: next };
        });
      },
      deleteDrawingTemplate: (id) =>
        set((s) => ({ drawingTemplates: s.drawingTemplates.filter((t) => t.id !== id) })),
      applyDrawingTemplate: (drawingId, tpl) =>
        set((s) => {
          const target = s.drawings.find((d) => d.id === drawingId);
          const tplDefaults: DrawingToolStyleDefaults = extractDrawingStyleDefaults({
            color: tpl.color,
            opacity: tpl.opacity,
            lineWidth: tpl.lineWidth,
            lineStyle: tpl.lineStyle,
            textColor: tpl.textColor,
            textOpacity: tpl.textOpacity,
            fontSize: tpl.fontSize,
            fontBold: tpl.fontBold,
            fontItalic: tpl.fontItalic,
            textVAlign: tpl.textVAlign,
            textHAlign: tpl.textHAlign,
            visibility: tpl.visibility,
            showPriceLabel: tpl.showPriceLabel,
            showBackground: tpl.showBackground,
            bgColor: tpl.bgColor,
            bgOpacity: tpl.bgOpacity,
            showMidline: tpl.showMidline,
            midlineColor: tpl.midlineColor,
            midlineOpacity: tpl.midlineOpacity,
            midlineWidth: tpl.midlineWidth,
            midlineStyle: tpl.midlineStyle,
            extendLeft: tpl.extendLeft,
            extendRight: tpl.extendRight,
          });
          const nextDrawingToolDefaults = target
            ? {
                ...s.drawingToolDefaults,
                [target.tool]: {
                  ...(s.drawingToolDefaults[target.tool] ?? {}),
                  ...tplDefaults,
                },
              }
            : s.drawingToolDefaults;
          const hasTplText = tpl.text !== undefined && tpl.text.length > 0;
          return withLayoutSync(s, {
            drawingToolDefaults: nextDrawingToolDefaults,
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            redoStack: [],
            drawings: s.drawings.map((d) =>
              d.id === drawingId
                ? {
                    ...d,
                    color: tpl.color,
                    opacity: tpl.opacity,
                    lineWidth: tpl.lineWidth,
                    lineStyle: tpl.lineStyle,
                    textColor: tpl.textColor ?? d.textColor,
                    textOpacity: tpl.textOpacity ?? d.textOpacity,
                    fontSize: tpl.fontSize ?? d.fontSize,
                    fontBold: tpl.fontBold ?? d.fontBold,
                    fontItalic: tpl.fontItalic ?? d.fontItalic,
                    textVAlign: tpl.textVAlign ?? d.textVAlign,
                    textHAlign: tpl.textHAlign ?? d.textHAlign,
                    text: hasTplText ? tpl.text : d.text,
                    showText: hasTplText ? (tpl.showText ?? true) : d.showText,
                    visibility: tpl.visibility ? { ...tpl.visibility } : d.visibility,
                    showPriceLabel: tpl.showPriceLabel ?? d.showPriceLabel,
                    showBackground: tpl.showBackground ?? d.showBackground,
                    bgColor: tpl.bgColor ?? d.bgColor,
                    bgOpacity: tpl.bgOpacity ?? d.bgOpacity,
                    showMidline: tpl.showMidline ?? d.showMidline,
                    midlineColor: tpl.midlineColor ?? d.midlineColor,
                    midlineOpacity: tpl.midlineOpacity ?? d.midlineOpacity,
                    midlineWidth: tpl.midlineWidth ?? d.midlineWidth,
                    midlineStyle: tpl.midlineStyle ?? d.midlineStyle,
                    extendLeft: tpl.extendLeft ?? d.extendLeft,
                    extendRight: tpl.extendRight ?? d.extendRight,
                  }
                : d
            ),
          });
        }),
      saveDrawingToolDefaults: (tool, style) =>
        set((s) => {
          const extracted = extractDrawingStyleDefaults(style);
          if (Object.keys(extracted).length === 0) return s;
          return {
            drawingToolDefaults: {
              ...s.drawingToolDefaults,
              [tool]: {
                ...(s.drawingToolDefaults[tool] ?? {}),
                ...extracted,
              },
            },
          };
        }),
      resetDrawingToolDefaults: (tool) =>
        set((s) => {
          if (!(tool in s.drawingToolDefaults)) return s;
          const next = { ...s.drawingToolDefaults };
          delete next[tool];
          return { drawingToolDefaults: next };
        }),
      syncDrawingToolDefaultsFromStorage: (incoming) => {
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return;
        const state = get();
        if (JSON.stringify(incoming) === JSON.stringify(state.drawingToolDefaults)) return;
        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({ drawingToolDefaults: incoming });
          });
        } finally {
          suppressPersistWrite = false;
        }
      },
      cloneDrawing: (id) =>
        set((s) => {
          const src = s.drawings.find((d) => d.id === id);
          if (!src) return s;
          const offset = (src.points[0]?.price || 100) * 0.008;
          const cloned: DrawingObject = {
            ...src,
            id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            points: src.points.map((p) => ({ time: p.time, price: p.price + offset })),
            linkedPositionId: undefined,
            fromFilledOrder: undefined,
            locked: false,
          };
          return withLayoutSync(s, {
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            redoStack: [],
            drawings: [...s.drawings, cloned],
            selectedDrawingId: cloned.id,
          });
        }),
      setDrawingToolbarPos: (pos) => set({ drawingToolbarPos: pos }),
      addDrawing: (drawing) =>
        set((s) =>
          withLayoutSync(s, {
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            redoStack: [],
            drawings: [...s.drawings, drawing],
            selectedDrawingId: drawing.id,
            activeTool: s.stayInDrawingMode ? s.activeTool : 'cursor',
          })
        ),
      updateDrawing: (id, patch, recordUndo = false) =>
        set((s) => {
          const nextDrawings = s.drawings.map((d) => (d.id === id ? { ...d, ...patch } : d));
          const updated = nextDrawings.find((d) => d.id === id);
          let nextAlerts = s.alerts;
          if (
            updated &&
            (updated.tool === 'hline' || updated.tool === 'hray' || updated.tool === 'crossline') &&
            patch.points &&
            patch.points[0] &&
            Number.isFinite(patch.points[0].price) &&
            patch.points[0].price > 0
          ) {
            const nextPrice = patch.points[0].price;
            if (s.alerts.some((a) => a.sourceDrawingId === id && a.price !== nextPrice)) {
              const now = Date.now();
              nextAlerts = s.alerts.map((a) =>
                a.sourceDrawingId === id ? { ...a, price: nextPrice, armedAt: now } : a
              );
            }
          }
          return withLayoutSync(s, {
            undoStack: recordUndo ? [...s.undoStack.slice(-30), s.drawings] : s.undoStack,
            redoStack: recordUndo ? [] : s.redoStack,
            drawings: nextDrawings,
            ...(nextAlerts !== s.alerts
              ? {
                  alerts: nextAlerts,
                  alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
                }
              : {}),
          });
        }),
      deleteDrawing: (id) =>
        set((s) => {
          const nextAlerts = s.alerts.filter((a) => a.sourceDrawingId !== id);
          return withLayoutSync(s, {
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            redoStack: [],
            drawings: s.drawings.filter((d) => d.id !== id),
            alerts: nextAlerts,
            ...(nextAlerts.length !== s.alerts.length
              ? { alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt) }
              : {}),
            selectedDrawingId: s.selectedDrawingId === id ? null : s.selectedDrawingId,
          });
        }),
      clearDrawingsForSymbol: (symbol) =>
        set((s) => {
          const removedIds = new Set(
            s.drawings.filter((d) => d.symbol === symbol).map((d) => d.id)
          );
          const nextAlerts = s.alerts.filter(
            (a) => !a.sourceDrawingId || !removedIds.has(a.sourceDrawingId)
          );
          return withLayoutSync(s, {
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            redoStack: [],
            drawings: s.drawings.filter((d) => d.symbol !== symbol),
            alerts: nextAlerts,
            ...(nextAlerts.length !== s.alerts.length
              ? { alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt) }
              : {}),
            selectedDrawingId: null,
          });
        }),
      setSelectedDrawingId: (selectedDrawingId) => set({ selectedDrawingId }),
      undoDrawing: () =>
        set((s) => {
          if (s.undoStack.length === 0) return s;
          const prev = s.undoStack[s.undoStack.length - 1];
          return withLayoutSync(s, {
            drawings: prev,
            undoStack: s.undoStack.slice(0, -1),
            redoStack: [...s.redoStack.slice(-30), s.drawings],
            selectedDrawingId: null,
          });
        }),
      redoDrawing: () =>
        set((s) => {
          if (s.redoStack.length === 0) return s;
          const next = s.redoStack[s.redoStack.length - 1];
          return withLayoutSync(s, {
            drawings: next,
            redoStack: s.redoStack.slice(0, -1),
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            selectedDrawingId: null,
          });
        }),

      // Multi-Watchlist actions
      createWatchlist: (name, items = []) => {
        const cleanName = name.trim() || 'New List';
        const id = `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newList: WatchlistList = {
          id,
          name: cleanName,
          items,
          starred: false,
          lastUsedAt: Date.now(),
        };
        set((s) => ({
          watchlists: [newList, ...s.watchlists],
          activeWatchlistId: id,
          watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
        }));
        return id;
      },
      selectWatchlist: (id) =>
        set((s) => {
          if (!s.watchlists.some((w) => w.id === id)) return s;
          if (id === s.activeWatchlistId) {
            return {
              watchlists: s.watchlists.map((w) =>
                w.id === id ? { ...w, lastUsedAt: Date.now() } : w
              ),
            };
          }
          return {
            activeWatchlistId: id,
            watchlists: s.watchlists.map((w) =>
              w.id === id ? { ...w, lastUsedAt: Date.now() } : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      renameWatchlist: (id, name) => {
        const clean = name.trim();
        if (!clean) return;
        set((s) => {
          const target = s.watchlists.find((w) => w.id === id);
          if (!target || target.name === clean) return s;
          return {
            watchlists: s.watchlists.map((w) => (w.id === id ? { ...w, name: clean } : w)),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        });
      },
      duplicateWatchlist: (id, newName) => {
        const src = get().watchlists.find((w) => w.id === id);
        if (!src) return null;
        const clonedItems: WatchlistItem[] = src.items.map((item) =>
          item.type === 'section'
            ? {
                ...item,
                id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              }
            : { ...item }
        );
        return get().createWatchlist(newName.trim() || `${src.name} Copy`, clonedItems);
      },
      deleteWatchlist: (id) =>
        set((s) => {
          if (s.watchlists.length <= 1) return s;
          const remaining = s.watchlists.filter((w) => w.id !== id);
          if (remaining.length === s.watchlists.length) return s;
          const nextActive =
            s.activeWatchlistId === id ? remaining[0].id : s.activeWatchlistId;
          return {
            watchlists: remaining,
            activeWatchlistId: nextActive,
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      toggleStarWatchlist: (id) =>
        set((s) => {
          if (!s.watchlists.some((w) => w.id === id)) return s;
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === id ? { ...w, starred: !w.starred } : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      clearWatchlist: (id) =>
        set((s) => {
          const target = s.watchlists.find((w) => w.id === id);
          if (!target || target.items.length === 0) return s;
          return {
            watchlists: s.watchlists.map((w) => (w.id === id ? { ...w, items: [] } : w)),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      addSectionToWatchlist: (listId, title = 'NEW SECTION') => {
        const secId = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set((s) => {
          if (!s.watchlists.some((w) => w.id === listId)) return s;
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === listId
                ? {
                    ...w,
                    items: [
                      ...w.items,
                      { type: 'section', id: secId, title, collapsed: false },
                    ],
                  }
                : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        });
        return secId;
      },
      renameSection: (listId, sectionId, title) => {
        const clean = title.trim();
        if (!clean) return;
        set((s) => {
          const list = s.watchlists.find((w) => w.id === listId);
          const sec = list?.items.find(
            (item) => item.type === 'section' && item.id === sectionId
          );
          if (!sec || sec.type !== 'section' || sec.title === clean) return s;
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === listId
                ? {
                    ...w,
                    items: w.items.map((item) =>
                      item.type === 'section' && item.id === sectionId
                        ? { ...item, title: clean }
                        : item
                    ),
                  }
                : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        });
      },
      toggleSectionCollapsed: (listId, sectionId) =>
        set((s) => {
          const list = s.watchlists.find((w) => w.id === listId);
          if (!list?.items.some((item) => item.type === 'section' && item.id === sectionId)) {
            return s;
          }
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === listId
                ? {
                    ...w,
                    items: w.items.map((item) =>
                      item.type === 'section' && item.id === sectionId
                        ? { ...item, collapsed: !item.collapsed }
                        : item
                    ),
                  }
                : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      removeSection: (listId, sectionId) =>
        set((s) => {
          const list = s.watchlists.find((w) => w.id === listId);
          if (!list?.items.some((item) => item.type === 'section' && item.id === sectionId)) {
            return s;
          }
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === listId
                ? {
                    ...w,
                    items: w.items.filter(
                      (item) => !(item.type === 'section' && item.id === sectionId)
                    ),
                  }
                : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      addToWatchlist: (symbol) => {
        const upper = symbol.toUpperCase();
        set((s) => {
          const target = s.watchlists.find((w) => w.id === s.activeWatchlistId);
          if (!target || target.items.some((i) => i.type === 'symbol' && i.symbol === upper)) {
            return s;
          }
          return {
            watchlists: s.watchlists.map((w) => {
              if (w.id !== s.activeWatchlistId) return w;
              return { ...w, items: [...w.items, { type: 'symbol', symbol: upper }] };
            }),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        });
      },
      removeFromWatchlist: (symbol) =>
        set((s) => {
          const target = s.watchlists.find((w) => w.id === s.activeWatchlistId);
          if (!target || !target.items.some((i) => i.type === 'symbol' && i.symbol === symbol)) {
            return s;
          }
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === s.activeWatchlistId
                ? {
                    ...w,
                    items: w.items.filter(
                      (i) => !(i.type === 'symbol' && i.symbol === symbol)
                    ),
                  }
                : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      importSymbolsToWatchlist: (listId, rawText) => {
        const parsed = parseWatchlistText(rawText);
        if (parsed.length === 0) return 0;
        let added = 0;
        set((s) => {
          const target = s.watchlists.find((w) => w.id === listId);
          if (!target) return s;
          const existing = new Set(getWatchlistSymbols(target));
          const nextItems = [...target.items];
          let changed = false;
          for (const item of parsed) {
            if (item.type === 'section') {
              nextItems.push(item);
              changed = true;
            } else if (!existing.has(item.symbol)) {
              existing.add(item.symbol);
              nextItems.push(item);
              added += 1;
              changed = true;
            }
          }
          if (!changed) return s;
          return {
            watchlists: s.watchlists.map((w) =>
              w.id === listId ? { ...w, items: nextItems } : w
            ),
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        });
        return added;
      },
      setShowWatchlistChg: (showWatchlistChg) =>
        set((s) =>
          s.showWatchlistChg === showWatchlistChg
            ? s
            : {
                showWatchlistChg,
                watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
              }
        ),
      setWatchlistSort: (key, dir) =>
        set((s) => {
          let nextSort: WatchlistSortKey;
          let nextDir: 'asc' | 'desc';
          if (key === 'manual') {
            nextSort = 'manual';
            nextDir = 'asc';
          } else if (dir) {
            nextSort = key;
            nextDir = dir;
          } else {
            const firstDir = key === 'symbol' ? 'asc' : 'desc';
            const secondDir = key === 'symbol' ? 'desc' : 'asc';
            if (s.watchlistSort !== key) {
              nextSort = key;
              nextDir = firstDir;
            } else if (s.watchlistSortDir === firstDir) {
              nextSort = key;
              nextDir = secondDir;
            } else {
              nextSort = 'manual';
              nextDir = 'asc';
            }
          }
          if (nextSort === s.watchlistSort && nextDir === s.watchlistSortDir) return s;
          return {
            watchlistSort: nextSort,
            watchlistSortDir: nextDir,
            watchlistsUpdatedAt: nextWatchlistUpdatedAt(s.watchlistsUpdatedAt),
          };
        }),
      reorderWatchlistItem: (listId, dragged, targetBefore) =>
        set((s) => {
          const targetList = s.watchlists.find((w) => w.id === listId);
          if (!targetList) return s;

          const workingItems = sortWatchlistItemsPerSection(
            targetList.items,
            s.tickers,
            s.watchlistSort,
            s.watchlistSortDir
          );

          const matchesKey = (item: WatchlistItem, key: WatchlistDragKey) =>
            key.type === 'symbol'
              ? item.type === 'symbol' && item.symbol === key.symbol
              : item.type === 'section' && item.id === key.id;

          const fromIdx = workingItems.findIndex((item) => matchesKey(item, dragged));
          if (fromIdx === -1) return s;

          const rawTargetIdx =
            targetBefore === null
              ? workingItems.length
              : workingItems.findIndex((item) => matchesKey(item, targetBefore));
          if (rawTargetIdx === -1) return s;

          if (rawTargetIdx === fromIdx || rawTargetIdx === fromIdx + 1) {
            return s;
          }

          const nextItems = [...workingItems];
          const [moved] = nextItems.splice(fromIdx, 1);
          const insertIdx = fromIdx < rawTargetIdx ? rawTargetIdx - 1 : rawTargetIdx;
          nextItems.splice(insertIdx, 0, moved);

          const nextWatchlists = s.watchlists.map((w) =>
            w.id === listId ? { ...w, items: nextItems } : w
          );
          const watchlistsUpdatedAt = nextWatchlistUpdatedAt(s.watchlistsUpdatedAt);

          if (dragged.type === 'symbol') {
            return {
              watchlists: nextWatchlists,
              watchlistSort: 'manual',
              watchlistSortDir: 'asc',
              watchlistsUpdatedAt,
            };
          }

          return { watchlists: nextWatchlists, watchlistsUpdatedAt };
        }),
      syncWatchlistsFromRemote: (incoming, options) => {
        if (!incoming || !Array.isArray(incoming.watchlists) || incoming.watchlists.length === 0) {
          return false;
        }
        const state = get();
        const incomingTs =
          typeof incoming.watchlistsUpdatedAt === 'number' &&
          Number.isFinite(incoming.watchlistsUpdatedAt)
            ? incoming.watchlistsUpdatedAt
            : 0;
        if (!options?.force && incomingTs <= state.watchlistsUpdatedAt) {
          return false;
        }

        const nextWatchlists = incoming.watchlists.map((w) => ({
          ...w,
          starred: Boolean(w.starred),
        }));
        const nextActiveWatchlistId =
          typeof incoming.activeWatchlistId === 'string' &&
          nextWatchlists.some((w) => w.id === incoming.activeWatchlistId)
            ? incoming.activeWatchlistId
            : nextWatchlists.some((w) => w.id === state.activeWatchlistId)
            ? state.activeWatchlistId
            : nextWatchlists[0].id;
        const nextSort: WatchlistSortKey =
          incoming.watchlistSort === 'manual' ||
          incoming.watchlistSort === 'symbol' ||
          incoming.watchlistSort === 'price' ||
          incoming.watchlistSort === 'changePercent'
            ? incoming.watchlistSort
            : state.watchlistSort;
        const nextSortDir: 'asc' | 'desc' =
          incoming.watchlistSortDir === 'asc' || incoming.watchlistSortDir === 'desc'
            ? incoming.watchlistSortDir
            : state.watchlistSortDir;
        const nextShowChg =
          typeof incoming.showWatchlistChg === 'boolean'
            ? incoming.showWatchlistChg
            : state.showWatchlistChg;

        if (Array.isArray(incoming.customSymbols) && incoming.customSymbols.length > 0) {
          mergePersistedCustomSymbols(incoming.customSymbols);
        }

        const sameState =
          incomingTs === state.watchlistsUpdatedAt &&
          nextActiveWatchlistId === state.activeWatchlistId &&
          nextSort === state.watchlistSort &&
          nextSortDir === state.watchlistSortDir &&
          nextShowChg === state.showWatchlistChg &&
          JSON.stringify(nextWatchlists) === JSON.stringify(state.watchlists);
        if (sameState) {
          return false;
        }

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({
              watchlists: nextWatchlists,
              activeWatchlistId: nextActiveWatchlistId,
              watchlistSort: nextSort,
              watchlistSortDir: nextSortDir,
              showWatchlistChg: nextShowChg,
              watchlistsUpdatedAt: incomingTs,
            });
          });
        } finally {
          suppressPersistWrite = false;
        }
        return true;
      },
      stepWatchlistSymbol: (direction) => {
        const state = get();
        const activeList =
          state.watchlists.find((w) => w.id === state.activeWatchlistId) ?? state.watchlists[0];
        const orderedSymbols = getNavigableWatchlistSymbols(
          activeList,
          state.tickers,
          state.watchlistSort,
          state.watchlistSortDir
        );
        if (orderedSymbols.length === 0) return;
        const activePane = state.panes.find((p) => p.id === state.activePaneId) ?? state.panes[0];
        const currentIdx = orderedSymbols.indexOf(activePane.symbol);
        const nextIdx =
          currentIdx === -1
            ? direction === 'next'
              ? 0
              : orderedSymbols.length - 1
            : direction === 'next'
            ? (currentIdx + 1) % orderedSymbols.length
            : (currentIdx - 1 + orderedSymbols.length) % orderedSymbols.length;
        const nextSymbol = orderedSymbols[nextIdx];
        if (!nextSymbol || nextSymbol === activePane.symbol) return;
        state.setActiveSymbol(nextSymbol);
      },

      upsertTickers: (updates) => {
        if (updates.length === 0) return;
        const state = get();
        const activeList = state.watchlists.find((w) => w.id === state.activeWatchlistId) ?? state.watchlists[0];
        const wlSymbols = new Set(getWatchlistSymbols(activeList));
        const paneSymbols = new Set(state.panes.map((p) => p.symbol));
        const posSymbols = new Set(state.positions.map((p) => p.symbol));
        const orderSymbols = new Set(state.openOrders.map((o) => o.symbol));
        const alertSymbols = new Set(state.alerts.filter((a) => a.active).map((a) => a.symbol));

        let next: Record<string, TickerData> | null = null;
        const ticksToProcess: [string, number][] = [];
        let changed = false;

        for (const u of updates) {
          if (!u.symbol || u.price === undefined) continue;
          const sym = u.symbol;
          const isRelevant =
            wlSymbols.has(sym) ||
            paneSymbols.has(sym) ||
            posSymbols.has(sym) ||
            orderSymbols.has(sym) ||
            alertSymbols.has(sym);
          if (!isRelevant) continue;

          const prev = state.tickers[sym];
          const nextPrice = u.price;
          const nextPriceChange = u.priceChange ?? prev?.priceChange ?? 0;
          const nextPriceChangePercent = u.priceChangePercent ?? prev?.priceChangePercent ?? 0;
          const nextHighPrice = u.highPrice ?? prev?.highPrice ?? nextPrice;
          const nextLowPrice = u.lowPrice ?? prev?.lowPrice ?? nextPrice;
          const nextVolume = u.volume ?? prev?.volume ?? 0;
          const nextQuoteVolume = u.quoteVolume ?? prev?.quoteVolume ?? 0;

          if (
            prev &&
            prev.price === nextPrice &&
            prev.priceChange === nextPriceChange &&
            prev.priceChangePercent === nextPriceChangePercent &&
            prev.highPrice === nextHighPrice &&
            prev.lowPrice === nextLowPrice &&
            prev.volume === nextVolume &&
            prev.quoteVolume === nextQuoteVolume
          ) {
            continue;
          }

          let dir: TickerData['lastDirection'] = 'flat';
          if (prev && nextPrice > prev.price) dir = 'up';
          else if (prev && nextPrice < prev.price) dir = 'down';

          if (!next) {
            next = { ...state.tickers };
          }
          next[sym] = {
            symbol: sym,
            price: nextPrice,
            priceChange: nextPriceChange,
            priceChangePercent: nextPriceChangePercent,
            highPrice: nextHighPrice,
            lowPrice: nextLowPrice,
            volume: nextVolume,
            quoteVolume: nextQuoteVolume,
            lastDirection: dir,
            updatedAt: Date.now(),
          };
          changed = true;
          if (!prev || prev.price !== nextPrice) {
            ticksToProcess.push([sym, nextPrice]);
          }
        }

        if (changed && next) {
          set({ tickers: next });
        }
        for (const [sym, price] of ticksToProcess) {
          get().processPriceTick(sym, price);
        }
      },

      addAlert: (alertInput) => {
        const upperSym = alertInput.symbol.toUpperCase();
        const isIndStrat = isIndicatorOrStrategyAlert(alertInput);
        let seed: {
          lastTriggeredBarTime?: number;
          lastEventKey?: string;
          lastTriggeredEventKeys?: string[];
        } = {};
        let needsAsyncSeed = false;
        let seedCandles: Candle[] | null = null;
        if (isIndStrat && alertInput.indicatorSnapshot) {
          const entry = getSymbolCandles(upperSym, alertInput.interval);
          if (entry && entry.candles.length > 0) {
            const fast = seedPineAlertStateFast(alertInput, entry.candles);
            seed = fast.seed;
            needsAsyncSeed = !fast.exact;
            if (needsAsyncSeed) seedCandles = entry.candles;
          }
        }
        const now = Date.now();
        const alert: PriceAlert = {
          ...alertInput,
          symbol: upperSym,
          frequency: alertInput.frequency ?? (isIndStrat ? 'once_per_bar' : 'once'),
          lastTriggeredBarTime: alertInput.lastTriggeredBarTime ?? seed.lastTriggeredBarTime,
          lastEventKey: alertInput.lastEventKey ?? seed.lastEventKey,
          lastTriggeredEventKeys:
            alertInput.lastTriggeredEventKeys ?? seed.lastTriggeredEventKeys,
          id: `alert-${now}-${Math.random().toString(36).slice(2, 6)}`,
          active: true,
          createdAt: now,
          armedAt: now,
        };
        set((s) => ({
          alerts: [alert, ...s.alerts],
          alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
        }));
        if (
          needsAsyncSeed &&
          seedCandles &&
          alert.indicatorSnapshot?.type === 'PINE' &&
          alert.indicatorSnapshot.pineCode
        ) {
          const snap = alert.indicatorSnapshot;
          const pineCode = alert.indicatorSnapshot.pineCode;
          const lastBarTime = seedCandles[seedCandles.length - 1].time;
          const prevBarTime =
            seedCandles.length >= 2 ? seedCandles[seedCandles.length - 2].time : lastBarTime;
          void runPineEvalInWorker({
            scope: `seed-alert-${alert.id}`,
            symbol: upperSym,
            interval: alert.interval ?? '15m',
            lastBarConfirmed: false,
            candles: seedCandles,
            scripts: [
              {
                indicatorId: snap.id,
                code: pineCode,
                inputOverrides: snap.pineInputs,
                skipStrategyReport: true,
              },
            ],
          }).then((evals) => {
            const ev = evals?.get(snap.id);
            if (!ev?.ok) return;
            const stratAtLast = ev.strategyEvents.filter((e) => e.time === lastBarTime);
            const prevEvents =
              prevBarTime !== lastBarTime
                ? ev.strategyEvents.filter((e) => e.time === prevBarTime)
                : [];
            const keys = [...prevEvents, ...stratAtLast].map((e) => e.eventKey).slice(-30);
            const lastStrat = stratAtLast[stratAtLast.length - 1];
            set((s) => ({
              alerts: s.alerts.map((a) =>
                a.id === alert.id && a.active
                  ? {
                      ...a,
                      lastTriggeredBarTime: lastStrat ? lastBarTime : prevBarTime,
                      lastEventKey: lastStrat?.eventKey ?? a.lastEventKey,
                      lastTriggeredEventKeys: keys.length > 0 ? keys : a.lastTriggeredEventKeys,
                    }
                  : a
              ),
            }));
          });
        }
        const summary = getAlertConditionSummary(alert);
        get().pushNotification(
          `Alert created · ${alert.indicatorTitle || alert.symbol}`,
          summary,
          'info'
        );
      },
      updateAlert: (id, patch) => {
        const existing = get().alerts.find((a) => a.id === id);
        if (!existing) return;
        const nextSymbol = (patch.symbol ?? existing.symbol).toUpperCase();
        const nextActive = patch.active ?? existing.active;
        const shouldClearTriggered =
          patch.active === true && !existing.active && Boolean(existing.triggeredAt);
        const shouldRearm =
          (patch.active === true && !existing.active) ||
          (patch.price !== undefined && patch.price !== existing.price) ||
          (patch.condition !== undefined && patch.condition !== existing.condition) ||
          nextSymbol !== existing.symbol;
        const now = Date.now();
        const nextExpiration =
          patch.expiration !== undefined
            ? patch.expiration
            : nextActive && existing.expiration && now >= existing.expiration
            ? null
            : existing.expiration;
        const mergedAlert = { ...existing, ...patch, symbol: nextSymbol };
        let seed: {
          lastTriggeredBarTime?: number;
          lastEventKey?: string;
          lastTriggeredEventKeys?: string[];
        } = {};
        if (
          shouldClearTriggered &&
          isIndicatorOrStrategyAlert(mergedAlert) &&
          mergedAlert.indicatorSnapshot
        ) {
          const entry = getSymbolCandles(nextSymbol, mergedAlert.interval);
          if (entry && entry.candles.length > 0) {
            seed = seedPineAlertStateFast(mergedAlert, entry.candles).seed;
          }
        }
        set((s) => {
          const nextAlerts = s.alerts.map((a) =>
            a.id === id
              ? {
                  ...a,
                  ...patch,
                  symbol: nextSymbol,
                  active: nextActive,
                  expiration: nextExpiration,
                  armedAt: shouldRearm ? now : (patch.armedAt ?? a.armedAt),
                  triggeredAt: shouldClearTriggered ? undefined : (patch.triggeredAt ?? a.triggeredAt),
                  lastTriggeredBarTime: shouldClearTriggered
                    ? seed.lastTriggeredBarTime
                    : (patch.lastTriggeredBarTime ?? a.lastTriggeredBarTime),
                  lastEventKey: shouldClearTriggered
                    ? seed.lastEventKey
                    : (patch.lastEventKey ?? a.lastEventKey),
                  lastTriggeredEventKeys: shouldClearTriggered
                    ? seed.lastTriggeredEventKeys
                    : (patch.lastTriggeredEventKeys ?? a.lastTriggeredEventKeys),
                }
              : a
          );
          if (
            existing.sourceDrawingId &&
            patch.price !== undefined &&
            Number.isFinite(patch.price) &&
            patch.price > 0 &&
            patch.price !== existing.price
          ) {
            const targetDrawing = s.drawings.find((d) => d.id === existing.sourceDrawingId);
            if (
              targetDrawing &&
              (targetDrawing.tool === 'hline' ||
                targetDrawing.tool === 'hray' ||
                targetDrawing.tool === 'crossline') &&
              targetDrawing.points.length > 0
            ) {
              const nextDrawings = s.drawings.map((d) =>
                d.id === targetDrawing.id
                  ? {
                      ...d,
                      points: [
                        { ...d.points[0], price: patch.price! },
                        ...d.points.slice(1),
                      ],
                    }
                  : d
              );
              return withLayoutSync(s, {
                alerts: nextAlerts,
                drawings: nextDrawings,
                alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
              });
            }
          }
          return {
            alerts: nextAlerts,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        });
        const summary = getAlertConditionSummary(mergedAlert);
        get().pushNotification(
          `Alert updated · ${mergedAlert.indicatorTitle || nextSymbol}`,
          summary,
          'info'
        );
      },
      toggleAlert: (id) =>
        set((s) => {
          if (!s.alerts.some((a) => a.id === id)) return s;
          const now = Date.now();
          return {
            alerts: s.alerts.map((a) => {
              if (a.id !== id) return a;
              const nextActive = !a.active;
              let seed: {
                lastTriggeredBarTime?: number;
                lastEventKey?: string;
                lastTriggeredEventKeys?: string[];
              } = {};
              if (nextActive && isIndicatorOrStrategyAlert(a) && a.indicatorSnapshot) {
                const entry = getSymbolCandles(a.symbol, a.interval);
                if (entry && entry.candles.length > 0) {
                  seed = seedPineAlertStateFast(a, entry.candles).seed;
                }
              }
              return {
                ...a,
                active: nextActive,
                armedAt: nextActive ? now : a.armedAt,
                triggeredAt: nextActive ? undefined : a.triggeredAt,
                lastTriggeredBarTime: nextActive
                  ? seed.lastTriggeredBarTime
                  : a.lastTriggeredBarTime,
                lastEventKey: nextActive ? seed.lastEventKey : a.lastEventKey,
                lastTriggeredEventKeys: nextActive
                  ? seed.lastTriggeredEventKeys
                  : a.lastTriggeredEventKeys,
                expiration:
                  nextActive && a.expiration && now >= a.expiration ? null : a.expiration,
              };
            }),
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      deleteAlert: (id) =>
        set((s) => {
          const nextAlerts = s.alerts.filter((a) => a.id !== id);
          if (nextAlerts.length === s.alerts.length) return s;
          return {
            alerts: nextAlerts,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      restartAllAlerts: () =>
        set((s) => {
          if (!s.alerts.some((a) => !a.active)) return s;
          const now = Date.now();
          return {
            alerts: s.alerts.map((a) => {
              if (a.active) return a;
              let seed: {
                lastTriggeredBarTime?: number;
                lastEventKey?: string;
                lastTriggeredEventKeys?: string[];
              } = {};
              if (isIndicatorOrStrategyAlert(a) && a.indicatorSnapshot) {
                const entry = getSymbolCandles(a.symbol, a.interval);
                if (entry && entry.candles.length > 0) {
                  seed = seedPineAlertStateFast(a, entry.candles).seed;
                }
              }
              return {
                ...a,
                active: true,
                armedAt: now,
                triggeredAt: undefined,
                lastTriggeredBarTime: seed.lastTriggeredBarTime ?? a.lastTriggeredBarTime,
                lastEventKey: seed.lastEventKey ?? a.lastEventKey,
                lastTriggeredEventKeys:
                  seed.lastTriggeredEventKeys ?? a.lastTriggeredEventKeys,
                expiration: a.expiration && now >= a.expiration ? null : a.expiration,
              };
            }),
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      stopAllAlerts: () =>
        set((s) => {
          if (!s.alerts.some((a) => a.active)) return s;
          return {
            alerts: s.alerts.map((a) => (a.active ? { ...a, active: false } : a)),
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      removeInactiveAlerts: () =>
        set((s) => {
          if (!s.alerts.some((a) => !a.active)) return s;
          return {
            alerts: s.alerts.filter((a) => a.active),
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      removeAllAlerts: () =>
        set((s) => {
          if (s.alerts.length === 0) return s;
          return {
            alerts: [],
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      markAllAlertLogsRead: () =>
        set((s) => {
          if (!s.alertLogs.some((l) => !l.read)) return s;
          return {
            alertLogs: s.alertLogs.map((l) => (l.read ? l : { ...l, read: true })),
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      deleteAlertLog: (id) =>
        set((s) => {
          const nextLogs = s.alertLogs.filter((l) => l.id !== id);
          if (nextLogs.length === s.alertLogs.length) return s;
          return {
            alertLogs: nextLogs,
            highlightedAlertLogIds: s.highlightedAlertLogIds.filter((hid) => hid !== id),
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      clearAlertLogs: () =>
        set((s) => {
          if (s.alertLogs.length === 0) return s;
          return {
            alertLogs: [],
            highlightedAlertLogIds: [],
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      setAlertSort: (sort) =>
        set((s) => {
          if (s.alertSort === sort) return s;
          return {
            alertSort: sort,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      setAlertLogSort: (sort) =>
        set((s) => {
          if (s.alertLogSort === sort) return s;
          return {
            alertLogSort: sort,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      setAlertStatusFilter: (filter) =>
        set((s) => {
          if (s.alertStatusFilter === filter) return s;
          return {
            alertStatusFilter: filter,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      setAlertCurrentSymbolOnly: (enabled) =>
        set((s) => {
          if (s.alertCurrentSymbolOnly === enabled) return s;
          return {
            alertCurrentSymbolOnly: enabled,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      setAlertNotificationDefaults: (patch) =>
        set((s) => {
          const next = normalizeAlertNotificationDefaults(
            { ...s.alertNotificationDefaults, ...patch },
            s.alertNotificationDefaults
          );
          if (
            next.toast === s.alertNotificationDefaults.toast &&
            next.sound === s.alertNotificationDefaults.sound &&
            next.browser === s.alertNotificationDefaults.browser &&
            next.telegram === s.alertNotificationDefaults.telegram
          ) {
            return s;
          }
          return {
            alertNotificationDefaults: next,
            alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
          };
        }),
      syncAlertsFromRemote: (incoming, options) => {
        if (!incoming || !Array.isArray(incoming.alerts) || !Array.isArray(incoming.alertLogs)) {
          return false;
        }
        const state = get();
        const incomingTs =
          typeof incoming.alertsUpdatedAt === 'number' &&
          Number.isFinite(incoming.alertsUpdatedAt)
            ? incoming.alertsUpdatedAt
            : 0;
        if (!options?.force && incomingTs <= state.alertsUpdatedAt) {
          return false;
        }

        const nextAlerts = incoming.alerts;
        const nextAlertLogs = incoming.alertLogs.slice(0, 200);
        const nextTelegramConfig =
          incoming.telegramConfig !== undefined
            ? normalizeTelegramConfig(incoming.telegramConfig, state.telegramConfig)
            : state.telegramConfig;
        const nextAlertSort =
          incoming.alertSort !== undefined
            ? normalizeAlertSort(incoming.alertSort, state.alertSort)
            : state.alertSort;
        const nextAlertLogSort =
          incoming.alertLogSort !== undefined
            ? normalizeAlertLogSort(incoming.alertLogSort, state.alertLogSort)
            : state.alertLogSort;
        const nextAlertStatusFilter =
          incoming.alertStatusFilter !== undefined
            ? normalizeAlertStatusFilter(incoming.alertStatusFilter, state.alertStatusFilter)
            : state.alertStatusFilter;
        const nextAlertCurrentSymbolOnly =
          typeof incoming.alertCurrentSymbolOnly === 'boolean'
            ? incoming.alertCurrentSymbolOnly
            : state.alertCurrentSymbolOnly;
        const nextAlertNotificationDefaults =
          incoming.alertNotificationDefaults !== undefined
            ? normalizeAlertNotificationDefaults(
                incoming.alertNotificationDefaults,
                state.alertNotificationDefaults
              )
            : state.alertNotificationDefaults;

        const sameState =
          incomingTs === state.alertsUpdatedAt &&
          nextAlertSort === state.alertSort &&
          nextAlertLogSort === state.alertLogSort &&
          nextAlertStatusFilter === state.alertStatusFilter &&
          nextAlertCurrentSymbolOnly === state.alertCurrentSymbolOnly &&
          JSON.stringify(nextAlertNotificationDefaults) ===
            JSON.stringify(state.alertNotificationDefaults) &&
          JSON.stringify(nextAlerts) === JSON.stringify(state.alerts) &&
          JSON.stringify(nextAlertLogs) === JSON.stringify(state.alertLogs) &&
          JSON.stringify(nextTelegramConfig) === JSON.stringify(state.telegramConfig);
        if (sameState) {
          return false;
        }

        const nextLogIdSet = new Set(nextAlertLogs.map((l) => l.id));
        const nextHighlighted = state.highlightedAlertLogIds.filter((hid) =>
          nextLogIdSet.has(hid)
        );
        const editingStillExists =
          !state.editingAlertId || nextAlerts.some((a) => a.id === state.editingAlertId);

        suppressPersistWrite = true;
        try {
          runWithRemoteSnapshotGuard(() => {
            set({
              alerts: nextAlerts,
              alertLogs: nextAlertLogs,
              telegramConfig: nextTelegramConfig,
              alertSort: nextAlertSort,
              alertLogSort: nextAlertLogSort,
              alertStatusFilter: nextAlertStatusFilter,
              alertCurrentSymbolOnly: nextAlertCurrentSymbolOnly,
              alertNotificationDefaults: nextAlertNotificationDefaults,
              alertsUpdatedAt: incomingTs,
              highlightedAlertLogIds: nextHighlighted,
              ...(editingStillExists
                ? {}
                : { editingAlertId: null, alertModalOpen: false, alertModalDefaults: null }),
            });
          });
        } finally {
          suppressPersistWrite = false;
        }
        return true;
      },
      setTelegramConfig: (patch) =>
        set((s) => ({
          telegramConfig: { ...s.telegramConfig, ...patch },
          alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
        })),
      evaluateIndicatorAlertsForCandles: (
        symbol,
        interval,
        candles,
        isBarClose,
        precomputedPineByAlertId
      ) => {
        if (candles.length < 2) return;
        const upperSym = symbol.toUpperCase();
        const state = get();
        const candidates = state.alerts.filter(
          (a) =>
            a.active &&
            a.symbol === upperSym &&
            isIndicatorOrStrategyAlert(a) &&
            (a.interval === undefined || a.interval === interval)
        );
        if (candidates.length === 0) return;

        const now = Date.now();
        for (const alert of candidates) {
          if (alert.expiration && now >= alert.expiration) {
            set((s) => ({
              alerts: s.alerts.map((a) =>
                a.id === alert.id ? { ...a, active: false } : a
              ),
              alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
            }));
            continue;
          }
          const triggers = evaluateIndicatorAlertOnCandles(
            alert,
            candles,
            isBarClose,
            now,
            precomputedPineByAlertId?.get(alert.id)
          );
          if (triggers.length === 0) continue;

          const freq = alert.frequency ?? 'once_per_bar';
          for (const trig of triggers) {
            const claimKey = `ind:${alert.id}:${trig.barTime}:${trig.eventKey ?? ''}`;
            if (!claimAlertTrigger(claimKey, 120_000, now)) {
              continue;
            }
            const title = getAlertDisplayTitle(alert);
            set((s) => ({
              alerts: s.alerts.map((a) => {
                if (a.id !== alert.id) return a;
                const prevKeys = a.lastTriggeredEventKeys ?? [];
                const nextKeys = trig.eventKey
                  ? [...prevKeys.filter((k) => k !== trig.eventKey), trig.eventKey].slice(-30)
                  : prevKeys;
                return {
                  ...a,
                  active: freq !== 'once',
                  triggeredAt: now,
                  lastTriggeredBarTime: trig.barTime,
                  lastEventKey: trig.eventKey,
                  lastTriggeredEventKeys: nextKeys,
                };
              }),
              alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
            }));

            const alertSnapshot = alert;
            void (async () => {
              const claimed = await claimAlertTriggerOnServer(claimKey, 15 * 60_000);
              if (!claimed) return;

              const latest = get();
              const isViewingLog =
                latest.rightPanelTab === 'alerts' && latest.alertsPanelTab === 'log';
              const logEntry: AlertLogEntry = {
                id: `alog-${now}-${Math.random().toString(36).slice(2, 6)}`,
                alertId: alertSnapshot.id,
                symbol: alertSnapshot.symbol,
                interval: alertSnapshot.interval ?? interval,
                name: alertSnapshot.name,
                condition: alertSnapshot.condition,
                targetPrice: alertSnapshot.price,
                triggerPrice: trig.triggerPrice,
                sourceKind: alertSnapshot.sourceKind,
                indicatorTitle: alertSnapshot.indicatorTitle,
                conditionSummary: trig.conditionSummary,
                message: trig.resolvedMessage,
                triggeredAt: now,
                read: isViewingLog,
              };
              set((s) => ({
                alertLogs: [logEntry, ...s.alertLogs].slice(0, 200),
                alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
              }));

              const notif = alertSnapshot.notifications;
              if (notif?.sound !== false) {
                playChime('alert');
              }
              if (notif?.toast !== false) {
                get().pushAlertPopup({
                  alertId: alertSnapshot.id,
                  title: alertSnapshot.name?.trim() || title,
                  symbol: upperSym,
                  interval: alertSnapshot.interval ?? interval,
                  conditionSummary: trig.conditionSummary,
                  triggerPrice: trig.triggerPrice,
                  message: trig.resolvedMessage,
                  triggeredAt: now,
                  sourceKind: alertSnapshot.sourceKind,
                });
              }
              if (notif?.browser) {
                sendBrowserNotification(
                  alertSnapshot.name
                    ? `${alertSnapshot.name} (${upperSym})`
                    : `${title} (${upperSym})`,
                  trig.resolvedMessage,
                  `tradeview-${alertSnapshot.id}`
                );
              }
              const tg = get().telegramConfig;
              if (notif?.telegram && tg.botToken.trim() && tg.chatId.trim()) {
                const html = formatTelegramAlertHtml({
                  title: alertSnapshot.name?.trim() || title,
                  symbol: upperSym,
                  interval: alertSnapshot.interval ?? interval,
                  sourceKind: alertSnapshot.sourceKind,
                  indicatorTitle: alertSnapshot.indicatorTitle,
                  conditionSummary: trig.conditionSummary,
                  triggerPrice: trig.triggerPrice,
                  message: trig.resolvedMessage,
                  triggeredAt: now,
                  strategyAction: trig.strategyAction,
                  strategyEventKind: trig.strategyEventKind,
                  strategyExitReason: trig.strategyExitReason,
                  strategyEntryPrice: trig.strategyEntryPrice,
                  strategyStopLoss: trig.strategyStopLoss,
                  strategyTakeProfit: trig.strategyTakeProfit,
                  strategyPnl: trig.strategyPnl,
                });
                void sendTelegramMessage(tg.botToken, tg.chatId, html).then((res) => {
                  if (!res.ok) {
                    get().pushNotification(
                      'Telegram delivery failed',
                      res.error || 'Check Bot Token and Chat ID',
                      'info'
                    );
                  }
                });
              }
            })();

            if (freq === 'once') break;
          }
        }
      },
      pushAlertPopup: (item) => {
        const id = `apop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((s) => ({
          alertPopups: [{ ...item, id }, ...s.alertPopups].slice(0, 20),
        }));
      },
      dismissAlertPopup: (id) =>
        set((s) => ({ alertPopups: s.alertPopups.filter((p) => p.id !== id) })),
      clearAlertPopups: () => set({ alertPopups: [] }),
      pushNotification: (title, body, type = 'info') => {
        const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((s) => ({
          notifications: [{ id, title, body, type, time: Date.now() }, ...s.notifications].slice(0, 6),
        }));
        window.setTimeout(() => {
          get().dismissNotification(id);
        }, 5500);
      },
      dismissNotification: (id) =>
        set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
      clearNotifications: () => set({ notifications: [] }),

      setAdminSession: (isAdmin) => {
        if (isAdmin) {
          set({ isAdminSession: true });
          return;
        }
        set((s) => ({
          isAdminSession: false,
          tradingBroker: 'paper',
          positionOrderSettings:
            s.positionOrderSettings.broker === 'binance' || s.positionOrderSettings.broker === 'mt5'
              ? { ...s.positionOrderSettings, broker: 'paper' }
              : s.positionOrderSettings,
          binanceConfig: null,
          binanceAccount: null,
          binanceLoading: false,
          binanceError: null,
          binanceRateLimitedUntil: null,
          mt5Account: null,
          mt5Loading: false,
          mt5Error: null,
        }));
      },
      setTradingBroker: (tradingBroker) =>
        set((s) => ({
          tradingBroker: !s.isAdminSession && tradingBroker !== 'paper' ? 'paper' : tradingBroker,
        })),
      setPositionOrderSettings: (patch) =>
        set((s) => {
          const next = { ...s.positionOrderSettings, ...patch };
          if (patch.slWorkingType !== undefined && patch.workingType === undefined) {
            next.workingType = patch.slWorkingType;
          } else if (patch.workingType !== undefined && patch.slWorkingType === undefined) {
            next.slWorkingType = patch.workingType;
          }
          if (!s.isAdminSession && next.broker !== 'paper') {
            next.broker = 'paper';
          }
          return { positionOrderSettings: next };
        }),
      setMt5PositionOrderSettings: (patch) =>
        set((s) => {
          const currentMt5 = getMt5OrderSettings(s.positionOrderSettings);
          const nextMt5 = normalizeMt5OrderSettings({ ...currentMt5, ...patch }, currentMt5);
          return {
            positionOrderSettings: {
              ...s.positionOrderSettings,
              mt5: nextMt5,
            },
          };
        }),
      setMt5TradingEnabled: (enabled) => {
        persistMt5TradingEnabled(enabled);
        set({
          mt5TradingEnabled: enabled,
          ...(enabled ? {} : { mt5Error: null }),
        });
      },
      refreshMt5Account: async (options) => {
        const state = get();
        if (!state.isAdminSession) return null;
        if (state.mt5Loading && !options?.force) return state.mt5Account;
        set({ mt5Loading: true });
        try {
          const snap = await fetchMt5Account({
            includeHistory: options?.includeHistory,
            days: options?.days,
          });
          const prevDeals = get().mt5Account?.deals ?? [];
          set({
            mt5Account: {
              ...snap,
              deals: options?.includeHistory ? snap.deals : snap.deals.length > 0 ? snap.deals : prevDeals,
            },
            mt5Loading: false,
            mt5Error: null,
          });
          return snap;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to reach MT5 bridge';
          set({
            mt5Loading: false,
            mt5Error: msg,
          });
          return null;
        }
      },
      setBinanceConfig: (binanceConfig) => set({ binanceConfig }),
      loadBinanceConfig: async () => {
        if (!get().isAdminSession) return null;
        try {
          const cfg = await fetchBinanceConfig();
          set({ binanceConfig: cfg });
          return cfg;
        } catch (err) {
          const status = (err as { status?: number })?.status;
          if (status === 401 || status === 403) {
            get().setAdminSession(false);
          }
          return null;
        }
      },
      refreshBinanceAccount: async (symbol, options) => {
        const state = get();
        if (!state.isAdminSession) return null;
        if (state.binanceRateLimitedUntil && Date.now() < state.binanceRateLimitedUntil) {
          const waitSec = Math.max(1, Math.ceil((state.binanceRateLimitedUntil - Date.now()) / 1000));
          set({
            binanceLoading: false,
            binanceError: `Binance API paused (${waitSec}s remaining until ${new Date(
              state.binanceRateLimitedUntil
            ).toLocaleTimeString()}).`,
          });
          return null;
        }
        let cfg = state.binanceConfig;
        if (!cfg) {
          cfg = await state.loadBinanceConfig();
        }
        if (!cfg?.configured) {
          set({
            binanceAccount: null,
            binanceLoading: false,
            binanceError: null,
            binanceRateLimitedUntil: null,
          });
          return null;
        }
        const market = state.positionOrderSettings.marketType || cfg.marketType;
        const activeSym =
          symbol ||
          (state.panes.find((p) => p.id === state.activePaneId)?.symbol ?? state.panes[0]?.symbol);
        const cleanSym =
          activeSym && !activeSym.includes('=') && !activeSym.startsWith('^')
            ? activeSym.toUpperCase().replace(/\.P$/, '')
            : undefined;
        set({ binanceLoading: true, binanceError: null });
        try {
          const snap = await fetchBinanceAccount(market, cleanSym, options);
          const prevSnap = get().binanceAccount;
          set({
            binanceAccount: snap,
            binanceLoading: false,
            binanceError: null,
            binanceRateLimitedUntil: null,
          });
          if (
            prevSnap &&
            prevSnap.market === snap.market &&
            prevSnap.mode === snap.mode &&
            snap.market === 'futures'
          ) {
            const tg = get().telegramConfig;
            const envLabel = snap.mode === 'mainnet' ? 'LIVE' : 'TESTNET';
            const posKey = (p: { symbol: string; positionSide: string; side: OrderSide }) =>
              `${p.symbol.toUpperCase()}:${(p.positionSide || 'BOTH').toUpperCase()}:${p.side}`;
            const prevMap = new Map(prevSnap.positions.map((p) => [posKey(p), p]));
            const nextMap = new Map(snap.positions.map((p) => [posKey(p), p]));
            const nextOrderIds = new Set(snap.openOrders.map((o) => o.id));
            const matchesPosSide = (ordPosSide: string | undefined, posSide: string) =>
              !ordPosSide || ordPosSide === 'BOTH' || ordPosSide === posSide;

            // Detect newly filled Binance Futures positions
            for (const [key, nextPos] of nextMap.entries()) {
              if (prevMap.has(key)) continue;
              if (consumeBinanceBotFill(nextPos.symbol, nextPos.side, nextPos.updateTime)) continue;
              const symU = nextPos.symbol.toUpperCase();
              const hadLimitDrop = prevSnap.openOrders.some(
                (o) =>
                  o.symbol.toUpperCase() === symU &&
                  !o.type.includes('TAKE_PROFIT') &&
                  !o.type.includes('STOP') &&
                  o.side === nextPos.side &&
                  matchesPosSide(o.positionSide, nextPos.positionSide) &&
                  !nextOrderIds.has(o.id)
              );
              const tpOrd = snap.openOrders.find(
                (o) =>
                  o.symbol.toUpperCase() === symU &&
                  o.type.includes('TAKE_PROFIT') &&
                  matchesPosSide(o.positionSide, nextPos.positionSide)
              );
              const slOrd = snap.openOrders.find(
                (o) =>
                  o.symbol.toUpperCase() === symU &&
                  o.type.includes('STOP') &&
                  !o.type.includes('TAKE_PROFIT') &&
                  matchesPosSide(o.positionSide, nextPos.positionSide)
              );
              const hasUpdateTime = typeof nextPos.updateTime === 'number' && nextPos.updateTime > 0;
              const fillId = hasUpdateTime
                ? String(nextPos.updateTime)
                : `${nextPos.entryPrice}:${nextPos.qty}`;
              const fillDedupKey = `bn-order:fill:${snap.mode}:${symU}:${(nextPos.positionSide || 'BOTH').toUpperCase()}:${nextPos.side}:${fillId}`;
              sendTelegramOrderNotification(tg, {
                event: hadLimitDrop ? 'fill_limit' : 'fill_market',
                broker: 'binance',
                envLabel,
                symbol: nextPos.symbol,
                side: nextPos.side,
                qty: nextPos.qty,
                entryPrice: nextPos.entryPrice,
                takeProfit: tpOrd ? tpOrd.stopPrice || tpOrd.price : undefined,
                stopLoss: slOrd ? slOrd.stopPrice || slOrd.price : undefined,
                timestamp: nextPos.updateTime || Date.now(),
                dedupKey: fillDedupKey,
                dedupTtlMs: hasUpdateTime ? 86_400_000 : 600_000,
              });
            }

            // Detect Binance Futures TP / SL closures
            const nowMs = Date.now();
            const latestTickers = get().tickers;
            for (const [key, prevPos] of prevMap.entries()) {
              if (nextMap.has(key)) continue;
              if (
                consumeBinanceManualClose(prevPos.symbol, prevPos.positionSide, prevPos.updateTime)
              ) {
                continue;
              }
              const symU = prevPos.symbol.toUpperCase();
              const prevTpOrd = prevSnap.openOrders.find(
                (o) =>
                  o.symbol.toUpperCase() === symU &&
                  o.type.includes('TAKE_PROFIT') &&
                  matchesPosSide(o.positionSide, prevPos.positionSide)
              );
              const prevSlOrd = prevSnap.openOrders.find(
                (o) =>
                  o.symbol.toUpperCase() === symU &&
                  o.type.includes('STOP') &&
                  !o.type.includes('TAKE_PROFIT') &&
                  matchesPosSide(o.positionSide, prevPos.positionSide)
              );
              const tpPrice = prevTpOrd ? prevTpOrd.stopPrice || prevTpOrd.price : undefined;
              const slPrice = prevSlOrd ? prevSlOrd.stopPrice || prevSlOrd.price : undefined;
              if (!tpPrice && !slPrice) continue;

              const oppSide: OrderSide = prevPos.side === 'buy' ? 'sell' : 'buy';
              const recentTrades = snap.trades.filter(
                (t) =>
                  t.symbol.toUpperCase() === symU &&
                  t.side === oppSide &&
                  t.realizedPnl !== 0 &&
                  nowMs - t.time <= 120_000
              );
              let actualExitPrice: number | undefined;
              let actualRealizedPnl: number | undefined;
              if (recentTrades.length > 0) {
                const totalQty = recentTrades.reduce((sum, t) => sum + t.qty, 0);
                if (totalQty > 0) {
                  actualExitPrice =
                    recentTrades.reduce((sum, t) => sum + t.price * t.qty, 0) / totalQty;
                }
                actualRealizedPnl = recentTrades.reduce((sum, t) => sum + t.realizedPnl, 0);
              }

              const refPrice =
                actualExitPrice ??
                latestTickers[`${symU}.P`]?.price ??
                latestTickers[symU]?.price ??
                prevPos.markPrice;
              const isBuy = prevPos.side === 'buy';
              let hitEvent: 'tp' | 'sl' | null = null;
              if (tpPrice && slPrice) {
                const distTp = Math.abs(refPrice - tpPrice);
                const distSl = Math.abs(refPrice - slPrice);
                hitEvent = distTp <= distSl ? 'tp' : 'sl';
              } else if (tpPrice) {
                if (isBuy ? refPrice >= tpPrice * 0.995 : refPrice <= tpPrice * 1.005) {
                  hitEvent = 'tp';
                }
              } else if (slPrice) {
                if (isBuy ? refPrice <= slPrice * 1.005 : refPrice >= slPrice * 0.995) {
                  hitEvent = 'sl';
                }
              }

              if (hitEvent) {
                const exitPrice = actualExitPrice ?? (hitEvent === 'tp' ? tpPrice! : slPrice!);
                const pnl =
                  actualRealizedPnl ??
                  (isBuy
                    ? (exitPrice - prevPos.entryPrice) * prevPos.qty
                    : (prevPos.entryPrice - exitPrice) * prevPos.qty);
                const pnlPct =
                  prevPos.entryPrice > 0
                    ? ((isBuy
                        ? exitPrice - prevPos.entryPrice
                        : prevPos.entryPrice - exitPrice) /
                        prevPos.entryPrice) *
                      100
                    : 0;
                const hasPrevUpdateTime =
                  typeof prevPos.updateTime === 'number' && prevPos.updateTime > 0;
                const closeId = hasPrevUpdateTime
                  ? String(prevPos.updateTime)
                  : `${prevPos.entryPrice}:${prevPos.qty}`;
                const closeDedupKey = `bn-order:close:${snap.mode}:${symU}:${(prevPos.positionSide || 'BOTH').toUpperCase()}:${prevPos.side}:${closeId}`;
                sendTelegramOrderNotification(tg, {
                  event: hitEvent,
                  broker: 'binance',
                  envLabel,
                  symbol: prevPos.symbol,
                  side: prevPos.side,
                  qty: prevPos.qty,
                  entryPrice: prevPos.entryPrice,
                  exitPrice,
                  pnl,
                  pnlPct,
                  timestamp: nowMs,
                  dedupKey: closeDedupKey,
                  dedupTtlMs: hasPrevUpdateTime ? 86_400_000 : 600_000,
                });
              }
            }
          }
          return snap;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to load Binance account';
          const reqErr = err as {
            status?: number;
            code?: number;
            retryAfterSec?: number;
            retryAfterMs?: number;
          };
          if (reqErr?.status === 401 || reqErr?.status === 403) {
            get().setAdminSession(false);
            return null;
          }
          const now = Date.now();
          let untilMs: number | null = null;
          if (typeof reqErr?.retryAfterMs === 'number' && reqErr.retryAfterMs > now) {
            untilMs = reqErr.retryAfterMs;
          } else if (typeof reqErr?.retryAfterSec === 'number' && reqErr.retryAfterSec > 0) {
            untilMs = now + reqErr.retryAfterSec * 1000;
          } else {
            const match = msg.match(/banned until (\d{10,15})/i);
            if (match) {
              const parsed = Number(match[1]);
              if (Number.isFinite(parsed) && parsed > now) untilMs = parsed;
            } else if (
              reqErr?.status === 429 ||
              reqErr?.status === 418 ||
              reqErr?.code === -1003
            ) {
              untilMs = now + (reqErr?.status === 418 ? 120_000 : 60_000);
            }
          }
          set({
            binanceLoading: false,
            binanceError: msg,
            binanceRateLimitedUntil: untilMs,
          });
          return null;
        }
      },

      placeOrder: ({
        symbol,
        side,
        type,
        qty,
        price,
        takeProfit,
        stopLoss,
        breakevenOnSl,
        openBottomPanel,
        skipOrderTelegram,
      }) => {
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) return;
        const sym = symbol.toUpperCase();
        const shouldOpenPanel = openBottomPanel !== false;

        if (type === 'market') {
          const openedAt = Date.now();
          const posId = `pos-${openedAt}-${Math.random().toString(36).slice(2, 6)}`;
          const drwId = `drw-pos-${openedAt}-${Math.random().toString(36).slice(2, 6)}`;
          const tpVal = takeProfit && takeProfit > 0 ? takeProfit : undefined;
          const slVal = stopLoss && stopLoss > 0 ? stopLoss : undefined;
          const tool: 'long_position' | 'short_position' =
            side === 'buy' ? 'long_position' : 'short_position';
          const curState = get();
          const resolvedStyle = resolveDrawingStyle(tool, curState.drawingToolDefaults[tool]);
          const pane =
            curState.panes.find((p) => p.symbol === sym) ??
            curState.panes.find((p) => p.id === curState.activePaneId) ??
            curState.panes[0];
          const candleEntry = getSymbolCandles(sym, pane?.interval);
          const stepSec = candleEntry?.interval
            ? INTERVAL_SECONDS[candleEntry.interval]
            : pane?.interval
            ? INTERVAL_SECONDS[pane.interval]
            : 3600;
          const startT = resolveFillCandleTime(candleEntry?.candles, openedAt, stepSec);
          const endT = startT + 20 * stepSec;
          const linkedDrawing: DrawingObject = {
            id: drwId,
            symbol: sym,
            tool,
            points: [
              { time: startT, price },
              { time: endT, price: tpVal ?? price },
              { time: startT, price: slVal ?? price },
            ],
            ...resolvedStyle,
            showLabels: false,
            linkedPositionId: posId,
            fromFilledOrder: true,
            visible: true,
            locked: false,
          };
          const position: PaperPosition = {
            id: posId,
            symbol: sym,
            side,
            qty,
            entryPrice: price,
            takeProfit: tpVal,
            stopLoss: slVal,
            breakevenOnSl: Boolean(breakevenOnSl),
            linkedDrawingId: drwId,
            openedAt,
          };
          set((s) =>
            withLayoutSync(s, {
              positions: [position, ...s.positions],
              paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
              drawings: [...s.drawings, linkedDrawing],
              ...(shouldOpenPanel
                ? {
                    bottomPanelOpen: true,
                    bottomPanelTab: 'positions' as const,
                  }
                : {}),
            })
          );
          playChime('order');
          get().pushNotification(
            `${side === 'buy' ? 'BUY' : 'SELL'} Market filled · ${sym}`,
            `${qty} @ ${formatPrice(price)}`,
            'order'
          );
          if (!skipOrderTelegram) {
            sendTelegramOrderNotification(get().telegramConfig, {
              event: 'fill_market',
              broker: 'paper',
              symbol: sym,
              side,
              qty,
              entryPrice: price,
              takeProfit: tpVal,
              stopLoss: slVal,
              timestamp: openedAt,
              dedupKey: `paper-order:fill:${posId}`,
              dedupTtlMs: 60_000,
            });
          }
        } else {
          const order: PaperOrder = {
            id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            symbol: sym,
            side,
            type,
            qty,
            price,
            takeProfit: takeProfit && takeProfit > 0 ? takeProfit : undefined,
            stopLoss: stopLoss && stopLoss > 0 ? stopLoss : undefined,
            breakevenOnSl: Boolean(breakevenOnSl),
            createdAt: Date.now(),
          };
          set((s) =>
            shouldOpenPanel
              ? {
                  openOrders: [order, ...s.openOrders],
                  paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
                  bottomPanelOpen: true,
                  bottomPanelTab: 'orders',
                }
              : {
                  openOrders: [order, ...s.openOrders],
                  paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
                }
          );
          get().pushNotification(
            `${side === 'buy' ? 'BUY' : 'SELL'} Limit placed · ${sym}`,
            `${qty} @ ${formatPrice(price)}`,
            'info'
          );
        }
      },
      closePosition: (positionId, exitPrice, reason = 'manual') => {
        const pos = get().positions.find((p) => p.id === positionId);
        if (!pos) return;
        const pnl =
          pos.side === 'buy'
            ? (exitPrice - pos.entryPrice) * pos.qty
            : (pos.entryPrice - exitPrice) * pos.qty;
        const record: PaperTradeHistory = {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbol: pos.symbol,
          side: pos.side,
          qty: pos.qty,
          entryPrice: pos.entryPrice,
          exitPrice,
          pnl,
          reason,
          openedAt: pos.openedAt,
          closedAt: Date.now(),
        };
        set((s) => {
          const nextDrawings: DrawingObject[] = [];
          let drawingsChanged = false;
          for (const d of s.drawings) {
            if (d.linkedPositionId === positionId || (pos.linkedDrawingId && d.id === pos.linkedDrawingId)) {
              drawingsChanged = true;
              const entryP = d.points[0]?.price ?? 0;
              const tpP = d.points[1]?.price ?? entryP;
              const slP = d.points[2]?.price ?? entryP;
              const hasTp = Math.abs(tpP - entryP) > 1e-12;
              const hasSl = Math.abs(slP - entryP) > 1e-12;
              if (!hasTp && !hasSl) {
                continue; // remove empty placeholder drawing
              }
              nextDrawings.push({
                ...d,
                linkedPositionId: undefined,
                fromFilledOrder: true,
              });
            } else {
              nextDrawings.push(d);
            }
          }
          const basePatch: Partial<TradeStore> = {
            positions: s.positions.filter((p) => p.id !== positionId),
            orderHistory: [record, ...s.orderHistory].slice(0, 200),
            balance: s.balance + pnl,
            realizedPnl: s.realizedPnl + pnl,
            paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
          };
          return drawingsChanged ? withLayoutSync(s, { ...basePatch, drawings: nextDrawings }) : basePatch;
        });
        playChime('order');
        const isBreakevenExit =
          Boolean(pos.breakevenLimitPrice && pos.breakevenLimitPrice > 0) &&
          Math.abs(exitPrice - (pos.breakevenLimitPrice ?? 0)) < 1e-9;
        const reasonText = isBreakevenExit
          ? 'Breakeven Limit'
          : reason === 'tp'
          ? 'Take Profit'
          : reason === 'sl'
          ? 'Stop Loss'
          : 'Closed';
        get().pushNotification(
          `${reasonText} · ${pos.symbol}`,
          `${pos.side.toUpperCase()} ${pos.qty} @ ${formatPrice(exitPrice)} (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)})`,
          'order'
        );
        if (reason === 'tp' || reason === 'sl') {
          const pnlPct =
            pos.entryPrice > 0
              ? ((pos.side === 'buy'
                  ? exitPrice - pos.entryPrice
                  : pos.entryPrice - exitPrice) /
                  pos.entryPrice) *
                100
              : 0;
          sendTelegramOrderNotification(get().telegramConfig, {
            event: reason,
            broker: 'paper',
            symbol: pos.symbol,
            side: pos.side,
            qty: pos.qty,
            entryPrice: pos.entryPrice,
            exitPrice,
            pnl,
            pnlPct,
            timestamp: Date.now(),
            dedupKey: `paper-order:close:${pos.id}`,
            dedupTtlMs: 86_400_000,
          });
        }
      },
      cancelOrder: (orderId) =>
        set((s) => {
          const nextOpenOrders = s.openOrders.filter((o) => o.id !== orderId);
          if (nextOpenOrders.length === s.openOrders.length) return {};
          return {
            openOrders: nextOpenOrders,
            paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
          };
        }),
      updateOrderPrice: (orderId, newPrice) => {
        if (!Number.isFinite(newPrice) || newPrice <= 0) return;
        set((s) => {
          let changed = false;
          const nextOpenOrders = s.openOrders.map((o) => {
            if (o.id === orderId) {
              if (o.price === newPrice) return o;
              changed = true;
              return { ...o, price: newPrice };
            }
            return o;
          });
          if (!changed) return {};
          return {
            openOrders: nextOpenOrders,
            paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
          };
        });
      },
      updatePositionTpSl: (positionId, patch) => {
        set((s) => {
          const pos = s.positions.find((p) => p.id === positionId);
          if (!pos) return {};
          const nextTp =
            patch.takeProfit === undefined
              ? pos.takeProfit
              : patch.takeProfit === null || !Number.isFinite(patch.takeProfit) || patch.takeProfit <= 0
              ? undefined
              : patch.takeProfit;
          const nextSl =
            patch.stopLoss === undefined
              ? pos.stopLoss
              : patch.stopLoss === null || !Number.isFinite(patch.stopLoss) || patch.stopLoss <= 0
              ? undefined
              : patch.stopLoss;
          const nextBeOnSl =
            patch.breakevenOnSl === undefined ? pos.breakevenOnSl : Boolean(patch.breakevenOnSl);
          const nextBeLimitPrice =
            patch.breakevenLimitPrice !== undefined
              ? patch.breakevenLimitPrice === null ||
                !Number.isFinite(patch.breakevenLimitPrice) ||
                patch.breakevenLimitPrice <= 0
                ? undefined
                : patch.breakevenLimitPrice
              : patch.stopLoss !== undefined && nextSl !== undefined
              ? undefined
              : pos.breakevenLimitPrice;
          const nextPositions = s.positions.map((p) =>
            p.id === positionId
              ? {
                  ...p,
                  takeProfit: nextTp,
                  stopLoss: nextSl,
                  breakevenOnSl: nextBeOnSl,
                  breakevenLimitPrice: nextBeLimitPrice,
                }
              : p
          );
          const pane =
            s.panes.find((p) => p.symbol === pos.symbol) ??
            s.panes.find((p) => p.id === s.activePaneId) ??
            s.panes[0];
          const candleEntry = getSymbolCandles(pos.symbol, pane?.interval);
          const stepSec = candleEntry?.interval
            ? INTERVAL_SECONDS[candleEntry.interval]
            : pane?.interval
            ? INTERVAL_SECONDS[pane.interval]
            : 3600;
          const fillTime = resolveFillCandleTime(candleEntry?.candles, pos.openedAt, stepSec);
          let drawingsChanged = false;
          const nextDrawings = s.drawings.map((d) => {
            if (
              d.linkedPositionId === positionId ||
              (pos.linkedDrawingId && d.id === pos.linkedDrawingId)
            ) {
              if (d.points.length < 3) return d;
              drawingsChanged = true;
              const entryP = pos.entryPrice;
              const startT = d.points[0].time < fillTime - stepSec ? fillTime : d.points[0].time;
              const widthSec = Math.max(stepSec, d.points[1].time - d.points[0].time);
              const endT = startT + widthSec;
              return {
                ...d,
                linkedPositionId: positionId,
                points: [
                  { time: startT, price: entryP },
                  { time: endT, price: nextTp ?? entryP },
                  { time: startT, price: nextSl ?? entryP },
                ],
              };
            }
            return d;
          });
          if (drawingsChanged) {
            return withLayoutSync(s, {
              positions: nextPositions,
              paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
              drawings: nextDrawings,
            });
          }
          return {
            positions: nextPositions,
            paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
          };
        });
      },
      ensurePositionDrawing: ({
        linkedPositionId,
        symbol,
        side,
        entryPrice,
        takeProfit,
        stopLoss,
        entryTime,
        stepSec,
      }) => {
        const sym = symbol.toUpperCase();
        const state = get();
        const pane =
          state.panes.find((p) => p.symbol === sym) ??
          state.panes.find((p) => p.id === state.activePaneId) ??
          state.panes[0];
        const candleEntry = getSymbolCandles(sym, pane?.interval);
        const resolvedStep =
          stepSec && stepSec > 0
            ? stepSec
            : candleEntry?.interval
            ? INTERVAL_SECONDS[candleEntry.interval]
            : pane?.interval
            ? INTERVAL_SECONDS[pane.interval]
            : 3600;
        const isExternalPos =
          linkedPositionId.startsWith('binance:') || linkedPositionId.startsWith('mt5:');
        const paperPos = isExternalPos
          ? undefined
          : state.positions.find((p) => p.id === linkedPositionId);
        const paperFillTime = paperPos
          ? resolveFillCandleTime(candleEntry?.candles, paperPos.openedAt, resolvedStep)
          : undefined;

        const existing = state.drawings.find((d) => d.linkedPositionId === linkedPositionId);
        if (existing) {
          const nextTp = takeProfit && takeProfit > 0 ? takeProfit : entryPrice;
          const nextSl = stopLoss && stopLoss > 0 ? stopLoss : entryPrice;
          const curStartT = existing.points[0]?.time ?? 0;
          const curEndT = existing.points[1]?.time ?? curStartT + 20 * resolvedStep;
          const curSlT = existing.points[2]?.time ?? curStartT;
          const startT =
            paperFillTime !== undefined &&
            existing.points.length >= 3 &&
            curStartT < paperFillTime - resolvedStep
              ? paperFillTime
              : curStartT;
          const existingWidth = curEndT - curStartT;
          const widthSec =
            existing.points.length >= 3 && existingWidth > 0
              ? existingWidth
              : Math.max(resolvedStep, 20 * resolvedStep);
          const endT = startT + widthSec;
          const needUpdate =
            !existing.fromFilledOrder ||
            existing.points.length < 3 ||
            Math.abs(existing.points[0].price - entryPrice) > 1e-12 ||
            Math.abs(existing.points[1].price - nextTp) > 1e-12 ||
            Math.abs(existing.points[2].price - nextSl) > 1e-12 ||
            curStartT !== startT ||
            curEndT !== endT ||
            curSlT !== startT;
          if (needUpdate) {
            set((s) => {
              const nextDrawings = s.drawings.map((d) => {
                if (d.id !== existing.id || d.points.length < 3) return d;
                return {
                  ...d,
                  fromFilledOrder: true,
                  points: [
                    { time: startT, price: entryPrice },
                    { time: endT, price: nextTp },
                    { time: startT, price: nextSl },
                  ],
                };
              });
              let paperLinkedChanged = false;
              const nextPositions = isExternalPos
                ? s.positions
                : s.positions.map((p) => {
                    if (p.id === linkedPositionId && p.linkedDrawingId !== existing.id) {
                      paperLinkedChanged = true;
                      return { ...p, linkedDrawingId: existing.id };
                    }
                    return p;
                  });
              return withLayoutSync(s, {
                drawings: nextDrawings,
                positions: nextPositions,
                ...(paperLinkedChanged
                  ? { paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt) }
                  : {}),
              });
            });
          }
          return existing.id;
        }

        const tool: 'long_position' | 'short_position' =
          side === 'buy' ? 'long_position' : 'short_position';
        const resolvedStyle = resolveDrawingStyle(tool, state.drawingToolDefaults[tool]);
        const startT =
          entryTime && entryTime > 0
            ? entryTime
            : paperFillTime !== undefined
            ? paperFillTime
            : resolveFillCandleTime(candleEntry?.candles, undefined, resolvedStep);
        const endT = startT + 20 * resolvedStep;
        const tpPrice = takeProfit && takeProfit > 0 ? takeProfit : entryPrice;
        const slPrice = stopLoss && stopLoss > 0 ? stopLoss : entryPrice;
        let newId = `drw-pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        if (linkedPositionId.startsWith('binance:') && entryTime && entryTime > 0) {
          const safeKey = linkedPositionId.replace(/[^a-zA-Z0-9_-]/g, '_');
          const deterministicId = `drw-pos-bn-${safeKey}-${Math.round(entryPrice * 1e6)}`;
          if (!state.drawings.some((d) => d.id === deterministicId)) {
            newId = deterministicId;
          }
        } else if (linkedPositionId.startsWith('mt5:')) {
          const safeKey = linkedPositionId.replace(/[^a-zA-Z0-9_-]/g, '_');
          const deterministicId = `drw-pos-mt5-${safeKey}`;
          if (!state.drawings.some((d) => d.id === deterministicId)) {
            newId = deterministicId;
          }
        }
        const drawing: DrawingObject = {
          id: newId,
          symbol: sym,
          tool,
          points: [
            { time: startT, price: entryPrice },
            { time: endT, price: tpPrice },
            { time: startT, price: slPrice },
          ],
          ...resolvedStyle,
          showLabels: false,
          linkedPositionId,
          fromFilledOrder: true,
          visible: true,
          locked: false,
        };
        set((s) => {
          let paperLinkedChanged = false;
          const nextPositions = isExternalPos
            ? s.positions
            : s.positions.map((p) => {
                if (p.id === linkedPositionId && p.linkedDrawingId !== newId) {
                  paperLinkedChanged = true;
                  return { ...p, linkedDrawingId: newId };
                }
                return p;
              });
          return withLayoutSync(s, {
            drawings: [...s.drawings, drawing],
            positions: nextPositions,
            ...(paperLinkedChanged
              ? { paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt) }
              : {}),
          });
        });
        return newId;
      },
      unlinkClosedBinancePositionDrawings: (_symbol, binanceSymbol, activePositionKeys) => {
        const prefix = `binance:${binanceSymbol.toUpperCase()}:`;
        const activeSet = new Set(activePositionKeys);
        set((s) => {
          let changed = false;
          const nextDrawings: DrawingObject[] = [];
          for (const d of s.drawings) {
            if (
              d.linkedPositionId &&
              d.linkedPositionId.startsWith(prefix) &&
              !activeSet.has(d.linkedPositionId)
            ) {
              changed = true;
              const entryP = d.points[0]?.price ?? 0;
              const tpP = d.points[1]?.price ?? entryP;
              const slP = d.points[2]?.price ?? entryP;
              const hasTp = Math.abs(tpP - entryP) > 1e-12;
              const hasSl = Math.abs(slP - entryP) > 1e-12;
              if (!hasTp && !hasSl) {
                continue;
              }
              nextDrawings.push({
                ...d,
                linkedPositionId: undefined,
                fromFilledOrder: true,
              });
            } else {
              nextDrawings.push(d);
            }
          }
          if (!changed) return s;
          return withLayoutSync(s, { drawings: nextDrawings });
        });
      },
      unlinkClosedMt5PositionDrawings: (symbol, activePositionKeys) => {
        const activeSet = new Set(activePositionKeys);
        set((s) => {
          let changed = false;
          const nextDrawings: DrawingObject[] = [];
          for (const d of s.drawings) {
            if (
              d.symbol === symbol &&
              d.linkedPositionId &&
              d.linkedPositionId.startsWith('mt5:') &&
              !activeSet.has(d.linkedPositionId)
            ) {
              changed = true;
              const entryP = d.points[0]?.price ?? 0;
              const tpP = d.points[1]?.price ?? entryP;
              const slP = d.points[2]?.price ?? entryP;
              const hasTp = Math.abs(tpP - entryP) > 1e-12;
              const hasSl = Math.abs(slP - entryP) > 1e-12;
              if (!hasTp && !hasSl) {
                continue;
              }
              nextDrawings.push({
                ...d,
                linkedPositionId: undefined,
                fromFilledOrder: true,
              });
            } else {
              nextDrawings.push(d);
            }
          }
          if (!changed) return s;
          return withLayoutSync(s, { drawings: nextDrawings });
        });
      },
      resetPaperAccount: () => {
        set({
          tradingBroker: 'paper',
      positionOrderSettings: {
        ...DEFAULT_POSITION_ORDER_SETTINGS,
        mt5: { ...DEFAULT_MT5_POSITION_ORDER_SETTINGS },
      },
      binanceConfig: null,
      binanceAccount: null,
      binanceLoading: false,
      binanceError: null,
      binanceRateLimitedUntil: null,
      mt5TradingEnabled: isMt5TradingEnabled(),
      mt5Account: null,
      mt5Loading: false,
      mt5Error: null,
      balance: INITIAL_BALANCE,
          realizedPnl: 0,
          positions: [],
          openOrders: [],
          orderHistory: [],
          paperTradingUpdatedAt: nextPaperTradingUpdatedAt(get().paperTradingUpdatedAt),
        });
        get().pushNotification('Paper account reset', 'Balance restored to $100,000.00', 'info');
      },

      processPriceTick: (symbol, price, candle) => {
        const prev = lastPriceSeen.get(symbol);
        lastPriceSeen.set(symbol, price);

        const state = get();
        const activeAlerts = state.alerts.filter(
          (a) => a.active && a.symbol === symbol && !isIndicatorOrStrategyAlert(a)
        );
        if (activeAlerts.length > 0) {
          const now = Date.now();
          for (const alert of activeAlerts) {
            if (alert.expiration && now >= alert.expiration) {
              set((s) => ({
                alerts: s.alerts.map((a) =>
                  a.id === alert.id ? { ...a, active: false } : a
                ),
                alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
              }));
              continue;
            }
            const freq = alert.frequency ?? 'once';
            let triggered = false;
            let triggerPrice = price;
            switch (alert.condition) {
              case 'crossing':
                triggered =
                  prev !== undefined &&
                  ((prev < alert.price && price >= alert.price) ||
                    (prev > alert.price && price <= alert.price));
                break;
              case 'crossing_up':
                triggered = prev !== undefined && prev < alert.price && price >= alert.price;
                break;
              case 'crossing_down':
                triggered = prev !== undefined && prev > alert.price && price <= alert.price;
                break;
              case 'greater_than':
                triggered =
                  price >= alert.price &&
                  (freq === 'once' ||
                    !alert.triggeredAt ||
                    (prev !== undefined && prev < alert.price) ||
                    now - alert.triggeredAt >= 15000);
                break;
              case 'less_than':
                triggered =
                  price <= alert.price &&
                  (freq === 'once' ||
                    !alert.triggeredAt ||
                    (prev !== undefined && prev > alert.price) ||
                    now - alert.triggeredAt >= 15000);
                break;
            }

            if (
              !triggered &&
              candle &&
              Number.isFinite(candle.high) &&
              Number.isFinite(candle.low) &&
              Number.isFinite(candle.open) &&
              Number.isFinite(candle.close) &&
              Number.isFinite(candle.time)
            ) {
              const target = alert.price;
              const armedAt = alert.armedAt ?? alert.createdAt;
              const effectiveStartMs = alert.triggeredAt
                ? Math.max(armedAt, alert.triggeredAt)
                : armedAt;
              const candleOpenMs = (candle.time - (candle.timeOffsetSec ?? 0)) * 1000;
              const isFreshCandle = candleOpenMs >= effectiveStartMs;
              const hasNewHigh = candle.prevHigh !== undefined && candle.high > candle.prevHigh;
              const hasNewLow = candle.prevLow !== undefined && candle.low < candle.prevLow;
              const canRepeatNow =
                freq === 'once' || !alert.triggeredAt || now - alert.triggeredAt >= 15000;

              if (isFreshCandle) {
                const rangeLow = prev !== undefined ? Math.min(prev, candle.low) : candle.low;
                const rangeHigh = prev !== undefined ? Math.max(prev, candle.high) : candle.high;
                switch (alert.condition) {
                  case 'crossing': {
                    const crossedUp = rangeLow < target && rangeHigh >= target;
                    const crossedDown = rangeHigh > target && rangeLow <= target;
                    if (crossedUp || crossedDown) {
                      triggered = true;
                      if (crossedUp && crossedDown) {
                        triggerPrice = candle.open <= target ? candle.high : candle.low;
                      } else {
                        triggerPrice = crossedUp ? candle.high : candle.low;
                      }
                    }
                    break;
                  }
                  case 'crossing_up': {
                    const startedBelow =
                      (prev !== undefined && prev < target) ||
                      candle.open < target ||
                      (candle.low < target && candle.close >= target);
                    if (startedBelow && candle.high >= target) {
                      triggered = true;
                      triggerPrice = candle.high;
                    }
                    break;
                  }
                  case 'crossing_down': {
                    const startedAbove =
                      (prev !== undefined && prev > target) ||
                      candle.open > target ||
                      (candle.high > target && candle.close <= target);
                    if (startedAbove && candle.low <= target) {
                      triggered = true;
                      triggerPrice = candle.low;
                    }
                    break;
                  }
                  case 'greater_than':
                    if (candle.high >= target && canRepeatNow) {
                      triggered = true;
                      triggerPrice = candle.high;
                    }
                    break;
                  case 'less_than':
                    if (candle.low <= target && canRepeatNow) {
                      triggered = true;
                      triggerPrice = candle.low;
                    }
                    break;
                }
              } else {
                switch (alert.condition) {
                  case 'crossing': {
                    const upHit =
                      hasNewHigh &&
                      ((prev !== undefined && prev < target) || candle.prevHigh! < target) &&
                      candle.high >= target;
                    const downHit =
                      hasNewLow &&
                      ((prev !== undefined && prev > target) || candle.prevLow! > target) &&
                      candle.low <= target;
                    if (upHit || downHit) {
                      triggered = true;
                      triggerPrice = upHit ? candle.high : candle.low;
                    }
                    break;
                  }
                  case 'crossing_up':
                    if (
                      hasNewHigh &&
                      ((prev !== undefined && prev < target) || candle.prevHigh! < target) &&
                      candle.high >= target
                    ) {
                      triggered = true;
                      triggerPrice = candle.high;
                    }
                    break;
                  case 'crossing_down':
                    if (
                      hasNewLow &&
                      ((prev !== undefined && prev > target) || candle.prevLow! > target) &&
                      candle.low <= target
                    ) {
                      triggered = true;
                      triggerPrice = candle.low;
                    }
                    break;
                  case 'greater_than':
                    if (hasNewHigh && candle.high >= target && canRepeatNow) {
                      triggered = true;
                      triggerPrice = candle.high;
                    }
                    break;
                  case 'less_than':
                    if (hasNewLow && candle.low <= target && canRepeatNow) {
                      triggered = true;
                      triggerPrice = candle.low;
                    }
                    break;
                }
              }
            }

            if (triggered) {
              const firedTriggerPrice = triggerPrice;
              const claimKey =
                freq === 'once'
                  ? `price-once:${alert.id}`
                  : `price-rep:${alert.id}:${Math.floor(now / 15000)}`;
              const claimWindowMs = freq === 'once' ? 60_000 : 15_000;
              if (!claimAlertTrigger(claimKey, claimWindowMs, now)) {
                continue;
              }
              set((s) => ({
                alerts: s.alerts.map((a) =>
                  a.id === alert.id
                    ? {
                        ...a,
                        active: freq === 'every_time',
                        triggeredAt: now,
                      }
                    : a
                ),
                alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
              }));

              const alertSnapshot = alert;
              const serverClaimTtl = freq === 'once' ? 15 * 60_000 : 15_000;
              void (async () => {
                const claimed = await claimAlertTriggerOnServer(claimKey, serverClaimTtl);
                if (!claimed) return;

                const latest = get();
                const isViewingLog =
                  latest.rightPanelTab === 'alerts' && latest.alertsPanelTab === 'log';
                const meta = getAlertConditionMeta(alertSnapshot.condition);
                const rawMessage =
                  alertSnapshot.message ||
                  `${symbol} ${meta.verb} ${formatPrice(alertSnapshot.price)}`;
                const barEntry = getSymbolCandles(symbol, alertSnapshot.interval);
                const lastBar = barEntry?.candles[barEntry.candles.length - 1];
                const message = lastBar
                  ? resolveAlertPlaceholders(rawMessage, {
                      symbol,
                      interval: alertSnapshot.interval,
                      candle: lastBar,
                    })
                  : rawMessage;
                const conditionSummary = getAlertConditionSummary(alertSnapshot);
                const logEntry: AlertLogEntry = {
                  id: `alog-${now}-${Math.random().toString(36).slice(2, 6)}`,
                  alertId: alertSnapshot.id,
                  symbol: alertSnapshot.symbol,
                  interval: alertSnapshot.interval,
                  name: alertSnapshot.name,
                  condition: alertSnapshot.condition,
                  targetPrice: alertSnapshot.price,
                  triggerPrice: firedTriggerPrice,
                  sourceKind: 'price',
                  conditionSummary,
                  message,
                  triggeredAt: now,
                  read: isViewingLog,
                };
                set((s) => ({
                  alertLogs: [logEntry, ...s.alertLogs].slice(0, 200),
                  alertsUpdatedAt: nextAlertsUpdatedAt(s.alertsUpdatedAt),
                }));
                const notif = alertSnapshot.notifications;
                if (notif?.sound !== false) {
                  playChime('alert');
                }
                if (notif?.toast !== false) {
                  get().pushAlertPopup({
                    alertId: alertSnapshot.id,
                    title: alertSnapshot.name?.trim() || getAlertDisplayTitle(alertSnapshot),
                    symbol,
                    interval: alertSnapshot.interval,
                    conditionSummary,
                    triggerPrice: firedTriggerPrice,
                    message,
                    triggeredAt: now,
                    sourceKind: 'price',
                  });
                }
                if (notif?.browser) {
                  sendBrowserNotification(
                    alertSnapshot.name
                      ? `${alertSnapshot.name} (${symbol})`
                      : `Alert triggered (${symbol})`,
                    message,
                    `tradeview-${alertSnapshot.id}`
                  );
                }
                const tg = get().telegramConfig;
                if (notif?.telegram && tg.botToken.trim() && tg.chatId.trim()) {
                  const html = formatTelegramAlertHtml({
                    title: alertSnapshot.name?.trim() || `Alert triggered · ${symbol}`,
                    symbol,
                    interval: alertSnapshot.interval,
                    sourceKind: 'price',
                    conditionSummary,
                    triggerPrice: firedTriggerPrice,
                    message,
                    triggeredAt: now,
                  });
                  void sendTelegramMessage(tg.botToken, tg.chatId, html).then((res) => {
                    if (!res.ok) {
                      get().pushNotification(
                        'Telegram delivery failed',
                        res.error || 'Check Bot Token and Chat ID',
                        'info'
                      );
                    }
                  });
                }
              })();
            }
          }
        }

        const orders = state.openOrders.filter((o) => o.symbol === symbol);
        if (orders.length > 0 && prev !== undefined) {
          for (const o of orders) {
            const fillBuy = o.side === 'buy' && price <= o.price;
            const fillSell = o.side === 'sell' && price >= o.price;
            if (fillBuy || fillSell) {
              if (!claimAlertTrigger(`paper-fill:${o.id}`, 30_000)) {
                continue;
              }
              const posId = `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const drwId = `drw-pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const tool: 'long_position' | 'short_position' =
                o.side === 'buy' ? 'long_position' : 'short_position';
              const curState = get();
              const resolvedStyle = resolveDrawingStyle(tool, curState.drawingToolDefaults[tool]);
              const pane =
                curState.panes.find((p) => p.symbol === o.symbol) ??
                curState.panes.find((p) => p.id === curState.activePaneId) ??
                curState.panes[0];
              const candleEntry = getSymbolCandles(o.symbol, pane?.interval);
              const stepSec = candleEntry?.interval
                ? INTERVAL_SECONDS[candleEntry.interval]
                : pane?.interval
                ? INTERVAL_SECONDS[pane.interval]
                : 3600;
              const startT = resolveFillCandleTime(candleEntry?.candles, undefined, stepSec);
              const endT = startT + 20 * stepSec;
              const tpPrice = o.takeProfit && o.takeProfit > 0 ? o.takeProfit : o.price;
              const slPrice = o.stopLoss && o.stopLoss > 0 ? o.stopLoss : o.price;
              const linkedDrawing: DrawingObject = {
                id: drwId,
                symbol: o.symbol,
                tool,
                points: [
                  { time: startT, price: o.price },
                  { time: endT, price: tpPrice },
                  { time: startT, price: slPrice },
                ],
                ...resolvedStyle,
                showLabels: false,
                linkedPositionId: posId,
                fromFilledOrder: true,
                visible: true,
                locked: false,
              };
              set((s) =>
                withLayoutSync(s, {
                  openOrders: s.openOrders.filter((x) => x.id !== o.id),
                  positions: [
                    {
                      id: posId,
                      symbol: o.symbol,
                      side: o.side,
                      qty: o.qty,
                      entryPrice: o.price,
                      takeProfit: o.takeProfit,
                      stopLoss: o.stopLoss,
                      breakevenOnSl: o.breakevenOnSl,
                      linkedDrawingId: drwId,
                      openedAt: Date.now(),
                    },
                    ...s.positions,
                  ],
                  paperTradingUpdatedAt: nextPaperTradingUpdatedAt(s.paperTradingUpdatedAt),
                  drawings: [...s.drawings, linkedDrawing],
                })
              );
              playChime('order');
              get().pushNotification(
                `Limit filled · ${o.symbol}`,
                `${o.side.toUpperCase()} ${o.qty} @ ${formatPrice(o.price)}`,
                'order'
              );
              sendTelegramOrderNotification(get().telegramConfig, {
                event: 'fill_limit',
                broker: 'paper',
                symbol: o.symbol,
                side: o.side,
                qty: o.qty,
                entryPrice: o.price,
                takeProfit: o.takeProfit,
                stopLoss: o.stopLoss,
                timestamp: Date.now(),
                dedupKey: `paper-order:fill:${o.id}`,
                dedupTtlMs: 86_400_000,
              });
            }
          }
        }

        const positions = state.positions.filter((p) => p.symbol === symbol);
        for (const p of positions) {
          if (p.breakevenLimitPrice && p.breakevenLimitPrice > 0) {
            const beHit =
              p.side === 'buy'
                ? price >= p.breakevenLimitPrice
                : price <= p.breakevenLimitPrice;
            if (beHit) {
              if (!claimAlertTrigger(`paper-be:${p.id}`, 30_000)) continue;
              get().closePosition(p.id, p.breakevenLimitPrice, 'sl');
              continue;
            }
          }
          if (p.side === 'buy') {
            if (p.takeProfit && price >= p.takeProfit) {
              if (!claimAlertTrigger(`paper-tpsl:${p.id}`, 30_000)) continue;
              get().closePosition(p.id, p.takeProfit, 'tp');
            } else if (p.stopLoss && price <= p.stopLoss) {
              const bePrice = computeBreakevenPrice(p.entryPrice, p.side);
              if (p.breakevenOnSl && bePrice > 0 && isSlOnLossSide(p.side, p.stopLoss, bePrice)) {
                if (!claimAlertTrigger(`paper-sl-be:${p.id}`, 30_000)) continue;
                get().updatePositionTpSl(p.id, { stopLoss: null, breakevenLimitPrice: bePrice });
                playChime('order');
                get().pushNotification(
                  `SL → BE Limit · ${p.symbol}`,
                  `SELL LIMIT ${p.qty} @ ${formatPrice(bePrice)} (after 0.07% fee)`,
                  'order'
                );
              } else {
                if (!claimAlertTrigger(`paper-tpsl:${p.id}`, 30_000)) continue;
                get().closePosition(p.id, p.stopLoss, 'sl');
              }
            }
          } else {
            if (p.takeProfit && price <= p.takeProfit) {
              if (!claimAlertTrigger(`paper-tpsl:${p.id}`, 30_000)) continue;
              get().closePosition(p.id, p.takeProfit, 'tp');
            } else if (p.stopLoss && price >= p.stopLoss) {
              const bePrice = computeBreakevenPrice(p.entryPrice, p.side);
              if (p.breakevenOnSl && bePrice > 0 && isSlOnLossSide(p.side, p.stopLoss, bePrice)) {
                if (!claimAlertTrigger(`paper-sl-be:${p.id}`, 30_000)) continue;
                get().updatePositionTpSl(p.id, { stopLoss: null, breakevenLimitPrice: bePrice });
                playChime('order');
                get().pushNotification(
                  `SL → BE Limit · ${p.symbol}`,
                  `BUY LIMIT ${p.qty} @ ${formatPrice(bePrice)} (after 0.07% fee)`,
                  'order'
                );
              } else {
                if (!claimAlertTrigger(`paper-tpsl:${p.id}`, 30_000)) continue;
                get().closePosition(p.id, p.stopLoss, 'sl');
              }
            }
          }
        }
      },

      hydrateFromAccountSnapshot: (snapshot, options) => {
        if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return;
        const current = get();
        const next = normalizePersistedSnapshot(snapshot, current, {
          respectUrlLayoutId: options?.respectUrlLayoutId ?? true,
          preferredLayoutId: options?.preferredLayoutId ?? null,
          fromAccountSnapshot: true,
        });
        if (!current.isAdminSession) {
          next.tradingBroker = 'paper';
          if (next.positionOrderSettings.broker !== 'paper') {
            next.positionOrderSettings = { ...next.positionOrderSettings, broker: 'paper' };
          }
        }
        document.documentElement.setAttribute('data-theme', next.theme);
        set({
          ...(extractPersistedTradeSnapshot(next) as Partial<TradeStore>),
          pineDraftName: next.pineDraftName,
          pineDraftCode: next.pineDraftCode,
          layoutHasUnsavedChanges: false,
          layoutManagerOpen: false,
          layoutLoadVersion: current.layoutLoadVersion + 1,
          undoStack: [],
          redoStack: [],
          selectedDrawingId: null,
          editingDrawingId: null,
          editingDrawingInitialTab: null,
          editingIndicator: null,
          editingAlertId: null,
          alertModalDefaults: null,
          alertsPanelTab: 'alerts',
          highlightedAlertLogIds: [],
        });
        syncLayoutIdInUrl(next.activeLayoutId);
      },

      openAutoTradeModal: (defaults) =>
        set({
          autoTradeModalOpen: true,
          autoTradeModalDefaults: defaults ?? null,
          editingAutoTradeBotId: null,
        }),
      openEditAutoTradeBotModal: (botId) =>
        set({
          autoTradeModalOpen: true,
          autoTradeModalDefaults: null,
          editingAutoTradeBotId: botId,
        }),
      closeAutoTradeModal: () =>
        set({
          autoTradeModalOpen: false,
          autoTradeModalDefaults: null,
          editingAutoTradeBotId: null,
        }),
      addAutoTradeBot: (input) => {
        const upperSym = input.symbol.toUpperCase();
        const entry = getSymbolCandles(upperSym, input.interval);
        const fast =
          entry && entry.candles.length > 0
            ? seedPineAutoTradeBotStateFast(input.indicatorSnapshot, entry.candles, upperSym, input.interval)
            : { exact: true, seed: { processedEventKeys: [] as string[] } };
        const seed = fast.seed;
        const now = Date.now();
        const id = `atbot-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const bot: StrategyAutoTradeBot = {
          ...input,
          symbol: upperSym,
          indicatorSnapshot: cloneIndicatorSnapshot(input.indicatorSnapshot),
          lastProcessedBarTime: seed.lastProcessedBarTime,
          lastProcessedEventKey: seed.lastProcessedEventKey,
          processedEventKeys: seed.processedEventKeys,
          consecutiveErrors: 0,
          totalExecutions: 0,
          id,
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({
          autoTradeBots: [bot, ...s.autoTradeBots],
        }));
        if (
          !fast.exact &&
          entry &&
          entry.candles.length > 0 &&
          bot.indicatorSnapshot.type === 'PINE' &&
          bot.indicatorSnapshot.pineCode
        ) {
          const snap = bot.indicatorSnapshot;
          const pineCode = bot.indicatorSnapshot.pineCode;
          const seedCandles = entry.candles;
          const lastBarTime = seedCandles[seedCandles.length - 1].time;
          const prevBarTime =
            seedCandles.length >= 2 ? seedCandles[seedCandles.length - 2].time : lastBarTime;
          void runPineEvalInWorker({
            scope: `seed-bot-${id}`,
            symbol: upperSym,
            interval: bot.interval,
            lastBarConfirmed: false,
            candles: seedCandles,
            scripts: [
              {
                indicatorId: snap.id,
                code: pineCode,
                inputOverrides: snap.pineInputs,
                skipStrategyReport: true,
              },
            ],
          }).then((evals) => {
            const ev = evals?.get(snap.id);
            if (!ev?.ok) return;
            const lastBarEvents = ev.strategyEvents.filter((e) => e.time === lastBarTime);
            const prevBarEvents =
              prevBarTime !== lastBarTime
                ? ev.strategyEvents.filter((e) => e.time === prevBarTime)
                : [];
            const keys = [...prevBarEvents, ...lastBarEvents].map((e) => e.eventKey).slice(-30);
            const lastEv = lastBarEvents[lastBarEvents.length - 1];
            set((s) => ({
              autoTradeBots: s.autoTradeBots.map((b) =>
                b.id === id
                  ? {
                      ...b,
                      lastProcessedBarTime: prevBarTime,
                      lastProcessedEventKey: lastEv?.eventKey ?? b.lastProcessedEventKey,
                      processedEventKeys: keys.length > 0 ? keys : b.processedEventKeys,
                    }
                  : b
              ),
            }));
          });
        }
        get().recordAutoTradeLog({
          botId: id,
          botName: bot.name,
          symbol: upperSym,
          interval: bot.interval,
          broker: bot.broker,
          marketType: bot.marketType,
          eventKind: 'system',
          action: 'info',
          status: 'skipped',
          message: bot.enabled
            ? `Auto-Trade started on ${bot.indicatorTitle} (${bot.timing === 'on_bar_close' ? 'Bar Close' : 'Realtime'})`
            : `Auto-Trade created (paused) on ${bot.indicatorTitle}`,
          time: now,
        });
        get().pushNotification(
          `Auto-Trade ${bot.enabled ? 'started' : 'saved'} · ${upperSym}`,
          `${bot.name} (${bot.broker === 'binance' ? 'Binance' : 'Paper'})`,
          'info'
        );
        return id;
      },
      updateAutoTradeBot: (id, patch) => {
        const existing = get().autoTradeBots.find((b) => b.id === id);
        if (!existing) return;
        const now = Date.now();
        const enabling = patch.enabled === true && !existing.enabled;
        const nextSymbol = (patch.symbol ?? existing.symbol).toUpperCase();
        const nextInterval = patch.interval ?? existing.interval;
        const nextSnapshot = patch.indicatorSnapshot
          ? cloneIndicatorSnapshot(patch.indicatorSnapshot)
          : existing.indicatorSnapshot;

        let reseed: {
          lastProcessedBarTime?: number;
          lastProcessedEventKey?: string;
          processedEventKeys?: string[];
        } = {};
        if (enabling) {
          const entry = getSymbolCandles(nextSymbol, nextInterval);
          if (entry && entry.candles.length > 0) {
            reseed = seedPineAutoTradeBotStateFast(nextSnapshot, entry.candles, nextSymbol, nextInterval).seed;
          }
        }

        set((s) => ({
          autoTradeBots: s.autoTradeBots.map((b) => {
            if (b.id !== id) return b;
            return {
              ...b,
              ...patch,
              symbol: nextSymbol,
              interval: nextInterval,
              indicatorSnapshot: nextSnapshot,
              ...(enabling
                ? {
                    consecutiveErrors: 0,
                    lastError: undefined,
                    lastProcessedBarTime: reseed.lastProcessedBarTime ?? b.lastProcessedBarTime,
                    lastProcessedEventKey: reseed.lastProcessedEventKey,
                    processedEventKeys: reseed.processedEventKeys ?? b.processedEventKeys,
                  }
                : {}),
              updatedAt: now,
            };
          }),
        }));

        if (enabling) {
          get().recordAutoTradeLog({
            botId: id,
            botName: patch.name ?? existing.name,
            symbol: nextSymbol,
            interval: nextInterval,
            broker: patch.broker ?? existing.broker,
            marketType: patch.marketType ?? existing.marketType,
            eventKind: 'system',
            action: 'info',
            status: 'skipped',
            message: 'Auto-Trade resumed (cursor synced to latest bar)',
            time: now,
          });
        } else if (patch.enabled === false && existing.enabled) {
          get().recordAutoTradeLog({
            botId: id,
            botName: patch.name ?? existing.name,
            symbol: nextSymbol,
            interval: nextInterval,
            broker: patch.broker ?? existing.broker,
            marketType: patch.marketType ?? existing.marketType,
            eventKind: 'system',
            action: 'info',
            status: 'skipped',
            message: 'Auto-Trade paused by user',
            time: now,
          });
        }
      },
      toggleAutoTradeBot: (id) => {
        const bot = get().autoTradeBots.find((b) => b.id === id);
        if (!bot) return;
        get().updateAutoTradeBot(id, { enabled: !bot.enabled });
      },
      deleteAutoTradeBot: (id) =>
        set((s) => ({
          autoTradeBots: s.autoTradeBots.filter((b) => b.id !== id),
          editingAutoTradeBotId: s.editingAutoTradeBotId === id ? null : s.editingAutoTradeBotId,
        })),
      recordAutoTradeLog: (entry) =>
        set((s) => ({
          autoTradeLogs: [
            {
              ...entry,
              id: `atlog-${entry.time}-${Math.random().toString(36).slice(2, 6)}`,
            },
            ...s.autoTradeLogs,
          ].slice(0, 200),
        })),
      clearAutoTradeLogs: () => set({ autoTradeLogs: [] }),
      resetWorkspaceToDefaults: () => {
        const defaultLayout = createDefaultSavedLayout();
        const defaultWatchlist = createDefaultWatchlist();
        const defaultPineScripts = createInitialPineScripts();
        const defaultPine = defaultPineScripts[0];
        document.documentElement.setAttribute('data-theme', 'dark');
        set({
          theme: 'dark',
          timezone: getDefaultTimezone(),
          layout: '1',
          syncCrosshair: true,
          rightPanelTab: 'watchlist',
          alertsPanelTab: 'alerts',
          rightSidebarWidth: 315,
          rightPanelUpdatedAt: 0,
          bottomPanelOpen: false,
          bottomPanelTab: 'positions',
          bottomPanelHeight: 220,
          showBuySellButtons: true,
          showChartOrders: true,
          savedLayouts: [defaultLayout],
          activeLayoutId: defaultLayout.id,
          layoutAutosave: true,
          layoutHasUnsavedChanges: false,
          layoutManagerOpen: false,
          layoutLoadVersion: get().layoutLoadVersion + 1,
          activePaneId: defaultLayout.activePaneId,
          panes: clonePanes(defaultLayout.panes),
          activeTool: 'cursor',
          magnetMode: false,
          magnetStrength: 'weak',
          stayInDrawingMode: false,
          lockDrawings: false,
          hideDrawings: false,
          favoriteTools: ['trendline', 'ray', 'hray'],
          showFavoritesToolbar: true,
          showFtmoEvents: true,
          favoritesToolbarPos: { x: 268, y: 74 },
          customColors: ['#FF00FF', '#206B50', '#6E2634'],
          drawingTemplates: [],
          drawingToolDefaults: {},
          drawingToolbarPos: null,
          drawings: [],
          positionDrawingsUpdatedAt: nextPositionDrawingsUpdatedAt(get().positionDrawingsUpdatedAt),
          selectedDrawingId: null,
          editingDrawingId: null,
          editingDrawingInitialTab: null,
          editingIndicator: null,
          undoStack: [],
          redoStack: [],
          watchlists: [defaultWatchlist],
          activeWatchlistId: defaultWatchlist.id,
          showWatchlistChg: true,
          watchlistSort: 'manual',
          watchlistSortDir: 'asc',
          watchlistsUpdatedAt: nextWatchlistUpdatedAt(get().watchlistsUpdatedAt),
          alerts: [],
          alertLogs: [],
          alertSort: 'created_desc',
          alertLogSort: 'date_desc',
          alertStatusFilter: 'all',
          alertCurrentSymbolOnly: false,
          alertNotificationDefaults: { ...DEFAULT_ALERT_NOTIFICATION_DEFAULTS },
          alertsUpdatedAt: nextAlertsUpdatedAt(get().alertsUpdatedAt),
          autoTradeBots: [],
          autoTradeLogs: [],
          autoTradeModalOpen: false,
          autoTradeModalDefaults: null,
          editingAutoTradeBotId: null,
          highlightedAlertLogIds: [],
          telegramConfig: { botToken: '', chatId: '', enabled: false, notifyOrders: true },
          favoriteIndicators: DEFAULT_FAVORITE_INDICATORS,
          pineScripts: defaultPineScripts,
          indicatorsUpdatedAt: nextIndicatorsUpdatedAt(get().indicatorsUpdatedAt),
          activePineScriptId: defaultPine.id,
          pineDraftName: defaultPine.name,
          pineDraftCode: defaultPine.code,
          tradingBroker: 'paper',
      positionOrderSettings: {
        ...DEFAULT_POSITION_ORDER_SETTINGS,
        broker: get().isAdminSession ? DEFAULT_POSITION_ORDER_SETTINGS.broker : 'paper',
        mt5: { ...DEFAULT_MT5_POSITION_ORDER_SETTINGS },
      },
      binanceConfig: null,
      binanceAccount: null,
      binanceLoading: false,
      binanceError: null,
      binanceRateLimitedUntil: null,
      mt5TradingEnabled: isMt5TradingEnabled(),
      mt5Account: null,
      mt5Loading: false,
      mt5Error: null,
      balance: INITIAL_BALANCE,
          realizedPnl: 0,
          positions: [],
          openOrders: [],
          orderHistory: [],
          paperTradingUpdatedAt: nextPaperTradingUpdatedAt(get().paperTradingUpdatedAt),
        });
        syncLayoutIdInUrl(defaultLayout.id);
      },
    }),
    {
      name: 'tradeview-storage-v1',
      storage: tabSafeStorage,
      merge: (persistedState, currentState) =>
        normalizePersistedSnapshot(
          (persistedState ?? {}) as Record<string, unknown>,
          currentState,
          { respectUrlLayoutId: true, fromAccountSnapshot: false }
        ),
      partialize: (state) => extractPersistedTradeSnapshot(state),
    }
  )
);
