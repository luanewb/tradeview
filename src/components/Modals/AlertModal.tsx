import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolInfo } from '../../constants/markets';
import {
  detectTelegramChatId,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  testTelegramConnection,
  type BrowserNotificationPermission,
} from '../../services/notifications';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  AlertCondition,
  AlertNotificationsConfig,
  AlertSourceKind,
  AlertTriggerFrequency,
  IndicatorAlertMode,
  IndicatorConfig,
  Interval,
} from '../../types/trading';
import {
  ALERT_CONDITION_OPTIONS,
  ALERT_TRIGGER_OPTIONS,
  buildDefaultAlertMessage,
  formatAlertInterval,
} from '../../utils/alerts';
import { getSymbolCandles } from '../../utils/activeCandlesRegistry';
import {
  cloneIndicatorSnapshot,
  getIndicatorAlertOptions,
  getIndicatorDisplayTitle,
  isStrategyIndicator,
} from '../../utils/indicatorAlerts';
import { formatPrice, formatPricePlain } from '../../utils/indicators';
import { playChime } from '../../utils/sound';
import { AlertClockIcon } from '../icons/TvIcons';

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

const DEFAULT_STRATEGY_MSG =
  '{{strategy.order.signal}} @ {{strategy.order.price}} — {{strategy.order.comment}} ({{ticker}}, {{interval}})';

const PRICE_PLACEHOLDERS = ['{{ticker}}', '{{interval}}', '{{close}}', '{{time}}'];
const STRATEGY_PLACEHOLDERS = [
  '{{strategy.order.signal}}',
  '{{strategy.order.reason}}',
  '{{strategy.order.action}}',
  '{{strategy.order.contracts}}',
  '{{strategy.order.price}}',
  '{{strategy.order.comment}}',
  '{{ticker}}',
  '{{interval}}',
  '{{strategy.market_position}}',
];
const INDICATOR_PLACEHOLDERS = [
  '{{ticker}}',
  '{{interval}}',
  '{{close}}',
  '{{plot_0}}',
  '{{plot_1}}',
  '{{time}}',
];

const SNAPSHOT_SOURCE_VALUE = '__editing_snapshot__';
const PRICE_SOURCE_VALUE = '__price__';

