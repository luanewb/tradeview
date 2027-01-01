import { getSymbolInfo } from '../constants/markets';
import type {
  DrawingObject,
  Mt5AccountSnapshot,
  Mt5PositionOrderSettings,
  Mt5SymbolInfo,
  OrderSide,
  OrderType,
  PositionOrderSettings,
  PositionSizingMode,
  TradingBroker,
} from '../types/trading';
import {
  getMt5BridgeStatus,
  isMt5BridgeEnabled,
  isSymbolServedByMt5,
  resolveMt5SymbolForChart,
} from './marketData';

const MT5_BASE = '/api/mt5';
const MT5_TRADING_ENABLED_STORAGE = 'tradeview-mt5-trading-enabled-v1';

export const MT5_MAGIC_MANUAL = 202601;
export const MT5_MAGIC_BOT = 202602;

export const DEFAULT_MT5_POSITION_ORDER_SETTINGS: Mt5PositionOrderSettings = {
  orderType: 'limit',
  sizingMode: 'risk_pct',
  riskUsd: 25,
  riskPct: 1,
  defaultSlPct: 0.5,
  marginUsd: 50,
  quantity: 0.01,
  attachTp: true,
  attachSl: true,
};

const VALID_SIZING_MODES: PositionSizingMode[] = ['risk_usd', 'risk_pct', 'margin_usd', 'quantity'];

export function normalizeMt5OrderSettings(
  raw?: Partial<Mt5PositionOrderSettings> | null,
  fallback?: Partial<Mt5PositionOrderSettings>
): Mt5PositionOrderSettings {
  const base = { ...DEFAULT_MT5_POSITION_ORDER_SETTINGS, ...(fallback ?? {}) };
  const src = raw && typeof raw === 'object' ? raw : {};
  const nonNeg = (val: unknown, fb: number): number =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fb;
  const orderType: OrderType =
    src.orderType === 'market' || src.orderType === 'limit' ? src.orderType : base.orderType;
  const sizingMode: PositionSizingMode = VALID_SIZING_MODES.includes(
    src.sizingMode as PositionSizingMode
  )
    ? (src.sizingMode as PositionSizingMode)
    : base.sizingMode;
  const defaultSlPct =
    typeof src.defaultSlPct === 'number' && Number.isFinite(src.defaultSlPct) && src.defaultSlPct >= 0.05
      ? src.defaultSlPct
      : base.defaultSlPct;
  return {
    orderType,
    sizingMode,
    riskUsd: nonNeg(src.riskUsd, base.riskUsd),
    riskPct: nonNeg(src.riskPct, base.riskPct),
    defaultSlPct,
    marginUsd: nonNeg(src.marginUsd, base.marginUsd),
    quantity: nonNeg(src.quantity, base.quantity),
    attachTp: typeof src.attachTp === 'boolean' ? src.attachTp : base.attachTp,
    attachSl: typeof src.attachSl === 'boolean' ? src.attachSl : base.attachSl,
  };
}

export function getMt5OrderSettings(settings: PositionOrderSettings): Mt5PositionOrderSettings {
  if (settings.mt5 && typeof settings.mt5 === 'object') {
    return normalizeMt5OrderSettings(settings.mt5);
  }
  return normalizeMt5OrderSettings(settings);
}

export function resolveOrderSettingsForBroker(
  settings: PositionOrderSettings,
  broker: TradingBroker
): PositionOrderSettings {
  if (broker === 'mt5') {
    const mt5 = getMt5OrderSettings(settings);
    return {
      ...settings,
      broker: 'mt5',
      orderType: mt5.orderType,
      sizingMode: mt5.sizingMode,
      riskUsd: mt5.riskUsd,
      riskPct: mt5.riskPct,
      defaultSlPct: mt5.defaultSlPct,
      marginUsd: mt5.marginUsd,
      quantity: mt5.quantity,
      attachTp: mt5.attachTp,
      attachSl: mt5.attachSl,
      breakevenOnSl: false,
      mt5,
    };
  }
  return settings;
}

export function isMt5TradingEnabled(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(MT5_TRADING_ENABLED_STORAGE);
      if (saved === 'false' || saved === '0') return false;
      if (saved === 'true' || saved === '1') return true;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

export function setMt5TradingEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MT5_TRADING_ENABLED_STORAGE, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors
  }
}

