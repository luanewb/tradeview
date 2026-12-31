import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bot,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Percent,
  Scan,
  Settings,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { INDICATOR_CATALOG } from '../../constants/defaults';
import { fetchKlines, mergeHistoricalKlinesToCache } from '../../services/binance';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  Candle,
  IndicatorConfig,
  Interval,
  StrategyTestingPeriodPreset,
} from '../../types/trading';
import {
  estimateLastBarConfirmed,
  getSymbolCandles,
  setSymbolCandles,
  subscribeCandles,
} from '../../utils/activeCandlesRegistry';
import {
  extractRequestedTimeframes,
  parsePineHeader,
} from '../../utils/pineEngine';
import { runPineScriptsInWorker } from '../../utils/pineWorkerClient';
import { AlertClockIcon } from '../icons/TvIcons';
import {
  buildBuiltinStrategyReport,
  computeTimePatterns,
  computeTradeDistribution,
  computeTradeStreaks,
  formatCompactNumber,
  formatHoldingDuration,
  formatProfitFactor,
  formatSignedCurrency,
  formatTradeDate,
  resolveStrategyTestingBounds,
  type StrategyBacktestReport,
  type StrategyBreakdownRow,
  type StrategyTradeRecord,
} from '../../utils/strategyAnalytics';

const MAX_AUTO_FETCH_BARS = 10000;

const INTERVAL_SECONDS: Record<Interval, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '6h': 21600,
  '12h': 43200,
  '1d': 86400,
  '3d': 259200,
  '1w': 604800,
  '1M': 2592000,
};

const TESTING_PERIOD_PRESETS: {
  id: Exclude<StrategyTestingPeriodPreset, 'custom'>;
  label: string;
  badge?: string;
}[] = [
  { id: 'available', label: 'Available chart range', badge: 'Default' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '365d', label: 'Last 365 days' },
  { id: 'entire', label: 'Entire history' },
];

const PRESET_DAYS: Partial<Record<StrategyTestingPeriodPreset, number>> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
};

