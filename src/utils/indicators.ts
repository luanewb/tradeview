import { getSymbolInfo } from '../constants/markets';
import type { Candle } from '../types/trading';

export interface LinePoint {
  time: number;
  value: number;
  color?: string;
}

export interface HistogramPoint {
  time: number;
  value: number;
  color: string;
}

export interface ChartMarkerPoint {
  time: number;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
  color: string;
  text?: string;
}

export interface StrategyOutput {
  markers: ChartMarkerPoint[];
  lines?: { data: LinePoint[]; color: string; lineStyle?: 'solid' | 'dashed' | 'dotted' }[];
  summary: { trades: number; winRate: number; netPct: number };
}

// ============================================================
// Low-level array moving-average helpers (length-preserving)
// ============================================================

export function smaValues(src: number[], period: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array<number>(n).fill(NaN);
  let sum = 0;
  let validCount = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (Number.isFinite(v)) {
      sum += v;
      validCount++;
    }
    if (i >= p) {
      const old = src[i - p];
      if (Number.isFinite(old)) {
        sum -= old;
        validCount--;
      }
    }
    if (i >= p - 1 && validCount === p) {
      out[i] = sum / p;
    }
  }
  return out;
}

export function emaValues(src: number[], period: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array<number>(n).fill(NaN);
  const k = 2 / (p + 1);
  let started = false;
  let ema = 0;
  let sum = 0;
  let count = 0;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (!started) {
      sum += v;
      count++;
      if (count === p) {
        ema = sum / p;
        out[i] = ema;
        started = true;
      }
    } else {
      ema = v * k + ema * (1 - k);
      out[i] = ema;
    }
  }
  return out;
}

export function rmaValues(src: number[], period: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array<number>(n).fill(NaN);
  const alpha = 1 / p;
  let started = false;
  let rma = 0;
  let sum = 0;
  let count = 0;

  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) continue;
    if (!started) {
      sum += v;
      count++;
      if (count === p) {
        rma = sum / p;
        out[i] = rma;
        started = true;
      }
    } else {
      rma = alpha * v + (1 - alpha) * rma;
      out[i] = rma;
    }
  }
  return out;
}

export function wmaValues(src: number[], period: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array<number>(n).fill(NaN);
  const denom = (p * (p + 1)) / 2;
  for (let i = p - 1; i < n; i++) {
    let weighted = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - p + 1 + j];
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      weighted += v * (j + 1);
    }
    if (ok) out[i] = weighted / denom;
  }
  return out;
}

export function trValues(candles: Candle[]): number[] {
  const n = candles.length;
  const out = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const c = candles[i];
    if (i === 0) {
      out[i] = c.high - c.low;
    } else {
      const prevClose = candles[i - 1].close;
      out[i] = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose)
      );
    }
  }
  return out;
}

export function atrValues(candles: Candle[], period: number): number[] {
  return rmaValues(trValues(candles), period);
}

export function stdevValues(src: number[], period: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(period));
  const mean = smaValues(src, p);
  const out = new Array<number>(n).fill(NaN);
  for (let i = p - 1; i < n; i++) {
    const m = mean[i];
    if (!Number.isFinite(m)) continue;
    let sq = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const d = src[j] - m;
      sq += d * d;
    }
    out[i] = Math.sqrt(sq / p);
  }
  return out;
}

export function toLinePoints(candles: Candle[], values: number[]): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const v = values[i];
    if (Number.isFinite(v)) {
      out.push({ time: candles[i].time, value: v });
    }
  }
  return out;
}

function estimateBarStep(candles: Candle[]): number {
  if (candles.length < 2) return 60;
  const diffs: number[] = [];
  const start = Math.max(1, candles.length - 40);
  for (let i = start; i < candles.length; i++) {
    const d = candles[i].time - candles[i - 1].time;
    if (d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return 60;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

// ============================================================
// Moving Averages & Overlays
// ============================================================

export function calculateSMA(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  const p = Math.max(1, Math.floor(period));
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= p) {
      sum -= candles[i - p].close;
    }
    if (i >= p - 1) {
      result.push({ time: candles[i].time, value: sum / p });
    }
  }
  return result;
}

export function calculateEMA(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  const p = Math.max(1, Math.floor(period));
  if (candles.length < p) return result;
  const k = 2 / (p + 1);
  let sum = 0;
  for (let i = 0; i < p; i++) {
    sum += candles[i].close;
  }
  let ema = sum / p;
  result.push({ time: candles[p - 1].time, value: ema });
  for (let i = p; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: ema });
  }
  return result;
}

export function calculateWMA(candles: Candle[], period: number): LinePoint[] {
  return toLinePoints(
    candles,
    wmaValues(
      candles.map((c) => c.close),
      period
    )
  );
}

export function calculateHMA(candles: Candle[], period: number): LinePoint[] {
  const p = Math.max(2, Math.floor(period));
  const half = Math.max(1, Math.floor(p / 2));
  const sqrtP = Math.max(1, Math.round(Math.sqrt(p)));
  const closes = candles.map((c) => c.close);
  const wHalf = wmaValues(closes, half);
  const wFull = wmaValues(closes, p);
  const diff = wHalf.map((v, i) => (Number.isFinite(v) && Number.isFinite(wFull[i]) ? 2 * v - wFull[i] : NaN));
  return toLinePoints(candles, wmaValues(diff, sqrtP));
}

export function calculateALMA(
  candles: Candle[],
  period: number,
  offset = 0.85,
  sigma = 6
): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const s = Math.max(0.01, sigma);
  const m = offset * (p - 1);
  const w = p / s;
  const weights: number[] = [];
  let norm = 0;
  for (let i = 0; i < p; i++) {
    const val = Math.exp(-((i - m) * (i - m)) / (2 * w * w));
    weights.push(val);
    norm += val;
  }
  const out: LinePoint[] = [];
  for (let i = p - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = 0; j < p; j++) {
      sum += candles[i - p + 1 + j].close * weights[j];
    }
    if (norm > 0 && Number.isFinite(sum)) {
      out.push({ time: candles[i].time, value: sum / norm });
    }
  }
  return out;
}

