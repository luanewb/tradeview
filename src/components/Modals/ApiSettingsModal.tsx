import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  clearBinanceConfig,
  saveBinanceConfig,
  testBinanceConnection,
} from '../../services/binanceTrade';
import {
  ensureMt5CatalogLoaded,
  getTwelveDataApiKey,
  hasCustomTwelveDataKey,
  isMt5BridgeEnabled,
  setMt5BridgeEnabled,
  setTwelveDataApiKey,
  testMt5BridgeConnection,
  testTwelveDataConnection,
} from '../../services/marketData';
import { detectTelegramChatId, testTelegramConnection } from '../../services/notifications';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type { BinanceEnvMode, BinanceMarginType, BinanceMarketType } from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';

export const ApiSettingsModal: React.FC = () => {
  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const apiSettingsModalOpen = useTradeStore((s) => s.apiSettingsModalOpen);
  const setApiSettingsModalOpen = useTradeStore((s) => s.setApiSettingsModalOpen);
  const pushNotification = useTradeStore((s) => s.pushNotification);
  const telegramConfig = useTradeStore((s) => s.telegramConfig);
  const setTelegramConfig = useTradeStore((s) => s.setTelegramConfig);
  const binanceConfig = useTradeStore((s) => s.binanceConfig);
  const setBinanceConfig = useTradeStore((s) => s.setBinanceConfig);
  const loadBinanceConfig = useTradeStore((s) => s.loadBinanceConfig);
  const refreshBinanceAccount = useTradeStore((s) => s.refreshBinanceAccount);
  const positionOrderSettings = useTradeStore((s) => s.positionOrderSettings);
  const setPositionOrderSettings = useTradeStore((s) => s.setPositionOrderSettings);
  const mt5TradingEnabledStore = useTradeStore((s) => s.mt5TradingEnabled);
  const setMt5TradingEnabledStore = useTradeStore((s) => s.setMt5TradingEnabled);
  const refreshMt5Account = useTradeStore((s) => s.refreshMt5Account);

  // Binance Trading API form state
  const [bnMode, setBnMode] = useState<BinanceEnvMode>('testnet');
  const [bnMarket, setBnMarket] = useState<BinanceMarketType>('futures');
  const [bnApiKey, setBnApiKey] = useState('');
  const [bnApiSecret, setBnApiSecret] = useState('');
  const [showBnSecret, setShowBnSecret] = useState(false);
  const [bnLeverage, setBnLeverage] = useState(10);
  const [bnMarginType, setBnMarginType] = useState<BinanceMarginType>('ISOLATED');
  const [bnTesting, setBnTesting] = useState(false);
  const [bnSaving, setBnSaving] = useState(false);
  const [bnStatus, setBnStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const [tgToken, setTgToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [tgNotifyOrders, setTgNotifyOrders] = useState(telegramConfig.notifyOrders !== false);
  const [showTgToken, setShowTgToken] = useState(false);
  const [tgBusy, setTgBusy] = useState(false);
  const [tgStatus, setTgStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [usingCustom, setUsingCustom] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [mt5Enabled, setMt5Enabled] = useState(true);
  const [mt5TradeEnabled, setMt5TradeEnabled] = useState(true);
  const [mt5Testing, setMt5Testing] = useState(false);
  const [mt5Status, setMt5Status] = useState<{
    ok: boolean;
    message: string;
    tradeMode?: string | null;
    tradeAllowed?: boolean;
    login?: number | null;
  } | null>(null);

  const checkMt5 = async () => {
    setMt5Testing(true);
    try {
      const res = await testMt5BridgeConnection();
      if (res.ok) {
        const srv = res.server || 'MT5';
        const cnt = res.symbolCount ?? 0;
        const modeTxt = res.tradeMode ? ` • ${res.tradeMode.toUpperCase()}` : '';
        const loginTxt = res.login ? ` #${res.login}` : '';
        setMt5Status({
          ok: true,
          message: `Connected • ${srv}${loginTxt}${modeTxt} (${cnt} symbols)`,
          tradeMode: res.tradeMode,
          tradeAllowed: res.tradeAllowed,
          login: res.login,
        });
      } else {
        setMt5Status({
          ok: false,
          message: res.error || 'Offline',
        });
      }
    } finally {
      setMt5Testing(false);
    }
  };

  useEffect(() => {
    if (!apiSettingsModalOpen) return;
    setApiKey(isAdmin ? getTwelveDataApiKey() : '');
    setShowKey(false);
    setTesting(false);
    setTestResult(null);
    setUsingCustom(isAdmin ? hasCustomTwelveDataKey() : false);
    setMt5Enabled(isMt5BridgeEnabled());
    setMt5TradeEnabled(mt5TradingEnabledStore);
    setMt5Status(null);
    setTgToken(telegramConfig.botToken);
    setTgChatId(telegramConfig.chatId);
    setTgNotifyOrders(telegramConfig.notifyOrders !== false);
    setShowTgToken(false);
    setTgStatus(null);
    setBnApiKey('');
    setBnApiSecret('');
    setShowBnSecret(false);
    setBnStatus(null);
    if (isAdmin) {
      void loadBinanceConfig().then((cfg) => {
        if (cfg) {
          setBnMode(cfg.mode);
          setBnMarket(cfg.marketType);
          setBnLeverage(cfg.defaultLeverage);
          setBnMarginType(cfg.marginType);
        } else {
          setBnMarket(positionOrderSettings.marketType);
          setBnLeverage(positionOrderSettings.leverage);
          setBnMarginType(positionOrderSettings.marginType);
        }
      });
      void checkMt5();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiSettingsModalOpen, telegramConfig.botToken, telegramConfig.chatId, telegramConfig.notifyOrders, isAdmin]);

  if (!apiSettingsModalOpen) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testTwelveDataConnection(apiKey);
      if (res.ok) {
        setTestResult({
          ok: true,
          message:
            res.price !== undefined
              ? `Connected! XAU/USD latest close: ${res.price.toFixed(2)}`
              : 'Connected to Twelve Data successfully!',
        });
      } else {
        setTestResult({
          ok: false,
          message: res.error || 'Connection failed.',
        });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleBinanceTest = async () => {
    setBnTesting(true);
    setBnStatus(null);
    try {
      const res = await testBinanceConnection({
        apiKey: bnApiKey.trim() || undefined,
        apiSecret: bnApiSecret.trim() || undefined,
        mode: bnMode,
        marketType: bnMarket,
      });
      if (res.ok) {
        const modeTxt = res.mode === 'mainnet' ? 'LIVE' : 'TESTNET';
        const mktTxt = res.marketType === 'futures' ? 'Futures' : 'Spot';
        const posMode =
          res.marketType === 'futures'
            ? res.dualSidePosition
              ? ' • Hedge'
              : ' • One-Way'
            : '';
        setBnStatus({
          ok: true,
          message: `Connected • ${mktTxt} ${modeTxt}${posMode} • Avail $${(res.availableBalance ?? 0).toFixed(2)}`,
        });
      } else {
        setBnStatus({ ok: false, message: res.error || 'Binance connection failed.' });
      }
    } catch (err) {
      setBnStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Binance connection failed.',
      });
    } finally {
      setBnTesting(false);
    }
  };

  const handleBinanceClear = async () => {
    try {
      const cleared = await clearBinanceConfig();
      setBinanceConfig(cleared);
      setBnApiKey('');
      setBnApiSecret('');
      setBnStatus({ ok: false, message: 'Binance API keys cleared.' });
      void refreshBinanceAccount();
    } catch (err) {
      setBnStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to clear Binance keys.',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdmin) {
      setBnSaving(true);
      try {
        const nextBn = await saveBinanceConfig({
          apiKey: bnApiKey.trim() || undefined,
          apiSecret: bnApiSecret.trim() || undefined,
          mode: bnMode,
          marketType: bnMarket,
          defaultLeverage: Math.max(1, Math.min(125, Math.round(bnLeverage || 10))),
          marginType: bnMarginType,
        });
        setBinanceConfig(nextBn);
        setPositionOrderSettings({
          marketType: bnMarket,
          leverage: Math.max(1, Math.min(125, Math.round(bnLeverage || 10))),
          marginType: bnMarginType,
        });
        if (nextBn.configured) {
          void refreshBinanceAccount();
        }
      } catch (err) {
        pushNotification(
          'Binance config save failed',
          err instanceof Error ? err.message : 'Unknown error',
          'info'
        );
      } finally {
        setBnSaving(false);
      }

      setMt5BridgeEnabled(mt5Enabled);
      setMt5TradingEnabledStore(mt5Enabled && mt5TradeEnabled);
      if (mt5Enabled) {
        void ensureMt5CatalogLoaded(true);
        if (mt5TradeEnabled) {
          void refreshMt5Account({ force: true });
        }
      }
      setTwelveDataApiKey(apiKey);
    }
    setTelegramConfig({
      botToken: tgToken.trim(),
      chatId: tgChatId.trim(),
      enabled: Boolean(tgToken.trim() && tgChatId.trim()),
      notifyOrders: tgNotifyOrders,
    });
    const trimmed = apiKey.trim();
    if (isAdmin) {
      pushNotification(
        'API Settings updated',
        trimmed
          ? 'Saved Binance, MT5, Twelve Data & Telegram preferences.'
          : `Saved API settings (${bnMarket} ${bnMode}).`,
        'info'
      );
    } else {
      pushNotification(
        'Telegram Settings updated',
        'Saved Telegram bot alert settings.',
        'info'
      );
    }
    setApiSettingsModalOpen(false);
  };

  const handleClear = () => {
    setApiKey('');
    setTwelveDataApiKey('');
    setUsingCustom(false);
    setTestResult(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setApiSettingsModalOpen(false)}
    >
      <form
        onSubmit={(e) => void handleSave(e)}
        className="tv-modal-enter w-[94vw] max-w-[500px] overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="api-settings-modal"
      >
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex items-center gap-2">
            {isAdmin ? (
              <KeyRound size={17} style={{ color: 'var(--tv-accent)' }} />
            ) : (
              <Send size={17} style={{ color: '#26A5E4' }} />
            )}
            <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
              {isAdmin ? 'Data Feed API Keys' : 'Telegram Bot Alerts'}
            </span>
          </div>
          <button
            type="button"
            className="tv-btn h-7 w-7"
            onClick={() => setApiSettingsModalOpen(false)}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[74vh] space-y-4 overflow-y-auto px-5 py-4">
          {isAdmin && (
          <>
          {/* Binance Trading API Section */}
          <div
            className="space-y-2.5 rounded-lg p-3"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              border: '1px solid var(--tv-border-strong)',
            }}
            data-testid="binance-api-section"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: binanceConfig?.configured
                      ? binanceConfig.mode === 'mainnet'
                        ? '#089981'
                        : '#F59E0B'
                      : '#787B86',
                  }}
                />
                <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                  Binance Trading API
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {binanceConfig?.configured && (
                  <button
                    type="button"
                    onClick={() => void handleBinanceClear()}
                    className="flex h-[26px] items-center gap-1 rounded px-2 text-[11px] font-medium hover:bg-[var(--tv-down-bg)]"
                    style={{
                      border: '1px solid var(--tv-border-strong)',
                      color: 'var(--tv-down)',
                    }}
                    title="Clear saved Binance API keys"
                  >
                    <Trash2 size={11} />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleBinanceTest()}
                  disabled={bnTesting || (!binanceConfig?.configured && (!bnApiKey.trim() || !bnApiSecret.trim()))}
                  className="flex h-[26px] shrink-0 items-center gap-1 rounded px-2.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
                  style={{
                    border: '1px solid var(--tv-border-strong)',
                    color: 'var(--tv-text-bright)',
                  }}
                  data-testid="binance-test-btn"
                >
                  {bnTesting && <Loader2 size={12} className="animate-spin" />}
                  Test
                </button>
              </div>
            </div>

            {/* Mode & Market toggles */}
            <div className="grid grid-cols-2 gap-2">
              <div
                className="grid grid-cols-2 gap-0.5 rounded p-0.5 text-[11.5px] font-medium"
                style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
              >
                <button
                  type="button"
                  className="rounded py-1 transition-colors"
                  style={{
                    backgroundColor: bnMode === 'testnet' ? '#F59E0B' : 'transparent',
                    color: bnMode === 'testnet' ? '#131722' : 'var(--tv-text-secondary)',
                  }}
                  onClick={() => {
                    setBnMode('testnet');
                    setBnStatus(null);
                  }}
                >
                  Testnet
                </button>
                <button
                  type="button"
                  className="rounded py-1 transition-colors"
                  style={{
                    backgroundColor: bnMode === 'mainnet' ? '#F23645' : 'transparent',
                    color: bnMode === 'mainnet' ? '#FFFFFF' : 'var(--tv-text-secondary)',
                  }}
                  onClick={() => {
                    setBnMode('mainnet');
                    setBnStatus(null);
                  }}
                >
                  Mainnet
                </button>
              </div>

              <div
                className="grid grid-cols-2 gap-0.5 rounded p-0.5 text-[11.5px] font-medium"
                style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
              >
                <button
                  type="button"
                  className="rounded py-1 transition-colors"
                  style={{
                    backgroundColor: bnMarket === 'futures' ? '#2962FF' : 'transparent',
                    color: bnMarket === 'futures' ? '#FFFFFF' : 'var(--tv-text-secondary)',
                  }}
                  onClick={() => {
                    setBnMarket('futures');
                    setBnStatus(null);
                  }}
                >
                  Futures
                </button>
                <button
                  type="button"
                  className="rounded py-1 transition-colors"
                  style={{
                    backgroundColor: bnMarket === 'spot' ? '#2962FF' : 'transparent',
                    color: bnMarket === 'spot' ? '#FFFFFF' : 'var(--tv-text-secondary)',
                  }}
                  onClick={() => {
                    setBnMarket('spot');
                    setBnStatus(null);
                  }}
                >
                  Spot
                </button>
              </div>
            </div>

            {bnMode === 'mainnet' && (
              <div
                className="flex items-start gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
                style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  <strong>Mainnet (Live):</strong> Orders execute with real funds. Only enable Spot/Futures Trading permission and restrict IP if possible.
                </span>
              </div>
            )}

            <input
              type="text"
              value={bnApiKey}
              onChange={(e) => {
                setBnApiKey(e.target.value);
                setBnStatus(null);
              }}
              placeholder={
                binanceConfig?.configured
                  ? `Saved: ${binanceConfig.apiKeyMasked} (leave blank to keep)`
                  : 'Paste Binance API Key...'
              }
              className="h-[32px] w-full rounded px-2.5 text-[12px] outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
              data-testid="binance-api-key-input"
            />

            <div className="relative">
              <input
                type={showBnSecret ? 'text' : 'password'}
                value={bnApiSecret}
                onChange={(e) => {
                  setBnApiSecret(e.target.value);
                  setBnStatus(null);
                }}
                placeholder={
                  binanceConfig?.configured
                    ? 'Secret saved locally (leave blank to keep)'
                    : 'Paste Binance API Secret...'
                }
                className="h-[32px] w-full rounded pl-2.5 pr-8 text-[12px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
                data-testid="binance-api-secret-input"
              />
              <button
                type="button"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-secondary)' }}
                onClick={() => setShowBnSecret((v) => !v)}
              >
                {showBnSecret ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>

            {bnMarket === 'futures' && (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <label className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  <span>Leverage</span>
                  <input
                    type="number"
                    min={1}
                    max={125}
                    value={bnLeverage}
                    onChange={(e) => setBnLeverage(Math.max(1, Math.min(125, Number(e.target.value) || 1)))}
                    className="h-[28px] w-[66px] rounded px-2 text-right text-[12px] tabular-nums outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-elevated)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  <span>Margin</span>
                  <select
                    value={bnMarginType}
                    onChange={(e) => setBnMarginType(e.target.value as BinanceMarginType)}
                    className="h-[28px] rounded px-2 text-[11.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-elevated)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    <option value="ISOLATED">Isolated</option>
                    <option value="CROSSED">Cross</option>
                  </select>
                </label>
              </div>
            )}

            {bnStatus && (
              <div
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
                style={{
                  backgroundColor: bnStatus.ok ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                  color: bnStatus.ok ? 'var(--tv-up)' : 'var(--tv-down)',
                }}
                data-testid="binance-status-badge"
              >
                {bnStatus.ok ? (
                  <CheckCircle2 size={13} className="shrink-0" />
                ) : (
                  <XCircle size={13} className="shrink-0" />
                )}
                <span className="truncate">{bnStatus.message}</span>
              </div>
            )}

            <p className="text-[11px] leading-snug" style={{ color: 'var(--tv-text-muted)' }}>
              Stored locally in <code>data/binance-api.json</code> (gitignored). Secret is never sent back to the browser.
            </p>
          </div>

          {/* MT5 Local Bridge Section */}
          <div
            className="space-y-2.5 rounded-lg p-3"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              border: '1px solid var(--tv-border-strong)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                MT5 Local Bridge
              </span>
              <button
                type="button"
                className="flex h-[26px] shrink-0 items-center gap-1 rounded px-2.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
                style={{
                  border: '1px solid var(--tv-border-strong)',
                  color: 'var(--tv-text-bright)',
                }}
                onClick={() => void checkMt5()}
                disabled={mt5Testing}
                data-testid="mt5-test-btn"
              >
                {mt5Testing && <Loader2 size={12} className="animate-spin" />}
                Test
              </button>
            </div>

            {mt5Status && (
              <div
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-[12px]"
                style={{
                  backgroundColor: mt5Status.ok ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                  color: mt5Status.ok ? 'var(--tv-up)' : 'var(--tv-down)',
                }}
                data-testid="mt5-status-badge"
              >
                {mt5Status.ok ? (
                  <CheckCircle2 size={14} className="shrink-0" />
                ) : (
                  <XCircle size={14} className="shrink-0" />
                )}
                <span className="truncate">{mt5Status.message}</span>
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-2 pt-0.5 text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
              <input
                type="checkbox"
                checked={mt5Enabled}
                onChange={(e) => setMt5Enabled(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[var(--tv-accent)]"
                data-testid="mt5-enabled-checkbox"
              />
              <span>
                Use <strong style={{ color: 'var(--tv-text-bright)' }}>MT5 Local</strong> for Forex,
                Gold, Commodities &amp; Indices (tick volume + realtime WebSocket). Crypto stays on
                Binance.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2 text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
              <input
                type="checkbox"
                checked={mt5TradeEnabled}
                disabled={!mt5Enabled}
                onChange={(e) => setMt5TradeEnabled(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#0EA5E9]"
                data-testid="mt5-trading-enabled-checkbox"
              />
              <span>
                Allow <strong style={{ color: 'var(--tv-text-bright)' }}>MT5 Order Execution</strong>{' '}
                from Chart, Long/Short Position &amp; Auto-Trade (strict Limit direction; runs alongside Binance Live).
              </span>
            </label>

            {mt5Status?.ok && mt5Status.tradeAllowed === false && (
              <div
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-[11.5px]"
                style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)', color: '#F59E0B' }}
              >
                <AlertTriangle size={13} className="shrink-0" />
                <span>
                  MT5 <strong>Algo Trading</strong> is OFF. Turn it on in MetaTrader 5 terminal to allow sending orders.
                </span>
              </div>
            )}
          </div>

          <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--tv-text-secondary)' }}>
            Fallback when MT5 is offline: Spot{' '}
            <strong style={{ color: 'var(--tv-text-bright)' }}>XAUUSD</strong> uses{' '}
            <strong style={{ color: 'var(--tv-text-bright)' }}>Twelve Data</strong> for historical
            OHLC candles and{' '}
            <strong style={{ color: 'var(--tv-text-bright)' }}>FXCM RatesXML</strong> for live
            ticks.
          </p>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="twelvedata-api-key-input"
                className="text-[12.5px] font-medium"
                style={{ color: 'var(--tv-text-primary)' }}
              >
                Twelve Data API Key
              </label>
              <span className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                {usingCustom ? 'Stored in browser' : 'Using .env.local default'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  id="twelvedata-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="Paste Twelve Data API key..."
                  className="h-[36px] w-full rounded-md pl-3 pr-9 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-bright)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                  data-testid="twelvedata-api-key-input"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--tv-bg-hover)]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? 'Hide key' : 'Show key'}
                  aria-label={showKey ? 'Hide key' : 'Show key'}
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <button
                type="button"
                className="flex h-[36px] shrink-0 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
                style={{
                  border: '1px solid var(--tv-border-strong)',
                  color: 'var(--tv-text-bright)',
                }}
                onClick={() => void handleTest()}
                disabled={testing || !apiKey.trim()}
                data-testid="twelvedata-test-btn"
              >
                {testing && <Loader2 size={14} className="animate-spin" />}
                Test
              </button>
            </div>
          </div>

          {testResult && (
            <div
              className="flex items-start gap-2 rounded-md px-3 py-2 text-[12.5px]"
              style={{
                backgroundColor: testResult.ok ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                color: testResult.ok ? 'var(--tv-up)' : 'var(--tv-down)',
              }}
            >
              {testResult.ok ? (
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              ) : (
                <XCircle size={16} className="mt-0.5 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
          </>
          )}

          {/* Telegram Bot Alert Settings */}
          <div
            className="space-y-2.5 rounded-lg p-3"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              border: '1px solid var(--tv-border-strong)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                <Send size={14} style={{ color: '#26A5E4' }} />
                Telegram Bot Alerts
              </span>
              <button
                type="button"
                disabled={tgBusy || !tgToken.trim() || !tgChatId.trim()}
                onClick={() => {
                  setTgBusy(true);
                  setTgStatus(null);
                  void testTelegramConnection(tgToken, tgChatId)
                    .then((res) => {
                      if (res.ok) {
                        setTelegramConfig({
                          botToken: tgToken.trim(),
                          chatId: tgChatId.trim(),
                          enabled: true,
                          notifyOrders: tgNotifyOrders,
                        });
                        setTgStatus({
                          ok: true,
                          message: `Connected${res.botUsername ? ` • @${res.botUsername}` : ''}`,
                        });
                      } else {
                        setTgStatus({ ok: false, message: res.error || 'Test failed.' });
                      }
                    })
                    .finally(() => setTgBusy(false));
                }}
                className="flex h-[26px] shrink-0 items-center gap-1 rounded px-2.5 text-[11.5px] font-medium hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
                style={{
                  border: '1px solid var(--tv-border-strong)',
                  color: 'var(--tv-text-bright)',
                }}
              >
                {tgBusy && <Loader2 size={12} className="animate-spin" />}
                Test
              </button>
            </div>
            <div className="relative">
              <input
                type={showTgToken ? 'text' : 'password'}
                value={tgToken}
                onChange={(e) => {
                  setTgToken(e.target.value);
                  setTgStatus(null);
                }}
                placeholder="Bot Token (from @BotFather)"
                className="h-[32px] w-full rounded pl-2.5 pr-8 text-[12px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
              <button
                type="button"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-secondary)' }}
                onClick={() => setShowTgToken((v) => !v)}
              >
                {showTgToken ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={tgChatId}
                onChange={(e) => {
                  setTgChatId(e.target.value);
                  setTgStatus(null);
                }}
                placeholder="Chat ID (e.g. 123456789)"
                className="h-[32px] min-w-0 flex-1 rounded px-2.5 text-[12px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
              <button
                type="button"
                disabled={tgBusy || !tgToken.trim()}
                onClick={() => {
                  setTgBusy(true);
                  setTgStatus(null);
                  void detectTelegramChatId(tgToken)
                    .then((res) => {
                      if (res.ok && res.chatId) {
                        setTgChatId(res.chatId);
                        setTgStatus({
                          ok: true,
                          message: `Found ${res.chatTitle || res.chatId}`,
                        });
                      } else {
                        setTgStatus({ ok: false, message: res.error || 'No chat found.' });
                      }
                    })
                    .finally(() => setTgBusy(false));
                }}
                className="h-[32px] shrink-0 rounded px-2.5 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
                style={{
                  border: '1px solid var(--tv-border-strong)',
                  color: 'var(--tv-text-bright)',
                }}
              >
                Auto-detect
              </button>
            </div>
            <label
              className="flex cursor-pointer items-center gap-2 pt-0.5 text-[12px]"
              style={{ color: 'var(--tv-text-primary)' }}
            >
              <input
                type="checkbox"
                checked={tgNotifyOrders}
                onChange={(e) => setTgNotifyOrders(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2962FF]"
              />
              <span>Notify on Order Fill, TP &amp; SL</span>
            </label>
            {tgStatus && (
              <div
                className="flex items-center gap-1.5 rounded px-2 py-1 text-[11.5px]"
                style={{
                  backgroundColor: tgStatus.ok ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                  color: tgStatus.ok ? 'var(--tv-up)' : 'var(--tv-down)',
                }}
              >
                {tgStatus.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                <span className="truncate">{tgStatus.message}</span>
              </div>
            )}
          </div>
        </div>

        <div
          className="flex items-center justify-between px-5 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          {isAdmin ? (
            <button
              type="button"
              className="rounded px-2.5 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
              style={{ color: 'var(--tv-text-secondary)' }}
              onClick={handleClear}
            >
              Clear custom key
            </button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-md px-3.5 py-1.5 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{ border: '1px solid var(--tv-border-strong)' }}
              onClick={() => setApiSettingsModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={bnSaving}
              className="flex items-center gap-1.5 rounded-md px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              data-testid="twelvedata-save-btn"
            >
              {bnSaving && <Loader2 size={13} className="animate-spin" />}
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
