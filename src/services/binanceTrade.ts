import { getSymbolInfo } from '../constants/markets';
import { useTradeStore } from '../store/useTradeStore';
import type {
  BinanceAccountSnapshot,
  BinanceConfigStatus,
  BinanceEnvMode,
  BinanceMarginType,
  BinanceMarketType,
  BinanceSymbolFilters,
  BinanceWorkingType,
  DrawingObject,
  OrderSide,
  OrderType,
  PositionOrderSettings,
} from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { playChime } from '../utils/sound';
import {
  DEFAULT_MT5_POSITION_ORDER_SETTINGS,
  computeMt5PositionOrderParams,
  fetchMt5SymbolInfo,
  placeMt5Order,
  resolveEffectiveBrokerForSymbol,
  resolveMt5TradingSymbol,
  resolveOrderSettingsForBroker,
} from './mt5Trade';
import { markBinanceManualClose, sendTelegramOrderNotification } from './notifications';

export const BREAKEVEN_ENTRY_FEE_RATE = 0.0005; // 0.05% taker/buffer
export const BREAKEVEN_EXIT_FEE_RATE = 0.0002; // 0.02% maker
export const BREAKEVEN_TOTAL_FEE_PCT = 0.07; // 0.05% + 0.02%

export const DEFAULT_POSITION_ORDER_SETTINGS: PositionOrderSettings = {
  broker: 'binance',
  marketType: 'futures',
  orderType: 'limit',
  sizingMode: 'risk_usd',
  riskUsd: 25,
  riskPct: 1,
  defaultSlPct: 1,
  marginUsd: 50,
  quantity: 0.01,
  leverage: 10,
  marginType: 'ISOLATED',
  attachTp: true,
  attachSl: true,
  breakevenOnSl: false,
  workingType: 'MARK_PRICE',
  tpWorkingType: 'CONTRACT_PRICE',
  slWorkingType: 'MARK_PRICE',
  mt5: { ...DEFAULT_MT5_POSITION_ORDER_SETTINGS },
};

export function getTpWorkingType(
  settings?: Partial<Pick<PositionOrderSettings, 'tpWorkingType'>>
): BinanceWorkingType {
  return settings?.tpWorkingType === 'MARK_PRICE' ? 'MARK_PRICE' : 'CONTRACT_PRICE';
}

export function getSlWorkingType(
  settings?: Partial<Pick<PositionOrderSettings, 'slWorkingType' | 'workingType'>>
): BinanceWorkingType {
  if (settings?.slWorkingType === 'CONTRACT_PRICE') return 'CONTRACT_PRICE';
  if (settings?.slWorkingType === 'MARK_PRICE') return 'MARK_PRICE';
  return settings?.workingType === 'CONTRACT_PRICE' ? 'CONTRACT_PRICE' : 'MARK_PRICE';
}

export interface BinanceRequestError extends Error {
  status?: number;
  code?: number;
  retryAfterSec?: number;
  retryAfterMs?: number;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: number;
    retryAfterSec?: number;
    retryAfterMs?: number;
  } & T;
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as BinanceRequestError;
    err.status = res.status;
    if (typeof data.code === 'number') err.code = data.code;
    const headerRetryAfter = res.headers.get('retry-after');
    const parsedHeaderSec = headerRetryAfter ? Number(headerRetryAfter) : NaN;
    if (typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
      err.retryAfterSec = data.retryAfterSec;
    } else if (Number.isFinite(parsedHeaderSec) && parsedHeaderSec > 0) {
      err.retryAfterSec = parsedHeaderSec;
    }
    if (typeof data.retryAfterMs === 'number' && data.retryAfterMs > 0) {
      err.retryAfterMs = data.retryAfterMs;
    } else if (err.retryAfterSec) {
      err.retryAfterMs = Date.now() + err.retryAfterSec * 1000;
    }
    throw err;
  }
  return data;
}

export function fetchBinanceConfig(): Promise<BinanceConfigStatus> {
  return requestJson<BinanceConfigStatus>('/api/binance-trade/config', { method: 'GET' });
}