export function calculateDEMA(candles: Candle[], period: number): LinePoint[] {
  const closes = candles.map((c) => c.close);
  const e1 = emaValues(closes, period);
  const e2 = emaValues(e1, period);
  const vals = e1.map((v, i) => (Number.isFinite(v) && Number.isFinite(e2[i]) ? 2 * v - e2[i] : NaN));
  return toLinePoints(candles, vals);
}

export function calculateTEMA(candles: Candle[], period: number): LinePoint[] {
  const closes = candles.map((c) => c.close);
  const e1 = emaValues(closes, period);
  const e2 = emaValues(e1, period);
  const e3 = emaValues(e2, period);
  const vals = e1.map((v, i) =>
    Number.isFinite(v) && Number.isFinite(e2[i]) && Number.isFinite(e3[i])
      ? 3 * v - 3 * e2[i] + e3[i]
      : NaN
  );
  return toLinePoints(candles, vals);
}

export function calculateVWMA(candles: Candle[], period: number): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const out: LinePoint[] = [];
  let sumPV = 0;
  let sumV = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    sumPV += c.close * c.volume;
    sumV += c.volume;
    if (i >= p) {
      const old = candles[i - p];
      sumPV -= old.close * old.volume;
      sumV -= old.volume;
    }
    if (i >= p - 1 && sumV > 0) {
      out.push({ time: c.time, value: sumPV / sumV });
    }
  }
  return out;
}

export function calculateBollingerBands(
  candles: Candle[],
  period: number,
  stdDevMultiplier: number
): { upper: LinePoint[]; middle: LinePoint[]; lower: LinePoint[] } {
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  const p = Math.max(1, Math.floor(period));
  for (let i = p - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - p + 1; j <= i; j++) sum += candles[j].close;
    const mean = sum / p;
    let sqSum = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const d = candles[j].close - mean;
      sqSum += d * d;
    }
    const sd = Math.sqrt(sqSum / p);
    const t = candles[i].time;
    middle.push({ time: t, value: mean });
    upper.push({ time: t, value: mean + stdDevMultiplier * sd });
    lower.push({ time: t, value: mean - stdDevMultiplier * sd });
  }
  return { upper, middle, lower };
}

export function calculateKeltnerChannels(
  candles: Candle[],
  period = 20,
  mult = 2,
  atrPeriod = 10
): { upper: LinePoint[]; middle: LinePoint[]; lower: LinePoint[] } {
  const midArr = emaValues(
    candles.map((c) => c.close),
    period
  );
  const atrArr = atrValues(candles, atrPeriod);
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (Number.isFinite(midArr[i]) && Number.isFinite(atrArr[i])) {
      const t = candles[i].time;
      middle.push({ time: t, value: midArr[i] });
      upper.push({ time: t, value: midArr[i] + mult * atrArr[i] });
      lower.push({ time: t, value: midArr[i] - mult * atrArr[i] });
    }
  }
  return { upper, middle, lower };
}

export function calculateDonchianChannels(
  candles: Candle[],
  period = 20
): { upper: LinePoint[]; middle: LinePoint[]; lower: LinePoint[] } {
  const p = Math.max(1, Math.floor(period));
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  for (let i = p - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - p + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const t = candles[i].time;
    upper.push({ time: t, value: hi });
    lower.push({ time: t, value: lo });
    middle.push({ time: t, value: (hi + lo) / 2 });
  }
  return { upper, middle, lower };
}

export function calculateEnvelopes(
  candles: Candle[],
  period = 20,
  percent = 2.5
): { upper: LinePoint[]; middle: LinePoint[]; lower: LinePoint[] } {
  const midArr = smaValues(
    candles.map((c) => c.close),
    period
  );
  const k = percent / 100;
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const m = midArr[i];
    if (Number.isFinite(m)) {
      const t = candles[i].time;
      middle.push({ time: t, value: m });
      upper.push({ time: t, value: m * (1 + k) });
      lower.push({ time: t, value: m * (1 - k) });
    }
  }
  return { upper, middle, lower };
}

export function calculateIchimoku(
  candles: Candle[],
  convPeriod = 9,
  basePeriod = 26,
  spanBPeriod = 52,
  displacement = 26
): {
  tenkan: LinePoint[];
  kijun: LinePoint[];
  spanA: LinePoint[];
  spanB: LinePoint[];
  chikou: LinePoint[];
} {
  const n = candles.length;
  const step = estimateBarStep(candles);
  const midRange = (idx: number, len: number): number => {
    const p = Math.max(1, Math.floor(len));
    if (idx < p - 1) return NaN;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = idx - p + 1; j <= idx; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    return (hi + lo) / 2;
  };

  const disp = Math.max(0, Math.floor(displacement));
  const timeAtShift = (idx: number, shift: number): number => {
    const target = idx + shift;
    if (target >= 0 && target < n) return candles[target].time;
    if (target >= n) return candles[n - 1].time + (target - (n - 1)) * step;
    return candles[0].time + target * step;
  };

  const tenkan: LinePoint[] = [];
  const kijun: LinePoint[] = [];
  const spanA: LinePoint[] = [];
  const spanB: LinePoint[] = [];
  const chikou: LinePoint[] = [];

  for (let i = 0; i < n; i++) {
    const tk = midRange(i, convPeriod);
    const kj = midRange(i, basePeriod);
    const sb = midRange(i, spanBPeriod);
    const t = candles[i].time;
    if (Number.isFinite(tk)) tenkan.push({ time: t, value: tk });
    if (Number.isFinite(kj)) kijun.push({ time: t, value: kj });

    const futureTime = timeAtShift(i, disp);
    if (Number.isFinite(tk) && Number.isFinite(kj)) {
      spanA.push({ time: futureTime, value: (tk + kj) / 2 });
    }
    if (Number.isFinite(sb)) {
      spanB.push({ time: futureTime, value: sb });
    }
    if (i >= disp) {
      chikou.push({ time: candles[i - disp].time, value: candles[i].close });
    }
  }

  return { tenkan, kijun, spanA, spanB, chikou };
}