export function isBinanceSourceSymbol(chartSymbol: string): boolean {
  const info = getSymbolInfo(chartSymbol);
  return info.source === 'binance_fapi' || info.source === 'binance_spot';
}

export function resolveMt5TradingSymbol(chartSymbol: string):
  | { supported: true; mt5Symbol: string }
  | { supported: false; reason: string } {
  if (!isMt5BridgeEnabled()) {
    return {
      supported: false,
      reason: 'MT5 Local Bridge is disabled in API Settings.',
    };
  }
  const info = getSymbolInfo(chartSymbol);
  if (
    info.source === 'binance_spot' ||
    info.source === 'binance_fapi' ||
    info.source === 'binance_dapi' ||
    info.source === 'twelvedata_fxcm'
  ) {
    return {
      supported: false,
      reason: `${chartSymbol} (${info.exchange}) is not an MT5 symbol.`,
    };
  }
  const mapped = resolveMt5SymbolForChart(chartSymbol);
  if (mapped) {
    return { supported: true, mt5Symbol: mapped };
  }
  const bridge = getMt5BridgeStatus();
  if (!bridge.online) {
    return {
      supported: false,
      reason: 'MT5 Local Bridge is offline (port 8765). Start mt5_bridge/server.py and MT5 Terminal.',
    };
  }
  if (info.source === 'mt5') {
    return { supported: true, mt5Symbol: info.mt5Symbol ?? info.symbol };
  }
  return {
    supported: false,
    reason: `${chartSymbol} is not available in the connected MT5 terminal.`,
  };
}

/**
 * Dual-broker hybrid routing:
 * - Non-admin or Paper mode -> 'paper'
 * - Live mode ('binance' or 'mt5'):
 *   - Binance Spot / USD-M Futures symbols -> 'binance'
 *   - MT5-served symbols (Forex / Gold / Commodities / Indices) when MT5 trading is enabled -> 'mt5'
 *   - Otherwise falls back to preferredBroker
 */
export function resolveEffectiveBrokerForSymbol(params: {
  symbol: string;
  preferredBroker: TradingBroker;
  isAdmin: boolean;
  mt5TradingEnabled?: boolean;
}): TradingBroker {
  const { symbol, preferredBroker, isAdmin } = params;
  if (!isAdmin || preferredBroker === 'paper') return 'paper';
  if (isBinanceSourceSymbol(symbol)) return 'binance';
  const mt5TradeOn = params.mt5TradingEnabled ?? isMt5TradingEnabled();
  if (mt5TradeOn && isSymbolServedByMt5(symbol)) return 'mt5';
  const info = getSymbolInfo(symbol);
  if (mt5TradeOn && isMt5BridgeEnabled() && info.source === 'mt5') return 'mt5';
  return preferredBroker;
}

export function matchesMt5ChartSymbol(
  item: { symbol: string; canonicalSymbol?: string },
  chartSymbol: string,
  resolvedMt5Sym?: string
): boolean {
  const itemSym = (item.symbol || '').toUpperCase();
  const itemCanon = (item.canonicalSymbol || '').toUpperCase();
  const chartUp = (chartSymbol || '').toUpperCase();
  const resolvedUp = (resolvedMt5Sym || '').toUpperCase();
  if (resolvedUp && itemSym === resolvedUp) return true;
  if (itemSym === chartUp) return true;
  if (itemCanon && itemCanon === chartUp) return true;
  const stripSuffix = (s: string) => s.replace(/\.(CASH|C|A|PRO|RAW|I)$/i, '');
  if (stripSuffix(itemSym) === stripSuffix(chartUp)) return true;
  return false;
}

