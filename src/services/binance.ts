import { FALLBACK_SYMBOLS, INTERVAL_SECONDS } from '../constants/defaults';
import type { Candle, Interval, SymbolInfo, TickerData } from '../types/trading';

const REST_BASES = ['https://api.binance.com', 'https://data-api.binance.vision'];
const WS_BASES = ['wss://stream.binance.com:9443/ws', 'wss://data-stream.binance.vision/ws'];

const DEMO_BASE_PRICES: Record<string, number> = {
  BTCUSDT: 94250,
  ETHUSDT: 3320,
  SOLUSDT: 196.4,
  BNBUSDT: 695.2,
  XRPUSDT: 2.38,
  DOGEUSDT: 0.342,
  ADAUSDT: 0.945,
  AVAXUSDT: 39.8,
  LINKUSDT: 23.6,
  SUIUSDT: 4.18,
  PEPEUSDT: 0.0000192,
  TONUSDT: 5.65,
};

let cachedSymbols: SymbolInfo[] | null = null;
let lastDemoPriceMap = new Map<string, number>();
let usingFallbackData = false;

export function isUsingFallbackData(): boolean {
  return usingFallbackData;
}

async function fetchWithFallback(path: string, timeoutMs = 8000): Promise<Response> {
  let lastError: unknown;
  for (const base of REST_BASES) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}${path}`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        usingFallbackData = false;
        return res;
      }
      lastError = new Error(`HTTP ${res.status} from ${base}`);
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
    }
  }
  throw lastError ?? new Error('All Binance endpoints failed');
}

export function generateDemoCandles(symbol: string, interval: Interval, count = 300, endTimeSec?: number): Candle[] {
  const step = INTERVAL_SECONDS[interval];
  const nowSec = endTimeSec ?? Math.floor(Date.now() / 1000 / step) * step;
  const basePrice = lastDemoPriceMap.get(symbol) ?? DEMO_BASE_PRICES[symbol] ?? 100;
  const candles: Candle[] = [];
  let price = basePrice * (0.94 + Math.random() * 0.05);

  for (let i = count - 1; i >= 0; i--) {
    const time = nowSec - i * step;
    const volatility = basePrice * (interval === '1m' ? 0.0022 : interval === '1d' ? 0.025 : 0.006);
    const drift = (Math.random() - 0.492) * volatility;
    const open = price;
    const close = Math.max(basePrice * 0.2, open + drift);
    const wickUp = Math.random() * volatility * 0.8;
    const wickDown = Math.random() * volatility * 0.8;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(basePrice * 0.1, Math.min(open, close) - wickDown);
    const volume = (Math.random() * 800 + 120) * (basePrice < 1 ? 1_000_000 : basePrice < 100 ? 1000 : 12);
    candles.push({ time, open, high, low, close, volume });
    price = close;
  }

  lastDemoPriceMap.set(symbol, price);
  return candles;
}

export async function fetchKlines(
  symbol: string,
  interval: Interval,
  limit = 500,
  endTimeMs?: number
): Promise<{ candles: Candle[]; isDemo: boolean }> {
  const params = new URLSearchParams({
    symbol: symbol.toUpperCase(),
    interval,
    limit: String(limit),
  });
  if (endTimeMs !== undefined) {
    params.set('endTime', String(Math.floor(endTimeMs)));
  }

  try {
    const res = await fetchWithFallback(`/api/v3/klines?${params.toString()}`);
    const raw = (await res.json()) as unknown[][];
    const map = new Map<number, Candle>();
    for (const k of raw) {
      const time = Math.floor(Number(k[0]) / 1000);
      map.set(time, {
        time,
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      });
    }
    const candles = Array.from(map.values()).sort((a, b) => a.time - b.time);
    return { candles, isDemo: false };
  } catch {
    usingFallbackData = true;
    const endSec = endTimeMs !== undefined ? Math.floor(endTimeMs / 1000) : undefined;
    return { candles: generateDemoCandles(symbol, interval, Math.min(limit, 300), endSec), isDemo: true };
  }
}

export async function fetchExchangeSymbols(): Promise<SymbolInfo[]> {
  if (cachedSymbols && cachedSymbols.length > 0) return cachedSymbols;
  try {
    const res = await fetchWithFallback('/api/v3/exchangeInfo?permissions=SPOT', 10000);
    const data = (await res.json()) as {
      symbols: { symbol: string; status: string; baseAsset: string; quoteAsset: string }[];
    };
    const descMap = new Map(FALLBACK_SYMBOLS.map((s) => [s.symbol, s.description]));
    const usdtPairs = data.symbols
      .filter((s) => s.status === 'TRADING' && s.quoteAsset === 'USDT')
      .map((s) => ({
        symbol: s.symbol,
        baseAsset: s.baseAsset,
        quoteAsset: s.quoteAsset,
        description: descMap.get(s.symbol),
      }))
      .sort((a, b) => {
        const aTop = FALLBACK_SYMBOLS.findIndex((f) => f.symbol === a.symbol);
        const bTop = FALLBACK_SYMBOLS.findIndex((f) => f.symbol === b.symbol);
        if (aTop !== -1 && bTop !== -1) return aTop - bTop;
        if (aTop !== -1) return -1;
        if (bTop !== -1) return 1;
        return a.symbol.localeCompare(b.symbol);
      });
    cachedSymbols = usdtPairs.length > 0 ? usdtPairs : FALLBACK_SYMBOLS;
    return cachedSymbols;
  } catch {
    return FALLBACK_SYMBOLS;
  }
}

export async function fetch24hTickers(symbols: string[]): Promise<TickerData[]> {
  if (symbols.length === 0) return [];
  try {
    const encoded = encodeURIComponent(JSON.stringify(symbols.map((s) => s.toUpperCase())));
    const res = await fetchWithFallback(`/api/v3/ticker/24hr?symbols=${encoded}`);
    const data = (await res.json()) as {
      symbol: string;
      lastPrice: string;
      priceChange: string;
      priceChangePercent: string;
      highPrice: string;
      lowPrice: string;
      volume: string;
      quoteVolume: string;
    }[];
    return data.map((d) => ({
      symbol: d.symbol,
      price: Number(d.lastPrice),
      priceChange: Number(d.priceChange),
      priceChangePercent: Number(d.priceChangePercent),
      highPrice: Number(d.highPrice),
      lowPrice: Number(d.lowPrice),
      volume: Number(d.volume),
      quoteVolume: Number(d.quoteVolume),
      lastDirection: 'flat',
      updatedAt: Date.now(),
    }));
  } catch {
    return symbols.map((sym) => {
      const base = lastDemoPriceMap.get(sym) ?? DEMO_BASE_PRICES[sym] ?? 100;
      const pct = (Math.random() - 0.45) * 6;
      const chg = (base * pct) / 100;
      return {
        symbol: sym,
        price: base,
        priceChange: chg,
        priceChangePercent: pct,
        highPrice: base * 1.032,
        lowPrice: base * 0.971,
        volume: 125000,
        quoteVolume: 125000 * base,
        lastDirection: 'flat',
        updatedAt: Date.now(),
      };
    });
  }
}

type KlineCallback = (candle: Candle, isClosed: boolean) => void;

interface KlineSubEntry {
  ws: WebSocket | null;
  callbacks: Set<KlineCallback>;
  retries: number;
  baseIdx: number;
  reconnectTimer: number | null;
  demoTimer: number | null;
  closedByUs: boolean;
}

function safeCloseWs(ws: WebSocket | null) {
  if (!ws) return;
  ws.onmessage = null;
  ws.onerror = null;
  ws.onclose = null;
  if (ws.readyState === WebSocket.OPEN) {
    ws.close();
  } else if (ws.readyState === WebSocket.CONNECTING) {
    ws.onopen = () => ws.close();
  }
}

class KlineWebSocketManager {
  private subs = new Map<string, KlineSubEntry>();

  subscribe(symbol: string, interval: Interval, cb: KlineCallback): () => void {
    const key = `${symbol.toLowerCase()}@kline_${interval}`;
    let entry = this.subs.get(key);
    if (!entry) {
      entry = {
        ws: null,
        callbacks: new Set(),
        retries: 0,
        baseIdx: 0,
        reconnectTimer: null,
        demoTimer: null,
        closedByUs: false,
      };
      this.subs.set(key, entry);
      this.connect(key, symbol.toUpperCase(), interval, entry);
    }
    entry.callbacks.add(cb);

    return () => {
      const cur = this.subs.get(key);
      if (!cur) return;
      cur.callbacks.delete(cb);
      if (cur.callbacks.size === 0) {
        cur.closedByUs = true;
        if (cur.reconnectTimer) window.clearTimeout(cur.reconnectTimer);
        if (cur.demoTimer) window.clearInterval(cur.demoTimer);
        safeCloseWs(cur.ws);
        this.subs.delete(key);
      }
    };
  }

  private connect(stream: string, symbol: string, interval: Interval, entry: KlineSubEntry) {
    if (entry.closedByUs) return;
    const base = WS_BASES[entry.baseIdx % WS_BASES.length];
    try {
      const ws = new WebSocket(`${base}/${stream}`);
      entry.ws = ws;

      ws.onopen = () => {
        entry.retries = 0;
        if (entry.demoTimer) {
          window.clearInterval(entry.demoTimer);
          entry.demoTimer = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            k?: {
              t: number;
              o: string;
              h: string;
              l: string;
              c: string;
              v: string;
              x: boolean;
            };
          };
          if (!msg.k) return;
          const k = msg.k;
          const candle: Candle = {
            time: Math.floor(k.t / 1000),
            open: Number(k.o),
            high: Number(k.h),
            low: Number(k.l),
            close: Number(k.c),
            volume: Number(k.v),
          };
          lastDemoPriceMap.set(symbol, candle.close);
          entry.callbacks.forEach((cb) => cb(candle, k.x));
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onclose = () => {
        if (entry.closedByUs) return;
        entry.retries += 1;
        entry.baseIdx += 1;
        if (entry.retries >= 4 && !entry.demoTimer) {
          this.startDemoTicks(symbol, interval, entry);
        }
        const delay = Math.min(15000, 1000 * Math.pow(1.6, entry.retries));
        entry.reconnectTimer = window.setTimeout(() => {
          this.connect(stream, symbol, interval, entry);
        }, delay);
      };
    } catch {
      if (!entry.demoTimer) {
        this.startDemoTicks(symbol, interval, entry);
      }
    }
  }

  private startDemoTicks(symbol: string, interval: Interval, entry: KlineSubEntry) {
    const step = INTERVAL_SECONDS[interval];
    let currentTime = Math.floor(Date.now() / 1000 / step) * step;
    let open = lastDemoPriceMap.get(symbol) ?? DEMO_BASE_PRICES[symbol] ?? 100;
    let close = open;
    let high = open;
    let low = open;
    let volume = 100;

    entry.demoTimer = window.setInterval(() => {
      if (entry.closedByUs) return;
      const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
      if (nowBucket > currentTime) {
        currentTime = nowBucket;
        open = close;
        high = close;
        low = close;
        volume = 10;
      }
      const delta = close * (Math.random() - 0.5) * 0.0012;
      close = Math.max(open * 0.5, close + delta);
      high = Math.max(high, close);
      low = Math.min(low, close);
      volume += Math.random() * 15;
      lastDemoPriceMap.set(symbol, close);
      const candle: Candle = { time: currentTime, open, high, low, close, volume };
      entry.callbacks.forEach((cb) => cb(candle, false));
    }, 1500);
  }
}

export const klineWS = new KlineWebSocketManager();

type TickerCallback = (updates: Partial<TickerData>[]) => void;

class TickerWebSocketManager {
  private ws: WebSocket | null = null;
  private cb: TickerCallback | null = null;
  private baseIdx = 0;
  private retries = 0;
  private reconnectTimer: number | null = null;
  private closed = false;

  start(cb: TickerCallback) {
    this.cb = cb;
    this.closed = false;
    this.connect();
  }

  stop() {
    this.closed = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    safeCloseWs(this.ws);
    this.ws = null;
  }

  private connect() {
    if (this.closed) return;
    const base = WS_BASES[this.baseIdx % WS_BASES.length];
    try {
      const ws = new WebSocket(`${base}/!miniTicker@arr`);
      this.ws = ws;

      ws.onopen = () => {
        this.retries = 0;
      };

      ws.onmessage = (event) => {
        if (!this.cb) return;
        try {
          const arr = JSON.parse(event.data as string) as {
            s: string;
            c: string;
            o: string;
            h: string;
            l: string;
            v: string;
            q: string;
          }[];
          if (!Array.isArray(arr)) return;
          const updates: Partial<TickerData>[] = [];
          for (const item of arr) {
            if (!item.s.endsWith('USDT')) continue;
            const close = Number(item.c);
            const open = Number(item.o);
            const change = close - open;
            const pct = open > 0 ? (change / open) * 100 : 0;
            updates.push({
              symbol: item.s,
              price: close,
              priceChange: change,
              priceChangePercent: pct,
              highPrice: Number(item.h),
              lowPrice: Number(item.l),
              volume: Number(item.v),
              quoteVolume: Number(item.q),
            });
          }
          if (updates.length > 0) this.cb(updates);
        } catch {
          // ignore
        }
      };

      ws.onerror = () => ws.close();

      ws.onclose = () => {
        if (this.closed) return;
        this.retries += 1;
        this.baseIdx += 1;
        const delay = Math.min(15000, 1500 * Math.pow(1.5, this.retries));
        this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
      };
    } catch {
      // retry silently
    }
  }
}

export const tickerWS = new TickerWebSocketManager();
