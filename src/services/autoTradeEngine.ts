import { getSymbolInfo } from '../constants/markets';
import { BUILTIN_24H_VOLUME_PINE_CODE } from '../constants/pineTemplates';
import { useTradeStore } from '../store/useTradeStore';
import type {
  AutoTradeLogEntry,
  Candle,
  Interval,
  OrderSide,
  StrategyAutoTradeBot,
  TradingBroker,
} from '../types/trading';
import { estimateLastBarConfirmed, getSymbolCandles } from '../utils/activeCandlesRegistry';
import { computeIndicatorEvaluation } from '../utils/indicatorAlerts';
import { formatPrice } from '../utils/indicators';
import { extractRequestedTimeframes, type PineStrategyEvent } from '../utils/pineEngine';
import { runPineEvalInWorker, type PineEvalResult } from '../utils/pineWorkerClient';
import { playChime } from '../utils/sound';
import {
  closeBinancePosition,
  fetchBinanceSymbolInfo,
  getSlWorkingType,
  getTpWorkingType,
  placeBinanceOrder,
  resolveBinanceTradingSymbol,
  roundByStep,
} from './binanceTrade';
import {
  MT5_MAGIC_BOT,
  closeMt5Position,
  fetchMt5SymbolInfo,
  placeMt5Order,
  resolveMt5TradingSymbol,
  roundMt5Lots,
  roundMt5Price,
} from './mt5Trade';
import { formatTelegramAlertHtml, markBinanceBotFill, sendTelegramMessage } from './notifications';

const MAX_CONSECUTIVE_ERRORS = 3;
const MAX_PROCESSED_KEYS = 40;
const inFlightBotIds = new Set<string>();

function roundQtyFallback(rawQty: number, price: number): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0) return 0;
  if (price >= 10000) return Number(rawQty.toFixed(5));
  if (price >= 1000) return Number(rawQty.toFixed(4));
  if (price >= 10) return Number(rawQty.toFixed(3));
  if (price >= 1) return Number(rawQty.toFixed(2));
  return Number(rawQty.toFixed(0));
}

function sendBotTelegram(
  bot: StrategyAutoTradeBot,
  payload: {
    title: string;
    conditionSummary: string;
    triggerPrice: number;
    message: string;
    strategyAction?: 'buy' | 'sell';
  }
) {
  if (!bot.notifyTelegram) return;
  const tg = useTradeStore.getState().telegramConfig;
  if (!tg.botToken.trim() || !tg.chatId.trim()) return;
  const html = formatTelegramAlertHtml({
    title: payload.title,
    symbol: bot.symbol,
    interval: bot.interval,
    sourceKind: 'strategy',
    indicatorTitle: bot.indicatorTitle,
    conditionSummary: payload.conditionSummary,
    triggerPrice: payload.triggerPrice,
    message: payload.message,
    triggeredAt: Date.now(),
    strategyAction: payload.strategyAction,
  });
  void sendTelegramMessage(tg.botToken, tg.chatId, html).catch(() => null);
}

function recordLog(
  bot: StrategyAutoTradeBot,
  effectiveBroker: TradingBroker,
  patch: Omit<AutoTradeLogEntry, 'id' | 'botId' | 'botName' | 'symbol' | 'interval' | 'broker' | 'marketType' | 'time'>
) {
  useTradeStore.getState().recordAutoTradeLog({
    botId: bot.id,
    botName: bot.name,
    symbol: bot.symbol,
    interval: bot.interval,
    broker: effectiveBroker,
    marketType: effectiveBroker === 'binance' ? bot.marketType : undefined,
    time: Date.now(),
    ...patch,
  });
}

