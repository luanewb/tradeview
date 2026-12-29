import type { Candle, IndicatorConfig, StrategyTestingPeriod } from '../types/trading';
import {
  calculateStrategyBB,
  calculateStrategyMACross,
  calculateStrategyRSI,
  calculateStrategySuperTrend,
} from './indicators';

export type StrategyQtyType = 'percent_of_equity' | 'fixed' | 'cash';
export type StrategyCommissionType = 'percent' | 'cash_per_contract' | 'cash_per_order';

export interface StrategyBacktestOptions {
  initialCapital?: number;
  defaultQtyType?: StrategyQtyType;
  defaultQtyValue?: number;
  commissionPct?: number;
  currency?: string;
  fromTime?: number;
  toTime?: number;
}

export interface RawStrategyTrade {
  dir: 1 | -1;
  entryBar: number;
  exitBar: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  entrySignal: string;
  exitSignal: string;
  qty: number;
  pnl: number;
  commission: number;
  runup: number;
  drawdown: number;
  equityAfter: number;
}

export interface RawOpenPosition {
  dir: 1 | -1;
  entryBar: number;
  entryTime: number;
  entryPrice: number;
  entrySignal: string;
  qty: number;
  entryCommission: number;
  maxHigh: number;
  minLow: number;
}

export interface StrategyTradeRecord {
  tradeNumber: number;
  dir: 1 | -1;
  status: 'win' | 'loss' | 'breakeven' | 'open';
  entryBar: number;
  exitBar: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  entrySignal: string;
  exitSignal: string;
  qty: number;
  entryNotional: number;
  exitNotional: number;
  pnl: number;
  pnlPct: number;
  commission: number;
  runup: number;
  runupPct: number;
  drawdown: number;
  drawdownPct: number;
  cumulativePnl: number;
  equityAfter: number;
  holdingMs: number;
}

export interface StrategyEquityPoint {
  time: number;
  equity: number;
  equityPct: number;
  drawdown: number;
  drawdownPct: number;
  buyAndHoldEquity: number;
  buyAndHoldPct: number;
}

export interface StrategyCumulativePoint {
  time: number;
  pnl: number;
  pnlPct: number;
  buyAndHoldPnl: number;
  buyAndHoldPct: number;
  tradeNumber: number;
}

export interface StrategySideMetrics {
  netProfit: number;
  netProfitPct: number;
  grossProfit: number;
  grossLoss: number;
  winRate: number;
  profitFactor: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  commission: number;
  commissionPct: number;
  avgHoldingMs: number;
  avgWin: number;
  avgWinPct: number;
  avgLoss: number;
  avgLossPct: number;
  payoffRatio: number;
  largestWin: number;
  largestWinPct: number;
  largestLoss: number;
  largestLossPct: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
}

export interface StrategyBreakdownRow {
  label: string;
  grossProfit: number;
  grossLoss: number;
  netPnl: number;
  trades: number;
}

export interface StrategyPeriodicalRow {
  period: string;
  pnl: number;
  pnlPct: number;
  trades: number;
  wins: number;
}

export interface StrategyDistributionResult {
  buckets: { fromPct: number; toPct: number; label: string; count: number; isProfit: boolean }[];
  avgProfitPct: number;
  avgLossPct: number;
  winRate: number;
  wins: number;
  losses: number;
  breakevens: number;
  total: number;
}

export interface StrategyStreaksResult {
  winStreaks: { length: number; count: number }[];
  lossStreaks: { length: number; count: number }[];
  maxWinStreak: number;
  maxLossStreak: number;
  avgWinStreak: number;
  avgLossStreak: number;
}

export interface StrategyTimePatternRow {
  label: string;
  pnl: number;
  trades: number;
  wins: number;
  winRate: number;
}

export interface StrategyTimePatternsResult {
  byDayOfWeek: StrategyTimePatternRow[];
  byMonth: StrategyTimePatternRow[];
}

export interface StrategyBacktestReport {
  initialCapital: number;
  currency: string;
  commissionPct: number;
  commissionType?: StrategyCommissionType;
  commissionValue?: number;
  startTime: number;
  endTime: number;
  barCount: number;
  totalPnl: number;
  totalPnlPct: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  cagrPct: number;
  sharpeRatio: number;
  buyAndHoldPnl: number;
  buyAndHoldPct: number;
  all: StrategySideMetrics;
  long: StrategySideMetrics;
  short: StrategySideMetrics;
  trades: StrategyTradeRecord[];
  openTrade?: StrategyTradeRecord;
  equitySeries: StrategyEquityPoint[];
  cumulativePnlSeries: StrategyCumulativePoint[];
  breakdownBySide: StrategyBreakdownRow[];
  breakdownBySignal: StrategyBreakdownRow[];
  monthlyReturns: StrategyPeriodicalRow[];
  yearlyReturns: StrategyPeriodicalRow[];
}