export function saveBinanceConfig(payload: {
  apiKey?: string;
  apiSecret?: string;
  mode?: BinanceEnvMode;
  marketType?: BinanceMarketType;
  defaultLeverage?: number;
  marginType?: BinanceMarginType;
  workingType?: BinanceWorkingType;
  tpWorkingType?: BinanceWorkingType;
  slWorkingType?: BinanceWorkingType;
}): Promise<BinanceConfigStatus> {
  return requestJson<BinanceConfigStatus>('/api/binance-trade/config', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function clearBinanceConfig(): Promise<BinanceConfigStatus> {
  return requestJson<BinanceConfigStatus>('/api/binance-trade/config', {
    method: 'DELETE',
  });
}

export interface BinanceTestResult {
  ok: boolean;
  mode: BinanceEnvMode;
  marketType: BinanceMarketType;
  availableBalance?: number;
  walletBalance?: number;
  canTrade?: boolean;
  dualSidePosition?: boolean;
  error?: string;
}

export function testBinanceConnection(payload?: {
  apiKey?: string;
  apiSecret?: string;
  mode?: BinanceEnvMode;
  marketType?: BinanceMarketType;
}): Promise<BinanceTestResult> {
  return requestJson<BinanceTestResult>('/api/binance-trade/test', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

const symbolInfoCache = new Map<string, { data: BinanceSymbolFilters; ts: number }>();

export async function fetchBinanceSymbolInfo(
  symbol: string,
  market: BinanceMarketType,
  mode?: BinanceEnvMode,
  bypassCache = false
): Promise<BinanceSymbolFilters> {
  const key = `${symbol.toUpperCase()}:${market}:${mode || 'default'}`;
  const cached = symbolInfoCache.get(key);
  if (!bypassCache && cached && Date.now() - cached.ts < 60_000) {
    return cached.data;
  }
  const qs = new URLSearchParams({ symbol: symbol.toUpperCase(), market });
  if (mode) qs.set('mode', mode);
  const data = await requestJson<BinanceSymbolFilters>(
    `/api/binance-trade/symbol-info?${qs.toString()}`,
    { method: 'GET' }
  );
  symbolInfoCache.set(key, { data, ts: Date.now() });
  return data;
}

export function fetchBinanceAccount(
  market?: BinanceMarketType,
  symbol?: string,
  options?: { includeTrades?: boolean; force?: boolean }
): Promise<BinanceAccountSnapshot> {
  const qs = new URLSearchParams();
  if (market) qs.set('market', market);
  if (symbol) qs.set('symbol', symbol);
  if (options?.includeTrades) qs.set('includeTrades', '1');
  if (options?.force) qs.set('force', '1');
  const query = qs.toString();
  return requestJson<BinanceAccountSnapshot>(
    `/api/binance-trade/account${query ? `?${query}` : ''}`,
    { method: 'GET' }
  );
}

export interface BinanceOrderResponse {
  ok: boolean;
  market: BinanceMarketType;
  mode: BinanceEnvMode;
  symbol: string;
  side: 'BUY' | 'SELL';
  type: 'MARKET' | 'LIMIT';
  quantity: number;
  price: number;
  leverage?: number;
  order: Record<string, unknown>;
  tpOrder?: Record<string, unknown> | null;
  slOrder?: Record<string, unknown> | null;
  warnings: string[];
}

export async function placeBinanceOrder(payload: {
  symbol: string;
  market: BinanceMarketType;
  side: 'BUY' | 'SELL';
  type: 'MARKET' | 'LIMIT';
  quantity: number;
  price?: number;
  takeProfit?: number;
  stopLoss?: number;
  breakevenOnSl?: boolean;
  leverage?: number;
  marginType?: BinanceMarginType;
  workingType?: BinanceWorkingType;
  tpWorkingType?: BinanceWorkingType;
  slWorkingType?: BinanceWorkingType;
  skipOrderTelegram?: boolean;
}): Promise<BinanceOrderResponse> {
  const { skipOrderTelegram, ...body } = payload;
  const res = await requestJson<BinanceOrderResponse>('/api/binance-trade/order', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (res.ok && payload.market === 'spot' && payload.type === 'MARKET' && !skipOrderTelegram) {
    const spotOrderId = res.order?.orderId ?? res.order?.clientOrderId;
    sendTelegramOrderNotification(useTradeStore.getState().telegramConfig, {
      event: 'fill_market',
      broker: 'binance',
      envLabel: res.mode === 'mainnet' ? 'LIVE' : 'TESTNET',
      symbol: res.symbol,
      side: res.side === 'BUY' ? 'buy' : 'sell',
      qty: res.quantity,
      entryPrice: res.price,
      takeProfit: payload.takeProfit,
      stopLoss: payload.stopLoss,
      timestamp: Date.now(),
      ...(spotOrderId !== undefined && spotOrderId !== null && String(spotOrderId).trim()
        ? {
            dedupKey: `bn-order:spot:${res.mode}:${res.symbol.toUpperCase()}:${String(spotOrderId)}`,
            dedupTtlMs: 86_400_000,
          }
        : {}),
    });
  }
  return res;
}

export function closeBinancePosition(payload: {
  symbol: string;
  positionSide?: string;
  quantity?: number;
  cancelOpenOrders?: boolean;
}): Promise<{ ok: boolean; order: Record<string, unknown> }> {
  markBinanceManualClose(payload.symbol, payload.positionSide);
  return requestJson('/api/binance-trade/close-position', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function cancelBinanceOrder(payload: {
  symbol: string;
  market: BinanceMarketType;
  orderId?: string;
  algoId?: string;
}): Promise<{ ok: boolean; canceledLinkedCount?: number }> {
  return requestJson('/api/binance-trade/order', {
    method: 'DELETE',
    body: JSON.stringify(payload),
  });
}

export function modifyBinanceLimitOrder(payload: {
  symbol: string;
  market: BinanceMarketType;
  orderId: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
}): Promise<{ ok: boolean; order: Record<string, unknown>; price: number }> {
  return requestJson('/api/binance-trade/order', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function setBinancePositionTpSl(payload: {
  symbol: string;
  side: OrderSide;
  positionSide?: string;
  quantity: number;
  kind: 'tp' | 'sl';
  price: number | null;
  entryPrice?: number;
  breakevenOnSl?: boolean;
  workingType?: BinanceWorkingType;
}): Promise<{ ok: boolean; order?: Record<string, unknown> | null; orderMode?: string; breakevenPrice?: number }> {
  return requestJson('/api/binance-trade/position-tpsl', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function resolveBinanceTradingSymbol(chartSymbol: string):
  | { supported: true; binanceSymbol: string; suggestedMarket: BinanceMarketType }
  | { supported: false; reason: string } {
  const info = getSymbolInfo(chartSymbol);
  if (info.source === 'binance_fapi') {
    return {
      supported: true,
      binanceSymbol: info.providerSymbol.toUpperCase(),
      suggestedMarket: 'futures',
    };
  }
  if (info.source === 'binance_spot') {
    return {
      supported: true,
      binanceSymbol: info.providerSymbol.toUpperCase(),
      suggestedMarket: 'spot',
    };
  }
  return {
    supported: false,
    reason: `${chartSymbol} (${info.exchange}) is not a Binance Spot or USDⓈ-M Futures pair.`,
  };
}

function getStepDecimals(stepStr: string): number {
  const raw = String(stepStr || '').trim();
  if (!raw) return 0;
  if (/[eE]/.test(raw)) {
    const expNum = Number(raw.toLowerCase().split('e')[1]);
    const mantissa = raw.toLowerCase().split('e')[0];
    const fracLen = (mantissa.split('.')[1] || '').replace(/0+$/, '').length;
    return Math.max(0, fracLen - expNum);
  }
  const dotIdx = raw.indexOf('.');
  if (dotIdx === -1) return 0;
  return raw.slice(dotIdx + 1).replace(/0+$/, '').length;
}

export function roundByStep(
  value: number,
  stepStr: string,
  mode: 'nearest' | 'floor' | 'ceil' = 'nearest'
): number {
  const step = Number(stepStr);
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(step) || step <= 0) return value;
  const decimals = Math.min(getStepDecimals(stepStr), 12);
  const factor = Math.pow(10, decimals);
  const units =
    mode === 'floor'
      ? Math.floor(value / step + 1e-9)
      : mode === 'ceil'
      ? Math.ceil(value / step - 1e-9)
      : Math.round(value / step);
  return Math.round(units * step * factor) / factor;
}

export function computeBreakevenPrice(
  entryPrice: number,
  side: OrderSide,
  tickSize?: string | null
): number {
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return 0;
  const raw =
    side === 'buy'
      ? (entryPrice * (1 + BREAKEVEN_ENTRY_FEE_RATE)) / (1 - BREAKEVEN_EXIT_FEE_RATE)
      : (entryPrice * (1 - BREAKEVEN_ENTRY_FEE_RATE)) / (1 + BREAKEVEN_EXIT_FEE_RATE);
  const mode: 'ceil' | 'floor' = side === 'buy' ? 'ceil' : 'floor';
  if (tickSize && Number(tickSize) > 0) {
    return roundByStep(raw, tickSize, mode);
  }
  const fallbackDecimals = entryPrice >= 1000 ? 2 : entryPrice >= 1 ? 4 : 6;
  const factor = Math.pow(10, fallbackDecimals);
  return (mode === 'ceil' ? Math.ceil(raw * factor - 1e-9) : Math.floor(raw * factor + 1e-9)) / factor;
}

export function isSlOnLossSide(side: OrderSide, slPrice: number, bePrice: number): boolean {
  if (!Number.isFinite(slPrice) || !Number.isFinite(bePrice) || bePrice <= 0) return false;
  return side === 'buy' ? slPrice < bePrice - 1e-12 : slPrice > bePrice + 1e-12;
}

export interface ComputedPositionOrder {
  side: OrderSide;
  orderType: OrderType;
  entryPrice: number;
  takeProfit?: number;
  stopLoss?: number;
  breakevenPrice?: number;
  slUsesBreakeven?: boolean;
  rawQty: number;
  qty: number;
  notional: number;
  estMargin: number;
  estProfitUsd: number;
  estProfitPct: number;
  estLossUsd: number;
  estLossPct: number;
  rr: number | null;
  leverage: number;
  errors: string[];
  warnings: string[];
}

export function computePositionOrderParams(
  drawing: DrawingObject,
  settings: PositionOrderSettings,
  livePrice: number,
  availableBalance: number,
  filters?: BinanceSymbolFilters | null,
  overrideOrderType?: OrderType
): ComputedPositionOrder {
  const side: OrderSide = drawing.tool === 'long_position' ? 'buy' : 'sell';
  const orderType: OrderType = overrideOrderType ?? settings.orderType;
  const errors: string[] = [];
  const warnings: string[] = [];

  const drawEntry = drawing.points[0]?.price ?? 0;
  const drawTp = drawing.points[1]?.price ?? 0;
  const drawSl = drawing.points[2]?.price ?? 0;

  let entryPrice = orderType === 'market' && livePrice > 0 ? livePrice : drawEntry;
  let takeProfit = settings.attachTp && drawTp > 0 ? drawTp : undefined;
  let stopLoss = settings.attachSl && drawSl > 0 ? drawSl : undefined;

  if (filters) {
    entryPrice = roundByStep(entryPrice, filters.tickSize, 'nearest');
    if (takeProfit !== undefined) {
      takeProfit = roundByStep(takeProfit, filters.tickSize, 'nearest');
    }
    if (stopLoss !== undefined) {
      stopLoss = roundByStep(stopLoss, filters.tickSize, 'nearest');
    }
  }

  const effectiveLeverage =
    settings.broker === 'binance' && settings.marketType === 'futures'
      ? Math.max(1, Math.min(125, Math.round(settings.leverage || 1)))
      : 1;

  // Risk distance uses actual SL when present, falling back to drawn SL distance
  const refSl = stopLoss ?? (drawSl > 0 ? drawSl : undefined);
  const riskPerUnit = refSl !== undefined ? Math.abs(entryPrice - refSl) : 0;

  let rawQty = 0;
  if (settings.sizingMode === 'risk_usd') {
    if (riskPerUnit <= 0) {
      errors.push('Cannot calculate quantity from Risk $: Entry and SL are identical.');
    } else {
      rawQty = Math.max(0, settings.riskUsd) / riskPerUnit;
    }
  } else if (settings.sizingMode === 'risk_pct') {
    if (riskPerUnit <= 0) {
      errors.push('Cannot calculate quantity from Risk %: Entry and SL are identical.');
    } else if (availableBalance <= 0) {
      errors.push('Available balance is $0 — cannot calculate Risk %.');
    } else {
      rawQty = (availableBalance * (Math.max(0, settings.riskPct) / 100)) / riskPerUnit;
    }
  } else if (settings.sizingMode === 'margin_usd') {
    if (entryPrice <= 0) {
      errors.push('Invalid entry price.');
    } else {
      rawQty = (Math.max(0, settings.marginUsd) * effectiveLeverage) / entryPrice;
    }
  } else {
    rawQty = Math.max(0, settings.quantity);
  }

  const qty = filters ? roundByStep(rawQty, filters.stepSize, 'floor') : Number(rawQty.toFixed(6));
  const notional = qty * entryPrice;
  const estMargin = effectiveLeverage > 0 ? notional / effectiveLeverage : notional;

  const estProfitUsd =
    takeProfit !== undefined
      ? Math.max(0, side === 'buy' ? (takeProfit - entryPrice) * qty : (entryPrice - takeProfit) * qty)
      : 0;
  const estLossUsd =
    stopLoss !== undefined
      ? Math.max(0, side === 'buy' ? (entryPrice - stopLoss) * qty : (stopLoss - entryPrice) * qty)
      : 0;
  const estProfitPct = estMargin > 0 ? (estProfitUsd / estMargin) * 100 : 0;
  const estLossPct = estMargin > 0 ? (estLossUsd / estMargin) * 100 : 0;
  const rr = estLossUsd > 0 ? estProfitUsd / estLossUsd : null;

  if (settings.broker === 'binance' && settings.marketType === 'spot' && side === 'sell') {
    errors.push('Spot market does not support Short positions. Switch to Futures.');
  }

  if (orderType === 'limit' && livePrice > 0) {
    if (side === 'buy' && entryPrice > livePrice) {
      warnings.push('Limit BUY is above live price and will fill immediately as taker.');
    } else if (side === 'sell' && entryPrice < livePrice) {
      warnings.push('Limit SELL is below live price and will fill immediately as taker.');
    }
  }

  if (
    settings.broker === 'binance' &&
    settings.marketType === 'spot' &&
    orderType === 'limit' &&
    (takeProfit !== undefined || stopLoss !== undefined)
  ) {
    warnings.push('Spot TP/SL can only be auto-attached for Market Buy orders.');
  }

  if (filters) {
    if (qty <= 0 || qty < filters.minQty) {
      errors.push(`Qty ${qty} is below minimum lot ${filters.minQty} (${filters.symbol}).`);
    }
    if (notional < filters.minNotional) {
      errors.push(
        `Order value $${notional.toFixed(2)} is below min notional $${filters.minNotional}.`
      );
    }
  } else if (qty <= 0) {
    errors.push('Calculated quantity must be greater than 0.');
  }

  if (availableBalance > 0 && estMargin > availableBalance) {
    warnings.push(
      `Est. margin $${estMargin.toFixed(2)} exceeds available balance $${availableBalance.toFixed(2)}.`
    );
  }

  let breakevenPrice: number | undefined;
  let slUsesBreakeven = false;
  if (settings.breakevenOnSl && stopLoss !== undefined && entryPrice > 0) {
    const bePrice = computeBreakevenPrice(entryPrice, side, filters?.tickSize);
    if (bePrice > 0 && isSlOnLossSide(side, stopLoss, bePrice)) {
      breakevenPrice = bePrice;
      slUsesBreakeven = true;
    }
  }

  return {
    side,
    orderType,
    entryPrice,
    takeProfit,
    stopLoss,
    breakevenPrice,
    slUsesBreakeven,
    rawQty,
    qty,
    notional,
    estMargin,
    estProfitUsd,
    estProfitPct,
    estLossUsd,
    estLossPct,
    rr,
    leverage: effectiveLeverage,
    errors,
    warnings,
  };
}

export interface QuickLimitOrderCalc {
  qty: number;
  price: number;
  slDist: number;
  riskLabel: string;
  notional: number;
  estMargin: number;
  errors: string[];
}

export function computeQuickLimitOrderParams(params: {
  symbol: string;
  side: OrderSide;
  limitPrice: number;
  settings: PositionOrderSettings;
  broker: 'paper' | 'binance';
  availableBalance: number;
  filters?: BinanceSymbolFilters | null;
}): QuickLimitOrderCalc {
  const { symbol, side, limitPrice, settings, broker, availableBalance, filters } = params;
  const errors: string[] = [];
  const price = filters ? roundByStep(limitPrice, filters.tickSize, 'nearest') : limitPrice;
  const defaultSlPct = Math.max(0.05, Number(settings.defaultSlPct ?? 1) || 1);
  const slDist = price > 0 ? price * (defaultSlPct / 100) : 0;
  const lev =
    broker === 'binance' && settings.marketType === 'futures'
      ? Math.max(1, Math.min(125, Math.round(settings.leverage || 1)))
      : 1;

  let rawQty = 0;
  let riskLabel = '';
  if (settings.sizingMode === 'risk_usd') {
    riskLabel = `Risk $${settings.riskUsd} (SL ${defaultSlPct}%)`;
    if (slDist <= 0) {
      errors.push('Invalid price for risk calculation.');
    } else {
      rawQty = Math.max(0, settings.riskUsd) / slDist;
    }
  } else if (settings.sizingMode === 'risk_pct') {
    riskLabel = `Risk ${settings.riskPct}% (SL ${defaultSlPct}%)`;
    if (slDist <= 0) {
      errors.push('Invalid price for risk calculation.');
    } else if (availableBalance <= 0) {
      errors.push('Available balance is $0 — cannot calculate Risk %.');
    } else {
      rawQty = ((availableBalance * Math.max(0, settings.riskPct)) / 100) / slDist;
    }
  } else if (settings.sizingMode === 'margin_usd') {
    riskLabel = `Margin $${settings.marginUsd}${lev > 1 ? ` × ${lev}x` : ''}`;
    if (price <= 0) {
      errors.push('Invalid limit price.');
    } else {
      rawQty = (Math.max(0, settings.marginUsd) * lev) / price;
    }
  } else {
    riskLabel = `Fixed Qty ${settings.quantity}`;
    rawQty = Math.max(0, settings.quantity);
  }

  let qty = 0;
  if (filters) {
    qty = roundByStep(rawQty, filters.stepSize, 'floor');
  } else if (price >= 10000) {
    qty = Number(rawQty.toFixed(5));
  } else if (price >= 1000) {
    qty = Number(rawQty.toFixed(4));
  } else if (price >= 10) {
    qty = Number(rawQty.toFixed(3));
  } else if (price >= 1) {
    qty = Number(rawQty.toFixed(2));
  } else {
    qty = Number(rawQty.toFixed(0));
  }
  if (!Number.isFinite(qty) || qty < 0) qty = 0;

  const notional = qty * price;
  const estMargin = lev > 0 ? notional / lev : notional;

  if (broker === 'binance' && settings.marketType === 'spot' && side === 'sell') {
    errors.push('Spot market does not support Short Limit orders. Switch to Futures.');
  }
  if (filters) {
    if (qty <= 0 || qty < filters.minQty) {
      errors.push(`Qty ${qty} is below minimum lot ${filters.minQty} (${filters.symbol}).`);
    }
    if (notional < filters.minNotional) {
      errors.push(
        `Order value $${notional.toFixed(2)} is below min notional $${filters.minNotional}.`
      );
    }
  } else if (qty <= 0) {
    errors.push(`Calculated quantity is 0 for ${symbol}. Check Risk/Size settings.`);
  }

  return {
    qty,
    price,
    slDist,
    riskLabel,
    notional,
    estMargin,
    errors,
  };
}

export async function executePositionDrawingOrder(
  drawing: DrawingObject,
  overrideOrderType?: OrderType
): Promise<{ ok: boolean; error?: string }> {
  const store = useTradeStore.getState();
  const settings = store.positionOrderSettings;
  const livePrice = store.tickers[drawing.symbol]?.price ?? 0;

  if (drawing.points.length < 3) {
    store.pushNotification('Order failed', 'Position drawing is missing TP/SL points.', 'info');
    return { ok: false, error: 'Missing points' };
  }

  // Effective broker with dual Binance+MT5 hybrid routing
  const effectiveBroker = resolveEffectiveBrokerForSymbol({
    symbol: drawing.symbol,
    preferredBroker: settings.broker,
    isAdmin: store.isAdminSession,
    mt5TradingEnabled: store.mt5TradingEnabled,
  });
  const effectiveSettings = resolveOrderSettingsForBroker(settings, effectiveBroker);
  const orderType = overrideOrderType ?? effectiveSettings.orderType;

  if (effectiveBroker === 'paper') {
    const computed = computePositionOrderParams(
      drawing,
      { ...settings, broker: 'paper' },
      livePrice,
      store.balance,
      null,
      orderType
    );
    if (computed.errors.length > 0) {
      store.pushNotification('Paper order failed', computed.errors[0], 'info');
      return { ok: false, error: computed.errors[0] };
    }
    store.setTradingBroker('paper');
    store.placeOrder({
      symbol: drawing.symbol,
      side: computed.side,
      type: orderType,
      qty: computed.qty,
      price: computed.entryPrice,
      takeProfit: computed.takeProfit,
      stopLoss: computed.stopLoss,
      breakevenOnSl: settings.breakevenOnSl,
      openBottomPanel: false,
    });
    store.deleteDrawing(drawing.id);
    return { ok: true };
  }

  // MT5 live/demo execution
  if (effectiveBroker === 'mt5') {
    if (!store.mt5TradingEnabled) {
      const msg = 'MT5 order execution is disabled in API Settings.';
      store.pushNotification('MT5 trading disabled', msg, 'info');
      return { ok: false, error: msg };
    }
    const mt5Resolved = resolveMt5TradingSymbol(drawing.symbol);
    if (!mt5Resolved.supported) {
      store.pushNotification('Symbol not supported on MT5', mt5Resolved.reason, 'info');
      return { ok: false, error: mt5Resolved.reason };
    }
    let mt5Acct = store.mt5Account;
    if (!mt5Acct || !mt5Acct.connected) {
      mt5Acct = await store.refreshMt5Account({ force: true });
    }
    if (!mt5Acct || !mt5Acct.connected) {
      const msg = 'MT5 Terminal is offline. Start mt5_bridge/server.py and MT5 Terminal.';
      store.pushNotification('MT5 offline', msg, 'info');
      return { ok: false, error: msg };
    }
    if (!mt5Acct.tradeAllowed) {
      const msg = 'MT5 AutoTrading (Algo Trading) is disabled in MT5 Terminal.';
      store.pushNotification('MT5 Algo Trading disabled', msg, 'info');
      return { ok: false, error: msg };
    }
    let mt5Info;
    try {
      mt5Info = await fetchMt5SymbolInfo(drawing.symbol, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch MT5 symbol info';
      store.pushNotification('MT5 order failed', msg, 'info');
      return { ok: false, error: msg };
    }
    const computedMt5 = computeMt5PositionOrderParams(
      drawing,
      effectiveSettings,
      livePrice,
      mt5Acct.freeMargin,
      mt5Info,
      orderType
    );
    if (computedMt5.errors.length > 0) {
      store.pushNotification('MT5 order rejected', computedMt5.errors[0], 'info');
      return { ok: false, error: computedMt5.errors[0] };
    }
    try {
      const res = await placeMt5Order({
        symbol: drawing.symbol,
        side: computedMt5.side,
        type: orderType,
        volume: computedMt5.qty,
        price: orderType === 'limit' ? computedMt5.entryPrice : undefined,
        sl: computedMt5.stopLoss,
        tp: computedMt5.takeProfit,
        comment: 'TV-Pos',
      });
      playChime('order');
      const modeTag = mt5Acct.tradeMode === 'real' ? 'LIVE' : 'DEMO';
      const sideLabel = computedMt5.side === 'buy' ? 'LONG' : 'SHORT';
      const tpSlBits: string[] = [];
      if (res.tp > 0) tpSlBits.push(`TP ${formatPrice(res.tp, drawing.symbol)}`);
      if (res.sl > 0) tpSlBits.push(`SL ${formatPrice(res.sl, drawing.symbol)}`);
      store.pushNotification(
        `MT5 ${modeTag} ${sideLabel} ${orderType.toUpperCase()} · ${res.mt5Symbol}`,
        `${res.volume} lot @ ${formatPrice(res.price, drawing.symbol)}${tpSlBits.length ? ` • ${tpSlBits.join(' / ')}` : ''}`,
        'order'
      );
      store.deleteDrawing(drawing.id);
      store.setTradingBroker('mt5');
      void store.refreshMt5Account({ force: true });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MT5 order request failed';
      store.pushNotification('MT5 order failed', msg, 'info');
      return { ok: false, error: msg };
    }
  }

  // Binance live/testnet execution
  let cfg = store.binanceConfig;
  if (!cfg) {
    try {
      cfg = await store.loadBinanceConfig();
    } catch {
      cfg = null;
    }
  }
  if (!cfg?.configured) {
    store.pushNotification(
      'Binance API not connected',
      'Enter your Binance API Key & Secret to place 1-click orders.',
      'info'
    );
    store.setApiSettingsModalOpen(true);
    return { ok: false, error: 'Not configured' };
  }

  const resolved = resolveBinanceTradingSymbol(drawing.symbol);
  if (!resolved.supported) {
    store.pushNotification('Symbol not supported on Binance', resolved.reason, 'info');
    return { ok: false, error: resolved.reason };
  }

  const market = settings.marketType;
  let availableBalance = store.binanceAccount?.availableBalance ?? 0;
  if (
    settings.sizingMode === 'risk_pct' &&
    (!store.binanceAccount || store.binanceAccount.market !== market)
  ) {
    await store.refreshBinanceAccount(resolved.binanceSymbol);
    availableBalance = useTradeStore.getState().binanceAccount?.availableBalance ?? 0;
  }

  let filters: BinanceSymbolFilters | null = null;
  try {
    filters = await fetchBinanceSymbolInfo(resolved.binanceSymbol, market, cfg.mode);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch symbol filters';
    store.pushNotification('Binance order failed', msg, 'info');
    return { ok: false, error: msg };
  }

  const refPrice = filters.markPrice && filters.markPrice > 0 ? filters.markPrice : livePrice;
  const computed = computePositionOrderParams(
    drawing,
    settings,
    refPrice,
    availableBalance,
    filters,
    orderType
  );
  if (computed.errors.length > 0) {
    store.pushNotification('Binance order rejected', computed.errors[0], 'info');
    return { ok: false, error: computed.errors[0] };
  }

  try {
    const res = await placeBinanceOrder({
      symbol: resolved.binanceSymbol,
      market,
      side: computed.side === 'buy' ? 'BUY' : 'SELL',
      type: orderType === 'market' ? 'MARKET' : 'LIMIT',
      quantity: computed.qty,
      price: orderType === 'limit' ? computed.entryPrice : undefined,
      takeProfit: computed.takeProfit,
      stopLoss: computed.stopLoss,
      breakevenOnSl: settings.breakevenOnSl,
      leverage: market === 'futures' ? settings.leverage : undefined,
      marginType: market === 'futures' ? settings.marginType : undefined,
      workingType: market === 'futures' ? getSlWorkingType(settings) : undefined,
      tpWorkingType: market === 'futures' ? getTpWorkingType(settings) : undefined,
      slWorkingType: market === 'futures' ? getSlWorkingType(settings) : undefined,
    });

    playChime('order');
    const envLabel = res.mode === 'mainnet' ? 'LIVE' : 'TESTNET';
    const sideLabel = computed.side === 'buy' ? 'LONG' : 'SHORT';
    const tpSlBits: string[] = [];
    if (computed.takeProfit) tpSlBits.push(res.tpOrder ? `TP ${formatPrice(computed.takeProfit)}` : 'TP ✕');
    if (computed.stopLoss) {
      if (res.slOrder) {
        tpSlBits.push(
          computed.slUsesBreakeven && computed.breakevenPrice
            ? `SL→BE ${formatPrice(computed.stopLoss)}→${formatPrice(computed.breakevenPrice)}`
            : `SL ${formatPrice(computed.stopLoss)}`
        );
      } else {
        tpSlBits.push('SL ✕');
      }
    }

    store.pushNotification(
      `Binance ${envLabel} ${sideLabel} ${res.type} · ${res.symbol}`,
      `${res.quantity} @ ${formatPrice(res.price)}${tpSlBits.length ? ` • ${tpSlBits.join(' / ')}` : ''}`,
      'order'
    );
    if (res.warnings.length > 0) {
      store.pushNotification(
        `Binance order notice · ${res.symbol}`,
        res.warnings.join(' | '),
        'info'
      );
    }

    store.deleteDrawing(drawing.id);
    store.setTradingBroker('binance');
    void store.refreshBinanceAccount(resolved.binanceSymbol, { force: true });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Binance order request failed';
    store.pushNotification('Binance order failed', msg, 'info');
    return { ok: false, error: msg };
  }
}
