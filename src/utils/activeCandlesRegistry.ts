import { INTERVAL_SECONDS } from '../constants/defaults';
import type { Candle, Interval } from '../types/trading';

interface SymbolCandleEntry {
  candles: Candle[];
  interval: Interval;
  lastBarConfirmed?: boolean;
}

type CandleListener = (symbol: string, interval: Interval) => void;

const MAX_REGISTRY_SYMBOLS = 48;
const MAX_SYMBOL_INTERVAL_ENTRIES = 96;

const registry = new Map<string, SymbolCandleEntry>();
const bySymbolInterval = new Map<string, SymbolCandleEntry>();
const listeners = new Set<CandleListener>();

function lruSet<T>(map: Map<string, T>, key: string, value: T, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function estimateLastBarConfirmed(
  candles: Candle[],
  interval: Interval,
  nowSec = Math.floor(Date.now() / 1000),
  mt5DailyUtcOffsetSec = 0
): boolean {
  if (candles.length === 0) return true;
  const lastBar = candles[candles.length - 1];
  let nextBarCloseSec: number;
  if (interval === '1M') {
    const dt = new Date(lastBar.time * 1000);
    nextBarCloseSec = Math.floor(
      Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000
    );
  } else {
    nextBarCloseSec = lastBar.time + INTERVAL_SECONDS[interval];
  }
  const isNonIntraday =
    interval === '1d' || interval === '3d' || interval === '1w' || interval === '1M';
  if (isNonIntraday && mt5DailyUtcOffsetSec !== 0) {
    nextBarCloseSec -= mt5DailyUtcOffsetSec;
  }
  return nowSec >= nextBarCloseSec;
}

export function subscribeCandles(fn: CandleListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setSymbolCandles(
  symbol: string,
  candles: Candle[],
  interval: Interval,
  lastBarConfirmed?: boolean,
  options?: { background?: boolean }
): void {
  const upper = symbol.toUpperCase();
  const key = `${upper}:${interval}`;
  let resolvedConfirmed = lastBarConfirmed;
  if (resolvedConfirmed === undefined) {
    const prev = bySymbolInterval.get(key);
    const lastTime = candles[candles.length - 1]?.time;
    const prevLastTime = prev?.candles[prev.candles.length - 1]?.time;
    if (prev?.lastBarConfirmed !== undefined && lastTime !== undefined && lastTime === prevLastTime) {
      resolvedConfirmed = prev.lastBarConfirmed;
    } else {
      resolvedConfirmed = estimateLastBarConfirmed(candles, interval);
    }
  }
  const entry: SymbolCandleEntry = { candles, interval, lastBarConfirmed: resolvedConfirmed };
  if (!options?.background || !registry.has(upper)) {
    lruSet(registry, upper, entry, MAX_REGISTRY_SYMBOLS);
  }
  lruSet(bySymbolInterval, key, entry, MAX_SYMBOL_INTERVAL_ENTRIES);
  listeners.forEach((fn) => fn(upper, interval));
}

export function getSymbolCandles(symbol: string, interval?: Interval): SymbolCandleEntry | undefined {
  const upper = symbol.toUpperCase();
  if (interval) {
    const key = `${upper}:${interval}`;
    const entry = bySymbolInterval.get(key);
    if (entry) {
      bySymbolInterval.delete(key);
      bySymbolInterval.set(key, entry);
    }
    return entry;
  }
  const entry = registry.get(upper);
  if (entry) {
    registry.delete(upper);
    registry.set(upper, entry);
  }
  return entry;
}