export function calculateParabolicSAR(
  candles: Candle[],
  start = 0.02,
  increment = 0.02,
  maxAf = 0.2
): LinePoint[] {
  const n = candles.length;
  if (n < 2) return [];
  const out: LinePoint[] = [];
  let bull = candles[1].close >= candles[0].close;
  let af = start;
  let ep = bull ? Math.max(candles[0].high, candles[1].high) : Math.min(candles[0].low, candles[1].low);
  let sar = bull ? Math.min(candles[0].low, candles[1].low) : Math.max(candles[0].high, candles[1].high);

  for (let i = 1; i < n; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    sar = sar + af * (ep - sar);

    if (bull) {
      if (i >= 2) {
        sar = Math.min(sar, prev.low, candles[i - 2].low);
      } else {
        sar = Math.min(sar, prev.low);
      }
      if (c.low < sar) {
        bull = false;
        sar = ep;
        ep = c.low;
        af = start;
      } else if (c.high > ep) {
        ep = c.high;
        af = Math.min(maxAf, af + increment);
      }
    } else {
      if (i >= 2) {
        sar = Math.max(sar, prev.high, candles[i - 2].high);
      } else {
        sar = Math.max(sar, prev.high);
      }
      if (c.high > sar) {
        bull = true;
        sar = ep;
        ep = c.high;
        af = start;
      } else if (c.low < ep) {
        ep = c.low;
        af = Math.min(maxAf, af + increment);
      }
    }

    if (Number.isFinite(sar)) {
      out.push({
        time: c.time,
        value: sar,
        color: bull ? '#089981' : '#F23645',
      });
    }
  }
  return out;
}

export function calculateSuperTrend(
  candles: Candle[],
  atrPeriod = 10,
  multiplier = 3
): { line: LinePoint[]; direction: { time: number; dir: 1 | -1 }[] } {
  const n = candles.length;
  const atr = atrValues(candles, atrPeriod);
  const line: LinePoint[] = [];
  const direction: { time: number; dir: 1 | -1 }[] = [];

  let prevUpper = NaN;
  let prevLower = NaN;
  let prevDir: 1 | -1 = 1; // 1 = uptrend (green), -1 = downtrend (red)
  let prevClose = NaN;

  for (let i = 0; i < n; i++) {
    const a = atr[i];
    if (!Number.isFinite(a)) continue;
    const c = candles[i];
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * a;
    const basicLower = hl2 - multiplier * a;

    const finalUpper =
      Number.isFinite(prevUpper) && Number.isFinite(prevClose) && prevClose <= prevUpper
        ? Math.min(basicUpper, prevUpper)
        : basicUpper;
    const finalLower =
      Number.isFinite(prevLower) && Number.isFinite(prevClose) && prevClose >= prevLower
        ? Math.max(basicLower, prevLower)
        : basicLower;

    let dir: 1 | -1;
    if (!Number.isFinite(prevUpper)) {
      dir = c.close >= hl2 ? 1 : -1;
    } else if (prevDir === -1 && c.close > finalUpper) {
      dir = 1;
    } else if (prevDir === 1 && c.close < finalLower) {
      dir = -1;
    } else {
      dir = prevDir;
    }

    const stVal = dir === 1 ? finalLower : finalUpper;
    line.push({
      time: c.time,
      value: stVal,
      color: dir === 1 ? '#089981' : '#F23645',
    });
    direction.push({ time: c.time, dir });

    prevUpper = finalUpper;
    prevLower = finalLower;
    prevDir = dir;
    prevClose = c.close;
  }

  return { line, direction };
}

export function calculateVWAP(candles: Candle[]): LinePoint[] {
  const result: LinePoint[] = [];
  let currentDay = -1;
  let cumTPV = 0;
  let cumVol = 0;

  for (const c of candles) {
    const day = Math.floor(c.time / 86400);
    if (day !== currentDay) {
      currentDay = day;
      cumTPV = 0;
      cumVol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    cumTPV += typical * c.volume;
    cumVol += c.volume;
    if (cumVol > 0) {
      result.push({ time: c.time, value: cumTPV / cumVol });
    }
  }
  return result;
}

export function calculatePivotPoints(candles: Candle[]): {
  p: LinePoint[];
  r1: LinePoint[];
  r2: LinePoint[];
  s1: LinePoint[];
  s2: LinePoint[];
} {
  const p: LinePoint[] = [];
  const r1: LinePoint[] = [];
  const r2: LinePoint[] = [];
  const s1: LinePoint[] = [];
  const s2: LinePoint[] = [];
  if (candles.length === 0) return { p, r1, r2, s1, s2 };

  // Group into daily buckets (or monthly if candles are >= daily)
  const step = estimateBarStep(candles);
  const bucketSec = step >= 86400 ? 86400 * 30 : 86400;

  let curBucket = -1;
  let curH = -Infinity;
  let curL = Infinity;
  let curC = candles[0].close;

  let pivP = NaN;
  let pivR1 = NaN;
  let pivR2 = NaN;
  let pivS1 = NaN;
  let pivS2 = NaN;

  for (const c of candles) {
    const b = Math.floor(c.time / bucketSec);
    if (b !== curBucket) {
      if (curBucket !== -1 && Number.isFinite(curH) && Number.isFinite(curL)) {
        pivP = (curH + curL + curC) / 3;
        pivR1 = 2 * pivP - curL;
        pivS1 = 2 * pivP - curH;
        pivR2 = pivP + (curH - curL);
        pivS2 = pivP - (curH - curL);
      }
      curBucket = b;
      curH = c.high;
      curL = c.low;
      curC = c.close;
    } else {
      if (c.high > curH) curH = c.high;
      if (c.low < curL) curL = c.low;
      curC = c.close;
    }
    if (Number.isFinite(pivP)) {
      p.push({ time: c.time, value: pivP });
      r1.push({ time: c.time, value: pivR1 });
      r2.push({ time: c.time, value: pivR2 });
      s1.push({ time: c.time, value: pivS1 });
      s2.push({ time: c.time, value: pivS2 });
    }
  }
  return { p, r1, r2, s1, s2 };
}

export function calculateRollingHighLow(
  candles: Candle[],
  period = 50
): { high: LinePoint[]; low: LinePoint[]; mid: LinePoint[] } {
  const dc = calculateDonchianChannels(candles, period);
  return { high: dc.upper, low: dc.lower, mid: dc.middle };
}

export function calculateLinearRegression(
  candles: Candle[],
  period = 50,
  mult = 2
): { middle: LinePoint[]; upper: LinePoint[]; lower: LinePoint[] } {
  const p = Math.max(2, Math.floor(period));
  const middle: LinePoint[] = [];
  const upper: LinePoint[] = [];
  const lower: LinePoint[] = [];

  for (let i = p - 1; i < candles.length; i++) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;
    for (let j = 0; j < p; j++) {
      const y = candles[i - p + 1 + j].close;
      sumX += j;
      sumY += y;
      sumXY += j * y;
      sumX2 += j * j;
    }
    const denom = p * sumX2 - sumX * sumX;
    if (denom === 0) continue;
    const slope = (p * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / p;
    const regVal = intercept + slope * (p - 1);

    let sqErr = 0;
    for (let j = 0; j < p; j++) {
      const y = candles[i - p + 1 + j].close;
      const pred = intercept + slope * j;
      const e = y - pred;
      sqErr += e * e;
    }
    const stdErr = Math.sqrt(sqErr / p);
    const t = candles[i].time;
    middle.push({ time: t, value: regVal });
    upper.push({ time: t, value: regVal + mult * stdErr });
    lower.push({ time: t, value: regVal - mult * stdErr });
  }
  return { middle, upper, lower };
}

// ============================================================
// Oscillators (Sub-panes)
// ============================================================

export function calculateRSI(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  const p = Math.max(1, Math.floor(period));
  if (candles.length <= p) return result;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= p; i++) {
    const change = candles[i].close - candles[i - 1].close;
    if (change >= 0) avgGain += change;
    else avgLoss -= change;
  }
  avgGain /= p;
  avgLoss /= p;

  const firstRsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  result.push({ time: candles[p].time, value: firstRsi });

  for (let i = p + 1; i < candles.length; i++) {
    const change = candles[i].close - candles[i - 1].close;
    const gain = change >= 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (p - 1) + gain) / p;
    avgLoss = (avgLoss * (p - 1) + loss) / p;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: candles[i].time, value: rsi });
  }
  return result;
}

