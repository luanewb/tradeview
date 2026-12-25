import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  BarChart3,
  Bell,
  Check,
  CirclePause,
  CirclePlay,
  MoreHorizontal,
  Plus,
  Repeat,
  Search,
  Send,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  getSymbolBadgeColor,
  getSymbolBadgeText,
  getSymbolInfo,
} from '../../constants/markets';
import { useTradeStore } from '../../store/useTradeStore';
import type { AlertLogEntry, DrawingTool, PriceAlert } from '../../types/trading';
import {
  formatAlertInterval,
  getAlertConditionMeta,
  getAlertConditionSummary,
  getAlertDisplayTitle,
  isIndicatorOrStrategyAlert,
} from '../../utils/alerts';
import { formatPrice } from '../../utils/indicators';

type AlertSortKey =
  | 'created_desc'
  | 'created_asc'
  | 'ticker_asc'
  | 'ticker_desc'
  | 'name_asc'
  | 'triggered_desc'
  | 'status';

type LogSortKey = 'date_desc' | 'date_asc' | 'ticker_asc';
type StatusFilter = 'all' | 'active' | 'inactive';

const ALERT_SORT_OPTIONS: { value: AlertSortKey; label: string }[] = [
  { value: 'ticker_asc', label: 'Ticker (A-Z)' },
  { value: 'ticker_desc', label: 'Ticker (Z-A)' },
  { value: 'name_asc', label: 'Name (A-Z)' },
  { value: 'created_desc', label: 'Date created (Newest)' },
  { value: 'created_asc', label: 'Date created (Oldest)' },
  { value: 'triggered_desc', label: 'Time triggered' },
  { value: 'status', label: 'Status (Active first)' },
];

const LOG_SORT_OPTIONS: { value: LogSortKey; label: string }[] = [
  { value: 'date_desc', label: 'Date (Newest first)' },
  { value: 'date_asc', label: 'Date (Oldest first)' },
  { value: 'ticker_asc', label: 'Ticker (A-Z)' },
];

function formatLogTimestamp(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  if (sameDay) return timeStr;
  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
}

