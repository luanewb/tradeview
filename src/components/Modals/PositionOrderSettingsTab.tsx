import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound } from 'lucide-react';
import {
  computePositionOrderParams,
  fetchBinanceSymbolInfo,
  getSlWorkingType,
  getTpWorkingType,
  resolveBinanceTradingSymbol,
} from '../../services/binanceTrade';
import {
  computeMt5PositionOrderParams,
  fetchMt5SymbolInfo,
  getMt5OrderSettings,
  resolveEffectiveBrokerForSymbol,
  resolveMt5TradingSymbol,
  resolveOrderSettingsForBroker,
} from '../../services/mt5Trade';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  BinanceMarginType,
  BinanceMarketType,
  BinanceSymbolFilters,
  BinanceWorkingType,
  DrawingObject,
  Mt5PositionOrderSettings,
  Mt5SymbolInfo,
  OrderType,
  PositionSizingMode,
  TradingBroker,
} from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';
import { formatCurrency, formatPrice } from '../../utils/indicators';

interface PositionOrderSettingsTabProps {
  drawing?: DrawingObject | null;
}

const SIZING_MODES: { id: PositionSizingMode; label: string }[] = [
  { id: 'risk_usd', label: 'Risk $' },
  { id: 'risk_pct', label: 'Risk %' },
  { id: 'margin_usd', label: 'Margin $' },
  { id: 'quantity', label: 'Qty' },
];

function formatRiskSummary(
  s: Pick<Mt5PositionOrderSettings, 'sizingMode' | 'riskUsd' | 'riskPct' | 'marginUsd' | 'quantity'>,
  isMt5: boolean
): string {
  if (s.sizingMode === 'risk_usd') return `Risk $${s.riskUsd}`;
  if (s.sizingMode === 'risk_pct') return `Risk ${s.riskPct}%`;
  if (s.sizingMode === 'margin_usd') return `Margin $${s.marginUsd}`;
  return isMt5 ? `${s.quantity} lot` : `Qty ${s.quantity}`;
}