const AlertModalInner: React.FC = () => {
  const {
    alertModalOpen,
    alertModalDefaultPrice,
    alertModalDefaults,
    editingAlertId,
    closeAlertModal,
    panes,
    activePaneId,
    alerts,
    telegramConfig,
    setTelegramConfig,
    setAlertNotificationDefaults,
    addAlert,
    updateAlert,
    deleteAlert,
    pushAlertPopup,
  } = useTradeStore(
    useShallow((s) => ({
      alertModalOpen: s.alertModalOpen,
      alertModalDefaultPrice: s.alertModalDefaultPrice,
      alertModalDefaults: s.alertModalDefaults,
      editingAlertId: s.editingAlertId,
      closeAlertModal: s.closeAlertModal,
      panes: s.panes,
      activePaneId: s.activePaneId,
      alerts: s.alerts,
      telegramConfig: s.telegramConfig,
      setTelegramConfig: s.setTelegramConfig,
      setAlertNotificationDefaults: s.setAlertNotificationDefaults,
      addAlert: s.addAlert,
      updateAlert: s.updateAlert,
      deleteAlert: s.deleteAlert,
      pushAlertPopup: s.pushAlertPopup,
    }))
  );

  const editingAlert = editingAlertId
    ? alerts.find((a) => a.id === editingAlertId) ?? null
    : null;
  const isEditMode = Boolean(editingAlert);

  const targetPane =
    panes.find((p) => p.id === (alertModalDefaults?.sourcePaneId ?? activePaneId)) ?? panes[0];
  const activeSymbol = targetPane.symbol;
  const activeInterval = targetPane.interval;

  const [tab, setTab] = useState<'settings' | 'notifications'>('settings');
  const [symbol, setSymbol] = useState(activeSymbol);
  const [interval, setInterval] = useState<Interval | undefined>(activeInterval);

  // Source selector: '__price__' | indicator.id | '__editing_snapshot__'
  const [sourceValue, setSourceValue] = useState<string>(PRICE_SOURCE_VALUE);
  // Indicator/Strategy event/plot selector:
  // 'strategy_order_fills' | 'strategy_all' | 'pine_alert_calls' | 'pattern_signal' | `ac:${idx}` | `plot:${key}`
  const [eventValue, setEventValue] = useState<string>('strategy_order_fills');

  // Comparison condition & RHS target (for price & plot comparisons)
  const [condition, setCondition] = useState<AlertCondition>('crossing_up');
  const [rhsKind, setRhsKind] = useState<'value' | 'price' | 'plot'>('value');
  const [rhsPlotChoice, setRhsPlotChoice] = useState<string>('');
  const [price, setPrice] = useState('');

  const [frequency, setFrequency] = useState<AlertTriggerFrequency>('once');
  const [openEnded, setOpenEnded] = useState(true);
  const [expirationInput, setExpirationInput] = useState(
    toLocalDateTimeInput(defaultExpirationMs())
  );
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(true);

  // Notifications config (per-alert)
  const [notifToast, setNotifToast] = useState(false);
  const [notifSound, setNotifSound] = useState(true);
  const [notifBrowser, setNotifBrowser] = useState(false);
  const [notifTelegram, setNotifTelegram] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<BrowserNotificationPermission>('default');

  // Telegram global config fields
  const [tgToken, setTgToken] = useState(telegramConfig.botToken);
  const [tgChatId, setTgChatId] = useState(telegramConfig.chatId);
  const [showTgToken, setShowTgToken] = useState(false);
  const [tgDetecting, setTgDetecting] = useState(false);
  const [tgTesting, setTgTesting] = useState(false);
  const [tgStatus, setTgStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const messageRef = useRef<HTMLTextAreaElement>(null);

  const livePrice = useTradeStore((s) => s.tickers[symbol]?.price ?? null);
  const symbolInfo = getSymbolInfo(symbol);

  const matchedSourcePane = useMemo(
    () =>
      panes.find((p) => p.id === (alertModalDefaults?.sourcePaneId ?? activePaneId)) ??
      panes.find((p) => p.symbol === symbol) ??
      panes[0],
    [panes, alertModalDefaults?.sourcePaneId, activePaneId, symbol]
  );

  const paneIndicators = useMemo(
    () => matchedSourcePane?.indicators ?? [],
    [matchedSourcePane]
  );

  const paneStrategies = useMemo(
    () => paneIndicators.filter((ind) => isStrategyIndicator(ind)),
    [paneIndicators]
  );
  const paneNonStratIndicators = useMemo(
    () => paneIndicators.filter((ind) => !isStrategyIndicator(ind)),
    [paneIndicators]
  );

  const candlesForSymbol = useMemo(() => {
    if (!alertModalOpen) return [];
    return getSymbolCandles(symbol, interval)?.candles ?? [];
  }, [alertModalOpen, symbol, interval]);

  // Overlay plots available when source is Price (so user can do "BTCUSDT Crossing Up EMA (21)")
  const overlayPlotChoices = useMemo(() => {
    const out: { value: string; ind: IndicatorConfig; plotKey: string; plotLabel: string; display: string; lastValue?: number }[] = [];
    const ctx = { paneId: matchedSourcePane?.id, symbol, interval };
    for (const ind of paneIndicators) {
      const opts = getIndicatorAlertOptions(ind, candlesForSymbol, ctx);
      if (!opts.isOverlay) continue;
      const title = getIndicatorDisplayTitle(ind);
      for (const pl of opts.plots) {
        out.push({
          value: `${ind.id}::${pl.key}`,
          ind,
          plotKey: pl.key,
          plotLabel: `${title} — ${pl.label}`,
          display: `${title}: ${pl.label}`,
          lastValue: pl.lastValue,
        });
      }
    }
    return out;
  }, [paneIndicators, candlesForSymbol, matchedSourcePane?.id, symbol, interval]);

  const selectedIndicator: IndicatorConfig | null = useMemo(() => {
    if (sourceValue === PRICE_SOURCE_VALUE) return null;
    if (sourceValue === SNAPSHOT_SOURCE_VALUE && editingAlert?.indicatorSnapshot) {
      return editingAlert.indicatorSnapshot;
    }
    return (
      paneIndicators.find((i) => i.id === sourceValue) ??
      (editingAlert?.indicatorSnapshot && editingAlert.indicatorId === sourceValue
        ? editingAlert.indicatorSnapshot
        : null)
    );
  }, [sourceValue, paneIndicators, editingAlert]);

  const selectedIndOptions = useMemo(() => {
    if (!selectedIndicator) return null;
    return getIndicatorAlertOptions(selectedIndicator, candlesForSymbol, {
      paneId: matchedSourcePane?.id,
      symbol,
      interval,
    });
  }, [selectedIndicator, candlesForSymbol, matchedSourcePane?.id, symbol, interval]);

  const isSourcePrice = sourceValue === PRICE_SOURCE_VALUE;
  const isSourceStrategy = Boolean(selectedIndicator && selectedIndOptions?.isStrategy);
  const isSourceIndicator = Boolean(selectedIndicator && !selectedIndOptions?.isStrategy);
  const isPlotComparison =
    !isSourcePrice && eventValue.startsWith('plot:');

  const currentPlotKey = isPlotComparison ? eventValue.slice(5) : '';
  const currentPlotMeta = selectedIndOptions?.plots.find((p) => p.key === currentPlotKey);

  // Determine default event choice when user switches to a different indicator/strategy
  const pickDefaultEventForIndicator = (
    ind: IndicatorConfig,
    cList: typeof candlesForSymbol,
    ctx?: { paneId?: string; symbol?: string; interval?: string }
  ) => {
    const opts = getIndicatorAlertOptions(ind, cList, ctx);
    if (opts.isStrategy) return 'strategy_order_fills';
    if (opts.isPattern) return 'pattern_signal';
    if (opts.alertConditions.length > 0) return `ac:${opts.alertConditions[0].index}`;
    if (opts.plots.length > 0) return `plot:${opts.plots[0].key}`;
    if (opts.hasAlertCalls || opts.isPine) return 'pine_alert_calls';
    return 'plot:main';
  };

  useEffect(() => {
    if (!alertModalOpen) return;

    setTab('settings');
    setBrowserPerm(getBrowserNotificationPermission());
    const tg = useTradeStore.getState().telegramConfig;
    setTgToken(tg.botToken);
    setTgChatId(tg.chatId);
    setShowTgToken(false);
    setTgStatus(null);
    setTgDetecting(false);
    setTgTesting(false);

    if (editingAlertId) {
      const target = useTradeStore.getState().alerts.find((a) => a.id === editingAlertId);
      if (target) {
        setSymbol(target.symbol);
        setInterval(target.interval);
        setCondition(target.condition);
        setPrice(target.price > 0 ? formatPricePlain(target.price, target.symbol) : '');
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
        setActive(target.active || Boolean(target.triggeredAt));
        setNotifToast(target.notifications?.toast !== false);
        setNotifSound(target.notifications?.sound !== false);
        setNotifBrowser(Boolean(target.notifications?.browser));
        setNotifTelegram(Boolean(target.notifications?.telegram));

        if (target.sourceKind === 'indicator' || target.sourceKind === 'strategy') {
          const matchingPaneInd = useTradeStore
            .getState()
            .panes.flatMap((p) => p.indicators)
            .find((i) => i.id === target.indicatorId);
          setSourceValue(
            matchingPaneInd ? matchingPaneInd.id : SNAPSHOT_SOURCE_VALUE
          );
          const mode = target.indicatorMode ?? 'plot_condition';
          if (mode === 'strategy_order_fills') setEventValue('strategy_order_fills');
          else if (mode === 'strategy_all') setEventValue('strategy_all');
          else if (mode === 'pine_alert_calls') setEventValue('pine_alert_calls');
          else if (mode === 'pattern_signal') setEventValue('pattern_signal');
          else if (mode === 'pine_alertcondition') {
            setEventValue(`ac:${target.alertConditionIndex ?? 0}`);
          } else {
            setEventValue(`plot:${target.plotKey ?? 'main'}`);
          }
          setRhsKind(target.compareTarget ?? 'value');
          setRhsPlotChoice(target.comparePlotKey ?? '');
        } else {
          setSourceValue(PRICE_SOURCE_VALUE);
          if (target.compareTarget === 'plot' && target.indicatorId && target.comparePlotKey) {
            setRhsKind('plot');
            setRhsPlotChoice(`${target.indicatorId}::${target.comparePlotKey}`);
          } else {
            setRhsKind('value');
            setRhsPlotChoice('');
          }
        }
        return;
      }
    }

    // Create mode
    const nextSymbol = alertModalDefaults?.symbol ?? activeSymbol;
    const nextInterval = alertModalDefaults?.interval ?? activeInterval;
    const nextCandles = getSymbolCandles(nextSymbol, nextInterval)?.candles ?? [];
    const nextLive =
      alertModalDefaultPrice ?? useTradeStore.getState().tickers[nextSymbol]?.price ?? 0;

    setSymbol(nextSymbol);
    setInterval(nextInterval);
    setOpenEnded(true);
    setExpirationInput(toLocalDateTimeInput(defaultExpirationMs()));
    setName('');
    setActive(true);
    const notifDefaults = useTradeStore.getState().alertNotificationDefaults;
    const browserPermNow = getBrowserNotificationPermission();
    const hasTelegramConfig = Boolean(tg.botToken.trim() && tg.chatId.trim());
    setNotifToast(notifDefaults.toast === true);
    setNotifSound(notifDefaults.sound !== false);
    setNotifBrowser(browserPermNow === 'granted' && notifDefaults.browser !== false);
    setNotifTelegram(hasTelegramConfig && notifDefaults.telegram !== false);
    setRhsKind('value');
    setRhsPlotChoice('');

    if (alertModalDefaults?.sourceIndicatorId) {
      const targetInd = useTradeStore
        .getState()
        .panes.find((p) => p.id === (alertModalDefaults.sourcePaneId ?? activePaneId))
        ?.indicators.find((i) => i.id === alertModalDefaults.sourceIndicatorId);
      if (targetInd) {
        const ctx = {
          paneId: alertModalDefaults.sourcePaneId ?? activePaneId,
          symbol: nextSymbol,
          interval: nextInterval,
        };
        const opts = getIndicatorAlertOptions(targetInd, nextCandles, ctx);
        setSourceValue(targetInd.id);
        const defEvent = pickDefaultEventForIndicator(targetInd, nextCandles, ctx);
        setEventValue(defEvent);
        setCondition('crossing_up');
        setFrequency('once_per_bar');

        if (opts.isStrategy) {
          setPrice(nextLive > 0 ? formatPricePlain(nextLive, nextSymbol) : '');
          setMessage(DEFAULT_STRATEGY_MSG);
        } else if (defEvent.startsWith('ac:')) {
          const acIdx = Number(defEvent.slice(3));
          const ac = opts.alertConditions[acIdx];
          setPrice('');
          setMessage(ac?.message || ac?.title || '');
        } else if (defEvent.startsWith('plot:')) {
          const pKey = defEvent.slice(5);
          const pl = opts.plots.find((x) => x.key === pKey);
          setPrice(
            pl?.lastValue !== undefined && Number.isFinite(pl.lastValue)
              ? Number(pl.lastValue.toFixed(4)).toString()
              : ''
          );
          setMessage('');
        } else {
          setPrice('');
          setMessage('');
        }
        return;
      }
    }

    setSourceValue(PRICE_SOURCE_VALUE);
    setCondition(alertModalDefaults?.sourceDrawingTool ? 'crossing' : 'crossing_up');
    setPrice(nextLive > 0 ? formatPricePlain(nextLive, nextSymbol) : '');
    setFrequency('once');
    setMessage('');
  }, [
    alertModalOpen,
    editingAlertId,
    alertModalDefaultPrice,
    alertModalDefaults,
    activeSymbol,
    activeInterval,
    activePaneId,
  ]);

  if (!alertModalOpen) return null;

  const handleSourceChange = (nextVal: string) => {
    setSourceValue(nextVal);
    setRhsKind('value');
    setRhsPlotChoice('');

    if (nextVal === PRICE_SOURCE_VALUE) {
      setFrequency('once');
      setCondition('crossing_up');
      if (livePrice !== null) {
        setPrice(formatPricePlain(livePrice, symbol));
      }
      setMessage('');
      return;
    }

    const ind =
      nextVal === SNAPSHOT_SOURCE_VALUE
        ? editingAlert?.indicatorSnapshot ?? null
        : paneIndicators.find((i) => i.id === nextVal) ?? null;
    if (!ind) return;

    const ctx = { paneId: matchedSourcePane?.id, symbol, interval };
    const opts = getIndicatorAlertOptions(ind, candlesForSymbol, ctx);
    const defEv = pickDefaultEventForIndicator(ind, candlesForSymbol, ctx);
    setEventValue(defEv);
    setFrequency('once_per_bar');

    if (opts.isStrategy) {
      setMessage(DEFAULT_STRATEGY_MSG);
    } else if (defEv.startsWith('ac:')) {
      const ac = opts.alertConditions[Number(defEv.slice(3))];
      setMessage(ac?.message || ac?.title || '');
    } else if (defEv.startsWith('plot:')) {
      const pl = opts.plots.find((p) => p.key === defEv.slice(5));
      if (pl?.lastValue !== undefined && Number.isFinite(pl.lastValue)) {
        setPrice(Number(pl.lastValue.toFixed(4)).toString());
      }
      setMessage('');
    } else {
      setMessage('');
    }
  };

  const handleEventChange = (nextEv: string) => {
    setEventValue(nextEv);
    if (nextEv.startsWith('ac:') && selectedIndOptions) {
      const ac = selectedIndOptions.alertConditions[Number(nextEv.slice(3))];
      if (ac) setMessage(ac.message || ac.title);
    } else if (nextEv === 'strategy_order_fills' || nextEv === 'strategy_all') {
      if (!message.trim()) setMessage(DEFAULT_STRATEGY_MSG);
    } else if (nextEv.startsWith('plot:') && selectedIndOptions) {
      const pl = selectedIndOptions.plots.find((p) => p.key === nextEv.slice(5));
      if (pl?.lastValue !== undefined && Number.isFinite(pl.lastValue)) {
        setPrice(Number(pl.lastValue.toFixed(4)).toString());
      }
      setRhsKind('value');
      setRhsPlotChoice('');
    }
  };

  const insertPlaceholder = (token: string) => {
    const el = messageRef.current;
    if (!el) {
      setMessage((m) => (m ? `${m} ${token}` : token));
      return;
    }
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const next = message.slice(0, start) + token + message.slice(end);
    setMessage(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleBrowserToggle = async (checked: boolean) => {
    if (!checked) {
      setNotifBrowser(false);
      return;
    }
    const perm = await requestBrowserNotificationPermission();
    setBrowserPerm(perm);
    if (perm === 'granted') {
      setNotifBrowser(true);
    } else {
      setNotifBrowser(false);
    }
  };

  const handleDetectChatId = async () => {
    setTgDetecting(true);
    setTgStatus(null);
    try {
      const res = await detectTelegramChatId(tgToken);
      if (res.ok && res.chatId) {
        setTgChatId(res.chatId);
        setTelegramConfig({ botToken: tgToken.trim(), chatId: res.chatId, enabled: true });
        setTgStatus({
          ok: true,
          text: `Found chat: ${res.chatTitle || res.chatId} (${res.chatId})`,
        });
      } else {
        setTgStatus({ ok: false, text: res.error || 'Could not detect Chat ID.' });
      }
    } finally {
      setTgDetecting(false);
    }
  };

  const handleTestTelegram = async () => {
    setTgTesting(true);
    setTgStatus(null);
    try {
      const res = await testTelegramConnection(tgToken, tgChatId);
      if (res.ok) {
        setTelegramConfig({
          botToken: tgToken.trim(),
          chatId: tgChatId.trim(),
          enabled: true,
        });
        setTgStatus({
          ok: true,
          text: `Sent test message${res.botUsername ? ` via @${res.botUsername}` : ''}!`,
        });
      } else {
        setTgStatus({ ok: false, text: res.error || 'Telegram test failed.' });
      }
    } finally {
      setTgTesting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Always persist Telegram settings if user edited them
    if (tgToken.trim() !== telegramConfig.botToken || tgChatId.trim() !== telegramConfig.chatId) {
      setTelegramConfig({
        botToken: tgToken.trim(),
        chatId: tgChatId.trim(),
        enabled: Boolean(tgToken.trim() && tgChatId.trim()),
      });
    }

    let expiration: number | null = null;
    if (!openEnded && expirationInput) {
      const parsed = new Date(expirationInput).getTime();
      if (Number.isFinite(parsed)) {
        expiration = parsed;
      }
    }

    const notifications: AlertNotificationsConfig = {
      toast: notifToast,
      sound: notifSound,
      browser: notifBrowser,
      telegram: notifTelegram,
    };

    const saveCreateDefaults = () => {
      const nextDefaults: Partial<AlertNotificationsConfig> = {
        toast: notifToast,
        sound: notifSound,
      };
      if (getBrowserNotificationPermission() === 'granted') {
        nextDefaults.browser = notifBrowser;
      }
      if (Boolean(tgToken.trim() && tgChatId.trim())) {
        nextDefaults.telegram = notifTelegram;
      }
      setAlertNotificationDefaults(nextDefaults);
    };

    const cleanName = name.trim() || undefined;

    // Case 1: Price alert (vs constant Value OR vs overlay indicator Plot)
    if (isSourcePrice) {
      if (rhsKind === 'plot' && rhsPlotChoice) {
        const chosen = overlayPlotChoices.find((c) => c.value === rhsPlotChoice);
        if (!chosen) return;
        const payload = {
          symbol,
          interval,
          condition,
          price: 0,
          frequency,
          expiration,
          sourceKind: 'price' as AlertSourceKind,
          indicatorMode: 'plot_condition' as IndicatorAlertMode,
          indicatorId: chosen.ind.id,
          indicatorTitle: getIndicatorDisplayTitle(chosen.ind),
          indicatorSnapshot: cloneIndicatorSnapshot(chosen.ind),
          plotKey: 'price',
          plotLabel: symbol,
          compareTarget: 'plot' as const,
          comparePlotKey: chosen.plotKey,
          comparePlotLabel: chosen.plotLabel,
          name: cleanName,
          message:
            message.trim() ||
            `${symbol} crossed ${chosen.plotLabel} (${formatAlertInterval(interval)})`,
          notifications,
        };
        if (isEditMode && editingAlert) updateAlert(editingAlert.id, { ...payload, active });
        else {
          saveCreateDefaults();
          addAlert(payload);
        }
        closeAlertModal();
        return;
      }

      const numeric = Number(price);
      if (!Number.isFinite(numeric) || numeric <= 0) return;
      const cleanMessage =
        message.trim() || buildDefaultAlertMessage(symbol, condition, formatPrice(numeric));
      const payload = {
        symbol,
        interval,
        condition,
        price: numeric,
        frequency,
        expiration,
        sourceKind: 'price' as AlertSourceKind,
        indicatorMode: undefined,
        indicatorId: undefined,
        indicatorTitle: undefined,
        indicatorSnapshot: undefined,
        plotKey: undefined,
        plotLabel: undefined,
        compareTarget: 'value' as const,
        comparePlotKey: undefined,
        comparePlotLabel: undefined,
        sourceDrawingId: isEditMode ? editingAlert?.sourceDrawingId : alertModalDefaults?.sourceDrawingId,
        sourceDrawingTool: isEditMode
          ? editingAlert?.sourceDrawingTool
          : alertModalDefaults?.sourceDrawingTool,
        name: cleanName,
        message: cleanMessage,
        notifications,
      };
      if (isEditMode && editingAlert) updateAlert(editingAlert.id, { ...payload, active });
      else {
        saveCreateDefaults();
        addAlert(payload);
      }
      closeAlertModal();
      return;
    }

    // Case 2: Indicator or Strategy alert
    if (!selectedIndicator || !selectedIndOptions) return;
    const sourceKind: AlertSourceKind = selectedIndOptions.isStrategy ? 'strategy' : 'indicator';
    const indTitle = getIndicatorDisplayTitle(selectedIndicator);
    const snapshot = cloneIndicatorSnapshot(selectedIndicator);

    let indicatorMode: IndicatorAlertMode = 'plot_condition';
    let plotKey: string | undefined;
    let plotLabel: string | undefined;
    let compareTarget: 'value' | 'price' | 'plot' | undefined;
    let comparePlotKey: string | undefined;
    let comparePlotLabel: string | undefined;
    let alertConditionIndex: number | undefined;
    let alertConditionTitle: string | undefined;
    let numericPrice = 0;
    let defaultMsg = message.trim();

    if (eventValue === 'strategy_order_fills') {
      indicatorMode = 'strategy_order_fills';
      if (!defaultMsg) defaultMsg = DEFAULT_STRATEGY_MSG;
    } else if (eventValue === 'strategy_all') {
      indicatorMode = 'strategy_all';
      if (!defaultMsg) defaultMsg = DEFAULT_STRATEGY_MSG;
    } else if (eventValue === 'pine_alert_calls') {
      indicatorMode = 'pine_alert_calls';
      if (!defaultMsg) defaultMsg = `${indTitle} alert() triggered on {{ticker}} ({{interval}})`;
    } else if (eventValue === 'pattern_signal') {
      indicatorMode = 'pattern_signal';
      if (!defaultMsg) defaultMsg = `${indTitle} detected on {{ticker}} ({{interval}})`;
    } else if (eventValue.startsWith('ac:')) {
      indicatorMode = 'pine_alertcondition';
      alertConditionIndex = Number(eventValue.slice(3)) || 0;
      const ac = selectedIndOptions.alertConditions[alertConditionIndex];
      alertConditionTitle = ac?.title || `Condition ${alertConditionIndex + 1}`;
      if (!defaultMsg) defaultMsg = ac?.message || ac?.title || indTitle;
    } else if (eventValue.startsWith('plot:')) {
      indicatorMode = 'plot_condition';
      plotKey = eventValue.slice(5);
      const lhsMeta = selectedIndOptions.plots.find((p) => p.key === plotKey);
      plotLabel = lhsMeta?.label || plotKey;
      compareTarget = rhsKind;
      if (rhsKind === 'value') {
        const parsed = Number(price);
        if (!Number.isFinite(parsed)) return;
        numericPrice = parsed;
      } else if (rhsKind === 'plot') {
        const fallbackPlot = selectedIndOptions.plots.find((p) => p.key !== plotKey);
        const chosenKey = rhsPlotChoice || fallbackPlot?.key || '';
        const rhsMeta = selectedIndOptions.plots.find((p) => p.key === chosenKey);
        if (!rhsMeta) return;
        comparePlotKey = rhsMeta.key;
        comparePlotLabel = rhsMeta.label;
      }
      if (!defaultMsg) {
        defaultMsg = `${indTitle} (${plotLabel}) alert on {{ticker}} ({{interval}})`;
      }
    }

    const payload = {
      symbol,
      interval,
      condition,
      price: numericPrice,
      frequency,
      expiration,
      sourceKind,
      indicatorMode,
      indicatorId: selectedIndicator.id,
      indicatorTitle: indTitle,
      indicatorSnapshot: snapshot,
      plotKey,
      plotLabel,
      compareTarget,
      comparePlotKey,
      comparePlotLabel,
      alertConditionIndex,
      alertConditionTitle,
      name: cleanName,
      message: defaultMsg,
      notifications,
    };

    if (isEditMode && editingAlert) updateAlert(editingAlert.id, { ...payload, active });
    else {
      saveCreateDefaults();
      addAlert(payload);
    }
    closeAlertModal();
  };

  const handleDelete = () => {
    if (!editingAlert) return;
    deleteAlert(editingAlert.id);
    closeAlertModal();
  };

  const tfLabel = formatAlertInterval(interval);
  const headerTitle = isSourcePrice
    ? `${isEditMode ? 'Edit' : 'Create'} Alert on ${symbol}${tfLabel ? `, ${tfLabel}` : ''}`
    : `${isEditMode ? 'Edit' : 'Create'} Alert on ${
        selectedIndicator ? getIndicatorDisplayTitle(selectedIndicator) : symbol
      }`;

  const otherIndicatorPlots =
    selectedIndOptions?.plots.filter((p) => p.key !== currentPlotKey) ?? [];

  const placeholderList = isSourceStrategy
    ? STRATEGY_PLACEHOLDERS
    : isSourceIndicator
    ? INDICATOR_PLACEHOLDERS
    : PRICE_PLACEHOLDERS;

  const hasActiveNotifChannel = notifBrowser || notifTelegram;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={closeAlertModal}
    >
      <form
        onSubmit={handleSubmit}
        className="tv-modal-enter flex max-h-[90vh] w-[94vw] max-w-[460px] flex-col overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="alert-modal"
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertClockIcon size={19} className="shrink-0" />
            <span
              className="truncate text-[14.5px] font-semibold"
              style={{ color: 'var(--tv-text-bright)' }}
            >
              {headerTitle}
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
                {formatPrice(livePrice, symbol)}
              </span>
            )}
            <button type="button" className="tv-btn h-7 w-7" onClick={closeAlertModal}>
              <X size={17} />
            </button>
          </div>
        </div>

        {/* TradingView-style Tabs: Settings | Notifications */}
        <div
          className="flex shrink-0 items-center gap-5 px-4 text-[13px] font-medium"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            className="relative py-2.5 transition-colors"
            style={{
              color: tab === 'settings' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setTab('settings')}
            data-testid="alert-tab-settings"
          >
            Settings
            {tab === 'settings' && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[2px] rounded-t"
                style={{ backgroundColor: 'var(--tv-accent)' }}
              />
            )}
          </button>
          <button
            type="button"
            className="relative flex items-center gap-1.5 py-2.5 transition-colors"
            style={{
              color:
                tab === 'notifications' ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
            }}
            onClick={() => setTab('notifications')}
            data-testid="alert-tab-notifications"
          >
            <span>Notifications</span>
            {hasActiveNotifChannel && (
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: '#089981' }}
                title="Browser or Telegram notification enabled"
              />
            )}
            {tab === 'notifications' && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[2px] rounded-t"
                style={{ backgroundColor: 'var(--tv-accent)' }}
              />
            )}
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 text-[12.5px]">
          {tab === 'settings' ? (
            <div className="flex flex-col gap-3">
              {/* Condition Source */}
              <div>
                <label
                  className="mb-1 block text-[11.5px]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Condition
                </label>
                <select
                  value={sourceValue}
                  onChange={(e) => handleSourceChange(e.target.value)}
                  className="h-[34px] w-full rounded px-2.5 outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-bright)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                  data-testid="alert-source-select"
                >
                  <optgroup label="Price">
                    <option value={PRICE_SOURCE_VALUE}>
                      {symbol} ({tfLabel || 'Price'})
                    </option>
                  </optgroup>
                  {sourceValue === SNAPSHOT_SOURCE_VALUE && editingAlert?.indicatorSnapshot && (
                    <optgroup label="Saved Alert Source">
                      <option value={SNAPSHOT_SOURCE_VALUE}>
                        {editingAlert.indicatorTitle ||
                          getIndicatorDisplayTitle(editingAlert.indicatorSnapshot)}{' '}
                        (snapshot)
                      </option>
                    </optgroup>
                  )}
                  {paneStrategies.length > 0 && (
                    <optgroup label="Strategies">
                      {paneStrategies.map((ind) => (
                        <option key={ind.id} value={ind.id}>
                          {getIndicatorDisplayTitle(ind)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {paneNonStratIndicators.length > 0 && (
                    <optgroup label="Indicators">
                      {paneNonStratIndicators.map((ind) => (
                        <option key={ind.id} value={ind.id}>
                          {getIndicatorDisplayTitle(ind)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {/* Event / Plot selector for Indicator & Strategy */}
              {!isSourcePrice && selectedIndOptions && (
                <div>
                  <label
                    className="mb-1 block text-[11.5px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {selectedIndOptions.isStrategy ? 'Trigger event' : 'Alert condition / Plot'}
                  </label>
                  <select
                    value={eventValue}
                    onChange={(e) => handleEventChange(e.target.value)}
                    className="h-[34px] w-full rounded px-2.5 outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    data-testid="alert-event-select"
                  >
                    {selectedIndOptions.isStrategy && (
                      <optgroup label="Strategy events">
                        <option value="strategy_order_fills">Order fills only</option>
                        <option value="strategy_all">
                          Order fills and alert() function calls
                        </option>
                        {selectedIndOptions.isPine && (
                          <option value="pine_alert_calls">alert() function calls only</option>
                        )}
                      </optgroup>
                    )}

                    {!selectedIndOptions.isStrategy && selectedIndOptions.isPattern && (
                      <optgroup label="Patterns">
                        <option value="pattern_signal">Pattern detected</option>
                      </optgroup>
                    )}

                    {selectedIndOptions.alertConditions.length > 0 && (
                      <optgroup label="Pine alertcondition()">
                        {selectedIndOptions.alertConditions.map((ac) => (
                          <option key={ac.index} value={`ac:${ac.index}`}>
                            {ac.title}
                          </option>
                        ))}
                      </optgroup>
                    )}

                    {!selectedIndOptions.isStrategy &&
                      (selectedIndOptions.hasAlertCalls || selectedIndOptions.isPine) && (
                        <optgroup label="Pine alert()">
                          <option value="pine_alert_calls">Any alert() function call</option>
                        </optgroup>
                      )}

                    {selectedIndOptions.plots.length > 0 && (
                      <optgroup label="Plots">
                        {selectedIndOptions.plots.map((pl) => (
                          <option key={pl.key} value={`plot:${pl.key}`}>
                            {pl.label}
                            {pl.lastValue !== undefined && Number.isFinite(pl.lastValue)
                              ? ` (${Number(pl.lastValue.toFixed(4))})`
                              : ''}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}

              {/* Operator & Target for Price or Plot Comparison */}
              {(isSourcePrice || isPlotComparison) && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        className="mb-1 block text-[11.5px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        Operator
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

                    <div>
                      <label
                        className="mb-1 block text-[11.5px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        Compare with
                      </label>
                      <select
                        value={rhsKind}
                        onChange={(e) => {
                          const next = e.target.value as 'value' | 'price' | 'plot';
                          setRhsKind(next);
                          if (next === 'plot') {
                            if (isSourcePrice && overlayPlotChoices.length > 0 && !rhsPlotChoice) {
                              setRhsPlotChoice(overlayPlotChoices[0].value);
                            } else if (
                              !isSourcePrice &&
                              otherIndicatorPlots.length > 0 &&
                              !rhsPlotChoice
                            ) {
                              setRhsPlotChoice(otherIndicatorPlots[0].key);
                            }
                          }
                        }}
                        className="h-[34px] w-full rounded px-2.5 outline-none"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                      >
                        <option value="value">Value</option>
                        {!isSourcePrice && selectedIndOptions?.isOverlay && (
                          <option value="price">Price ({symbol})</option>
                        )}
                        {((isSourcePrice && overlayPlotChoices.length > 0) ||
                          (!isSourcePrice && otherIndicatorPlots.length > 0)) && (
                          <option value="plot">Indicator plot</option>
                        )}
                      </select>
                    </div>
                  </div>

                  {rhsKind === 'value' && (
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label
                          className="text-[11.5px]"
                          style={{ color: 'var(--tv-text-secondary)' }}
                        >
                          {isSourcePrice
                            ? `Value (${symbolInfo.quoteAsset})`
                            : `Value (${currentPlotMeta?.label || 'Plot'})`}
                        </label>
                        {isSourcePrice && livePrice !== null && (
                          <button
                            type="button"
                            className="text-[11px] hover:underline"
                            style={{ color: 'var(--tv-accent)' }}
                            onClick={() => setPrice(formatPricePlain(livePrice, symbol))}
                          >
                            Use current price
                          </button>
                        )}
                        {!isSourcePrice &&
                          currentPlotMeta?.lastValue !== undefined &&
                          Number.isFinite(currentPlotMeta.lastValue) && (
                            <button
                              type="button"
                              className="text-[11px] hover:underline"
                              style={{ color: 'var(--tv-accent)' }}
                              onClick={() =>
                                setPrice(Number(currentPlotMeta.lastValue!.toFixed(4)).toString())
                              }
                            >
                              Use current value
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
                  )}

                  {rhsKind === 'plot' && (
                    <div>
                      <label
                        className="mb-1 block text-[11.5px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        Target plot
                      </label>
                      <select
                        value={rhsPlotChoice}
                        onChange={(e) => setRhsPlotChoice(e.target.value)}
                        className="h-[34px] w-full rounded px-2.5 outline-none"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                      >
                        {isSourcePrice
                          ? overlayPlotChoices.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.display}
                              </option>
                            ))
                          : otherIndicatorPlots.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.label}
                              </option>
                            ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {/* Trigger frequency */}
              <div>
                <label
                  className="mb-1 block text-[11.5px]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Trigger
                </label>
                {isSourcePrice && rhsKind !== 'plot' ? (
                  <div
                    className="grid grid-cols-2 rounded p-[2px]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    {ALERT_TRIGGER_OPTIONS.filter(
                      (o) => o.value === 'once' || o.value === 'every_time'
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="h-[28px] rounded-[3px] text-[12px] font-medium transition-colors"
                        style={{
                          backgroundColor:
                            frequency === opt.value ? 'var(--tv-bg-hover)' : 'transparent',
                          color:
                            frequency === opt.value
                              ? 'var(--tv-text-bright)'
                              : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setFrequency(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    className="grid grid-cols-4 gap-[2px] rounded p-[2px]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    {ALERT_TRIGGER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="h-[28px] rounded-[3px] px-1 text-[11px] font-medium transition-colors"
                        title={opt.label}
                        style={{
                          backgroundColor:
                            frequency === opt.value ? 'var(--tv-bg-hover)' : 'transparent',
                          color:
                            frequency === opt.value
                              ? 'var(--tv-text-bright)'
                              : 'var(--tv-text-secondary)',
                        }}
                        onClick={() => setFrequency(opt.value)}
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Expiration */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    className="text-[11.5px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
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

              {/* Message + Placeholder chips */}
              <div>
                <label
                  className="mb-1 block text-[11.5px]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Message
                </label>
                <textarea
                  ref={messageRef}
                  rows={3}
                  placeholder={
                    isSourceStrategy ? DEFAULT_STRATEGY_MSG : 'Optional alert message...'
                  }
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
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {placeholderList.map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => insertPlaceholder(tok)}
                      className="rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors hover:bg-[var(--tv-bg-hover)]"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-secondary)',
                        border: '1px solid var(--tv-border)',
                      }}
                      title={`Insert ${tok}`}
                    >
                      {tok}
                    </button>
                  ))}
                </div>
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
                      backgroundColor: active
                        ? 'rgba(8, 153, 129, 0.16)'
                        : 'var(--tv-bg-panel)',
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
          ) : (
            <div className="flex flex-col gap-3">
              {/* Popup */}
              <div
                className="flex items-center justify-between gap-2 rounded-md px-3 py-2.5"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <Bell size={15} className="shrink-0" style={{ color: 'var(--tv-text-secondary)' }} />
                  <div className="min-w-0">
                    <div className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                      Show popup
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                      Display alert popup inside TradeView until dismissed
                    </div>
                  </div>
                </label>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    className="rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      color: 'var(--tv-accent)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    onClick={() =>
                      pushAlertPopup({
                        alertId: 'test',
                        title: 'TradeView Test Alert',
                        symbol,
                        interval,
                        conditionSummary: 'Popup test',
                        triggerPrice: livePrice ?? 0,
                        message: 'Alert popup is working!',
                        triggeredAt: Date.now(),
                        sourceKind: 'price',
                      })
                    }
                    data-testid="alert-test-popup-btn"
                  >
                    Test
                  </button>
                  <input
                    type="checkbox"
                    checked={notifToast}
                    onChange={(e) => setNotifToast(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-[#2962FF]"
                  />
                </div>
              </div>

              {/* Sound */}
              <div
                className="flex items-center justify-between gap-2 rounded-md px-3 py-2.5"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <Volume2 size={15} className="shrink-0" style={{ color: 'var(--tv-text-secondary)' }} />
                  <div className="min-w-0">
                    <div className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                      Play sound
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                      Play chime when alert fires
                    </div>
                  </div>
                </label>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    className="rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      color: 'var(--tv-accent)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    onClick={() => playChime('alert')}
                    data-testid="alert-test-sound-btn"
                  >
                    Test
                  </button>
                  <input
                    type="checkbox"
                    checked={notifSound}
                    onChange={(e) => setNotifSound(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-[#2962FF]"
                  />
                </div>
              </div>

              {/* Browser Desktop Notification */}
              <div
                className="rounded-md px-3 py-2.5"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                <label className="flex cursor-pointer items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Sparkles size={15} style={{ color: '#2962FF' }} />
                    <div>
                      <div className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                        Browser notification
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                        Desktop popup even when tab is in background
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifBrowser}
                    onChange={(e) => void handleBrowserToggle(e.target.checked)}
                    disabled={browserPerm === 'unsupported'}
                    className="h-4 w-4 accent-[#2962FF]"
                    data-testid="alert-notif-browser-checkbox"
                  />
                </label>

                <div className="mt-2 flex items-center justify-between text-[11px]">
                  <span
                    style={{
                      color:
                        browserPerm === 'granted'
                          ? '#089981'
                          : browserPerm === 'denied' || browserPerm === 'unsupported'
                          ? 'var(--tv-down)'
                          : 'var(--tv-text-secondary)',
                    }}
                  >
                    Permission:{' '}
                    {browserPerm === 'granted'
                      ? 'Granted'
                      : browserPerm === 'denied'
                      ? 'Blocked in browser settings'
                      : browserPerm === 'unsupported'
                      ? 'Not supported'
                      : 'Not requested yet'}
                  </span>
                  {browserPerm === 'granted' && (
                    <button
                      type="button"
                      className="rounded px-2 py-0.5 font-medium hover:bg-[var(--tv-bg-hover)]"
                      style={{
                        color: 'var(--tv-accent)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                      onClick={() =>
                        sendBrowserNotification(
                          'TradeView Test Alert',
                          'Browser notifications are working!',
                          'tradeview-test'
                        )
                      }
                    >
                      Test
                    </button>
                  )}
                </div>
              </div>

              {/* Telegram Bot Notification */}
              <div
                className="rounded-md px-3 py-2.5"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                <label className="flex cursor-pointer items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Send size={15} style={{ color: '#26A5E4' }} />
                    <div>
                      <div className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                        Send to Telegram
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                        Forward alert messages via your Telegram Bot
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifTelegram}
                    onChange={(e) => setNotifTelegram(e.target.checked)}
                    className="h-4 w-4 accent-[#2962FF]"
                    data-testid="alert-notif-telegram-checkbox"
                  />
                </label>

                {notifTelegram && (
                  <div
                    className="mt-3 flex flex-col gap-2.5 pt-2.5"
                    style={{ borderTop: '1px solid var(--tv-border)' }}
                  >
                    <div>
                      <label
                        className="mb-1 block text-[11px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        Bot Token (from @BotFather)
                      </label>
                      <div className="relative">
                        <input
                          type={showTgToken ? 'text' : 'password'}
                          value={tgToken}
                          onChange={(e) => {
                            setTgToken(e.target.value);
                            setTgStatus(null);
                          }}
                          placeholder="123456789:ABCdefGHIjkl..."
                          className="h-[32px] w-full rounded pl-2.5 pr-8 text-[12px] outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-elevated)',
                            color: 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                          data-testid="alert-tg-token-input"
                        />
                        <button
                          type="button"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--tv-bg-hover)]"
                          style={{ color: 'var(--tv-text-secondary)' }}
                          onClick={() => setShowTgToken((v) => !v)}
                          title={showTgToken ? 'Hide token' : 'Show token'}
                        >
                          {showTgToken ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        className="mb-1 block text-[11px]"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        Chat ID
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={tgChatId}
                          onChange={(e) => {
                            setTgChatId(e.target.value);
                            setTgStatus(null);
                          }}
                          placeholder="e.g. 123456789 or -100..."
                          className="h-[32px] min-w-0 flex-1 rounded px-2.5 text-[12px] outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-elevated)',
                            color: 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                          data-testid="alert-tg-chatid-input"
                        />
                        <button
                          type="button"
                          disabled={tgDetecting || !tgToken.trim()}
                          onClick={() => void handleDetectChatId()}
                          className="flex h-[32px] shrink-0 items-center gap-1 rounded px-2.5 text-[11px] font-medium hover:bg-[var(--tv-bg-hover)] disabled:opacity-45"
                          style={{
                            border: '1px solid var(--tv-border-strong)',
                            color: 'var(--tv-text-bright)',
                          }}
                        >
                          {tgDetecting && <Loader2 size={12} className="animate-spin" />}
                          Auto-detect
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] leading-snug" style={{ color: 'var(--tv-text-muted)' }}>
                        Send <code>/start</code> to your bot first, then click Auto-detect.
                      </span>
                      <button
                        type="button"
                        disabled={tgTesting || !tgToken.trim() || !tgChatId.trim()}
                        onClick={() => void handleTestTelegram()}
                        className="flex h-[28px] shrink-0 items-center gap-1.5 rounded px-2.5 text-[11.5px] font-medium text-white hover:opacity-90 disabled:opacity-45"
                        style={{ backgroundColor: '#26A5E4' }}
                        data-testid="alert-tg-test-btn"
                      >
                        {tgTesting ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Send size={12} />
                        )}
                        Test Telegram
                      </button>
                    </div>

                    {tgStatus && (
                      <div
                        className="flex items-start gap-1.5 rounded px-2.5 py-1.5 text-[11.5px]"
                        style={{
                          backgroundColor: tgStatus.ok ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                          color: tgStatus.ok ? 'var(--tv-up)' : 'var(--tv-down)',
                        }}
                      >
                        {tgStatus.ok ? (
                          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                        ) : (
                          <XCircle size={14} className="mt-0.5 shrink-0" />
                        )}
                        <span>{tgStatus.text}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--tv-text-muted)' }}>
                Alerts evaluate in real time while the TradeView tab stays open (including in background tabs or minimized windows).
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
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

export const AlertModal: React.FC = () => {
  const open = useTradeStore((s) => s.alertModalOpen);
  if (!open) return null;
  return <AlertModalInner />;
};
