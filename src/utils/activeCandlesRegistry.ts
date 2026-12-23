import type { Candle, Interval } from '../types/trading';

interface SymbolCandleEntry {
  candles: Candle[];
  interval: Interval;
}

const registry = new Map<string, SymbolCandleEntry>();

export function setSymbolCandles(symbol: string, candles: Candle[], interval: Interval): void {
  registry.set(symbol.toUpperCase(), { candles, interval });
}

export function getSymbolCandles(symbol: string): SymbolCandleEntry | undefined {
  return registry.get(symbol.toUpperCase());
}
