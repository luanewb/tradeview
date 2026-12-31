import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BarChart3, Bot, Code2, KeyRound, Loader2, RefreshCw, RotateCcw, X } from 'lucide-react';
import { INDICATOR_CATALOG } from '../../constants/defaults';
import {
  cancelBinanceOrder,
  closeBinancePosition,
  computeBreakevenPrice,
  isSlOnLossSide,
} from '../../services/binanceTrade';
import { isMt5BridgeEnabled, isSymbolServedByMt5 } from '../../services/marketData';
import {
  cancelMt5Order,
  closeMt5Position,
  isBinanceSourceSymbol,
} from '../../services/mt5Trade';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type { BottomPanelTab, TickerData } from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';
import { formatAlertInterval, getAlertConditionMeta } from '../../utils/alerts';
import { formatCurrency, formatPrice } from '../../utils/indicators';
import { parsePineHeader } from '../../utils/pineEngine';
import { playChime } from '../../utils/sound';
import {
  TvChevronDownIcon,
  TvChevronUpIcon,
  TvCollapsePanelIcon,
  TvMaximizePanelIcon,
} from '../icons/TvIcons';
import { AutoTradePanel } from './AutoTradePanel';
import { PineEditorPanel } from './PineEditorPanel';
import { StrategyTesterPanel } from './StrategyTesterPanel';

const BUILTIN_STRATEGY_TYPES = new Set([
  'STRAT_MA_CROSS',
  'STRAT_RSI',
  'STRAT_SUPERTREND',
  'STRAT_BB',
]);

const EMPTY_TICKERS: Record<string, TickerData> = {};

interface TradingPanelProps {
  mobileFullHeight?: boolean;
}

