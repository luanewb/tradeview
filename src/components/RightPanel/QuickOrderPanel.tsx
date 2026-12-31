import React, { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Loader2 } from 'lucide-react';
import { getSymbolInfo } from '../../constants/markets';
import {
  getSlWorkingType,
  getTpWorkingType,
  placeBinanceOrder,
  resolveBinanceTradingSymbol,
} from '../../services/binanceTrade';
import {
  fetchMt5SymbolInfo,
  placeMt5Order,
  resolveEffectiveBrokerForSymbol,
  resolveMt5TradingSymbol,
  validateMt5StrictLimitPrice,
} from '../../services/mt5Trade';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type { BinanceMarginType, OrderSide, OrderType } from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';
import { formatCurrency, formatPrice, formatPricePlain } from '../../utils/indicators';
import { playChime } from '../../utils/sound';

export const QuickOrderPanel: React.FC = () => {
  const {
    activePane,
    livePrice,
    balance,
    tradingBroker,
    setTradingBroker,
    positionOrderSettings,
    setPositionOrderSettings,
    binanceConfig,
    binanceAccount,
    refreshBinanceAccount,
    mt5TradingEnabled,
    mt5Account,
    refreshMt5Account,
    setApiSettingsModalOpen,
    pushNotification,
    placeOrder,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        activePane: pane,
        livePrice: s.tickers[pane.symbol]?.price ?? 0,
        balance: s.balance,
        tradingBroker: s.tradingBroker,
        setTradingBroker: s.setTradingBroker,
        positionOrderSettings: s.positionOrderSettings,
        setPositionOrderSettings: s.setPositionOrderSettings,
        binanceConfig: s.binanceConfig,
        binanceAccount: s.binanceAccount,
        refreshBinanceAccount: s.refreshBinanceAccount,
        mt5TradingEnabled: s.mt5TradingEnabled,
        mt5Account: s.mt5Account,
        refreshMt5Account: s.refreshMt5Account,
        setApiSettingsModalOpen: s.setApiSettingsModalOpen,
        pushNotification: s.pushNotification,
        placeOrder: s.placeOrder,
      };
    })
  );
  const activeInfo = getSymbolInfo(activePane.symbol);

  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const effBroker = resolveEffectiveBrokerForSymbol({
    symbol: activePane.symbol,
    preferredBroker: tradingBroker,
    isAdmin,
    mt5TradingEnabled,
  });
  const isBinance = effBroker === 'binance';
  const isMt5 = effBroker === 'mt5';
  const marketType = positionOrderSettings.marketType;
  const availableBal = isMt5
    ? mt5Account?.freeMargin ?? 0
    : isBinance
    ? binanceAccount?.availableBalance ?? 0
    : balance;
  const effectiveLeverage =
    isBinance && marketType === 'futures' ? positionOrderSettings.leverage : 1;

  const [side, setSide] = useState<OrderSide>('buy');
  const [type, setType] = useState<OrderType>('market');
  const [qty, setQty] = useState('0.05');
  const [limitPrice, setLimitPrice] = useState('');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (livePrice > 0 && !limitPrice) {
      setLimitPrice(formatPricePlain(livePrice, activePane.symbol));
    }
    if (isMt5) setQty('0.01');
    else if (livePrice >= 10000) setQty('0.05');
    else if (livePrice >= 1000) setQty('0.5');
    else if (livePrice >= 50) setQty('5');
    else setQty('50');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePane.symbol, isMt5]);

  const effectivePrice = type === 'market' ? livePrice : Number(limitPrice) || livePrice;
  const orderValue = (Number(qty) || 0) * effectivePrice;
  const estMargin = effectiveLeverage > 0 ? orderValue / effectiveLeverage : orderValue;

  const handlePercent = (pct: number) => {
    if (effectivePrice <= 0 || availableBal <= 0) return;
    const targetUsd = availableBal * pct * effectiveLeverage;
    const q = targetUsd / effectivePrice;
    setQty(q >= 1 ? q.toFixed(2) : q.toFixed(4));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numQty = Number(qty);
    if (effectivePrice <= 0 || numQty <= 0) return;

    if (isMt5) {
      const mt5Resolved = resolveMt5TradingSymbol(activePane.symbol);
      if (!mt5Resolved.supported) {
        pushNotification('Symbol not supported on MT5', mt5Resolved.reason, 'info');
        return;
      }
      setSubmitting(true);
      try {
        const info = await fetchMt5SymbolInfo(activePane.symbol, true);
        if (type === 'limit') {
          const limitErr = validateMt5StrictLimitPrice({
            side,
            price: effectivePrice,
            bid: info.bid,
            ask: info.ask,
            livePrice,
            stopsLevelPoints: info.stopsLevel,
            point: info.point,
          });
          if (limitErr) {
            pushNotification('MT5 Limit rejected', limitErr, 'info');
            return;
          }
        }
        const res = await placeMt5Order({
          symbol: activePane.symbol,
          side,
          type,
          volume: numQty,
          price: type === 'limit' ? effectivePrice : undefined,
          tp: tp ? Number(tp) : undefined,
          sl: sl ? Number(sl) : undefined,
          comment: 'TV-Order',
        });
        playChime('order');
        const modeTag = mt5Account?.tradeMode === 'real' ? 'LIVE' : 'DEMO';
        pushNotification(
          `MT5 ${modeTag} ${side.toUpperCase()} ${type.toUpperCase()} · ${res.mt5Symbol}`,
          `${res.volume} lot @ ${formatPrice(res.price, activePane.symbol)}`,
          'order'
        );
        setTp('');
        setSl('');
        void refreshMt5Account({ force: true });
      } catch (err) {
        pushNotification(
          'MT5 order failed',
          err instanceof Error ? err.message : 'Request failed',
          'info'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!isBinance) {
      placeOrder({
        symbol: activePane.symbol,
        side,
        type,
        qty: numQty,
        price: effectivePrice,
        takeProfit: tp ? Number(tp) : undefined,
        stopLoss: sl ? Number(sl) : undefined,
        breakevenOnSl: positionOrderSettings.breakevenOnSl,
        openBottomPanel: false,
      });
      setTp('');
      setSl('');
      return;
    }

    if (!binanceConfig?.configured) {
      pushNotification(
        'Binance API not connected',
        'Connect your Binance API key before placing live orders.',
        'info'
      );
      setApiSettingsModalOpen(true);
      return;
    }

    const resolved = resolveBinanceTradingSymbol(activePane.symbol);
    if (!resolved.supported) {
      pushNotification('Symbol not supported', resolved.reason, 'info');
      return;
    }

    setSubmitting(true);
    try {
      const res = await placeBinanceOrder({
        symbol: resolved.binanceSymbol,
        market: marketType,
        side: side === 'buy' ? 'BUY' : 'SELL',
        type: type === 'market' ? 'MARKET' : 'LIMIT',
        quantity: numQty,
        price: type === 'limit' ? effectivePrice : undefined,
        takeProfit: tp ? Number(tp) : undefined,
        stopLoss: sl ? Number(sl) : undefined,
        breakevenOnSl: positionOrderSettings.breakevenOnSl,
        leverage: marketType === 'futures' ? positionOrderSettings.leverage : undefined,
        marginType: marketType === 'futures' ? positionOrderSettings.marginType : undefined,
        workingType: marketType === 'futures' ? getSlWorkingType(positionOrderSettings) : undefined,
        tpWorkingType: marketType === 'futures' ? getTpWorkingType(positionOrderSettings) : undefined,
        slWorkingType: marketType === 'futures' ? getSlWorkingType(positionOrderSettings) : undefined,
      });
      playChime('order');
      pushNotification(
        `Binance ${res.mode === 'mainnet' ? 'LIVE' : 'TESTNET'} ${res.side} · ${res.symbol}`,
        `${res.quantity} @ ${formatPrice(res.price)}`,
        'order'
      );
      if (res.warnings.length > 0) {
        pushNotification(`Order notice · ${res.symbol}`, res.warnings.join(' | '), 'info');
      }
      setTp('');
      setSl('');
      void refreshBinanceAccount(resolved.binanceSymbol);
    } catch (err) {
      pushNotification(
        'Binance order failed',
        err instanceof Error ? err.message : 'Request failed',
        'info'
      );
    } finally {
      setSubmitting(false);
    }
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

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-1 flex-col gap-3 overflow-y-auto p-3"
      >
        {/* Broker toggle */}
        {isAdmin && (
        <div
          className="grid grid-cols-3 gap-1 rounded p-0.5 text-[11px] font-medium"
          style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
        >
          <button
            type="button"
            className="rounded py-1"
            style={{
              backgroundColor: tradingBroker === 'paper' ? 'var(--tv-bg-panel)' : 'transparent',
              color: tradingBroker === 'paper' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setTradingBroker('paper')}
          >
            Paper
          </button>
          <button
            type="button"
            className="rounded py-1"
            style={{
              backgroundColor: isBinance ? 'var(--tv-bg-panel)' : 'transparent',
              color: isBinance ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
            onClick={() => {
              setTradingBroker('binance');
              void refreshBinanceAccount(activePane.symbol);
            }}
          >
            Binance
          </button>
          <button
            type="button"
            className="rounded py-1"
            style={{
              backgroundColor: isMt5 ? 'var(--tv-bg-panel)' : 'transparent',
              color: isMt5 ? '#0EA5E9' : 'var(--tv-text-secondary)',
            }}
            onClick={() => {
              setTradingBroker('mt5');
              void refreshMt5Account({ force: true });
            }}
          >
            MT5
          </button>
        </div>
        )}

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

        {/* Binance Futures leverage / margin */}
        {isBinance && marketType === 'futures' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between rounded px-2 py-1 text-[11px]" style={{ backgroundColor: 'var(--tv-bg-elevated)' }}>
              <span style={{ color: 'var(--tv-text-secondary)' }}>Lev</span>
              <input
                type="number"
                min={1}
                max={125}
                value={positionOrderSettings.leverage}
                onChange={(e) =>
                  setPositionOrderSettings({
                    leverage: Math.max(1, Math.min(125, Math.round(Number(e.target.value) || 1))),
                  })
                }
                className="w-[40px] bg-transparent text-right font-semibold tabular-nums outline-none"
                style={{ color: 'var(--tv-text-bright)' }}
              />
              <span style={{ color: 'var(--tv-text-muted)' }}>x</span>
            </label>
            <select
              value={positionOrderSettings.marginType}
              onChange={(e) =>
                setPositionOrderSettings({ marginType: e.target.value as BinanceMarginType })
              }
              className="rounded px-2 py-1 text-[11px] outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border)',
              }}
            >
              <option value="ISOLATED">Isolated</option>
              <option value="CROSSED">Cross</option>
            </select>
          </div>
        )}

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

        {/* Quantity / Lots */}
        <div>
          <label className="mb-1 block text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
            {isMt5 ? 'Volume (Lot)' : `Quantity (${activeInfo.baseAsset})`}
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
          {!isMt5 ? (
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
          ) : (
          <div className="mt-1.5 grid grid-cols-4 gap-1">
            {['0.01', '0.05', '0.10', '1.00'].map((lot) => (
              <button
                key={lot}
                type="button"
                className="rounded py-0.5 text-[10.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                style={{
                  border: '1px solid var(--tv-border)',
                  color: 'var(--tv-text-secondary)',
                }}
                onClick={() => setQty(lot)}
              >
                {lot}
              </button>
            ))}
          </div>
          )}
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
          {isBinance && marketType === 'futures' && (
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-text-secondary)' }}>Est. Margin</span>
              <span style={{ color: 'var(--tv-text-bright)' }}>{formatCurrency(estMargin)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span style={{ color: 'var(--tv-text-secondary)' }}>
              {isMt5 ? 'MT5 Free Margin' : isBinance ? 'Binance Avail' : 'Paper Balance'}
            </span>
            <span style={{ color: 'var(--tv-text-bright)' }}>{formatCurrency(availableBal)}</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-auto flex h-[36px] w-full items-center justify-center gap-1.5 rounded text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: side === 'buy' ? '#2962FF' : '#F23645' }}
        >
          {submitting && <Loader2 size={14} className="animate-spin" />}
          {side === 'buy' ? 'Buy' : 'Sell'} {activePane.symbol}
        </button>
      </form>
    </div>
  );
};