const EPS = 1e-8;

function toSeconds(t: number): number {
  return t > 1e12 ? Math.floor(t / 1000) : t;
}

export function resolveStrategyTestingBounds(
  period: StrategyTestingPeriod | undefined,
  candles: Candle[]
): { fromTime?: number; toTime?: number } {
  if (!period || period.preset === 'available' || period.preset === 'entire') {
    return {};
  }
  if (period.preset === 'custom') {
    const fromTime =
      period.customFrom !== undefined && Number.isFinite(period.customFrom)
        ? toSeconds(period.customFrom)
        : undefined;
    const toTime =
      period.customTo !== undefined && Number.isFinite(period.customTo)
        ? toSeconds(period.customTo)
        : undefined;
    return { fromTime, toTime };
  }
  if (candles.length === 0) return {};
  const lastSec = toSeconds(candles[candles.length - 1].time);
  const daysMap: Record<'7d' | '30d' | '90d' | '365d', number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
    '365d': 365,
  };
  return {
    fromTime: lastSec - daysMap[period.preset] * 86400,
    toTime: undefined,
  };
}

function emptySideMetrics(): StrategySideMetrics {
  return {
    netProfit: 0,
    netProfitPct: 0,
    grossProfit: 0,
    grossLoss: 0,
    winRate: 0,
    profitFactor: 0,
    totalTrades: 0,
    winningTrades: 0,
    losingTrades: 0,
    breakevenTrades: 0,
    commission: 0,
    commissionPct: 0,
    avgHoldingMs: 0,
    avgWin: 0,
    avgWinPct: 0,
    avgLoss: 0,
    avgLossPct: 0,
    payoffRatio: 0,
    largestWin: 0,
    largestWinPct: 0,
    largestLoss: 0,
    largestLossPct: 0,
    maxConsecutiveWins: 0,
    maxConsecutiveLosses: 0,
  };
}

