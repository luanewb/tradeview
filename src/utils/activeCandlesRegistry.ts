import type { Candle, Interval } from '../types/trading';

interface SymbolCandleEntry {
  candles: Candle[];
  interval: Interval;
}

const registry = new Map<string, SymbolCandleEntry>();
const bySymbolInterval = new Map<string, SymbolCandleEntry>();
const listeners = new Set<() => void>();

export function subscribeCandles(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setSymbolCandles(symbol: string, candles: Candle[], interval: Interval): void {
  const upper = symbol.toUpperCase();
  const entry: SymbolCandleEntry = { candles, interval };
  registry.set(upper, entry);
  bySymbolInterval.set(`${upper}:${interval}`, entry);
  listeners.forEach((fn) => fn());
}

export function getSymbolCandles(symbol: string, interval?: Interval): SymbolCandleEntry | undefined {
  const upper = symbol.toUpperCase();
  if (interval) {
    const exact = bySymbolInterval.get(`${upper}:${interval}`);
    if (exact) return exact;
  }
  return registry.get(upper);
}