export const TradingPanel: React.FC<TradingPanelProps> = ({ mobileFullHeight = false }) => {
  const {
    bottomPanelOpen,
    setBottomPanelOpen,
    bottomPanelTab,
    setBottomPanelTab,
    bottomPanelHeight,
    setBottomPanelHeight,
    tradingBroker,
    setTradingBroker,
    positionOrderSettings,
    binanceConfig,
    binanceAccount,
    binanceLoading,
    binanceError,
    binanceRateLimitedUntil,
    refreshBinanceAccount,
    mt5TradingEnabled,
    mt5Account,
    mt5Loading,
    mt5Error,
    refreshMt5Account,
    setApiSettingsModalOpen,
    pushNotification,
    balance,
    realizedPnl,
    positions,
    openOrders,
    orderHistory,
    alertLogs,
    autoTradeBots,
    tickers,
    closePosition,
    cancelOrder,
    resetPaperAccount,
    setActiveSymbol,
    activePaneId,
    panes,
  } = useTradeStore(
    useShallow((s) => ({
      bottomPanelOpen: s.bottomPanelOpen,
      setBottomPanelOpen: s.setBottomPanelOpen,
      bottomPanelTab: s.bottomPanelTab,
      setBottomPanelTab: s.setBottomPanelTab,
      bottomPanelHeight: s.bottomPanelHeight,
      setBottomPanelHeight: s.setBottomPanelHeight,
      tradingBroker: s.tradingBroker,
      setTradingBroker: s.setTradingBroker,
      positionOrderSettings: s.positionOrderSettings,
      binanceConfig: s.binanceConfig,
      binanceAccount: s.binanceAccount,
      binanceLoading: s.binanceLoading,
      binanceError: s.binanceError,
      binanceRateLimitedUntil: s.binanceRateLimitedUntil,
      refreshBinanceAccount: s.refreshBinanceAccount,
      mt5TradingEnabled: s.mt5TradingEnabled,
      mt5Account: s.mt5Account,
      mt5Loading: s.mt5Loading,
      mt5Error: s.mt5Error,
      refreshMt5Account: s.refreshMt5Account,
      setApiSettingsModalOpen: s.setApiSettingsModalOpen,
      pushNotification: s.pushNotification,
      balance: s.balance,
      realizedPnl: s.realizedPnl,
      positions: s.positions,
      openOrders: s.openOrders,
      orderHistory: s.orderHistory,
      alertLogs: s.alertLogs,
      autoTradeBots: s.autoTradeBots,
      tickers: s.bottomPanelOpen && s.positions.length > 0 ? s.tickers : EMPTY_TICKERS,
      closePosition: s.closePosition,
      cancelOrder: s.cancelOrder,
      resetPaperAccount: s.resetPaperAccount,
      setActiveSymbol: s.setActiveSymbol,
      activePaneId: s.activePaneId,
      panes: s.panes,
    }))
  );

  const draggingRef = useRef(false);
  const panelContainerRef = useRef<HTMLElement>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);
  const [isMaximized, setIsMaximized] = useState(false);
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [cancelingKey, setCancelingKey] = useState<string | null>(null);

  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const isBinance = isAdmin && tradingBroker === 'binance';
  const isMt5 = isAdmin && tradingBroker === 'mt5';
  const isLiveMode = isAdmin && tradingBroker !== 'paper';
  const activeMarket = positionOrderSettings.marketType;

  // Dual polling: keep Binance account alive whenever in Live mode & configured
  useEffect(() => {
    if (!isLiveMode || !binanceConfig?.configured) return;

    const shouldSkipAutoPoll = () => {
      if (typeof document !== 'undefined' && document.hidden) return true;
      const until = useTradeStore.getState().binanceRateLimitedUntil;
      return Boolean(until && Date.now() < until);
    };

    const runPoll = () => {
      if (shouldSkipAutoPoll()) return;
      const st = useTradeStore.getState();
      void refreshBinanceAccount(activePane.symbol, {
        includeTrades: st.bottomPanelOpen && st.bottomPanelTab === 'history' && st.tradingBroker === 'binance',
      });
    };

    if (!binanceRateLimitedUntil || Date.now() >= binanceRateLimitedUntil) {
      runPoll();
    }

    const intervalMs = bottomPanelOpen && isBinance ? 15000 : 45000;
    const timer = window.setInterval(runPoll, intervalMs);

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        runPoll();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      window.clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isLiveMode,
    isBinance,
    binanceConfig?.configured,
    binanceConfig?.mode,
    activeMarket,
    activePane.symbol,
    bottomPanelOpen,
  ]);

  // Dual polling: keep MT5 account alive simultaneously whenever in Live mode & enabled
  useEffect(() => {
    if (!isLiveMode || !mt5TradingEnabled || !isMt5BridgeEnabled()) return;

    const anyMt5Pane = panes.some((p) => isSymbolServedByMt5(p.symbol));
    const runPoll = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const st = useTradeStore.getState();
      void refreshMt5Account({
        includeHistory: st.bottomPanelOpen && st.bottomPanelTab === 'history' && st.tradingBroker === 'mt5',
      });
    };

    runPoll();
    const intervalMs = (bottomPanelOpen && isMt5) || anyMt5Pane ? 3000 : 10000;
    const timer = window.setInterval(runPoll, intervalMs);

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        runPoll();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      window.clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLiveMode, isMt5, mt5TradingEnabled, bottomPanelOpen, panes]);

  // Auto-switch live TradingPanel view when user switches between Crypto and MT5 symbol
  const prevActiveSymRef = useRef<string>(activePane.symbol);
  useEffect(() => {
    if (prevActiveSymRef.current === activePane.symbol) return;
    prevActiveSymRef.current = activePane.symbol;
    if (!isLiveMode) return;
    if (isBinanceSourceSymbol(activePane.symbol)) {
      if (tradingBroker !== 'binance') setTradingBroker('binance');
    } else if (mt5TradingEnabled && isSymbolServedByMt5(activePane.symbol)) {
      if (tradingBroker !== 'mt5') setTradingBroker('mt5');
    }
  }, [activePane.symbol, isLiveMode, mt5TradingEnabled, tradingBroker, setTradingBroker]);

  // Load trade history when user explicitly opens the History tab
  useEffect(() => {
    if (!bottomPanelOpen || bottomPanelTab !== 'history') return;
    if (isMt5 && mt5TradingEnabled && isMt5BridgeEnabled()) {
      if ((mt5Account?.deals?.length ?? 0) === 0) {
        void refreshMt5Account({ includeHistory: true, force: true });
      }
      return;
    }
    if (!isBinance || !binanceConfig?.configured) return;
    if (binanceRateLimitedUntil && Date.now() < binanceRateLimitedUntil) return;
    if ((binanceAccount?.trades?.length ?? 0) === 0) {
      void refreshBinanceAccount(activePane.symbol, { includeTrades: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBinance, isMt5, mt5TradingEnabled, binanceConfig?.configured, bottomPanelOpen, bottomPanelTab]);

  const activeStrategyLabel = useMemo(() => {
    for (const ind of activePane.indicators) {
      if (BUILTIN_STRATEGY_TYPES.has(ind.type)) {
        const meta = INDICATOR_CATALOG.find((c) => c.type === ind.type);
        return meta?.shortName ?? meta?.name ?? 'Strategy Tester';
      }
      if (ind.type === 'PINE' && ind.pineCode) {
        const hdr = parsePineHeader(ind.pineCode);
        if (hdr.isStrategy) return ind.pineName || hdr.shortTitle || hdr.title || 'Strategy Tester';
      }
    }
    return 'Strategy Tester';
  }, [activePane.indicators]);

  const paperUnrealizedPnl = positions.reduce((sum, p) => {
    const live = tickers[p.symbol]?.price ?? p.entryPrice;
    const pnl =
      p.side === 'buy' ? (live - p.entryPrice) * p.qty : (p.entryPrice - live) * p.qty;
    return sum + pnl;
  }, 0);
  const paperEquity = balance + paperUnrealizedPnl;

  const bnPositions = binanceAccount?.positions ?? [];
  const bnBalances = binanceAccount?.balances ?? [];
  const bnOrders = binanceAccount?.openOrders ?? [];
  const bnTrades = binanceAccount?.trades ?? [];

  const mt5Positions = mt5Account?.positions ?? [];
  const mt5Orders = mt5Account?.openOrders ?? [];
  const mt5Deals = mt5Account?.deals ?? [];

  const displayAvailable = isMt5
    ? mt5Account?.freeMargin ?? 0
    : isBinance
    ? binanceAccount?.availableBalance ?? 0
    : balance;
  const displayEquity = isMt5
    ? mt5Account?.equity ?? 0
    : isBinance
    ? binanceAccount?.equity ?? 0
    : paperEquity;
  const displayPnl = isMt5
    ? mt5Account?.profit ?? 0
    : isBinance
    ? binanceAccount?.unrealizedPnl ?? 0
    : paperUnrealizedPnl;

  const posCount = isMt5
    ? mt5Positions.length
    : isBinance
    ? activeMarket === 'spot'
      ? bnBalances.length
      : bnPositions.length
    : positions.length;
  const orderCount = isMt5 ? mt5Orders.length : isBinance ? bnOrders.length : openOrders.length;
  const historyCount = isMt5 ? mt5Deals.length : isBinance ? bnTrades.length : orderHistory.length;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startY = e.clientY;
    const startH = bottomPanelHeight;
    const maxH = Math.max(680, typeof window !== 'undefined' ? window.innerHeight - 100 : 720);
    let latestH = startH;
    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      latestH = Math.max(140, Math.min(maxH, startH + (startY - ev.clientY)));
      if (panelContainerRef.current) {
        panelContainerRef.current.style.height = `${latestH}px`;
      }
    };
    const cleanup = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      resizeCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      if (latestH !== startH) {
        setBottomPanelHeight(latestH);
      }
    };
    resizeCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCloseBinancePos = async (sym: string, positionSide: string) => {
    const key = `${sym}:${positionSide}`;
    setClosingKey(key);
    try {
      await closeBinancePosition({ symbol: sym, positionSide, cancelOpenOrders: true });
      playChime('order');
      pushNotification(`Closed Binance position · ${sym}`, 'Market close submitted.', 'order');
      void refreshBinanceAccount(sym, { force: true });
    } catch (err) {
      pushNotification(
        `Close failed · ${sym}`,
        err instanceof Error ? err.message : 'Unable to close position',
        'info'
      );
    } finally {
      setClosingKey(null);
    }
  };

  const handleCancelBinanceOrder = async (ord: {
    id: string;
    symbol: string;
    orderId?: string;
    algoId?: string;
    isAlgo: boolean;
  }) => {
    setCancelingKey(ord.id);
    try {
      const res = await cancelBinanceOrder({
        symbol: ord.symbol,
        market: binanceAccount?.market ?? activeMarket,
        orderId: ord.isAlgo ? undefined : ord.orderId,
        algoId: ord.isAlgo ? ord.algoId : undefined,
      });
      const linkedNote =
        res.canceledLinkedCount && res.canceledLinkedCount > 0
          ? ` (+${res.canceledLinkedCount} TP/SL)`
          : '';
      pushNotification(`Canceled Binance order · ${ord.symbol}`, `ID ${ord.id}${linkedNote}`, 'info');
      void refreshBinanceAccount(ord.symbol, { force: true });
    } catch (err) {
      pushNotification(
        `Cancel failed · ${ord.symbol}`,
        err instanceof Error ? err.message : 'Unable to cancel order',
        'info'
      );
    } finally {
      setCancelingKey(null);
    }
  };

  const activeBotsCount = autoTradeBots.filter((b) => b.enabled).length;
  const tabs: { id: BottomPanelTab; label: string; icon?: React.ReactNode; alwaysShow?: boolean }[] = [
    {
      id: 'positions',
      label: isBinance && activeMarket === 'spot' ? `Balances (${posCount})` : `Positions (${posCount})`,
    },
    { id: 'orders', label: `Orders (${orderCount})` },
    { id: 'history', label: `History (${historyCount})` },
    { id: 'alerts', label: `Alerts Log (${alertLogs.length})` },
    {
      id: 'autotrade',
      label: `Auto-Trade (${activeBotsCount}/${autoTradeBots.length})`,
      icon: (
        <span className="relative inline-flex items-center">
          <Bot size={13} style={activeBotsCount > 0 ? { color: '#089981' } : undefined} />
          {activeBotsCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-[#089981]" />
          )}
        </span>
      ),
      alwaysShow: true,
    },
    { id: 'strategy', label: activeStrategyLabel, icon: <BarChart3 size={13} />, alwaysShow: true },
    { id: 'pine', label: 'Pine Editor', icon: <Code2 size={13} />, alwaysShow: true },
  ];

  const handleCloseMt5Pos = async (ticket: number, sym: string) => {
    const key = `mt5:${ticket}`;
    setClosingKey(key);
    try {
      await closeMt5Position({ ticket });
      playChime('order');
      pushNotification(`Closed MT5 position · ${sym}`, `Ticket #${ticket} closed.`, 'order');
      void refreshMt5Account({ force: true });
    } catch (err) {
      pushNotification(
        `MT5 close failed · ${sym}`,
        err instanceof Error ? err.message : 'Unable to close MT5 position',
        'info'
      );
    } finally {
      setClosingKey(null);
    }
  };

  const handleCancelMt5Order = async (ticket: number, sym: string) => {
    const key = `mt5-ord:${ticket}`;
    setCancelingKey(key);
    try {
      await cancelMt5Order(ticket);
      pushNotification(`Canceled MT5 order · ${sym}`, `Ticket #${ticket}`, 'info');
      void refreshMt5Account({ force: true });
    } catch (err) {
      pushNotification(
        `MT5 cancel failed · ${sym}`,
        err instanceof Error ? err.message : 'Unable to cancel MT5 order',
        'info'
      );
    } finally {
      setCancelingKey(null);
    }
  };

  const bnDotColor = binanceConfig?.configured
    ? binanceConfig.mode === 'mainnet'
      ? '#089981'
      : '#F59E0B'
    : '#787B86';
  const mt5DotColor = mt5Account?.connected
    ? mt5Account.tradeAllowed
      ? mt5Account.tradeMode === 'real'
        ? '#089981'
        : '#0EA5E9'
      : '#F59E0B'
    : '#787B86';

  const effectiveOpen = mobileFullHeight ? true : bottomPanelOpen;

  return (
    <section
      ref={panelContainerRef}
      className={`relative flex w-full shrink-0 flex-col overflow-hidden ${mobileFullHeight ? 'h-full' : ''}`}
      style={{
        height: mobileFullHeight
          ? '100%'
          : bottomPanelOpen
          ? isMaximized
            ? 'calc(100dvh - 76px)'
            : `${bottomPanelHeight}px`
          : '38px',
        maxHeight:
          !mobileFullHeight && bottomPanelOpen && !isMaximized ? 'min(65dvh, 100%)' : undefined,
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: mobileFullHeight ? '0px' : '4px',
      }}
    >
      {/* Top resize handle when open */}
      {!mobileFullHeight && bottomPanelOpen && !isMaximized && (
        <div
          className="absolute left-0 right-0 top-0 z-10 h-[4px] cursor-ns-resize hover:bg-[#2962FF]/40"
          onMouseDown={startResize}
        />
      )}

      {/* Header bar */}
      <div
        className="flex h-[38px] shrink-0 items-center justify-between px-3 text-[13.5px] font-normal leading-[18px]"
        style={{
          borderBottom: effectiveOpen ? '1px solid var(--tv-border)' : 'none',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {/* Broker switcher */}
          <div
            className="flex shrink-0 items-center gap-0.5 rounded p-0.5 text-[11.5px]"
            style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
          >
            <button
              type="button"
              className="flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: !isBinance && !isMt5 ? 'var(--tv-bg-panel)' : 'transparent',
                color: !isBinance && !isMt5 ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
              }}
              onClick={() => {
                setTradingBroker('paper');
                if (!bottomPanelOpen) setBottomPanelOpen(true);
              }}
              data-testid="broker-tab-paper"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#2962FF]" />
              Paper
            </button>
            {isAdmin && (
            <>
            <button
              type="button"
              className="flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: isBinance ? 'var(--tv-bg-panel)' : 'transparent',
                color: isBinance ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
              }}
              onClick={() => {
                setTradingBroker('binance');
                if (!bottomPanelOpen) setBottomPanelOpen(true);
                void refreshBinanceAccount(activePane.symbol, {
                  includeTrades: bottomPanelTab === 'history',
                });
              }}
              data-testid="broker-tab-binance"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: bnDotColor }} />
              Binance
              {binanceConfig?.configured && (
                <span
                  className="rounded px-1 text-[9px] font-bold uppercase"
                  style={{
                    backgroundColor:
                      binanceConfig.mode === 'mainnet'
                        ? 'rgba(8,153,129,0.2)'
                        : 'rgba(245,158,11,0.2)',
                    color: binanceConfig.mode === 'mainnet' ? '#089981' : '#F59E0B',
                  }}
                >
                  {binanceConfig.mode === 'mainnet' ? 'LIVE' : 'TEST'}
                </span>
              )}
            </button>
            <button
              type="button"
              className="flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: isMt5 ? 'var(--tv-bg-panel)' : 'transparent',
                color: isMt5 ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
              }}
              onClick={() => {
                setTradingBroker('mt5');
                if (!bottomPanelOpen) setBottomPanelOpen(true);
                void refreshMt5Account({
                  includeHistory: bottomPanelTab === 'history',
                  force: true,
                });
              }}
              data-testid="broker-tab-mt5"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: mt5DotColor }} />
              MT5
              {mt5Account?.connected && (
                <span
                  className="rounded px-1 text-[9px] font-bold uppercase"
                  style={{
                    backgroundColor:
                      mt5Account.tradeMode === 'real'
                        ? 'rgba(8,153,129,0.2)'
                        : 'rgba(14,165,233,0.2)',
                    color: mt5Account.tradeMode === 'real' ? '#089981' : '#0EA5E9',
                  }}
                >
                  {mt5Account.tradeMode === 'real' ? 'LIVE' : 'DEMO'}
                </span>
              )}
            </button>
            </>
            )}
          </div>

          <span className="h-[16px] w-px shrink-0" style={{ backgroundColor: 'var(--tv-border)' }} />

          <div className="no-scrollbar flex items-center gap-2.5 overflow-x-auto">
            {tabs.map((t) => {
              const active = effectiveOpen && bottomPanelTab === t.id;
              return (
                <button
                  key={t.id}
                  className={`h-[38px] shrink-0 items-center gap-1.5 border-b-2 px-1 text-[13px] font-normal leading-[18px] transition-colors hover:text-[var(--tv-text-white)] ${
                    mobileFullHeight || t.alwaysShow ? 'inline-flex' : 'hidden md:inline-flex'
                  }`}
                  style={{
                    borderColor: active ? 'var(--tv-text-white)' : 'transparent',
                    color: active ? 'var(--tv-text-white)' : 'var(--tv-text-secondary)',
                  }}
                  onClick={() => setBottomPanelTab(t.id)}
                  data-testid={`bottom-tab-${t.id}`}
                >
                  {t.icon}
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Account metrics */}
        <div className="flex shrink-0 items-center gap-3 text-[12.5px] tabular-nums">
          <div className="hidden items-center gap-1 sm:flex">
            <span style={{ color: 'var(--tv-text-secondary)' }}>
              {isMt5 ? 'Free' : isBinance ? 'Avail' : 'Balance'}
            </span>
            <span className="font-normal" style={{ color: 'var(--tv-text-bright)' }}>
              {formatCurrency(displayAvailable)}
            </span>
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <span style={{ color: 'var(--tv-text-secondary)' }}>Equity</span>
            <span className="font-normal" style={{ color: 'var(--tv-text-bright)' }}>
              {formatCurrency(displayEquity)}
            </span>
          </div>
          {(!isBinance || activeMarket === 'futures') && (
            <div className="flex items-center gap-1">
              <span style={{ color: 'var(--tv-text-secondary)' }}>PnL</span>
              <span
                className="font-normal"
                style={{ color: displayPnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
              >
                {displayPnl >= 0 ? '+' : ''}
                {formatCurrency(displayPnl)}
              </span>
            </div>
          )}
          {!isBinance && !isMt5 && (
            <div className="hidden items-center gap-1 lg:flex">
              <span style={{ color: 'var(--tv-text-secondary)' }}>Realized</span>
              <span
                className="font-normal"
                style={{ color: realizedPnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
              >
                {realizedPnl >= 0 ? '+' : ''}
                {formatCurrency(realizedPnl)}
              </span>
            </div>
          )}
          <div className="flex items-center gap-0.5">
            {isMt5 ? (
              <>
                <button
                  className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                  onClick={() =>
                    void refreshMt5Account({
                      force: true,
                      includeHistory: bottomPanelTab === 'history',
                    })
                  }
                  title="Refresh MT5 account"
                >
                  <RefreshCw size={13} className={mt5Loading ? 'animate-spin' : ''} />
                </button>
                <button
                  className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                  onClick={() => setApiSettingsModalOpen(true)}
                  title="MT5 Bridge Settings"
                >
                  <KeyRound size={13} />
                </button>
              </>
            ) : isBinance ? (
              <>
                <button
                  className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                  onClick={() =>
                    void refreshBinanceAccount(activePane.symbol, {
                      force: true,
                      includeTrades: bottomPanelTab === 'history',
                    })
                  }
                  title="Refresh Binance account"
                >
                  <RefreshCw size={13} className={binanceLoading ? 'animate-spin' : ''} />
                </button>
                <button
                  className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                  onClick={() => setApiSettingsModalOpen(true)}
                  title="Binance API Settings"
                >
                  <KeyRound size={13} />
                </button>
              </>
            ) : (
              <button
                className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                onClick={resetPaperAccount}
                title="Reset Paper Trading Account ($100,000)"
              >
                <RotateCcw size={13} strokeWidth={1.35} />
              </button>
            )}
            {!mobileFullHeight && (
              <>
                <button
                  className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                  onClick={() => {
                    if (!bottomPanelOpen) setBottomPanelOpen(true);
                    setIsMaximized((m) => !m);
                  }}
                  title={isMaximized ? 'Restore panel height' : 'Maximize panel'}
                  data-testid="bottom-panel-maximize-btn"
                >
                  {isMaximized ? <TvCollapsePanelIcon size={18} /> : <TvMaximizePanelIcon size={18} />}
                </button>
                <button
                  className="tv-btn h-[30px] w-[30px] rounded-[6px]"
                  onClick={() => setBottomPanelOpen(!bottomPanelOpen)}
                  title={bottomPanelOpen ? 'Collapse panel' : 'Expand panel'}
                >
                  {bottomPanelOpen ? <TvChevronDownIcon size={15} /> : <TvChevronUpIcon size={15} />}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      {effectiveOpen && bottomPanelTab === 'strategy' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <StrategyTesterPanel />
        </div>
      )}
      {effectiveOpen && bottomPanelTab === 'autotrade' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <AutoTradePanel />
        </div>
      )}
      {effectiveOpen && bottomPanelTab === 'pine' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <PineEditorPanel />
        </div>
      )}
      {effectiveOpen &&
        bottomPanelTab !== 'pine' &&
        bottomPanelTab !== 'strategy' &&
        bottomPanelTab !== 'autotrade' && (
        <div className="min-h-0 flex-1 overflow-auto">
          {/* Binance not configured state */}
          {isBinance &&
            bottomPanelTab !== 'alerts' &&
            !binanceConfig?.configured && (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-[13px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Connect your Binance API Key (Testnet or Mainnet) to trade directly from the chart and Long/Short Position tools.
                </p>
                <button
                  type="button"
                  onClick={() => setApiSettingsModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90"
                  style={{ backgroundColor: 'var(--tv-accent)' }}
                >
                  <KeyRound size={14} />
                  Connect Binance API
                </button>
              </div>
            )}

          {isBinance &&
            bottomPanelTab !== 'alerts' &&
            binanceConfig?.configured &&
            binanceError && (
              <div
                className="mx-3 mt-2 rounded px-3 py-1.5 text-[11.5px]"
                style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
              >
                Binance sync error: {binanceError}
              </div>
            )}

          {isMt5 && bottomPanelTab !== 'alerts' && mt5Error && (
            <div
              className="mx-3 mt-2 rounded px-3 py-1.5 text-[11.5px]"
              style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
            >
              MT5 sync error: {mt5Error}
            </div>
          )}
          {isMt5 && bottomPanelTab !== 'alerts' && mt5Account?.connected && !mt5Account.tradeAllowed && (
            <div
              className="mx-3 mt-2 rounded px-3 py-1.5 text-[11.5px]"
              style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)', color: '#F59E0B' }}
            >
              MT5 Algo Trading is disabled in terminal. Enable <strong>Algo Trading</strong> in MT5 to place or modify orders.
            </div>
          )}

          {/* POSITIONS / BALANCES */}
          {bottomPanelTab === 'positions' && !isBinance && !isMt5 && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                  <th className="px-3 py-1.5 text-right font-medium">Entry Price</th>
                  <th className="px-3 py-1.5 text-right font-medium">Last Price</th>
                  <th className="px-3 py-1.5 text-right font-medium">TP / SL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Unrealized PnL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {positions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No open positions. Use the chart BUY/SELL buttons or Order Panel to place a paper trade.
                    </td>
                  </tr>
                ) : (
                  positions.map((p) => {
                    const live = tickers[p.symbol]?.price ?? p.entryPrice;
                    const pnl =
                      p.side === 'buy'
                        ? (live - p.entryPrice) * p.qty
                        : (p.entryPrice - live) * p.qty;
                    const pct =
                      p.entryPrice > 0
                        ? ((p.side === 'buy' ? live - p.entryPrice : p.entryPrice - live) /
                            p.entryPrice) *
                          100
                        : 0;
                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-[var(--tv-bg-hover)]"
                        style={{ borderBottom: '1px solid var(--tv-border)' }}
                      >
                        <td
                          className="cursor-pointer px-3 py-1.5 font-semibold hover:underline"
                          style={{ color: 'var(--tv-text-bright)' }}
                          onClick={() => setActiveSymbol(p.symbol)}
                        >
                          {p.symbol}
                        </td>
                        <td className="px-3 py-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase"
                            style={{
                              backgroundColor:
                                p.side === 'buy' ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                              color: p.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)',
                            }}
                          >
                            {p.side === 'buy' ? 'Long' : 'Short'}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-right">{p.qty}</td>
                        <td className="px-3 py-1.5 text-right">{formatPrice(p.entryPrice)}</td>
                        <td className="px-3 py-1.5 text-right">{formatPrice(live)}</td>
                        <td
                          className="px-3 py-1.5 text-right text-[11px]"
                          style={{ color: 'var(--tv-text-secondary)' }}
                        >
                          {p.takeProfit ? formatPrice(p.takeProfit) : '—'} /{' '}
                          {p.breakevenLimitPrice && p.breakevenLimitPrice > 0
                            ? `BE ${formatPrice(p.breakevenLimitPrice)}`
                            : p.stopLoss
                            ? p.breakevenOnSl &&
                              isSlOnLossSide(p.side, p.stopLoss, computeBreakevenPrice(p.entryPrice, p.side))
                              ? `SL→BE ${formatPrice(p.stopLoss)}`
                              : formatPrice(p.stopLoss)
                            : '—'}
                        </td>
                        <td
                          className="px-3 py-1.5 text-right font-semibold"
                          style={{ color: pnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
                        >
                          {pnl >= 0 ? '+' : ''}
                          {formatCurrency(pnl)} ({pct >= 0 ? '+' : ''}
                          {pct.toFixed(2)}%)
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <button
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-down-bg)]"
                            style={{
                              color: 'var(--tv-down)',
                              border: '1px solid var(--tv-down)',
                            }}
                            onClick={() => closePosition(p.id, live, 'manual')}
                            data-testid={`close-pos-${p.id}`}
                          >
                            <X size={11} />
                            Close
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {bottomPanelTab === 'positions' &&
            isBinance &&
            binanceConfig?.configured &&
            activeMarket === 'futures' && (
              <table className="w-full border-collapse text-left text-[12px] tabular-nums">
                <thead>
                  <tr
                    className="sticky top-0 text-[11px]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-secondary)',
                      borderBottom: '1px solid var(--tv-border)',
                    }}
                  >
                    <th className="px-3 py-1.5 font-medium">Symbol</th>
                    <th className="px-3 py-1.5 font-medium">Side / Lev</th>
                    <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                    <th className="px-3 py-1.5 text-right font-medium">Entry</th>
                    <th className="px-3 py-1.5 text-right font-medium">Mark Price</th>
                    <th className="px-3 py-1.5 text-right font-medium">Liq. Price</th>
                    <th className="px-3 py-1.5 text-right font-medium">Unrealized PnL (ROE)</th>
                    <th className="px-3 py-1.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bnPositions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-3 py-8 text-center"
                        style={{ color: 'var(--tv-text-muted)' }}
                      >
                        No open Binance Futures positions.
                      </td>
                    </tr>
                  ) : (
                    bnPositions.map((p) => {
                      const key = `${p.symbol}:${p.positionSide}`;
                      return (
                        <tr
                          key={key}
                          className="hover:bg-[var(--tv-bg-hover)]"
                          style={{ borderBottom: '1px solid var(--tv-border)' }}
                        >
                          <td
                            className="cursor-pointer px-3 py-1.5 font-semibold hover:underline"
                            style={{ color: 'var(--tv-text-bright)' }}
                            onClick={() => setActiveSymbol(`${p.symbol}.P`)}
                          >
                            {p.symbol}
                          </td>
                          <td className="px-3 py-1.5">
                            <span
                              className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase"
                              style={{
                                backgroundColor:
                                  p.side === 'buy' ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                                color: p.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)',
                              }}
                            >
                              {p.side === 'buy' ? 'Long' : 'Short'} {p.leverage}x
                            </span>
                            <span
                              className="ml-1 text-[10px]"
                              style={{ color: 'var(--tv-text-muted)' }}
                            >
                              {p.marginType === 'ISOLATED' ? 'ISO' : 'CROSS'}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-right">{p.qty}</td>
                          <td className="px-3 py-1.5 text-right">{formatPrice(p.entryPrice, p.symbol)}</td>
                          <td className="px-3 py-1.5 text-right">{formatPrice(p.markPrice, p.symbol)}</td>
                          <td
                            className="px-3 py-1.5 text-right"
                            style={{ color: '#F59E0B' }}
                          >
                            {p.liquidationPrice > 0 ? formatPrice(p.liquidationPrice, p.symbol) : '—'}
                          </td>
                          <td
                            className="px-3 py-1.5 text-right font-semibold"
                            style={{ color: p.unrealizedPnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
                          >
                            {p.unrealizedPnl >= 0 ? '+' : ''}
                            {formatCurrency(p.unrealizedPnl)} ({p.roe >= 0 ? '+' : ''}
                            {p.roe.toFixed(2)}%)
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <button
                              disabled={closingKey === key}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-down-bg)] disabled:opacity-50"
                              style={{
                                color: 'var(--tv-down)',
                                border: '1px solid var(--tv-down)',
                              }}
                              onClick={() => void handleCloseBinancePos(p.symbol, p.positionSide)}
                            >
                              {closingKey === key ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <X size={11} />
                              )}
                              Close
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

          {bottomPanelTab === 'positions' &&
            isBinance &&
            binanceConfig?.configured &&
            activeMarket === 'spot' && (
              <table className="w-full border-collapse text-left text-[12px] tabular-nums">
                <thead>
                  <tr
                    className="sticky top-0 text-[11px]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-secondary)',
                      borderBottom: '1px solid var(--tv-border)',
                    }}
                  >
                    <th className="px-3 py-1.5 font-medium">Asset</th>
                    <th className="px-3 py-1.5 text-right font-medium">Free</th>
                    <th className="px-3 py-1.5 text-right font-medium">Locked</th>
                    <th className="px-3 py-1.5 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {bnBalances.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-8 text-center"
                        style={{ color: 'var(--tv-text-muted)' }}
                      >
                        No non-zero Spot balances.
                      </td>
                    </tr>
                  ) : (
                    bnBalances.map((b) => (
                      <tr
                        key={b.asset}
                        className="hover:bg-[var(--tv-bg-hover)]"
                        style={{ borderBottom: '1px solid var(--tv-border)' }}
                      >
                        <td className="px-3 py-1.5 font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                          {b.asset}
                        </td>
                        <td className="px-3 py-1.5 text-right">{b.free}</td>
                        <td className="px-3 py-1.5 text-right">{b.locked}</td>
                        <td className="px-3 py-1.5 text-right">{b.free + b.locked}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

          {bottomPanelTab === 'positions' && isMt5 && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Ticket</th>
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Lot</th>
                  <th className="px-3 py-1.5 text-right font-medium">Entry</th>
                  <th className="px-3 py-1.5 text-right font-medium">Current</th>
                  <th className="px-3 py-1.5 text-right font-medium">TP / SL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Profit</th>
                  <th className="px-3 py-1.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {mt5Positions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No open MT5 positions.
                    </td>
                  </tr>
                ) : (
                  mt5Positions.map((p) => {
                    const key = `mt5:${p.ticket}`;
                    const total = (p.profit || 0) + (p.swap || 0);
                    return (
                      <tr
                        key={key}
                        className="hover:bg-[var(--tv-bg-hover)]"
                        style={{ borderBottom: '1px solid var(--tv-border)' }}
                      >
                        <td className="px-3 py-1.5 text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          #{p.ticket}
                        </td>
                        <td
                          className="cursor-pointer px-3 py-1.5 font-semibold hover:underline"
                          style={{ color: 'var(--tv-text-bright)' }}
                          onClick={() => setActiveSymbol(p.canonicalSymbol || p.symbol)}
                        >
                          {p.symbol}
                        </td>
                        <td className="px-3 py-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase"
                            style={{
                              backgroundColor: p.side === 'buy' ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                              color: p.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)',
                            }}
                          >
                            {p.side === 'buy' ? 'Long' : 'Short'}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-right">{p.volume}</td>
                        <td className="px-3 py-1.5 text-right">{formatPrice(p.entryPrice, p.canonicalSymbol || p.symbol)}</td>
                        <td className="px-3 py-1.5 text-right">{formatPrice(p.currentPrice, p.canonicalSymbol || p.symbol)}</td>
                        <td className="px-3 py-1.5 text-right text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          {p.tp > 0 ? formatPrice(p.tp, p.canonicalSymbol || p.symbol) : '—'} /{' '}
                          {p.sl > 0 ? formatPrice(p.sl, p.canonicalSymbol || p.symbol) : '—'}
                        </td>
                        <td
                          className="px-3 py-1.5 text-right font-semibold"
                          style={{ color: total >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
                        >
                          {total >= 0 ? '+' : ''}
                          {formatCurrency(total)}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <button
                            disabled={closingKey === key}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-down-bg)] disabled:opacity-50"
                            style={{
                              color: 'var(--tv-down)',
                              border: '1px solid var(--tv-down)',
                            }}
                            onClick={() => void handleCloseMt5Pos(p.ticket, p.symbol)}
                          >
                            {closingKey === key ? <Loader2 size={11} className="animate-spin" /> : <X size={11} />}
                            Close
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {/* ORDERS */}
          {bottomPanelTab === 'orders' && !isBinance && !isMt5 && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Type</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                  <th className="px-3 py-1.5 text-right font-medium">Limit Price</th>
                  <th className="px-3 py-1.5 text-right font-medium">TP / SL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {openOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No pending limit orders.
                    </td>
                  </tr>
                ) : (
                  openOrders.map((o) => (
                    <tr
                      key={o.id}
                      className="hover:bg-[var(--tv-bg-hover)]"
                      style={{ borderBottom: '1px solid var(--tv-border)' }}
                    >
                      <td className="px-3 py-1.5 font-semibold">{o.symbol}</td>
                      <td className="px-3 py-1.5 uppercase">{o.type}</td>
                      <td
                        className="px-3 py-1.5 font-semibold uppercase"
                        style={{ color: o.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)' }}
                      >
                        {o.side}
                      </td>
                      <td className="px-3 py-1.5 text-right">{o.qty}</td>
                      <td className="px-3 py-1.5 text-right">{formatPrice(o.price)}</td>
                      <td className="px-3 py-1.5 text-right text-[11px]">
                        {o.takeProfit ? formatPrice(o.takeProfit) : '—'} /{' '}
                        {o.stopLoss ? formatPrice(o.stopLoss) : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          className="rounded px-2 py-0.5 text-[11px] hover:bg-[var(--tv-bg-elevated)]"
                          style={{
                            color: 'var(--tv-text-secondary)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                          onClick={() => cancelOrder(o.id)}
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {bottomPanelTab === 'orders' && isBinance && binanceConfig?.configured && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Type</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                  <th className="px-3 py-1.5 text-right font-medium">Price / Trigger</th>
                  <th className="px-3 py-1.5 text-right font-medium">Reduce Only</th>
                  <th className="px-3 py-1.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {bnOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No open Binance orders.
                    </td>
                  </tr>
                ) : (
                  bnOrders.map((o) => (
                    <tr
                      key={o.id}
                      className="hover:bg-[var(--tv-bg-hover)]"
                      style={{ borderBottom: '1px solid var(--tv-border)' }}
                    >
                      <td className="px-3 py-1.5 font-semibold">{o.symbol}</td>
                      <td className="px-3 py-1.5 text-[11px] uppercase">
                        {o.type}
                        {o.type.toUpperCase() === 'STOP' &&
                          o.stopPrice &&
                          o.stopPrice > 0 &&
                          o.price > 0 &&
                          Math.abs(o.price - o.stopPrice) > 1e-12 && (
                            <span
                              className="ml-1 rounded px-1 py-[1px] text-[9px] font-semibold"
                              style={{ backgroundColor: 'rgba(245, 158, 11, 0.16)', color: '#F59E0B' }}
                            >
                              SL→BE
                            </span>
                          )}
                        {o.isAlgo && (
                          <span
                            className="ml-1 rounded px-1 py-[1px] text-[9px]"
                            style={{ backgroundColor: 'var(--tv-bg-elevated)', color: 'var(--tv-text-muted)' }}
                          >
                            ALGO
                          </span>
                        )}
                        {o.workingType && (
                          <span
                            className="ml-1 rounded px-1 py-[1px] text-[9px] font-semibold"
                            style={
                              o.workingType === 'CONTRACT_PRICE'
                                ? { backgroundColor: 'rgba(8, 153, 129, 0.16)', color: '#089981' }
                                : { backgroundColor: 'rgba(41, 98, 255, 0.16)', color: '#5B8DEF' }
                            }
                            title={
                              o.workingType === 'CONTRACT_PRICE'
                                ? 'Trigger by Last Price (CONTRACT_PRICE)'
                                : 'Trigger by Mark Price (MARK_PRICE)'
                            }
                          >
                            {o.workingType === 'CONTRACT_PRICE' ? 'LAST' : 'MARK'}
                          </span>
                        )}
                      </td>
                      <td
                        className="px-3 py-1.5 font-semibold uppercase"
                        style={{ color: o.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)' }}
                      >
                        {o.side}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {o.qty > 0
                          ? o.qty
                          : o.closePosition || o.reduceOnly
                          ? bnPositions.find(
                              (p) =>
                                p.symbol.toUpperCase() === o.symbol.toUpperCase() &&
                                (!o.positionSide ||
                                  o.positionSide === 'BOTH' ||
                                  p.positionSide === o.positionSide)
                            )?.qty ?? 'All'
                          : o.qty}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {o.type.toUpperCase() === 'STOP' &&
                        o.stopPrice &&
                        o.stopPrice > 0 &&
                        o.price > 0 &&
                        Math.abs(o.price - o.stopPrice) > 1e-12
                          ? `${formatPrice(o.stopPrice, o.symbol)} → ${formatPrice(o.price, o.symbol)}`
                          : formatPrice(o.stopPrice ?? o.price, o.symbol)}
                      </td>
                      <td className="px-3 py-1.5 text-right">{o.reduceOnly ? 'Yes' : 'No'}</td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          disabled={cancelingKey === o.id}
                          className="rounded px-2 py-0.5 text-[11px] hover:bg-[var(--tv-bg-elevated)] disabled:opacity-50"
                          style={{
                            color: 'var(--tv-text-secondary)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                          onClick={() => void handleCancelBinanceOrder(o)}
                        >
                          {cancelingKey === o.id ? '...' : 'Cancel'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {bottomPanelTab === 'orders' && isMt5 && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Ticket</th>
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Type</th>
                  <th className="px-3 py-1.5 text-right font-medium">Lot</th>
                  <th className="px-3 py-1.5 text-right font-medium">Price</th>
                  <th className="px-3 py-1.5 text-right font-medium">TP / SL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {mt5Orders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No open MT5 pending orders.
                    </td>
                  </tr>
                ) : (
                  mt5Orders.map((o) => {
                    const key = `mt5-ord:${o.ticket}`;
                    return (
                      <tr
                        key={key}
                        className="hover:bg-[var(--tv-bg-hover)]"
                        style={{ borderBottom: '1px solid var(--tv-border)' }}
                      >
                        <td className="px-3 py-1.5 text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          #{o.ticket}
                        </td>
                        <td
                          className="cursor-pointer px-3 py-1.5 font-semibold hover:underline"
                          style={{ color: 'var(--tv-text-bright)' }}
                          onClick={() => setActiveSymbol(o.canonicalSymbol || o.symbol)}
                        >
                          {o.symbol}
                        </td>
                        <td
                          className="px-3 py-1.5 text-[11px] font-semibold uppercase"
                          style={{ color: o.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)' }}
                        >
                          {o.type.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-1.5 text-right">{o.volume}</td>
                        <td className="px-3 py-1.5 text-right">{formatPrice(o.price, o.canonicalSymbol || o.symbol)}</td>
                        <td className="px-3 py-1.5 text-right text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          {o.tp > 0 ? formatPrice(o.tp, o.canonicalSymbol || o.symbol) : '—'} /{' '}
                          {o.sl > 0 ? formatPrice(o.sl, o.canonicalSymbol || o.symbol) : '—'}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <button
                            disabled={cancelingKey === key}
                            className="rounded px-2 py-0.5 text-[11px] hover:bg-[var(--tv-bg-elevated)] disabled:opacity-50"
                            style={{
                              color: 'var(--tv-text-secondary)',
                              border: '1px solid var(--tv-border-strong)',
                            }}
                            onClick={() => void handleCancelMt5Order(o.ticket, o.symbol)}
                          >
                            {cancelingKey === key ? '...' : 'Cancel'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {/* HISTORY */}
          {bottomPanelTab === 'history' && !isBinance && !isMt5 && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                  <th className="px-3 py-1.5 text-right font-medium">Entry</th>
                  <th className="px-3 py-1.5 text-right font-medium">Exit</th>
                  <th className="px-3 py-1.5 text-right font-medium">Reason</th>
                  <th className="px-3 py-1.5 text-right font-medium">PnL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Closed At</th>
                </tr>
              </thead>
              <tbody>
                {orderHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No closed trades yet.
                    </td>
                  </tr>
                ) : (
                  orderHistory.map((h) => (
                    <tr
                      key={h.id}
                      className="hover:bg-[var(--tv-bg-hover)]"
                      style={{ borderBottom: '1px solid var(--tv-border)' }}
                    >
                      <td className="px-3 py-1.5 font-semibold">{h.symbol}</td>
                      <td
                        className="px-3 py-1.5 font-semibold uppercase"
                        style={{ color: h.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)' }}
                      >
                        {h.side}
                      </td>
                      <td className="px-3 py-1.5 text-right">{h.qty}</td>
                      <td className="px-3 py-1.5 text-right">{formatPrice(h.entryPrice)}</td>
                      <td className="px-3 py-1.5 text-right">{formatPrice(h.exitPrice)}</td>
                      <td className="px-3 py-1.5 text-right uppercase">{h.reason}</td>
                      <td
                        className="px-3 py-1.5 text-right font-semibold"
                        style={{ color: h.pnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
                      >
                        {h.pnl >= 0 ? '+' : ''}
                        {formatCurrency(h.pnl)}
                      </td>
                      <td
                        className="px-3 py-1.5 text-right text-[11px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {new Date(h.closedAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {bottomPanelTab === 'history' && isBinance && binanceConfig?.configured && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                  <th className="px-3 py-1.5 text-right font-medium">Price</th>
                  <th className="px-3 py-1.5 text-right font-medium">Fee</th>
                  <th className="px-3 py-1.5 text-right font-medium">Realized PnL</th>
                  <th className="px-3 py-1.5 text-right font-medium">Time</th>
                </tr>
              </thead>
              <tbody>
                {bnTrades.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No recent Binance fills for this symbol.
                    </td>
                  </tr>
                ) : (
                  bnTrades.map((t) => (
                    <tr
                      key={t.id}
                      className="hover:bg-[var(--tv-bg-hover)]"
                      style={{ borderBottom: '1px solid var(--tv-border)' }}
                    >
                      <td className="px-3 py-1.5 font-semibold">{t.symbol}</td>
                      <td
                        className="px-3 py-1.5 font-semibold uppercase"
                        style={{ color: t.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)' }}
                      >
                        {t.side}
                      </td>
                      <td className="px-3 py-1.5 text-right">{t.qty}</td>
                      <td className="px-3 py-1.5 text-right">{formatPrice(t.price, t.symbol)}</td>
                      <td
                        className="px-3 py-1.5 text-right text-[11px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {t.commission} {t.commissionAsset}
                      </td>
                      <td
                        className="px-3 py-1.5 text-right font-semibold"
                        style={{ color: t.realizedPnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
                      >
                        {t.realizedPnl === 0
                          ? '—'
                          : `${t.realizedPnl >= 0 ? '+' : ''}${formatCurrency(t.realizedPnl)}`}
                      </td>
                      <td
                        className="px-3 py-1.5 text-right text-[11px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {new Date(t.time).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {bottomPanelTab === 'history' && isMt5 && (
            <table className="w-full border-collapse text-left text-[12px] tabular-nums">
              <thead>
                <tr
                  className="sticky top-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5 font-medium">Deal</th>
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-3 py-1.5 font-medium">Side</th>
                  <th className="px-3 py-1.5 text-right font-medium">Lot</th>
                  <th className="px-3 py-1.5 text-right font-medium">Price</th>
                  <th className="px-3 py-1.5 text-right font-medium">Swap / Comm</th>
                  <th className="px-3 py-1.5 text-right font-medium">Profit</th>
                  <th className="px-3 py-1.5 text-right font-medium">Time</th>
                </tr>
              </thead>
              <tbody>
                {mt5Deals.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      No recent MT5 closed deals.
                    </td>
                  </tr>
                ) : (
                  mt5Deals.map((d) => {
                    const net = (d.profit || 0) + (d.swap || 0) + (d.commission || 0);
                    return (
                      <tr
                        key={d.ticket}
                        className="hover:bg-[var(--tv-bg-hover)]"
                        style={{ borderBottom: '1px solid var(--tv-border)' }}
                      >
                        <td className="px-3 py-1.5 text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          #{d.ticket}
                        </td>
                        <td className="px-3 py-1.5 font-semibold">{d.symbol}</td>
                        <td
                          className="px-3 py-1.5 font-semibold uppercase"
                          style={{ color: d.side === 'buy' ? 'var(--tv-up)' : 'var(--tv-down)' }}
                        >
                          {d.side}
                        </td>
                        <td className="px-3 py-1.5 text-right">{d.volume}</td>
                        <td className="px-3 py-1.5 text-right">{formatPrice(d.price, d.canonicalSymbol || d.symbol)}</td>
                        <td className="px-3 py-1.5 text-right text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          {d.swap.toFixed(2)} / {d.commission.toFixed(2)}
                        </td>
                        <td
                          className="px-3 py-1.5 text-right font-semibold"
                          style={{ color: net >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
                        >
                          {net >= 0 ? '+' : ''}
                          {formatCurrency(net)}
                        </td>
                        <td className="px-3 py-1.5 text-right text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          {new Date(d.timeMs).toLocaleTimeString()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {bottomPanelTab === 'alerts' && (
            <div className="p-2">
              {alertLogs.length === 0 ? (
                <div
                  className="py-8 text-center text-[12px]"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  No alerts triggered yet.
                </div>
              ) : (
                <div className="flex flex-col">
                  {alertLogs.map((entry) => {
                    const meta = getAlertConditionMeta(entry.condition);
                    const tf = formatAlertInterval(entry.interval);
                    return (
                      <div
                        key={entry.id}
                        className="flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-1.5 text-[12px] hover:bg-[var(--tv-bg-hover)]"
                        style={{ borderBottom: '1px solid var(--tv-border)' }}
                        onClick={() => setActiveSymbol(entry.symbol)}
                      >
                        <div className="min-w-0 flex-1 truncate">
                          <strong style={{ color: 'var(--tv-text-bright)' }}>
                            {entry.symbol}
                            {tf ? `, ${tf}` : ''}
                          </strong>{' '}
                          {entry.sourceKind === 'strategy' || entry.sourceKind === 'indicator' ? (
                            <>
                              <span style={{ color: entry.sourceKind === 'strategy' ? '#2962FF' : '#AB47BC' }}>
                                {entry.indicatorTitle || (entry.sourceKind === 'strategy' ? 'Strategy' : 'Indicator')}
                              </span>
                              {entry.conditionSummary && (
                                <>
                                  {' '}
                                  <span style={{ color: 'var(--tv-text-secondary)' }}>
                                    · {entry.conditionSummary}
                                  </span>
                                </>
                              )}
                            </>
                          ) : (
                            <>
                              <span style={{ color: 'var(--tv-text-secondary)' }}>
                                {meta.shortLabel.toLowerCase()}
                              </span>{' '}
                              <span className="tabular-nums font-medium">
                                {formatPrice(entry.targetPrice)}
                              </span>
                            </>
                          )}
                          {entry.message && (
                            <span
                              className="ml-2 text-[11px]"
                              style={{ color: 'var(--tv-text-muted)' }}
                            >
                              — {entry.message}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-3 tabular-nums text-[11px]">
                          <span style={{ color: '#FF9800' }}>
                            @ {formatPrice(entry.triggerPrice)}
                          </span>
                          <span style={{ color: 'var(--tv-text-secondary)' }}>
                            {new Date(entry.triggeredAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                              hour12: false,
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
