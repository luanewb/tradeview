import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  KeyRound,
  Trash2,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  getSlWorkingType,
  getTpWorkingType,
  resolveBinanceTradingSymbol,
} from '../../services/binanceTrade';
import {
  isBinanceSourceSymbol,
  resolveMt5TradingSymbol,
  resolveOrderSettingsForBroker,
} from '../../services/mt5Trade';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  AutoTradeDirection,
  AutoTradeSizingMode,
  AutoTradeTiming,
  BinanceMarginType,
  BinanceMarketType,
  IndicatorConfig,
  Interval,
  TradingBroker,
} from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';
import { formatAlertInterval } from '../../utils/alerts';
import {
  cloneIndicatorSnapshot,
  getIndicatorDisplayTitle,
  isStrategyIndicator,
} from '../../utils/indicatorAlerts';
import { formatCurrency, formatPrice } from '../../utils/indicators';

const SIZING_MODES: { id: AutoTradeSizingMode; label: string }[] = [
  { id: 'margin_usd', label: 'Margin $' },
  { id: 'balance_pct', label: '% Balance' },
  { id: 'quantity', label: 'Fixed Qty' },
];

const MT5_SIZING_MODES: { id: AutoTradeSizingMode; label: string }[] = [
  { id: 'quantity', label: 'Fixed Lot' },
  { id: 'risk_usd', label: 'Risk $' },
  { id: 'margin_usd', label: 'Margin $' },
  { id: 'balance_pct', label: '% Free' },
];

const DIRECTIONS: { id: AutoTradeDirection; label: string }[] = [
  { id: 'both', label: 'Both' },
  { id: 'long_only', label: 'Long Only' },
  { id: 'short_only', label: 'Short Only' },
];

const SNAPSHOT_VALUE = '__editing_snapshot__';

