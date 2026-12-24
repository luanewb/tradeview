import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolInfo } from '../../constants/markets';
import { useTradeStore } from '../../store/useTradeStore';
import type { AlertCondition, AlertTriggerFrequency, Interval } from '../../types/trading';
import {
  ALERT_CONDITION_OPTIONS,
  buildDefaultAlertMessage,
  formatAlertInterval,
} from '../../utils/alerts';
import { formatPrice, formatPricePlain } from '../../utils/indicators';

function toLocalDateTimeInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function defaultExpirationMs(): number {
  return Date.now() + 7 * 24 * 60 * 60 * 1000;
}

export const AlertModal: React.FC = () => {
  const {
    alertModalOpen,
    alertModalDefaultPrice,
    alertModalDefaults,
    editingAlertId,
    closeAlertModal,
    activeSymbol,
    activeInterval,
    alerts,
    addAlert,
    updateAlert,
    deleteAlert,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        alertModalOpen: s.alertModalOpen,
        alertModalDefaultPrice: s.alertModalDefaultPrice,
        alertModalDefaults: s.alertModalDefaults,
        editingAlertId: s.editingAlertId,
        closeAlertModal: s.closeAlertModal,
        activeSymbol: pane.symbol,
        activeInterval: pane.interval,
        alerts: s.alerts,
        addAlert: s.addAlert,
        updateAlert: s.updateAlert,
        deleteAlert: s.deleteAlert,
      };
    })
  );

  const editingAlert = editingAlertId
    ? alerts.find((a) => a.id === editingAlertId) ?? null
    : null;
  const isEditMode = Boolean(editingAlert);

  const [symbol, setSymbol] = useState(activeSymbol);
  const [interval, setInterval] = useState<Interval | undefined>(activeInterval);
  const [condition, setCondition] = useState<AlertCondition>('crossing_up');
  const [price, setPrice] = useState('');
  const [frequency, setFrequency] = useState<AlertTriggerFrequency>('once');
  const [openEnded, setOpenEnded] = useState(true);
  const [expirationInput, setExpirationInput] = useState(
    toLocalDateTimeInput(defaultExpirationMs())
  );
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(true);

  const livePrice = useTradeStore((s) => s.tickers[symbol]?.price ?? null);
  const symbolInfo = getSymbolInfo(symbol);

  useEffect(() => {
    if (!alertModalOpen) return;

    if (editingAlertId) {
      const target = useTradeStore.getState().alerts.find((a) => a.id === editingAlertId);
      if (target) {
        setSymbol(target.symbol);
        setInterval(target.interval);
        setCondition(target.condition);
        setPrice(formatPricePlain(target.price, target.symbol));
        setFrequency(target.frequency ?? 'once');
        if (target.expiration) {
          setOpenEnded(false);
          setExpirationInput(toLocalDateTimeInput(target.expiration));
        } else {
          setOpenEnded(true);
          setExpirationInput(toLocalDateTimeInput(defaultExpirationMs()));
        }
        setName(target.name ?? '');
        setMessage(target.message ?? '');
        // Default to active when editing a previously triggered alert so saving reactivates smoothly
        setActive(target.active || Boolean(target.triggeredAt));
        return;
      }
    }

    const nextSymbol = alertModalDefaults?.symbol ?? activeSymbol;
    const nextInterval = alertModalDefaults?.interval ?? activeInterval;
    const nextLive =
      alertModalDefaultPrice ?? useTradeStore.getState().tickers[nextSymbol]?.price ?? 0;

    setSymbol(nextSymbol);
    setInterval(nextInterval);
    setCondition(alertModalDefaults?.sourceDrawingTool ? 'crossing' : 'crossing_up');
    setPrice(nextLive > 0 ? formatPricePlain(nextLive, nextSymbol) : '');
    setFrequency('once');
    setOpenEnded(true);
    setExpirationInput(toLocalDateTimeInput(defaultExpirationMs()));
    setName('');
    setMessage('');
    setActive(true);
  }, [
    alertModalOpen,
    editingAlertId,
    alertModalDefaultPrice,
    alertModalDefaults,
    activeSymbol,
    activeInterval,
  ]);

  if (!alertModalOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(price);
    if (!Number.isFinite(numeric) || numeric <= 0) return;

    let expiration: number | null = null;
    if (!openEnded && expirationInput) {
      const parsed = new Date(expirationInput).getTime();
      if (Number.isFinite(parsed)) {
        expiration = parsed;
      }
    }

    const cleanName = name.trim() || undefined;
    const cleanMessage =
      message.trim() || buildDefaultAlertMessage(symbol, condition, formatPrice(numeric));

    if (isEditMode && editingAlert) {
      updateAlert(editingAlert.id, {
        symbol,
        interval,
        condition,
        price: numeric,
        frequency,
        expiration,
        name: cleanName,
        message: cleanMessage,
        active,
      });
    } else {
      addAlert({
        symbol,
        interval,
        condition,
        price: numeric,
        frequency,
        expiration,
        sourceDrawingId: alertModalDefaults?.sourceDrawingId,
        sourceDrawingTool: alertModalDefaults?.sourceDrawingTool,
        name: cleanName,
        message: cleanMessage,
      });
    }
    closeAlertModal();
  };

  const handleDelete = () => {
    if (!editingAlert) return;
    deleteAlert(editingAlert.id);
    closeAlertModal();
  };

  const tfLabel = formatAlertInterval(interval);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={closeAlertModal}
    >
      <form
        onSubmit={handleSubmit}
        className="tv-modal-enter w-[92vw] max-w-[420px] overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="alert-modal"
      >
        <div
          className="flex items-center justify-between gap-2 px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="truncate text-[15px] font-semibold"
              style={{ color: 'var(--tv-text-bright)' }}
            >
              {isEditMode ? 'Edit Alert' : 'Create Alert'} on {symbol}
              {tfLabel ? `, ${tfLabel}` : ''}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {livePrice !== null && (
              <span
                className="rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-secondary)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                {formatPrice(livePrice)}
              </span>
            )}
            <button type="button" className="tv-btn h-7 w-7" onClick={closeAlertModal}>
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 p-4 text-[12.5px]">
          {/* Condition */}
          <div>
            <label
              className="mb-1 block text-[11.5px]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              Condition
            </label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as AlertCondition)}
              className="h-[34px] w-full rounded px-2.5 outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
              data-testid="alert-condition-select"
            >
              {ALERT_CONDITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} ({opt.symbol})
                </option>
              ))}
            </select>
          </div>

          {/* Price */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Value ({symbolInfo.quoteAsset})
              </label>
              {livePrice !== null && (
                <button
                  type="button"
                  className="text-[11px] hover:underline"
                  style={{ color: 'var(--tv-accent)' }}
                  onClick={() => setPrice(formatPricePlain(livePrice, symbol))}
                >
                  Use current price
                </button>
              )}
            </div>
            <input
              type="number"
              step="any"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="h-[34px] w-full rounded px-2.5 tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
              data-testid="alert-price-input"
            />
          </div>

          {/* Trigger frequency */}
          <div>
            <label
              className="mb-1 block text-[11.5px]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              Trigger
            </label>
            <div
              className="grid grid-cols-2 rounded p-[2px]"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                border: '1px solid var(--tv-border-strong)',
              }}
            >
              <button
                type="button"
                className="h-[28px] rounded-[3px] text-[12px] font-medium transition-colors"
                style={{
                  backgroundColor:
                    frequency === 'once' ? 'var(--tv-bg-hover)' : 'transparent',
                  color:
                    frequency === 'once' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                }}
                onClick={() => setFrequency('once')}
              >
                Only once
              </button>
              <button
                type="button"
                className="h-[28px] rounded-[3px] text-[12px] font-medium transition-colors"
                style={{
                  backgroundColor:
                    frequency === 'every_time' ? 'var(--tv-bg-hover)' : 'transparent',
                  color:
                    frequency === 'every_time'
                      ? 'var(--tv-text-bright)'
                      : 'var(--tv-text-secondary)',
                }}
                onClick={() => setFrequency('every_time')}
              >
                Every time
              </button>
            </div>
          </div>

          {/* Expiration */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Expiration time
              </label>
              <label
                className="flex cursor-pointer items-center gap-1.5 text-[11.5px]"
                style={{ color: 'var(--tv-text-primary)' }}
              >
                <input
                  type="checkbox"
                  checked={openEnded}
                  onChange={(e) => setOpenEnded(e.target.checked)}
                  className="accent-[#2962FF]"
                />
                <span>Open-ended</span>
              </label>
            </div>
            {!openEnded && (
              <input
                type="datetime-local"
                value={expirationInput}
                onChange={(e) => setExpirationInput(e.target.value)}
                className="h-[34px] w-full rounded px-2.5 outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
            )}
          </div>

          {/* Alert Name */}
          <div>
            <label
              className="mb-1 block text-[11.5px]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              Alert name
            </label>
            <input
              type="text"
              placeholder="Optional name..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-[34px] w-full rounded px-2.5 outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
              data-testid="alert-name-input"
            />
          </div>

          {/* Message */}
          <div>
            <label
              className="mb-1 block text-[11.5px]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              Message
            </label>
            <textarea
              rows={2}
              placeholder="Optional alert message..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full resize-none rounded px-2.5 py-2 outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
              data-testid="alert-message-input"
            />
          </div>

          {/* Active toggle (edit mode) */}
          {isEditMode && (
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Status
              </span>
              <button
                type="button"
                className="flex items-center gap-1.5 rounded px-2.5 py-1 text-[11.5px] font-medium"
                style={{
                  backgroundColor: active ? 'rgba(8, 153, 129, 0.16)' : 'var(--tv-bg-panel)',
                  color: active ? '#089981' : 'var(--tv-text-secondary)',
                  border: `1px solid ${active ? '#089981' : 'var(--tv-border-strong)'}`,
                }}
                onClick={() => setActive(!active)}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: active ? '#089981' : 'var(--tv-text-muted)' }}
                />
                {active ? 'Active' : 'Stopped'}
              </button>
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-between gap-2 px-4 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <div>
            {isEditMode && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[12px] font-medium hover:bg-[var(--tv-down-bg)]"
                style={{ color: 'var(--tv-down)' }}
                onClick={handleDelete}
                data-testid="alert-modal-delete-btn"
              >
                <Trash2 size={14} />
                Delete
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded px-3.5 py-1.5 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-primary)',
              }}
              onClick={closeAlertModal}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              data-testid="alert-submit-btn"
            >
              {isEditMode ? 'Save' : 'Create'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
