import React, { useMemo, useRef, useState } from 'react';
import { BarChart3, Code2, RotateCcw, X } from 'lucide-react';
import { INDICATOR_CATALOG } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import type { BottomPanelTab } from '../../types/trading';
import { formatAlertInterval, getAlertConditionMeta } from '../../utils/alerts';
import { formatCurrency, formatPrice } from '../../utils/indicators';
import { parsePineHeader } from '../../utils/pineEngine';
import {
  TvChevronDownIcon,
  TvChevronUpIcon,
  TvCollapsePanelIcon,
  TvMaximizePanelIcon,
} from '../icons/TvIcons';
import { PineEditorPanel } from './PineEditorPanel';
import { StrategyTesterPanel } from './StrategyTesterPanel';

const BUILTIN_STRATEGY_TYPES = new Set([
  'STRAT_MA_CROSS',
  'STRAT_RSI',
  'STRAT_SUPERTREND',
  'STRAT_BB',
]);

export const TradingPanel: React.FC = () => {
  const {
    bottomPanelOpen,
    setBottomPanelOpen,
    bottomPanelTab,
    setBottomPanelTab,
    bottomPanelHeight,
    setBottomPanelHeight,
    balance,
    realizedPnl,
    positions,
    openOrders,
    orderHistory,
    alertLogs,
    tickers,
    closePosition,
    cancelOrder,
    resetPaperAccount,
    setActiveSymbol,
    activePaneId,
    panes,
  } = useTradeStore();

  const draggingRef = useRef(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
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

  const unrealizedPnl = positions.reduce((sum, p) => {
    const live = tickers[p.symbol]?.price ?? p.entryPrice;
    const pnl =
      p.side === 'buy' ? (live - p.entryPrice) * p.qty : (p.entryPrice - live) * p.qty;
    return sum + pnl;
  }, 0);
  const equity = balance + unrealizedPnl;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startY = e.clientY;
    const startH = bottomPanelHeight;
    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const next = startH + (startY - ev.clientY);
      setBottomPanelHeight(next);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const tabs: { id: BottomPanelTab; label: string; icon?: React.ReactNode; alwaysShow?: boolean }[] = [
    { id: 'positions', label: `Positions (${positions.length})` },
    { id: 'orders', label: `Orders (${openOrders.length})` },
    { id: 'history', label: `History (${orderHistory.length})` },
    { id: 'alerts', label: `Alerts Log (${alertLogs.length})` },
    { id: 'strategy', label: activeStrategyLabel, icon: <BarChart3 size={13} />, alwaysShow: true },
    { id: 'pine', label: 'Pine Editor', icon: <Code2 size={13} />, alwaysShow: true },
  ];

  return (
    <section
      className="relative flex w-full shrink-0 flex-col overflow-hidden"
      style={{
        height: bottomPanelOpen
          ? isMaximized
            ? 'calc(100vh - 76px)'
            : `${bottomPanelHeight}px`
          : '38px',
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      {/* Top resize handle when open */}
      {bottomPanelOpen && !isMaximized && (
        <div
          className="absolute left-0 right-0 top-0 z-10 h-[4px] cursor-ns-resize hover:bg-[#2962FF]/40"
          onMouseDown={startResize}
        />
      )}

      {/* Header bar */}
      <div
        className="flex h-[38px] shrink-0 items-center justify-between px-3 text-[14px] font-normal leading-[18px]"
        style={{
          borderBottom: bottomPanelOpen ? '1px solid var(--tv-border)' : 'none',
        }}
      >
        <div className="flex items-center gap-3">
          <button
            className="flex items-center gap-1.5 font-normal"
            style={{ color: 'var(--tv-text-bright)' }}
            onClick={() => setBottomPanelOpen(!bottomPanelOpen)}
            data-testid="trading-panel-toggle"
          >
            <span className="h-2 w-2 rounded-full bg-[#2962FF]" />
            Paper Trading
          </button>

          <span className="h-[16px] w-px shrink-0" style={{ backgroundColor: 'var(--tv-border)' }} />

          <div className="flex items-center gap-2.5">
            {tabs.map((t) => {
              const active = bottomPanelOpen && bottomPanelTab === t.id;
              return (
                <button
                  key={t.id}
                  className={`h-[38px] items-center gap-1.5 border-b-2 px-1 text-[14px] font-normal leading-[18px] transition-colors hover:text-[var(--tv-text-white)] ${
                    t.alwaysShow ? 'inline-flex' : 'hidden md:inline-flex'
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
        <div className="flex items-center gap-3.5 text-[13px] tabular-nums">
          <div className="hidden items-center gap-1 sm:flex">
            <span style={{ color: 'var(--tv-text-secondary)' }}>Balance</span>
            <span className="font-normal" style={{ color: 'var(--tv-text-bright)' }}>
              {formatCurrency(balance)}
            </span>
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <span style={{ color: 'var(--tv-text-secondary)' }}>Equity</span>
            <span className="font-normal" style={{ color: 'var(--tv-text-bright)' }}>
              {formatCurrency(equity)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span style={{ color: 'var(--tv-text-secondary)' }}>PnL</span>
            <span
              className="font-normal"
              style={{ color: unrealizedPnl >= 0 ? 'var(--tv-up)' : 'var(--tv-down)' }}
            >
              {unrealizedPnl >= 0 ? '+' : ''}
              {formatCurrency(unrealizedPnl)}
            </span>
          </div>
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
          <div className="flex items-center gap-0.5">
            <button
              className="tv-btn h-[32px] w-[32px] rounded-[6px]"
              onClick={resetPaperAccount}
              title="Reset Paper Trading Account ($100,000)"
            >
              <RotateCcw size={14} strokeWidth={1.35} />
            </button>
            <button
              className="tv-btn h-[32px] w-[32px] rounded-[6px]"
              onClick={() => {
                if (!bottomPanelOpen) setBottomPanelOpen(true);
                setIsMaximized((m) => !m);
              }}
              title={isMaximized ? 'Restore panel height' : 'Maximize panel'}
              data-testid="bottom-panel-maximize-btn"
            >
              {isMaximized ? <TvCollapsePanelIcon size={20} /> : <TvMaximizePanelIcon size={20} />}
            </button>
            <button
              className="tv-btn h-[32px] w-[32px] rounded-[6px]"
              onClick={() => setBottomPanelOpen(!bottomPanelOpen)}
              title={bottomPanelOpen ? 'Collapse panel' : 'Expand panel'}
            >
              {bottomPanelOpen ? <TvChevronDownIcon size={16} /> : <TvChevronUpIcon size={16} />}
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      {bottomPanelOpen && bottomPanelTab === 'strategy' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <StrategyTesterPanel />
        </div>
      )}
      {bottomPanelOpen && bottomPanelTab === 'pine' && (
        <div className="min-h-0 flex-1 overflow-hidden">
          <PineEditorPanel />
        </div>
      )}
      {bottomPanelOpen && bottomPanelTab !== 'pine' && bottomPanelTab !== 'strategy' && (
        <div className="min-h-0 flex-1 overflow-auto">
          {bottomPanelTab === 'positions' && (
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
                          {p.stopLoss ? formatPrice(p.stopLoss) : '—'}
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

          {bottomPanelTab === 'orders' && (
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

          {bottomPanelTab === 'history' && (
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