export function rsiValues(src: number[], period: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array<number>(n).fill(NaN);
  const gains = new Array<number>(n).fill(NaN);
  const losses = new Array<number>(n).fill(NaN);
  for (let i = 1; i < n; i++) {
    if (!Number.isFinite(src[i]) || !Number.isFinite(src[i - 1])) continue;
    const diff = src[i] - src[i - 1];
    gains[i] = diff >= 0 ? diff : 0;
    losses[i] = diff < 0 ? -diff : 0;
  }
  const avgG = rmaValues(gains, p);
  const avgL = rmaValues(losses, p);
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(avgG[i]) && Number.isFinite(avgL[i])) {
      out[i] = avgL[i] === 0 ? 100 : 100 - 100 / (1 + avgG[i] / avgL[i]);
    }
  }
  return out;
}

export function calculateMACD(
  candles: Candle[],
  fastPeriod: number,
  slowPeriod: number,
  signalPeriod: number
): { macd: LinePoint[]; signal: LinePoint[]; histogram: HistogramPoint[] } {
  const fastEma = calculateEMA(candles, fastPeriod);
  const slowEma = calculateEMA(candles, slowPeriod);
  const fastMap = new Map(fastEma.map((p) => [p.time, p.value]));

  const macdLine: LinePoint[] = [];
  for (const s of slowEma) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdLine.push({ time: s.time, value: f - s.value });
    }
  }

  const sigP = Math.max(1, Math.floor(signalPeriod));
  const signalLine: LinePoint[] = [];
  const histogram: HistogramPoint[] = [];

  if (macdLine.length >= sigP) {
    const k = 2 / (sigP + 1);
    let sum = 0;
    for (let i = 0; i < sigP; i++) sum += macdLine[i].value;
    let sig = sum / sigP;
    let prevHist = macdLine[sigP - 1].value - sig;
    signalLine.push({ time: macdLine[sigP - 1].time, value: sig });
    histogram.push({
      time: macdLine[sigP - 1].time,
      value: prevHist,
      color: prevHist >= 0 ? 'rgba(8, 153, 129, 0.7)' : 'rgba(242, 54, 69, 0.7)',
    });

    for (let i = sigP; i < macdLine.length; i++) {
      sig = macdLine[i].value * k + sig * (1 - k);
      const hist = macdLine[i].value - sig;
      let color: string;
      if (hist >= 0) {
        color = hist >= prevHist ? '#26A69A' : '#B2DFDB';
      } else {
        color = hist <= prevHist ? '#EF5350' : '#FFCDD2';
      }
      signalLine.push({ time: macdLine[i].time, value: sig });
      histogram.push({ time: macdLine[i].time, value: hist, color });
      prevHist = hist;
    }
  }

  return { macd: macdLine, signal: signalLine, histogram };
}

export function calculateStochastic(
  candles: Candle[],
  kPeriod = 14,
  smoothK = 1,
  dPeriod = 3
): { k: LinePoint[]; d: LinePoint[] } {
  const n = candles.length;
  const kp = Math.max(1, Math.floor(kPeriod));
  const rawK = new Array<number>(n).fill(NaN);
  for (let i = kp - 1; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - kp + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const range = hi - lo;
    rawK[i] = range > 0 ? ((candles[i].close - lo) / range) * 100 : 50;
  }
  const kArr = smoothK > 1 ? smaValues(rawK, smoothK) : rawK;
  const dArr = smaValues(kArr, dPeriod);
  return { k: toLinePoints(candles, kArr), d: toLinePoints(candles, dArr) };
}

export function calculateStochRSI(
  candles: Candle[],
  rsiPeriod = 14,
  stochPeriod = 14,
  kSmooth = 3,
  dSmooth = 3
): { k: LinePoint[]; d: LinePoint[] } {
  const n = candles.length;
  const r = rsiValues(
    candles.map((c) => c.close),
    rsiPeriod
  );
  const sp = Math.max(1, Math.floor(stochPeriod));
  const raw = new Array<number>(n).fill(NaN);
  for (let i = sp - 1; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    let ok = true;
    for (let j = i - sp + 1; j <= i; j++) {
      if (!Number.isFinite(r[j])) {
        ok = false;
        break;
      }
      if (r[j] > hi) hi = r[j];
      if (r[j] < lo) lo = r[j];
    }
    if (ok) {
      raw[i] = hi - lo > 0 ? ((r[i] - lo) / (hi - lo)) * 100 : 50;
    }
  }
  const kArr = smaValues(raw, kSmooth);
  const dArr = smaValues(kArr, dSmooth);
  return { k: toLinePoints(candles, kArr), d: toLinePoints(candles, dArr) };
}