function handleExecutionSuccess(
  bot: StrategyAutoTradeBot,
  effectiveBroker: TradingBroker,
  ev: PineStrategyEvent,
  summary: string,
  qty: number | undefined,
  price: number | undefined,
  message: string
) {
  const store = useTradeStore.getState();
  const latestBot = store.autoTradeBots.find((b) => b.id === bot.id) ?? bot;
  const now = Date.now();
  store.updateAutoTradeBot(bot.id, {
    consecutiveErrors: 0,
    lastError: undefined,
    lastSignalSummary: summary,
    lastExecutedAt: now,
    totalExecutions: (latestBot.totalExecutions || 0) + 1,
  });
  recordLog(latestBot, effectiveBroker, {
    eventKind: ev.kind,
    action: ev.kind.startsWith('close') ? 'close' : ev.action,
    status: 'filled',
    qty,
    price,
    comment: ev.comment,
    message,
  });
  if (latestBot.notifySound) playChime('order');
  if (latestBot.notifyToast) {
    store.pushNotification(
      `Auto-Trade · ${latestBot.name}`,
      message,
      'order'
    );
  }
  sendBotTelegram(latestBot, {
    title: `🤖 Auto-Trade: ${latestBot.name}`,
    conditionSummary: `${summary} (${
      effectiveBroker === 'mt5'
        ? 'MT5'
        : effectiveBroker === 'binance'
        ? `Binance ${latestBot.marketType.toUpperCase()}`
        : 'Paper'
    })`,
    triggerPrice: price ?? ev.price,
    message,
    strategyAction: ev.action,
  });
}

function handleExecutionError(
  bot: StrategyAutoTradeBot,
  effectiveBroker: TradingBroker,
  ev: PineStrategyEvent,
  errorMsg: string
) {
  const store = useTradeStore.getState();
  const latestBot = store.autoTradeBots.find((b) => b.id === bot.id) ?? bot;
  const nextErrors = (latestBot.consecutiveErrors || 0) + 1;
  const shouldPause = nextErrors >= MAX_CONSECUTIVE_ERRORS;

  recordLog(latestBot, effectiveBroker, {
    eventKind: ev.kind,
    action: ev.kind.startsWith('close') ? 'close' : ev.action,
    status: 'error',
    price: ev.price,
    comment: ev.comment,
    message: errorMsg,
  });

  store.updateAutoTradeBot(bot.id, {
    consecutiveErrors: nextErrors,
    lastError: errorMsg,
    ...(shouldPause ? { enabled: false } : {}),
  });

  if (latestBot.notifyToast) {
    store.pushNotification(
      `Auto-Trade error · ${latestBot.name}`,
      errorMsg,
      'info'
    );
  }
  sendBotTelegram(latestBot, {
    title: `⚠️ Auto-Trade Error: ${latestBot.name}`,
    conditionSummary: `${ev.kind} (${effectiveBroker})`,
    triggerPrice: ev.price,
    message: errorMsg,
    strategyAction: ev.action,
  });

  if (shouldPause) {
    const pauseMsg = `Auto-paused after ${MAX_CONSECUTIVE_ERRORS} consecutive errors: ${errorMsg}`;
    recordLog(latestBot, effectiveBroker, {
      eventKind: 'system',
      action: 'info',
      status: 'error',
      message: pauseMsg,
    });
    if (latestBot.notifyToast) {
      store.pushNotification(
        `Auto-Trade paused · ${latestBot.name}`,
        pauseMsg,
        'info'
      );
    }
    sendBotTelegram(latestBot, {
      title: `⛔ Auto-Trade Paused: ${latestBot.name}`,
      conditionSummary: 'Safety guard triggered',
      triggerPrice: ev.price,
      message: pauseMsg,
    });
  }
}

function isNoPositionError(msg: string): boolean {
  const low = msg.toLowerCase();
  return low.includes('no open position') || low.includes('position does not exist');
}

function calcEntryQty(
  bot: StrategyAutoTradeBot,
  effectiveBroker: TradingBroker,
  price: number,
  availableBalance: number
): number {
  if (bot.sizingMode === 'quantity') {
    return Math.max(0, Number(bot.quantity) || 0);
  }
  if (!Number.isFinite(price) || price <= 0) return 0;
  const lev =
    effectiveBroker === 'binance' && bot.marketType === 'futures'
      ? Math.max(1, Math.min(125, Math.round(bot.leverage || 1)))
      : 1;
  if (bot.sizingMode === 'margin_usd') {
    return (Math.max(0, Number(bot.marginUsd) || 0) * lev) / price;
  }
  // balance_pct
  return (Math.max(0, availableBalance) * (Math.max(0, Number(bot.balancePct) || 0) / 100) * lev) / price;
}