export const PositionOrderSettingsTab: React.FC<PositionOrderSettingsTabProps> = ({ drawing }) => {
  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const settings = useTradeStore((s) => s.positionOrderSettings);
  const setSettings = useTradeStore((s) => s.setPositionOrderSettings);
  const setMt5Settings = useTradeStore((s) => s.setMt5PositionOrderSettings);
  const binanceConfig = useTradeStore((s) => s.binanceConfig);
  const binanceAccount = useTradeStore((s) => s.binanceAccount);
  const mt5TradingEnabled = useTradeStore((s) => s.mt5TradingEnabled);
  const mt5Account = useTradeStore((s) => s.mt5Account);
  const refreshMt5Account = useTradeStore((s) => s.refreshMt5Account);
  const balance = useTradeStore((s) => s.balance);
  const tickers = useTradeStore((s) => s.tickers);
  const activePaneSymbol = useTradeStore(
    (s) => s.panes.find((p) => p.id === s.activePaneId)?.symbol ?? s.panes[0]?.symbol ?? 'BTCUSDT'
  );
  const setApiSettingsModalOpen = useTradeStore((s) => s.setApiSettingsModalOpen);
  const loadBinanceConfig = useTradeStore((s) => s.loadBinanceConfig);

  const [filters, setFilters] = useState<BinanceSymbolFilters | null>(null);
  const [mt5Info, setMt5Info] = useState<Mt5SymbolInfo | null>(null);
  const [filterErr, setFilterErr] = useState<string | null>(null);

  const targetSymbol = drawing?.symbol ?? activePaneSymbol;
  const effectiveBroker: TradingBroker = resolveEffectiveBrokerForSymbol({
    symbol: targetSymbol,
    preferredBroker: settings.broker,
    isAdmin,
    mt5TradingEnabled,
  });
  const [editingBroker, setEditingBroker] = useState<'binance' | 'mt5'>(() =>
    effectiveBroker === 'mt5' ? 'mt5' : 'binance'
  );
  useEffect(() => {
    if (effectiveBroker === 'binance' || effectiveBroker === 'mt5') {
      setEditingBroker(effectiveBroker);
    }
  }, [effectiveBroker]);

  const viewBroker: TradingBroker =
    !isAdmin || settings.broker === 'paper'
      ? 'paper'
      : drawing
      ? effectiveBroker
      : editingBroker;
  const activeSettings = resolveOrderSettingsForBroker(settings, viewBroker);
  const mt5Profile = getMt5OrderSettings(settings);
  const updateActiveSettings = (patch: Partial<Mt5PositionOrderSettings>) => {
    if (viewBroker === 'mt5') {
      setMt5Settings(patch);
    } else {
      setSettings(patch);
    }
  };

  const resolved = resolveBinanceTradingSymbol(targetSymbol);
  const mt5Resolved = resolveMt5TradingSymbol(targetSymbol);
  const livePrice =
    (effectiveBroker === 'mt5'
      ? mt5Info?.bid || mt5Info?.ask || 0
      : filters?.markPrice && filters.markPrice > 0
      ? filters.markPrice
      : 0) ||
    tickers[targetSymbol]?.price ||
    0;

  useEffect(() => {
    if (isAdmin && !binanceConfig) {
      void loadBinanceConfig();
    }
    if (isAdmin && (effectiveBroker === 'mt5' || viewBroker === 'mt5') && !mt5Account) {
      void refreshMt5Account();
    }
  }, [
    isAdmin,
    binanceConfig,
    loadBinanceConfig,
    effectiveBroker,
    viewBroker,
    mt5Account,
    refreshMt5Account,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!isAdmin || effectiveBroker !== 'binance' || !resolved.supported) {
      setFilters(null);
      if (effectiveBroker !== 'mt5') setFilterErr(null);
      return;
    }
    setFilterErr(null);
    void fetchBinanceSymbolInfo(resolved.binanceSymbol, settings.marketType, binanceConfig?.mode)
      .then((info) => {
        if (!cancelled) setFilters(info);
      })
      .catch((err) => {
        if (!cancelled) {
          setFilters(null);
          setFilterErr(err instanceof Error ? err.message : 'Unable to fetch symbol filters');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    isAdmin,
    effectiveBroker,
    settings.marketType,
    resolved.supported,
    resolved.supported ? resolved.binanceSymbol : '',
    binanceConfig?.mode,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!isAdmin || effectiveBroker !== 'mt5') {
      setMt5Info(null);
      return;
    }
    setFilterErr(null);
    void fetchMt5SymbolInfo(targetSymbol)
      .then((info) => {
        if (!cancelled) setMt5Info(info);
      })
      .catch((err) => {
        if (!cancelled) {
          setMt5Info(null);
          setFilterErr(err instanceof Error ? err.message : 'Unable to fetch MT5 symbol info');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, effectiveBroker, targetSymbol]);

  const availableBalance =
    effectiveBroker === 'mt5'
      ? mt5Account?.freeMargin ?? 0
      : effectiveBroker === 'binance'
      ? binanceAccount?.availableBalance ?? 0
      : balance;
  const computedBn =
    drawing && effectiveBroker !== 'mt5'
      ? computePositionOrderParams(
          drawing,
          { ...activeSettings, broker: effectiveBroker },
          livePrice,
          availableBalance,
          effectiveBroker === 'binance' ? filters : null
        )
      : null;
  const computedMt5 =
    drawing && effectiveBroker === 'mt5'
      ? computeMt5PositionOrderParams(
          drawing,
          activeSettings,
          livePrice,
          availableBalance,
          mt5Info
        )
      : null;
  const computed = computedMt5 ?? computedBn;

  const isLong = drawing ? drawing.tool === 'long_position' : true;
  const sideColor = isLong ? 'var(--tv-up)' : 'var(--tv-down)';

  const sizingPresets: number[] =
    activeSettings.sizingMode === 'risk_usd'
      ? [10, 25, 50, 100]
      : activeSettings.sizingMode === 'risk_pct'
      ? [0.5, 1, 2, 5]
      : activeSettings.sizingMode === 'margin_usd'
      ? [25, 50, 100, 250]
      : [];

  const sizingValue =
    activeSettings.sizingMode === 'risk_usd'
      ? activeSettings.riskUsd
      : activeSettings.sizingMode === 'risk_pct'
      ? activeSettings.riskPct
      : activeSettings.sizingMode === 'margin_usd'
      ? activeSettings.marginUsd
      : activeSettings.quantity;

  const updateSizingValue = (val: number) => {
    const safe = Number.isFinite(val) && val >= 0 ? val : 0;
    if (activeSettings.sizingMode === 'risk_usd') updateActiveSettings({ riskUsd: safe });
    else if (activeSettings.sizingMode === 'risk_pct') updateActiveSettings({ riskPct: safe });
    else if (activeSettings.sizingMode === 'margin_usd') updateActiveSettings({ marginUsd: safe });
    else updateActiveSettings({ quantity: safe });
  };

  return (
    <div className="flex flex-col gap-3 text-[12.5px]" data-testid="position-order-settings-tab">
      {/* Execution Target */}
      {isAdmin && (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--tv-text-secondary)' }}>Execution Target</span>
          <button
            type="button"
            onClick={() => setApiSettingsModalOpen(true)}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)]"
            style={{
              color:
                viewBroker === 'mt5'
                  ? mt5Account?.connected && mt5Account.tradeAllowed
                    ? mt5Account.tradeMode === 'real'
                      ? 'var(--tv-up)'
                      : '#0EA5E9'
                    : '#F59E0B'
                  : viewBroker === 'binance'
                  ? binanceConfig?.configured
                    ? 'var(--tv-up)'
                    : '#F59E0B'
                  : 'var(--tv-text-secondary)',
              border: '1px solid var(--tv-border-strong)',
            }}
          >
            {viewBroker === 'mt5' ? (
              <>
                {mt5Account?.connected ? <CheckCircle2 size={11} /> : <KeyRound size={11} />}
                {mt5Account?.connected
                  ? `MT5 ${mt5Account.tradeMode === 'real' ? 'LIVE' : 'DEMO'}`
                  : 'MT5 Settings'}
              </>
            ) : viewBroker === 'binance' ? (
              <>
                {binanceConfig?.configured ? <CheckCircle2 size={11} /> : <KeyRound size={11} />}
                {binanceConfig?.configured
                  ? binanceConfig.mode === 'mainnet'
                    ? 'LIVE API'
                    : 'Testnet API'
                  : 'Connect API'}
              </>
            ) : (
              'API Settings'
            )}
          </button>
        </div>
        <div
          className="grid grid-cols-2 gap-1 rounded p-0.5 text-[12px] font-medium"
          style={{ backgroundColor: 'var(--tv-bg-panel)' }}
        >
          <button
            type="button"
            onClick={() => setSettings({ broker: 'binance' })}
            className="rounded py-1.5 transition-colors"
            style={{
              backgroundColor: settings.broker !== 'paper' ? 'var(--tv-accent)' : 'transparent',
              color: settings.broker !== 'paper' ? '#FFFFFF' : 'var(--tv-text-secondary)',
            }}
          >
            Live (Binance + MT5)
          </button>
          <button
            type="button"
            onClick={() => setSettings({ broker: 'paper' })}
            className="rounded py-1.5 transition-colors"
            style={{
              backgroundColor: settings.broker === 'paper' ? 'var(--tv-accent)' : 'transparent',
              color: settings.broker === 'paper' ? '#FFFFFF' : 'var(--tv-text-secondary)',
            }}
          >
            Paper Trading
          </button>
        </div>
        {settings.broker !== 'paper' && (
          <>
            <div className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
              Active for <strong style={{ color: 'var(--tv-text-bright)' }}>{targetSymbol}</strong>:{' '}
              <strong
                style={{
                  color: effectiveBroker === 'mt5' ? '#0EA5E9' : 'var(--tv-up)',
                }}
              >
                {effectiveBroker === 'mt5'
                  ? `MT5 (${mt5Account?.tradeMode === 'real' ? 'LIVE' : 'DEMO'})`
                  : `Binance ${settings.marketType === 'futures' ? 'Futures' : 'Spot'}`}
              </strong>{' '}
              (Crypto → Binance, Forex/Gold/Indices → MT5)
            </div>
            {!drawing ? (
              <div className="flex flex-col gap-1 pt-0.5">
                <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Risk Profile
                </span>
                <div
                  className="grid grid-cols-2 gap-1 rounded p-0.5 text-[11.5px]"
                  style={{ backgroundColor: 'var(--tv-bg-panel)' }}
                >
                  <button
                    type="button"
                    onClick={() => setEditingBroker('binance')}
                    className="flex items-center justify-between gap-1 rounded px-2 py-1.5 font-medium transition-colors"
                    style={{
                      backgroundColor:
                        editingBroker === 'binance' ? 'var(--tv-bg-elevated)' : 'transparent',
                      color:
                        editingBroker === 'binance' ? 'var(--tv-up)' : 'var(--tv-text-secondary)',
                      border:
                        editingBroker === 'binance'
                          ? '1px solid var(--tv-up)'
                          : '1px solid transparent',
                    }}
                    data-testid="risk-profile-binance-tab"
                  >
                    <span>Binance Risk</span>
                    <span
                      className="text-[10px] font-normal tabular-nums"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      {formatRiskSummary(settings, false)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBroker('mt5')}
                    className="flex items-center justify-between gap-1 rounded px-2 py-1.5 font-medium transition-colors"
                    style={{
                      backgroundColor:
                        editingBroker === 'mt5' ? 'var(--tv-bg-elevated)' : 'transparent',
                      color: editingBroker === 'mt5' ? '#0EA5E9' : 'var(--tv-text-secondary)',
                      border:
                        editingBroker === 'mt5' ? '1px solid #0EA5E9' : '1px solid transparent',
                    }}
                    data-testid="risk-profile-mt5-tab"
                  >
                    <span>MT5 Risk</span>
                    <span
                      className="text-[10px] font-normal tabular-nums"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      {formatRiskSummary(mt5Profile, true)}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-0.5">
                <span
                  className="inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-medium"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: effectiveBroker === 'mt5' ? '#0EA5E9' : 'var(--tv-up)',
                    border: `1px solid ${effectiveBroker === 'mt5' ? '#0EA5E9' : 'var(--tv-up)'}`,
                  }}
                >
                  Editing {effectiveBroker === 'mt5' ? 'MT5' : 'Binance'} Risk Profile
                </span>
              </div>
            )}
          </>
        )}
      </div>
      )}

      {/* Market Type & Order Type */}
      <div className="grid grid-cols-2 gap-2.5">
        {viewBroker === 'binance' ? (
          <div className="flex flex-col gap-1">
            <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Market
            </span>
            <div
              className="grid grid-cols-2 gap-0.5 rounded p-0.5 text-[11.5px] font-medium"
              style={{ backgroundColor: 'var(--tv-bg-panel)' }}
            >
              {(['futures', 'spot'] as BinanceMarketType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSettings({ marketType: m })}
                  className="rounded py-1 capitalize"
                  style={{
                    backgroundColor: settings.marketType === m ? 'var(--tv-bg-elevated)' : 'transparent',
                    color: settings.marketType === m ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                    border: settings.marketType === m ? '1px solid var(--tv-border-strong)' : '1px solid transparent',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              {viewBroker === 'mt5' ? 'MT5 Free Margin' : 'Account'}
            </span>
            <div
              className="flex h-[30px] items-center rounded px-2 text-[11.5px] tabular-nums"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
              }}
            >
              {formatCurrency(viewBroker === 'mt5' ? mt5Account?.freeMargin ?? 0 : balance)}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
            Order Type
          </span>
          <div
            className="grid grid-cols-2 gap-0.5 rounded p-0.5 text-[11.5px] font-medium"
            style={{ backgroundColor: 'var(--tv-bg-panel)' }}
          >
            {(['limit', 'market'] as OrderType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updateActiveSettings({ orderType: t })}
                className="rounded py-1 capitalize"
                style={{
                  backgroundColor: activeSettings.orderType === t ? 'var(--tv-bg-elevated)' : 'transparent',
                  color: activeSettings.orderType === t ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                  border: activeSettings.orderType === t ? '1px solid var(--tv-border-strong)' : '1px solid transparent',
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Position Sizing Mode */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
          Position Size
        </span>
        <div
          className="grid grid-cols-4 gap-0.5 rounded p-0.5 text-[11px] font-medium"
          style={{ backgroundColor: 'var(--tv-bg-panel)' }}
        >
          {SIZING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => updateActiveSettings({ sizingMode: m.id })}
              className="rounded py-1"
              style={{
                backgroundColor: activeSettings.sizingMode === m.id ? 'var(--tv-bg-elevated)' : 'transparent',
                color: activeSettings.sizingMode === m.id ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                border: activeSettings.sizingMode === m.id ? '1px solid var(--tv-border-strong)' : '1px solid transparent',
              }}
            >
              {m.id === 'quantity' && viewBroker === 'mt5' ? 'Lot' : m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="number"
            step="any"
            min="0"
            value={sizingValue}
            onChange={(e) => updateSizingValue(Number(e.target.value))}
            className="h-[32px] w-full rounded px-2.5 text-[12.5px] tabular-nums outline-none"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
            data-testid="order-sizing-input"
          />
          {sizingPresets.length > 0 && (
            <div className="flex shrink-0 gap-1">
              {sizingPresets.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => updateSizingValue(val)}
                  className="h-[30px] rounded px-2 text-[11px] font-medium tabular-nums hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    border: '1px solid var(--tv-border-strong)',
                    color: sizingValue === val ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                  }}
                >
                  {activeSettings.sizingMode === 'risk_pct' ? `${val}%` : `$${val}`}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Default SL % for Chart Right-Click Limit Risk sizing */}
      {(activeSettings.sizingMode === 'risk_usd' || activeSettings.sizingMode === 'risk_pct') && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
            Default SL % (for Chart Limit Risk)
          </span>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step="any"
              min="0.05"
              max="50"
              value={activeSettings.defaultSlPct ?? 1}
              onChange={(e) => {
                const v = Number(e.target.value);
                updateActiveSettings({ defaultSlPct: Number.isFinite(v) && v >= 0.05 ? v : 1 });
              }}
              className="h-[30px] w-full rounded px-2.5 text-[12px] tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
              data-testid="order-default-sl-pct-input"
            />
            <div className="flex shrink-0 gap-1">
              {[0.5, 1, 2, 3].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => updateActiveSettings({ defaultSlPct: pct })}
                  className="h-[30px] rounded px-2 text-[11px] font-medium tabular-nums hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    border: '1px solid var(--tv-border-strong)',
                    color:
                      (activeSettings.defaultSlPct ?? 1) === pct
                        ? 'var(--tv-accent)'
                        : 'var(--tv-text-secondary)',
                  }}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
          <span className="text-[10.5px]" style={{ color: 'var(--tv-text-muted)' }}>
            Used to estimate initial Qty when placing right-click Buy/Sell Limit orders without a SL drawn yet.
          </span>
        </div>
      )}

      {/* Futures Controls */}
      {viewBroker === 'binance' && settings.marketType === 'futures' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Leverage
              </span>
              <input
                type="number"
                min={1}
                max={125}
                value={settings.leverage}
                onChange={(e) =>
                  setSettings({
                    leverage: Math.max(1, Math.min(125, Math.round(Number(e.target.value) || 1))),
                  })
                }
                className="h-[30px] rounded px-2 text-[12px] tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Margin
              </span>
              <select
                value={settings.marginType}
                onChange={(e) => setSettings({ marginType: e.target.value as BinanceMarginType })}
                className="h-[30px] rounded px-2 text-[11.5px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              >
                <option value="ISOLATED">Isolated</option>
                <option value="CROSSED">Cross</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                TP Trigger
              </span>
              <select
                value={getTpWorkingType(settings)}
                onChange={(e) =>
                  setSettings({ tpWorkingType: e.target.value as BinanceWorkingType })
                }
                className="h-[30px] rounded px-2 text-[11.5px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              >
                <option value="CONTRACT_PRICE">Last</option>
                <option value="MARK_PRICE">Mark</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                SL Trigger
              </span>
              <select
                value={getSlWorkingType(settings)}
                onChange={(e) => {
                  const next = e.target.value as BinanceWorkingType;
                  setSettings({ slWorkingType: next, workingType: next });
                }}
                className="h-[30px] rounded px-2 text-[11.5px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              >
                <option value="MARK_PRICE">Mark</option>
                <option value="CONTRACT_PRICE">Last</option>
              </select>
            </label>
          </div>
          <div className="flex items-center gap-1">
            {[5, 10, 20, 50].map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setSettings({ leverage: lv })}
                className="rounded px-2 py-0.5 text-[11px] font-medium tabular-nums hover:bg-[var(--tv-bg-hover)]"
                style={{
                  border: '1px solid var(--tv-border)',
                  color: settings.leverage === lv ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                }}
              >
                {lv}x
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Auto TP / SL / Breakeven toggles */}
      <div className="flex flex-col gap-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={activeSettings.attachTp}
              onChange={(e) => updateActiveSettings({ attachTp: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#089981]"
            />
            <span style={{ color: 'var(--tv-up)' }}>Auto Take Profit</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={activeSettings.attachSl}
              onChange={(e) => updateActiveSettings({ attachSl: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#F23645]"
            />
            <span style={{ color: 'var(--tv-down)' }}>Auto Stop Loss</span>
          </label>
          {viewBroker !== 'mt5' && (
            <label
              className="flex cursor-pointer items-center gap-2 text-[12px]"
              title="When price hits SL, place a reduce-only Limit order at breakeven after 0.07% 2-way fees (0.05% + 0.02%). Moving SL into profit switches back to Stop Market to lock profit."
            >
              <input
                type="checkbox"
                checked={Boolean(settings.breakevenOnSl)}
                onChange={(e) => setSettings({ breakevenOnSl: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#F59E0B]"
                data-testid="order-breakeven-on-sl-checkbox"
              />
              <span style={{ color: '#F59E0B' }}>Auto Breakeven (SL → BE)</span>
            </label>
          )}
        </div>
        {viewBroker !== 'mt5' && settings.breakevenOnSl && (
          <span className="text-[10.5px]" style={{ color: 'var(--tv-text-muted)' }}>
            SL triggers a reduce-only Limit order at breakeven (0.07% 2-way fee). Dragging SL into profit uses Stop Market to lock profit.
          </span>
        )}
      </div>

      {/* Live Calculation Preview (only when editing a Long/Short Position drawing) */}
      {drawing && computed && (
        <div
          className="space-y-1.5 rounded-lg p-2.5 text-[11.5px] tabular-nums"
          style={{
            backgroundColor: 'var(--tv-bg-panel)',
            border: '1px solid var(--tv-border)',
          }}
        >
          <div className="flex items-center justify-between pb-1" style={{ borderBottom: '1px solid var(--tv-border)' }}>
            <span className="font-semibold" style={{ color: sideColor }}>
              {isLong ? 'LONG' : 'SHORT'} ·{' '}
              {effectiveBroker === 'mt5'
                ? mt5Resolved.supported
                  ? mt5Resolved.mt5Symbol
                  : drawing.symbol
                : resolved.supported
                ? resolved.binanceSymbol
                : drawing.symbol}
            </span>
            <span style={{ color: 'var(--tv-text-secondary)' }}>
              R:R {computed.rr !== null ? computed.rr.toFixed(2) : '—'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-text-secondary)' }}>Entry</span>
              <span style={{ color: 'var(--tv-text-bright)' }}>
                {formatPrice(computed.entryPrice, drawing.symbol)}
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-text-secondary)' }}>
                {effectiveBroker === 'mt5' ? 'Lot' : 'Qty'}
              </span>
              <span style={{ color: 'var(--tv-text-bright)' }}>{computed.qty}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-up)' }}>TP</span>
              <span style={{ color: 'var(--tv-up)' }}>
                {computed.takeProfit ? formatPrice(computed.takeProfit, drawing.symbol) : 'Off'}
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-text-secondary)' }}>Notional</span>
              <span style={{ color: 'var(--tv-text-bright)' }}>{formatCurrency(computed.notional)}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: computedBn?.slUsesBreakeven ? '#F59E0B' : 'var(--tv-down)' }}>
                {computedBn?.slUsesBreakeven ? 'SL→BE' : 'SL'}
              </span>
              <span style={{ color: computedBn?.slUsesBreakeven ? '#F59E0B' : 'var(--tv-down)' }}>
                {computed.stopLoss
                  ? computedBn?.slUsesBreakeven && computedBn?.breakevenPrice
                    ? `${formatPrice(computed.stopLoss, drawing.symbol)} → ${formatPrice(computedBn.breakevenPrice, drawing.symbol)}`
                    : formatPrice(computed.stopLoss, drawing.symbol)
                  : 'Off'}
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-text-secondary)' }}>Est. Margin</span>
              <span style={{ color: 'var(--tv-text-bright)' }}>{formatCurrency(computed.estMargin)}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-up)' }}>Est. Profit</span>
              <span style={{ color: 'var(--tv-up)' }}>
                +{formatCurrency(computed.estProfitUsd)} ({computed.estProfitPct.toFixed(1)}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--tv-down)' }}>Est. Loss</span>
              <span style={{ color: 'var(--tv-down)' }}>
                -{formatCurrency(computed.estLossUsd)} ({computed.estLossPct.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Warnings / Errors */}
      {(drawing != null || viewBroker === effectiveBroker) &&
        effectiveBroker === 'mt5' &&
        !mt5Resolved.supported && (
        <div
          className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
          style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{mt5Resolved.reason}</span>
        </div>
      )}
      {(drawing != null || viewBroker === effectiveBroker) &&
        effectiveBroker === 'binance' &&
        !resolved.supported && (
        <div
          className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
          style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{resolved.reason}</span>
        </div>
      )}
      {(drawing != null || viewBroker === effectiveBroker) && filterErr && (
        <div
          className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
          style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{filterErr}</span>
        </div>
      )}
      {computed?.errors.map((err, i) => (
        <div
          key={`e-${i}`}
          className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
          style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{err}</span>
        </div>
      ))}
      {computed?.warnings.map((w, i) => (
        <div
          key={`w-${i}`}
          className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
          style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)', color: '#F59E0B' }}
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{w}</span>
        </div>
      ))}

      <p className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
        Saved automatically as the default for 1-click <strong>Order</strong> execution on the position toolbar and right-click menu.
      </p>
    </div>
  );
};