async function mt5RequestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${MT5_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    detail?: string;
    error?: string;
  } & T;
  if (!res.ok) {
    const msg = data.detail || data.error || `MT5 request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

export function fetchMt5Account(options?: {
  includeHistory?: boolean;
  days?: number;
}): Promise<Mt5AccountSnapshot> {
  const qs = new URLSearchParams();
  if (options?.includeHistory) qs.set('includeHistory', 'true');
  if (options?.days) qs.set('days', String(options.days));
  const query = qs.toString();
  return mt5RequestJson<Mt5AccountSnapshot>(`/account${query ? `?${query}` : ''}`, {
    method: 'GET',
  });
}

const mt5SymInfoCache = new Map<string, { data: Mt5SymbolInfo; ts: number }>();

export async function fetchMt5SymbolInfo(
  symbol: string,
  bypassCache = false
): Promise<Mt5SymbolInfo> {
  const key = symbol.toUpperCase();
  const cached = mt5SymInfoCache.get(key);
  if (!bypassCache && cached && Date.now() - cached.ts < 10_000) {
    return cached.data;
  }
  const qs = new URLSearchParams({ symbol: key });
  const data = await mt5RequestJson<Mt5SymbolInfo>(`/symbol-info?${qs.toString()}`, {
    method: 'GET',
  });
  mt5SymInfoCache.set(key, { data, ts: Date.now() });
  return data;
}

export interface Mt5OrderResponse {
  ok: boolean;
  ticket: number;
  order: number;
  deal: number;
  symbol: string;
  mt5Symbol: string;
  side: OrderSide;
  type: OrderType;
  volume: number;
  price: number;
  sl: number;
  tp: number;
  retcode: number;
  comment: string;
}

export function placeMt5Order(payload: {
  symbol: string;
  side: OrderSide;
  type: OrderType;
  volume: number;
  price?: number;
  sl?: number;
  tp?: number;
  deviation?: number;
  magic?: number;
  comment?: string;
}): Promise<Mt5OrderResponse> {
  return mt5RequestJson<Mt5OrderResponse>('/order', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function modifyMt5PendingOrder(payload: {
  ticket: number;
  price: number;
  sl?: number | null;
  tp?: number | null;
}): Promise<{ ok: boolean; ticket: number; symbol: string; price: number; sl: number; tp: number }> {
  return mt5RequestJson('/order', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function cancelMt5Order(ticket: number): Promise<{ ok: boolean; ticket: number }> {
  return mt5RequestJson('/order', {
    method: 'DELETE',
    body: JSON.stringify({ ticket }),
  });
}

export function setMt5PositionTpSl(payload: {
  ticket: number;
  kind?: 'tp' | 'sl';
  price?: number | null;
  sl?: number | null;
  tp?: number | null;
}): Promise<{ ok: boolean; ticket: number; symbol: string; sl: number; tp: number }> {
  return mt5RequestJson('/position/tpsl', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function closeMt5Position(payload: {
  ticket?: number;
  symbol?: string;
  side?: OrderSide;
  volume?: number;
  deviation?: number;
  magic?: number;
  comment?: string;
}): Promise<{
  ok: boolean;
  closedCount: number;
  closedVolume: number;
  tickets: number[];
  price: number;
}> {
  return mt5RequestJson('/position/close', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function roundMt5Price(price: number, info: Mt5SymbolInfo | null | undefined): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  if (!info) return price;
  const tickSize = info.tickSize > 0 ? info.tickSize : info.point;
  const snapped = tickSize > 0 ? Math.round(price / tickSize) * tickSize : price;
  const digits = Math.max(0, Math.min(10, Math.round(info.digits || 2)));
  return Number(snapped.toFixed(digits));
}

export function roundMt5Lots(
  rawLots: number,
  info: Mt5SymbolInfo | null | undefined,
  mode: 'floor' | 'nearest' = 'floor'
): number {
  if (!Number.isFinite(rawLots) || rawLots <= 0) return 0;
  const step = info && info.volumeStep > 0 ? info.volumeStep : 0.01;
  const stepStr = step.toString();
  let dec = 0;
  if (/[eE]/.test(stepStr)) {
    const [m, e] = stepStr.toLowerCase().split('e');
    const frac = (m.split('.')[1] || '').length;
    dec = Math.max(0, frac - Number(e));
  } else {
    dec = (stepStr.split('.')[1] || '').length;
  }
  dec = Math.min(dec, 8);
  const units =
    mode === 'floor' ? Math.floor(rawLots / step + 1e-9) : Math.round(rawLots / step);
  const rounded = Number((units * step).toFixed(dec));
  if (info && info.volumeMax > 0 && rounded > info.volumeMax) {
    const maxUnits = Math.floor(info.volumeMax / step + 1e-9);
    return Number((maxUnits * step).toFixed(dec));
  }
  return rounded;
}

export function computeMt5PnlUsd(
  side: OrderSide,
  entryPrice: number,
  targetPrice: number,
  volume: number,
  info?: Mt5SymbolInfo | null
): number {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(targetPrice) || !Number.isFinite(volume)) {
    return 0;
  }
  const delta = side === 'buy' ? targetPrice - entryPrice : entryPrice - targetPrice;
  if (info && info.tickSize > 0) {
    const tickVal = delta >= 0 ? (info.tickValueProfit || info.tickValue) : (info.tickValueLoss || info.tickValue);
    if (tickVal > 0) {
      return (delta / info.tickSize) * tickVal * volume;
    }
  }
  return delta * volume * (info?.contractSize || 1);
}

export function validateMt5StrictLimitPrice(params: {
  side: OrderSide;
  price: number;
  bid?: number;
  ask?: number;
  livePrice?: number;
  stopsLevelPoints?: number;
  point?: number;
}): string | null {
  const { side, price, bid, ask, livePrice, stopsLevelPoints, point } = params;
  if (!Number.isFinite(price) || price <= 0) {
    return 'Limit price must be greater than 0.';
  }
  const refAsk = ask && ask > 0 ? ask : livePrice && livePrice > 0 ? livePrice : 0;
  const refBid = bid && bid > 0 ? bid : livePrice && livePrice > 0 ? livePrice : 0;
  const stopsDist = stopsLevelPoints && stopsLevelPoints > 0 && point && point > 0 ? stopsLevelPoints * point : 0;

  if (side === 'buy' && refAsk > 0) {
    if (price >= refAsk) {
      return `Buy Limit (${price}) phải đặt thấp hơn giá Ask hiện tại (${refAsk}). Không hỗ trợ Buy Stop.`;
    }
    if (stopsDist > 0 && refAsk - price < stopsDist) {
      return `Buy Limit quá gần giá Ask (${refAsk}); khoảng cách tối thiểu là ${stopsDist}.`;
    }
  }
  if (side === 'sell' && refBid > 0) {
    if (price <= refBid) {
      return `Sell Limit (${price}) phải đặt cao hơn giá Bid hiện tại (${refBid}). Không hỗ trợ Sell Stop.`;
    }
    if (stopsDist > 0 && price - refBid < stopsDist) {
      return `Sell Limit quá gần giá Bid (${refBid}); khoảng cách tối thiểu là ${stopsDist}.`;
    }
  }
  return null;
}

export interface ComputedMt5PositionOrder {
  side: OrderSide;
  orderType: OrderType;
  entryPrice: number;
  takeProfit?: number;
  stopLoss?: number;
  rawLots: number;
  qty: number; // lots
  notional: number;
  estMargin: number;
  estProfitUsd: number;
  estProfitPct: number;
  estLossUsd: number;
  estLossPct: number;
  rr: number | null;
  errors: string[];
  warnings: string[];
}

export function computeMt5PositionOrderParams(
  drawing: DrawingObject,
  settings: PositionOrderSettings,
  livePrice: number,
  availableBalance: number,
  info?: Mt5SymbolInfo | null,
  overrideOrderType?: OrderType
): ComputedMt5PositionOrder {
  const mt5Settings = resolveOrderSettingsForBroker(settings, 'mt5');
  const side: OrderSide = drawing.tool === 'long_position' ? 'buy' : 'sell';
  const orderType: OrderType = overrideOrderType ?? mt5Settings.orderType;
  const errors: string[] = [];
  const warnings: string[] = [];

  const drawEntry = drawing.points[0]?.price ?? 0;
  const drawTp = drawing.points[1]?.price ?? 0;
  const drawSl = drawing.points[2]?.price ?? 0;

  const marketRef = side === 'buy' ? (info?.ask || livePrice) : (info?.bid || livePrice);
  const entryPrice = roundMt5Price(
    orderType === 'market' && marketRef > 0 ? marketRef : drawEntry,
    info
  );
  const takeProfit = mt5Settings.attachTp && drawTp > 0 ? roundMt5Price(drawTp, info) : undefined;
  const stopLoss = mt5Settings.attachSl && drawSl > 0 ? roundMt5Price(drawSl, info) : undefined;

  const refSl = stopLoss ?? (drawSl > 0 ? roundMt5Price(drawSl, info) : undefined);
  const slDist = refSl !== undefined ? Math.abs(entryPrice - refSl) : 0;

  const riskPerLot =
    slDist > 0
      ? info && info.tickSize > 0 && (info.tickValueLoss || info.tickValue) > 0
        ? (slDist / info.tickSize) * (info.tickValueLoss || info.tickValue)
        : slDist * (info?.contractSize || 1)
      : 0;

  let rawLots = 0;
  if (mt5Settings.sizingMode === 'risk_usd') {
    if (riskPerLot <= 0) {
      errors.push('Cannot calculate Lot from Risk $: Entry and SL are identical.');
    } else {
      rawLots = Math.max(0, mt5Settings.riskUsd) / riskPerLot;
    }
  } else if (mt5Settings.sizingMode === 'risk_pct') {
    if (riskPerLot <= 0) {
      errors.push('Cannot calculate Lot from Risk %: Entry and SL are identical.');
    } else if (availableBalance <= 0) {
      errors.push('MT5 Free Margin is 0 — cannot calculate Risk %.');
    } else {
      rawLots = ((availableBalance * Math.max(0, mt5Settings.riskPct)) / 100) / riskPerLot;
    }
  } else if (mt5Settings.sizingMode === 'margin_usd') {
    if (info && info.marginPerLot > 0) {
      rawLots = Math.max(0, mt5Settings.marginUsd) / info.marginPerLot;
    } else if (entryPrice > 0) {
      rawLots = Math.max(0, mt5Settings.marginUsd) / (entryPrice * (info?.contractSize || 1));
    } else {
      errors.push('Unable to estimate margin per lot.');
    }
  } else {
    rawLots = Math.max(0, mt5Settings.quantity);
  }

  const qty = roundMt5Lots(rawLots, info, 'floor');
  const contractSize = info?.contractSize || 1;
  const notional = qty * entryPrice * contractSize;
  const estMargin = info && info.marginPerLot > 0 ? qty * info.marginPerLot : 0;

  const estProfitUsd =
    takeProfit !== undefined
      ? Math.max(0, computeMt5PnlUsd(side, entryPrice, takeProfit, qty, info))
      : 0;
  const estLossUsd =
    stopLoss !== undefined
      ? Math.max(0, -computeMt5PnlUsd(side, entryPrice, stopLoss, qty, info))
      : 0;
  const estProfitPct = estMargin > 0 ? (estProfitUsd / estMargin) * 100 : 0;
  const estLossPct = estMargin > 0 ? (estLossUsd / estMargin) * 100 : 0;
  const rr = estLossUsd > 0 ? estProfitUsd / estLossUsd : null;

  if (orderType === 'limit') {
    const limitErr = validateMt5StrictLimitPrice({
      side,
      price: entryPrice,
      bid: info?.bid,
      ask: info?.ask,
      livePrice,
      stopsLevelPoints: info?.stopsLevel,
      point: info?.point,
    });
    if (limitErr) errors.push(limitErr);
  }

  if (takeProfit !== undefined) {
    if (side === 'buy' && takeProfit <= entryPrice) {
      errors.push('BUY Take Profit must be above Entry price.');
    } else if (side === 'sell' && takeProfit >= entryPrice) {
      errors.push('SELL Take Profit must be below Entry price.');
    }
  }
  if (stopLoss !== undefined) {
    if (side === 'buy' && stopLoss >= entryPrice) {
      errors.push('BUY Stop Loss must be below Entry price.');
    } else if (side === 'sell' && stopLoss <= entryPrice) {
      errors.push('SELL Stop Loss must be above Entry price.');
    }
  }

  if (info) {
    if (qty <= 0 || qty < info.volumeMin) {
      errors.push(
        `Lot ${qty} is below minimum ${info.volumeMin} (${info.mt5Symbol}, step ${info.volumeStep}).`
      );
    }
  } else if (qty <= 0) {
    errors.push('Calculated lot size must be greater than 0.');
  }

  if (availableBalance > 0 && estMargin > availableBalance) {
    warnings.push(
      `Est. margin $${estMargin.toFixed(2)} exceeds MT5 free margin $${availableBalance.toFixed(2)}.`
    );
  }

  return {
    side,
    orderType,
    entryPrice,
    takeProfit,
    stopLoss,
    rawLots,
    qty,
    notional,
    estMargin,
    estProfitUsd,
    estProfitPct,
    estLossUsd,
    estLossPct,
    rr,
    errors,
    warnings,
  };
}

export interface Mt5QuickLimitCalc {
  qty: number; // lots
  price: number;
  slDist: number;
  riskLabel: string;
  notional: number;
  estMargin: number;
  errors: string[];
}

export function computeMt5QuickLimitOrderParams(params: {
  symbol: string;
  side: OrderSide;
  limitPrice: number;
  livePrice: number;
  settings: PositionOrderSettings;
  availableBalance: number;
  info?: Mt5SymbolInfo | null;
}): Mt5QuickLimitCalc {
  const { symbol, side, limitPrice, livePrice, settings, availableBalance, info } = params;
  const mt5Settings = resolveOrderSettingsForBroker(settings, 'mt5');
  const errors: string[] = [];
  const price = roundMt5Price(limitPrice, info);
  const defaultSlPct = Math.max(0.05, Number(mt5Settings.defaultSlPct ?? 1) || 1);
  const slDist = price > 0 ? price * (defaultSlPct / 100) : 0;

  let rawLots = 0;
  let riskLabel = '';
  if (mt5Settings.sizingMode === 'risk_usd') {
    riskLabel = `Risk $${mt5Settings.riskUsd} (SL ${defaultSlPct}%)`;
    const riskPerLot =
      slDist > 0
        ? info && info.tickSize > 0 && (info.tickValueLoss || info.tickValue) > 0
          ? (slDist / info.tickSize) * (info.tickValueLoss || info.tickValue)
          : slDist * (info?.contractSize || 1)
        : 0;
    if (riskPerLot <= 0) {
      errors.push('Invalid price for lot risk calculation.');
    } else {
      rawLots = Math.max(0, mt5Settings.riskUsd) / riskPerLot;
    }
  } else if (mt5Settings.sizingMode === 'risk_pct') {
    riskLabel = `Risk ${mt5Settings.riskPct}% (SL ${defaultSlPct}%)`;
    const riskPerLot =
      slDist > 0
        ? info && info.tickSize > 0 && (info.tickValueLoss || info.tickValue) > 0
          ? (slDist / info.tickSize) * (info.tickValueLoss || info.tickValue)
          : slDist * (info?.contractSize || 1)
        : 0;
    if (riskPerLot <= 0) {
      errors.push('Invalid price for lot risk calculation.');
    } else if (availableBalance <= 0) {
      errors.push('MT5 Free Margin is 0 — cannot calculate Risk %.');
    } else {
      rawLots = ((availableBalance * Math.max(0, mt5Settings.riskPct)) / 100) / riskPerLot;
    }
  } else if (mt5Settings.sizingMode === 'margin_usd') {
    riskLabel = `Margin $${mt5Settings.marginUsd}`;
    if (info && info.marginPerLot > 0) {
      rawLots = Math.max(0, mt5Settings.marginUsd) / info.marginPerLot;
    } else {
      errors.push('Waiting for MT5 margin info...');
    }
  } else {
    riskLabel = `Fixed Lot ${mt5Settings.quantity}`;
    rawLots = Math.max(0, mt5Settings.quantity);
  }

  const qty = roundMt5Lots(rawLots, info, 'floor');
  const notional = qty * price * (info?.contractSize || 1);
  const estMargin = info && info.marginPerLot > 0 ? qty * info.marginPerLot : 0;

  const limitErr = validateMt5StrictLimitPrice({
    side,
    price,
    bid: info?.bid,
    ask: info?.ask,
    livePrice,
    stopsLevelPoints: info?.stopsLevel,
    point: info?.point,
  });
  if (limitErr) errors.push(limitErr);

  if (info) {
    if (qty <= 0 || qty < info.volumeMin) {
      errors.push(`Lot ${qty} is below minimum ${info.volumeMin} (${info.mt5Symbol}).`);
    }
  } else if (qty <= 0) {
    errors.push(`Calculated lot size is 0 for ${symbol}.`);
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