function computeSideMetrics(
  trades: StrategyTradeRecord[],
  initialCapital: number,
  commissionPct: number
): StrategySideMetrics {
  if (trades.length === 0) {
    return { ...emptySideMetrics(), commissionPct };
  }

  let grossProfit = 0;
  let grossLoss = 0;
  let netProfit = 0;
  let winningTrades = 0;
  let losingTrades = 0;
  let breakevenTrades = 0;
  let commission = 0;
  let totalHoldingMs = 0;
  let sumWin = 0;
  let sumWinPct = 0;
  let sumLoss = 0;
  let sumLossPct = 0;
  let largestWin = 0;
  let largestWinPct = 0;
  let largestLoss = 0;
  let largestLossPct = 0;

  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;

  for (const tr of trades) {
    netProfit += tr.pnl;
    commission += tr.commission;
    totalHoldingMs += Math.max(0, tr.holdingMs);

    if (tr.status === 'win') {
      winningTrades++;
      grossProfit += tr.pnl;
      sumWin += tr.pnl;
      sumWinPct += tr.pnlPct;
      if (tr.pnl > largestWin) {
        largestWin = tr.pnl;
        largestWinPct = tr.pnlPct;
      }
      curWinStreak++;
      curLossStreak = 0;
      if (curWinStreak > maxConsecutiveWins) maxConsecutiveWins = curWinStreak;
    } else if (tr.status === 'loss') {
      losingTrades++;
      const absLoss = Math.abs(tr.pnl);
      grossLoss += absLoss;
      sumLoss += tr.pnl;
      sumLossPct += tr.pnlPct;
      if (tr.pnl < largestLoss) {
        largestLoss = tr.pnl;
        largestLossPct = tr.pnlPct;
      }
      curLossStreak++;
      curWinStreak = 0;
      if (curLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = curLossStreak;
    } else {
      breakevenTrades++;
      curWinStreak = 0;
      curLossStreak = 0;
    }
  }

  const totalTrades = trades.length;
  const winRate = (winningTrades / totalTrades) * 100;
  const profitFactor =
    grossLoss > EPS ? grossProfit / grossLoss : grossProfit > EPS ? Infinity : 0;
  const avgWin = winningTrades > 0 ? sumWin / winningTrades : 0;
  const avgWinPct = winningTrades > 0 ? sumWinPct / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? sumLoss / losingTrades : 0;
  const avgLossPct = losingTrades > 0 ? sumLossPct / losingTrades : 0;
  const payoffRatio =
    Math.abs(avgLoss) > EPS ? avgWin / Math.abs(avgLoss) : avgWin > EPS ? Infinity : 0;
  const netProfitPct = initialCapital > 0 ? (netProfit / initialCapital) * 100 : 0;

  return {
    netProfit,
    netProfitPct,
    grossProfit,
    grossLoss,
    winRate,
    profitFactor,
    totalTrades,
    winningTrades,
    losingTrades,
    breakevenTrades,
    commission,
    commissionPct,
    avgHoldingMs: totalHoldingMs / totalTrades,
    avgWin,
    avgWinPct,
    avgLoss,
    avgLossPct,
    payoffRatio,
    largestWin,
    largestWinPct,
    largestLoss,
    largestLossPct,
    maxConsecutiveWins,
    maxConsecutiveLosses,
  };
}

export function buildStrategyReport(
  rawTrades: RawStrategyTrade[],
  openPos: RawOpenPosition | null,
  candles: Candle[],
  barEquityArr: number[],
  options: Required<Pick<StrategyBacktestOptions, 'initialCapital' | 'commissionPct' | 'currency'>> & {
    commissionType?: StrategyCommissionType;
    commissionValue?: number;
    fromTime?: number;
    toTime?: number;
  }
): StrategyBacktestReport {
  const initialCapital =
    Number.isFinite(options.initialCapital) && options.initialCapital > 0
      ? options.initialCapital
      : 10000;
  const commissionPct = Number.isFinite(options.commissionPct) ? Math.max(0, options.commissionPct) : 0;
  const currency = options.currency || 'USDT';

  const fromSec = options.fromTime !== undefined && Number.isFinite(options.fromTime) ? toSeconds(options.fromTime) : undefined;
  const toSec = options.toTime !== undefined && Number.isFinite(options.toTime) ? toSeconds(options.toTime) : undefined;

  const n = candles.length;
  let startIdx = -1;
  let endIdx = -1;
  for (let i = 0; i < n; i++) {
    const t = toSeconds(candles[i].time);
    if (fromSec !== undefined && t < fromSec) continue;
    if (toSec !== undefined && t > toSec) break;
    if (startIdx === -1) startIdx = i;
    endIdx = i;
  }
  const hasWindow = n > 0 && startIdx !== -1 && endIdx >= startIdx;
  const barCount = hasWindow ? endIdx - startIdx + 1 : 0;
  const startTime = hasWindow
    ? toSeconds(candles[startIdx].time)
    : fromSec !== undefined
    ? fromSec
    : 0;
  const endTime = hasWindow
    ? toSeconds(candles[endIdx].time)
    : toSec !== undefined
    ? toSec
    : startTime;

  const firstClose = hasWindow && candles[startIdx].close > 0 ? candles[startIdx].close : 1;
  const lastClose = hasWindow ? candles[endIdx].close : firstClose;

  // Map closed trades
  const trades: StrategyTradeRecord[] = [];
  let cumPnl = 0;
  for (let idx = 0; idx < rawTrades.length; idx++) {
    const rt = rawTrades[idx];
    const entryNotional = Math.abs(rt.entryPrice * rt.qty);
    const exitNotional = Math.abs(rt.exitPrice * rt.qty);
    const pnlPct = entryNotional > EPS ? (rt.pnl / entryNotional) * 100 : 0;
    const runupPct = entryNotional > EPS ? (rt.runup / entryNotional) * 100 : 0;
    const drawdownPct = entryNotional > EPS ? (rt.drawdown / entryNotional) * 100 : 0;
    cumPnl += rt.pnl;
    const entrySec = toSeconds(rt.entryTime);
    const exitSec = toSeconds(rt.exitTime);
    const status: StrategyTradeRecord['status'] =
      rt.pnl > EPS ? 'win' : rt.pnl < -EPS ? 'loss' : 'breakeven';

    trades.push({
      tradeNumber: idx + 1,
      dir: rt.dir,
      status,
      entryBar: rt.entryBar,
      exitBar: rt.exitBar,
      entryTime: entrySec,
      exitTime: exitSec,
      entryPrice: rt.entryPrice,
      exitPrice: rt.exitPrice,
      entrySignal: rt.entrySignal || (rt.dir === 1 ? 'Long' : 'Short'),
      exitSignal: rt.exitSignal || 'Exit',
      qty: rt.qty,
      entryNotional,
      exitNotional,
      pnl: rt.pnl,
      pnlPct,
      commission: rt.commission,
      runup: rt.runup,
      runupPct,
      drawdown: rt.drawdown,
      drawdownPct,
      cumulativePnl: cumPnl,
      equityAfter: rt.equityAfter,
      holdingMs: Math.max(0, (exitSec - entrySec) * 1000),
    });
  }

  // Open trade (if still in market at the end of the active window)
  let openTrade: StrategyTradeRecord | undefined;
  if (openPos && hasWindow) {
    const entrySec = toSeconds(openPos.entryTime);
    const exitSec = endTime;
    const exitPrice = lastClose;
    const entryNotional = Math.abs(openPos.entryPrice * openPos.qty);
    const exitNotional = Math.abs(exitPrice * openPos.qty);
    const grossPnl = (exitPrice - openPos.entryPrice) * openPos.qty * openPos.dir;
    const unrealizedPnl = grossPnl - openPos.entryCommission;
    const pnlPct = entryNotional > EPS ? (unrealizedPnl / entryNotional) * 100 : 0;
    const runup =
      openPos.dir === 1
        ? Math.max(0, (openPos.maxHigh - openPos.entryPrice) * openPos.qty)
        : Math.max(0, (openPos.entryPrice - openPos.minLow) * openPos.qty);
    const drawdown =
      openPos.dir === 1
        ? Math.max(0, (openPos.entryPrice - openPos.minLow) * openPos.qty)
        : Math.max(0, (openPos.maxHigh - openPos.entryPrice) * openPos.qty);
    openTrade = {
      tradeNumber: trades.length + 1,
      dir: openPos.dir,
      status: 'open',
      entryBar: openPos.entryBar,
      exitBar: endIdx,
      entryTime: entrySec,
      exitTime: exitSec,
      entryPrice: openPos.entryPrice,
      exitPrice,
      entrySignal: openPos.entrySignal || (openPos.dir === 1 ? 'Long' : 'Short'),
      exitSignal: 'Open',
      qty: openPos.qty,
      entryNotional,
      exitNotional,
      pnl: unrealizedPnl,
      pnlPct,
      commission: openPos.entryCommission,
      runup,
      runupPct: entryNotional > EPS ? (runup / entryNotional) * 100 : 0,
      drawdown,
      drawdownPct: entryNotional > EPS ? (drawdown / entryNotional) * 100 : 0,
      cumulativePnl: cumPnl + unrealizedPnl,
      equityAfter: initialCapital + cumPnl + unrealizedPnl,
      holdingMs: Math.max(0, (exitSec - entrySec) * 1000),
    };
  }

  // Equity & Drawdown series (bar-by-bar inside active window, strictly ascending unique seconds)
  const equitySeries: StrategyEquityPoint[] = [];
  let peakEquity = initialCapital;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  let lastBarTime = -Infinity;

  if (hasWindow) {
    for (let i = startIdx; i <= endIdx; i++) {
      const t = toSeconds(candles[i].time);
      const rawEq = barEquityArr[i];
      const eq = Number.isFinite(rawEq) ? rawEq : initialCapital;
      if (eq > peakEquity) peakEquity = eq;
      const dd = eq - peakEquity; // <= 0
      const ddPct = peakEquity > EPS ? (dd / peakEquity) * 100 : 0; // <= 0
      if (-dd > maxDrawdown) maxDrawdown = -dd;
      if (-ddPct > maxDrawdownPct) maxDrawdownPct = -ddPct;

      const bahEquity = initialCapital * (candles[i].close / firstClose);
      const bahPct = ((candles[i].close - firstClose) / firstClose) * 100;
      const point: StrategyEquityPoint = {
        time: t,
        equity: eq,
        equityPct: initialCapital > 0 ? ((eq - initialCapital) / initialCapital) * 100 : 0,
        drawdown: dd,
        drawdownPct: ddPct,
        buyAndHoldEquity: bahEquity,
        buyAndHoldPct: bahPct,
      };

      if (t === lastBarTime && equitySeries.length > 0) {
        equitySeries[equitySeries.length - 1] = point;
      } else if (t > lastBarTime) {
        equitySeries.push(point);
        lastBarTime = t;
      }
    }
  }

  // Cumulative PnL series (trade-by-trade, coalesced per timestamp for Lightweight Charts)
  const closeByTime = new Map<number, number>();
  if (hasWindow) {
    for (let i = startIdx; i <= endIdx; i++) {
      closeByTime.set(toSeconds(candles[i].time), candles[i].close);
    }
  }
  const cumulativePnlSeries: StrategyCumulativePoint[] = [];
  if (hasWindow) {
    cumulativePnlSeries.push({
      time: startTime,
      pnl: 0,
      pnlPct: 0,
      buyAndHoldPnl: 0,
      buyAndHoldPct: 0,
      tradeNumber: 0,
    });
  }
  for (const tr of trades) {
    const px = closeByTime.get(tr.exitTime) ?? tr.exitPrice;
    const bahPct = ((px - firstClose) / firstClose) * 100;
    const bahPnl = initialCapital * (bahPct / 100);
    const point: StrategyCumulativePoint = {
      time: tr.exitTime,
      pnl: tr.cumulativePnl,
      pnlPct: initialCapital > 0 ? (tr.cumulativePnl / initialCapital) * 100 : 0,
      buyAndHoldPnl: bahPnl,
      buyAndHoldPct: bahPct,
      tradeNumber: tr.tradeNumber,
    };
    const prev = cumulativePnlSeries[cumulativePnlSeries.length - 1];
    if (prev && tr.exitTime <= prev.time) {
      cumulativePnlSeries[cumulativePnlSeries.length - 1] = { ...point, time: prev.time };
    } else {
      cumulativePnlSeries.push(point);
    }
  }

  // Totals (closed trades)
  const longTrades = trades.filter((t) => t.dir === 1);
  const shortTrades = trades.filter((t) => t.dir === -1);
  const all = computeSideMetrics(trades, initialCapital, commissionPct);
  const long = computeSideMetrics(longTrades, initialCapital, commissionPct);
  const short = computeSideMetrics(shortTrades, initialCapital, commissionPct);

  const totalPnl = all.netProfit;
  const totalPnlPct = initialCapital > 0 ? (totalPnl / initialCapital) * 100 : 0;
  const finalEquity = initialCapital + totalPnl;

  const buyAndHoldPct = hasWindow ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const buyAndHoldPnl = hasWindow ? initialCapital * (buyAndHoldPct / 100) : 0;

  // CAGR
  const spanSeconds = Math.max(0, endTime - startTime);
  const years = spanSeconds / (365.25 * 86400);
  const cagrPct =
    years >= 0.05 && initialCapital > 0 && finalEquity > 0
      ? (Math.pow(finalEquity / initialCapital, 1 / years) - 1) * 100
      : 0;

  // Sharpe Ratio (per-trade returns scaled by sqrt(trades/year), or fallback 0)
  let sharpeRatio = 0;
  if (trades.length >= 2) {
    const rets = trades.map((t) => t.pnlPct / 100);
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const variance = rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / (rets.length - 1);
    const std = Math.sqrt(variance);
    if (std > EPS) {
      const tradesPerYear = years >= 0.05 ? trades.length / years : trades.length;
      sharpeRatio = (mean / std) * Math.sqrt(Math.max(1, tradesPerYear));
    }
  }

  // Breakdown by side
  const breakdownBySide: StrategyBreakdownRow[] = [
    {
      label: 'All signals',
      grossProfit: all.grossProfit,
      grossLoss: all.grossLoss,
      netPnl: all.netProfit,
      trades: all.totalTrades,
    },
    {
      label: 'Long',
      grossProfit: long.grossProfit,
      grossLoss: long.grossLoss,
      netPnl: long.netProfit,
      trades: long.totalTrades,
    },
    {
      label: 'Short',
      grossProfit: short.grossProfit,
      grossLoss: short.grossLoss,
      netPnl: short.netProfit,
      trades: short.totalTrades,
    },
  ];

  // Breakdown by exit signal
  const sigMap = new Map<string, StrategyBreakdownRow>();
  for (const tr of trades) {
    const key = tr.exitSignal || 'Exit';
    let row = sigMap.get(key);
    if (!row) {
      row = { label: key, grossProfit: 0, grossLoss: 0, netPnl: 0, trades: 0 };
      sigMap.set(key, row);
    }
    row.trades++;
    row.netPnl += tr.pnl;
    if (tr.pnl > 0) row.grossProfit += tr.pnl;
    else if (tr.pnl < 0) row.grossLoss += Math.abs(tr.pnl);
  }
  const breakdownBySignal: StrategyBreakdownRow[] = [
    breakdownBySide[0],
    ...Array.from(sigMap.values()).sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl)),
  ];

  // Periodical returns (monthly & yearly based on exitTime)
  const monthMap = new Map<string, StrategyPeriodicalRow>();
  const yearMap = new Map<string, StrategyPeriodicalRow>();
  for (const tr of trades) {
    const d = new Date(tr.exitTime * 1000);
    const yr = String(d.getUTCFullYear());
    const mo = `${yr}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const eqBefore = Math.max(EPS, tr.equityAfter - tr.pnl);

    let mr = monthMap.get(mo);
    if (!mr) {
      mr = { period: mo, pnl: 0, pnlPct: 0, trades: 0, wins: 0 };
      monthMap.set(mo, mr);
    }
    mr.pnl += tr.pnl;
    mr.pnlPct += (tr.pnl / eqBefore) * 100;
    mr.trades++;
    if (tr.status === 'win') mr.wins++;

    let yrRow = yearMap.get(yr);
    if (!yrRow) {
      yrRow = { period: yr, pnl: 0, pnlPct: 0, trades: 0, wins: 0 };
      yearMap.set(yr, yrRow);
    }
    yrRow.pnl += tr.pnl;
    yrRow.pnlPct += (tr.pnl / eqBefore) * 100;
    yrRow.trades++;
    if (tr.status === 'win') yrRow.wins++;
  }

  const monthlyReturns = Array.from(monthMap.values()).sort((a, b) =>
    a.period.localeCompare(b.period)
  );
  const yearlyReturns = Array.from(yearMap.values()).sort((a, b) =>
    a.period.localeCompare(b.period)
  );

  return {
    initialCapital,
    currency,
    commissionPct,
    commissionType: options.commissionType ?? 'percent',
    commissionValue: options.commissionValue ?? commissionPct,
    startTime,
    endTime,
    barCount,
    totalPnl,
    totalPnlPct,
    maxDrawdown,
    maxDrawdownPct,
    cagrPct,
    sharpeRatio,
    buyAndHoldPnl,
    buyAndHoldPct,
    all,
    long,
    short,
    trades,
    openTrade,
    equitySeries,
    cumulativePnlSeries,
    breakdownBySide,
    breakdownBySignal,
    monthlyReturns,
    yearlyReturns,
  };
}

function filterBySide(
  trades: StrategyTradeRecord[],
  side: 'all' | 'long' | 'short'
): StrategyTradeRecord[] {
  if (side === 'long') return trades.filter((t) => t.dir === 1);
  if (side === 'short') return trades.filter((t) => t.dir === -1);
  return trades;
}

export function computeTradeDistribution(
  trades: StrategyTradeRecord[],
  side: 'all' | 'long' | 'short'
): StrategyDistributionResult {
  const list = filterBySide(trades, side);
  if (list.length === 0) {
    return {
      buckets: [],
      avgProfitPct: 0,
      avgLossPct: 0,
      winRate: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      total: 0,
    };
  }

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let sumWinPct = 0;
  let sumLossPct = 0;
  let minPct = Infinity;
  let maxPct = -Infinity;

  for (const tr of list) {
    if (tr.pnlPct < minPct) minPct = tr.pnlPct;
    if (tr.pnlPct > maxPct) maxPct = tr.pnlPct;
    if (tr.status === 'win') {
      wins++;
      sumWinPct += tr.pnlPct;
    } else if (tr.status === 'loss') {
      losses++;
      sumLossPct += tr.pnlPct;
    } else {
      breakevens++;
    }
  }

  const maxAbs = Math.max(Math.abs(minPct), Math.abs(maxPct), 5);
  let step = 5;
  if (maxAbs <= 10) step = 2;
  else if (maxAbs <= 30) step = 5;
  else if (maxAbs <= 70) step = 5;
  else if (maxAbs <= 150) step = 10;
  else step = 20;

  const lo = Math.floor(Math.min(minPct, -step) / step) * step;
  const hi = Math.ceil(Math.max(maxPct, step) / step) * step;
  const countMap = new Map<number, number>();
  for (let b = lo; b < hi; b += step) countMap.set(b, 0);

  for (const tr of list) {
    let bin = Math.floor(tr.pnlPct / step) * step;
    if (bin >= hi) bin = hi - step;
    if (bin < lo) bin = lo;
    countMap.set(bin, (countMap.get(bin) ?? 0) + 1);
  }

  const buckets = Array.from(countMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([fromPct, count]) => ({
      fromPct,
      toPct: fromPct + step,
      label: `${fromPct >= 0 ? '' : ''}${fromPct}%`,
      count,
      isProfit: fromPct >= 0,
    }));

  return {
    buckets,
    avgProfitPct: wins > 0 ? sumWinPct / wins : 0,
    avgLossPct: losses > 0 ? sumLossPct / losses : 0,
    winRate: (wins / list.length) * 100,
    wins,
    losses,
    breakevens,
    total: list.length,
  };
}

export function computeTradeStreaks(
  trades: StrategyTradeRecord[],
  side: 'all' | 'long' | 'short'
): StrategyStreaksResult {
  const list = filterBySide(trades, side);
  const winCounts = new Map<number, number>();
  const lossCounts = new Map<number, number>();
  const winLengths: number[] = [];
  const lossLengths: number[] = [];

  let curType: 'win' | 'loss' | null = null;
  let curLen = 0;

  const flush = () => {
    if (!curType || curLen <= 0) return;
    if (curType === 'win') {
      winCounts.set(curLen, (winCounts.get(curLen) ?? 0) + 1);
      winLengths.push(curLen);
    } else {
      lossCounts.set(curLen, (lossCounts.get(curLen) ?? 0) + 1);
      lossLengths.push(curLen);
    }
    curLen = 0;
  };

  for (const tr of list) {
    if (tr.status === 'win') {
      if (curType === 'win') curLen++;
      else {
        flush();
        curType = 'win';
        curLen = 1;
      }
    } else if (tr.status === 'loss') {
      if (curType === 'loss') curLen++;
      else {
        flush();
        curType = 'loss';
        curLen = 1;
      }
    } else {
      flush();
      curType = null;
    }
  }
  flush();

  const winStreaks = Array.from(winCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([length, count]) => ({ length, count }));
  const lossStreaks = Array.from(lossCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([length, count]) => ({ length, count }));

  return {
    winStreaks,
    lossStreaks,
    maxWinStreak: winLengths.length > 0 ? Math.max(...winLengths) : 0,
    maxLossStreak: lossLengths.length > 0 ? Math.max(...lossLengths) : 0,
    avgWinStreak:
      winLengths.length > 0 ? winLengths.reduce((a, b) => a + b, 0) / winLengths.length : 0,
    avgLossStreak:
      lossLengths.length > 0 ? lossLengths.reduce((a, b) => a + b, 0) / lossLengths.length : 0,
  };
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeTimePatterns(
  trades: StrategyTradeRecord[],
  side: 'all' | 'long' | 'short'
): StrategyTimePatternsResult {
  const list = filterBySide(trades, side);
  const dow = DAY_NAMES.map((label) => ({ label, pnl: 0, trades: 0, wins: 0, winRate: 0 }));
  const months = MONTH_NAMES.map((label) => ({ label, pnl: 0, trades: 0, wins: 0, winRate: 0 }));

  for (const tr of list) {
    const d = new Date(tr.entryTime * 1000);
    const dw = d.getUTCDay();
    const mo = d.getUTCMonth();

    dow[dw].pnl += tr.pnl;
    dow[dw].trades++;
    if (tr.status === 'win') dow[dw].wins++;

    months[mo].pnl += tr.pnl;
    months[mo].trades++;
    if (tr.status === 'win') months[mo].wins++;
  }

  for (const row of dow) row.winRate = row.trades > 0 ? (row.wins / row.trades) * 100 : 0;
  for (const row of months) row.winRate = row.trades > 0 ? (row.wins / row.trades) * 100 : 0;

  return {
    byDayOfWeek: [dow[1], dow[2], dow[3], dow[4], dow[5], dow[6], dow[0]],
    byMonth: months,
  };
}

export function buildBuiltinStrategyReport(
  ind: IndicatorConfig,
  candles: Candle[],
  overrides?: StrategyBacktestOptions
): StrategyBacktestReport {
  const initialCapital = overrides?.initialCapital ?? 10000;
  const commissionPct = overrides?.commissionPct ?? 0;
  const currency = overrides?.currency ?? 'USDT';
  const defaultQtyValue = overrides?.defaultQtyValue ?? 100;

  let markers: { time: number; text?: string }[] = [];
  if (ind.type === 'STRAT_MA_CROSS') {
    markers = calculateStrategyMACross(
      candles,
      ind.params.fast ?? 9,
      ind.params.slow ?? 21
    ).markers;
  } else if (ind.type === 'STRAT_RSI') {
    markers = calculateStrategyRSI(
      candles,
      ind.params.period ?? 14,
      ind.params.oversold ?? 30,
      ind.params.overbought ?? 70
    ).markers;
  } else if (ind.type === 'STRAT_SUPERTREND') {
    markers = calculateStrategySuperTrend(
      candles,
      ind.params.atrPeriod ?? 10,
      ind.params.mult ?? 3
    ).markers;
  } else if (ind.type === 'STRAT_BB') {
    markers = calculateStrategyBB(
      candles,
      ind.params.period ?? 20,
      ind.params.stdDev ?? 2
    ).markers;
  }

  const signalByTime = new Map<number, 1 | -1>();
  for (const m of markers) {
    if (m.text === 'Long') signalByTime.set(m.time, 1);
    else if (m.text === 'Short') signalByTime.set(m.time, -1);
  }

  const rawTrades: RawStrategyTrade[] = [];
  const barEquityArr = new Array<number>(candles.length).fill(initialCapital);
  let equity = initialCapital;
  let pos: RawOpenPosition | null = null;

  const fromSec = overrides?.fromTime !== undefined && Number.isFinite(overrides.fromTime) ? toSeconds(overrides.fromTime) : undefined;
  const toSec = overrides?.toTime !== undefined && Number.isFinite(overrides.toTime) ? toSeconds(overrides.toTime) : undefined;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const barSec = toSeconds(c.time);
    if (toSec !== undefined && barSec > toSec) {
      barEquityArr[i] = i > 0 ? barEquityArr[i - 1] : equity;
      continue;
    }
    if (pos) {
      if (c.high > pos.maxHigh) pos.maxHigh = c.high;
      if (c.low < pos.minLow) pos.minLow = c.low;
    }

    const sig = signalByTime.get(c.time);
    if (sig !== undefined) {
      if (pos && pos.dir !== sig) {
        const gross = (c.close - pos.entryPrice) * pos.qty * pos.dir;
        const exitComm = c.close * pos.qty * (commissionPct / 100);
        const totalComm = pos.entryCommission + exitComm;
        const net = gross - totalComm;
        equity += net;
        const runup =
          pos.dir === 1
            ? Math.max(0, (pos.maxHigh - pos.entryPrice) * pos.qty)
            : Math.max(0, (pos.entryPrice - pos.minLow) * pos.qty);
        const dd =
          pos.dir === 1
            ? Math.max(0, (pos.entryPrice - pos.minLow) * pos.qty)
            : Math.max(0, (pos.maxHigh - pos.entryPrice) * pos.qty);
        rawTrades.push({
          dir: pos.dir,
          entryBar: pos.entryBar,
          exitBar: i,
          entryTime: pos.entryTime,
          exitTime: c.time,
          entryPrice: pos.entryPrice,
          exitPrice: c.close,
          entrySignal: pos.entrySignal,
          exitSignal: sig === 1 ? 'Long Flip' : 'Short Flip',
          qty: pos.qty,
          pnl: net,
          commission: totalComm,
          runup,
          drawdown: dd,
          equityAfter: equity,
        });
        pos = null;
      }

      if (!pos && equity > 0 && c.close > 0) {
        const inRange =
          (fromSec === undefined || barSec >= fromSec) &&
          (toSec === undefined || barSec <= toSec);
        if (inRange) {
          const qty = (equity * (defaultQtyValue / 100)) / c.close;
          const entryComm = c.close * qty * (commissionPct / 100);
          pos = {
            dir: sig,
            entryBar: i,
            entryTime: c.time,
            entryPrice: c.close,
            entrySignal: sig === 1 ? 'Long' : 'Short',
            qty,
            entryCommission: entryComm,
            maxHigh: c.high,
            minLow: c.low,
          };
        }
      }
    }

    const unrealized = pos
      ? (c.close - pos.entryPrice) * pos.qty * pos.dir - pos.entryCommission
      : 0;
    barEquityArr[i] = equity + unrealized;
  }

  return buildStrategyReport(rawTrades, pos, candles, barEquityArr, {
    initialCapital,
    commissionPct,
    currency,
    fromTime: fromSec,
    toTime: toSec,
  });
}

// ============================================================
// Formatting helpers
// ============================================================

export function formatHoldingDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}D ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 2)}K`;
  return `${sign}${abs.toFixed(2)}`;
}

export function formatSignedCurrency(n: number, currency = 'USDT', showPlus = true): string {
  if (!Number.isFinite(n)) return `—`;
  const sign = n < 0 ? '-' : showPlus && n > 0 ? '+' : '';
  const body = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${body} ${currency}`.trim();
}

export function formatTradeDate(sec: number, includeYear = true): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const d = new Date(sec * 1000);
  const mon = MONTH_NAMES[d.getUTCMonth()];
  const day = d.getUTCDate();
  if (!includeYear) return `${mon} ${day}`;
  return `${mon} ${day}, ${d.getUTCFullYear()}`;
}

export function formatProfitFactor(pf: number): string {
  if (!Number.isFinite(pf)) return '∞';
  return pf.toFixed(3);
}