export function calculateATR(candles: Candle[], period = 14): LinePoint[] {
  return toLinePoints(candles, atrValues(candles, period));
}

export function calculateADX(
  candles: Candle[],
  period = 14
): { adx: LinePoint[]; plusDI: LinePoint[]; minusDI: LinePoint[] } {
  const n = candles.length;
  const p = Math.max(1, Math.floor(period));
  const plusDM = new Array<number>(n).fill(NaN);
  const minusDM = new Array<number>(n).fill(NaN);
  const tr = trValues(candles);

  for (let i = 1; i < n; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plusDM[i] = up > down && up > 0 ? up : 0;
    minusDM[i] = down > up && down > 0 ? down : 0;
  }

  const sTR = rmaValues(tr, p);
  const sPlus = rmaValues(plusDM, p);
  const sMinus = rmaValues(minusDM, p);
  const pDI = new Array<number>(n).fill(NaN);
  const mDI = new Array<number>(n).fill(NaN);
  const dx = new Array<number>(n).fill(NaN);

  for (let i = 0; i < n; i++) {
    if (Number.isFinite(sTR[i]) && sTR[i] > 0 && Number.isFinite(sPlus[i]) && Number.isFinite(sMinus[i])) {
      pDI[i] = (100 * sPlus[i]) / sTR[i];
      mDI[i] = (100 * sMinus[i]) / sTR[i];
      const sum = pDI[i] + mDI[i];
      dx[i] = sum > 0 ? (100 * Math.abs(pDI[i] - mDI[i])) / sum : 0;
    }
  }
  const adxArr = rmaValues(dx, p);
  return {
    adx: toLinePoints(candles, adxArr),
    plusDI: toLinePoints(candles, pDI),
    minusDI: toLinePoints(candles, mDI),
  };
}

export function calculateCCI(candles: Candle[], period = 20): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  const mean = smaValues(tp, p);
  const out: LinePoint[] = [];
  for (let i = p - 1; i < candles.length; i++) {
    const m = mean[i];
    if (!Number.isFinite(m)) continue;
    let mad = 0;
    for (let j = i - p + 1; j <= i; j++) mad += Math.abs(tp[j] - m);
    mad /= p;
    const val = mad > 0 ? (tp[i] - m) / (0.015 * mad) : 0;
    out.push({ time: candles[i].time, value: val });
  }
  return out;
}

export function calculateMFI(candles: Candle[], period = 14): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const n = candles.length;
  const out: LinePoint[] = [];
  if (n <= p) return out;
  const pos = new Array<number>(n).fill(0);
  const neg = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    const tp = (candles[i].high + candles[i].low + candles[i].close) / 3;
    const prevTp = (candles[i - 1].high + candles[i - 1].low + candles[i - 1].close) / 3;
    const mf = tp * candles[i].volume;
    if (tp > prevTp) pos[i] = mf;
    else if (tp < prevTp) neg[i] = mf;
  }
  for (let i = p; i < n; i++) {
    let sp = 0;
    let sn = 0;
    for (let j = i - p + 1; j <= i; j++) {
      sp += pos[j];
      sn += neg[j];
    }
    const val = sn === 0 ? 100 : 100 - 100 / (1 + sp / sn);
    out.push({ time: candles[i].time, value: val });
  }
  return out;
}

export function calculateOBV(candles: Candle[]): LinePoint[] {
  const out: LinePoint[] = [];
  let obv = 0;
  for (let i = 0; i < candles.length; i++) {
    if (i > 0) {
      if (candles[i].close > candles[i - 1].close) obv += candles[i].volume;
      else if (candles[i].close < candles[i - 1].close) obv -= candles[i].volume;
    }
    out.push({ time: candles[i].time, value: obv });
  }
  return out;
}

export function calculateADL(candles: Candle[]): LinePoint[] {
  const out: LinePoint[] = [];
  let adl = 0;
  for (const c of candles) {
    const hl = c.high - c.low;
    const mfm = hl > 0 ? (c.close - c.low - (c.high - c.close)) / hl : 0;
    adl += mfm * c.volume;
    out.push({ time: c.time, value: adl });
  }
  return out;
}

export function calculateCMF(candles: Candle[], period = 20): HistogramPoint[] {
  const p = Math.max(1, Math.floor(period));
  const out: HistogramPoint[] = [];
  const mfv = candles.map((c) => {
    const hl = c.high - c.low;
    const mfm = hl > 0 ? (c.close - c.low - (c.high - c.close)) / hl : 0;
    return mfm * c.volume;
  });
  for (let i = p - 1; i < candles.length; i++) {
    let sMFV = 0;
    let sVol = 0;
    for (let j = i - p + 1; j <= i; j++) {
      sMFV += mfv[j];
      sVol += candles[j].volume;
    }
    const val = sVol > 0 ? sMFV / sVol : 0;
    out.push({
      time: candles[i].time,
      value: val,
      color: val >= 0 ? 'rgba(8, 153, 129, 0.78)' : 'rgba(242, 54, 69, 0.78)',
    });
  }
  return out;
}

export function calculateWilliamsR(candles: Candle[], period = 14): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const out: LinePoint[] = [];
  for (let i = p - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - p + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const val = hi - lo > 0 ? ((hi - candles[i].close) / (hi - lo)) * -100 : -50;
    out.push({ time: candles[i].time, value: val });
  }
  return out;
}

export function calculateROC(candles: Candle[], period = 9): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const out: LinePoint[] = [];
  for (let i = p; i < candles.length; i++) {
    const prev = candles[i - p].close;
    if (prev !== 0) {
      out.push({ time: candles[i].time, value: ((candles[i].close - prev) / prev) * 100 });
    }
  }
  return out;
}

export function calculateMomentum(candles: Candle[], period = 10): LinePoint[] {
  const p = Math.max(1, Math.floor(period));
  const out: LinePoint[] = [];
  for (let i = p; i < candles.length; i++) {
    out.push({ time: candles[i].time, value: candles[i].close - candles[i - p].close });
  }
  return out;
}