const AutoTradeModalInner: React.FC = () => {
  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const {
    autoTradeModalOpen,
    autoTradeModalDefaults,
    editingAutoTradeBotId,
    closeAutoTradeModal,
    autoTradeBots,
    addAutoTradeBot,
    updateAutoTradeBot,
    deleteAutoTradeBot,
    panes,
    activePaneId,
    tickers,
    balance,
    positionOrderSettings,
    binanceConfig,
    binanceAccount,
    loadBinanceConfig,
    mt5TradingEnabled,
    mt5Account,
    refreshMt5Account,
    setApiSettingsModalOpen,
    telegramConfig,
  } = useTradeStore(
    useShallow((s) => ({
      autoTradeModalOpen: s.autoTradeModalOpen,
      autoTradeModalDefaults: s.autoTradeModalDefaults,
      editingAutoTradeBotId: s.editingAutoTradeBotId,
      closeAutoTradeModal: s.closeAutoTradeModal,
      autoTradeBots: s.autoTradeBots,
      addAutoTradeBot: s.addAutoTradeBot,
      updateAutoTradeBot: s.updateAutoTradeBot,
      deleteAutoTradeBot: s.deleteAutoTradeBot,
      panes: s.panes,
      activePaneId: s.activePaneId,
      tickers: s.tickers,
      balance: s.balance,
      positionOrderSettings: s.positionOrderSettings,
      binanceConfig: s.binanceConfig,
      binanceAccount: s.binanceAccount,
      loadBinanceConfig: s.loadBinanceConfig,
      mt5TradingEnabled: s.mt5TradingEnabled,
      mt5Account: s.mt5Account,
      refreshMt5Account: s.refreshMt5Account,
      setApiSettingsModalOpen: s.setApiSettingsModalOpen,
      telegramConfig: s.telegramConfig,
    }))
  );

  const editingBot = editingAutoTradeBotId
    ? autoTradeBots.find((b) => b.id === editingAutoTradeBotId) ?? null
    : null;
  const isEditMode = Boolean(editingBot);

  const sourcePane =
    panes.find((p) => p.id === (autoTradeModalDefaults?.sourcePaneId ?? activePaneId)) ?? panes[0];

  const availableStrategies = useMemo(() => {
    const matchedPane =
      panes.find((p) => p.id === (autoTradeModalDefaults?.sourcePaneId ?? activePaneId)) ??
      (editingBot ? panes.find((p) => p.symbol === editingBot.symbol) : undefined) ??
      panes[0];
    return (matchedPane?.indicators ?? []).filter((ind) => isStrategyIndicator(ind));
  }, [panes, autoTradeModalDefaults?.sourcePaneId, activePaneId, editingBot]);

  const [symbol, setSymbol] = useState(sourcePane.symbol);
  const [interval, setInterval] = useState<Interval>(sourcePane.interval);
  const [selectedIndVal, setSelectedIndVal] = useState<string>('');
  const [name, setName] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [broker, setBroker] = useState<TradingBroker>('paper');
  const [marketType, setMarketType] = useState<BinanceMarketType>('futures');
  const [direction, setDirection] = useState<AutoTradeDirection>('both');
  const [sizingMode, setSizingMode] = useState<AutoTradeSizingMode>('margin_usd');
  const [marginUsd, setMarginUsd] = useState(50);
  const [balancePct, setBalancePct] = useState(10);
  const [quantity, setQuantity] = useState(0.01);
  const [riskUsd, setRiskUsd] = useState(25);
  const [leverage, setLeverage] = useState(10);
  const [marginType, setMarginType] = useState<BinanceMarginType>('ISOLATED');
  const [timing, setTiming] = useState<AutoTradeTiming>('on_bar_close');
  const [useTpPct, setUseTpPct] = useState(false);
  const [tpPct, setTpPct] = useState(5);
  const [useSlPct, setUseSlPct] = useState(false);
  const [slPct, setSlPct] = useState(3);
  const [notifyToast, setNotifyToast] = useState(true);
  const [notifySound, setNotifySound] = useState(true);
  const [notifyTelegram, setNotifyTelegram] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!autoTradeModalOpen) return;
    setFormError(null);
    if (isAdmin && !binanceConfig) {
      void loadBinanceConfig();
    }
    if (isAdmin && mt5TradingEnabled && !mt5Account) {
      void refreshMt5Account();
    }

    if (editingBot) {
      setSymbol(editingBot.symbol);
      setInterval(editingBot.interval);
      const foundOnPane = availableStrategies.find((i) => i.id === editingBot.indicatorId);
      setSelectedIndVal(foundOnPane ? foundOnPane.id : SNAPSHOT_VALUE);
      setName(editingBot.name);
      setEnabled(editingBot.enabled);
      setBroker(isAdmin ? editingBot.broker : 'paper');
      setMarketType(editingBot.marketType);
      setDirection(editingBot.direction);
      setSizingMode(editingBot.sizingMode);
      setMarginUsd(editingBot.marginUsd);
      setBalancePct(editingBot.balancePct);
      setQuantity(editingBot.quantity);
      setRiskUsd(editingBot.riskUsd ?? 25);
      setLeverage(editingBot.leverage);
      setMarginType(editingBot.marginType);
      setTiming(editingBot.timing);
      setUseTpPct(editingBot.useTpPct);
      setTpPct(editingBot.tpPct);
      setUseSlPct(editingBot.useSlPct);
      setSlPct(editingBot.slPct);
      setNotifyToast(editingBot.notifyToast);
      setNotifySound(editingBot.notifySound);
      setNotifyTelegram(editingBot.notifyTelegram);
      return;
    }

    // Create mode
    const nextSym = autoTradeModalDefaults?.symbol ?? sourcePane.symbol;
    const nextTf = autoTradeModalDefaults?.interval ?? sourcePane.interval;
    const targetIndId = autoTradeModalDefaults?.sourceIndicatorId;
    const matchedInd =
      (targetIndId ? availableStrategies.find((i) => i.id === targetIndId) : undefined) ??
      availableStrategies[0] ??
      null;

    setSymbol(nextSym);
    setInterval(nextTf);
    setSelectedIndVal(matchedInd?.id ?? '');
    const title = matchedInd ? getIndicatorDisplayTitle(matchedInd) : 'Strategy';
    setName(`${title} · ${nextSym} ${formatAlertInterval(nextTf)}`);
    setEnabled(true);
    const mt5SymCheckInit = resolveMt5TradingSymbol(nextSym);
    const suggestedBroker: TradingBroker = !isAdmin
      ? 'paper'
      : mt5TradingEnabled && mt5SymCheckInit.supported
      ? 'mt5'
      : isBinanceSourceSymbol(nextSym) && positionOrderSettings.broker !== 'paper'
      ? 'binance'
      : positionOrderSettings.broker;
    const brokerOrderSettings = resolveOrderSettingsForBroker(
      positionOrderSettings,
      suggestedBroker
    );
    setBroker(suggestedBroker);
    setMarketType(brokerOrderSettings.marketType);
    setDirection('both');
    setSizingMode(suggestedBroker === 'mt5' ? 'quantity' : 'margin_usd');
    setMarginUsd(brokerOrderSettings.marginUsd || 50);
    setBalancePct(10);
    setQuantity(brokerOrderSettings.quantity || 0.01);
    setRiskUsd(brokerOrderSettings.riskUsd || 25);
    setLeverage(brokerOrderSettings.leverage || 10);
    setMarginType(brokerOrderSettings.marginType || 'ISOLATED');
    setTiming('on_bar_close');
    setUseTpPct(false);
    setTpPct(5);
    setUseSlPct(false);
    setSlPct(3);
    setNotifyToast(true);
    setNotifySound(true);
    setNotifyTelegram(Boolean(telegramConfig.botToken.trim() && telegramConfig.chatId.trim()));
  }, [
    autoTradeModalOpen,
    editingBot?.id,
    autoTradeModalDefaults?.symbol,
    autoTradeModalDefaults?.interval,
    autoTradeModalDefaults?.sourceIndicatorId,
    isAdmin,
  ]);

  if (!autoTradeModalOpen) return null;

  const effectiveBroker: TradingBroker = isAdmin ? broker : 'paper';
  const resolvedIndicator: IndicatorConfig | null =
    selectedIndVal === SNAPSHOT_VALUE && editingBot
      ? editingBot.indicatorSnapshot
      : availableStrategies.find((i) => i.id === selectedIndVal) ??
        (editingBot ? editingBot.indicatorSnapshot : null);

  const livePrice = tickers[symbol]?.price ?? 0;
  const effectiveLeverage =
    effectiveBroker === 'binance' && marketType === 'futures'
      ? Math.max(1, Math.min(125, Math.round(leverage || 1)))
      : 1;
  const availableBal =
    effectiveBroker === 'binance' ? binanceAccount?.availableBalance ?? 0 : balance;
  const estNotional =
    sizingMode === 'margin_usd'
      ? Math.max(0, marginUsd) * effectiveLeverage
      : sizingMode === 'balance_pct'
      ? Math.max(0, availableBal) * (Math.max(0, balancePct) / 100) * effectiveLeverage
      : Math.max(0, quantity) * livePrice;
  const estQty = livePrice > 0 ? estNotional / livePrice : 0;

  const binanceSymCheck = resolveBinanceTradingSymbol(symbol);
  const mt5SymCheck = resolveMt5TradingSymbol(symbol);
  const isBinanceMainnet = effectiveBroker === 'binance' && binanceConfig?.mode === 'mainnet';
  const isBinanceUnconfigured = effectiveBroker === 'binance' && !binanceConfig?.configured;
  const isMt5Real = effectiveBroker === 'mt5' && mt5Account?.tradeMode === 'real';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!resolvedIndicator) {
      setFormError('No strategy selected on this chart.');
      return;
    }
    if (effectiveBroker === 'mt5') {
      if (!mt5TradingEnabled) {
        setFormError('Enable MT5 order execution in API Settings first.');
        return;
      }
      if (!mt5SymCheck.supported) {
        setFormError(mt5SymCheck.reason);
        return;
      }
      if (sizingMode === 'risk_usd' && (!useSlPct || slPct <= 0)) {
        setFormError('Risk $ sizing on MT5 requires enabling Stop Loss % (> 0).');
        return;
      }
    }
    if (effectiveBroker === 'binance') {
      if (!binanceSymCheck.supported) {
        setFormError(binanceSymCheck.reason);
        return;
      }
      if (isBinanceUnconfigured && enabled) {
        setFormError('Connect your Binance API key first, or switch to Paper Trading.');
        return;
      }
    }
    if (sizingMode === 'risk_usd' && (!Number.isFinite(riskUsd) || riskUsd <= 0)) {
      setFormError('Risk $ must be greater than 0.');
      return;
    }
    if (sizingMode === 'margin_usd' && (!Number.isFinite(marginUsd) || marginUsd <= 0)) {
      setFormError('Margin $ must be greater than 0.');
      return;
    }
    if (sizingMode === 'balance_pct' && (!Number.isFinite(balancePct) || balancePct <= 0 || balancePct > 100)) {
      setFormError('% Balance must be between 0 and 100.');
      return;
    }
    if (sizingMode === 'quantity' && (!Number.isFinite(quantity) || quantity <= 0)) {
      setFormError('Fixed Qty must be greater than 0.');
      return;
    }

    const indTitle = getIndicatorDisplayTitle(resolvedIndicator);
    const cleanName =
      name.trim() || `${indTitle} · ${symbol} ${formatAlertInterval(interval)}`;

    const payload = {
      name: cleanName,
      symbol,
      interval,
      enabled,
      indicatorId: editingBot && selectedIndVal === SNAPSHOT_VALUE ? editingBot.indicatorId : resolvedIndicator.id,
      indicatorTitle: indTitle,
      indicatorSnapshot: cloneIndicatorSnapshot(resolvedIndicator),
      broker: effectiveBroker,
      marketType,
      direction: effectiveBroker === 'binance' && marketType === 'spot' ? ('long_only' as AutoTradeDirection) : direction,
      sizingMode,
      marginUsd: Math.max(0, Number(marginUsd) || 0),
      balancePct: Math.max(0, Math.min(100, Number(balancePct) || 0)),
      quantity: Math.max(0, Number(quantity) || 0),
      riskUsd: Math.max(0, Number(riskUsd) || 25),
      leverage: Math.max(1, Math.min(125, Math.round(Number(leverage) || 1))),
      marginType,
      workingType: getSlWorkingType(positionOrderSettings),
      tpWorkingType: getTpWorkingType(positionOrderSettings),
      slWorkingType: getSlWorkingType(positionOrderSettings),
      timing,
      useTpPct,
      tpPct: Math.max(0.1, Number(tpPct) || 5),
      useSlPct,
      slPct: Math.max(0.1, Number(slPct) || 3),
      notifyToast,
      notifySound,
      notifyTelegram,
    };

    if (isEditMode && editingBot) {
      updateAutoTradeBot(editingBot.id, payload);
    } else {
      addAutoTradeBot(payload);
    }
    closeAutoTradeModal();
  };

  const handleDelete = () => {
    if (!editingBot) return;
    deleteAutoTradeBot(editingBot.id);
    closeAutoTradeModal();
  };

  const sizingValue =
    sizingMode === 'risk_usd'
      ? riskUsd
      : sizingMode === 'margin_usd'
      ? marginUsd
      : sizingMode === 'balance_pct'
      ? balancePct
      : quantity;

  const sizingPresets =
    sizingMode === 'risk_usd'
      ? [10, 25, 50, 100]
      : sizingMode === 'margin_usd'
      ? [25, 50, 100, 250]
      : sizingMode === 'balance_pct'
      ? [5, 10, 25, 50]
      : [];

  const updateSizingValue = (val: number) => {
    const safe = Number.isFinite(val) && val >= 0 ? val : 0;
    if (sizingMode === 'risk_usd') setRiskUsd(safe);
    else if (sizingMode === 'margin_usd') setMarginUsd(safe);
    else if (sizingMode === 'balance_pct') setBalancePct(Math.min(100, safe));
    else setQuantity(safe);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={closeAutoTradeModal}
    >
      <form
        onSubmit={handleSubmit}
        className="tv-modal-enter flex max-h-[90vh] w-[94vw] max-w-[490px] flex-col overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="auto-trade-modal"
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Bot size={18} className="shrink-0" style={{ color: '#089981' }} />
            <span
              className="truncate text-[14.5px] font-semibold"
              style={{ color: 'var(--tv-text-bright)' }}
            >
              {isEditMode ? 'Edit Auto-Trade Bot' : 'Auto-Trade Strategy'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-secondary)',
                border: '1px solid var(--tv-border)',
              }}
            >
              {symbol}, {formatAlertInterval(interval)}
            </span>
            <button type="button" className="tv-btn h-7 w-7" onClick={closeAutoTradeModal}>
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5 text-[12.5px]">
          {/* Strategy selector */}
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Strategy
            </span>
            <select
              value={selectedIndVal}
              onChange={(e) => {
                setSelectedIndVal(e.target.value);
                const nextInd = availableStrategies.find((i) => i.id === e.target.value);
                if (nextInd && !isEditMode) {
                  setName(
                    `${getIndicatorDisplayTitle(nextInd)} · ${symbol} ${formatAlertInterval(interval)}`
                  );
                }
              }}
              className="h-[32px] rounded px-2.5 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
            >
              {isEditMode && editingBot && !availableStrategies.some((s) => s.id === editingBot.indicatorId) && (
                <option value={SNAPSHOT_VALUE}>
                  {editingBot.indicatorTitle} (Saved snapshot)
                </option>
              )}
              {availableStrategies.map((st) => (
                <option key={st.id} value={st.id}>
                  {getIndicatorDisplayTitle(st)}
                </option>
              ))}
            </select>
          </label>

          {/* Bot Name */}
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Bot Name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. BB Breakout BTC 1D"
              className="h-[32px] rounded px-2.5 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
            />
          </label>

          {/* Execution Broker */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Execution Broker
              </span>
              {isAdmin && effectiveBroker === 'binance' && (
                <button
                  type="button"
                  onClick={() => setApiSettingsModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: binanceConfig?.configured ? '#089981' : '#F59E0B',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                >
                  {binanceConfig?.configured ? <CheckCircle2 size={11} /> : <KeyRound size={11} />}
                  {binanceConfig?.configured
                    ? binanceConfig.mode === 'mainnet'
                      ? 'LIVE API'
                      : 'Testnet API'
                    : 'Connect API'}
                </button>
              )}
            </div>
            {isAdmin ? (
              <div
                className="grid grid-cols-3 gap-1 rounded p-0.5 text-[12px] font-medium"
                style={{ backgroundColor: 'var(--tv-bg-panel)' }}
              >
                {(['paper', 'binance', 'mt5'] as TradingBroker[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      setBroker(b);
                      if (b === 'mt5' && sizingMode !== 'quantity' && sizingMode !== 'risk_usd' && sizingMode !== 'margin_usd' && sizingMode !== 'balance_pct') {
                        setSizingMode('quantity');
                      }
                      if (b !== 'mt5' && sizingMode === 'risk_usd') {
                        setSizingMode('margin_usd');
                      }
                    }}
                    className="rounded py-1.5 transition-colors"
                    style={{
                      backgroundColor:
                        effectiveBroker === b
                          ? b === 'binance'
                            ? '#089981'
                            : b === 'mt5'
                            ? '#0EA5E9'
                            : 'var(--tv-accent)'
                          : 'transparent',
                      color: effectiveBroker === b ? '#FFFFFF' : 'var(--tv-text-secondary)',
                    }}
                  >
                    {b === 'binance' ? 'Binance' : b === 'mt5' ? 'MT5' : 'Paper'}
                  </button>
                ))}
              </div>
            ) : (
              <div
                className="flex h-[32px] items-center justify-between rounded px-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                <span>Paper Trading (Simulation)</span>
                <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  {formatCurrency(balance)}
                </span>
              </div>
            )}
          </div>

          {isBinanceMainnet && (
            <div
              className="flex items-start gap-2 rounded px-2.5 py-2 text-[11.5px]"
              style={{
                backgroundColor: 'rgba(242, 54, 69, 0.14)',
                color: 'var(--tv-down)',
                border: '1px solid rgba(242, 54, 69, 0.35)',
              }}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                <strong>WARNING — LIVE MAINNET:</strong> Bot will place real orders on Binance using your real balance.
              </span>
            </div>
          )}

          {isMt5Real && (
            <div
              className="flex items-start gap-2 rounded px-2.5 py-2 text-[11.5px]"
              style={{
                backgroundColor: 'rgba(242, 54, 69, 0.14)',
                color: 'var(--tv-down)',
                border: '1px solid rgba(242, 54, 69, 0.35)',
              }}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                <strong>WARNING — MT5 REAL ACCOUNT:</strong> Bot will execute real trades on your MT5 terminal ({mt5Account?.server}).
              </span>
            </div>
          )}

          {effectiveBroker === 'mt5' && !mt5SymCheck.supported && (
            <div
              className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
              style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
            >
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{mt5SymCheck.reason}</span>
            </div>
          )}

          {effectiveBroker === 'binance' && !binanceSymCheck.supported && (
            <div
              className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
              style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
            >
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{binanceSymCheck.reason}</span>
            </div>
          )}

          {/* Market Type & Direction */}
          <div className="grid grid-cols-2 gap-2.5">
            {effectiveBroker === 'binance' ? (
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
                      onClick={() => {
                        setMarketType(m);
                        if (m === 'spot') setDirection('long_only');
                      }}
                      className="rounded py-1 capitalize"
                      style={{
                        backgroundColor: marketType === m ? 'var(--tv-bg-elevated)' : 'transparent',
                        color: marketType === m ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        border:
                          marketType === m
                            ? '1px solid var(--tv-border-strong)'
                            : '1px solid transparent',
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
                  {effectiveBroker === 'mt5' ? 'MT5 Free Margin' : 'Available Paper Balance'}
                </span>
                <div
                  className="flex h-[30px] items-center rounded px-2 text-[11.5px] tabular-nums"
                  style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-text-bright)' }}
                >
                  {formatCurrency(effectiveBroker === 'mt5' ? mt5Account?.freeMargin ?? 0 : balance)}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Direction
              </span>
              <div
                className="grid grid-cols-3 gap-0.5 rounded p-0.5 text-[10.5px] font-medium"
                style={{ backgroundColor: 'var(--tv-bg-panel)' }}
              >
                {DIRECTIONS.map((d) => {
                  const disabled =
                    effectiveBroker === 'binance' &&
                    marketType === 'spot' &&
                    d.id !== 'long_only';
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setDirection(d.id)}
                      className="rounded py-1 disabled:opacity-40"
                      style={{
                        backgroundColor: direction === d.id ? 'var(--tv-bg-elevated)' : 'transparent',
                        color: direction === d.id ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                        border:
                          direction === d.id
                            ? '1px solid var(--tv-border-strong)'
                            : '1px solid transparent',
                      }}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Position Sizing */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Position Size
            </span>
            <div
              className={`grid gap-0.5 rounded p-0.5 text-[11px] font-medium ${effectiveBroker === 'mt5' ? 'grid-cols-4' : 'grid-cols-3'}`}
              style={{ backgroundColor: 'var(--tv-bg-panel)' }}
            >
              {(effectiveBroker === 'mt5' ? MT5_SIZING_MODES : SIZING_MODES).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSizingMode(m.id)}
                  className="rounded py-1"
                  style={{
                    backgroundColor: sizingMode === m.id ? 'var(--tv-bg-elevated)' : 'transparent',
                    color: sizingMode === m.id ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                    border:
                      sizingMode === m.id
                        ? '1px solid var(--tv-border-strong)'
                        : '1px solid transparent',
                  }}
                >
                  {m.label}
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
                        color:
                          sizingValue === val ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                      }}
                    >
                      {sizingMode === 'balance_pct' ? `${val}%` : `$${val}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div
              className="flex items-center justify-between rounded px-2.5 py-1.5 text-[11px] tabular-nums"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-secondary)',
                border: '1px solid var(--tv-border)',
              }}
            >
              <span>
                Est. Notional:{' '}
                <strong style={{ color: 'var(--tv-text-bright)' }}>
                  {formatCurrency(estNotional)}
                </strong>
              </span>
              <span>
                Est. Qty:{' '}
                <strong style={{ color: 'var(--tv-text-bright)' }}>
                  {estQty > 0 ? estQty.toFixed(livePrice >= 1000 ? 4 : 2) : '—'}
                </strong>
                {livePrice > 0 ? ` @ ${formatPrice(livePrice, symbol)}` : ''}
              </span>
            </div>
          </div>

          {/* Futures Leverage & Margin */}
          {effectiveBroker === 'binance' && marketType === 'futures' && (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    Leverage
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={125}
                    value={leverage}
                    onChange={(e) =>
                      setLeverage(Math.max(1, Math.min(125, Math.round(Number(e.target.value) || 1))))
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
                    Margin Mode
                  </span>
                  <select
                    value={marginType}
                    onChange={(e) => setMarginType(e.target.value as BinanceMarginType)}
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
              </div>
              <div className="flex items-center gap-1">
                {[5, 10, 20, 50].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLeverage(lv)}
                    className="rounded px-2 py-0.5 text-[11px] font-medium tabular-nums hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      border: '1px solid var(--tv-border)',
                      color: leverage === lv ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                    }}
                  >
                    {lv}x
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Execution Timing */}
          <div className="flex flex-col gap-1">
            <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Execution Timing
            </span>
            <div
              className="grid grid-cols-2 gap-1 rounded p-0.5 text-[11.5px] font-medium"
              style={{ backgroundColor: 'var(--tv-bg-panel)' }}
            >
              <button
                type="button"
                onClick={() => setTiming('on_bar_close')}
                className="rounded py-1.5"
                style={{
                  backgroundColor: timing === 'on_bar_close' ? 'var(--tv-bg-elevated)' : 'transparent',
                  color: timing === 'on_bar_close' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                  border:
                    timing === 'on_bar_close'
                      ? '1px solid var(--tv-border-strong)'
                      : '1px solid transparent',
                }}
              >
                On Bar Close (Recommended)
              </button>
              <button
                type="button"
                onClick={() => setTiming('realtime')}
                className="rounded py-1.5"
                style={{
                  backgroundColor: timing === 'realtime' ? 'var(--tv-bg-elevated)' : 'transparent',
                  color: timing === 'realtime' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                  border:
                    timing === 'realtime'
                      ? '1px solid var(--tv-border-strong)'
                      : '1px solid transparent',
                }}
              >
                Realtime (Intrabar)
              </button>
            </div>
          </div>

          {/* Optional Protective TP / SL % */}
          <div className="grid grid-cols-2 gap-2.5">
            <div
              className="flex flex-col gap-1.5 rounded p-2"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                border: '1px solid var(--tv-border)',
              }}
            >
              <label className="flex cursor-pointer items-center gap-2 text-[11.5px]">
                <input
                  type="checkbox"
                  checked={useTpPct}
                  onChange={(e) => setUseTpPct(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#089981]"
                />
                <span style={{ color: 'var(--tv-up)' }}>Hard TP % (Optional)</span>
              </label>
              <input
                type="number"
                step="any"
                min="0.1"
                disabled={!useTpPct}
                value={tpPct}
                onChange={(e) => setTpPct(Number(e.target.value))}
                className="h-[28px] rounded px-2 text-[12px] tabular-nums outline-none disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
            </div>

            <div
              className="flex flex-col gap-1.5 rounded p-2"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                border: '1px solid var(--tv-border)',
              }}
            >
              <label className="flex cursor-pointer items-center gap-2 text-[11.5px]">
                <input
                  type="checkbox"
                  checked={useSlPct}
                  onChange={(e) => setUseSlPct(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#F23645]"
                />
                <span style={{ color: 'var(--tv-down)' }}>Hard SL % (Optional)</span>
              </label>
              <input
                type="number"
                step="any"
                min="0.1"
                disabled={!useSlPct}
                value={slPct}
                onChange={(e) => setSlPct(Number(e.target.value))}
                className="h-[28px] rounded px-2 text-[12px] tabular-nums outline-none disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
            </div>
          </div>

          {/* Notifications */}
          <div className="flex flex-wrap items-center gap-4 pt-0.5 text-[12px]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={notifyToast}
                onChange={(e) => setNotifyToast(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2962FF]"
              />
              <span>Toast</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={notifySound}
                onChange={(e) => setNotifySound(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2962FF]"
              />
              <span>Sound</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={notifyTelegram}
                onChange={(e) => setNotifyTelegram(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2962FF]"
              />
              <span>Telegram</span>
            </label>
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 font-medium">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#089981]"
              />
              <span style={{ color: enabled ? '#089981' : 'var(--tv-text-secondary)' }}>
                {enabled ? 'Enabled' : 'Paused'}
              </span>
            </label>
          </div>

          <p className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
            Bot only executes <strong>new signals</strong> arriving after start/resume (historical signals are ignored). Runs while this browser tab stays open; auto-pauses after 3 consecutive errors.
          </p>

          {formError && (
            <div
              className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
              style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
            >
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          {isEditMode ? (
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[12.5px] font-medium hover:bg-[var(--tv-down-bg)]"
              style={{ color: 'var(--tv-down)' }}
            >
              <Trash2 size={14} />
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeAutoTradeModal}
              className="rounded px-3.5 py-1.5 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-primary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded px-4 py-1.5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90"
              style={{
                backgroundColor: enabled ? '#089981' : 'var(--tv-accent)',
              }}
              data-testid="auto-trade-submit-btn"
            >
              {isEditMode ? 'Save Bot' : enabled ? 'Start Auto-Trade' : 'Save Paused'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export const AutoTradeModal: React.FC = () => {
  const open = useTradeStore((s) => s.autoTradeModalOpen);
  if (!open) return null;
  return <AutoTradeModalInner />;
};