function calcProtectivePrices(
  bot: StrategyAutoTradeBot,
  side: OrderSide,
  entryPrice: number,
  tickSize?: string
): { takeProfit?: number; stopLoss?: number } {
  let takeProfit: number | undefined;
  let stopLoss: number | undefined;
  if (bot.useTpPct && bot.tpPct > 0 && entryPrice > 0) {
    const raw =
      side === 'buy'
        ? entryPrice * (1 + bot.tpPct / 100)
        : entryPrice * (1 - bot.tpPct / 100);
    takeProfit = tickSize ? roundByStep(raw, tickSize, 'nearest') : raw;
  }
  if (bot.useSlPct && bot.slPct > 0 && entryPrice > 0) {
    const raw =
      side === 'buy'
        ? entryPrice * (1 - bot.slPct / 100)
        : entryPrice * (1 + bot.slPct / 100);
    stopLoss = tickSize ? roundByStep(raw, tickSize, 'nearest') : raw;
  }
  return { takeProfit, stopLoss };
}

async function executePaperEvent(
  bot: StrategyAutoTradeBot,
  ev: PineStrategyEvent,
  livePrice: number
) {
  const store = useTradeStore.getState();
  const fillPrice = livePrice > 0 ? livePrice : ev.price;

  if (ev.kind === 'close_long' || ev.kind === 'close_short') {
    const targetSide: OrderSide = ev.kind === 'close_long' ? 'buy' : 'sell';
    const matching = store.positions.filter(
      (p) => p.symbol === bot.symbol && p.side === targetSide
    );
    if (matching.length === 0) {
      recordLog(bot, 'paper', {
        eventKind: ev.kind,
        action: 'close',
        status: 'skipped',
        price: fillPrice,
        comment: ev.comment,
        message: `Skipped ${ev.kind}: no open paper ${targetSide === 'buy' ? 'LONG' : 'SHORT'} position`,
      });
      return;
    }
    let totalClosed = 0;
    for (const pos of matching) {
      store.closePosition(pos.id, fillPrice, 'manual');
      totalClosed += pos.qty;
    }
    handleExecutionSuccess(
      bot,
      'paper',
      ev,
      `CLOSE ${targetSide === 'buy' ? 'LONG' : 'SHORT'}`,
      totalClosed,
      fillPrice,
      `[Paper] Closed ${targetSide === 'buy' ? 'LONG' : 'SHORT'} ${totalClosed} ${bot.symbol} @ ${formatPrice(fillPrice, bot.symbol)} (${ev.comment})`
    );
    return;
  }

  // Entry event
  const side: OrderSide = ev.kind === 'entry_long' ? 'buy' : 'sell';
  const oppSide: OrderSide = side === 'buy' ? 'sell' : 'buy';
  const oppPositions = store.positions.filter(
    (p) => p.symbol === bot.symbol && p.side === oppSide
  );
  for (const pos of oppPositions) {
    store.closePosition(pos.id, fillPrice, 'manual');
  }

  const rawQty = calcEntryQty(bot, 'paper', fillPrice, store.balance);
  const qty = bot.sizingMode === 'quantity' ? rawQty : roundQtyFallback(rawQty, fillPrice);
  if (!Number.isFinite(qty) || qty <= 0) {
    handleExecutionError(bot, 'paper', ev, 'Calculated order quantity is 0. Check sizing settings.');
    return;
  }

  const { takeProfit, stopLoss } = calcProtectivePrices(bot, side, fillPrice);
  store.placeOrder({
    symbol: bot.symbol,
    side,
    type: 'market',
    qty,
    price: fillPrice,
    takeProfit,
    stopLoss,
    openBottomPanel: false,
    skipOrderTelegram: bot.notifyTelegram,
  });

  const sideLabel = side === 'buy' ? 'LONG' : 'SHORT';
  const tpSlBits: string[] = [];
  if (takeProfit) tpSlBits.push(`TP ${formatPrice(takeProfit, bot.symbol)}`);
  if (stopLoss) tpSlBits.push(`SL ${formatPrice(stopLoss, bot.symbol)}`);
  handleExecutionSuccess(
    bot,
    'paper',
    ev,
    `OPEN ${sideLabel}`,
    qty,
    fillPrice,
    `[Paper] Opened ${sideLabel} ${qty} ${bot.symbol} @ ${formatPrice(fillPrice, bot.symbol)}${tpSlBits.length ? ` • ${tpSlBits.join(' / ')}` : ''} (${ev.comment})`
  );
}

