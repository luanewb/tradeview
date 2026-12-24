import { getSymbolInfo } from '../constants/markets';
import type { Candle } from '../types/trading';

export interface LinePoint {
  time: number;
  value: number;
}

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

export function calculateMACD(
  candles: Candle[],
  fastPeriod: number,
  slowPeriod: number,
  signalPeriod: number
): { macd: LinePoint[]; signal: LinePoint[]; histogram: { time: number; value: number; color: string }[] } {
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
  const histogram: { time: number; value: number; color: string }[] = [];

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
