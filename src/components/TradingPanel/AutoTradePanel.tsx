import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CirclePause,
  CirclePlay,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react';
import { useTradeStore } from '../../store/useTradeStore';
import { formatAlertInterval } from '../../utils/alerts';
import { formatPrice } from '../../utils/indicators';

export const AutoTradePanel: React.FC = () => {
  const autoTradeBots = useTradeStore((s) => s.autoTradeBots);
  const autoTradeLogs = useTradeStore((s) => s.autoTradeLogs);
  const toggleAutoTradeBot = useTradeStore((s) => s.toggleAutoTradeBot);
  const deleteAutoTradeBot = useTradeStore((s) => s.deleteAutoTradeBot);
  const openAutoTradeModal = useTradeStore((s) => s.openAutoTradeModal);
  const openEditAutoTradeBotModal = useTradeStore((s) => s.openEditAutoTradeBotModal);
  const clearAutoTradeLogs = useTradeStore((s) => s.clearAutoTradeLogs);
  const setActiveSymbol = useTradeStore((s) => s.setActiveSymbol);
  const activePane = useTradeStore(
    (s) => s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0]
  );

  const [subTab, setSubTab] = useState<'bots' | 'logs'>('bots');

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="auto-trade-panel">
      {/* Sub-toolbar */}
      <div
        className="flex h-[34px] shrink-0 items-center justify-between gap-2 px-3 text-[12px]"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('bots')}
            className="rounded px-2.5 py-1 font-medium transition-colors"
            style={{
              backgroundColor: subTab === 'bots' ? 'var(--tv-bg-hover)' : 'transparent',
              color: subTab === 'bots' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
          >
            Bots ({autoTradeBots.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className="rounded px-2.5 py-1 font-medium transition-colors"
            style={{
              backgroundColor: subTab === 'logs' ? 'var(--tv-bg-hover)' : 'transparent',
              color: subTab === 'logs' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
          >
            Execution Log ({autoTradeLogs.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'logs' && autoTradeLogs.length > 0 && (
            <button
              type="button"
              onClick={clearAutoTradeLogs}
              className="rounded px-2 py-0.5 text-[11px] hover:bg-[var(--tv-bg-hover)]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              Clear Log
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              openAutoTradeModal({
                symbol: activePane.symbol,
                interval: activePane.interval,
                sourcePaneId: activePane.id,
              })
            }
            className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11.5px] font-medium text-white hover:opacity-90"
            style={{ backgroundColor: '#089981' }}
            data-testid="auto-trade-new-btn"
          >
            <Plus size={13} />
            New Auto-Trade
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-auto">
        {subTab === 'bots' ? (
          autoTradeBots.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 py-8 text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>
              <Bot size={26} style={{ opacity: 0.5 }} />
              <span>No strategy auto-trade bots yet.</span>
              <span className="text-[11px]">
                Click <strong>+ New Auto-Trade</strong> or use the <strong>...</strong> menu on any strategy on the chart.
              </span>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr
                  className="text-[11px] font-medium"
                  style={{
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <th className="px-3 py-1.5">Status</th>
                  <th className="px-3 py-1.5">Bot / Strategy</th>
                  <th className="px-3 py-1.5">Symbol</th>
                  <th className="px-3 py-1.5">Broker</th>
                  <th className="px-3 py-1.5">Size / Timing</th>
                  <th className="px-3 py-1.5">Last Activity</th>
                  <th className="px-3 py-1.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {autoTradeBots.map((bot) => {
                  const sizingLabel =
                    bot.broker === 'mt5'
                      ? bot.sizingMode === 'quantity'
                        ? `${bot.quantity} lot`
                        : bot.sizingMode === 'risk_usd'
                        ? `$${bot.riskUsd ?? 25} risk`
                        : bot.sizingMode === 'margin_usd'
                        ? `$${bot.marginUsd} margin`
                        : `${bot.balancePct}% free`
                      : bot.sizingMode === 'margin_usd'
                      ? `$${bot.marginUsd} margin`
                      : bot.sizingMode === 'balance_pct'
                      ? `${bot.balancePct}% bal`
                      : `${bot.quantity} qty`;
                  const timingLabel = bot.timing === 'on_bar_close' ? 'Bar Close' : 'Realtime';
                  return (
                    <tr
                      key={bot.id}
                      className="hover:bg-[var(--tv-bg-hover)]"
                      style={{ borderBottom: '1px solid var(--tv-border)' }}
                    >
                      <td className="px-3 py-2">
                        <span
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-semibold"
                          style={{
                            backgroundColor: bot.enabled
                              ? 'rgba(8, 153, 129, 0.16)'
                              : 'rgba(120, 123, 134, 0.18)',
                            color: bot.enabled ? '#089981' : 'var(--tv-text-secondary)',
                          }}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${bot.enabled ? 'animate-pulse' : ''}`}
                            style={{
                              backgroundColor: bot.enabled ? '#089981' : '#787B86',
                            }}
                          />
                          {bot.enabled ? 'RUNNING' : 'PAUSED'}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                          {bot.name}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          {bot.indicatorTitle} · {bot.direction === 'both' ? 'Long & Short' : bot.direction === 'long_only' ? 'Long Only' : 'Short Only'}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => setActiveSymbol(bot.symbol)}
                          className="font-medium hover:underline"
                          style={{ color: 'var(--tv-text-bright)' }}
                        >
                          {bot.symbol}, {formatAlertInterval(bot.interval)}
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className="rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                          style={{
                            backgroundColor:
                              bot.broker === 'mt5'
                                ? 'rgba(14, 165, 233, 0.16)'
                                : bot.broker === 'binance'
                                ? 'rgba(245, 158, 11, 0.15)'
                                : 'rgba(41, 98, 255, 0.15)',
                            color:
                              bot.broker === 'mt5'
                                ? '#0EA5E9'
                                : bot.broker === 'binance'
                                ? '#F59E0B'
                                : '#2962FF',
                          }}
                        >
                          {bot.broker === 'mt5'
                            ? 'MT5'
                            : bot.broker === 'binance'
                            ? `Binance ${bot.marketType.toUpperCase()}${bot.marketType === 'futures' ? ` ${bot.leverage}x` : ''}`
                            : 'Paper'}
                        </span>
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        <div style={{ color: 'var(--tv-text-bright)' }}>{sizingLabel}</div>
                        <div className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                          {timingLabel}
                          {bot.useTpPct ? ` • TP ${bot.tpPct}%` : ''}
                          {bot.useSlPct ? ` • SL ${bot.slPct}%` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        {bot.lastError ? (
                          <div className="flex items-center gap-1" style={{ color: 'var(--tv-down)' }}>
                            <AlertTriangle size={12} className="shrink-0" />
                            <span className="max-w-[240px] truncate" title={bot.lastError}>
                              {bot.lastError}
                            </span>
                          </div>
                        ) : bot.lastSignalSummary ? (
                          <div>
                            <span style={{ color: 'var(--tv-text-bright)' }}>
                              {bot.lastSignalSummary}
                            </span>{' '}
                            <span style={{ color: 'var(--tv-text-muted)' }}>
                              ({bot.totalExecutions} exec)
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--tv-text-muted)' }}>
                            Waiting for new signal...
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleAutoTradeBot(bot.id)}
                            className="tv-btn h-7 w-7"
                            title={bot.enabled ? 'Pause bot' : 'Start/Resume bot'}
                          >
                            {bot.enabled ? (
                              <CirclePause size={15} style={{ color: '#F59E0B' }} />
                            ) : (
                              <CirclePlay size={15} style={{ color: '#089981' }} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditAutoTradeBotModal(bot.id)}
                            className="tv-btn h-7 w-7"
                            title="Edit bot"
                          >
                            <Settings size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAutoTradeBot(bot.id)}
                            className="tv-btn h-7 w-7 hover:text-[var(--tv-down)]"
                            title="Delete bot"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : autoTradeLogs.length === 0 ? (
          <div className="py-8 text-center text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>
            No auto-trade events recorded yet.
          </div>
        ) : (
          <div className="flex flex-col p-2">
            {autoTradeLogs.map((log) => {
              const statusColor =
                log.status === 'filled'
                  ? '#089981'
                  : log.status === 'error'
                  ? 'var(--tv-down)'
                  : 'var(--tv-text-secondary)';
              return (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 rounded px-3 py-1.5 text-[12px] hover:bg-[var(--tv-bg-hover)]"
                  style={{ borderBottom: '1px solid var(--tv-border)' }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                      style={{
                        backgroundColor:
                          log.status === 'filled'
                            ? 'rgba(8, 153, 129, 0.16)'
                            : log.status === 'error'
                            ? 'var(--tv-down-bg)'
                            : 'rgba(120, 123, 134, 0.18)',
                        color: statusColor,
                      }}
                    >
                      {log.status}
                    </span>
                    <strong className="shrink-0" style={{ color: 'var(--tv-text-bright)' }}>
                      {log.botName}
                    </strong>
                    <span className="truncate" style={{ color: 'var(--tv-text-secondary)' }}>
                      {log.message}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums text-[11px]">
                    {log.price && log.price > 0 && (
                      <span style={{ color: 'var(--tv-text-bright)' }}>
                        @ {formatPrice(log.price, log.symbol)}
                      </span>
                    )}
                    <span style={{ color: 'var(--tv-text-muted)' }}>
                      {new Date(log.time).toLocaleTimeString([], {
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
    </div>
  );
};
