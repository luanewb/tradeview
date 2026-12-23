import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { COIN_COLORS } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import { formatPrice, formatVolume } from '../../utils/indicators';

export const WatchlistPanel: React.FC = () => {
  const {
    watchlist,
    tickers,
    activePaneId,
    panes,
    setActiveSymbol,
    addToWatchlist,
    removeFromWatchlist,
    placeOrder,
    setRightPanelTab,
  } = useTradeStore();

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const [addingSymbol, setAddingSymbol] = useState(false);
  const [newSymbol, setNewSymbol] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSymbol.trim().toUpperCase();
    if (!cleaned) return;
    const sym = cleaned.endsWith('USDT') ? cleaned : `${cleaned}USDT`;
    addToWatchlist(sym);
    setActiveSymbol(sym);
    setNewSymbol('');
    setAddingSymbol(false);
  };

  const activeTicker = tickers[activePane.symbol];
  const activeBase = activePane.symbol.replace(/USDT$/, '');
  const rangeSpan =
    activeTicker && activeTicker.highPrice > activeTicker.lowPrice
      ? activeTicker.highPrice - activeTicker.lowPrice
      : 1;
  const rangePos = activeTicker
    ? Math.max(0, Math.min(100, ((activeTicker.price - activeTicker.lowPrice) / rangeSpan) * 100))
    : 50;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="flex h-[38px] shrink-0 items-center justify-between px-3"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
          Watchlist
        </span>
        <button
          className="tv-btn h-6 w-6"
          onClick={() => setAddingSymbol((v) => !v)}
          title="Add symbol"
        >
          <Plus size={16} />
        </button>
      </div>

      {/* Inline add input */}
      {addingSymbol && (
        <form
          onSubmit={handleAdd}
          className="flex items-center gap-1.5 px-2.5 py-2"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <input
            id="watchlist-add-symbol"
            name="watchlist-add-symbol"
            autoFocus
            type="text"
            placeholder="e.g. NEAR or NEARUSDT"
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            className="h-[26px] flex-1 rounded px-2 text-[12px] outline-none"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
          />
          <button
            type="submit"
            className="rounded px-2.5 py-1 text-[11px] font-medium text-white"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            Add
          </button>
        </form>
      )}

      {/* Column headers */}
      <div
        className="grid grid-cols-[1.08fr_1fr_0.95fr_0.72fr] items-center gap-1.5 px-3 py-1.5 text-[11px]"
        style={{ color: 'var(--tv-text-secondary)' }}
      >
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Chg</span>
        <span className="text-right">Chg%</span>
      </div>

      {/* List */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {watchlist.map((sym) => {
          const t = tickers[sym];
          const base = sym.replace(/USDT$/, '');
          const isSelected = activePane.symbol === sym;
          const isUp = (t?.priceChangePercent ?? 0) >= 0;
          const flashClass =
            t?.lastDirection === 'up'
              ? 'flash-up'
              : t?.lastDirection === 'down'
              ? 'flash-down'
              : '';
          const badgeColor = COIN_COLORS[base] ?? '#2962FF';

          return (
            <div
              key={sym}
              className="group relative grid cursor-pointer grid-cols-[1.08fr_1fr_0.95fr_0.72fr] items-center gap-1.5 px-3 py-[7px] text-[12px] tabular-nums transition-colors hover:bg-[var(--tv-bg-hover)]"
              style={{
                backgroundColor: isSelected ? 'var(--tv-bg-active)' : undefined,
              }}
              onClick={() => setActiveSymbol(sym)}
              data-testid={`watchlist-row-${sym}`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style={{ backgroundColor: badgeColor }}
                >
                  {base.slice(0, 1)}
                </span>
                <span
                  className="truncate font-semibold"
                  style={{
                    color: isSelected ? 'var(--tv-accent)' : 'var(--tv-text-bright)',
                  }}
                >
                  {sym}
                </span>
              </div>
              <span
                key={`${sym}-${t?.price ?? 0}`}
                className={`rounded px-0.5 text-right font-medium ${flashClass}`}
                style={{ color: 'var(--tv-text-primary)' }}
              >
                {t ? formatPrice(t.price) : '—'}
              </span>
              <span
                className="truncate text-right text-[11px]"
                style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
              >
                {t ? `${isUp ? '+' : ''}${formatPrice(t.priceChange)}` : '—'}
              </span>
              <span
                className="text-right text-[11.5px] font-medium"
                style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
              >
                {t ? `${isUp ? '+' : ''}${t.priceChangePercent.toFixed(2)}%` : '—'}
              </span>
              <button
                className="absolute right-1 hidden rounded p-0.5 hover:bg-[var(--tv-bg-elevated)] group-hover:flex"
                style={{ color: 'var(--tv-text-secondary)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  removeFromWatchlist(sym);
                }}
                title="Remove"
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Bottom Symbol Details (TradingView style) */}
      <div
        className="shrink-0 p-3"
        style={{ borderTop: '1px solid var(--tv-border)' }}
      >
        <div className="mb-1.5 flex items-center gap-2">
          <span
            className="flex h-[24px] w-[24px] items-center justify-center rounded-full text-[11px] font-bold text-white"
            style={{ backgroundColor: COIN_COLORS[activeBase] ?? '#2962FF' }}
          >
            {activeBase.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[14px] font-bold" style={{ color: 'var(--tv-text-bright)' }}>
                {activePane.symbol}
              </span>
              <span className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                BINANCE
              </span>
            </div>
          </div>
          <span
            className="flex items-center gap-1 text-[10.5px]"
            style={{ color: 'var(--tv-up)' }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#089981]" />
            Live
          </span>
        </div>

        <div className="mb-2 flex items-baseline gap-2 tabular-nums">
          <span className="text-[22px] font-bold leading-none" style={{ color: 'var(--tv-text-bright)' }}>
            {activeTicker ? formatPrice(activeTicker.price) : '—'}
          </span>
          <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
            USDT
          </span>
          {activeTicker && (
            <span
              className="ml-auto text-[12px] font-medium"
              style={{
                color: activeTicker.priceChangePercent >= 0 ? 'var(--tv-up)' : 'var(--tv-down)',
              }}
            >
              {activeTicker.priceChangePercent >= 0 ? '+' : ''}
              {activeTicker.priceChangePercent.toFixed(2)}%
            </span>
          )}
        </div>

        {/* 24h range slider */}
        {activeTicker && (
          <div className="mb-2.5">
            <div
              className="mb-1 flex justify-between text-[10.5px] tabular-nums"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              <span>L: {formatPrice(activeTicker.lowPrice)}</span>
              <span>H: {formatPrice(activeTicker.highPrice)}</span>
            </div>
            <div
              className="relative h-[4px] w-full rounded-full"
              style={{ backgroundColor: 'var(--tv-border-strong)' }}
            >
              <div
                className="absolute top-0 h-full rounded-full"
                style={{
                  left: 0,
                  width: `${rangePos}%`,
                  backgroundColor:
                    activeTicker.priceChangePercent >= 0 ? 'var(--tv-up)' : 'var(--tv-down)',
                }}
              />
              <div
                className="absolute top-1/2 h-[8px] w-[8px] -translate-x-1/2 -translate-y-1/2 rounded-full border"
                style={{
                  left: `${rangePos}%`,
                  backgroundColor: 'var(--tv-text-bright)',
                  borderColor: 'var(--tv-bg-panel)',
                }}
              />
            </div>
            <div
              className="mt-1.5 flex justify-between text-[10.5px] tabular-nums"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              <span>24h Vol</span>
              <span style={{ color: 'var(--tv-text-primary)' }}>
                {formatVolume(activeTicker.quoteVolume)} USDT
              </span>
            </div>
          </div>
        )}

        {/* Quick Sell / Buy buttons */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            className="rounded py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: '#F23645' }}
            onClick={() => {
              if (!activeTicker) return;
              placeOrder({
                symbol: activePane.symbol,
                side: 'sell',
                type: 'market',
                qty: activeTicker.price >= 10000 ? 0.01 : activeTicker.price >= 100 ? 0.1 : 1,
                price: activeTicker.price,
              });
            }}
          >
            Sell
          </button>
          <button
            className="rounded py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: '#2962FF' }}
            onClick={() => {
              if (!activeTicker) return;
              placeOrder({
                symbol: activePane.symbol,
                side: 'buy',
                type: 'market',
                qty: activeTicker.price >= 10000 ? 0.01 : activeTicker.price >= 100 ? 0.1 : 1,
                price: activeTicker.price,
              });
            }}
          >
            Buy
          </button>
        </div>
        <button
          className="mt-1.5 w-full rounded py-1 text-[11px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
          style={{ color: 'var(--tv-text-secondary)' }}
          onClick={() => setRightPanelTab('order')}
        >
          Open Order Ticket →
        </button>
      </div>
    </div>
  );
};