export function calculateAwesomeOscillator(candles: Candle[]): HistogramPoint[] {
  const hl2 = candles.map((c) => (c.high + c.low) / 2);
  const s5 = smaValues(hl2, 5);
  const s34 = smaValues(hl2, 34);
  const out: HistogramPoint[] = [];
  let prev = NaN;
  for (let i = 0; i < candles.length; i++) {
    if (Number.isFinite(s5[i]) && Number.isFinite(s34[i])) {
      const val = s5[i] - s34[i];
      const rising = Number.isFinite(prev) ? val >= prev : val >= 0;
      out.push({
        time: candles[i].time,
        value: val,
        color: rising ? '#089981' : '#F23645',
      });
      prev = val;
    }
  }
  return out;
}

export function calculateTSI(
  candles: Candle[],
  longLen = 25,
  shortLen = 13,
  sigLen = 13
): { tsi: LinePoint[]; signal: LinePoint[] } {
  const n = candles.length;
  const pc = new Array<number>(n).fill(NaN);
  const apc = new Array<number>(n).fill(NaN);
  for (let i = 1; i < n; i++) {
    const d = candles[i].close - candles[i - 1].close;
    pc[i] = d;
    apc[i] = Math.abs(d);
  }
  const dsPC = emaValues(emaValues(pc, longLen), shortLen);
  const dsAPC = emaValues(emaValues(apc, longLen), shortLen);
  const tsiArr = dsPC.map((v, i) =>
    Number.isFinite(v) && Number.isFinite(dsAPC[i]) && dsAPC[i] !== 0 ? (100 * v) / dsAPC[i] : NaN
  );
  const sigArr = emaValues(tsiArr, sigLen);
  return { tsi: toLinePoints(candles, tsiArr), signal: toLinePoints(candles, sigArr) };
}

export function calculateBollingerPctB(
  candles: Candle[],
  period = 20,
  stdDev = 2
): LinePoint[] {
  const bb = calculateBollingerBands(candles, period, stdDev);
  const closeMap = new Map(candles.map((c) => [c.time, c.close]));
  const out: LinePoint[] = [];
  for (let i = 0; i < bb.upper.length; i++) {
    const u = bb.upper[i].value;
    const l = bb.lower[i].value;
    const c = closeMap.get(bb.upper[i].time);
    if (c !== undefined && u !== l) {
      out.push({ time: bb.upper[i].time, value: (c - l) / (u - l) });
    }
  }
  return out;
}

export function calculateBollingerWidth(
  candles: Candle[],
  period = 20,
  stdDev = 2
): LinePoint[] {
  const bb = calculateBollingerBands(candles, period, stdDev);
  const out: LinePoint[] = [];
  for (let i = 0; i < bb.middle.length; i++) {
    const m = bb.middle[i].value;
    if (m !== 0) {
      out.push({
        time: bb.middle[i].time,
        value: ((bb.upper[i].value - bb.lower[i].value) / m) * 100,
      });
    }
  }
  return out;
}

// ============================================================
// Profiles
// ============================================================

export function calculate24hVolume(candles: Candle[]): HistogramPoint[] {
  const out: HistogramPoint[] = [];
  let start = 0;
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].volume;
    const cutoff = candles[i].time - 86400;
    while (start < i && candles[start].time < cutoff) {
      sum -= candles[start].volume;
      start++;
    }
    const up = candles[i].close >= candles[i].open;
    out.push({
      time: candles[i].time,
      value: sum,
      color: up ? 'rgba(41, 98, 255, 0.52)' : 'rgba(242, 54, 69, 0.45)',
    });
  }
  return out;
}

export function calculateVisibleVolumeProfileLevels(
  candles: Candle[],
  rows = 24
): { poc: number; vah: number; val: number } | null {
  if (candles.length === 0) return null;
  let hi = -Infinity;
  let lo = Infinity;
  let totalVol = 0;
  for (const c of candles) {
    if (c.high > hi) hi = c.high;
    if (c.low < lo) lo = c.low;
    totalVol += c.volume;
  }
  if (!Number.isFinite(hi) || !Number.isFinite(lo) || hi <= lo || totalVol <= 0) return null;
  const r = Math.max(8, Math.min(100, Math.floor(rows)));
  const binSize = (hi - lo) / r;
  const bins = new Array<number>(r).fill(0);
  for (const c of candles) {
    const tp = (c.high + c.low + c.close) / 3;
    const idx = Math.max(0, Math.min(r - 1, Math.floor((tp - lo) / binSize)));
    bins[idx] += c.volume;
  }
  let pocIdx = 0;
  for (let i = 1; i < r; i++) {
    if (bins[i] > bins[pocIdx]) pocIdx = i;
  }
  const target = totalVol * 0.7;
  let vaVol = bins[pocIdx];
  let loIdx = pocIdx;
  let hiIdx = pocIdx;
  while (vaVol < target && (loIdx > 0 || hiIdx < r - 1)) {
    const addLo = loIdx > 0 ? bins[loIdx - 1] : -1;
    const addHi = hiIdx < r - 1 ? bins[hiIdx + 1] : -1;
    if (addHi >= addLo) {
      hiIdx++;
      vaVol += bins[hiIdx];
    } else {
      loIdx--;
      vaVol += bins[loIdx];
    }
  }
  return {
    poc: lo + (pocIdx + 0.5) * binSize,
    vah: lo + (hiIdx + 1) * binSize,
    val: lo + loIdx * binSize,
  };
}

// ============================================================
// Strategies (Markers + Summary)
// ============================================================

function summarizeTrades(trades: { entry: number; exit: number; dir: 1 | -1 }[]): {
  trades: number;
  winRate: number;
  netPct: number;
} {
  if (trades.length === 0) return { trades: 0, winRate: 0, netPct: 0 };
  let wins = 0;
  let netPct = 0;
  for (const t of trades) {
    const pct = t.entry > 0 ? ((t.exit - t.entry) / t.entry) * 100 * t.dir : 0;
    if (pct > 0) wins++;
    netPct += pct;
  }
  return {
    trades: trades.length,
    winRate: (wins / trades.length) * 100,
    netPct,
  };
}