function formatUtcDateInput(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const d = new Date(sec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatUtcTimeInput(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const d = new Date(sec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseUtcDateTimeInput(
  dateStr: string,
  timeStr: string,
  isEnd: boolean
): number | undefined {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!dateMatch) return undefined;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;

  let hour = isEnd ? 23 : 0;
  let minute = isEnd ? 59 : 0;
  const trimmedTime = timeStr.trim();
  if (trimmedTime) {
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(trimmedTime);
    if (!timeMatch) return undefined;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
    if (hour > 23 || minute > 59) return undefined;
  }
  const second = isEnd ? 59 : 0;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  if (!Number.isFinite(ms)) return undefined;
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return undefined;
  }
  return Math.floor(ms / 1000);
}

const BUILTIN_STRATEGY_TYPES = new Set([
  'STRAT_MA_CROSS',
  'STRAT_RSI',
  'STRAT_SUPERTREND',
  'STRAT_BB',
]);

interface StrategyOption {
  ind: IndicatorConfig;
  name: string;
  isPine: boolean;
}

type ViewMode = 'overview' | 'trades';
type ChartTab = 'equity' | 'cumulative' | 'drawdown';
type ValueUnit = 'currency' | 'percent';
type PerfTab = 'breakdown' | 'periodical' | 'benchmarking';
type BreakdownMode = 'side' | 'signals';
type TradeAnalysisTab = 'distribution' | 'streaks' | 'time' | 'excursions';
type SideFilter = 'all' | 'long' | 'short';
type SortField = 'tradeNumber' | 'entryTime' | 'exitTime' | 'qty' | 'pnl' | 'pnlPct';

function formatChartMoney(val: number, isPercent: boolean): string {
  if (!Number.isFinite(val)) return '—';
  if (isPercent) {
    return `${val >= 0 ? '+' : ''}${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}%`;
  }
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatQty(q: number): string {
  if (!Number.isFinite(q)) return '0';
  if (Math.abs(q) >= 100) return q.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (Math.abs(q) >= 1) return q.toLocaleString('en-US', { maximumFractionDigits: 6 });
  return q.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

function formatPx(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (Math.abs(p) >= 1000) return p.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  if (Math.abs(p) >= 1) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return p.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

interface ToolbarPopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  width: number;
  estimatedHeight?: number;
  onClose: () => void;
  className?: string;
  testId?: string;
  children: React.ReactNode;
}

const ToolbarPopover: React.FC<ToolbarPopoverProps> = ({
  open,
  anchorRef,
  width,
  estimatedHeight = 170,
  onClose,
  className,
  testId,
  children,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }

    const updatePos = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (rect.right < 0 || rect.left > window.innerWidth) {
        onCloseRef.current();
        return;
      }
      const margin = 8;
      const left = Math.max(margin, Math.min(window.innerWidth - width - margin, rect.left));
      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      if (spaceBelow >= estimatedHeight || spaceBelow >= spaceAbove) {
        setPos({
          left,
          top: rect.bottom + 4,
          maxHeight: Math.max(120, spaceBelow - 4),
        });
      } else {
        setPos({
          left,
          bottom: window.innerHeight - rect.top + 4,
          maxHeight: Math.max(120, spaceAbove - 4),
        });
      }
    };

    updatePos();

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open, anchorRef, width, estimatedHeight]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      ref={popoverRef}
      data-testid={testId}
      className={`fixed overflow-y-auto rounded-md ${className ?? ''}`}
      style={{
        left: `${pos.left}px`,
        ...(pos.top !== undefined ? { top: `${pos.top}px` } : {}),
        ...(pos.bottom !== undefined ? { bottom: `${pos.bottom}px` } : {}),
        width: `${width}px`,
        maxHeight: `${pos.maxHeight}px`,
        zIndex: 9999,
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border-strong)',
        boxShadow: 'var(--tv-shadow)',
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  );
};

export const StrategyTesterPanel: React.FC = () => {
  const {
    theme,
    activePaneId,
    panes,
    setEditingIndicator,
    setBottomPanelTab,
    setIndicatorsModalOpen,
    openAlertModal,
    autoTradeBots,
    openAutoTradeModal,
    openEditAutoTradeBotModal,
    strategyTestingPeriod,
    setStrategyTestingPeriod,
    resetStrategyTestingPeriod,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      activePaneId: s.activePaneId,
      panes: s.panes,
      setEditingIndicator: s.setEditingIndicator,
      setBottomPanelTab: s.setBottomPanelTab,
      setIndicatorsModalOpen: s.setIndicatorsModalOpen,
      openAlertModal: s.openAlertModal,
      autoTradeBots: s.autoTradeBots,
      openAutoTradeModal: s.openAutoTradeModal,
      openEditAutoTradeBotModal: s.openEditAutoTradeBotModal,
      strategyTestingPeriod: s.strategyTestingPeriod,
      setStrategyTestingPeriod: s.setStrategyTestingPeriod,
      resetStrategyTestingPeriod: s.resetStrategyTestingPeriod,
    }))
  );

  const isDark = theme === 'dark';
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  // Subscribe to candle registry updates (filtered by active symbol/interval/HTF & throttled for live ticks)
  const [candleVersion, setCandleVersion] = useState(0);
  const activeSymUpperRef = useRef(activePane.symbol.toUpperCase());
  const activeIntervalRef = useRef(activePane.interval);
  const requestedTfsRef = useRef<Set<string>>(new Set());
  const lastCandleMetaRef = useRef<{ len: number; lastTime: number }>({ len: 0, lastTime: 0 });
  const lastTickBumpRef = useRef(0);
  const tickThrottleTimerRef = useRef<number | null>(null);

  activeSymUpperRef.current = activePane.symbol.toUpperCase();
  activeIntervalRef.current = activePane.interval;

  useEffect(() => {
    const flushNow = () => {
      if (tickThrottleTimerRef.current !== null) {
        window.clearTimeout(tickThrottleTimerRef.current);
        tickThrottleTimerRef.current = null;
      }
      lastTickBumpRef.current = Date.now();
      setCandleVersion((v) => v + 1);
    };

    const unsub = subscribeCandles((sym, tf) => {
      if (sym !== activeSymUpperRef.current) return;
      const isPrimary = tf === activeIntervalRef.current;
      if (!isPrimary && !requestedTfsRef.current.has(tf)) return;

      if (!isPrimary) {
        flushNow();
        return;
      }
      const list = getSymbolCandles(sym, tf)?.candles;
      const len = list?.length ?? 0;
      const lastTime = len > 0 ? list![len - 1].time : 0;
      const prev = lastCandleMetaRef.current;
      if (len !== prev.len || lastTime !== prev.lastTime) {
        lastCandleMetaRef.current = { len, lastTime };
        flushNow();
        return;
      }
      const elapsed = Date.now() - lastTickBumpRef.current;
      if (elapsed >= 2000) {
        flushNow();
      } else if (tickThrottleTimerRef.current === null) {
        tickThrottleTimerRef.current = window.setTimeout(() => {
          tickThrottleTimerRef.current = null;
          lastTickBumpRef.current = Date.now();
          setCandleVersion((v) => v + 1);
        }, 2000 - elapsed);
      }
    });

    return () => {
      unsub();
      if (tickThrottleTimerRef.current !== null) {
        window.clearTimeout(tickThrottleTimerRef.current);
        tickThrottleTimerRef.current = null;
      }
    };
  }, []);

  // Discover strategies attached to the active pane
  const strategyOptions = useMemo<StrategyOption[]>(() => {
    const out: StrategyOption[] = [];
    for (const ind of activePane.indicators) {
      if (BUILTIN_STRATEGY_TYPES.has(ind.type)) {
        const meta = INDICATOR_CATALOG.find((c) => c.type === ind.type);
        out.push({ ind, name: meta?.shortName ?? meta?.name ?? ind.type, isPine: false });
      } else if (ind.type === 'PINE' && ind.pineCode) {
        const hdr = parsePineHeader(ind.pineCode);
        if (hdr.isStrategy) {
          out.push({
            ind,
            name: ind.pineName || hdr.shortTitle || hdr.title || 'Pine Strategy',
            isPine: true,
          });
        }
      }
    }
    return out;
  }, [activePane.indicators]);

  const [selectedStratId, setSelectedStratId] = useState<string | null>(null);
  const selectedStrat = useMemo(() => {
    if (strategyOptions.length === 0) return null;
    return strategyOptions.find((s) => s.ind.id === selectedStratId) ?? strategyOptions[0];
  }, [strategyOptions, selectedStratId]);

  const activeStratRequestedTfs = useMemo(() => {
    if (!selectedStrat?.isPine || !selectedStrat.ind.pineCode) return new Set<string>();
    return new Set(
      extractRequestedTimeframes(selectedStrat.ind.pineCode, selectedStrat.ind.pineInputs)
    );
  }, [selectedStrat?.isPine, selectedStrat?.ind.pineCode, selectedStrat?.ind.pineInputs]);
  requestedTfsRef.current = activeStratRequestedTfs;

  // UI state
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [chartTab, setChartTab] = useState<ChartTab>('equity');
  const [valueUnit, setValueUnit] = useState<ValueUnit>('currency');
  const [showBuyAndHold, setShowBuyAndHold] = useState(false);
  const [showAllMetrics, setShowAllMetrics] = useState(true);
  const [perfTab, setPerfTab] = useState<PerfTab>('breakdown');
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('side');
  const [periodMode, setPeriodMode] = useState<'yearly' | 'monthly'>('yearly');
  const [tradeAnalysisTab, setTradeAnalysisTab] = useState<TradeAnalysisTab>('distribution');
  const [sideFilter, setSideFilter] = useState<SideFilter>('all');
  const [sortField, setSortField] = useState<SortField>('exitTime');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedTrades, setExpandedTrades] = useState<Set<number>>(new Set());

  // Popovers & Overrides
  const [stratMenuOpen, setStratMenuOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [customViewOpen, setCustomViewOpen] = useState(false);
  const [customFromDate, setCustomFromDate] = useState('');
  const [customFromTime, setCustomFromTime] = useState('00:00');
  const [customToDate, setCustomToDate] = useState('');
  const [customToTime, setCustomToTime] = useState('23:59');
  const [customError, setCustomError] = useState<string | null>(null);
  const [capitalOpen, setCapitalOpen] = useState(false);
  const [commOpen, setCommOpen] = useState(false);
  const [capitalOverride, setCapitalOverride] = useState<number | undefined>(undefined);
  const [capitalDraft, setCapitalDraft] = useState('10000');
  const [commOverride, setCommOverride] = useState<number | undefined>(undefined);
  const [commDraft, setCommDraft] = useState('0');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyNote, setHistoryNote] = useState<string | null>(null);

  const stratMenuRef = useRef<HTMLDivElement>(null);
  const periodRef = useRef<HTMLDivElement>(null);
  const capitalRef = useRef<HTMLDivElement>(null);
  const commRef = useRef<HTMLDivElement>(null);
  const historyFetchJobRef = useRef(0);
  const lastAutoFetchKeyRef = useRef('');

  // Load candles
  const candles = useMemo<Candle[]>(() => {
    void candleVersion;
    return getSymbolCandles(activePane.symbol, activePane.interval)?.candles ?? [];
  }, [activePane.symbol, activePane.interval, candleVersion]);

  const mtfInflightRef = useRef<Set<string>>(new Set());

  // Prefetch multi-timeframe candles requested by the active Pine strategy (request.security)
  useEffect(() => {
    if (!selectedStrat?.isPine || !selectedStrat.ind.pineCode) return;
    const sym = activePane.symbol;
    const symUpper = sym.toUpperCase();
    const reqTfs = extractRequestedTimeframes(
      selectedStrat.ind.pineCode,
      selectedStrat.ind.pineInputs
    );
    for (const tf of reqTfs) {
      if (tf === activePane.interval) continue;
      const existing = getSymbolCandles(sym, tf as Interval)?.candles;
      if (existing && existing.length >= 250) continue;
      const key = `${symUpper}:${tf}`;
      if (mtfInflightRef.current.has(key)) continue;
      mtfInflightRef.current.add(key);
      fetchKlines(sym, tf as Interval, 500)
        .then((res) => {
          if (res.candles && res.candles.length > 0) {
            setSymbolCandles(
              sym,
              res.candles,
              tf as Interval,
              estimateLastBarConfirmed(res.candles, tf as Interval),
              { background: true }
            );
          }
        })
        .catch(() => {
          // ignore prefetch errors; retried on next effect run
        })
        .finally(() => {
          mtfInflightRef.current.delete(key);
        });
    }
  }, [
    activePane.symbol,
    activePane.interval,
    selectedStrat?.isPine,
    selectedStrat?.ind.pineCode,
    selectedStrat?.ind.pineInputs,
  ]);

  const testingBounds = useMemo(
    () => resolveStrategyTestingBounds(strategyTestingPeriod, candles),
    [strategyTestingPeriod, candles]
  );

  // Execute backtest (Pine strategies run off the main thread in the Web Worker)
  const testerJobSeqRef = useRef(0);
  const [pineBacktestState, setPineBacktestState] = useState<{
    key: string;
    report: StrategyBacktestReport | null;
    error?: string;
  }>({ key: '', report: null });

  const overrides = useMemo(
    () => ({
      ...(capitalOverride !== undefined ? { initialCapital: capitalOverride } : {}),
      ...(commOverride !== undefined ? { commissionPct: commOverride } : {}),
      ...(testingBounds.fromTime !== undefined ? { fromTime: testingBounds.fromTime } : {}),
      ...(testingBounds.toTime !== undefined ? { toTime: testingBounds.toTime } : {}),
    }),
    [capitalOverride, commOverride, testingBounds.fromTime, testingBounds.toTime]
  );

  const activePineCode =
    selectedStrat?.isPine && selectedStrat.ind.pineCode ? selectedStrat.ind.pineCode : '';
  const activePineId = selectedStrat?.ind.id ?? '';
  const activePineKey = `${activePane.symbol}:${activePane.interval}:${activePineId}`;

  useEffect(() => {
    if (!activePineCode || candles.length === 0) return;
    let cancelled = false;
    const jobSeq = ++testerJobSeqRef.current;
    const reqTfs = extractRequestedTimeframes(activePineCode, selectedStrat?.ind.pineInputs);
    const mtfCandles: Record<string, Candle[]> = {};
    for (const tf of reqTfs) {
      const cached = getSymbolCandles(activePane.symbol, tf as Interval)?.candles;
      if (cached && cached.length > 0) mtfCandles[tf] = cached;
    }
    const candleEntry = getSymbolCandles(activePane.symbol, activePane.interval);
    void runPineScriptsInWorker({
      paneId: '__strategy_tester__',
      symbol: activePane.symbol,
      interval: activePane.interval,
      theme: isDark ? 'dark' : 'light',
      lastBarConfirmed: candleEntry?.lastBarConfirmed ?? false,
      responseMode: 'report',
      candles,
      mtfCandles: Object.keys(mtfCandles).length > 0 ? mtfCandles : undefined,
      scripts: [
        {
          indicatorId: activePineId,
          code: activePineCode,
          inputOverrides: selectedStrat?.ind.pineInputs,
          strategyOverrides: overrides,
          skipStrategyReport: false,
        },
      ],
    }).then((out) => {
      if (cancelled || !out || jobSeq !== testerJobSeqRef.current) return;
      const rep = out.reports.get(activePineId);
      if (!rep) return;
      if (!rep.ok) {
        setPineBacktestState({ key: activePineKey, report: null, error: rep.error });
      } else {
        setPineBacktestState({
          key: activePineKey,
          report: rep.strategyReport ?? null,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    activePineCode,
    activePineId,
    activePineKey,
    selectedStrat?.ind.pineInputs,
    candles,
    overrides,
    activePane.symbol,
    activePane.interval,
    isDark,
    candleVersion,
  ]);

  const builtinBacktestResult = useMemo<{ report: StrategyBacktestReport | null; error?: string }>(() => {
    void candleVersion;
    if (!selectedStrat || selectedStrat.isPine || candles.length === 0) return { report: null };
    const report = buildBuiltinStrategyReport(selectedStrat.ind, candles, overrides);
    return { report };
  }, [selectedStrat, candles, overrides, candleVersion]);

  const backtestResult = useMemo<{ report: StrategyBacktestReport | null; error?: string }>(() => {
    if (!selectedStrat || candles.length === 0) return { report: null };
    if (selectedStrat.isPine && selectedStrat.ind.pineCode) {
      if (pineBacktestState.key !== activePineKey) return { report: null };
      return { report: pineBacktestState.report, error: pineBacktestState.error };
    }
    return builtinBacktestResult;
  }, [selectedStrat, candles.length, pineBacktestState, activePineKey, builtinBacktestResult]);

  const report = backtestResult.report;

  // Sync draft text with active report defaults when no override is set
  useEffect(() => {
    if (report && capitalOverride === undefined) {
      setCapitalDraft(String(report.initialCapital));
    }
  }, [report?.initialCapital, capitalOverride]);

  useEffect(() => {
    if (report && commOverride === undefined) {
      setCommDraft(String(report.commissionPct));
    }
  }, [report?.commissionPct, commOverride]);

  useEffect(() => {
    historyFetchJobRef.current += 1;
    setLoadingHistory(false);
    setHistoryNote(null);
  }, [activePane.symbol, activePane.interval]);

  const loadHistoryToTarget = async (options: {
    targetStartSec?: number;
    maxBars?: number;
    maxPages?: number;
    silentIfReached?: boolean;
  }) => {
    const sym = activePane.symbol;
    const symUpper = sym.toUpperCase();
    const interval = activePane.interval;
    const reqTfsSnapshot = Array.from(requestedTfsRef.current).filter((tf) => tf !== interval);
    const initialCandles = getSymbolCandles(sym, interval)?.candles ?? candles;
    if (initialCandles.length === 0) return;

    const maxBars = options.maxBars ?? MAX_AUTO_FETCH_BARS;
    const maxPages = options.maxPages ?? 20;
    const targetStartSec = options.targetStartSec;

    if (targetStartSec !== undefined && initialCandles[0].time <= targetStartSec) {
      if (!options.silentIfReached) setHistoryNote(null);
      return;
    }

    const jobId = ++historyFetchJobRef.current;
    const isCancelled = () =>
      historyFetchJobRef.current !== jobId ||
      activeSymUpperRef.current !== symUpper ||
      activeIntervalRef.current !== interval;

    setLoadingHistory(true);
    setHistoryNote('Loading history...');
    try {
      let oldestTime = initialCandles[0]?.time;
      if (!Number.isFinite(oldestTime)) return;

      const existingTimes = new Set(initialCandles.map((c) => c.time));
      const fetchedByTime = new Map<number, Candle>();
      let addedTotal = 0;
      let hitLimit = initialCandles.length >= maxBars;
      let reachedStart = false;
      let hitDemo = false;

      for (let page = 0; page < maxPages; page++) {
        if (isCancelled()) return;
        if (targetStartSec !== undefined && oldestTime <= targetStartSec) {
          reachedStart = true;
          break;
        }
        if (existingTimes.size + addedTotal >= maxBars) {
          hitLimit = true;
          break;
        }
        const res = await fetchKlines(sym, interval, 500, oldestTime * 1000 - 1);
        if (isCancelled()) return;
        if (res.isDemo) {
          hitDemo = true;
          break;
        }
        const older = res.candles;
        if (!older || older.length === 0) break;

        let pageAdded = 0;
        let minOlderTime = oldestTime;
        for (const c of older) {
          if (c.time < oldestTime && !existingTimes.has(c.time) && !fetchedByTime.has(c.time)) {
            fetchedByTime.set(c.time, c);
            pageAdded += 1;
          }
          if (c.time < minOlderTime) minOlderTime = c.time;
        }
        if (pageAdded === 0) break;
        addedTotal += pageAdded;
        oldestTime = minOlderTime;
        if (targetStartSec !== undefined && oldestTime <= targetStartSec) {
          reachedStart = true;
          break;
        }
        if (existingTimes.size + addedTotal >= maxBars) {
          hitLimit = true;
          break;
        }
        if (older.length < 400) break;
      }

      if (isCancelled()) return;

      if (addedTotal > 0) {
        const latestEntry = getSymbolCandles(sym, interval);
        const latestCurrent = latestEntry?.candles ?? initialCandles;
        const mergedMap = new Map<number, Candle>();
        fetchedByTime.forEach((c, t) => mergedMap.set(t, c));
        for (const c of latestCurrent) mergedMap.set(c.time, c);
        const merged = Array.from(mergedMap.values()).sort((a, b) => a.time - b.time);

        setSymbolCandles(sym, merged, interval, latestEntry?.lastBarConfirmed);
        mergeHistoricalKlinesToCache(sym, interval, merged);

        if (!isCancelled()) {
          if (hitLimit && !reachedStart) {
            setHistoryNote(`+${addedTotal} bars (max 10k)`);
          } else {
            setHistoryNote(`+${addedTotal} bars`);
          }
        }

        const targetStart = merged[0]?.time;
        if (Number.isFinite(targetStart) && reqTfsSnapshot.length > 0) {
          await Promise.all(
            reqTfsSnapshot.map(async (tf) => {
              if (isCancelled()) return;
              const mtfInterval = tf as Interval;
              const existingMtf = getSymbolCandles(sym, mtfInterval)?.candles ?? [];
              let mtfOldest = existingMtf[0]?.time;
              if (mtfOldest === undefined || mtfOldest <= targetStart) return;

              const mtfExistingTimes = new Set(existingMtf.map((c) => c.time));
              const mtfFetched = new Map<number, Candle>();
              let mtfAdded = 0;

              for (let page = 0; page < Math.min(20, maxPages); page++) {
                if (isCancelled()) return;
                if (mtfOldest <= targetStart) break;
                const mtfRes = await fetchKlines(sym, mtfInterval, 500, mtfOldest * 1000 - 1);
                if (isCancelled() || mtfRes.isDemo) break;
                const olderMtf = mtfRes.candles;
                if (!olderMtf || olderMtf.length === 0) break;
                let pageAdded = 0;
                let minTime = mtfOldest;
                for (const c of olderMtf) {
                  if (
                    c.time < mtfOldest &&
                    !mtfExistingTimes.has(c.time) &&
                    !mtfFetched.has(c.time)
                  ) {
                    mtfFetched.set(c.time, c);
                    pageAdded += 1;
                  }
                  if (c.time < minTime) minTime = c.time;
                }
                if (pageAdded === 0) break;
                mtfAdded += pageAdded;
                mtfOldest = minTime;
                if (olderMtf.length < 400) break;
              }

              if (mtfAdded > 0 && !isCancelled()) {
                const latestMtfEntry = getSymbolCandles(sym, mtfInterval);
                const latestMtf = latestMtfEntry?.candles ?? existingMtf;
                const mtfMap = new Map<number, Candle>();
                mtfFetched.forEach((c, t) => mtfMap.set(t, c));
                for (const c of latestMtf) mtfMap.set(c.time, c);
                const mtfMerged = Array.from(mtfMap.values()).sort((a, b) => a.time - b.time);
                setSymbolCandles(sym, mtfMerged, mtfInterval, latestMtfEntry?.lastBarConfirmed);
                mergeHistoricalKlinesToCache(sym, mtfInterval, mtfMerged);
              }
            })
          );
        }
      } else if (!isCancelled()) {
        if (hitLimit) {
          setHistoryNote('Max 10,000 bars reached');
        } else if (hitDemo) {
          setHistoryNote('Demo data limit');
        } else if (!options.silentIfReached) {
          setHistoryNote('Earliest available');
        } else {
          setHistoryNote(null);
        }
      }
    } catch {
      if (!isCancelled()) {
        setHistoryNote('Load failed');
      }
    } finally {
      if (historyFetchJobRef.current === jobId) {
        setLoadingHistory(false);
      }
    }
  };

  // Load more historical candles backward (manual button: up to 4 pages of 500)
  const handleLoadMoreHistory = () => {
    if (loadingHistory || candles.length === 0) return;
    void loadHistoryToTarget({ maxPages: 4, maxBars: MAX_AUTO_FETCH_BARS });
  };

  const getWarmupSeconds = (interval: Interval): number => {
    const intervalSec = INTERVAL_SECONDS[interval] ?? 3600;
    return Math.min(200 * intervalSec, 60 * 86400);
  };

  const handleSelectTestingPreset = (preset: Exclude<StrategyTestingPeriodPreset, 'custom'>) => {
    setStrategyTestingPeriod({ preset });
    setCustomViewOpen(false);
    setCustomError(null);
    setPeriodOpen(false);

    if (preset === 'available') {
      historyFetchJobRef.current += 1;
      setLoadingHistory(false);
      setHistoryNote(null);
      lastAutoFetchKeyRef.current = '';
      return;
    }

    if (candles.length === 0) return;
    const key = `${activePane.symbol.toUpperCase()}:${activePane.interval}:${preset}:`;
    lastAutoFetchKeyRef.current = key;

    if (preset === 'entire') {
      void loadHistoryToTarget({ maxBars: MAX_AUTO_FETCH_BARS, maxPages: 20 });
      return;
    }

    const days = PRESET_DAYS[preset];
    if (days !== undefined) {
      const lastSec = candles[candles.length - 1].time;
      const targetStartSec = lastSec - days * 86400 - getWarmupSeconds(activePane.interval);
      if (candles[0].time > targetStartSec) {
        void loadHistoryToTarget({
          targetStartSec,
          maxBars: MAX_AUTO_FETCH_BARS,
          maxPages: 20,
          silentIfReached: true,
        });
      } else {
        historyFetchJobRef.current += 1;
        setLoadingHistory(false);
        setHistoryNote(null);
      }
    }
  };

  const handleResetTestingPeriod = () => {
    historyFetchJobRef.current += 1;
    setLoadingHistory(false);
    setHistoryNote(null);
    lastAutoFetchKeyRef.current = '';
    resetStrategyTestingPeriod();
    setCustomViewOpen(false);
    setCustomError(null);
    setPeriodOpen(false);
  };

  const openCustomDateRangeView = () => {
    const fallbackFrom =
      strategyTestingPeriod.preset === 'custom' && strategyTestingPeriod.customFrom !== undefined
        ? strategyTestingPeriod.customFrom
        : report && report.barCount > 0
        ? report.startTime
        : candles.length > 0
        ? candles[0].time
        : Math.floor(Date.now() / 1000) - 30 * 86400;
    const fallbackTo =
      strategyTestingPeriod.preset === 'custom' && strategyTestingPeriod.customTo !== undefined
        ? strategyTestingPeriod.customTo
        : report && report.barCount > 0
        ? report.endTime
        : candles.length > 0
        ? candles[candles.length - 1].time
        : Math.floor(Date.now() / 1000);

    setCustomFromDate(formatUtcDateInput(fallbackFrom));
    setCustomFromTime(
      strategyTestingPeriod.preset === 'custom' && strategyTestingPeriod.customFrom !== undefined
        ? formatUtcTimeInput(fallbackFrom)
        : '00:00'
    );
    setCustomToDate(formatUtcDateInput(fallbackTo));
    setCustomToTime(
      strategyTestingPeriod.preset === 'custom' && strategyTestingPeriod.customTo !== undefined
        ? formatUtcTimeInput(fallbackTo)
        : '23:59'
    );
    setCustomError(null);
    setCustomViewOpen(true);
  };

  const handleApplyCustomRange = () => {
    const fromSec = parseUtcDateTimeInput(customFromDate, customFromTime, false);
    const toSec = parseUtcDateTimeInput(customToDate, customToTime, true);
    if (fromSec === undefined) {
      setCustomError('Please enter a valid start date/time (UTC).');
      return;
    }
    if (toSec === undefined) {
      setCustomError('Please enter a valid end date/time (UTC).');
      return;
    }
    if (fromSec > toSec) {
      setCustomError('Start date/time must be before end date/time.');
      return;
    }

    setCustomError(null);
    setStrategyTestingPeriod({
      preset: 'custom',
      customFrom: fromSec,
      customTo: toSec,
    });
    setCustomViewOpen(false);
    setPeriodOpen(false);

    const key = `${activePane.symbol.toUpperCase()}:${activePane.interval}:custom:${fromSec}`;
    lastAutoFetchKeyRef.current = key;

    if (candles.length > 0) {
      const targetStartSec = fromSec - getWarmupSeconds(activePane.interval);
      if (candles[0].time > targetStartSec) {
        void loadHistoryToTarget({
          targetStartSec,
          maxBars: MAX_AUTO_FETCH_BARS,
          maxPages: 20,
          silentIfReached: true,
        });
      }
    }
  };

  // Auto-load history when switching symbol/interval while a non-default testing period is active
  useEffect(() => {
    const preset = strategyTestingPeriod.preset;
    if (preset === 'available' || candles.length === 0) return;
    const key = `${activePane.symbol.toUpperCase()}:${activePane.interval}:${preset}:${
      preset === 'custom' ? strategyTestingPeriod.customFrom ?? '' : ''
    }`;
    if (lastAutoFetchKeyRef.current === key) return;
    lastAutoFetchKeyRef.current = key;

    if (preset === 'entire') {
      if (candles.length < MAX_AUTO_FETCH_BARS) {
        void loadHistoryToTarget({
          maxBars: MAX_AUTO_FETCH_BARS,
          maxPages: 20,
          silentIfReached: true,
        });
      }
      return;
    }

    const warmup = getWarmupSeconds(activePane.interval);
    let targetStartSec: number | undefined;
    if (preset === 'custom') {
      if (strategyTestingPeriod.customFrom !== undefined) {
        targetStartSec = strategyTestingPeriod.customFrom - warmup;
      }
    } else {
      const days = PRESET_DAYS[preset];
      if (days !== undefined) {
        targetStartSec = candles[candles.length - 1].time - days * 86400 - warmup;
      }
    }
    if (targetStartSec !== undefined && candles[0].time > targetStartSec) {
      void loadHistoryToTarget({
        targetStartSec,
        maxBars: MAX_AUTO_FETCH_BARS,
        maxPages: 20,
        silentIfReached: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePane.symbol, activePane.interval, strategyTestingPeriod.preset, strategyTestingPeriod.customFrom, candles.length > 0]);

  // Interactive Lightweight Charts instance for Overview (created once per view/style, updated via setData)
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const bahSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const lastMainValRef = useRef(0);
  const lastBahValRef = useRef(0);
  const prevFitKeyRef = useRef('');
  const [hoverLegend, setHoverLegend] = useState<{ main: number | null; bah: number | null }>({
    main: null,
    bah: null,
  });

  const hasChartData = Boolean(report && report.barCount > 0);

  useEffect(() => {
    if (viewMode !== 'overview' || !hasChartData || !chartContainerRef.current) return;
    const container = chartContainerRef.current;

    const bg = isDark ? '#0B0E14' : '#FFFFFF';
    const textCol = isDark ? '#8B94A7' : '#5D606B';
    const gridCol = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    const borderCol = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
        fontSize: 11,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: gridCol, style: LineStyle.Dotted },
      },
      rightPriceScale: {
        borderColor: borderCol,
        scaleMargins: chartTab === 'drawdown' ? { top: 0.04, bottom: 0.14 } : { top: 0.12, bottom: 0.08 },
      },
      timeScale: {
        borderColor: borderCol,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.22)', width: 1, style: LineStyle.Solid, labelBackgroundColor: isDark ? '#2A2E39' : '#1E222D' },
        horzLine: { color: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)', width: 1, style: LineStyle.Dashed, labelBackgroundColor: isDark ? '#2A2E39' : '#1E222D' },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    });
    chartApiRef.current = chart;
    prevFitKeyRef.current = '';

    const isPct = valueUnit === 'percent';
    const priceFormat = {
      type: 'custom' as const,
      formatter: (p: number) => (isPct ? `${p.toFixed(1)}%` : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
    };

    let mainSeries: ISeriesApi<'Area'>;
    let bahSeries: ISeriesApi<'Line'> | null = null;

    if (chartTab === 'drawdown') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#F23645',
        topColor: 'rgba(242, 54, 69, 0.24)',
        bottomColor: 'rgba(242, 54, 69, 0.02)',
        invertFilledArea: true,
        lineWidth: 2,
        priceFormat,
        lastValueVisible: true,
        priceLineVisible: false,
      });
      mainSeries.createPriceLine({
        price: 0,
        color: isDark ? 'rgba(242,54,69,0.45)' : 'rgba(242,54,69,0.55)',
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
      });
    } else if (chartTab === 'cumulative') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#089981',
        topColor: 'rgba(8, 153, 129, 0.30)',
        bottomColor: 'rgba(8, 153, 129, 0.02)',
        lineWidth: 2,
        priceFormat,
        lastValueVisible: true,
        priceLineVisible: false,
      });
      mainSeries.createPriceLine({
        price: 0,
        color: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      });
      if (showBuyAndHold) {
        bahSeries = chart.addSeries(LineSeries, {
          color: '#787B86',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          priceFormat,
          lastValueVisible: false,
          priceLineVisible: false,
        });
      }
    } else {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#089981',
        topColor: 'rgba(8, 153, 129, 0.30)',
        bottomColor: 'rgba(8, 153, 129, 0.02)',
        lineWidth: 2,
        priceFormat,
        lastValueVisible: true,
        priceLineVisible: false,
      });
      if (showBuyAndHold) {
        bahSeries = chart.addSeries(LineSeries, {
          color: '#787B86',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          priceFormat,
          lastValueVisible: false,
          priceLineVisible: false,
        });
      }
    }

    mainSeriesRef.current = mainSeries;
    bahSeriesRef.current = bahSeries;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverLegend({ main: lastMainValRef.current, bah: lastBahValRef.current });
        return;
      }
      const mPt = param.seriesData.get(mainSeries) as { value?: number } | undefined;
      const bPt = bahSeries ? (param.seriesData.get(bahSeries) as { value?: number } | undefined) : undefined;
      setHoverLegend({
        main: mPt?.value ?? lastMainValRef.current,
        bah: bPt?.value ?? lastBahValRef.current,
      });
    });

    const ro = new ResizeObserver(() => {
      try {
        chart.timeScale().fitContent();
      } catch {
        // ignore
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      mainSeriesRef.current = null;
      bahSeriesRef.current = null;
      chartApiRef.current = null;
      chart.remove();
    };
  }, [viewMode, hasChartData, chartTab, valueUnit, showBuyAndHold, isDark]);

  useEffect(() => {
    if (viewMode !== 'overview' || !report || !mainSeriesRef.current) return;
    const isPct = valueUnit === 'percent';
    const mainSeries = mainSeriesRef.current;
    const bahSeries = bahSeriesRef.current;
    let lastMainVal = 0;
    let lastBahVal = 0;

    if (chartTab === 'drawdown') {
      const ddData = report.equitySeries.map((pt) => ({
        time: pt.time as Time,
        value: isPct ? pt.drawdownPct : pt.drawdown,
      }));
      mainSeries.setData(ddData);
      if (ddData.length > 0) lastMainVal = ddData[ddData.length - 1].value;
    } else if (chartTab === 'cumulative') {
      const cumData = report.cumulativePnlSeries.map((pt) => ({
        time: pt.time as Time,
        value: isPct ? pt.pnlPct : pt.pnl,
      }));
      mainSeries.setData(cumData);
      if (cumData.length > 0) lastMainVal = cumData[cumData.length - 1].value;
      if (bahSeries) {
        const bahData = report.cumulativePnlSeries.map((pt) => ({
          time: pt.time as Time,
          value: isPct ? pt.buyAndHoldPct : pt.buyAndHoldPnl,
        }));
        bahSeries.setData(bahData);
        if (bahData.length > 0) lastBahVal = bahData[bahData.length - 1].value;
      } else if (report.cumulativePnlSeries.length > 0) {
        const last = report.cumulativePnlSeries[report.cumulativePnlSeries.length - 1];
        lastBahVal = isPct ? last.buyAndHoldPct : last.buyAndHoldPnl;
      }
    } else {
      const eqData = report.equitySeries.map((pt) => ({
        time: pt.time as Time,
        value: isPct ? pt.equityPct : pt.equity,
      }));
      mainSeries.setData(eqData);
      if (eqData.length > 0) lastMainVal = eqData[eqData.length - 1].value;
      if (bahSeries) {
        const bahData = report.equitySeries.map((pt) => ({
          time: pt.time as Time,
          value: isPct ? pt.buyAndHoldPct : pt.buyAndHoldEquity,
        }));
        bahSeries.setData(bahData);
        if (bahData.length > 0) lastBahVal = bahData[bahData.length - 1].value;
      } else if (report.equitySeries.length > 0) {
        const last = report.equitySeries[report.equitySeries.length - 1];
        lastBahVal = isPct ? last.buyAndHoldPct : last.buyAndHoldEquity;
      }
    }

    lastMainValRef.current = lastMainVal;
    lastBahValRef.current = lastBahVal;
    setHoverLegend({ main: lastMainVal, bah: lastBahVal });

    const fitKey = `${selectedStrat?.ind.id ?? ''}:${activePane.symbol}:${activePane.interval}:${chartTab}:${report.startTime}:${report.endTime}:${report.barCount}:${report.trades.length}`;
    if (fitKey !== prevFitKeyRef.current) {
      prevFitKeyRef.current = fitKey;
      try {
        chartApiRef.current?.timeScale().fitContent();
      } catch {
        // ignore
      }
    }
  }, [report, viewMode, chartTab, valueUnit, showBuyAndHold, selectedStrat?.ind.id, activePane.symbol, activePane.interval]);

  // Trades analysis derived data
  const distribution = useMemo(
    () => (report ? computeTradeDistribution(report.trades, sideFilter) : null),
    [report, sideFilter]
  );
  const streaks = useMemo(
    () => (report ? computeTradeStreaks(report.trades, sideFilter) : null),
    [report, sideFilter]
  );
  const timePatterns = useMemo(
    () => (report ? computeTimePatterns(report.trades, sideFilter) : null),
    [report, sideFilter]
  );

  // Sorted trades for List of Trades view
  const sortedTrades = useMemo<StrategyTradeRecord[]>(() => {
    if (!report) return [];
    const list = report.openTrade ? [...report.trades, report.openTrade] : [...report.trades];
    list.sort((a, b) => {
      let diff = 0;
      switch (sortField) {
        case 'tradeNumber':
          diff = a.tradeNumber - b.tradeNumber;
          break;
        case 'entryTime':
          diff = a.entryTime - b.entryTime;
          break;
        case 'exitTime':
          diff = a.exitTime - b.exitTime;
          break;
        case 'qty':
          diff = a.qty - b.qty;
          break;
        case 'pnl':
          diff = a.pnl - b.pnl;
          break;
        case 'pnlPct':
          diff = a.pnlPct - b.pnlPct;
          break;
      }
      return sortDir === 'asc' ? diff : -diff;
    });
    return list;
  }, [report, sortField, sortDir]);

  const [visibleTradeLimit, setVisibleTradeLimit] = useState(100);
  useEffect(() => {
    setVisibleTradeLimit(100);
  }, [activePineKey, selectedStrat?.ind.id, sortField, sortDir, sideFilter]);

  const visibleTrades = useMemo(
    () => sortedTrades.slice(0, visibleTradeLimit),
    [sortedTrades, visibleTradeLimit]
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const toggleExpandTrade = (tradeNumber: number) => {
    setExpandedTrades((prev) => {
      const next = new Set(prev);
      if (next.has(tradeNumber)) next.delete(tradeNumber);
      else next.add(tradeNumber);
      return next;
    });
  };

  // Empty state if no strategy on chart
  if (strategyOptions.length === 0) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center"
        style={{ backgroundColor: 'var(--tv-bg-canvas)', color: 'var(--tv-text-secondary)' }}
        data-testid="strategy-tester-empty"
      >
        <TrendingUp size={32} style={{ color: 'var(--tv-text-muted)' }} />
        <div className="max-w-[420px]">
          <div className="text-[14px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            No strategy on this chart
          </div>
          <p className="mt-1 text-[12px]">
            Add a built-in strategy from Indicators or compile a Pine Script{' '}
            <code className="rounded px-1 py-0.5 text-[11px]" style={{ backgroundColor: 'var(--tv-bg-elevated)' }}>
              strategy(...)
            </code>{' '}
            in the Pine Editor to view full TradingView-style backtest results.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex h-[30px] items-center gap-1.5 rounded px-3 text-[12px] font-medium text-white hover:opacity-90"
            style={{ backgroundColor: 'var(--tv-accent)' }}
            onClick={() => setBottomPanelTab('pine')}
          >
            <Code2 size={14} />
            Open Pine Editor
          </button>
          <button
            type="button"
            className="inline-flex h-[30px] items-center gap-1.5 rounded px-3 text-[12px] font-medium hover:bg-[var(--tv-bg-hover)]"
            style={{
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
            onClick={() => setIndicatorsModalOpen(true)}
          >
            Browse Strategies
          </button>
        </div>
      </div>
    );
  }

  const cur = report?.currency || 'USDT';

  const cardStyle: React.CSSProperties = {
    backgroundColor: isDark ? '#0B0E14' : '#FFFFFF',
    border: '1px solid var(--tv-border)',
    borderRadius: '8px',
  };

  const renderDivergingBreakdown = (rows: StrategyBreakdownRow[]) => {
    const maxGross = Math.max(
      1,
      ...rows.map((r) => Math.max(r.grossProfit, r.grossLoss))
    );
    return (
      <div className="flex flex-col gap-3">
        {rows.map((row) => {
          const lossPct = Math.min(100, (row.grossLoss / maxGross) * 100);
          const profitPct = Math.min(100, (row.grossProfit / maxGross) * 100);
          const netPct = row.netPnl > 0 ? Math.min(profitPct, (row.netPnl / maxGross) * 100) : 0;
          return (
            <div key={row.label} className="grid grid-cols-[120px_1fr_140px] items-center gap-3 text-[12px]">
              <div className="truncate font-medium" style={{ color: 'var(--tv-text-primary)' }} title={`${row.label} (${row.trades} trades)`}>
                {row.label}
              </div>
              <div className="grid grid-cols-2 items-center">
                {/* Left side: Gross Loss */}
                <div className="flex h-[10px] justify-end overflow-hidden rounded-l-full">
                  <div
                    className="h-full rounded-l-full transition-all"
                    style={{ width: `${lossPct}%`, backgroundColor: '#7A1A26' }}
                    title={`Gross Loss: -${formatSignedCurrency(row.grossLoss, cur, false)}`}
                  />
                </div>
                {/* Right side: Gross Profit + Net Profit highlight */}
                <div
                  className="relative flex h-[10px] justify-start overflow-hidden rounded-r-full"
                  style={{ borderLeft: '1px solid var(--tv-border-strong)' }}
                >
                  <div
                    className="h-full rounded-r-full transition-all"
                    style={{ width: `${profitPct}%`, backgroundColor: '#0A5E4F' }}
                    title={`Gross Profit: ${formatSignedCurrency(row.grossProfit, cur)}`}
                  />
                  {netPct > 0 && (
                    <div
                      className="absolute left-0 top-0 h-full rounded-r-full transition-all"
                      style={{ width: `${netPct}%`, backgroundColor: '#089981' }}
                    />
                  )}
                </div>
              </div>
              <div
                className="text-right font-semibold tabular-nums"
                style={{ color: row.netPnl >= 0 ? '#089981' : '#F23645' }}
              >
                {formatSignedCurrency(row.netPnl, cur)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderDistributionChart = () => {
    if (!distribution || distribution.buckets.length === 0) {
      return (
        <div className="py-10 text-center text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>
          No closed trades in this filter.
        </div>
      );
    }

    const W = 560;
    const H = 200;
    const padL = 16;
    const padR = 36;
    const padT = 16;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxCount = Math.max(1, ...distribution.buckets.map((b) => b.count));
    const n = distribution.buckets.length;
    const bw = plotW / Math.max(1, n);
    const minFrom = distribution.buckets[0].fromPct;
    const maxTo = distribution.buckets[n - 1].toPct;
    const span = Math.max(1, maxTo - minFrom);
    const xForPct = (pct: number) => padL + ((pct - minFrom) / span) * plotW;

    const zeroX = xForPct(0);
    const avgLossX = distribution.losses > 0 ? xForPct(distribution.avgLossPct) : null;
    const avgProfitX = distribution.wins > 0 ? xForPct(distribution.avgProfitPct) : null;

    // Donut math
    const r = 50;
    const circ = 2 * Math.PI * r;
    const winFrac = distribution.total > 0 ? distribution.wins / distribution.total : 0;
    const lossFrac = distribution.total > 0 ? distribution.losses / distribution.total : 0;
    const winDash = winFrac * circ;
    const lossDash = lossFrac * circ;

    return (
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        {/* Histogram */}
        <div className="min-w-0 flex-1">
          <div className="mb-1 text-[12px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Returns distribution
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="h-[205px] w-full overflow-visible">
            {[0, 0.33, 0.66, 1].map((t, idx) => {
              const y = padT + plotH * (1 - t);
              const val = Math.round(maxCount * t);
              return (
                <g key={idx}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'}
                    strokeDasharray="2 2"
                  />
                  <text x={W - padR + 6} y={y + 3} fontSize="10" fill={isDark ? '#8B94A7' : '#5D606B'}>
                    {val}
                  </text>
                </g>
              );
            })}
            {/* Zero axis */}
            <line
              x1={zeroX}
              x2={zeroX}
              y1={padT}
              y2={padT + plotH}
              stroke={isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)'}
              strokeDasharray="2 2"
            />
            {/* Bars */}
            {distribution.buckets.map((b, i) => {
              const bh = (b.count / maxCount) * plotH;
              const x = padL + i * bw + bw * 0.1;
              const y = padT + plotH - bh;
              return (
                <rect
                  key={b.fromPct}
                  x={x}
                  y={y}
                  width={Math.max(2, bw * 0.8)}
                  height={bh}
                  rx={2}
                  fill={b.isProfit ? '#089981' : '#F23645'}
                  opacity={0.92}
                >
                  <title>
                    {`${b.fromPct}% to ${b.toPct}%: ${b.count} trade(s)`}
                  </title>
                </rect>
              );
            })}
            {/* Average loss & profit dashed markers */}
            {avgLossX !== null && avgLossX >= padL && avgLossX <= W - padR && (
              <line
                x1={avgLossX}
                x2={avgLossX}
                y1={padT}
                y2={padT + plotH}
                stroke="#F23645"
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            )}
            {avgProfitX !== null && avgProfitX >= padL && avgProfitX <= W - padR && (
              <line
                x1={avgProfitX}
                x2={avgProfitX}
                y1={padT}
                y2={padT + plotH}
                stroke="#089981"
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            )}
            {/* X-axis tick labels */}
            {distribution.buckets
              .filter((_, i) => n <= 12 || i % Math.ceil(n / 8) === 0 || i === n - 1)
              .map((b) => {
                const tx = xForPct(b.fromPct);
                return (
                  <text
                    key={`lbl-${b.fromPct}`}
                    x={tx}
                    y={H - 12}
                    textAnchor="middle"
                    fontSize="10"
                    fill={isDark ? '#8B94A7' : '#5D606B'}
                  >
                    {b.fromPct.toFixed(0)}%
                  </text>
                );
              })}
          </svg>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-4 text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#F23645]" />
              Loss
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#089981]" />
              Profit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#F23645]" />
              Average loss{' '}
              <strong style={{ color: '#F23645' }}>{distribution.avgLossPct.toFixed(2)}%</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#089981]" />
              Average profit{' '}
              <strong style={{ color: '#089981' }}>+{distribution.avgProfitPct.toFixed(2)}%</strong>
            </span>
          </div>
        </div>

        {/* Win rate Donut */}
        <div className="flex w-full shrink-0 flex-col items-center justify-center gap-3 lg:w-[220px]">
          <svg viewBox="0 0 130 130" className="h-[130px] w-[130px]">
            <circle
              cx="65"
              cy="65"
              r={r}
              fill="none"
              stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'}
              strokeWidth="12"
            />
            {lossDash > 0 && (
              <circle
                cx="65"
                cy="65"
                r={r}
                fill="none"
                stroke="#F23645"
                strokeWidth="12"
                strokeDasharray={`${lossDash} ${circ}`}
                transform="rotate(-90 65 65)"
              />
            )}
            {winDash > 0 && (
              <circle
                cx="65"
                cy="65"
                r={r}
                fill="none"
                stroke="#089981"
                strokeWidth="12"
                strokeDasharray={`${winDash} ${circ}`}
                strokeDashoffset={-lossDash}
                transform="rotate(-90 65 65)"
              />
            )}
            <text x="65" y="61" textAnchor="middle" fontSize="10" fill={isDark ? '#8B94A7' : '#5D606B'}>
              Win rate
            </text>
            <text x="65" y="77" textAnchor="middle" fontSize="15" fontWeight="700" fill="#089981">
              {distribution.winRate.toFixed(2)}%
            </text>
          </svg>
          <div className="flex w-full flex-col gap-1 text-[11.5px] tabular-nums">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#089981]" />
                Winning
              </span>
              <span>
                {distribution.wins} trades{' '}
                <span style={{ color: 'var(--tv-text-secondary)' }}>
                  {distribution.total > 0 ? ((distribution.wins / distribution.total) * 100).toFixed(2) : '0.00'}%
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#F23645]" />
                Losing
              </span>
              <span>
                {distribution.losses} trades{' '}
                <span style={{ color: 'var(--tv-text-secondary)' }}>
                  {distribution.total > 0 ? ((distribution.losses / distribution.total) * 100).toFixed(2) : '0.00'}%
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#FF9800]" />
                Breakevens
              </span>
              <span>
                {distribution.breakevens} trades{' '}
                <span style={{ color: 'var(--tv-text-secondary)' }}>
                  {distribution.total > 0 && distribution.breakevens > 0
                    ? `${((distribution.breakevens / distribution.total) * 100).toFixed(2)}%`
                    : '—'}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      style={{ backgroundColor: isDark ? '#06080D' : '#F4F6FA', color: 'var(--tv-text-primary)' }}
      data-testid="strategy-tester-panel"
    >
      {/* Top Sub-Toolbar */}
      <div
        className="flex h-[38px] shrink-0 items-center gap-2 overflow-x-auto px-3 text-[12px]"
        style={{
          backgroundColor: 'var(--tv-bg-panel)',
          borderBottom: '1px solid var(--tv-border)',
        }}
      >
        {/* View switcher: Overview | List of trades */}
        <div
          className="flex shrink-0 items-center rounded p-0.5"
          style={{ backgroundColor: 'var(--tv-bg-canvas)', border: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            className="flex h-[22px] w-[26px] items-center justify-center rounded transition-colors"
            style={{
              backgroundColor: viewMode === 'overview' ? 'var(--tv-bg-elevated)' : 'transparent',
              color: viewMode === 'overview' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setViewMode('overview')}
            title="Overview"
            data-testid="strategy-view-overview"
          >
            <TrendingUp size={13} />
          </button>
          <button
            type="button"
            className="flex h-[22px] w-[26px] items-center justify-center rounded transition-colors"
            style={{
              backgroundColor: viewMode === 'trades' ? 'var(--tv-bg-elevated)' : 'transparent',
              color: viewMode === 'trades' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setViewMode('trades')}
            title="List of trades"
            data-testid="strategy-view-trades"
          >
            <Table2 size={13} />
          </button>
        </div>

        {/* Strategy selector */}
        <div className="relative shrink-0" ref={stratMenuRef}>
          <button
            type="button"
            onClick={() => {
              if (strategyOptions.length <= 1) return;
              setStratMenuOpen((o) => !o);
              setPeriodOpen(false);
              setCapitalOpen(false);
              setCommOpen(false);
            }}
            className="flex h-[26px] items-center gap-1.5 rounded px-2 text-[12px] font-semibold hover:bg-[var(--tv-bg-hover)]"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="strategy-selector-btn"
          >
            <span className="max-w-[180px] truncate">{selectedStrat?.name}</span>
            {strategyOptions.length > 1 && <ChevronDown size={12} />}
          </button>
          <ToolbarPopover
            open={stratMenuOpen}
            anchorRef={stratMenuRef}
            width={220}
            estimatedHeight={180}
            onClose={() => setStratMenuOpen(false)}
            className="py-1"
            testId="strategy-selector-popover"
          >
            {strategyOptions.map((opt) => (
              <button
                key={opt.ind.id}
                type="button"
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] hover:bg-[var(--tv-bg-hover)]"
                style={{
                  color:
                    opt.ind.id === selectedStrat?.ind.id
                      ? 'var(--tv-accent)'
                      : 'var(--tv-text-primary)',
                }}
                onClick={() => {
                  setSelectedStratId(opt.ind.id);
                  setStratMenuOpen(false);
                }}
              >
                <span className="truncate">{opt.name}</span>
              </button>
            ))}
          </ToolbarPopover>
        </div>

        <span className="h-4 w-px shrink-0" style={{ backgroundColor: 'var(--tv-border)' }} />

        {/* Testing period selector (TradingView-style) + Load more history */}
        <div className="flex shrink-0 items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
          <div className="relative shrink-0" ref={periodRef}>
            <button
              type="button"
              onClick={() => {
                setPeriodOpen((o) => {
                  const next = !o;
                  if (next) {
                    setCustomViewOpen(false);
                    setCustomError(null);
                  }
                  return next;
                });
                setStratMenuOpen(false);
                setCapitalOpen(false);
                setCommOpen(false);
              }}
              className="flex h-[26px] items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors hover:brightness-110"
              style={{
                backgroundColor:
                  periodOpen || strategyTestingPeriod.preset !== 'available'
                    ? isDark
                      ? '#2A2E39'
                      : '#E0E3EB'
                    : 'var(--tv-bg-canvas)',
                border:
                  periodOpen || strategyTestingPeriod.preset !== 'available'
                    ? '1px solid var(--tv-border-strong)'
                    : '1px solid var(--tv-border)',
                color:
                  periodOpen || strategyTestingPeriod.preset !== 'available'
                    ? 'var(--tv-text-bright)'
                    : 'var(--tv-text-primary)',
              }}
              title="Select backtest testing period"
              data-testid="strategy-period-btn"
            >
              {loadingHistory ? (
                <Loader2 size={13} className="animate-spin" style={{ color: 'var(--tv-accent)' }} />
              ) : (
                <Calendar size={13} />
              )}
              <span className="tabular-nums">
                {report && report.barCount > 0
                  ? `${formatTradeDate(report.startTime)} — ${formatTradeDate(report.endTime)}`
                  : strategyTestingPeriod.preset === 'custom' &&
                    strategyTestingPeriod.customFrom !== undefined &&
                    strategyTestingPeriod.customTo !== undefined
                  ? `${formatTradeDate(strategyTestingPeriod.customFrom)} — ${formatTradeDate(strategyTestingPeriod.customTo)}`
                  : 'No data'}
              </span>
              {periodOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>

            <ToolbarPopover
              open={periodOpen}
              anchorRef={periodRef}
              width={276}
              estimatedHeight={330}
              onClose={() => {
                setPeriodOpen(false);
                setCustomViewOpen(false);
                setCustomError(null);
              }}
              className="overflow-hidden"
              testId="strategy-period-popover"
            >
              {!customViewOpen ? (
                <div>
                  <div
                    className="flex items-center justify-between px-3 py-2.5"
                    style={{ borderBottom: '1px solid var(--tv-border)' }}
                  >
                    <span
                      className="text-[12.5px] font-semibold"
                      style={{ color: 'var(--tv-text-bright)' }}
                    >
                      Testing period
                    </span>
                    <button
                      type="button"
                      disabled={strategyTestingPeriod.preset === 'available'}
                      onClick={handleResetTestingPeriod}
                      className="text-[11.5px] font-medium transition-opacity disabled:cursor-default disabled:opacity-40 hover:opacity-80"
                      style={{
                        color:
                          strategyTestingPeriod.preset === 'available'
                            ? 'var(--tv-text-muted)'
                            : 'var(--tv-text-secondary)',
                      }}
                      data-testid="strategy-period-reset-btn"
                    >
                      Reset
                    </button>
                  </div>

                  <div className="flex flex-col gap-0.5 p-1.5">
                    {TESTING_PERIOD_PRESETS.map((opt) => {
                      const active = strategyTestingPeriod.preset === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectTestingPreset(opt.id)}
                          className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-[12.5px] transition-colors hover:bg-[var(--tv-bg-hover)]"
                          style={
                            active
                              ? {
                                  backgroundColor: isDark ? '#F0F3FA' : '#131722',
                                  color: isDark ? '#131722' : '#FFFFFF',
                                  fontWeight: 500,
                                }
                              : {
                                  color: 'var(--tv-text-bright)',
                                }
                          }
                          data-testid={`strategy-period-opt-${opt.id}`}
                        >
                          <span>{opt.label}</span>
                          {opt.badge && (
                            <span
                              className="text-[11px]"
                              style={{
                                color: active
                                  ? isDark
                                    ? '#434651'
                                    : '#D1D4DC'
                                  : 'var(--tv-text-secondary)',
                              }}
                            >
                              {opt.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="p-1.5"
                    style={{ borderTop: '1px solid var(--tv-border)' }}
                  >
                    <button
                      type="button"
                      onClick={openCustomDateRangeView}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[12.5px] transition-colors hover:bg-[var(--tv-bg-hover)]"
                      style={
                        strategyTestingPeriod.preset === 'custom'
                          ? {
                              backgroundColor: isDark ? '#F0F3FA' : '#131722',
                              color: isDark ? '#131722' : '#FFFFFF',
                              fontWeight: 500,
                            }
                          : { color: 'var(--tv-text-bright)' }
                      }
                      data-testid="strategy-period-opt-custom"
                    >
                      <span className="flex items-center gap-2">
                        <Calendar size={14} />
                        <span>Custom date range</span>
                      </span>
                      {strategyTestingPeriod.preset === 'custom' &&
                        strategyTestingPeriod.customFrom !== undefined &&
                        strategyTestingPeriod.customTo !== undefined && (
                          <span
                            className="text-[10.5px] tabular-nums"
                            style={{ color: isDark ? '#434651' : '#D1D4DC' }}
                          >
                            {formatTradeDate(strategyTestingPeriod.customFrom, false)}–
                            {formatTradeDate(strategyTestingPeriod.customTo, false)}
                          </span>
                        )}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyCustomRange();
                    }
                  }}
                >
                  <div
                    className="flex items-center justify-between px-2.5 py-2"
                    style={{ borderBottom: '1px solid var(--tv-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCustomViewOpen(false);
                        setCustomError(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-[12px] font-semibold hover:bg-[var(--tv-bg-hover)]"
                      style={{ color: 'var(--tv-text-bright)' }}
                    >
                      <ArrowLeft size={13} />
                      Custom date range
                    </button>
                    <button
                      type="button"
                      onClick={handleResetTestingPeriod}
                      className="text-[11px] font-medium hover:opacity-80"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      Reset
                    </button>
                  </div>

                  <div className="flex flex-col gap-2.5 p-3 text-[11.5px]">
                    <div>
                      <label
                        className="mb-1 block text-[11px] font-medium"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        From (UTC)
                      </label>
                      <div className="grid grid-cols-[1fr_86px] gap-1.5">
                        <input
                          type="date"
                          value={customFromDate}
                          onChange={(e) => {
                            setCustomFromDate(e.target.value);
                            setCustomError(null);
                          }}
                          className="h-[28px] w-full rounded px-2 text-[11.5px] tabular-nums outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-canvas)',
                            border: '1px solid var(--tv-border-strong)',
                            color: 'var(--tv-text-bright)',
                            colorScheme: isDark ? 'dark' : 'light',
                          }}
                          data-testid="strategy-custom-from-date"
                        />
                        <input
                          type="time"
                          value={customFromTime}
                          onChange={(e) => {
                            setCustomFromTime(e.target.value);
                            setCustomError(null);
                          }}
                          className="h-[28px] w-full rounded px-1.5 text-[11.5px] tabular-nums outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-canvas)',
                            border: '1px solid var(--tv-border-strong)',
                            color: 'var(--tv-text-bright)',
                            colorScheme: isDark ? 'dark' : 'light',
                          }}
                          data-testid="strategy-custom-from-time"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        className="mb-1 block text-[11px] font-medium"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        To (UTC)
                      </label>
                      <div className="grid grid-cols-[1fr_86px] gap-1.5">
                        <input
                          type="date"
                          value={customToDate}
                          onChange={(e) => {
                            setCustomToDate(e.target.value);
                            setCustomError(null);
                          }}
                          className="h-[28px] w-full rounded px-2 text-[11.5px] tabular-nums outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-canvas)',
                            border: '1px solid var(--tv-border-strong)',
                            color: 'var(--tv-text-bright)',
                            colorScheme: isDark ? 'dark' : 'light',
                          }}
                          data-testid="strategy-custom-to-date"
                        />
                        <input
                          type="time"
                          value={customToTime}
                          onChange={(e) => {
                            setCustomToTime(e.target.value);
                            setCustomError(null);
                          }}
                          className="h-[28px] w-full rounded px-1.5 text-[11.5px] tabular-nums outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-canvas)',
                            border: '1px solid var(--tv-border-strong)',
                            color: 'var(--tv-text-bright)',
                            colorScheme: isDark ? 'dark' : 'light',
                          }}
                          data-testid="strategy-custom-to-time"
                        />
                      </div>
                    </div>

                    {candles.length > 0 && (
                      <div className="text-[10.5px] leading-snug" style={{ color: 'var(--tv-text-muted)' }}>
                        Loaded: {formatTradeDate(candles[0].time)} —{' '}
                        {formatTradeDate(candles[candles.length - 1].time)}
                        <div>Older data auto-loads on Apply (up to 10,000 bars).</div>
                      </div>
                    )}

                    {customError && (
                      <div
                        className="rounded px-2 py-1 text-[11px]"
                        style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
                      >
                        {customError}
                      </div>
                    )}

                    <div className="flex justify-end gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomViewOpen(false);
                          setCustomError(null);
                        }}
                        className="rounded px-2.5 py-1 text-[11.5px] hover:bg-[var(--tv-bg-hover)]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyCustomRange}
                        className="rounded px-3 py-1 text-[11.5px] font-medium text-white hover:opacity-90"
                        style={{ backgroundColor: 'var(--tv-accent)' }}
                        data-testid="strategy-custom-apply-btn"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </ToolbarPopover>
          </div>

          <span className="text-[10.5px]" style={{ color: 'var(--tv-text-muted)' }}>
            ({report?.barCount ?? candles.length} bars)
          </span>
          <button
            type="button"
            onClick={handleLoadMoreHistory}
            disabled={loadingHistory || candles.length === 0}
            className="inline-flex h-[22px] items-center gap-1 rounded px-2 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
            style={{
              color: 'var(--tv-text-primary)',
              border: '1px solid var(--tv-border-strong)',
            }}
            title="Fetch older historical candles for a longer backtest"
          >
            {loadingHistory ? <Loader2 size={11} className="animate-spin" /> : <Download size={11} />}
            Load history
          </button>
          {historyNote && (
            <span className="text-[10.5px]" style={{ color: 'var(--tv-accent)' }}>
              {historyNote}
            </span>
          )}
        </div>

        <span className="h-4 w-px shrink-0" style={{ backgroundColor: 'var(--tv-border)' }} />

        {/* Initial capital popover */}
        <div className="relative shrink-0" ref={capitalRef}>
          <button
            type="button"
            onClick={() => {
              setCapitalOpen((o) => !o);
              setStratMenuOpen(false);
              setPeriodOpen(false);
              setCommOpen(false);
            }}
            className="flex h-[24px] items-center gap-1 rounded px-2 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
            style={{ color: 'var(--tv-text-bright)' }}
            title="Override initial capital"
            data-testid="strategy-capital-btn"
          >
            <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>$</span>
            <span className="tabular-nums">
              {formatCompactNumber(report?.initialCapital ?? 10000)} {cur}
            </span>
            <ChevronDown size={11} />
          </button>
          <ToolbarPopover
            open={capitalOpen}
            anchorRef={capitalRef}
            width={210}
            estimatedHeight={150}
            onClose={() => setCapitalOpen(false)}
            className="p-2.5 text-[12px]"
            testId="strategy-capital-popover"
          >
            <div className="mb-1.5 text-[11px] font-medium" style={{ color: 'var(--tv-text-secondary)' }}>
              Initial capital ({cur})
            </div>
            <input
              type="number"
              value={capitalDraft}
              onChange={(e) => setCapitalDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = Number(capitalDraft);
                  if (Number.isFinite(n) && n > 0) setCapitalOverride(n);
                  setCapitalOpen(false);
                }
              }}
              className="mb-2 h-[28px] w-full rounded px-2 text-[12px] tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-canvas)',
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-bright)',
              }}
            />
            <div className="mb-2 flex gap-1">
              {[1000, 10000, 100000].map((v) => (
                <button
                  key={v}
                  type="button"
                  className="flex-1 rounded py-1 text-[11px] hover:bg-[var(--tv-bg-hover)]"
                  style={{ border: '1px solid var(--tv-border)' }}
                  onClick={() => {
                    setCapitalDraft(String(v));
                    setCapitalOverride(v);
                    setCapitalOpen(false);
                  }}
                >
                  {v >= 1000 ? `${v / 1000}K` : v}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                className="rounded px-2 py-1 text-[11px] hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  setCapitalOverride(undefined);
                  setCapitalOpen(false);
                }}
              >
                Reset
              </button>
              <button
                type="button"
                className="rounded px-2.5 py-1 text-[11px] font-medium text-white"
                style={{ backgroundColor: 'var(--tv-accent)' }}
                onClick={() => {
                  const n = Number(capitalDraft);
                  if (Number.isFinite(n) && n > 0) setCapitalOverride(n);
                  setCapitalOpen(false);
                }}
              >
                Apply
              </button>
            </div>
          </ToolbarPopover>
        </div>

        {/* Commission popover */}
        <div className="relative shrink-0" ref={commRef}>
          <button
            type="button"
            onClick={() => {
              setCommOpen((o) => !o);
              setStratMenuOpen(false);
              setPeriodOpen(false);
              setCapitalOpen(false);
            }}
            className="flex h-[24px] items-center gap-1 rounded px-2 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
            style={{ color: 'var(--tv-text-primary)' }}
            title="Override commission %"
            data-testid="strategy-comm-btn"
          >
            <Percent size={11} style={{ color: 'var(--tv-text-secondary)' }} />
            <span className="tabular-nums">
              {commOverride === undefined && report?.commissionType === 'cash_per_contract'
                ? `$${report.commissionValue ?? 0}/ct`
                : commOverride === undefined && report?.commissionType === 'cash_per_order'
                ? `$${report.commissionValue ?? 0}/ord`
                : `${(report?.commissionPct ?? 0).toFixed(2)}%`}
            </span>
            <ChevronDown size={11} />
          </button>
          <ToolbarPopover
            open={commOpen}
            anchorRef={commRef}
            width={200}
            estimatedHeight={150}
            onClose={() => setCommOpen(false)}
            className="p-2.5 text-[12px]"
            testId="strategy-comm-popover"
          >
            <div className="mb-1.5 text-[11px] font-medium" style={{ color: 'var(--tv-text-secondary)' }}>
              Commission per order (%)
            </div>
            <input
              type="number"
              step="0.01"
              min="0"
              value={commDraft}
              onChange={(e) => setCommDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = Number(commDraft);
                  if (Number.isFinite(n) && n >= 0) setCommOverride(n);
                  setCommOpen(false);
                }
              }}
              className="mb-2 h-[28px] w-full rounded px-2 text-[12px] tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-canvas)',
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-bright)',
              }}
            />
            <div className="mb-2 flex gap-1">
              {[0, 0.04, 0.05, 0.1].map((v) => (
                <button
                  key={v}
                  type="button"
                  className="flex-1 rounded py-1 text-[10.5px] hover:bg-[var(--tv-bg-hover)]"
                  style={{ border: '1px solid var(--tv-border)' }}
                  onClick={() => {
                    setCommDraft(String(v));
                    setCommOverride(v);
                    setCommOpen(false);
                  }}
                >
                  {v}%
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                className="rounded px-2 py-1 text-[11px] hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  setCommOverride(undefined);
                  setCommOpen(false);
                }}
              >
                Reset
              </button>
              <button
                type="button"
                className="rounded px-2.5 py-1 text-[11px] font-medium text-white"
                style={{ backgroundColor: 'var(--tv-accent)' }}
                onClick={() => {
                  const n = Number(commDraft);
                  if (Number.isFinite(n) && n >= 0) setCommOverride(n);
                  setCommOpen(false);
                }}
              >
                Apply
              </button>
            </div>
          </ToolbarPopover>
        </div>

        <span className="h-4 w-px shrink-0" style={{ backgroundColor: 'var(--tv-border)' }} />

        {/* Add alert button */}
        <button
          type="button"
          className="tv-btn h-[26px] w-[26px] shrink-0"
          onClick={() => {
            if (selectedStrat) {
              openAlertModal(candles[candles.length - 1]?.close ?? null, {
                symbol: activePane.symbol,
                interval: activePane.interval,
                sourcePaneId: activePane.id,
                sourceIndicatorId: selectedStrat.ind.id,
              });
            }
          }}
          title="Add alert on strategy (Alt + A)"
          data-testid="strategy-tester-add-alert-btn"
        >
          <AlertClockIcon size={15} />
        </button>

        {/* Auto-Trade button */}
        {(() => {
          const matchedBot = selectedStrat
            ? autoTradeBots.find(
                (b) =>
                  b.indicatorId === selectedStrat.ind.id &&
                  b.symbol === activePane.symbol &&
                  b.interval === activePane.interval
              )
            : undefined;
          return (
            <button
              type="button"
              className="tv-btn relative inline-flex h-[26px] shrink-0 items-center gap-1 px-2 text-[11.5px] font-medium"
              style={{
                color: matchedBot?.enabled ? '#089981' : 'var(--tv-text-secondary)',
                backgroundColor: matchedBot?.enabled ? 'rgba(8, 153, 129, 0.14)' : 'transparent',
              }}
              onClick={() => {
                if (!selectedStrat) return;
                if (matchedBot) {
                  openEditAutoTradeBotModal(matchedBot.id);
                } else {
                  openAutoTradeModal({
                    symbol: activePane.symbol,
                    interval: activePane.interval,
                    sourcePaneId: activePane.id,
                    sourceIndicatorId: selectedStrat.ind.id,
                  });
                }
              }}
              title={
                matchedBot
                  ? `Auto-Trade ${matchedBot.enabled ? 'RUNNING' : 'PAUSED'} — click to configure`
                  : 'Add Auto-Trade on this strategy'
              }
              data-testid="strategy-tester-auto-trade-btn"
            >
              <Bot size={14} />
              <span>{matchedBot?.enabled ? 'Auto ON' : 'Auto-Trade'}</span>
            </button>
          );
        })()}

        {/* Strategy settings button */}
        <button
          type="button"
          className="tv-btn h-[26px] w-[26px] shrink-0"
          onClick={() => {
            if (selectedStrat) {
              setEditingIndicator({ paneId: activePane.id, indicatorId: selectedStrat.ind.id });
            }
          }}
          title="Strategy inputs & settings"
        >
          <Settings size={14} />
        </button>
      </div>

      {/* Error banner */}
      {backtestResult.error && (
        <div
          className="mx-3 mt-2 rounded px-3 py-2 text-[12px]"
          style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
        >
          {backtestResult.error}
        </div>
      )}

      {/* Body */}
      {!report ? (
        <div className="flex flex-1 items-center justify-center text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>
          {candles.length === 0 ? 'Waiting for chart candles...' : 'Unable to compute backtest report.'}
        </div>
      ) : report.barCount === 0 ? (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-2.5 px-4 text-center text-[12px]"
          style={{ color: 'var(--tv-text-secondary)' }}
          data-testid="strategy-period-empty"
        >
          <Calendar size={26} style={{ color: 'var(--tv-text-muted)' }} />
          <div>
            <div className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
              No candles in the selected testing period.
            </div>
            {loadingHistory && (
              <div className="mt-1 text-[11.5px]" style={{ color: 'var(--tv-accent)' }}>
                Loading older historical candles...
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleResetTestingPeriod}
            className="inline-flex h-[28px] items-center rounded px-3 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
            style={{
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
          >
            Reset to Available chart range
          </button>
        </div>
      ) : viewMode === 'overview' ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-3.5">
            {/* 1. Interactive Equity / Cumulative PnL / Drawdown Chart Card */}
            <div style={cardStyle} className="overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1">
                <div
                  className="inline-flex items-center rounded-md p-0.5 text-[12px]"
                  style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                >
                  {(
                    [
                      ['equity', 'Equity'],
                      ['cumulative', 'Cumulative PnL'],
                      ['drawdown', 'Drawdown'],
                    ] as [ChartTab, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className="rounded px-2.5 py-1 text-[11.5px] font-medium transition-colors"
                      style={{
                        backgroundColor:
                          chartTab === id ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                        color:
                          chartTab === id ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                      }}
                      onClick={() => setChartTab(id)}
                      data-testid={`strategy-chart-tab-${id}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <div
                    className="inline-flex items-center rounded-md p-0.5 text-[11.5px]"
                    style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                  >
                    <button
                      type="button"
                      className="rounded px-2 py-0.5 font-semibold"
                      style={{
                        backgroundColor:
                          valueUnit === 'currency'
                            ? isDark
                              ? '#2A2F3D'
                              : '#FFFFFF'
                            : 'transparent',
                        color:
                          valueUnit === 'currency'
                            ? 'var(--tv-text-bright)'
                            : 'var(--tv-text-secondary)',
                      }}
                      onClick={() => setValueUnit('currency')}
                    >
                      $
                    </button>
                    <button
                      type="button"
                      className="rounded px-2 py-0.5 font-semibold"
                      style={{
                        backgroundColor:
                          valueUnit === 'percent'
                            ? isDark
                              ? '#2A2F3D'
                              : '#FFFFFF'
                            : 'transparent',
                        color:
                          valueUnit === 'percent'
                            ? 'var(--tv-text-bright)'
                            : 'var(--tv-text-secondary)',
                      }}
                      onClick={() => setValueUnit('percent')}
                    >
                      %
                    </button>
                  </div>
                  <button
                    type="button"
                    className="tv-btn h-[24px] w-[24px]"
                    title="Reset chart zoom"
                    onClick={() => chartApiRef.current?.timeScale().fitContent()}
                  >
                    <Scan size={13} />
                  </button>
                </div>
              </div>

              <div className="relative h-[220px] w-full">
                {/* Floating Legend */}
                <div
                  className="pointer-events-auto absolute left-3 top-2 z-10 flex flex-col gap-0.5 rounded px-2 py-1 text-[11px] tabular-nums"
                  style={{ backgroundColor: isDark ? 'rgba(11,14,20,0.75)' : 'rgba(255,255,255,0.82)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: chartTab === 'drawdown' ? '#F23645' : '#089981' }}
                    />
                    <span style={{ color: 'var(--tv-text-secondary)' }}>
                      {chartTab === 'equity'
                        ? 'Equity'
                        : chartTab === 'cumulative'
                        ? 'Cumulative PnL'
                        : 'Drawdown'}
                    </span>
                    <span
                      className="font-semibold"
                      style={{ color: chartTab === 'drawdown' ? '#F23645' : '#089981' }}
                    >
                      {hoverLegend.main !== null
                        ? formatChartMoney(hoverLegend.main, valueUnit === 'percent')
                        : '—'}
                    </span>
                  </div>
                  {chartTab !== 'drawdown' && (
                    <button
                      type="button"
                      className="flex items-center gap-1.5 text-left opacity-80 hover:opacity-100"
                      onClick={() => setShowBuyAndHold((v) => !v)}
                    >
                      <span className="inline-block h-2 w-2 rounded-full bg-[#787B86]" />
                      <span style={{ color: 'var(--tv-text-secondary)' }}>Buy and hold</span>
                      <span className="font-medium" style={{ color: 'var(--tv-text-primary)' }}>
                        {hoverLegend.bah !== null
                          ? formatChartMoney(hoverLegend.bah, valueUnit === 'percent')
                          : '—'}
                      </span>
                      {showBuyAndHold ? (
                        <Eye size={11} style={{ color: 'var(--tv-text-secondary)' }} />
                      ) : (
                        <EyeOff size={11} style={{ color: 'var(--tv-text-muted)' }} />
                      )}
                    </button>
                  )}
                </div>

                <div ref={chartContainerRef} className="h-full w-full" />
              </div>
            </div>

            {/* 2. KPI Summary Cards */}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div style={cardStyle} className="px-3.5 py-2.5">
                <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Total PnL
                </div>
                <div
                  className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[14px] font-semibold tabular-nums"
                  style={{ color: report.totalPnl >= 0 ? '#089981' : '#F23645' }}
                >
                  <span>{formatSignedCurrency(report.totalPnl, cur)}</span>
                  <span className="text-[12px]">
                    {report.totalPnlPct >= 0 ? '+' : ''}
                    {report.totalPnlPct.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                    %
                  </span>
                </div>
              </div>

              <div style={cardStyle} className="px-3.5 py-2.5">
                <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Max drawdown
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[14px] font-semibold tabular-nums" style={{ color: 'var(--tv-text-bright)' }}>
                  <span>
                    {report.maxDrawdown.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    <span className="text-[11px] font-normal" style={{ color: 'var(--tv-text-secondary)' }}>
                      {cur}
                    </span>
                  </span>
                  <span className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    {report.maxDrawdownPct.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div style={cardStyle} className="px-3.5 py-2.5">
                <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Profitable trades
                </div>
                <div className="mt-1 flex items-baseline gap-2 text-[14px] font-semibold tabular-nums" style={{ color: 'var(--tv-text-bright)' }}>
                  <span>{report.all.winRate.toFixed(2)}%</span>
                  <span className="text-[12px] font-normal" style={{ color: 'var(--tv-text-secondary)' }}>
                    {report.all.winningTrades}/{report.all.totalTrades}
                  </span>
                </div>
              </div>

              <div style={cardStyle} className="px-3.5 py-2.5">
                <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Profit factor
                </div>
                <div className="mt-1 text-[14px] font-semibold tabular-nums" style={{ color: 'var(--tv-text-bright)' }}>
                  {formatProfitFactor(report.all.profitFactor)}
                </div>
              </div>
            </div>

            {/* 3. Expandable All Metrics Section */}
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setShowAllMetrics((v) => !v)}
                className="mx-auto mb-2 inline-flex items-center gap-1 rounded px-3 py-1 text-[12px] font-medium hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                <span>All metrics</span>
                {showAllMetrics ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {showAllMetrics && (
                <div style={cardStyle} className="overflow-x-auto">
                  <table className="w-full border-collapse text-[12px] tabular-nums">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--tv-border)', color: 'var(--tv-text-secondary)' }}>
                        <th className="px-3.5 py-2 text-left font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                          Metrics
                        </th>
                        <th className="px-3 py-2 text-right font-medium">All</th>
                        <th className="px-3 py-2 text-right font-medium">Long</th>
                        <th className="px-3 py-2 text-right font-medium">Short</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        {
                          label: 'Total PnL',
                          all: formatSignedCurrency(report.all.netProfit, cur),
                          long: formatSignedCurrency(report.long.netProfit, cur),
                          short: formatSignedCurrency(report.short.netProfit, cur),
                          colorAll: report.all.netProfit >= 0 ? '#089981' : '#F23645',
                          colorLong: report.long.netProfit >= 0 ? '#089981' : '#F23645',
                          colorShort: report.short.netProfit >= 0 ? '#089981' : '#F23645',
                        },
                        {
                          label: 'Net profit (%)',
                          all: `${report.all.netProfitPct >= 0 ? '+' : ''}${report.all.netProfitPct.toFixed(2)}%`,
                          long: `${report.long.netProfitPct >= 0 ? '+' : ''}${report.long.netProfitPct.toFixed(2)}%`,
                          short: `${report.short.netProfitPct >= 0 ? '+' : ''}${report.short.netProfitPct.toFixed(2)}%`,
                          colorAll: report.all.netProfitPct >= 0 ? '#089981' : '#F23645',
                          colorLong: report.long.netProfitPct >= 0 ? '#089981' : '#F23645',
                          colorShort: report.short.netProfitPct >= 0 ? '#089981' : '#F23645',
                        },
                        {
                          label: 'Max drawdown',
                          all: `-${report.maxDrawdownPct.toFixed(2)}%`,
                          long: '—',
                          short: '—',
                          colorAll: '#F23645',
                        },
                        {
                          label: 'Win rate',
                          all: `${report.all.winRate.toFixed(2)}%`,
                          long: `${report.long.winRate.toFixed(2)}%`,
                          short: `${report.short.winRate.toFixed(2)}%`,
                        },
                        {
                          label: 'Profit factor',
                          all: formatProfitFactor(report.all.profitFactor),
                          long: formatProfitFactor(report.long.profitFactor),
                          short: formatProfitFactor(report.short.profitFactor),
                        },
                        {
                          label: 'Total trades',
                          all: String(report.all.totalTrades),
                          long: String(report.long.totalTrades),
                          short: String(report.short.totalTrades),
                        },
                        {
                          label: 'Commission',
                          all: `${report.all.commission.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`,
                          long: `${report.long.commission.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`,
                          short: `${report.short.commission.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`,
                        },
                        {
                          label: 'Annualized return (CAGR)',
                          all: `${report.cagrPct >= 0 ? '+' : ''}${report.cagrPct.toFixed(2)}%`,
                          long: '—',
                          short: '—',
                          colorAll: report.cagrPct >= 0 ? '#089981' : '#F23645',
                        },
                        {
                          label: 'Sharpe ratio',
                          all: report.sharpeRatio.toFixed(3),
                          long: '—',
                          short: '—',
                        },
                        {
                          label: 'Buy & hold return',
                          all: `${report.buyAndHoldPct >= 0 ? '+' : ''}${report.buyAndHoldPct.toFixed(2)}%`,
                          long: '—',
                          short: '—',
                          colorAll: report.buyAndHoldPct >= 0 ? '#089981' : '#F23645',
                        },
                        {
                          label: 'Average holding time',
                          all: formatHoldingDuration(report.all.avgHoldingMs),
                          long: formatHoldingDuration(report.long.avgHoldingMs),
                          short: formatHoldingDuration(report.short.avgHoldingMs),
                        },
                        {
                          label: 'Average win',
                          all: `+${report.all.avgWinPct.toFixed(2)}%`,
                          long: `+${report.long.avgWinPct.toFixed(2)}%`,
                          short: `+${report.short.avgWinPct.toFixed(2)}%`,
                          colorAll: '#089981',
                          colorLong: '#089981',
                          colorShort: '#089981',
                        },
                        {
                          label: 'Average loss',
                          all: `${report.all.avgLossPct.toFixed(2)}%`,
                          long: `${report.long.avgLossPct.toFixed(2)}%`,
                          short: `${report.short.avgLossPct.toFixed(2)}%`,
                          colorAll: '#F23645',
                          colorLong: '#F23645',
                          colorShort: '#F23645',
                        },
                        {
                          label: 'Ratio Avg Win / Avg Loss',
                          all: formatProfitFactor(report.all.payoffRatio),
                          long: formatProfitFactor(report.long.payoffRatio),
                          short: formatProfitFactor(report.short.payoffRatio),
                        },
                        {
                          label: 'Largest winning trade',
                          all: `+${report.all.largestWinPct.toFixed(2)}%`,
                          long: `+${report.long.largestWinPct.toFixed(2)}%`,
                          short: `+${report.short.largestWinPct.toFixed(2)}%`,
                          colorAll: '#089981',
                        },
                        {
                          label: 'Largest losing trade',
                          all: `${report.all.largestLossPct.toFixed(2)}%`,
                          long: `${report.long.largestLossPct.toFixed(2)}%`,
                          short: `${report.short.largestLossPct.toFixed(2)}%`,
                          colorAll: '#F23645',
                        },
                        {
                          label: 'Max consecutive wins',
                          all: String(report.all.maxConsecutiveWins),
                          long: String(report.long.maxConsecutiveWins),
                          short: String(report.short.maxConsecutiveWins),
                        },
                        {
                          label: 'Max consecutive losses',
                          all: String(report.all.maxConsecutiveLosses),
                          long: String(report.long.maxConsecutiveLosses),
                          short: String(report.short.maxConsecutiveLosses),
                        },
                      ].map((row) => (
                        <tr
                          key={row.label}
                          className="hover:bg-[var(--tv-bg-hover)]"
                          style={{ borderBottom: '1px solid var(--tv-border)' }}
                        >
                          <td className="px-3.5 py-1.5" style={{ color: 'var(--tv-text-primary)' }}>
                            {row.label}
                          </td>
                          <td className="px-3 py-1.5 text-right font-medium" style={{ color: row.colorAll ?? 'var(--tv-text-bright)' }}>
                            {row.all}
                          </td>
                          <td className="px-3 py-1.5 text-right" style={{ color: row.colorLong ?? 'var(--tv-text-primary)' }}>
                            {row.long}
                          </td>
                          <td className="px-3 py-1.5 text-right" style={{ color: row.colorShort ?? 'var(--tv-text-primary)' }}>
                            {row.short}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 4. Performance analysis */}
            <div>
              <div className="mb-2">
                <div className="text-[14px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                  Performance analysis
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Where the money comes from and what it costs.
                </div>
              </div>
              <div style={cardStyle} className="p-3.5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="inline-flex items-center rounded-md p-0.5 text-[11.5px]"
                    style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                  >
                    {(
                      [
                        ['breakdown', 'Breakdown'],
                        ['periodical', 'Periodical'],
                        ['benchmarking', 'Benchmarking'],
                      ] as [PerfTab, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="rounded px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor:
                            perfTab === id ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color:
                            perfTab === id ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setPerfTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {perfTab === 'breakdown' && (
                    <div
                      className="inline-flex items-center rounded-md p-0.5 text-[11.5px]"
                      style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                    >
                      <button
                        type="button"
                        className="rounded px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor:
                            breakdownMode === 'signals' ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color:
                            breakdownMode === 'signals' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setBreakdownMode('signals')}
                      >
                        By signals
                      </button>
                      <button
                        type="button"
                        className="rounded px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor:
                            breakdownMode === 'side' ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color:
                            breakdownMode === 'side' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setBreakdownMode('side')}
                      >
                        By side
                      </button>
                    </div>
                  )}

                  {perfTab === 'periodical' && (
                    <div
                      className="inline-flex items-center rounded-md p-0.5 text-[11.5px]"
                      style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                    >
                      <button
                        type="button"
                        className="rounded px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor: periodMode === 'yearly' ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color: periodMode === 'yearly' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setPeriodMode('yearly')}
                      >
                        Yearly
                      </button>
                      <button
                        type="button"
                        className="rounded px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor: periodMode === 'monthly' ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color: periodMode === 'monthly' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setPeriodMode('monthly')}
                      >
                        Monthly
                      </button>
                    </div>
                  )}
                </div>

                {perfTab === 'breakdown' && (
                  <>
                    <div className="mb-3 text-[12px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                      Profits and losses
                    </div>
                    {renderDivergingBreakdown(
                      breakdownMode === 'side' ? report.breakdownBySide : report.breakdownBySignal
                    )}
                  </>
                )}

                {perfTab === 'periodical' && (() => {
                  const rows = periodMode === 'yearly' ? report.yearlyReturns : report.monthlyReturns.slice(-24);
                  if (rows.length === 0) {
                    return <div className="py-6 text-center text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>No closed trades yet.</div>;
                  }
                  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)));
                  return (
                    <div className="flex flex-col gap-2">
                      <div className="flex h-[160px] items-end gap-1.5 overflow-x-auto pb-1">
                        {rows.map((r) => {
                          const hPct = Math.max(4, (Math.abs(r.pnl) / maxAbs) * 100);
                          return (
                            <div
                              key={r.period}
                              className="flex min-w-[38px] flex-1 flex-col items-center justify-end gap-1"
                              title={`${r.period}: ${formatSignedCurrency(r.pnl, cur)} (${r.trades} trades, ${r.wins} wins)`}
                            >
                              <div className="flex h-[130px] w-full items-end justify-center">
                                <div
                                  className="w-[70%] max-w-[36px] rounded-t transition-all"
                                  style={{
                                    height: `${hPct}%`,
                                    backgroundColor: r.pnl >= 0 ? '#089981' : '#F23645',
                                  }}
                                />
                              </div>
                              <div className="text-[10px] tabular-nums" style={{ color: 'var(--tv-text-secondary)' }}>
                                {periodMode === 'monthly' ? r.period.slice(2) : r.period}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {perfTab === 'benchmarking' && (() => {
                  const maxAbs = Math.max(1, Math.abs(report.totalPnlPct), Math.abs(report.buyAndHoldPct));
                  return (
                    <div className="flex flex-col gap-3 text-[12px] tabular-nums">
                      {[
                        { label: 'Strategy Return', val: report.totalPnlPct, money: report.totalPnl, color: '#089981' },
                        { label: 'Buy & Hold Return', val: report.buyAndHoldPct, money: report.buyAndHoldPnl, color: '#787B86' },
                      ].map((row) => (
                        <div key={row.label} className="grid grid-cols-[140px_1fr_180px] items-center gap-3">
                          <span className="font-medium">{row.label}</span>
                          <div className="h-[12px] overflow-hidden rounded-full" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }}>
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, (Math.abs(row.val) / maxAbs) * 100)}%`,
                                backgroundColor: row.val >= 0 ? row.color : '#F23645',
                              }}
                            />
                          </div>
                          <span className="text-right font-semibold" style={{ color: row.val >= 0 ? '#089981' : '#F23645' }}>
                            {row.val >= 0 ? '+' : ''}
                            {row.val.toFixed(2)}% ({formatSignedCurrency(row.money, cur)})
                          </span>
                        </div>
                      ))}
                      <div className="pt-1 text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                        Outperformance vs Buy &amp; Hold:{' '}
                        <strong style={{ color: report.totalPnlPct - report.buyAndHoldPct >= 0 ? '#089981' : '#F23645' }}>
                          {report.totalPnlPct - report.buyAndHoldPct >= 0 ? '+' : ''}
                          {(report.totalPnlPct - report.buyAndHoldPct).toFixed(2)}%
                        </strong>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* 5. Trades analysis */}
            <div>
              <div className="mb-2">
                <div className="text-[14px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                  Trades analysis
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  What wins, what loses, and when.
                </div>
              </div>
              <div style={cardStyle} className="p-3.5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="inline-flex items-center rounded-md p-0.5 text-[11.5px]"
                    style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                  >
                    {(
                      [
                        ['distribution', 'Distribution'],
                        ['streaks', 'Streaks'],
                        ['time', 'Time patterns'],
                        ['excursions', 'Excursions'],
                      ] as [TradeAnalysisTab, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="rounded px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor:
                            tradeAnalysisTab === id ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color:
                            tradeAnalysisTab === id ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setTradeAnalysisTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div
                    className="inline-flex items-center rounded-md p-0.5 text-[11.5px]"
                    style={{ backgroundColor: isDark ? '#151922' : '#EDF0F5' }}
                  >
                    {(['all', 'long', 'short'] as SideFilter[]).map((sf) => (
                      <button
                        key={sf}
                        type="button"
                        className="rounded px-2.5 py-1 font-medium capitalize"
                        style={{
                          backgroundColor:
                            sideFilter === sf ? (isDark ? '#2A2F3D' : '#FFFFFF') : 'transparent',
                          color:
                            sideFilter === sf ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setSideFilter(sf)}
                      >
                        {sf}
                      </button>
                    ))}
                  </div>
                </div>

                {tradeAnalysisTab === 'distribution' && renderDistributionChart()}

                {tradeAnalysisTab === 'streaks' && streaks && (() => {
                  const maxWinCount = Math.max(1, ...streaks.winStreaks.map((x) => x.count));
                  const maxLossCount = Math.max(1, ...streaks.lossStreaks.map((x) => x.count));
                  return (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-[12px] tabular-nums">
                    <div>
                      <div className="mb-2 flex items-center justify-between font-semibold">
                        <span style={{ color: '#089981' }}>Winning streaks</span>
                        <span style={{ color: 'var(--tv-text-secondary)' }}>
                          Max: {streaks.maxWinStreak} · Avg: {streaks.avgWinStreak.toFixed(1)}
                        </span>
                      </div>
                      {streaks.winStreaks.length === 0 ? (
                        <div style={{ color: 'var(--tv-text-muted)' }}>No winning streaks.</div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {streaks.winStreaks.map((s) => (
                            <div key={s.length} className="grid grid-cols-[60px_1fr_40px] items-center gap-2">
                              <span>{s.length}x win</span>
                              <div className="h-[10px] overflow-hidden rounded-full" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }}>
                                <div className="h-full rounded-full bg-[#089981]" style={{ width: `${(s.count / maxWinCount) * 100}%` }} />
                              </div>
                              <span className="text-right">{s.count}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="mb-2 flex items-center justify-between font-semibold">
                        <span style={{ color: '#F23645' }}>Losing streaks</span>
                        <span style={{ color: 'var(--tv-text-secondary)' }}>
                          Max: {streaks.maxLossStreak} · Avg: {streaks.avgLossStreak.toFixed(1)}
                        </span>
                      </div>
                      {streaks.lossStreaks.length === 0 ? (
                        <div style={{ color: 'var(--tv-text-muted)' }}>No losing streaks.</div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {streaks.lossStreaks.map((s) => (
                            <div key={s.length} className="grid grid-cols-[60px_1fr_40px] items-center gap-2">
                              <span>{s.length}x loss</span>
                              <div className="h-[10px] overflow-hidden rounded-full" style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }}>
                                <div className="h-full rounded-full bg-[#F23645]" style={{ width: `${(s.count / maxLossCount) * 100}%` }} />
                              </div>
                              <span className="text-right">{s.count}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })()}

                {tradeAnalysisTab === 'time' && timePatterns && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-[11.5px] tabular-nums">
                    <div>
                      <div className="mb-2 font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                        By day of week (UTC)
                      </div>
                      <div className="flex flex-col gap-1">
                        {timePatterns.byDayOfWeek.map((r) => (
                          <div key={r.label} className="grid grid-cols-[44px_1fr_110px_54px] items-center gap-2 py-0.5">
                            <span style={{ color: 'var(--tv-text-secondary)' }}>{r.label}</span>
                            <span>{r.trades} trades</span>
                            <span className="text-right font-medium" style={{ color: r.pnl >= 0 ? '#089981' : '#F23645' }}>
                              {formatSignedCurrency(r.pnl, cur)}
                            </span>
                            <span className="text-right" style={{ color: 'var(--tv-text-secondary)' }}>
                              {r.trades > 0 ? `${r.winRate.toFixed(0)}%` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="mb-2 font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                        By month (UTC)
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                        {timePatterns.byMonth.map((r) => (
                          <div key={r.label} className="flex items-center justify-between py-0.5">
                            <span style={{ color: 'var(--tv-text-secondary)' }}>
                              {r.label} ({r.trades})
                            </span>
                            <span className="font-medium" style={{ color: r.pnl >= 0 ? '#089981' : '#F23645' }}>
                              {r.trades > 0 ? `${r.pnl >= 0 ? '+' : ''}${formatCompactNumber(r.pnl)}` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {tradeAnalysisTab === 'excursions' && (() => {
                  const list =
                    sideFilter === 'long'
                      ? report.trades.filter((t) => t.dir === 1)
                      : sideFilter === 'short'
                      ? report.trades.filter((t) => t.dir === -1)
                      : report.trades;
                  if (list.length === 0) {
                    return <div className="py-6 text-center text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>No closed trades.</div>;
                  }
                  const avgRunupPct = list.reduce((s, t) => s + t.runupPct, 0) / list.length;
                  const maxRunupPct = Math.max(...list.map((t) => t.runupPct));
                  const avgDdPct = list.reduce((s, t) => s + t.drawdownPct, 0) / list.length;
                  const maxDdPct = Math.max(...list.map((t) => t.drawdownPct));
                  return (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-[12px] tabular-nums">
                      <div className="rounded p-2.5" style={{ backgroundColor: isDark ? '#151922' : '#F4F6FA' }}>
                        <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>Avg run-up (MFE)</div>
                        <div className="mt-1 text-[14px] font-semibold text-[#089981]">+{avgRunupPct.toFixed(2)}%</div>
                      </div>
                      <div className="rounded p-2.5" style={{ backgroundColor: isDark ? '#151922' : '#F4F6FA' }}>
                        <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>Max run-up (MFE)</div>
                        <div className="mt-1 text-[14px] font-semibold text-[#089981]">+{maxRunupPct.toFixed(2)}%</div>
                      </div>
                      <div className="rounded p-2.5" style={{ backgroundColor: isDark ? '#151922' : '#F4F6FA' }}>
                        <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>Avg drawdown (MAE)</div>
                        <div className="mt-1 text-[14px] font-semibold text-[#F23645]">-{avgDdPct.toFixed(2)}%</div>
                      </div>
                      <div className="rounded p-2.5" style={{ backgroundColor: isDark ? '#151922' : '#F4F6FA' }}>
                        <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>Max drawdown (MAE)</div>
                        <div className="mt-1 text-[14px] font-semibold text-[#F23645]">-{maxDdPct.toFixed(2)}%</div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* List of Trades View */
        <div className="min-h-0 flex-1 overflow-auto" style={{ backgroundColor: isDark ? '#0B0E14' : '#FFFFFF' }}>
          <table className="w-full border-collapse text-left text-[12px] tabular-nums">
            <thead>
              <tr
                className="sticky top-0 z-10 text-[11px]"
                style={{
                  backgroundColor: isDark ? '#0B0E14' : '#F8F9FC',
                  color: 'var(--tv-text-secondary)',
                  borderBottom: '1px solid var(--tv-border)',
                }}
              >
                {(
                  [
                    ['tradeNumber', 'Trade number', 'left'],
                    ['status', 'Status', 'left'],
                    ['entryTime', 'Entry date', 'left'],
                    ['exitTime', 'Exit date', 'left'],
                    ['qty', 'Size', 'right'],
                    ['pnl', 'Total PnL', 'right'],
                    ['pnlPct', 'Total PnL %', 'right'],
                  ] as [string, string, 'left' | 'right'][]
                ).map(([key, label, align]) => {
                  const sortable = key !== 'status';
                  return (
                    <th
                      key={key}
                      className={`px-3 py-2 font-medium ${align === 'right' ? 'text-right' : 'text-left'} ${
                        sortable ? 'cursor-pointer select-none hover:text-[var(--tv-text-bright)]' : ''
                      }`}
                      onClick={() => sortable && toggleSort(key as SortField)}
                    >
                      <span className="inline-flex items-center gap-1">
                        {label}
                        {sortable && sortField === key && (sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedTrades.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center" style={{ color: 'var(--tv-text-muted)' }}>
                    No trades executed on the current chart range. Try clicking &quot;Load history&quot; above.
                  </td>
                </tr>
              ) : (
                visibleTrades.map((tr) => {
                  const isExpanded = expandedTrades.has(tr.tradeNumber);
                  const isLong = tr.dir === 1;
                  const sameYear =
                    new Date(tr.entryTime * 1000).getUTCFullYear() === new Date().getUTCFullYear();
                  const exitSameYear =
                    new Date(tr.exitTime * 1000).getUTCFullYear() === new Date().getUTCFullYear();
                  return (
                    <React.Fragment key={tr.tradeNumber}>
                      <tr
                        className="cursor-pointer hover:bg-[var(--tv-bg-hover)]"
                        style={{
                          borderBottom: '1px solid var(--tv-border)',
                          backgroundColor: isExpanded
                            ? isDark
                              ? 'rgba(255,255,255,0.03)'
                              : 'rgba(0,0,0,0.025)'
                            : undefined,
                        }}
                        onClick={() => toggleExpandTrade(tr.tradeNumber)}
                        data-testid={`strategy-trade-row-${tr.tradeNumber}`}
                      >
                        <td className="px-3 py-2 font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                          <span className="inline-flex items-center gap-1.5">
                            {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                            <span>{tr.tradeNumber}</span>
                            {isLong ? (
                              <ArrowUpRight size={13} style={{ color: '#2962FF' }} />
                            ) : (
                              <ArrowDownRight size={13} style={{ color: '#F23645' }} />
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                            style={{
                              backgroundColor:
                                tr.status === 'win'
                                  ? 'rgba(8, 153, 129, 0.16)'
                                  : tr.status === 'loss'
                                  ? 'rgba(242, 54, 69, 0.16)'
                                  : 'rgba(120, 123, 134, 0.18)',
                              color:
                                tr.status === 'win'
                                  ? '#089981'
                                  : tr.status === 'loss'
                                  ? '#F23645'
                                  : 'var(--tv-text-secondary)',
                            }}
                          >
                            {tr.status === 'win'
                              ? 'WIN'
                              : tr.status === 'loss'
                              ? 'LOSS'
                              : tr.status === 'open'
                              ? 'OPEN'
                              : 'EVEN'}
                          </span>
                        </td>
                        <td className="px-3 py-2" style={{ color: 'var(--tv-text-primary)' }}>
                          {formatTradeDate(tr.entryTime, !sameYear)}
                        </td>
                        <td className="px-3 py-2" style={{ color: 'var(--tv-text-primary)' }}>
                          {tr.status === 'open' ? 'Open' : formatTradeDate(tr.exitTime, !exitSameYear)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div style={{ color: 'var(--tv-text-bright)' }}>{formatQty(tr.qty)}</div>
                          <div className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                            {formatCompactNumber(tr.entryNotional)} {cur}
                          </div>
                        </td>
                        <td
                          className="px-3 py-2 text-right font-semibold"
                          style={{ color: tr.pnl >= 0 ? '#089981' : '#F23645' }}
                        >
                          {formatSignedCurrency(tr.pnl, cur)}
                        </td>
                        <td
                          className="px-3 py-2 text-right font-semibold"
                          style={{ color: tr.pnlPct >= 0 ? '#089981' : '#F23645' }}
                        >
                          {tr.pnlPct >= 0 ? '+' : ''}
                          {tr.pnlPct.toFixed(2)}%
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr style={{ borderBottom: '1px solid var(--tv-border)' }}>
                          <td
                            colSpan={7}
                            className="p-0"
                            style={{ backgroundColor: isDark ? '#080A0F' : '#F4F6FA' }}
                          >
                            <table className="w-full border-collapse text-[11.5px] tabular-nums">
                              <thead>
                                <tr style={{ color: 'var(--tv-text-secondary)', borderBottom: '1px solid var(--tv-border)' }}>
                                  <th className="py-1.5 pl-9 pr-3 text-left font-medium">Side</th>
                                  <th className="px-3 py-1.5 text-left font-medium">Date</th>
                                  <th className="px-3 py-1.5 text-left font-medium">Signal</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Quantity</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Price</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Size</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Realized PnL</th>
                                </tr>
                              </thead>
                              <tbody>
                                {/* Exit leg */}
                                {tr.status !== 'open' && (
                                  <tr style={{ borderBottom: '1px solid var(--tv-border)' }}>
                                    <td className="py-1.5 pl-9 pr-3 font-medium">
                                      {isLong ? 'Sell' : 'Buy'}
                                    </td>
                                    <td className="px-3 py-1.5">
                                      {formatTradeDate(tr.exitTime, !exitSameYear)}
                                    </td>
                                    <td className="px-3 py-1.5">{tr.exitSignal}</td>
                                    <td className="px-3 py-1.5 text-right">
                                      {isLong ? `-${formatQty(tr.qty)}` : formatQty(tr.qty)}
                                    </td>
                                    <td className="px-3 py-1.5 text-right">{formatPx(tr.exitPrice)}</td>
                                    <td className="px-3 py-1.5 text-right">
                                      {formatCompactNumber(tr.exitNotional)} {cur}
                                    </td>
                                    <td
                                      className="px-3 py-1.5 text-right font-semibold"
                                      style={{ color: tr.pnl >= 0 ? '#089981' : '#F23645' }}
                                    >
                                      {formatSignedCurrency(tr.pnl, cur)}
                                    </td>
                                  </tr>
                                )}
                                {/* Entry leg */}
                                <tr>
                                  <td className="py-1.5 pl-9 pr-3 font-medium">
                                    {isLong ? 'Buy' : 'Sell'}
                                  </td>
                                  <td className="px-3 py-1.5">
                                    {formatTradeDate(tr.entryTime, !sameYear)}
                                  </td>
                                  <td className="px-3 py-1.5">{tr.entrySignal}</td>
                                  <td className="px-3 py-1.5 text-right">
                                    {isLong ? formatQty(tr.qty) : `-${formatQty(tr.qty)}`}
                                  </td>
                                  <td className="px-3 py-1.5 text-right">{formatPx(tr.entryPrice)}</td>
                                  <td className="px-3 py-1.5 text-right">
                                    {formatCompactNumber(tr.entryNotional)} {cur}
                                  </td>
                                  <td className="px-3 py-1.5 text-right" style={{ color: 'var(--tv-text-muted)' }}>
                                    {tr.status === 'open' ? (
                                      <span style={{ color: tr.pnl >= 0 ? '#089981' : '#F23645' }}>
                                        {formatSignedCurrency(tr.pnl, cur)} (unrealized)
                                      </span>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
              {sortedTrades.length > visibleTrades.length && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-2.5 text-center text-[12px]"
                    style={{ color: 'var(--tv-text-secondary)', borderTop: '1px solid var(--tv-border)' }}
                  >
                    <span className="mr-3">
                      Showing {visibleTrades.length} of {sortedTrades.length} trades
                    </span>
                    <button
                      type="button"
                      className="mr-2 rounded px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)]"
                      style={{ border: '1px solid var(--tv-border-strong)', color: 'var(--tv-text-bright)' }}
                      onClick={() => setVisibleTradeLimit((n) => n + 100)}
                    >
                      Load 100 more
                    </button>
                    <button
                      type="button"
                      className="rounded px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)]"
                      style={{ border: '1px solid var(--tv-border-strong)', color: 'var(--tv-text-secondary)' }}
                      onClick={() => setVisibleTradeLimit(sortedTrades.length)}
                    >
                      Show all ({sortedTrades.length})
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
