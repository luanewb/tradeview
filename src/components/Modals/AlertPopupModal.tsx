import React from 'react';
import { Bell, ExternalLink, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  getSymbolBadgeColor,
  getSymbolBadgeText,
  getSymbolInfo,
} from '../../constants/markets';
import { useTradeStore } from '../../store/useTradeStore';
import { formatAlertInterval } from '../../utils/alerts';
import { formatPrice } from '../../utils/indicators';

function formatTriggerTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export const AlertPopupModal: React.FC = () => {
  const {
    alertPopups,
    dismissAlertPopup,
    clearAlertPopups,
    setActiveSymbol,
    setActiveInterval,
    setRightPanelTab,
    setAlertsPanelTab,
  } = useTradeStore(
    useShallow((s) => ({
      alertPopups: s.alertPopups,
      dismissAlertPopup: s.dismissAlertPopup,
      clearAlertPopups: s.clearAlertPopups,
      setActiveSymbol: s.setActiveSymbol,
      setActiveInterval: s.setActiveInterval,
      setRightPanelTab: s.setRightPanelTab,
      setAlertsPanelTab: s.setAlertsPanelTab,
    }))
  );

  if (alertPopups.length === 0) return null;

  const handleViewLog = () => {
    const state = useTradeStore.getState();
    if (state.rightPanelTab !== 'alerts') {
      setRightPanelTab('alerts');
    }
    setAlertsPanelTab('log');
    clearAlertPopups();
  };

  return (
    <div
      className="tv-modal-enter fixed left-1/2 top-[56px] z-[110] flex w-[92vw] max-w-[420px] -translate-x-1/2 flex-col overflow-hidden rounded-lg"
      style={{
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid #FF9800',
        boxShadow: 'var(--tv-shadow)',
      }}
      role="alertdialog"
      aria-label="Alert triggered"
      data-testid="alert-popup-modal"
    >
      {/* Header */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 px-4 py-2.5"
        style={{
          backgroundColor: 'rgba(255, 152, 0, 0.12)',
          borderBottom: '1px solid var(--tv-border)',
        }}
      >
        <div className="flex items-center gap-2">
          <Bell size={16} className="animate-pulse" style={{ color: '#FF9800' }} />
          <span
            className="text-[13.5px] font-semibold"
            style={{ color: 'var(--tv-text-bright)' }}
          >
            Alert triggered
          </span>
          {alertPopups.length > 1 && (
            <span
              className="rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-white"
              style={{ backgroundColor: '#FF9800' }}
            >
              {alertPopups.length}
            </span>
          )}
        </div>
        <button
          type="button"
          className="tv-btn h-6 w-6"
          onClick={clearAlertPopups}
          title="Close"
          data-testid="alert-popup-close-btn"
        >
          <X size={15} />
        </button>
      </div>

      {/* Body */}
      <div className="flex max-h-[55vh] flex-col overflow-y-auto">
        {alertPopups.map((item, idx) => {
          const symInfo = getSymbolInfo(item.symbol);
          const badgeBg = getSymbolBadgeColor(symInfo);
          const badgeText = getSymbolBadgeText(symInfo);
          const tf = formatAlertInterval(item.interval);
          const hasPrice =
            item.triggerPrice !== undefined &&
            Number.isFinite(item.triggerPrice) &&
            item.triggerPrice > 0;

          return (
            <div
              key={item.id}
              className="flex flex-col gap-1.5 px-4 py-3 text-[12.5px]"
              style={{
                borderBottom:
                  idx < alertPopups.length - 1 ? '1px solid var(--tv-border)' : 'none',
              }}
              data-testid={`alert-popup-item-${item.id}`}
            >
              {/* Top meta row: Symbol badge + TF + timestamp + dismiss single */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full text-[8.5px] font-bold text-white"
                    style={{ backgroundColor: badgeBg }}
                  >
                    {badgeText}
                  </span>
                  <span
                    className="truncate text-[12px] font-semibold"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {item.symbol}
                    {tf ? `, ${tf}` : ''}
                  </span>
                  <span
                    className="shrink-0 text-[11px] tabular-nums"
                    style={{ color: 'var(--tv-text-muted)' }}
                  >
                    {formatTriggerTime(item.triggeredAt)}
                  </span>
                </div>

                {alertPopups.length > 1 && (
                  <button
                    type="button"
                    className="tv-btn h-5 w-5 shrink-0"
                    onClick={() => dismissAlertPopup(item.id)}
                    title="Dismiss"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Title */}
              <div
                className="text-[13px] font-semibold leading-snug"
                style={{ color: '#FFB74D' }}
              >
                {item.title}
              </div>

              {/* Condition & trigger price */}
              {(item.conditionSummary || hasPrice) && (
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  {item.conditionSummary && <span>{item.conditionSummary}</span>}
                  {hasPrice && (
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-border)',
                      }}
                    >
                      {formatPrice(item.triggerPrice!, item.symbol)}
                    </span>
                  )}
                </div>
              )}

              {/* Message */}
              {item.message && (
                <div
                  className="break-words text-[12px] leading-relaxed"
                  style={{ color: 'var(--tv-text-primary)' }}
                >
                  {item.message}
                </div>
              )}

              {/* Per-item action */}
              <div className="pt-0.5">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: 'var(--tv-accent)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                  onClick={() => {
                    setActiveSymbol(item.symbol);
                    if (item.interval) {
                      setActiveInterval(item.interval);
                    }
                  }}
                >
                  <ExternalLink size={11} />
                  Open chart
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div
        className="flex shrink-0 items-center justify-end gap-2 px-4 py-2.5"
        style={{ borderTop: '1px solid var(--tv-border)' }}
      >
        <button
          type="button"
          className="rounded px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--tv-bg-hover)]"
          style={{
            border: '1px solid var(--tv-border-strong)',
            color: 'var(--tv-text-primary)',
          }}
          onClick={handleViewLog}
          data-testid="alert-popup-view-log-btn"
        >
          View log
        </button>
        <button
          type="button"
          className="rounded px-4 py-1.5 text-[12px] font-semibold text-white hover:opacity-90"
          style={{ backgroundColor: 'var(--tv-accent)' }}
          onClick={clearAlertPopups}
          data-testid="alert-popup-ok-btn"
        >
          {alertPopups.length > 1 ? 'Dismiss all' : 'OK'}
        </button>
      </div>
    </div>
  );
};
