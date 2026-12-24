import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getSymbolInfo } from '../../constants/markets';
import { useTradeStore } from '../../store/useTradeStore';
import { formatPricePlain } from '../../utils/indicators';

export const AlertModal: React.FC = () => {
  const {
    alertModalOpen,
    alertModalDefaultPrice,
    closeAlertModal,
    activePaneId,
    panes,
    tickers,
    addAlert,
  } = useTradeStore();

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const [symbol, setSymbol] = useState(activePane.symbol);
  const symbolInfo = getSymbolInfo(symbol);
  const [condition, setCondition] = useState<'crossing_up' | 'crossing_down'>('crossing_up');
  const [price, setPrice] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!alertModalOpen) return;
    setSymbol(activePane.symbol);
    const live = alertModalDefaultPrice ?? tickers[activePane.symbol]?.price ?? 0;
    setPrice(live > 0 ? formatPricePlain(live, activePane.symbol) : '');
    setMessage('');
  }, [alertModalOpen, alertModalDefaultPrice, activePane.symbol, tickers]);

  if (!alertModalOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(price);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    addAlert({
      symbol,
      condition,
      price: numeric,
      message: message.trim() || `${symbol} ${condition === 'crossing_up' ? 'crossed above' : 'crossed below'} ${price}`,
    });
    closeAlertModal();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={closeAlertModal}
    >
      <form
        onSubmit={handleSubmit}
        className="tv-modal-enter w-[92vw] max-w-[400px] overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="alert-modal"
      >
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <span className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Create Alert on {symbol}
          </span>
          <button type="button" className="tv-btn h-7 w-7" onClick={closeAlertModal}>
            <X size={17} />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-4 text-[12.5px]">
          <div>
            <label className="mb-1 block text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Condition
            </label>
            <select
              value={condition}
              onChange={(e) =>
                setCondition(e.target.value as 'crossing_up' | 'crossing_down')
              }
              className="h-[34px] w-full rounded px-2.5 outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
            >
              <option value="crossing_up">Crossing Up (▲)</option>
              <option value="crossing_down">Crossing Down (▼)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Trigger Price ({symbolInfo.quoteAsset})
            </label>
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

          <div>
            <label className="mb-1 block text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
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
            />
          </div>
        </div>

        <div
          className="flex justify-end gap-2 px-4 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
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
            Create
          </button>
        </div>
      </form>
    </div>
  );
};