export function calculateStrategyMACross(
  candles: Candle[],
  fast = 9,
  slow = 21
): StrategyOutput {
  const closes = candles.map((c) => c.close);
  const f = emaValues(closes, fast);
  const s = emaValues(closes, slow);
  const markers: ChartMarkerPoint[] = [];
  const trades: { entry: number; exit: number; dir: 1 | -1 }[] = [];
  let pos: { dir: 1 | -1; entry: number } | null = null;

  for (let i = 1; i < candles.length; i++) {
    if (!Number.isFinite(f[i]) || !Number.isFinite(s[i]) || !Number.isFinite(f[i - 1]) || !Number.isFinite(s[i - 1])) {
      continue;
    }
    const bullCross = f[i - 1] <= s[i - 1] && f[i] > s[i];
    const bearCross = f[i - 1] >= s[i - 1] && f[i] < s[i];
    if (bullCross) {
      markers.push({
        time: candles[i].time,
        position: 'belowBar',
        shape: 'arrowUp',
        color: '#089981',
        text: 'Long',
      });
      if (pos && pos.dir === -1) trades.push({ entry: pos.entry, exit: candles[i].close, dir: -1 });
      pos = { dir: 1, entry: candles[i].close };
    } else if (bearCross) {
      markers.push({
        time: candles[i].time,
        position: 'aboveBar',
        shape: 'arrowDown',
        color: '#F23645',
        text: 'Short',
      });
      if (pos && pos.dir === 1) trades.push({ entry: pos.entry, exit: candles[i].close, dir: 1 });
      pos = { dir: -1, entry: candles[i].close };
    }
  }

  return {
    markers,
    lines: [
      { data: toLinePoints(candles, f), color: '#2962FF' },
      { data: toLinePoints(candles, s), color: '#FF9800' },
    ],
    summary: summarizeTrades(trades),
  };
}

export function calculateStrategyRSI(
  candles: Candle[],
  period = 14,
  oversold = 30,
  overbought = 70
): StrategyOutput {
  const r = rsiValues(
    candles.map((c) => c.close),
    period
  );
  const markers: ChartMarkerPoint[] = [];
  const trades: { entry: number; exit: number; dir: 1 | -1 }[] = [];
  let pos: { dir: 1 | -1; entry: number } | null = null;

  for (let i = 1; i < candles.length; i++) {
    if (!Number.isFinite(r[i]) || !Number.isFinite(r[i - 1])) continue;
    if (r[i - 1] <= oversold && r[i] > oversold) {
      markers.push({
        time: candles[i].time,
        position: 'belowBar',
        shape: 'arrowUp',
        color: '#089981',
        text: 'Long',
      });
      if (pos && pos.dir === -1) trades.push({ entry: pos.entry, exit: candles[i].close, dir: -1 });
      pos = { dir: 1, entry: candles[i].close };
    } else if (r[i - 1] >= overbought && r[i] < overbought) {
      markers.push({
        time: candles[i].time,
        position: 'aboveBar',
        shape: 'arrowDown',
        color: '#F23645',
        text: 'Short',
      });
      if (pos && pos.dir === 1) trades.push({ entry: pos.entry, exit: candles[i].close, dir: 1 });
      pos = { dir: -1, entry: candles[i].close };
    }
  }
  return { markers, summary: summarizeTrades(trades) };
}

export function calculateStrategySuperTrend(
  candles: Candle[],
  atrPeriod = 10,
  mult = 3
): StrategyOutput {
  const st = calculateSuperTrend(candles, atrPeriod, mult);
  const closeByTime = new Map(candles.map((c) => [c.time, c.close]));
  const markers: ChartMarkerPoint[] = [];
  const trades: { entry: number; exit: number; dir: 1 | -1 }[] = [];
  let pos: { dir: 1 | -1; entry: number } | null = null;

  for (let i = 1; i < st.direction.length; i++) {
    const prev = st.direction[i - 1];
    const cur = st.direction[i];
    const price = closeByTime.get(cur.time) ?? 0;
    if (prev.dir === -1 && cur.dir === 1) {
      markers.push({
        time: cur.time,
        position: 'belowBar',
        shape: 'arrowUp',
        color: '#089981',
        text: 'Long',
      });
      if (pos && pos.dir === -1) trades.push({ entry: pos.entry, exit: price, dir: -1 });
      pos = { dir: 1, entry: price };
    } else if (prev.dir === 1 && cur.dir === -1) {
      markers.push({
        time: cur.time,
        position: 'aboveBar',
        shape: 'arrowDown',
        color: '#F23645',
        text: 'Short',
      });
      if (pos && pos.dir === 1) trades.push({ entry: pos.entry, exit: price, dir: 1 });
      pos = { dir: -1, entry: price };
    }
  }

  return {
    markers,
    lines: [{ data: st.line, color: '#089981' }],
    summary: summarizeTrades(trades),
  };
}

export function calculateStrategyBB(
  candles: Candle[],
  period = 20,
  stdDev = 2
): StrategyOutput {
  const bb = calculateBollingerBands(candles, period, stdDev);
  const upperMap = new Map(bb.upper.map((p) => [p.time, p.value]));
  const lowerMap = new Map(bb.lower.map((p) => [p.time, p.value]));
  const markers: ChartMarkerPoint[] = [];
  const trades: { entry: number; exit: number; dir: 1 | -1 }[] = [];
  let pos: { dir: 1 | -1; entry: number } | null = null;

  for (let i = 1; i < candles.length; i++) {
    const prevU = upperMap.get(candles[i - 1].time);
    const curU = upperMap.get(candles[i].time);
    const prevL = lowerMap.get(candles[i - 1].time);
    const curL = lowerMap.get(candles[i].time);
    if (prevU === undefined || curU === undefined || prevL === undefined || curL === undefined) {
      continue;
    }
    if (candles[i - 1].close <= prevU && candles[i].close > curU && (!pos || pos.dir === -1)) {
      markers.push({
        time: candles[i].time,
        position: 'belowBar',
        shape: 'arrowUp',
        color: '#089981',
        text: 'Long',
      });
      if (pos && pos.dir === -1) trades.push({ entry: pos.entry, exit: candles[i].close, dir: -1 });
      pos = { dir: 1, entry: candles[i].close };
    } else if (candles[i - 1].close >= prevL && candles[i].close < curL && (!pos || pos.dir === 1)) {
      markers.push({
        time: candles[i].time,
        position: 'aboveBar',
        shape: 'arrowDown',
        color: '#F23645',
        text: 'Short',
      });
      if (pos && pos.dir === 1) trades.push({ entry: pos.entry, exit: candles[i].close, dir: 1 });
      pos = { dir: -1, entry: candles[i].close };
    }
  }

  return {
    markers,
    lines: [
      { data: bb.upper, color: 'rgba(41, 98, 255, 0.7)' },
      { data: bb.middle, color: 'rgba(255, 109, 0, 0.7)', lineStyle: 'dashed' },
      { data: bb.lower, color: 'rgba(41, 98, 255, 0.7)' },
    ],
    summary: summarizeTrades(trades),
  };
}