const DrawingSourceIcon: React.FC<{ tool: Exclude<DrawingTool, 'cursor'> }> = ({ tool }) => {
  if (tool === 'hray') {
    return (
      <svg width="16" height="10" viewBox="0 0 16 10" fill="none" className="shrink-0 opacity-75">
        <circle cx="3" cy="5" r="1.75" stroke="currentColor" strokeWidth="1.2" />
        <line x1="4.75" y1="5" x2="15" y2="5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (tool === 'hline') {
    return (
      <svg width="16" height="10" viewBox="0 0 16 10" fill="none" className="shrink-0 opacity-75">
        <line x1="1" y1="5" x2="15" y2="5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="8" cy="5" r="1.6" stroke="currentColor" strokeWidth="1.2" fill="var(--tv-bg-panel)" />
      </svg>
    );
  }
  return (
    <svg width="14" height="10" viewBox="0 0 14 10" fill="none" className="shrink-0 opacity-75">
      <circle cx="2.5" cy="7.5" r="1.4" stroke="currentColor" strokeWidth="1.1" />
      <circle cx="11.5" cy="2.5" r="1.4" stroke="currentColor" strokeWidth="1.1" />
      <line x1="3.7" y1="6.8" x2="10.3" y2="3.2" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
};

export const AlertsPanel: React.FC = () => {
  const {
    alerts,
    alertLogs,
    highlightedAlertLogIds,
    alertsPanelTab,
    setAlertsPanelTab,
    activeSymbol,
    activeInterval,
    setActiveSymbol,
    toggleAlert,
    deleteAlert,
    openAlertModal,
    openEditAlertModal,
    restartAllAlerts,
    stopAllAlerts,
    removeInactiveAlerts,
    removeAllAlerts,
    markAllAlertLogsRead,
    deleteAlertLog,
    clearAlertLogs,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        alerts: s.alerts,
        alertLogs: s.alertLogs,
        highlightedAlertLogIds: s.highlightedAlertLogIds,
        alertsPanelTab: s.alertsPanelTab,
        setAlertsPanelTab: s.setAlertsPanelTab,
        activeSymbol: pane.symbol,
        activeInterval: pane.interval,
        setActiveSymbol: s.setActiveSymbol,
        toggleAlert: s.toggleAlert,
        deleteAlert: s.deleteAlert,
        openAlertModal: s.openAlertModal,
        openEditAlertModal: s.openEditAlertModal,
        restartAllAlerts: s.restartAllAlerts,
        stopAllAlerts: s.stopAllAlerts,
        removeInactiveAlerts: s.removeInactiveAlerts,
        removeAllAlerts: s.removeAllAlerts,
        markAllAlertLogsRead: s.markAllAlertLogsRead,
        deleteAlertLog: s.deleteAlertLog,
        clearAlertLogs: s.clearAlertLogs,
      };
    })
  );

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [alertSort, setAlertSort] = useState<AlertSortKey>('created_desc');
  const [logSort, setLogSort] = useState<LogSortKey>('date_desc');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [currentSymbolOnly, setCurrentSymbolOnly] = useState(false);

  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  const unreadLogCount = useMemo(
    () => alertLogs.reduce((acc, l) => (l.read ? acc : acc + 1), 0),
    [alertLogs]
  );

  const highlightedSet = useMemo(
    () => new Set(highlightedAlertLogIds),
    [highlightedAlertLogIds]
  );

  const activeFilterCount =
    alertsPanelTab === 'alerts'
      ? (currentSymbolOnly ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0)
      : currentSymbolOnly
      ? 1
      : 0;

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = alerts.filter((a) => {
      if (currentSymbolOnly && a.symbol !== activeSymbol) return false;
      if (statusFilter === 'active' && !a.active) return false;
      if (statusFilter === 'inactive' && a.active) return false;
      if (q) {
        const title = getAlertDisplayTitle(a).toLowerCase();
        const summary = getAlertConditionSummary(a).toLowerCase();
        const hay = `${title} ${summary} ${a.symbol.toLowerCase()} ${(a.indicatorTitle || '').toLowerCase()} ${(a.message || '').toLowerCase()} ${(a.name || '').toLowerCase()}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a: PriceAlert, b: PriceAlert) => {
      switch (alertSort) {
        case 'ticker_asc':
          return a.symbol.localeCompare(b.symbol) || b.createdAt - a.createdAt;
        case 'ticker_desc':
          return b.symbol.localeCompare(a.symbol) || b.createdAt - a.createdAt;
        case 'name_asc':
          return getAlertDisplayTitle(a).localeCompare(getAlertDisplayTitle(b));
        case 'created_asc':
          return a.createdAt - b.createdAt;
        case 'triggered_desc':
          return (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0) || b.createdAt - a.createdAt;
        case 'status':
          return Number(b.active) - Number(a.active) || b.createdAt - a.createdAt;
        case 'created_desc':
        default:
          return b.createdAt - a.createdAt;
      }
    });
    return sorted;
  }, [alerts, activeSymbol, currentSymbolOnly, statusFilter, searchQuery, alertSort]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = alertLogs.filter((l) => {
      if (currentSymbolOnly && l.symbol !== activeSymbol) return false;
      if (q) {
        const hay = `${l.symbol.toLowerCase()} ${(l.name || '').toLowerCase()} ${(l.message || '').toLowerCase()}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a: AlertLogEntry, b: AlertLogEntry) => {
      switch (logSort) {
        case 'date_asc':
          return a.triggeredAt - b.triggeredAt;
        case 'ticker_asc':
          return a.symbol.localeCompare(b.symbol) || b.triggeredAt - a.triggeredAt;
        case 'date_desc':
        default:
          return b.triggeredAt - a.triggeredAt;
      }
    });
    return sorted;
  }, [alertLogs, activeSymbol, currentSymbolOnly, searchQuery, logSort]);

  const hasActiveAlerts = alerts.some((a) => a.active);
  const hasInactiveAlerts = alerts.some((a) => !a.active);

  const handleCreateClick = () => {
    const price = useTradeStore.getState().tickers[activeSymbol]?.price ?? null;
    openAlertModal(price, { symbol: activeSymbol, interval: activeInterval });
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCurrentSymbolOnly(false);
  };

  return (
    <div className="flex h-full flex-col">
      {/* TradingView Segmented Tabs: Alerts | Log */}
      <div className="shrink-0 px-2.5 pb-1.5 pt-2.5">
        <div
          className="grid grid-cols-2 rounded-[6px] p-[2px]"
          style={{
            backgroundColor: 'var(--tv-bg-elevated)',
            border: '1px solid var(--tv-border)',
          }}
        >
          <button
            type="button"
            className="flex h-[26px] items-center justify-center rounded-[4px] text-[12.5px] font-medium transition-colors"
            style={{
              backgroundColor: alertsPanelTab === 'alerts' ? 'var(--tv-bg-hover)' : 'transparent',
              color:
                alertsPanelTab === 'alerts' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
              boxShadow:
                alertsPanelTab === 'alerts' ? '0 1px 2px rgba(0, 0, 0, 0.2)' : 'none',
            }}
            onClick={() => setAlertsPanelTab('alerts')}
            data-testid="alerts-tab-list"
          >
            Alerts
          </button>
          <button
            type="button"
            className="flex h-[26px] items-center justify-center gap-1.5 rounded-[4px] text-[12.5px] font-medium transition-colors"
            style={{
              backgroundColor: alertsPanelTab === 'log' ? 'var(--tv-bg-hover)' : 'transparent',
              color:
                alertsPanelTab === 'log' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
              boxShadow: alertsPanelTab === 'log' ? '0 1px 2px rgba(0, 0, 0, 0.2)' : 'none',
            }}
            onClick={() => setAlertsPanelTab('log')}
            data-testid="alerts-tab-log"
          >
            <span>Log</span>
            {unreadLogCount > 0 && (
              <span
                className="flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-none text-white"
                style={{ backgroundColor: '#F23645' }}
              >
                {unreadLogCount > 99 ? '99+' : unreadLogCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Action Toolbar */}
      <div
        ref={toolbarRef}
        className="relative flex h-[36px] shrink-0 items-center justify-between px-2"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <button
          type="button"
          className="tv-btn h-7 w-7"
          onClick={handleCreateClick}
          title="Create alert (Alt+A)"
          data-testid="alerts-create-btn"
        >
          <Plus size={18} strokeWidth={1.75} />
        </button>

        <div className="flex items-center gap-0.5">
          {/* Search toggle */}
          <button
            type="button"
            className={`tv-btn h-7 w-7 ${searchOpen || searchQuery ? 'tv-btn-active' : ''}`}
            onClick={() => {
              if (searchOpen && !searchQuery) {
                setSearchOpen(false);
              } else {
                setSearchOpen(!searchOpen);
              }
            }}
            title="Search alerts"
            data-testid="alerts-search-btn"
          >
            <Search size={16} strokeWidth={1.75} />
          </button>

          {/* Sort dropdown */}
          <div className="relative">
            <button
              type="button"
              className={`tv-btn h-7 w-7 ${sortMenuOpen ? 'tv-btn-active' : ''}`}
              onClick={() => {
                setSortMenuOpen(!sortMenuOpen);
                setMoreMenuOpen(false);
              }}
              title="Sort"
              data-testid="alerts-sort-btn"
            >
              <ArrowUpDown size={16} strokeWidth={1.75} />
            </button>

            {sortMenuOpen && (
              <div
                className="tv-modal-enter absolute right-0 top-[32px] z-40 w-[195px] rounded-md py-1 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border-strong)',
                  boxShadow: 'var(--tv-shadow)',
                }}
              >
                <div
                  className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  Sort by
                </div>
                {(alertsPanelTab === 'alerts' ? ALERT_SORT_OPTIONS : LOG_SORT_OPTIONS).map(
                  (opt) => {
                    const selected =
                      alertsPanelTab === 'alerts'
                        ? alertSort === opt.value
                        : logSort === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                        style={{
                          color: selected ? 'var(--tv-accent)' : 'var(--tv-text-primary)',
                        }}
                        onClick={() => {
                          if (alertsPanelTab === 'alerts') {
                            setAlertSort(opt.value as AlertSortKey);
                          } else {
                            setLogSort(opt.value as LogSortKey);
                          }
                          setSortMenuOpen(false);
                        }}
                      >
                        <span>{opt.label}</span>
                        {selected && <Check size={14} />}
                      </button>
                    );
                  }
                )}
              </div>
            )}
          </div>

          {/* More / Filter menu */}
          <div className="relative">
            <button
              type="button"
              className={`tv-btn relative h-7 w-7 ${moreMenuOpen ? 'tv-btn-active' : ''}`}
              onClick={() => {
                setMoreMenuOpen(!moreMenuOpen);
                setSortMenuOpen(false);
              }}
              title="Filters & actions"
              data-testid="alerts-more-btn"
            >
              <MoreHorizontal size={17} strokeWidth={1.75} />
              {activeFilterCount > 0 && (
                <span
                  className="absolute -right-0.5 -top-0.5 flex h-[14px] min-w-[14px] items-center justify-center rounded-full px-0.5 text-[9.5px] font-bold leading-none"
                  style={{
                    backgroundColor: 'var(--tv-text-bright)',
                    color: 'var(--tv-bg-panel)',
                  }}
                >
                  {activeFilterCount}
                </span>
              )}
            </button>

            {moreMenuOpen && (
              <div
                className="tv-modal-enter absolute right-0 top-[32px] z-40 w-[215px] rounded-md py-1 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border-strong)',
                  boxShadow: 'var(--tv-shadow)',
                }}
              >
                <div
                  className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  Filter
                </div>

                {alertsPanelTab === 'alerts' && (
                  <>
                    {(
                      [
                        { id: 'all', label: 'All alerts' },
                        { id: 'active', label: 'Active only' },
                        { id: 'inactive', label: 'Inactive only' },
                      ] as { id: StatusFilter; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                        style={{
                          color:
                            statusFilter === item.id
                              ? 'var(--tv-accent)'
                              : 'var(--tv-text-primary)',
                        }}
                        onClick={() => setStatusFilter(item.id)}
                      >
                        <span>{item.label}</span>
                        {statusFilter === item.id && <Check size={14} />}
                      </button>
                    ))}
                  </>
                )}

                <button
                  type="button"
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: currentSymbolOnly ? 'var(--tv-accent)' : 'var(--tv-text-primary)',
                  }}
                  onClick={() => setCurrentSymbolOnly(!currentSymbolOnly)}
                >
                  <span className="truncate">Current symbol ({activeSymbol})</span>
                  {currentSymbolOnly && <Check size={14} className="shrink-0" />}
                </button>

                <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

                {alertsPanelTab === 'alerts' ? (
                  <>
                    <button
                      type="button"
                      disabled={!hasInactiveAlerts}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)] disabled:opacity-40"
                      style={{ color: 'var(--tv-text-primary)' }}
                      onClick={() => {
                        restartAllAlerts();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <CirclePlay size={14} />
                      <span>Restart all inactive</span>
                    </button>
                    <button
                      type="button"
                      disabled={!hasActiveAlerts}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)] disabled:opacity-40"
                      style={{ color: 'var(--tv-text-primary)' }}
                      onClick={() => {
                        stopAllAlerts();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <CirclePause size={14} />
                      <span>Stop all active</span>
                    </button>
                    <button
                      type="button"
                      disabled={!hasInactiveAlerts}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)] disabled:opacity-40"
                      style={{ color: 'var(--tv-text-primary)' }}
                      onClick={() => {
                        removeInactiveAlerts();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Remove all inactive</span>
                    </button>
                    <button
                      type="button"
                      disabled={alerts.length === 0}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)] disabled:opacity-40"
                      style={{ color: 'var(--tv-down)' }}
                      onClick={() => {
                        removeAllAlerts();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Remove all</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={unreadLogCount === 0}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)] disabled:opacity-40"
                      style={{ color: 'var(--tv-text-primary)' }}
                      onClick={() => {
                        markAllAlertLogsRead();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <Check size={14} />
                      <span>Mark all as read</span>
                    </button>
                    <button
                      type="button"
                      disabled={alertLogs.length === 0}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)] disabled:opacity-40"
                      style={{ color: 'var(--tv-down)' }}
                      onClick={() => {
                        clearAlertLogs();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Clear log</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <div
          className="flex shrink-0 items-center gap-1.5 px-2.5 py-1.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <Search size={13} style={{ color: 'var(--tv-text-muted)' }} className="shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              alertsPanelTab === 'alerts' ? 'Search alerts...' : 'Search alert log...'
            }
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="alerts-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              className="tv-btn h-4 w-4"
              onClick={() => setSearchQuery('')}
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {/* Body List */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {alertsPanelTab === 'alerts' ? (
          alerts.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 px-5 text-center">
              <Bell size={28} style={{ color: 'var(--tv-text-muted)' }} />
              <p className="text-[12.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                No alerts yet. Create one to get notified when price hits your target level.
              </p>
              <button
                type="button"
                className="mt-1 rounded px-3.5 py-1.5 text-[12px] font-medium text-white hover:opacity-90"
                style={{ backgroundColor: 'var(--tv-accent)' }}
                onClick={handleCreateClick}
              >
                Create Alert
              </button>
            </div>
          ) : filteredAlerts.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center">
              <p className="text-[12.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                No matching alerts.
              </p>
              <button
                type="button"
                className="rounded px-2.5 py-1 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                style={{
                  color: 'var(--tv-accent)',
                  border: '1px solid var(--tv-border-strong)',
                }}
                onClick={resetFilters}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="flex flex-col">
              {filteredAlerts.map((a) => {
                const isExpired = Boolean(!a.active && a.expiration && Date.now() >= a.expiration);
                const statusLabel = a.active
                  ? 'Active'
                  : a.triggeredAt
                  ? 'Triggered'
                  : isExpired
                  ? 'Expired'
                  : 'Stopped';
                const statusColor = a.active
                  ? '#089981'
                  : a.triggeredAt
                  ? '#FF9800'
                  : 'var(--tv-text-secondary)';
                const tf = formatAlertInterval(a.interval);
                const symInfo = getSymbolInfo(a.symbol);
                const badgeBg = getSymbolBadgeColor(symInfo);
                const badgeText = getSymbolBadgeText(symInfo);

                return (
                  <div
                    key={a.id}
                    className="group relative cursor-pointer px-3 py-2.5 transition-colors hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      borderBottom: '1px solid var(--tv-border)',
                    }}
                    onClick={() => setActiveSymbol(a.symbol)}
                    onDoubleClick={() => openEditAlertModal(a.id)}
                    data-testid={`alert-row-${a.id}`}
                  >
                    {/* Line 1: Title + Hover Actions */}
                    <div className="relative flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[13px] font-normal leading-snug"
                        style={{
                          color: a.active ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        }}
                      >
                        {getAlertDisplayTitle(a)}
                      </span>

                      <div
                        className="absolute right-0 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 pl-4 group-hover:flex"
                        style={{
                          background:
                            'linear-gradient(to right, transparent 0%, var(--tv-bg-hover) 24%, var(--tv-bg-hover) 100%)',
                        }}
                      >
                        <button
                          type="button"
                          className="tv-btn h-6 w-6 rounded hover:bg-[var(--tv-bg-elevated)]"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleAlert(a.id);
                          }}
                          title={a.active ? 'Pause alert' : 'Restart alert'}
                          data-testid={`alert-toggle-${a.id}`}
                        >
                          {a.active ? <CirclePause size={15} strokeWidth={1.6} /> : <CirclePlay size={15} strokeWidth={1.6} />}
                        </button>
                        <button
                          type="button"
                          className="tv-btn h-6 w-6 rounded hover:bg-[var(--tv-bg-elevated)]"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditAlertModal(a.id);
                          }}
                          title="Edit alert"
                          data-testid={`alert-edit-${a.id}`}
                        >
                          <Settings size={15} strokeWidth={1.6} />
                        </button>
                        <button
                          type="button"
                          className="tv-btn h-6 w-6 rounded hover:bg-[var(--tv-bg-elevated)]"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteAlert(a.id);
                          }}
                          title="Remove alert"
                          data-testid={`alert-delete-${a.id}`}
                        >
                          <Trash2 size={15} strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>

                    {/* Line 2: Symbol badge + Symbol, TF • Status • Tool/Price/Source */}
                    <div
                      className="mt-1 flex min-w-0 items-center gap-1.5 text-[11.5px] leading-tight"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      <span
                        className="flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full text-[8px] font-bold text-white"
                        style={{ backgroundColor: badgeBg }}
                      >
                        {badgeText}
                      </span>
                      <span className="truncate">
                        {a.symbol}
                        {tf ? `, ${tf}` : ''}
                      </span>
                      <span style={{ color: 'var(--tv-text-muted)' }}>•</span>
                      <span className="shrink-0 font-medium" style={{ color: statusColor }}>
                        {statusLabel}
                      </span>
                      <span style={{ color: 'var(--tv-text-muted)' }}>•</span>
                      <span className="flex min-w-0 items-center gap-1 tabular-nums">
                        {a.sourceKind === 'strategy' ? (
                          <BarChart3 size={11} className="shrink-0 text-[#2962FF]" />
                        ) : a.sourceKind === 'indicator' ? (
                          <Activity size={11} className="shrink-0 text-[#AB47BC]" />
                        ) : a.sourceDrawingTool ? (
                          <DrawingSourceIcon tool={a.sourceDrawingTool} />
                        ) : null}
                        <span className="truncate">
                          {isIndicatorOrStrategyAlert(a)
                            ? a.sourceKind === 'strategy'
                              ? 'Strategy'
                              : a.sourceKind === 'indicator'
                              ? 'Indicator'
                              : a.comparePlotLabel || 'Plot'
                            : formatPrice(a.price)}
                        </span>
                        {(a.frequency === 'every_time' ||
                          a.frequency === 'once_per_bar' ||
                          a.frequency === 'once_per_bar_close') && (
                          <span title={`Trigger: ${a.frequency.replace(/_/g, ' ')}`}>
                            <Repeat size={11} className="shrink-0 opacity-75" />
                          </span>
                        )}
                        {a.notifications?.telegram && (
                          <span title="Telegram enabled">
                            <Send size={10} className="shrink-0 text-[#26A5E4]" />
                          </span>
                        )}
                        {a.notifications?.browser && (
                          <span title="Browser notification enabled">
                            <Bell size={10} className="shrink-0 text-[#089981]" />
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : alertLogs.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center">
            <Bell size={28} style={{ color: 'var(--tv-text-muted)' }} />
            <p className="text-[12.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              No alerts triggered yet.
            </p>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center">
            <p className="text-[12.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              No matching log entries.
            </p>
            <button
              type="button"
              className="rounded px-2.5 py-1 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                color: 'var(--tv-accent)',
                border: '1px solid var(--tv-border-strong)',
              }}
              onClick={resetFilters}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="flex flex-col">
            {filteredLogs.map((entry) => {
              const meta = getAlertConditionMeta(entry.condition);
              const tf = formatAlertInterval(entry.interval);
              const isHighlighted = highlightedSet.has(entry.id);
              const symInfo = getSymbolInfo(entry.symbol);
              const badgeBg = getSymbolBadgeColor(symInfo);
              const badgeText = getSymbolBadgeText(symInfo);
              const title =
                entry.name?.trim() ||
                (entry.sourceKind === 'strategy' || entry.sourceKind === 'indicator'
                  ? `${entry.indicatorTitle || (entry.sourceKind === 'strategy' ? 'Strategy' : 'Indicator')}${entry.conditionSummary ? ` · ${entry.conditionSummary}` : ''}`
                  : `${entry.symbol}${tf ? `, ${tf}` : ''} ${meta.shortLabel} ${formatPrice(entry.targetPrice)}`);

              return (
                <div
                  key={entry.id}
                  className="group relative cursor-pointer px-3 py-2.5 transition-colors hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    borderBottom: '1px solid var(--tv-border)',
                    borderLeft: isHighlighted ? '2px solid var(--tv-accent)' : '2px solid transparent',
                    backgroundColor: isHighlighted ? 'rgba(41, 98, 255, 0.08)' : undefined,
                  }}
                  onClick={() => setActiveSymbol(entry.symbol)}
                  data-testid={`alert-log-row-${entry.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="truncate text-[12.5px] font-medium leading-snug"
                      style={{ color: 'var(--tv-text-bright)' }}
                    >
                      {title}
                    </span>
                    <button
                      type="button"
                      className="tv-btn hidden h-5 w-5 shrink-0 rounded hover:bg-[var(--tv-bg-elevated)] group-hover:inline-flex"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteAlertLog(entry.id);
                      }}
                      title="Delete log entry"
                    >
                      <Trash2 size={13} strokeWidth={1.6} />
                    </button>
                  </div>

                  {entry.message && (
                    <p
                      className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {entry.message}
                    </p>
                  )}

                  <div
                    className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[11px] tabular-nums"
                    style={{ color: 'var(--tv-text-muted)' }}
                  >
                    <span
                      className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full text-[7.5px] font-bold text-white"
                      style={{ backgroundColor: badgeBg }}
                    >
                      {badgeText}
                    </span>
                    <span className="truncate">
                      {entry.symbol}
                      {tf ? `, ${tf}` : ''}
                    </span>
                    <span>•</span>
                    <span className="shrink-0" style={{ color: '#FF9800' }}>
                      @ {formatPrice(entry.triggerPrice)}
                    </span>
                    <span>•</span>
                    <span className="shrink-0">{formatLogTimestamp(entry.triggeredAt)}</span>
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