async function executeBinanceEvent(
  bot: StrategyAutoTradeBot,
  ev: PineStrategyEvent,
  livePrice: number
) {
  const store = useTradeStore.getState();
  let cfg = store.binanceConfig;
  if (!cfg) {
    cfg = await store.loadBinanceConfig().catch(() => null);
  }
  if (!cfg?.configured) {
    handleExecutionError(bot, 'binance', ev, 'Binance API is not configured. Open API Settings.');
    return;
  }

  const resolved = resolveBinanceTradingSymbol(bot.symbol);
  if (!resolved.supported) {
    handleExecutionError(bot, 'binance', ev, resolved.reason);
    return;
  }
  const binanceSym = resolved.binanceSymbol;
  const market = bot.marketType;

  if (market === 'spot' && (ev.kind === 'entry_short' || ev.kind === 'close_short')) {
    recordLog(bot, 'binance', {
      eventKind: ev.kind,
      action: 'info',
      status: 'skipped',
      price: ev.price,
      comment: ev.comment,
      message: 'Skipped SHORT signal on Binance Spot market.',
    });
    return;
  }

  const filters = await fetchBinanceSymbolInfo(binanceSym, market, cfg.mode);
  const refPrice = filters.markPrice && filters.markPrice > 0 ? filters.markPrice : livePrice > 0 ? livePrice : ev.price;

  // Close event
  if (ev.kind === 'close_long' || ev.kind === 'close_short') {
    if (market === 'futures') {
      const targetPosSide = ev.kind === 'close_long' ? 'LONG' : 'SHORT';
      const dualSide = store.binanceAccount?.dualSidePosition ?? false;
      try {
        await closeBinancePosition({
          symbol: binanceSym,
          positionSide: dualSide ? targetPosSide : undefined,
          cancelOpenOrders: true,
        });
        void store.refreshBinanceAccount(binanceSym, { force: true });
        handleExecutionSuccess(
          bot,
          'binance',
          ev,
          `CLOSE ${targetPosSide}`,
          undefined,
          refPrice,
          `[Binance ${cfg.mode === 'mainnet' ? 'LIVE' : 'TEST'}] Closed ${targetPosSide} ${binanceSym} (${ev.comment})`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to close Binance Futures position';
        if (isNoPositionError(msg)) {
          recordLog(bot, 'binance', {
            eventKind: ev.kind,
            action: 'close',
            status: 'skipped',
            price: refPrice,
            comment: ev.comment,
            message: `Skipped ${ev.kind}: no open Binance Futures ${targetPosSide} position`,
          });
          return;
        }
        handleExecutionError(bot, 'binance', ev, msg);
      }
      return;
    }

    // Binance Spot close_long -> sell free base balance
    const acct = await store.refreshBinanceAccount(binanceSym, { force: true });
    const symInfo = getSymbolInfo(bot.symbol);
    const baseAsset = symInfo.baseAsset.toUpperCase();
    const bal = acct?.balances.find((b) => b.asset.toUpperCase() === baseAsset);
    const freeQty = bal ? bal.free : 0;
    const sellQty = roundByStep(freeQty, filters.stepSize, 'floor');
    if (sellQty <= 0 || sellQty < filters.minQty || sellQty * refPrice < filters.minNotional) {
      recordLog(bot, 'binance', {
        eventKind: ev.kind,
        action: 'close',
        status: 'skipped',
        price: refPrice,
        comment: ev.comment,
        message: `Skipped Spot sell: available ${baseAsset} (${freeQty}) is below min order size`,
      });
      return;
    }
    const res = await placeBinanceOrder({
      symbol: binanceSym,
      market: 'spot',
      side: 'SELL',
      type: 'MARKET',
      quantity: sellQty,
    });
    void store.refreshBinanceAccount(binanceSym, { force: true });
    handleExecutionSuccess(
      bot,
      'binance',
      ev,
      'CLOSE SPOT LONG',
      res.quantity,
      res.price,
      `[Binance ${res.mode === 'mainnet' ? 'LIVE' : 'TEST'} SPOT] Sold ${res.quantity} ${binanceSym} @ ${formatPrice(res.price, bot.symbol)} (${ev.comment})`
    );
    return;
  }

  // Entry event
  const side: OrderSide = ev.kind === 'entry_long' ? 'buy' : 'sell';
  const oppPosSide = side === 'buy' ? 'SHORT' : 'LONG';

  // Auto-reverse on Futures if an opposite position is open
  if (market === 'futures') {
    const dualSide = store.binanceAccount?.dualSidePosition ?? false;
    const hasKnownOpposite = store.binanceAccount?.positions.some(
      (p) =>
        p.symbol === binanceSym &&
        ((side === 'buy' && p.side === 'sell') || (side === 'sell' && p.side === 'buy'))
    );
    if (hasKnownOpposite) {
      try {
        await closeBinancePosition({
          symbol: binanceSym,
          positionSide: dualSide ? oppPosSide : undefined,
          cancelOpenOrders: true,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!isNoPositionError(msg)) {
          throw err;
        }
      }
    }
  }

  let availableBalance = store.binanceAccount?.availableBalance ?? 0;
  if (
    bot.sizingMode === 'balance_pct' &&
    (!store.binanceAccount || store.binanceAccount.market !== market)
  ) {
    const acct = await store.refreshBinanceAccount(binanceSym, { force: true });
    availableBalance = acct?.availableBalance ?? 0;
  }

  const rawQty = calcEntryQty(bot, 'binance', refPrice, availableBalance);
  const qty = roundByStep(rawQty, filters.stepSize, 'floor');
  if (!Number.isFinite(qty) || qty <= 0 || qty < filters.minQty) {
    handleExecutionError(
      bot,
      'binance',
      ev,
      `Qty ${qty} is below minimum lot ${filters.minQty} (${binanceSym}).`
    );
    return;
  }
  if (refPrice > 0 && qty * refPrice < filters.minNotional) {
    handleExecutionError(
      bot,
      'binance',
      ev,
      `Order notional $${(qty * refPrice).toFixed(2)} is below min notional $${filters.minNotional}.`
    );
    return;
  }

  const { takeProfit, stopLoss } = calcProtectivePrices(bot, side, refPrice, filters.tickSize);
  const res = await placeBinanceOrder({
    symbol: binanceSym,
    market,
    side: side === 'buy' ? 'BUY' : 'SELL',
    type: 'MARKET',
    quantity: qty,
    takeProfit,
    stopLoss,
    leverage: market === 'futures' ? bot.leverage : undefined,
    marginType: market === 'futures' ? bot.marginType : undefined,
    workingType: market === 'futures' ? getSlWorkingType(bot) : undefined,
    tpWorkingType: market === 'futures' ? getTpWorkingType(bot) : undefined,
    slWorkingType: market === 'futures' ? getSlWorkingType(bot) : undefined,
    skipOrderTelegram: bot.notifyTelegram,
  });
  if (bot.notifyTelegram && market === 'futures') {
    markBinanceBotFill(binanceSym, side);
  }
  void store.refreshBinanceAccount(binanceSym, { force: true });

  const sideLabel = side === 'buy' ? 'LONG' : 'SHORT';
  const envLabel = res.mode === 'mainnet' ? 'LIVE' : 'TEST';
  const tpSlBits: string[] = [];
  if (takeProfit) tpSlBits.push(res.tpOrder ? `TP ${formatPrice(takeProfit, bot.symbol)}` : 'TP ✕');
  if (stopLoss) tpSlBits.push(res.slOrder ? `SL ${formatPrice(stopLoss, bot.symbol)}` : 'SL ✕');
  handleExecutionSuccess(
    bot,
    'binance',
    ev,
    `OPEN ${sideLabel}`,
    res.quantity,
    res.price,
    `[Binance ${envLabel} ${market.toUpperCase()}] Opened ${sideLabel} ${res.quantity} ${binanceSym} @ ${formatPrice(res.price, bot.symbol)}${tpSlBits.length ? ` • ${tpSlBits.join(' / ')}` : ''} (${ev.comment})`
  );
}

async function executeMt5Event(
  bot: StrategyAutoTradeBot,
  ev: PineStrategyEvent,
  livePrice: number
) {
  const store = useTradeStore.getState();
  if (!store.mt5TradingEnabled) {
    handleExecutionError(bot, 'mt5', ev, 'MT5 order execution is disabled in API Settings.');
    return;
  }
  const resolved = resolveMt5TradingSymbol(bot.symbol);
  if (!resolved.supported) {
    handleExecutionError(bot, 'mt5', ev, resolved.reason);
    return;
  }
  let mt5Acct = store.mt5Account;
  if (!mt5Acct || !mt5Acct.connected) {
    mt5Acct = await store.refreshMt5Account({ force: true });
  }
  if (!mt5Acct || !mt5Acct.connected) {
    handleExecutionError(bot, 'mt5', ev, 'MT5 terminal is disconnected.');
    return;
  }
  if (!mt5Acct.tradeAllowed) {
    handleExecutionError(bot, 'mt5', ev, 'MT5 AutoTrading (Algo Trading) is disabled in terminal.');
    return;
  }

  const info = await fetchMt5SymbolInfo(bot.symbol, true);
  const modeTag = mt5Acct.tradeMode === 'real' ? 'LIVE' : 'DEMO';

  // Close event
  if (ev.kind === 'close_long' || ev.kind === 'close_short') {
    const targetSide: OrderSide = ev.kind === 'close_long' ? 'buy' : 'sell';
    const closeRes = await closeMt5Position({
      symbol: bot.symbol,
      side: targetSide,
      magic: MT5_MAGIC_BOT,
      comment: 'TV-Bot',
    });
    if (closeRes.closedCount === 0) {
      recordLog(bot, 'mt5', {
        eventKind: ev.kind,
        action: 'close',
        status: 'skipped',
        price: livePrice > 0 ? livePrice : ev.price,
        comment: ev.comment,
        message: `Skipped ${ev.kind}: no open MT5 ${targetSide === 'buy' ? 'LONG' : 'SHORT'} position on ${info.mt5Symbol}`,
      });
      return;
    }
    void store.refreshMt5Account({ force: true });
    handleExecutionSuccess(
      bot,
      'mt5',
      ev,
      `CLOSE ${targetSide === 'buy' ? 'LONG' : 'SHORT'}`,
      closeRes.closedVolume,
      closeRes.price,
      `[MT5 ${modeTag}] Closed ${closeRes.closedVolume} lot (${closeRes.closedCount} pos) ${info.mt5Symbol} @ ${formatPrice(closeRes.price, bot.symbol)} (${ev.comment})`
    );
    return;
  }

  // Entry event: auto-reverse opposite side positions
  const side: OrderSide = ev.kind === 'entry_long' ? 'buy' : 'sell';
  const oppSide: OrderSide = side === 'buy' ? 'sell' : 'buy';
  await closeMt5Position({
    symbol: bot.symbol,
    side: oppSide,
    magic: MT5_MAGIC_BOT,
    comment: 'TV-BotRev',
  });

  const refPrice =
    side === 'buy'
      ? info.ask || livePrice || ev.price
      : info.bid || livePrice || ev.price;

  let rawLots = 0;
  if (bot.sizingMode === 'quantity') {
    rawLots = Math.max(0, Number(bot.quantity) || 0);
  } else if (bot.sizingMode === 'risk_usd') {
    if (!bot.useSlPct || bot.slPct <= 0 || refPrice <= 0) {
      handleExecutionError(
        bot,
        'mt5',
        ev,
        'Risk $ sizing on MT5 requires enabling SL % (> 0).'
      );
      return;
    }
    const slDist = refPrice * (bot.slPct / 100);
    const tickVal = info.tickValueLoss || info.tickValue;
    const riskPerLot =
      info.tickSize > 0 && tickVal > 0
        ? (slDist / info.tickSize) * tickVal
        : slDist * (info.contractSize || 1);
    if (riskPerLot <= 0) {
      handleExecutionError(bot, 'mt5', ev, 'Unable to compute MT5 risk per lot.');
      return;
    }
    rawLots = Math.max(0, Number(bot.riskUsd ?? 25) || 0) / riskPerLot;
  } else if (bot.sizingMode === 'margin_usd') {
    if (info.marginPerLot <= 0) {
      handleExecutionError(bot, 'mt5', ev, 'MT5 margin per lot unavailable for this symbol.');
      return;
    }
    rawLots = Math.max(0, Number(bot.marginUsd) || 0) / info.marginPerLot;
  } else {
    // balance_pct
    if (info.marginPerLot <= 0) {
      handleExecutionError(bot, 'mt5', ev, 'MT5 margin per lot unavailable for this symbol.');
      return;
    }
    rawLots =
      ((Math.max(0, mt5Acct.freeMargin) * Math.max(0, Number(bot.balancePct) || 0)) / 100) /
      info.marginPerLot;
  }

  const lots = roundMt5Lots(rawLots, info, 'floor');
  if (!Number.isFinite(lots) || lots <= 0 || lots < info.volumeMin) {
    handleExecutionError(
      bot,
      'mt5',
      ev,
      `Lot ${lots} is below minimum ${info.volumeMin} (${info.mt5Symbol}, step ${info.volumeStep}).`
    );
    return;
  }

  const rawTp =
    bot.useTpPct && bot.tpPct > 0 && refPrice > 0
      ? roundMt5Price(
          side === 'buy'
            ? refPrice * (1 + bot.tpPct / 100)
            : refPrice * (1 - bot.tpPct / 100),
          info
        )
      : undefined;
  const rawSl =
    bot.useSlPct && bot.slPct > 0 && refPrice > 0
      ? roundMt5Price(
          side === 'buy'
            ? refPrice * (1 - bot.slPct / 100)
            : refPrice * (1 + bot.slPct / 100),
          info
        )
      : undefined;

  const res = await placeMt5Order({
    symbol: bot.symbol,
    side,
    type: 'market',
    volume: lots,
    sl: rawSl,
    tp: rawTp,
    magic: MT5_MAGIC_BOT,
    comment: 'TV-Bot',
  });
  void store.refreshMt5Account({ force: true });

  const sideLabel = side === 'buy' ? 'LONG' : 'SHORT';
  const tpSlBits: string[] = [];
  if (res.tp > 0) tpSlBits.push(`TP ${formatPrice(res.tp, bot.symbol)}`);
  if (res.sl > 0) tpSlBits.push(`SL ${formatPrice(res.sl, bot.symbol)}`);
  handleExecutionSuccess(
    bot,
    'mt5',
    ev,
    `OPEN ${sideLabel}`,
    res.volume,
    res.price,
    `[MT5 ${modeTag}] Opened ${sideLabel} ${res.volume} lot ${res.mt5Symbol} @ ${formatPrice(res.price, bot.symbol)}${tpSlBits.length ? ` • ${tpSlBits.join(' / ')}` : ''} (${ev.comment})`
  );
}

export async function evaluateAndExecuteAutoTradeBots(
  symbol: string,
  interval: Interval,
  candles: Candle[],
  isBarClose: boolean
): Promise<void> {
  if (candles.length < 2) return;
  const upperSym = symbol.toUpperCase();
  const state = useTradeStore.getState();
  const candidates = state.autoTradeBots.filter(
    (b) => b.enabled && b.symbol === upperSym && b.interval === interval
  );
  if (candidates.length === 0) return;

  const lastBarConfirmed = isBarClose
    ? false
    : getSymbolCandles(upperSym, interval)?.lastBarConfirmed ??
      estimateLastBarConfirmed(candles, interval);

  const workerScripts: {
    indicatorId: string;
    code: string;
    inputOverrides?: Record<string, number | boolean | string>;
    skipStrategyReport: boolean;
  }[] = [];
  const mtfCandles: Record<string, Candle[]> = {};
  for (const bot of candidates) {
    if (inFlightBotIds.has(bot.id)) continue;
    if (bot.timing === 'on_bar_close' && !isBarClose) continue;
    const evalIdx =
      bot.timing === 'on_bar_close' || isBarClose ? candles.length - 2 : candles.length - 1;
    if (evalIdx < 1) continue;
    const evalBar = candles[evalIdx];
    const minBarTime = bot.lastProcessedBarTime ?? 0;
    if (evalBar.time < minBarTime) continue;
    if (bot.timing === 'on_bar_close' && bot.lastProcessedBarTime === evalBar.time) continue;
    const snap = bot.indicatorSnapshot;
    const code =
      snap.type === 'PINE' && snap.pineCode
        ? snap.pineCode
        : snap.type === 'VOL_24H'
        ? BUILTIN_24H_VOLUME_PINE_CODE
        : '';
    if (!code) continue;
    const reqTfs = extractRequestedTimeframes(code, snap.pineInputs);
    for (const tf of reqTfs) {
      if (mtfCandles[tf]) continue;
      const cached = getSymbolCandles(upperSym, tf as Interval)?.candles;
      if (cached && cached.length > 0) mtfCandles[tf] = cached;
    }
    workerScripts.push({
      indicatorId: bot.id,
      code,
      inputOverrides: snap.pineInputs,
      skipStrategyReport: true,
    });
  }
  const precomputedEvals: Map<string, PineEvalResult> | null =
    workerScripts.length > 0
      ? await runPineEvalInWorker({
          scope: 'autotrade',
          symbol: upperSym,
          interval,
          lastBarConfirmed,
          candles,
          mtfCandles: Object.keys(mtfCandles).length > 0 ? mtfCandles : undefined,
          scripts: workerScripts,
        })
      : null;

  // Worker eval was superseded by a newer tick — skip instead of running Pine synchronously on main thread
  if (workerScripts.length > 0 && precomputedEvals === null) {
    return;
  }

  for (const bot of candidates) {
    if (inFlightBotIds.has(bot.id)) continue;
    if (bot.timing === 'on_bar_close' && !isBarClose) continue;

    const evalIdx =
      bot.timing === 'on_bar_close' || isBarClose ? candles.length - 2 : candles.length - 1;
    if (evalIdx < 1) continue;

    const evalBar = candles[evalIdx];
    const minBarTime = bot.lastProcessedBarTime ?? 0;
    if (evalBar.time < minBarTime) continue;
    if (bot.timing === 'on_bar_close' && bot.lastProcessedBarTime === evalBar.time) continue;

    const evalRes = computeIndicatorEvaluation(bot.indicatorSnapshot, candles, {
      symbol: upperSym,
      interval,
      lastBarConfirmed,
      precomputedEval: precomputedEvals?.get(bot.id),
    });
    const barEvents = evalRes.strategyEvents.filter((e) => e.time === evalBar.time);
    if (barEvents.length === 0) continue;

    const seenKeys = new Set(bot.processedEventKeys ?? []);
    const lastIdxOnSameBar =
      bot.lastProcessedBarTime === evalBar.time && bot.lastProcessedEventKey
        ? Number(bot.lastProcessedEventKey.split(':')[1])
        : NaN;

    const freshEvents = barEvents.filter((ev) => {
      if (seenKeys.has(ev.eventKey)) return false;
      if (bot.lastProcessedEventKey && ev.eventKey === bot.lastProcessedEventKey) return false;
      if (Number.isFinite(lastIdxOnSameBar)) {
        const curIdx = Number(ev.eventKey.split(':')[1]);
        if (Number.isFinite(curIdx) && curIdx <= lastIdxOnSameBar) return false;
      }
      return true;
    });

    if (freshEvents.length === 0) continue;

    // Immediately advance cursor before awaiting broker API calls to prevent duplicate orders
    const nextKeys = [
      ...(bot.processedEventKeys ?? []),
      ...freshEvents.map((e) => e.eventKey),
    ].slice(-MAX_PROCESSED_KEYS);
    const lastFresh = freshEvents[freshEvents.length - 1];
    state.updateAutoTradeBot(bot.id, {
      lastProcessedBarTime: evalBar.time,
      lastProcessedEventKey: lastFresh.eventKey,
      processedEventKeys: nextKeys,
    });

    inFlightBotIds.add(bot.id);
    try {
      const livePrice =
        useTradeStore.getState().tickers[upperSym]?.price ??
        candles[candles.length - 1]?.close ??
        evalBar.close;

      for (const ev of freshEvents) {
        const latestState = useTradeStore.getState();
        const latestBot = latestState.autoTradeBots.find((b) => b.id === bot.id);
        if (!latestBot || !latestBot.enabled) break;

        const effectiveBroker: TradingBroker = latestState.isAdminSession
          ? latestBot.broker
          : 'paper';

        // Direction filter applies to entry orders
        if (ev.kind === 'entry_long' && latestBot.direction === 'short_only') {
          recordLog(latestBot, effectiveBroker, {
            eventKind: ev.kind,
            action: 'buy',
            status: 'skipped',
            price: livePrice,
            comment: ev.comment,
            message: 'Skipped LONG entry (bot set to Short Only)',
          });
          continue;
        }
        if (ev.kind === 'entry_short' && latestBot.direction === 'long_only') {
          recordLog(latestBot, effectiveBroker, {
            eventKind: ev.kind,
            action: 'sell',
            status: 'skipped',
            price: livePrice,
            comment: ev.comment,
            message: 'Skipped SHORT entry (bot set to Long Only)',
          });
          continue;
        }

        try {
          if (effectiveBroker === 'mt5') {
            await executeMt5Event(latestBot, ev, livePrice);
          } else if (effectiveBroker === 'binance') {
            await executeBinanceEvent(latestBot, ev, livePrice);
          } else {
            await executePaperEvent(latestBot, ev, livePrice);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Auto-trade execution failed';
          handleExecutionError(latestBot, effectiveBroker, ev, msg);
        }
      }
    } finally {
      inFlightBotIds.delete(bot.id);
    }
  }
}
