import React, { useEffect, useState } from 'react';
import { getSymbolInfo } from '../../constants/markets';
import { useTradeStore } from '../../store/useTradeStore';
import type { OrderSide, OrderType } from '../../types/trading';
import { formatCurrency, formatPrice, formatPricePlain } from '../../utils/indicators';

export const QuickOrderPanel: React.FC = () => {
  const { activePaneId, panes, tickers, balance, placeOrder } = useTradeStore();
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const activeInfo = getSymbolInfo(activePane.symbol);
  const livePrice = tickers[activePane.symbol]?.price ?? 0;

  const [side, setSide] = useState<OrderSide>('buy');
  const [type, setType] = useState<OrderType>('market');
  const [qty, setQty] = useState('0.05');
  const [limitPrice, setLimitPrice] = useState('');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');

  useEffect(() => {
    if (livePrice > 0 && !limitPrice) {
      setLimitPrice(formatPricePlain(livePrice, activePane.symbol));
    }
    if (livePrice >= 10000) setQty('0.05');
    else if (livePrice >= 1000) setQty('0.5');
    else if (livePrice >= 50) setQty('5');
    else setQty('50');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePane.symbol]);

  const effectivePrice = type === 'market' ? livePrice : Number(limitPrice) || livePrice;
  const orderValue = (Number(qty) || 0) * effectivePrice;

  const handlePercent = (pct: number) => {
    if (effectivePrice <= 0) return;
    const targetUsd = balance * pct;
    const q = targetUsd / effectivePrice;
    setQty(q >= 1 ? q.toFixed(2) : q.toFixed(4));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (effectivePrice <= 0 || Number(qty) <= 0) return;
    placeOrder({
      symbol: activePane.symbol,
      side,
      type,
      qty: Number(qty),
      price: effectivePrice,
      takeProfit: tp ? Number(tp) : undefined,
      stopLoss: sl ? Number(sl) : undefined,
    });
    setTp('');
    setSl('');
  };

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex h-[38px] shrink-0 items-center justify-between px-3"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
          Order Panel
        </span>
        <span className="text-[11px] font-medium" style={{ color: 'var(--tv-text-secondary)' }}>
          {activePane.symbol}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {/* Buy / Sell tabs */}
        <div
          className="grid grid-cols-2 gap-1 rounded p-1"
          style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
        >
          <button
            type="button"
            className="rounded py-1.5 text-[12px] font-semibold transition-colors"
            style={{
              backgroundColor: side === 'sell' ? '#F23645' : 'transparent',
              color: side === 'sell' ? '#FFFFFF' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setSide('sell')}
          >
            Sell
          </button>
          <button
            type="button"
            className="rounded py-1.5 text-[12px] font-semibold transition-colors"
            style={{
              backgroundColor: side === 'buy' ? '#2962FF' : 'transparent',
              color: side === 'buy' ? '#FFFFFF' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setSide('buy')}
          >
            Buy
          </button>
        </div>

        {/* Market / Limit */}
        <div className="flex gap-2 text-[12px]" style={{ borderBottom: '1px solid var(--tv-border)' }}>
          {(['market', 'limit'] as OrderType[]).map((t) => (
            <button
              key={t}
              type="button"
              className="pb-1.5 font-medium capitalize"
              style={{
                color: type === t ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                borderBottom: type === t ? '2px solid var(--tv-accent)' : '2px solid transparent',
              }}
              onClick={() => {
                setType(t);
                if (t === 'limit' && livePrice > 0) {
                  setLimitPrice(formatPricePlain(livePrice, activePane.symbol));
                }
              }}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Price */}
        <div>
          <label className="mb-1 block text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
            Price ({activeInfo.quoteAsset})
          </label>
          {type === 'market' ? (
            <div
              className="flex h-[32px] items-center justify-between rounded px-2.5 text-[12px] tabular-nums"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border)',
                color: 'var(--tv-text-secondary)',
              }}
            >
              <span>Market Price</span>
              <span style={{ color: 'var(--tv-text-bright)' }}>{formatPrice(livePrice, activePane.symbol)}</span>
            </div>
          ) : (
            <input
              type="number"
              step="any"
              value={limitPrice}
              onChange={(e) => setLimitPrice(e.target.value)}
              className="h-[32px] w-full rounded px-2.5 text-[12px] tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
            />
          )}
        </div>

        {/* Quantity */}
        <div>
          <label className="mb-1 block text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
            Quantity ({activeInfo.baseAsset})
          </label>
          <input
            type="number"
            step="any"
            min="0"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="h-[32px] w-full rounded px-2.5 text-[12px] tabular-nums outline-none"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
          />
          <div className="mt-1.5 grid grid-cols-4 gap-1">
            {[0.1, 0.25, 0.5, 1].map((p) => (
              <button
                key={p}
                type="button"
                className="rounded py-0.5 text-[10.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                style={{
                  border: '1px solid var(--tv-border)',
                  color: 'var(--tv-text-secondary)',
                }}
                onClick={() => handlePercent(p)}
              >
                {p * 100}%
              </button>
            ))}
          </div>
        </div>

        {/* TP / SL */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px]" style={{ color: 'var(--tv-up)' }}>
              Take Profit
            </label>
            <input
              type="number"
              step="any"
              placeholder="Optional"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              className="h-[30px] w-full rounded px-2 text-[12px] tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border)',
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px]" style={{ color: 'var(--tv-down)' }}>
              Stop Loss
            </label>
            <input
              type="number"
              step="any"
              placeholder="Optional"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              className="h-[30px] w-full rounded px-2 text-[12px] tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border)',
              }}
            />
          </div>
        </div>

        {/* Summary */}
        <div
          className="flex flex-col gap-1 rounded p-2.5 text-[11.5px] tabular-nums"
          style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
        >
          <div className="flex justify-between">
            <span style={{ color: 'var(--tv-text-secondary)' }}>Est. Value</span>
            <span style={{ color: 'var(--tv-text-bright)' }}>{formatCurrency(orderValue)}</span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--tv-text-secondary)' }}>Paper Balance</span>
            <span style={{ color: 'var(--tv-text-bright)' }}>{formatCurrency(balance)}</span>
          </div>
        </div>

        <button
          type="submit"
          className="mt-auto h-[36px] w-full rounded text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: side === 'buy' ? '#2962FF' : '#F23645' }}
        >
          {side === 'buy' ? 'Buy' : 'Sell'} {activePane.symbol}
        </button>
      </form>
    </div>
  );
};