// ============================================================
// Candlestick Pattern Detection
// ============================================================

export function detectCandlestickPatterns(
  candles: Candle[],
  mode: 'all' | 'engulfing' | 'doji' | 'hammer' | 'star'
): ChartMarkerPoint[] {
  const markers: ChartMarkerPoint[] = [];
  const checkEng = mode === 'all' || mode === 'engulfing';
  const checkDoji = mode === 'all' || mode === 'doji';
  const checkHam = mode === 'all' || mode === 'hammer';
  const checkStar = mode === 'all' || mode === 'star';

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const body = Math.abs(c.close - c.open);
    const range = c.high - c.low;
    if (range <= 0) continue;
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;
    const prevBody = Math.abs(p.close - p.open);
    const isBull = c.close > c.open;
    const isBear = c.close < c.open;
    const prevBull = p.close > p.open;
    const prevBear = p.close < p.open;

    let added = false;

    if (checkEng) {
      if (prevBear && isBull && c.open <= p.close && c.close >= p.open && body > prevBody * 1.05) {
        markers.push({
          time: c.time,
          position: 'belowBar',
          shape: 'arrowUp',
          color: '#089981',
          text: 'BU',
        });
        added = true;
      } else if (prevBull && isBear && c.open >= p.close && c.close <= p.open && body > prevBody * 1.05) {
        markers.push({
          time: c.time,
          position: 'aboveBar',
          shape: 'arrowDown',
          color: '#F23645',
          text: 'BE',
        });
        added = true;
      }
    }

    if (!added && checkStar && i >= 2) {
      const p2 = candles[i - 2];
      const p2Body = Math.abs(p2.close - p2.open);
      const p2Range = p2.high - p2.low;
      const p1Range = p.high - p.low;
      const smallMid = p1Range > 0 && prevBody / p1Range < 0.35;
      const bigP2 = p2Range > 0 && p2Body / p2Range > 0.55;
      if (bigP2 && smallMid && body / range > 0.5) {
        if (p2.close < p2.open && isBull && c.close > (p2.open + p2.close) / 2) {
          markers.push({
            time: c.time,
            position: 'belowBar',
            shape: 'circle',
            color: '#089981',
            text: 'MS',
          });
          added = true;
        } else if (p2.close > p2.open && isBear && c.close < (p2.open + p2.close) / 2) {
          markers.push({
            time: c.time,
            position: 'aboveBar',
            shape: 'circle',
            color: '#F23645',
            text: 'ES',
          });
          added = true;
        }
      }
    }

    if (!added && checkHam) {
      if (body / range < 0.35 && lowerWick >= body * 2 && upperWick <= body * 0.6 && lowerWick / range > 0.55) {
        markers.push({
          time: c.time,
          position: 'belowBar',
          shape: 'square',
          color: '#089981',
          text: 'H',
        });
        added = true;
      } else if (body / range < 0.35 && upperWick >= body * 2 && lowerWick <= body * 0.6 && upperWick / range > 0.55) {
        markers.push({
          time: c.time,
          position: 'aboveBar',
          shape: 'square',
          color: '#F23645',
          text: 'SS',
        });
        added = true;
      }
    }

    if (!added && checkDoji) {
      if (body / range <= 0.08 && upperWick > range * 0.2 && lowerWick > range * 0.2) {
        markers.push({
          time: c.time,
          position: 'aboveBar',
          shape: 'circle',
          color: '#FF9800',
          text: 'D',
        });
      }
    }
  }

  return markers;
}

// ============================================================
// Heikin Ashi & Formatters (unchanged public API)
// ============================================================

export function calculateHeikinAshi(candles: Candle[]): Candle[] {
  const result: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const prev = result[i - 1];
    const haOpen = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    result.push({
      time: c.time,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: c.volume,
    });
  }
  return result;
}

export function getPricePrecision(price: number, symbol?: string): number {
  if (symbol) {
    const info = getSymbolInfo(symbol);
    if (info.category === 'forex') {
      if (info.symbol === 'DXY') return 3;
      if (info.quoteAsset === 'JPY') return 3;
      if (info.quoteAsset === 'VND' || info.quoteAsset === 'KRW') return 0;
      return 5;
    }
    if (info.category === 'commodities') {
      if (
        info.symbol === 'XAGUSD' ||
        info.symbol === 'NGAS' ||
        info.symbol === 'COPPER' ||
        info.symbol === 'RBOB' ||
        info.symbol === 'HOIL'
      ) {
        return 3;
      }
      return 2;
    }
    if (info.category === 'stocks') {
      return Math.abs(price) >= 1 || !Number.isFinite(price) ? 2 : 4;
    }
  }
  if (!Number.isFinite(price) || price === 0) return 2;
  const abs = Math.abs(price);
  if (abs >= 1000) return 2;
  if (abs >= 100) return 2;
  if (abs >= 10) return 3;
  if (abs >= 1) return 4;
  if (abs >= 0.01) return 5;
  if (abs >= 0.0001) return 7;
  return 8;
}

export function formatPrice(price: number, symbol?: string): string {
  if (!Number.isFinite(price)) return '—';
  const precision = getPricePrecision(price, symbol);
  return price.toLocaleString('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
}

export function formatPricePlain(price: number, symbol?: string): string {
  if (!Number.isFinite(price)) return '0';
  const precision = getPricePrecision(price, symbol);
  return price.toFixed(precision);
}

export function formatVolume(vol: number): string {
  if (!Number.isFinite(vol)) return '0';
  const abs = Math.abs(vol);
  if (abs >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return vol.toFixed(2);
}

export function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCountdown(remainingSeconds: number): string {
  if (remainingSeconds <= 0) return '00:00';
  const days = Math.floor(remainingSeconds / 86400);
  const hours = Math.floor((remainingSeconds % 86400) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = Math.floor(remainingSeconds % 60);
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h`;
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}
