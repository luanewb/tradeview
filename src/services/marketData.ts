import { FALLBACK_FUTURES_SYMBOLS, FALLBACK_SYMBOLS, INTERVAL_SECONDS } from '../constants/defaults';
import {
  STATIC_MARKET_SYMBOLS,
  findStaticByProviderSymbol,
  getPersistedCustomSymbols,
  getSymbolInfo,
  registerSymbol,
  resolveUserSymbolInput,
  normalizeSearchText,
} from '../constants/markets';
import type { Candle, DataSource, Interval, SymbolInfo, TickerData } from '../types/trading';
import { emitExternalSettingChange } from '../utils/syncEvents';

export {
  getSymbolInfo,
  registerSymbol,
  resolveUserSymbolInput,
  normalizeSearchText,
};

const SPOT_REST_BASES = [
  '/api/binance-spot',
  '/api/binance-spot2',
  'https://data-api.binance.vision',
  'https://api.binance.com',
];
const SPOT_WS_BASES = ['wss://stream.binance.com:9443/ws', 'wss://data-stream.binance.vision/ws'];

const FAPI_REST_BASES = ['/api/binance-fapi', 'https://fapi.binance.com'];
const FAPI_WS_BASES = ['wss://fstream.binance.com/market/ws'];

const DAPI_REST_BASES = ['/api/binance-dapi', 'https://dapi.binance.com'];
const DAPI_WS_BASES = [
  'wss://dstream.binance.com/market/ws',
  'wss://dstream.binance.com/ws',
];

const YAHOO_BASES = ['/api/yahoo', '/api/yahoo2'];
const TWELVEDATA_BASE = '/api/twelvedata';
const FXCM_RATES_URL = '/api/fxcm-rates/RatesXML';
const MT5_BASE = '/api/mt5';
const TWELVEDATA_KEY_STORAGE = 'tradeview-twelvedata-key-v1';
const MT5_ENABLED_STORAGE = 'tradeview-mt5-enabled-v1';

interface Mt5SymbolRaw {
  name: string;
  description?: string;
  path?: string;
  category?: 'forex' | 'commodities' | 'indices' | 'stocks' | 'crypto';
  isCrypto?: boolean;
  digits?: number;
  visible?: boolean;
}

interface Mt5SymbolsResponse {
  connected: boolean;
  server?: string | null;
  company?: string | null;
  utcOffsetSec?: number;
  symbols?: Mt5SymbolRaw[];
  aliases?: Record<string, string>;
}

interface Mt5HealthResponse {
  connected: boolean;
  server?: string | null;
  company?: string | null;
  utcOffsetSec?: number;
  symbolCount?: number;
  login?: number | null;
  currency?: string | null;
  tradeMode?: 'demo' | 'contest' | 'real' | null;
  tradeAllowed?: boolean;
}

interface Mt5KlinesResponse {
  symbol: string;
  mt5Symbol: string;
  interval: string;
  utcOffsetSec: number;
  candles: Candle[];
}

interface Mt5TickersResponse {
  tickers: TickerData[];
}

export interface Mt5BridgeStatus {
  enabled: boolean;
  online: boolean;
  server: string | null;
  company: string | null;
  utcOffsetSec: number;
  symbolCount: number;
  checkedAt: number;
}

const mt5State: {
  checkedAt: number;
  online: boolean;
  server: string | null;
  company: string | null;
  utcOffsetSec: number;
  symbolCount: number;
  canonicalToMt5: Map<string, string>;
  inflight: Promise<Mt5BridgeStatus> | null;
} = {
  checkedAt: 0,
  online: false,
  server: null,
  company: null,
  utcOffsetSec: 0,
  symbolCount: 0,
  canonicalToMt5: new Map(),
  inflight: null,
};

let cachedMt5Symbols: SymbolInfo[] = [];

export function isMt5BridgeEnabled(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(MT5_ENABLED_STORAGE);
      if (saved === 'false' || saved === '0') return false;
      if (saved === 'true' || saved === '1') return true;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

export function getMt5BridgeStatus(): Mt5BridgeStatus {
  return {
    enabled: isMt5BridgeEnabled(),
    online: mt5State.online,
    server: mt5State.server,
    company: mt5State.company,
    utcOffsetSec: mt5State.utcOffsetSec,
    symbolCount: mt5State.symbolCount,
    checkedAt: mt5State.checkedAt,
  };
}

export function setMt5BridgeEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MT5_ENABLED_STORAGE, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors
  }
  mt5State.checkedAt = 0;
  clearNonBinanceKlineCache();
  if (!enabled) {
    tickerWS.refreshMt5Routing();
  } else {
    void ensureMt5CatalogLoaded(true);
  }
  emitExternalSettingChange();
}

export async function testMt5BridgeConnection(): Promise<{
  ok: boolean;
  server?: string | null;
  company?: string | null;
  symbolCount?: number;
  utcOffsetSec?: number;
  login?: number | null;
  currency?: string | null;
  tradeMode?: 'demo' | 'contest' | 'real' | null;
  tradeAllowed?: boolean;
  error?: string;
}> {
  try {
    const data = await fetchJsonWithTimeout<Mt5HealthResponse>(`${MT5_BASE}/health`, 2500);
    if (data && data.connected) {
      mt5State.online = true;
      mt5State.server = data.server ?? null;
      mt5State.company = data.company ?? null;
      mt5State.utcOffsetSec = Number(data.utcOffsetSec ?? 0) || 0;
      mt5State.symbolCount = Number(data.symbolCount ?? 0) || 0;
      return {
        ok: true,
        server: mt5State.server,
        company: mt5State.company,
        symbolCount: mt5State.symbolCount,
        utcOffsetSec: mt5State.utcOffsetSec,
        login: data.login ?? null,
        currency: data.currency ?? null,
        tradeMode: data.tradeMode ?? null,
        tradeAllowed: Boolean(data.tradeAllowed),
      };
    }
    mt5State.online = false;
    return { ok: false, error: 'MT5 Bridge is running, but MetaTrader 5 terminal is disconnected.' };
  } catch {
    mt5State.online = false;
    return { ok: false, error: 'MT5 Local Bridge is offline (port 8765).' };
  }
}

function getWsProtocol(): string {
  return typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
}

function mapMt5RawCategory(cat?: Mt5SymbolRaw['category']): SymbolInfo['category'] {
  if (cat === 'forex') return 'forex';
  if (cat === 'commodities') return 'commodities';
  if (cat === 'indices') return 'stocks';
  return 'stocks';
}

export async function ensureMt5CatalogLoaded(force = false): Promise<Mt5BridgeStatus> {
  if (!isMt5BridgeEnabled()) {
    return getMt5BridgeStatus();
  }
  const now = Date.now();
  const ttl = mt5State.online ? 60_000 : 10_000;
  if (!force && mt5State.checkedAt > 0 && now - mt5State.checkedAt < ttl) {
    return getMt5BridgeStatus();
  }
  if (mt5State.inflight) {
    return mt5State.inflight;
  }

  const prevOnline = mt5State.online;
  const req = (async () => {
    try {
      const data = await fetchJsonWithTimeout<Mt5SymbolsResponse>(
        `${MT5_BASE}/symbols${force ? '?refresh=true' : ''}`,
        4000
      );
      mt5State.checkedAt = Date.now();
      if (!data || !data.connected) {
        mt5State.online = false;
        mt5State.server = null;
        mt5State.company = null;
        mt5State.symbolCount = 0;
        if (prevOnline) tickerWS.refreshMt5Routing();
        return getMt5BridgeStatus();
      }

      const nextMap = new Map<string, string>();
      if (data.aliases && typeof data.aliases === 'object') {
        for (const [canon, mt5Sym] of Object.entries(data.aliases)) {
          if (canon && mt5Sym) {
            nextMap.set(canon.toUpperCase(), mt5Sym);
          }
        }
      }

      const staticUpper = new Set(STATIC_MARKET_SYMBOLS.map((s) => s.symbol.toUpperCase()));
      const extraSymbols: SymbolInfo[] = [];
      const rawSymbols = Array.isArray(data.symbols) ? data.symbols : [];

      for (const s of rawSymbols) {
        if (!s || !s.name || s.isCrypto) continue;
        const up = s.name.toUpperCase();
        nextMap.set(up, s.name);
        if (staticUpper.has(up)) continue;

        const category = mapMt5RawCategory(s.category);
        const baseClean = s.name.replace(/\.(cash|c|a|pro|raw|i)$/i, '');
        const baseAsset = category === 'forex' && baseClean.length >= 6 ? baseClean.slice(0, 3) : baseClean;
        const quoteAsset = category === 'forex' && baseClean.length >= 6 ? baseClean.slice(3, 6) : 'USD';
        const kw = ['mt5', baseClean.toLowerCase()];
        if (s.category === 'indices') kw.push('index', 'indices', 'cfd');
        if (s.category === 'commodities') kw.push('commodity', 'metal', 'cfd');
        if (s.category === 'forex') kw.push('forex', 'fx');

        extraSymbols.push({
          symbol: s.name,
          baseAsset,
          quoteAsset,
          description: s.description || s.name,
          category,
          exchange: 'MT5',
          source: 'mt5',
          providerSymbol: s.name,
          mt5Symbol: s.name,
          keywords: kw,
        });
      }

      mt5State.online = true;
      mt5State.server = data.server ?? null;
      mt5State.company = data.company ?? null;
      mt5State.utcOffsetSec = Number(data.utcOffsetSec ?? 0) || 0;
      mt5State.symbolCount = rawSymbols.length;
      mt5State.canonicalToMt5 = nextMap;
      cachedMt5Symbols = extraSymbols;

      if (!prevOnline) {
        tickerWS.refreshMt5Routing();
      }
      return getMt5BridgeStatus();
    } catch {
      mt5State.checkedAt = Date.now();
      mt5State.online = false;
      if (prevOnline) {
        tickerWS.refreshMt5Routing();
      }
      return getMt5BridgeStatus();
    } finally {
      mt5State.inflight = null;
    }
  })();

  mt5State.inflight = req;
  return req;
}

function resolveMt5SymbolForInfo(info: SymbolInfo): string | null {
  if (!isMt5BridgeEnabled() || !mt5State.online) return null;
  if (
    info.source === 'binance_spot' ||
    info.source === 'binance_fapi' ||
    info.source === 'binance_dapi' ||
    info.source === 'twelvedata_fxcm'
  ) {
    return null;
  }
  if (info.symbol.endsWith('1!')) return null;
  if (info.source === 'mt5') {
    return mt5State.canonicalToMt5.get(info.symbol.toUpperCase()) ?? info.mt5Symbol ?? info.symbol;
  }
  return info.mt5Symbol ?? mt5State.canonicalToMt5.get(info.symbol.toUpperCase()) ?? null;
}

export function isSymbolServedByMt5(symbol: string): boolean {
  return resolveMt5SymbolForInfo(getSymbolInfo(symbol)) !== null;
}

export function resolveMt5SymbolForChart(symbol: string): string | null {
  return resolveMt5SymbolForInfo(getSymbolInfo(symbol));
}

export function getTwelveDataApiKey(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(TWELVEDATA_KEY_STORAGE)?.trim();
      if (saved) return saved;
    }
  } catch {
    // ignore storage errors
  }
  return ((import.meta.env.VITE_TWELVEDATA_API_KEY as string | undefined) ?? '').trim();
}

export function hasCustomTwelveDataKey(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return Boolean(localStorage.getItem(TWELVEDATA_KEY_STORAGE)?.trim());
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

const tdCandleCache = new Map<string, { ts: number; candles: Candle[] }>();
const tdPrevCloseCache = new Map<string, { ts: number; prevClose: number }>();
const latestTdCandleMap = new Map<string, Candle>();

export function setTwelveDataApiKey(key: string): void {
  const trimmed = key.trim();
  try {
    if (typeof localStorage !== 'undefined') {
      if (trimmed) {
        localStorage.setItem(TWELVEDATA_KEY_STORAGE, trimmed);
      } else {
        localStorage.removeItem(TWELVEDATA_KEY_STORAGE);
      }
    }
  } catch {
    // ignore storage errors
  }
  tdCandleCache.clear();
  tdPrevCloseCache.clear();
  clearNonBinanceKlineCache();
  emitExternalSettingChange();
}

interface TwelveDataTimeSeriesResponse {
  status?: string;
  code?: number;
  message?: string;
  meta?: {
    symbol?: string;
    interval?: string;
  };
  values?: {
    datetime?: string;
    open?: string;
    high?: string;
    low?: string;
    close?: string;
    volume?: string;
  }[];
}

export async function testTwelveDataConnection(
  overrideKey?: string
): Promise<{ ok: boolean; price?: number; error?: string }> {
  const key = (overrideKey ?? getTwelveDataApiKey()).trim();
  if (!key) {
    return { ok: false, error: 'Please enter a Twelve Data API key.' };
  }
  try {
    const url = `${TWELVEDATA_BASE}/time_series?symbol=XAU/USD&interval=1h&outputsize=1&timezone=UTC&apikey=${encodeURIComponent(key)}`;
    const data = await fetchJsonWithTimeout<TwelveDataTimeSeriesResponse>(url, 10000);
    if (data.status === 'error' || !Array.isArray(data.values) || data.values.length === 0) {
      return { ok: false, error: data.message || 'Invalid response from Twelve Data.' };
    }
    const price = Number(data.values[0].close);
    return { ok: true, price: Number.isFinite(price) ? price : undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to connect to Twelve Data.',
    };
  }
}

interface FxcmRateEntry {
  bid: number;
  ask: number;
  mid: number;
  high: number;
  low: number;
}

const fxcmRatesCache: {
  ts: number;
  map: Map<string, FxcmRateEntry>;
  inflight: Promise<Map<string, FxcmRateEntry>> | null;
} = {
  ts: 0,
  map: new Map(),
  inflight: null,
};

async function fetchFxcmRatesMap(): Promise<Map<string, FxcmRateEntry>> {
  if (Date.now() - fxcmRatesCache.ts < 2000 && fxcmRatesCache.map.size > 0) {
    return fxcmRatesCache.map;
  }
  if (fxcmRatesCache.inflight) {
    return fxcmRatesCache.inflight;
  }

  const req = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(FXCM_RATES_URL, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status} from FXCM RatesXML`);
      const xmlText = await res.text();
      const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
      const rateNodes = doc.querySelectorAll('Rate');
      const next = new Map<string, FxcmRateEntry>();
      rateNodes.forEach((node) => {
        const sym = node.getAttribute('Symbol')?.trim().toUpperCase();
        if (!sym) return;
        const bid = Number(node.querySelector('Bid')?.textContent);
        const ask = Number(node.querySelector('Ask')?.textContent);
        const high = Number(node.querySelector('High')?.textContent);
        const low = Number(node.querySelector('Low')?.textContent);
        if (!Number.isFinite(bid) || !Number.isFinite(ask)) return;
        const mid = (bid + ask) / 2;
        next.set(sym, {
          bid,
          ask,
          mid,
          high: Number.isFinite(high) ? high : mid,
          low: Number.isFinite(low) ? low : mid,
        });
      });
      if (next.size > 0) {
        fxcmRatesCache.map = next;
        fxcmRatesCache.ts = Date.now();
        usingFallbackData = false;
      }
      return fxcmRatesCache.map;
    } catch {
      window.clearTimeout(timer);
      return fxcmRatesCache.map;
    } finally {
      fxcmRatesCache.inflight = null;
    }
  })();

  fxcmRatesCache.inflight = req;
  return req;
}

const TD_INTERVAL_CONFIG: Record<
  Interval,
  { native: string; aggSeconds: number; outputsize: number }
> = {
  '1m': { native: '1min', aggSeconds: 0, outputsize: 500 },
  '3m': { native: '1min', aggSeconds: 180, outputsize: 900 },
  '5m': { native: '5min', aggSeconds: 0, outputsize: 500 },
  '15m': { native: '15min', aggSeconds: 0, outputsize: 500 },
  '30m': { native: '30min', aggSeconds: 0, outputsize: 500 },
  '1h': { native: '1h', aggSeconds: 0, outputsize: 500 },
  '2h': { native: '2h', aggSeconds: 0, outputsize: 500 },
  '4h': { native: '4h', aggSeconds: 0, outputsize: 500 },
  '6h': { native: '2h', aggSeconds: 21600, outputsize: 900 },
  '12h': { native: '4h', aggSeconds: 43200, outputsize: 900 },
  '1d': { native: '1day', aggSeconds: 0, outputsize: 500 },
  '3d': { native: '1day', aggSeconds: 259200, outputsize: 900 },
  '1w': { native: '1week', aggSeconds: 0, outputsize: 500 },
  '1M': { native: '1month', aggSeconds: 0, outputsize: 300 },
};

function formatUtcDateTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function parseTwelveDataCandles(
  data: TwelveDataTimeSeriesResponse,
  aggSeconds: number
): Candle[] {
  if (!Array.isArray(data.values) || data.values.length === 0) return [];
  const dedup = new Map<number, Candle>();
  for (const v of data.values) {
    const dt = v.datetime?.trim();
    if (!dt) continue;
    const ms = dt.includes(' ')
      ? Date.parse(`${dt.replace(' ', 'T')}Z`)
      : Date.parse(`${dt}T00:00:00Z`);
    if (!Number.isFinite(ms)) continue;
    const time = Math.floor(ms / 1000);
    const open = Number(v.open);
    const high = Number(v.high);
    const low = Number(v.low);
    const close = Number(v.close);
    if (
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      continue;
    }
    const volume = Number(v.volume ?? 0) || 0;
    dedup.set(time, { time, open, high, low, close, volume });
  }

  const raw = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  if (aggSeconds <= 0) return raw;

  const bucketed = new Map<number, Candle>();
  for (const bar of raw) {
    const bucketTime = Math.floor(bar.time / aggSeconds) * aggSeconds;
    const existing = bucketed.get(bucketTime);
    if (!existing) {
      bucketed.set(bucketTime, {
        time: bucketTime,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(bucketed.values()).sort((a, b) => a.time - b.time);
}

async function fetchTwelveDataKlines(
  info: SymbolInfo,
  interval: Interval,
  endTimeMs?: number
): Promise<{ candles: Candle[]; isDemo: boolean; activeExchange?: string }> {
  const apiKey = getTwelveDataApiKey();
  const cacheKey = `${info.symbol}:${interval}`;

  if (!apiKey) {
    if (info.baseAsset === 'XAU' && info.source === 'twelvedata_fxcm') {
      const yh = await fetchYahooKlines(info.symbol, 'GC=F', interval, endTimeMs);
      return { ...yh, activeExchange: 'COMEX' };
    }
    return {
      candles: generateDemoCandles(info.symbol, interval, 300),
      isDemo: true,
      activeExchange: info.exchange,
    };
  }

  if (endTimeMs === undefined) {
    const cached = tdCandleCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 60_000 && cached.candles.length > 0) {
      latestTdCandleMap.set(cacheKey, { ...cached.candles[cached.candles.length - 1] });
      return { candles: cached.candles, isDemo: false, activeExchange: info.exchange };
    }
  }

  const cfg = TD_INTERVAL_CONFIG[interval];
  const params = new URLSearchParams({
    symbol: info.providerSymbol,
    interval: cfg.native,
    outputsize: String(cfg.outputsize),
    timezone: 'UTC',
    apikey: apiKey,
  });
  if (endTimeMs !== undefined) {
    params.set('end_date', formatUtcDateTime(endTimeMs));
  }

  try {
    const data = await fetchJsonWithTimeout<TwelveDataTimeSeriesResponse>(
      `${TWELVEDATA_BASE}/time_series?${params.toString()}`,
      12000
    );
    if (data.status === 'error' || !Array.isArray(data.values) || data.values.length === 0) {
      throw new Error(data.message || 'Twelve Data returned no candles');
    }
    const candles = parseTwelveDataCandles(data, cfg.aggSeconds);
    if (candles.length === 0) {
      throw new Error('No valid Twelve Data candles parsed');
    }
    usingFallbackData = false;
    lastDemoPriceMap.set(info.symbol, candles[candles.length - 1].close);
    if (endTimeMs === undefined) {
      tdCandleCache.set(cacheKey, { ts: Date.now(), candles });
      latestTdCandleMap.set(cacheKey, { ...candles[candles.length - 1] });
    }
    return { candles, isDemo: false, activeExchange: info.exchange };
  } catch {
    if (endTimeMs !== undefined) {
      return { candles: [], isDemo: false, activeExchange: info.exchange };
    }
    if (info.baseAsset === 'XAU' && info.source === 'twelvedata_fxcm') {
      const yh = await fetchYahooKlines(info.symbol, 'GC=F', interval, endTimeMs);
      return { ...yh, activeExchange: 'COMEX' };
    }
    usingFallbackData = true;
    return {
      candles: generateDemoCandles(info.symbol, interval, 300),
      isDemo: true,
      activeExchange: info.exchange,
    };
  }
}

async function fetchTwelveDataPrevClose(info: SymbolInfo): Promise<number | null> {
  const cached = tdPrevCloseCache.get(info.symbol);
  if (cached && Date.now() - cached.ts < 10 * 60_000) {
    return cached.prevClose;
  }
  const apiKey = getTwelveDataApiKey();
  if (!apiKey) return null;
  try {
    const params = new URLSearchParams({
      symbol: info.providerSymbol,
      interval: '1day',
      outputsize: '2',
      timezone: 'UTC',
      apikey: apiKey,
    });
    const data = await fetchJsonWithTimeout<TwelveDataTimeSeriesResponse>(
      `${TWELVEDATA_BASE}/time_series?${params.toString()}`,
      8000
    );
    const values = data.values;
    if (!Array.isArray(values) || values.length === 0) return null;
    const prevRaw = values.length >= 2 ? values[1] : values[0];
    const prevClose = Number(prevRaw.close);
    if (!Number.isFinite(prevClose) || prevClose <= 0) return null;
    tdPrevCloseCache.set(info.symbol, { ts: Date.now(), prevClose });
    return prevClose;
  } catch {
    return cached?.prevClose ?? null;
  }
}

async function fetchTwelveDataFxcmTickersBatch(infos: SymbolInfo[]): Promise<TickerData[]> {
  if (infos.length === 0) return [];
  const rates = await fetchFxcmRatesMap();
  const out: TickerData[] = [];

  for (const info of infos) {
    const fxcmKey = (info.fxcmSymbol ?? info.symbol).toUpperCase();
    const rate = rates.get(fxcmKey);
    if (rate) {
      const prevClose = await fetchTwelveDataPrevClose(info);
      const price = rate.mid;
      const baseRef = prevClose && prevClose > 0 ? prevClose : (rate.high + rate.low) / 2 || price;
      const priceChange = price - baseRef;
      const priceChangePercent = baseRef > 0 ? (priceChange / baseRef) * 100 : 0;
      lastDemoPriceMap.set(info.symbol, price);
      out.push({
        symbol: info.symbol,
        price,
        priceChange,
        priceChangePercent,
        highPrice: Math.max(rate.high, price),
        lowPrice: Math.min(rate.low, price),
        volume: 0,
        quoteVolume: 0,
        lastDirection: 'flat',
        updatedAt: Date.now(),
      });
    } else if (info.baseAsset === 'XAU' && info.source === 'twelvedata_fxcm') {
      const fallback = await fetchSingleYahooTicker({ ...info, providerSymbol: 'GC=F' });
      if (fallback) out.push(fallback);
    }
  }
  return out;
}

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
  'BTCUSDT.P': 94250,
  'ETHUSDT.P': 3320,
  XAUUSD: 3648,
  'XAUUSD.FXCM': 3648,
  XAGUSD: 42.3,
  USOIL: 80.9,
  UKOIL: 87.9,
  EURUSD: 1.069,
  GBPUSD: 1.277,
  USDJPY: 161.78,
  'NQ1!': 28148,
  'ES1!': 7451,
  AAPL: 342,
};

let cachedSpotSymbols: SymbolInfo[] | null = null;
let cachedFapiSymbols: SymbolInfo[] | null = null;
let cachedDapiSymbols: SymbolInfo[] | null = null;
let loadedSpot = false;
let loadedFapi = false;
let loadedDapi = false;
let spotInflight: Promise<void> | null = null;
let fapiInflight: Promise<void> | null = null;
let dapiInflight: Promise<void> | null = null;
let lastDemoPriceMap = new Map<string, number>();
let usingFallbackData = false;

export function isUsingFallbackData(): boolean {
  return usingFallbackData;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return (await res.json()) as T;
  } catch (err) {
    window.clearTimeout(timer);
    throw err;
  }
}

export type BinanceRateLimitSource = 'fapi' | 'dapi' | 'spot';

export interface BinanceRateLimitState {
  untilMs: number;
  reason: string;
}

const binanceRateLimitMap = new Map<BinanceRateLimitSource, BinanceRateLimitState>();

class BinanceRateLimitError extends Error {
  readonly untilMs: number;
  readonly reason: string;

  constructor(reason: string, untilMs: number) {
    super(reason);
    this.name = 'BinanceRateLimitError';
    this.untilMs = untilMs;
    this.reason = reason;
  }
}

export function getBinanceRateLimitInfo(
  source: BinanceRateLimitSource
): BinanceRateLimitState | null {
  const entry = binanceRateLimitMap.get(source);
  if (!entry) return null;
  if (entry.untilMs <= Date.now()) {
    binanceRateLimitMap.delete(source);
    return null;
  }
  return entry;
}

function recordBinanceRestRateLimit(
  source: BinanceRateLimitSource,
  res: Response,
  bodyText: string
): BinanceRateLimitError {
  const now = Date.now();
  const fallbackMs = res.status === 418 ? 120_000 : 60_000;
  const retryAfterHeader = res.headers.get('retry-after');
  const retryAfterSecHeader = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const retryAfterMs =
    Number.isFinite(retryAfterSecHeader) && retryAfterSecHeader > 0
      ? now + retryAfterSecHeader * 1000
      : 0;

  let bannedUntilMs = 0;
  const match = bodyText.match(/banned until (\d{10,15})/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > now) {
      bannedUntilMs = parsed;
    }
  }

  const untilMs = Math.max(now + fallbackMs, retryAfterMs, bannedUntilMs);
  const label = source === 'fapi' ? 'Futures' : source === 'dapi' ? 'COIN-M' : 'Spot';
  const untilTimeStr = new Date(untilMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const reason =
    res.status === 418 || bannedUntilMs > 0
      ? `Binance ${label} IP banned until ${untilTimeStr}`
      : `Binance ${label} rate-limited until ${untilTimeStr}`;

  binanceRateLimitMap.set(source, { untilMs, reason });
  return new BinanceRateLimitError(reason, untilMs);
}

async function fetchSpotWithFallback(path: string, timeoutMs = 10000): Promise<Response> {
  const activeLimit = getBinanceRateLimitInfo('spot');
  if (activeLimit) {
    throw new BinanceRateLimitError(activeLimit.reason, activeLimit.untilMs);
  }
  let lastError: unknown;
  for (const base of SPOT_REST_BASES) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}${path}`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        usingFallbackData = false;
        return res;
      }
      if (res.status === 418 || res.status === 429) {
        const bodyText = await res.text().catch(() => '');
        throw recordBinanceRestRateLimit('spot', res, bodyText);
      }
      lastError = new Error(`HTTP ${res.status} from ${base}`);
    } catch (err) {
      window.clearTimeout(timer);
      if (err instanceof BinanceRateLimitError) {
        throw err;
      }
      lastError = err;
    }
  }
  throw lastError ?? new Error('All Binance Spot endpoints failed');
}

async function fetchJsonWithFallback<T>(
  bases: string[],
  path: string,
  timeoutMs = 10000,
  rateLimitSource?: BinanceRateLimitSource
): Promise<T> {
  if (rateLimitSource) {
    const activeLimit = getBinanceRateLimitInfo(rateLimitSource);
    if (activeLimit) {
      throw new BinanceRateLimitError(activeLimit.reason, activeLimit.untilMs);
    }
  }
  let lastError: unknown;
  for (const base of bases) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}${path}`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as T;
        usingFallbackData = false;
        return data;
      }
      if (rateLimitSource && (res.status === 418 || res.status === 429)) {
        const bodyText = await res.text().catch(() => '');
        throw recordBinanceRestRateLimit(rateLimitSource, res, bodyText);
      }
      lastError = new Error(`HTTP ${res.status} from ${base}${path}`);
    } catch (err) {
      window.clearTimeout(timer);
      if (err instanceof BinanceRateLimitError) {
        throw err;
      }
      lastError = err;
    }
  }
  throw lastError ?? new Error(`All endpoints failed for ${path}`);
}

async function fetchYahooJson<T>(path: string, timeoutMs = 10000): Promise<T> {
  let lastError: unknown;
  for (const base of YAHOO_BASES) {
    try {
      const data = await fetchJsonWithTimeout<T>(`${base}${path}`, timeoutMs);
      usingFallbackData = false;
      return data;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('All Yahoo Finance endpoints failed');
}

export function generateDemoCandles(
  symbol: string,
  interval: Interval,
  count = 300,
  endTimeSec?: number
): Candle[] {
  const step = INTERVAL_SECONDS[interval];
  const nowSec = endTimeSec ?? Math.floor(Date.now() / 1000 / step) * step;
  const basePrice = lastDemoPriceMap.get(symbol) ?? DEMO_BASE_PRICES[symbol] ?? 100;
  const candles: Candle[] = [];
  let price = basePrice * (0.94 + Math.random() * 0.05);

  for (let i = count - 1; i >= 0; i--) {
    const time = nowSec - i * step;
    const volatility =
      basePrice * (interval === '1m' ? 0.0022 : interval === '1d' ? 0.025 : 0.006);
    const drift = (Math.random() - 0.492) * volatility;
    const open = price;
    const close = Math.max(basePrice * 0.2, open + drift);
    const wickUp = Math.random() * volatility * 0.8;
    const wickDown = Math.random() * volatility * 0.8;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(basePrice * 0.1, Math.min(open, close) - wickDown);
    const volume =
      (Math.random() * 800 + 120) * (basePrice < 1 ? 1_000_000 : basePrice < 100 ? 1000 : 12);
    candles.push({ time, open, high, low, close, volume });
    price = close;
  }

  lastDemoPriceMap.set(symbol, price);
  return candles;
}

interface YahooChartResponse {
  chart?: {
    result?: {
      meta?: {
        regularMarketPrice?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
        currency?: string;
        exchangeName?: string;
        shortName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: {
          open?: (number | null)[];
          high?: (number | null)[];
          low?: (number | null)[];
          close?: (number | null)[];
          volume?: (number | null)[];
        }[];
      };
    }[];
    error?: { code?: string; description?: string };
  };
}

const YAHOO_INTERVAL_CONFIG: Record<
  Interval,
  { native: string; range: string; aggSeconds: number; isIntraday: boolean; lookbackSec: number }
> = {
  '1m': { native: '1m', range: '7d', aggSeconds: 0, isIntraday: true, lookbackSec: 7 * 86400 },
  '3m': { native: '1m', range: '7d', aggSeconds: 180, isIntraday: true, lookbackSec: 7 * 86400 },
  '5m': { native: '5m', range: '60d', aggSeconds: 0, isIntraday: true, lookbackSec: 60 * 86400 },
  '15m': { native: '15m', range: '60d', aggSeconds: 0, isIntraday: true, lookbackSec: 60 * 86400 },
  '30m': { native: '30m', range: '60d', aggSeconds: 0, isIntraday: true, lookbackSec: 60 * 86400 },
  '1h': { native: '1h', range: '730d', aggSeconds: 0, isIntraday: true, lookbackSec: 730 * 86400 },
  '2h': { native: '1h', range: '730d', aggSeconds: 7200, isIntraday: true, lookbackSec: 730 * 86400 },
  '4h': { native: '1h', range: '730d', aggSeconds: 14400, isIntraday: true, lookbackSec: 730 * 86400 },
  '6h': { native: '1h', range: '730d', aggSeconds: 21600, isIntraday: true, lookbackSec: 730 * 86400 },
  '12h': { native: '1h', range: '730d', aggSeconds: 43200, isIntraday: true, lookbackSec: 730 * 86400 },
  '1d': { native: '1d', range: '5y', aggSeconds: 0, isIntraday: false, lookbackSec: 5 * 365 * 86400 },
  '3d': { native: '1d', range: '10y', aggSeconds: 259200, isIntraday: false, lookbackSec: 10 * 365 * 86400 },
  '1w': { native: '1wk', range: '10y', aggSeconds: 0, isIntraday: false, lookbackSec: 10 * 365 * 86400 },
  '1M': { native: '1mo', range: 'max', aggSeconds: 0, isIntraday: false, lookbackSec: 20 * 365 * 86400 },
};

function parseYahooCandles(data: YahooChartResponse, aggSeconds: number): Candle[] {
  const result = data.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp) || result.timestamp.length === 0) return [];
  const quote = result.indicators?.quote?.[0];
  if (!quote) return [];

  const opens = quote.open ?? [];
  const highs = quote.high ?? [];
  const lows = quote.low ?? [];
  const closes = quote.close ?? [];
  const volumes = quote.volume ?? [];

  const dedup = new Map<number, Candle>();
  for (let i = 0; i < result.timestamp.length; i++) {
    const t = result.timestamp[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (
      typeof t !== 'number' ||
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number' ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c)
    ) {
      continue;
    }
    const v = typeof volumes[i] === 'number' && Number.isFinite(volumes[i]) ? (volumes[i] as number) : 0;
    dedup.set(t, { time: t, open: o, high: h, low: l, close: c, volume: v });
  }

  const raw = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  if (aggSeconds <= 0) return raw;

  const bucketed = new Map<number, Candle>();
  for (const bar of raw) {
    const bucketTime = Math.floor(bar.time / aggSeconds) * aggSeconds;
    const existing = bucketed.get(bucketTime);
    if (!existing) {
      bucketed.set(bucketTime, {
        time: bucketTime,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(bucketed.values()).sort((a, b) => a.time - b.time);
}

function parseBinanceKlines(raw: unknown[][]): Candle[] {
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
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

async function fetchYahooKlines(
  symbol: string,
  providerSymbol: string,
  interval: Interval,
  endTimeMs?: number
): Promise<{ candles: Candle[]; isDemo: boolean }> {
  const cfg = YAHOO_INTERVAL_CONFIG[interval];
  if (endTimeMs !== undefined && cfg.isIntraday) {
    // Initial request already fetches Yahoo's maximum retention window for intraday bars
    return { candles: [], isDemo: false };
  }

  let query = `interval=${cfg.native}&includePrePost=false`;
  if (endTimeMs !== undefined) {
    const period2 = Math.floor(endTimeMs / 1000);
    const period1 = Math.max(0, period2 - cfg.lookbackSec);
    if (period2 <= 0) return { candles: [], isDemo: false };
    query += `&period1=${period1}&period2=${period2}`;
  } else {
    query += `&range=${cfg.range}`;
  }

  try {
    const data = await fetchYahooJson<YahooChartResponse>(
      `/v8/finance/chart/${encodeURIComponent(providerSymbol)}?${query}`,
      12000
    );
    const candles = parseYahooCandles(data, cfg.aggSeconds);
    if (candles.length > 0) {
      lastDemoPriceMap.set(symbol, candles[candles.length - 1].close);
    }
    return { candles, isDemo: false };
  } catch {
    if (endTimeMs !== undefined) {
      return { candles: [], isDemo: false };
    }
    usingFallbackData = true;
    const endSec = undefined;
    return {
      candles: generateDemoCandles(symbol, interval, 300, endSec),
      isDemo: true,
    };
  }
}

const PRICE_CACHE_API = '/api/price-cache';
const MAX_KLINE_RAM_ENTRIES = 120;
const MAX_KLINE_CACHE_BARS = 10000;

export interface CachedKlinesEntry {
  symbol: string;
  interval: Interval;
  candles: Candle[];
  fetchedAt: number;
  activeExchange?: string;
}

export interface FetchKlinesResult {
  candles: Candle[];
  isDemo: boolean;
  activeExchange?: string;
  demoReason?: string;
}

interface DiskCacheGetResponse {
  hit?: boolean;
  symbol?: string;
  interval?: Interval;
  fetchedAt?: number;
  activeExchange?: string;
  candles?: Candle[];
}

const klineRamCache = new Map<string, CachedKlinesEntry>();
const diskReadInflight = new Map<string, Promise<CachedKlinesEntry | null>>();
const diskWriteTimers = new Map<string, number>();
const diskWriteReplaceFlags = new Map<string, boolean>();
const diskWriteFullFlags = new Map<string, boolean>();
const diskWritePendingBars = new Map<string, Map<number, Candle>>();
const knownOnDiskKeys = new Set<string>();
const inflightKlines = new Map<string, Promise<FetchKlinesResult>>();
const inflightDeltaSync = new Map<string, Promise<FetchKlinesResult | null>>();

const INTRADAY_INTERVALS = new Set<Interval>([
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
]);
const MAX_INTRADAY_FUTURE_SEC = 300;
const MAX_BINANCE_KLINE_LIMIT = 1000;
const MAX_NON_BINANCE_KLINE_LIMIT = 500;
const MAX_DELTA_BACKFILL_PAGES = 4;
const MAX_INTERNAL_GAP_BACKFILL_BARS = 4000;
const MAX_UNFILLABLE_GAPS_PER_KEY = 50;
const cacheNeedsFullRepair = new Set<string>();
const unfillableGapKeys = new Map<string, Set<string>>();

interface CandleGap {
  prevTime: number;
  nextTime: number;
  missingBars: number;
}

function isBinanceSource(source: DataSource): boolean {
  return (
    source === 'binance_spot' ||
    source === 'binance_fapi' ||
    source === 'binance_dapi'
  );
}

function isContinuousBinanceInterval(info: SymbolInfo, interval: Interval): boolean {
  return (
    isBinanceSource(info.source) &&
    interval !== '1M' &&
    info.contractType !== 'TRADIFI_PERPETUAL'
  );
}

function getBatchLimitForSource(source: DataSource): number {
  return isBinanceSource(source) ? MAX_BINANCE_KLINE_LIMIT : MAX_NON_BINANCE_KLINE_LIMIT;
}

function findInternalCandleGaps(candles: Candle[], interval: Interval): CandleGap[] {
  if (interval === '1M' || candles.length < 2) return [];
  const step = INTERVAL_SECONDS[interval];
  const gaps: CandleGap[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    const prevTime = candles[i - 1].time;
    const nextTime = candles[i].time;
    const diff = nextTime - prevTime;
    if (diff > step) {
      gaps.push({
        prevTime,
        nextTime,
        missingBars: Math.floor(diff / step) - 1,
      });
    }
  }
  return gaps;
}

function getRepairableInternalGaps(
  symbol: string,
  interval: Interval,
  candles: Candle[]
): CandleGap[] {
  const info = getSymbolInfo(symbol);
  if (!isContinuousBinanceInterval(info, interval)) return [];
  const syncKey = getKlineCacheKey(symbol, interval);
  const ignored = unfillableGapKeys.get(syncKey);
  return findInternalCandleGaps(candles, interval).filter(
    (g) => !ignored?.has(`${g.prevTime}-${g.nextTime}`)
  );
}

function markGapUnfillable(syncKey: string, prevTime: number, nextTime: number): void {
  let set = unfillableGapKeys.get(syncKey);
  if (!set) {
    set = new Set<string>();
    unfillableGapKeys.set(syncKey, set);
  }
  const gapKey = `${prevTime}-${nextTime}`;
  set.add(gapKey);
  while (set.size > MAX_UNFILLABLE_GAPS_PER_KEY) {
    const oldest = set.values().next().value;
    if (oldest === undefined) break;
    set.delete(oldest);
  }
}

async function fetchBackfillRange(
  upper: string,
  interval: Interval,
  targetStartTimeSec: number,
  endBeforeTimeSec: number,
  batchLimit: number,
  maxPages: number
): Promise<{ candles: Candle[]; bridged: boolean; pagesUsed: number }> {
  const step = INTERVAL_SECONDS[interval];
  let cursorEndMs = endBeforeTimeSec * 1000 - 1;
  const collected: Candle[] = [];
  let bridged = false;
  let pagesUsed = 0;

  while (pagesUsed < maxPages) {
    const rs = getRateLimitSourceForSymbol(upper);
    if (rs && getBinanceRateLimitInfo(rs)) break;

    const remainingBars = Math.max(
      1,
      Math.ceil((cursorEndMs / 1000 - targetStartTimeSec) / step)
    );
    const reqLimit = Math.min(batchLimit, Math.max(10, remainingBars + 5));
    pagesUsed += 1;

    const page = await fetchKlinesNetwork(upper, interval, reqLimit, cursorEndMs);
    if (page.isDemo || page.candles.length === 0) break;

    const filtered = filterValidCandles(interval, page.candles).candles.filter(
      (c) => c.time < endBeforeTimeSec
    );
    if (filtered.length === 0) break;

    const earliest = filtered[0].time;
    if (earliest >= Math.floor(cursorEndMs / 1000) + 1) break;

    collected.push(...filtered);
    if (earliest <= targetStartTimeSec + step) {
      bridged = true;
      break;
    }
    cursorEndMs = earliest * 1000 - 1;
  }

  return {
    candles: mergeCandlesByTime(undefined, collected),
    bridged,
    pagesUsed,
  };
}

function isFutureIntradayTime(
  interval: Interval,
  timeSec: number,
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  return INTRADAY_INTERVALS.has(interval) && timeSec > nowSec + MAX_INTRADAY_FUTURE_SEC;
}

function filterValidCandles(
  interval: Interval,
  candles: Candle[]
): { candles: Candle[]; droppedFuture: boolean } {
  const nowSec = Math.floor(Date.now() / 1000);
  let droppedFuture = false;
  const out: Candle[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close)
    ) {
      continue;
    }
    if (isFutureIntradayTime(interval, c.time, nowSec)) {
      droppedFuture = true;
      continue;
    }
    out.push(c);
  }
  return { candles: out, droppedFuture };
}

function mergeTailCandlesByTime(
  existing: Candle[] | undefined,
  incoming: Candle[],
  interval: Interval
): { candles: Candle[]; removedExisting: boolean } {
  const filteredIncoming = filterValidCandles(interval, incoming).candles;
  if (filteredIncoming.length === 0) {
    const keptExisting = filterValidCandles(interval, existing ?? []);
    return { candles: keptExisting.candles, removedExisting: keptExisting.droppedFuture };
  }

  const incomingByTime = new Map<number, Candle>();
  for (let i = 0; i < filteredIncoming.length; i += 1) {
    const c = filteredIncoming[i];
    incomingByTime.set(c.time, c);
  }
  const incomingSorted = Array.from(incomingByTime.values()).sort((a, b) => a.time - b.time);
  const minIncomingTime = incomingSorted[0].time;
  const nowSec = Math.floor(Date.now() / 1000);

  let removedExisting = false;
  const keptHistory: Candle[] = [];
  if (existing && existing.length > 0) {
    for (let i = 0; i < existing.length; i += 1) {
      const c = existing[i];
      if (!Number.isFinite(c.time)) continue;
      if (isFutureIntradayTime(interval, c.time, nowSec)) {
        removedExisting = true;
        continue;
      }
      if (c.time >= minIncomingTime) {
        if (!incomingByTime.has(c.time)) {
          removedExisting = true;
        }
        continue;
      }
      keptHistory.push(c);
    }
  }

  return {
    candles: mergeCandlesByTime(keptHistory, incomingSorted),
    removedExisting,
  };
}

function normalizeExchange(ex?: string): string | undefined {
  const cleaned = ex?.trim().toUpperCase();
  return cleaned || undefined;
}

function getKlineCacheKey(symbol: string, interval: Interval): string {
  return `${symbol.toUpperCase()}:${interval}`;
}

function mergeCandlesByTime(existing: Candle[] | undefined, incoming: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>();
  if (existing && existing.length > 0) {
    for (let i = 0; i < existing.length; i += 1) {
      const c = existing[i];
      if (Number.isFinite(c.time)) byTime.set(c.time, c);
    }
  }
  for (let i = 0; i < incoming.length; i += 1) {
    const c = incoming[i];
    if (
      Number.isFinite(c.time) &&
      Number.isFinite(c.open) &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      Number.isFinite(c.close)
    ) {
      byTime.set(c.time, c);
    }
  }
  const merged = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  if (merged.length > MAX_KLINE_CACHE_BARS) {
    return merged.slice(merged.length - MAX_KLINE_CACHE_BARS);
  }
  return merged;
}

function setRamCachedKlines(
  entry: CachedKlinesEntry,
  options?: { replace?: boolean }
): { stored: CachedKlinesEntry; replaced: boolean } {
  const upper = entry.symbol.toUpperCase();
  const key = getKlineCacheKey(upper, entry.interval);
  const existing = klineRamCache.get(key);
  const existingEx = normalizeExchange(existing?.activeExchange);
  const incomingEx = normalizeExchange(entry.activeExchange);
  const exchangeChanged = Boolean(existingEx && incomingEx && existingEx !== incomingEx);
  const replaced = Boolean(options?.replace || exchangeChanged);
  const mergedCandles = replaced
    ? mergeCandlesByTime(undefined, entry.candles)
    : mergeCandlesByTime(existing?.candles, entry.candles);
  const stored: CachedKlinesEntry = {
    symbol: upper,
    interval: entry.interval,
    candles: mergedCandles,
    fetchedAt: replaced ? entry.fetchedAt : Math.max(existing?.fetchedAt ?? 0, entry.fetchedAt),
    activeExchange: entry.activeExchange ?? existing?.activeExchange,
  };
  if (klineRamCache.has(key)) {
    klineRamCache.delete(key);
  }
  klineRamCache.set(key, stored);
  while (klineRamCache.size > MAX_KLINE_RAM_ENTRIES) {
    const oldestKey = klineRamCache.keys().next().value;
    if (oldestKey === undefined) break;
    klineRamCache.delete(oldestKey);
  }
  return { stored, replaced };
}

function clearNonBinanceKlineCache(): void {
  const keysToDelete: string[] = [];
  klineRamCache.forEach((entry, key) => {
    const info = getSymbolInfo(entry.symbol);
    const isBinance =
      info.source === 'binance_spot' ||
      info.source === 'binance_fapi' ||
      info.source === 'binance_dapi';
    if (!isBinance) keysToDelete.push(key);
  });
  for (const key of keysToDelete) {
    klineRamCache.delete(key);
    diskWriteReplaceFlags.delete(key);
    diskWriteFullFlags.delete(key);
    diskWritePendingBars.delete(key);
    knownOnDiskKeys.delete(key);
    const t = diskWriteTimers.get(key);
    if (t !== undefined) {
      window.clearTimeout(t);
      diskWriteTimers.delete(key);
    }
  }
}

export function getCachedKlines(symbol: string, interval: Interval): CachedKlinesEntry | null {
  const key = getKlineCacheKey(symbol, interval);
  const entry = klineRamCache.get(key);
  if (!entry || entry.candles.length === 0) return null;
  // Refresh LRU order
  klineRamCache.delete(key);
  klineRamCache.set(key, entry);
  return {
    ...entry,
    candles: entry.candles.slice(),
  };
}

function scheduleDiskCacheWrite(
  entry: CachedKlinesEntry,
  immediate = false,
  replace = false,
  deltaBar?: Candle
): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (!entry.candles || entry.candles.length === 0) return;
  const upper = entry.symbol.toUpperCase();
  const key = getKlineCacheKey(upper, entry.interval);

  if (replace) {
    diskWriteReplaceFlags.set(key, true);
    diskWriteFullFlags.set(key, true);
  } else if (deltaBar) {
    let pending = diskWritePendingBars.get(key);
    if (!pending) {
      pending = new Map<number, Candle>();
      diskWritePendingBars.set(key, pending);
    }
    pending.set(deltaBar.time, deltaBar);
  } else {
    diskWriteFullFlags.set(key, true);
  }

  const prevTimer = diskWriteTimers.get(key);
  if (prevTimer !== undefined) {
    window.clearTimeout(prevTimer);
  }

  const delayMs = immediate ? 250 : 4000;
  const timer = window.setTimeout(() => {
    diskWriteTimers.delete(key);
    const shouldReplace = Boolean(diskWriteReplaceFlags.get(key));
    diskWriteReplaceFlags.delete(key);
    const shouldSendFull =
      shouldReplace || Boolean(diskWriteFullFlags.get(key)) || !knownOnDiskKeys.has(key);
    diskWriteFullFlags.delete(key);
    const pendingBars = diskWritePendingBars.get(key);
    diskWritePendingBars.delete(key);

    const latest = klineRamCache.get(key) ?? entry;
    if (!latest.candles || latest.candles.length === 0) return;
    const candlesToSend =
      shouldSendFull || !pendingBars || pendingBars.size === 0
        ? latest.candles
        : Array.from(pendingBars.values()).sort((a, b) => a.time - b.time);

    void fetch(PRICE_CACHE_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: upper,
        interval: latest.interval,
        fetchedAt: latest.fetchedAt,
        activeExchange: latest.activeExchange,
        replace: shouldReplace || undefined,
        candles: candlesToSend,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        knownOnDiskKeys.add(key);
        if (!shouldSendFull) {
          try {
            const payload = (await res.json()) as { count?: number };
            if (
              typeof payload?.count === 'number' &&
              payload.count < latest.candles.length
            ) {
              knownOnDiskKeys.delete(key);
              scheduleDiskCacheWrite(latest, false, false);
            }
          } catch {
            // ignore JSON parse issues
          }
        }
      })
      .catch(() => {
        // Ignore disk cache write errors
      });
  }, delayMs);

  diskWriteTimers.set(key, timer);
}

export async function readDiskCachedKlines(
  symbol: string,
  interval: Interval
): Promise<CachedKlinesEntry | null> {
  const fromRam = getCachedKlines(symbol, interval);
  if (fromRam) return fromRam;

  const upper = symbol.toUpperCase();
  const key = getKlineCacheKey(upper, interval);
  const existingReq = diskReadInflight.get(key);
  if (existingReq) return existingReq;

  const req = (async (): Promise<CachedKlinesEntry | null> => {
    try {
      const qs = new URLSearchParams({ symbol: upper, interval });
      const data = await fetchJsonWithTimeout<DiskCacheGetResponse>(
        `${PRICE_CACHE_API}?${qs.toString()}`,
        1500
      );
      if (!data?.hit || !Array.isArray(data.candles) || data.candles.length === 0) {
        return null;
      }
      const filtered = filterValidCandles(interval, data.candles);
      if (filtered.droppedFuture) {
        cacheNeedsFullRepair.add(key);
      }
      if (filtered.candles.length === 0) {
        return null;
      }
      knownOnDiskKeys.add(key);
      const { stored } = setRamCachedKlines(
        {
          symbol: upper,
          interval,
          candles: filtered.candles,
          fetchedAt: Number.isFinite(Number(data.fetchedAt)) ? Number(data.fetchedAt) : 0,
          activeExchange: data.activeExchange,
        },
        filtered.droppedFuture ? { replace: true } : undefined
      );
      return {
        ...stored,
        candles: stored.candles.slice(),
      };
    } catch {
      return null;
    } finally {
      diskReadInflight.delete(key);
    }
  })();

  diskReadInflight.set(key, req);
  return req;
}

export function updateCachedKlineBar(
  symbol: string,
  interval: Interval,
  candle: Candle,
  isClosed = false,
  expectedExchange?: string
): void {
  if (isFutureIntradayTime(interval, candle.time)) return;
  const key = getKlineCacheKey(symbol, interval);
  const entry = klineRamCache.get(key);
  if (!entry || entry.candles.length === 0) return;
  const entryEx = normalizeExchange(entry.activeExchange);
  const incomingEx = normalizeExchange(expectedExchange);
  if (entryEx && incomingEx && entryEx !== incomingEx) return;
  const arr = entry.candles;
  const lastIdx = arr.length - 1;
  const last = arr[lastIdx];
  if (candle.time < last.time) return;

  if (candle.time === last.time) {
    arr[lastIdx] = candle;
  } else {
    arr.push(candle);
    if (arr.length > MAX_KLINE_CACHE_BARS) {
      arr.splice(0, arr.length - MAX_KLINE_CACHE_BARS);
    }
  }
  entry.fetchedAt = Date.now();
  // Refresh LRU position
  klineRamCache.delete(key);
  klineRamCache.set(key, entry);
  scheduleDiskCacheWrite(entry, isClosed, false, candle);
}

export function mergeHistoricalKlinesToCache(
  symbol: string,
  interval: Interval,
  candles: Candle[],
  activeExchange?: string
): void {
  if (!Array.isArray(candles) || candles.length === 0) return;
  const upper = symbol.toUpperCase();
  const { stored, replaced } = setRamCachedKlines({
    symbol: upper,
    interval,
    candles,
    fetchedAt: Date.now(),
    activeExchange,
  });
  scheduleDiskCacheWrite(stored, true, replaced);
}

function getRateLimitSourceForSymbol(symbol: string): BinanceRateLimitSource | null {
  const info = getSymbolInfo(symbol);
  if (info.source === 'binance_fapi') return 'fapi';
  if (info.source === 'binance_dapi') return 'dapi';
  if (info.source === 'binance_spot') return 'spot';
  return null;
}

async function fetchKlinesNetwork(
  symbol: string,
  interval: Interval,
  limit = 500,
  endTimeMs?: number
): Promise<FetchKlinesResult> {
  const info = getSymbolInfo(symbol);

  const isBinance =
    info.source === 'binance_spot' ||
    info.source === 'binance_fapi' ||
    info.source === 'binance_dapi';

  // Strict separation: twelvedata_fxcm symbols NEVER route to MT5.
  if (info.source === 'twelvedata_fxcm') {
    const td = await fetchTwelveDataKlines(info, interval, endTimeMs);
    return { ...td, activeExchange: td.activeExchange ?? info.exchange };
  }

  // Strict separation: mt5 symbols ONLY query MT5 Bridge — NEVER fall back to FXCM/TwelveData/Yahoo.
  if (info.source === 'mt5') {
    if (isMt5BridgeEnabled()) {
      await ensureMt5CatalogLoaded();
      const mt5Sym = resolveMt5SymbolForInfo(info);
      if (mt5Sym) {
        try {
          const q = new URLSearchParams({
            symbol: info.symbol,
            interval,
            limit: String(limit),
          });
          if (endTimeMs !== undefined) {
            q.set('endTime', String(Math.floor(endTimeMs)));
          }
          const data = await fetchJsonWithTimeout<Mt5KlinesResponse>(
            `${MT5_BASE}/klines?${q.toString()}`,
            8000
          );
          const candles = Array.isArray(data?.candles) ? data.candles : [];
          if (candles.length > 0) {
            usingFallbackData = false;
            lastDemoPriceMap.set(info.symbol, candles[candles.length - 1].close);
            return { candles, isDemo: false, activeExchange: 'MT5' };
          }
          if (endTimeMs !== undefined) {
            return { candles: [], isDemo: false, activeExchange: 'MT5' };
          }
        } catch {
          // Return MT5 offline demo below instead of mixing with FXCM/Yahoo
        }
      }
    }
    if (endTimeMs !== undefined) {
      return { candles: [], isDemo: false, activeExchange: 'MT5' };
    }
    usingFallbackData = true;
    return {
      candles: generateDemoCandles(info.symbol, interval, Math.min(limit, 300)),
      isDemo: true,
      activeExchange: 'MT5',
      demoReason: isMt5BridgeEnabled() ? 'MT5 Bridge offline' : 'MT5 Bridge disabled',
    };
  }

  if (!isBinance && isMt5BridgeEnabled()) {
    await ensureMt5CatalogLoaded();
    const mt5Sym = resolveMt5SymbolForInfo(info);
    if (mt5Sym) {
      try {
        const q = new URLSearchParams({
          symbol: info.symbol,
          interval,
          limit: String(limit),
        });
        if (endTimeMs !== undefined) {
          q.set('endTime', String(Math.floor(endTimeMs)));
        }
        const data = await fetchJsonWithTimeout<Mt5KlinesResponse>(
          `${MT5_BASE}/klines?${q.toString()}`,
          8000
        );
        const candles = Array.isArray(data?.candles) ? data.candles : [];
        if (candles.length > 0) {
          usingFallbackData = false;
          lastDemoPriceMap.set(info.symbol, candles[candles.length - 1].close);
          return { candles, isDemo: false, activeExchange: 'MT5' };
        }
        if (endTimeMs !== undefined) {
          return { candles: [], isDemo: false, activeExchange: 'MT5' };
        }
      } catch {
        // Fall through to Yahoo for Yahoo-native symbols if MT5 request fails
      }
    }
  }

  if (info.source === 'yahoo') {
    const yh = await fetchYahooKlines(info.symbol, info.providerSymbol, interval, endTimeMs);
    return { ...yh, activeExchange: info.exchange };
  }

  const params = new URLSearchParams({
    symbol: info.providerSymbol.toUpperCase(),
    interval,
    limit: String(limit),
  });
  if (endTimeMs !== undefined) {
    params.set('endTime', String(Math.floor(endTimeMs)));
  }

  const rateSource: BinanceRateLimitSource =
    info.source === 'binance_fapi'
      ? 'fapi'
      : info.source === 'binance_dapi'
      ? 'dapi'
      : 'spot';

  try {
    let raw: unknown[][];
    if (info.source === 'binance_fapi') {
      raw = await fetchJsonWithFallback<unknown[][]>(
        FAPI_REST_BASES,
        `/fapi/v1/klines?${params.toString()}`,
        10000,
        'fapi'
      );
      usingFallbackData = false;
    } else if (info.source === 'binance_dapi') {
      raw = await fetchJsonWithFallback<unknown[][]>(
        DAPI_REST_BASES,
        `/dapi/v1/klines?${params.toString()}`,
        10000,
        'dapi'
      );
      usingFallbackData = false;
    } else {
      const res = await fetchSpotWithFallback(`/api/v3/klines?${params.toString()}`);
      raw = (await res.json()) as unknown[][];
    }
    const candles = parseBinanceKlines(raw);
    if (candles.length > 0) {
      lastDemoPriceMap.set(info.symbol, candles[candles.length - 1].close);
      if (
        interval === '1d' &&
        endTimeMs === undefined &&
        (info.source === 'binance_spot' ||
          info.source === 'binance_fapi' ||
          info.source === 'binance_dapi')
      ) {
        const last = candles[candles.length - 1];
        if (getUtcDayStartMs(last.time * 1000) === getUtcDayStartMs()) {
          recordBinanceDailyRef(
            info.source,
            info.providerSymbol,
            last.time * 1000,
            last.open,
            last.high,
            last.low
          );
        }
      }
    }
    return { candles, isDemo: false, activeExchange: info.exchange };
  } catch (err) {
    usingFallbackData = true;
    const rateInfo =
      err instanceof BinanceRateLimitError
        ? { untilMs: err.untilMs, reason: err.reason }
        : getBinanceRateLimitInfo(rateSource);
    const endSec = endTimeMs !== undefined ? Math.floor(endTimeMs / 1000) : undefined;
    return {
      candles: generateDemoCandles(info.symbol, interval, Math.min(limit, 300), endSec),
      isDemo: true,
      activeExchange: info.exchange,
      demoReason: rateInfo?.reason,
    };
  }
}

export async function fetchKlines(
  symbol: string,
  interval: Interval,
  limit = 500,
  endTimeMs?: number,
  options?: { bypassInflight?: boolean; skipCacheWrite?: boolean }
): Promise<FetchKlinesResult> {
  const upper = symbol.toUpperCase();
  if (endTimeMs !== undefined) {
    return fetchKlinesNetwork(upper, interval, limit, endTimeMs);
  }

  const dedupeKey = `${upper}:${interval}:${limit}`;
  if (!options?.bypassInflight) {
    const existingReq = inflightKlines.get(dedupeKey);
    if (existingReq) return existingReq;
  }

  const req = fetchKlinesNetwork(upper, interval, limit, undefined)
    .then((result) => {
      if (!result.isDemo && result.candles.length > 0 && !options?.skipCacheWrite) {
        const filtered = filterValidCandles(interval, result.candles);
        if (filtered.candles.length > 0) {
          const existing = klineRamCache.get(getKlineCacheKey(upper, interval));
          const merged = mergeTailCandlesByTime(existing?.candles, filtered.candles, interval);
          const { stored, replaced } = setRamCachedKlines(
            {
              symbol: upper,
              interval,
              candles: merged.candles,
              fetchedAt: Date.now(),
              activeExchange: result.activeExchange,
            },
            { replace: merged.removedExisting }
          );
          scheduleDiskCacheWrite(stored, true, replaced || merged.removedExisting);
        }
      }
      return result;
    })
    .finally(() => {
      if (!options?.bypassInflight) {
        inflightKlines.delete(dedupeKey);
      }
    });

  if (!options?.bypassInflight) {
    inflightKlines.set(dedupeKey, req);
  }
  return req;
}

export async function syncKlinesDelta(
  symbol: string,
  interval: Interval,
  existing?: CachedKlinesEntry,
  options?: { force?: boolean; minTailLimit?: number }
): Promise<FetchKlinesResult | null> {
  const upper = symbol.toUpperCase();
  const base = existing ?? getCachedKlines(upper, interval);
  if (!base || base.candles.length === 0) return null;

  const info = getSymbolInfo(upper);
  const step = INTERVAL_SECONDS[interval];
  const lastTime = base.candles[base.candles.length - 1]?.time ?? 0;
  const elapsedBars = Math.max(0, Math.floor((Date.now() / 1000 - lastTime) / step));
  const ageMs = Date.now() - base.fetchedAt;

  const syncKey = getKlineCacheKey(upper, interval);
  const baseEx = normalizeExchange(base.activeExchange);
  const expectsMt5 = info.source === 'mt5' || isSymbolServedByMt5(upper);
  const hasFutureBar = base.candles.some((c) => isFutureIntradayTime(interval, c.time));
  const needsFullReplace =
    (expectsMt5 && baseEx !== 'MT5') || hasFutureBar || cacheNeedsFullRepair.has(syncKey);

  const repairableGaps = getRepairableInternalGaps(upper, interval, base.candles);
  const hasInternalGaps = repairableGaps.length > 0;

  const needsTailFetch =
    Boolean(options?.force) ||
    needsFullReplace ||
    elapsedBars > 0 ||
    (info.source === 'yahoo' || info.source === 'twelvedata_fxcm'
      ? ageMs >= 30_000
      : ageMs >= 5_000);

  if (!needsTailFetch && !hasInternalGaps) {
    return null;
  }

  const rateSource = getRateLimitSourceForSymbol(upper);
  if (rateSource && getBinanceRateLimitInfo(rateSource)) {
    return null;
  }

  const inflight = inflightDeltaSync.get(syncKey);
  if (inflight) return inflight;

  const req = (async (): Promise<FetchKlinesResult | null> => {
    const batchLimit = getBatchLimitForSource(info.source);
    const isContinuous = isContinuousBinanceInterval(info, interval);
    const supportsEndTimePagination =
      isBinanceSource(info.source) || info.source === 'mt5' || isSymbolServedByMt5(upper);

    let latestBase = getCachedKlines(upper, interval) ?? base;
    let nextCandles = latestBase.candles.slice();
    let activeExchange = latestBase.activeExchange;
    let shouldReplace = needsFullReplace;
    let removedExisting = false;
    let didMutate = false;

    // Phase 1 — Tail sync (with backward pagination when gap exceeds single request)
    if (needsTailFetch) {
      const requestedTail = Math.max(10, elapsedBars + 5, options?.minTailLimit ?? 0);
      const tailLimit = needsFullReplace ? batchLimit : Math.min(batchLimit, requestedTail);
      const res = await fetchKlines(upper, interval, tailLimit, undefined, {
        bypassInflight: true,
        skipCacheWrite: true,
      });

      if (!res.isDemo && res.candles.length > 0) {
        latestBase = getCachedKlines(upper, interval) ?? base;
        const latestEx = normalizeExchange(latestBase.activeExchange);
        const resEx = normalizeExchange(res.activeExchange);

        // Protect clean MT5 cache from transient fallback overwrites
        if (latestEx === 'MT5' && resEx && resEx !== 'MT5') {
          return null;
        }

        const exchangeChanged = Boolean(latestEx && resEx && latestEx !== resEx);
        shouldReplace = needsFullReplace || exchangeChanged;
        activeExchange = res.activeExchange ?? latestBase.activeExchange;

        const filteredTail = filterValidCandles(interval, res.candles).candles;
        if (filteredTail.length > 0) {
          if (shouldReplace) {
            nextCandles = filteredTail;
            cacheNeedsFullRepair.delete(syncKey);
            didMutate = true;
          } else {
            const baseLastTime = latestBase.candles[latestBase.candles.length - 1]?.time ?? 0;
            let combinedTail = filteredTail;

            if (
              interval !== '1M' &&
              baseLastTime > 0 &&
              combinedTail[0].time > baseLastTime + step
            ) {
              const missingTailBars =
                Math.floor((combinedTail[0].time - baseLastTime) / step) - 1;
              if (
                supportsEndTimePagination &&
                missingTailBars <= MAX_INTERNAL_GAP_BACKFILL_BARS
              ) {
                const backfill = await fetchBackfillRange(
                  upper,
                  interval,
                  baseLastTime,
                  combinedTail[0].time,
                  batchLimit,
                  MAX_DELTA_BACKFILL_PAGES
                );
                if (backfill.candles.length > 0) {
                  combinedTail = mergeCandlesByTime(backfill.candles, combinedTail);
                }
              }

              if (
                isContinuous &&
                combinedTail[0].time > baseLastTime + step &&
                missingTailBars > MAX_INTERNAL_GAP_BACKFILL_BARS
              ) {
                // Cache is too stale to bridge cleanly — replace with recent contiguous tail
                shouldReplace = true;
                removedExisting = true;
                nextCandles = combinedTail;
                didMutate = true;
              } else {
                const tailMerge = mergeTailCandlesByTime(
                  latestBase.candles,
                  combinedTail,
                  interval
                );
                nextCandles = tailMerge.candles;
                removedExisting = tailMerge.removedExisting;
                didMutate = true;
              }
            } else {
              const tailMerge = mergeTailCandlesByTime(
                latestBase.candles,
                combinedTail,
                interval
              );
              nextCandles = tailMerge.candles;
              removedExisting = tailMerge.removedExisting;
              didMutate = true;
            }
          }
        }
      }
    }

    // Phase 2 — Internal gap repair for continuous 24/7 Binance markets
    if (isContinuous && nextCandles.length >= 2) {
      const gaps = getRepairableInternalGaps(upper, interval, nextCandles);
      let remainingPages = MAX_DELTA_BACKFILL_PAGES;

      for (let gIdx = gaps.length - 1; gIdx >= 0 && remainingPages > 0; gIdx -= 1) {
        const gap = gaps[gIdx];
        if (gap.missingBars > MAX_INTERNAL_GAP_BACKFILL_BARS) {
          const afterGap = nextCandles.filter((c) => c.time >= gap.nextTime);
          if (afterGap.length >= 300) {
            nextCandles = afterGap;
            removedExisting = true;
            didMutate = true;
            break;
          }
          markGapUnfillable(syncKey, gap.prevTime, gap.nextTime);
          continue;
        }

        const gapPageBudget = remainingPages;
        const backfill = await fetchBackfillRange(
          upper,
          interval,
          gap.prevTime,
          gap.nextTime,
          batchLimit,
          gapPageBudget
        );
        remainingPages -= backfill.pagesUsed;

        const strictlyInside = backfill.candles.filter(
          (c) => c.time > gap.prevTime && c.time < gap.nextTime
        );
        if (strictlyInside.length > 0) {
          // Use mergeCandlesByTime so candles after gap.nextTime are preserved.
          nextCandles = mergeCandlesByTime(nextCandles, strictlyInside);
          didMutate = true;
        }

        if (!backfill.bridged) {
          if (strictlyInside.length === 0) {
            markGapUnfillable(syncKey, gap.prevTime, gap.nextTime);
          } else if (backfill.pagesUsed < gapPageBudget) {
            const subNext = strictlyInside[0].time;
            if (subNext > gap.prevTime + step) {
              markGapUnfillable(syncKey, gap.prevTime, subNext);
            }
          }
        }
      }
    }

    if (!didMutate) return null;

    const { stored, replaced } = setRamCachedKlines(
      {
        symbol: upper,
        interval,
        candles: nextCandles,
        fetchedAt: Date.now(),
        activeExchange,
      },
      { replace: shouldReplace || removedExisting }
    );
    scheduleDiskCacheWrite(stored, true, shouldReplace || removedExisting || replaced);
    return {
      candles: stored.candles.slice(),
      isDemo: false,
      activeExchange: stored.activeExchange,
    };
  })()
    .catch(() => null)
    .finally(() => {
      inflightDeltaSync.delete(syncKey);
    });

  inflightDeltaSync.set(syncKey, req);
  return req;
}

export async function prefetchKlines(
  symbol: string,
  interval: Interval
): Promise<'ram' | 'disk' | 'network' | 'skipped'> {
  const upper = symbol.toUpperCase();
  const step = INTERVAL_SECONDS[interval];

  const ramHit = getCachedKlines(upper, interval);
  if (ramHit && ramHit.candles.length > 0) {
    const lastTime = ramHit.candles[ramHit.candles.length - 1]?.time ?? 0;
    const elapsedBars = Math.max(0, Math.floor((Date.now() / 1000 - lastTime) / step));
    const hasGaps = getRepairableInternalGaps(upper, interval, ramHit.candles).length > 0;
    if (!hasGaps && Date.now() - ramHit.fetchedAt < 60_000 && elapsedBars < 2) {
      return 'ram';
    }
    const rateSource = getRateLimitSourceForSymbol(upper);
    if (rateSource && getBinanceRateLimitInfo(rateSource)) {
      return 'skipped';
    }
    void syncKlinesDelta(upper, interval, ramHit);
    return 'ram';
  }

  const diskHit = await readDiskCachedKlines(upper, interval);
  if (diskHit && diskHit.candles.length > 0) {
    const lastTime = diskHit.candles[diskHit.candles.length - 1]?.time ?? 0;
    const elapsedBars = Math.max(0, Math.floor((Date.now() / 1000 - lastTime) / step));
    const hasGaps = getRepairableInternalGaps(upper, interval, diskHit.candles).length > 0;
    if (hasGaps || elapsedBars >= 1 || Date.now() - diskHit.fetchedAt >= 20_000) {
      const rateSource = getRateLimitSourceForSymbol(upper);
      if (!rateSource || !getBinanceRateLimitInfo(rateSource)) {
        void syncKlinesDelta(upper, interval, diskHit);
      }
    }
    return 'disk';
  }

  const rateSource = getRateLimitSourceForSymbol(upper);
  if (rateSource && getBinanceRateLimitInfo(rateSource)) {
    return 'skipped';
  }

  await fetchKlines(upper, interval, 500);
  return 'network';
}

function getTradFiKeywords(baseAsset: string): string[] | undefined {
  const b = baseAsset.toUpperCase();
  if (b === 'XAU') return ['gold', 'vang', 'vàng', 'xau', 'metals', 'perp'];
  if (b === 'XAG') return ['silver', 'bac', 'bạc', 'xag', 'metals', 'perp'];
  if (b === 'CL' || b === 'BZ') return ['oil', 'dau', 'dầu', 'crude', 'energy', 'perp'];
  if (b === 'NATGAS') return ['gas', 'natural gas', 'khi tu nhien', 'energy', 'perp'];
  if (b === 'COPPER') return ['copper', 'dong', 'đồng', 'metals', 'perp'];
  if (b === 'XPT') return ['platinum', 'bach kim', 'bạch kim', 'metals', 'perp'];
  if (b === 'XPD') return ['palladium', 'metals', 'perp'];
  return undefined;
}

const QUOTE_PRIORITY: Record<string, number> = {
  USDT: 1,
  USDC: 2,
  FDUSD: 3,
  USD1: 4,
  USD: 5,
  BTC: 6,
  ETH: 7,
  BNB: 8,
  EUR: 9,
  JPY: 10,
  TRY: 11,
};

function buildMergedExchangeSymbols(): SymbolInfo[] {
  const merged: SymbolInfo[] = [];
  const seen = new Set<string>();
  const addList = (list: SymbolInfo[]) => {
    for (const item of list) {
      const key = item.symbol.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      registerSymbol(item, false);
      merged.push(item);
    }
  };

  addList(cachedSpotSymbols ?? FALLBACK_SYMBOLS);
  addList(cachedFapiSymbols ?? FALLBACK_FUTURES_SYMBOLS);
  addList(cachedDapiSymbols ?? []);
  addList(STATIC_MARKET_SYMBOLS);
  addList(cachedMt5Symbols);
  addList(getPersistedCustomSymbols());

  return merged;
}

export function getCachedExchangeSymbols(): SymbolInfo[] {
  return buildMergedExchangeSymbols();
}

export async function fetchExchangeSymbols(
  onUpdate?: (list: SymbolInfo[]) => void
): Promise<SymbolInfo[]> {
  if (loadedSpot && loadedFapi && loadedDapi) {
    return buildMergedExchangeSymbols();
  }

  const descMap = new Map(FALLBACK_SYMBOLS.map((s) => [s.symbol, s.description]));
  const topOrder = new Map(FALLBACK_SYMBOLS.map((s, idx) => [s.symbol, idx]));
  const emit = () => {
    if (onUpdate) onUpdate(buildMergedExchangeSymbols());
  };

  const pending: Promise<void>[] = [];

  if (isMt5BridgeEnabled()) {
    pending.push(ensureMt5CatalogLoaded().then(() => emit()));
  }

  if (!loadedFapi) {
    if (!fapiInflight) {
      fapiInflight = fetchJsonWithFallback<{
        symbols: {
          symbol: string;
          status: string;
          baseAsset: string;
          quoteAsset: string;
          contractType?: string;
        }[];
      }>(FAPI_REST_BASES, '/fapi/v1/exchangeInfo', 12000, 'fapi')
        .then((data) => {
          if (!Array.isArray(data?.symbols)) return;
          cachedFapiSymbols = data.symbols
            .filter((s) => s.status === 'TRADING')
            .map((s): SymbolInfo => {
              const isPerp =
                s.contractType === 'PERPETUAL' || s.contractType === 'TRADIFI_PERPETUAL';
              const canonical = isPerp ? `${s.symbol}.P` : s.symbol;
              const isTradFi = s.contractType === 'TRADIFI_PERPETUAL';
              const kw = isTradFi ? getTradFiKeywords(s.baseAsset) : undefined;
              return {
                symbol: canonical,
                baseAsset: s.baseAsset,
                quoteAsset: s.quoteAsset,
                description: isTradFi
                  ? `${s.baseAsset} / ${s.quoteAsset} TradFi Perpetual`
                  : isPerp
                  ? `${s.baseAsset} / ${s.quoteAsset} Perpetual`
                  : `${s.baseAsset} / ${s.quoteAsset} Futures (${s.contractType ?? 'DELIVERY'})`,
                category: 'futures',
                exchange: isPerp ? 'BINANCE PERP' : 'BINANCE FUTURES',
                source: 'binance_fapi',
                providerSymbol: s.symbol,
                contractType: s.contractType,
                keywords: kw
                  ? [...kw, s.symbol.toLowerCase()]
                  : ['perp', 'futures', s.symbol.toLowerCase()],
              };
            })
            .sort((a, b) => {
              const aTop = topOrder.get(a.providerSymbol) ?? 99999;
              const bTop = topOrder.get(b.providerSymbol) ?? 99999;
              if (aTop !== bTop) return aTop - bTop;
              const aQ = QUOTE_PRIORITY[a.quoteAsset] ?? 50;
              const bQ = QUOTE_PRIORITY[b.quoteAsset] ?? 50;
              if (aQ !== bQ) return aQ - bQ;
              return a.symbol.localeCompare(b.symbol);
            });
          loadedFapi = true;
        })
        .catch(() => {
          // Keep fallback futures symbols and allow retry later
        })
        .finally(() => {
          fapiInflight = null;
        });
    }
    pending.push(fapiInflight.then(emit));
  }

  if (!loadedDapi) {
    if (!dapiInflight) {
      dapiInflight = fetchJsonWithFallback<{
        symbols: {
          symbol: string;
          contractStatus: string;
          baseAsset: string;
          quoteAsset: string;
          contractType?: string;
        }[];
      }>(DAPI_REST_BASES, '/dapi/v1/exchangeInfo', 12000, 'dapi')
        .then((data) => {
          if (!Array.isArray(data?.symbols)) return;
          cachedDapiSymbols = data.symbols
            .filter((s) => s.contractStatus === 'TRADING')
            .map(
              (s): SymbolInfo => ({
                symbol: s.symbol,
                baseAsset: s.baseAsset,
                quoteAsset: s.quoteAsset,
                description: `${s.baseAsset} / ${s.quoteAsset} COIN-M ${
                  s.contractType === 'PERPETUAL' ? 'Perpetual' : 'Futures'
                }`,
                category: 'futures',
                exchange: 'BINANCE COIN-M',
                source: 'binance_dapi',
                providerSymbol: s.symbol,
                contractType: s.contractType,
                keywords: ['coin-m', 'futures', 'perp', s.baseAsset.toLowerCase()],
              })
            )
            .sort((a, b) => a.symbol.localeCompare(b.symbol));
          loadedDapi = true;
        })
        .catch(() => {
          // Allow retry later
        })
        .finally(() => {
          dapiInflight = null;
        });
    }
    pending.push(dapiInflight.then(emit));
  }

  if (!loadedSpot) {
    if (!spotInflight) {
      spotInflight = fetchSpotWithFallback(
        '/api/v3/exchangeInfo?permissions=SPOT&showPermissionSets=false&symbolStatus=TRADING',
        20000
      )
        .then(
          (r) =>
            r.json() as Promise<{
              symbols: {
                symbol: string;
                status: string;
                baseAsset: string;
                quoteAsset: string;
              }[];
            }>
        )
        .then((data) => {
          if (!Array.isArray(data?.symbols)) return;
          cachedSpotSymbols = data.symbols
            .filter((s) => s.status === 'TRADING')
            .map(
              (s): SymbolInfo => ({
                symbol: s.symbol,
                baseAsset: s.baseAsset,
                quoteAsset: s.quoteAsset,
                description: descMap.get(s.symbol) ?? `${s.baseAsset} / ${s.quoteAsset}`,
                category: 'spot',
                exchange: 'BINANCE',
                source: 'binance_spot',
                providerSymbol: s.symbol,
              })
            )
            .sort((a, b) => {
              const aTop = topOrder.get(a.symbol) ?? 99999;
              const bTop = topOrder.get(b.symbol) ?? 99999;
              if (aTop !== bTop) return aTop - bTop;
              const aQ = QUOTE_PRIORITY[a.quoteAsset] ?? 50;
              const bQ = QUOTE_PRIORITY[b.quoteAsset] ?? 50;
              if (aQ !== bQ) return aQ - bQ;
              return a.symbol.localeCompare(b.symbol);
            });
          loadedSpot = true;
        })
        .catch(() => {
          // Keep fallback spot symbols and allow retry later
        })
        .finally(() => {
          spotInflight = null;
        });
    }
    pending.push(spotInflight.then(emit));
  }

  await Promise.allSettled(pending);
  return buildMergedExchangeSymbols();
}

interface YahooSearchResponse {
  quotes?: {
    symbol?: string;
    shortname?: string;
    longname?: string;
    exchange?: string;
    exchDisp?: string;
    quoteType?: string;
  }[];
}

export async function searchYahooSymbols(query: string): Promise<SymbolInfo[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const data = await fetchYahooJson<YahooSearchResponse>(
      `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0`,
      8000
    );
    const quotes = data.quotes ?? [];
    const allowedTypes = new Set(['EQUITY', 'ETF', 'INDEX', 'FUTURE', 'CURRENCY']);
    const out: SymbolInfo[] = [];
    const seen = new Set<string>();

    for (const item of quotes) {
      if (!item.symbol || !item.quoteType || !allowedTypes.has(item.quoteType)) continue;
      const provUpper = item.symbol.toUpperCase();

      const staticHit = findStaticByProviderSymbol(provUpper);
      if (staticHit) {
        if (!seen.has(staticHit.symbol)) {
          seen.add(staticHit.symbol);
          out.push(staticHit);
        }
        continue;
      }

      let category: SymbolInfo['category'] = 'stocks';
      let canonical = provUpper;
      let baseAsset = provUpper;
      let quoteAsset = 'USD';
      let exchange = (item.exchDisp || item.exchange || 'US').toUpperCase();

      if (item.quoteType === 'CURRENCY') {
        category = 'forex';
        exchange = 'FX';
        if (canonical.endsWith('=X')) {
          canonical = canonical.slice(0, -2);
          baseAsset = canonical.slice(0, 3);
          quoteAsset = canonical.slice(3, 6) || 'USD';
        }
      } else if (item.quoteType === 'FUTURE') {
        category = 'commodities';
      } else if (item.quoteType === 'INDEX') {
        category = 'stocks';
        exchange = 'INDEX';
      } else {
        if (exchange.includes('NASDAQ') || exchange === 'NMS' || exchange === 'NGM' || exchange === 'NCM') {
          exchange = 'NASDAQ';
        } else if (exchange.includes('NYSE') || exchange === 'NYQ' || exchange === 'PCX') {
          exchange = 'NYSE';
        }
      }

      if (seen.has(canonical)) continue;
      seen.add(canonical);

      const info: SymbolInfo = {
        symbol: canonical,
        baseAsset,
        quoteAsset,
        description: item.longname || item.shortname || canonical,
        category,
        exchange,
        source: 'yahoo',
        providerSymbol: item.symbol,
      };
      registerSymbol(info, false);
      out.push(info);
    }

    return out;
  } catch {
    return [];
  }
}

// ---------- Ticker caches ----------
type BinanceSource = 'binance_spot' | 'binance_fapi' | 'binance_dapi';

const UTC_DAY_MS = 86_400_000;
const DAILY_REF_RETRY_COOLDOWN_MS = 30_000;

function getUtcDayStartMs(nowMs = Date.now()): number {
  return Math.floor(nowMs / UTC_DAY_MS) * UTC_DAY_MS;
}

interface BinanceDailyRef {
  dayStartMs: number;
  open: number;
  high: number;
  low: number;
}

const binanceDailyRefCache = new Map<string, BinanceDailyRef>();
const binanceDailyRefInflight = new Map<string, Promise<BinanceDailyRef | null>>();
const binanceDailyRefFailedAt = new Map<string, number>();

function getBinanceDailyKey(source: BinanceSource, providerSymbol: string): string {
  return `${source}:${providerSymbol.toUpperCase()}`;
}

function recordBinanceDailyRef(
  source: BinanceSource,
  providerSymbol: string,
  dayStartMs: number,
  open: number,
  high: number,
  low: number
): BinanceDailyRef | null {
  if (!Number.isFinite(open) || open <= 0) return null;
  const upper = providerSymbol.toUpperCase();
  const key = getBinanceDailyKey(source, upper);
  const normalizedDay = getUtcDayStartMs(dayStartMs);
  const safeHigh = Number.isFinite(high) ? high : open;
  const safeLow = Number.isFinite(low) ? low : open;
  const prev = binanceDailyRefCache.get(key);
  const next: BinanceDailyRef =
    prev && prev.dayStartMs === normalizedDay
      ? {
          dayStartMs: normalizedDay,
          open,
          high: Math.max(prev.high, safeHigh),
          low: Math.min(prev.low, safeLow),
        }
      : {
          dayStartMs: normalizedDay,
          open,
          high: safeHigh,
          low: safeLow,
        };
  binanceDailyRefFailedAt.delete(key);
  binanceDailyRefCache.set(key, next);
  return next;
}

function applyBinanceDailyRef(
  source: BinanceSource,
  providerSymbol: string,
  price: number,
  fallbackChange: number,
  fallbackPct: number,
  fallbackHigh: number,
  fallbackLow: number
): { priceChange: number; priceChangePercent: number; highPrice: number; lowPrice: number } {
  const ref = binanceDailyRefCache.get(getBinanceDailyKey(source, providerSymbol));
  if (ref && ref.dayStartMs === getUtcDayStartMs() && ref.open > 0) {
    ref.high = Math.max(ref.high, price);
    ref.low = Math.min(ref.low, price);
    const priceChange = price - ref.open;
    const priceChangePercent = (priceChange / ref.open) * 100;
    return {
      priceChange,
      priceChangePercent,
      highPrice: ref.high,
      lowPrice: ref.low,
    };
  }
  return {
    priceChange: fallbackChange,
    priceChangePercent: fallbackPct,
    highPrice: fallbackHigh,
    lowPrice: fallbackLow,
  };
}

async function fetchSingleBinanceDailyRef(
  source: BinanceSource,
  providerSymbol: string
): Promise<BinanceDailyRef | null> {
  const rateSource: BinanceRateLimitSource =
    source === 'binance_fapi' ? 'fapi' : source === 'binance_dapi' ? 'dapi' : 'spot';
  if (getBinanceRateLimitInfo(rateSource)) return null;

  const upper = providerSymbol.toUpperCase();
  const key = getBinanceDailyKey(source, upper);
  const todayStart = getUtcDayStartMs();
  const cached = binanceDailyRefCache.get(key);
  if (cached && cached.dayStartMs === todayStart) return cached;

  const failedAt = binanceDailyRefFailedAt.get(key) ?? 0;
  if (Date.now() - failedAt < DAILY_REF_RETRY_COOLDOWN_MS) return null;

  const inflight = binanceDailyRefInflight.get(key);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const pathQuery = `symbol=${encodeURIComponent(upper)}&interval=1d&limit=1`;
      let raw: unknown[][];
      if (source === 'binance_spot') {
        const res = await fetchSpotWithFallback(`/api/v3/klines?${pathQuery}`, 8000);
        raw = (await res.json()) as unknown[][];
      } else if (source === 'binance_fapi') {
        raw = await fetchJsonWithFallback<unknown[][]>(
          FAPI_REST_BASES,
          `/fapi/v1/klines?${pathQuery}`,
          8000,
          'fapi'
        );
      } else {
        raw = await fetchJsonWithFallback<unknown[][]>(
          DAPI_REST_BASES,
          `/dapi/v1/klines?${pathQuery}`,
          8000,
          'dapi'
        );
      }
      if (!Array.isArray(raw) || raw.length === 0) {
        binanceDailyRefFailedAt.set(key, Date.now());
        return null;
      }
      const k = raw[raw.length - 1];
      const openTime = Number(k[0]);
      const open = Number(k[1]);
      const high = Number(k[2]);
      const low = Number(k[3]);
      const recorded = recordBinanceDailyRef(source, upper, openTime, open, high, low);
      if (!recorded) {
        binanceDailyRefFailedAt.set(key, Date.now());
      }
      return recorded;
    } catch {
      binanceDailyRefFailedAt.set(key, Date.now());
      return null;
    } finally {
      binanceDailyRefInflight.delete(key);
    }
  })();

  binanceDailyRefInflight.set(key, promise);
  return promise;
}

async function ensureBinanceDailyRefsBatch(
  source: BinanceSource,
  infos: SymbolInfo[]
): Promise<void> {
  if (infos.length === 0) return;
  const todayStart = getUtcDayStartMs();
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const info of infos) {
    const upper = info.providerSymbol.toUpperCase();
    if (seen.has(upper)) continue;
    seen.add(upper);
    const cached = binanceDailyRefCache.get(getBinanceDailyKey(source, upper));
    if (!cached || cached.dayStartMs !== todayStart) {
      missing.push(upper);
    }
  }
  if (missing.length === 0) return;

  const concurrency = 6;
  let idx = 0;
  async function worker() {
    while (idx < missing.length) {
      const sym = missing[idx++];
      await fetchSingleBinanceDailyRef(source, sym);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, missing.length) }, () => worker());
  await Promise.all(workers);
}

interface Binance24hRaw {
  symbol: string;
  lastPrice: string;
  openPrice?: string;
  openTime?: number;
  priceChange: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  quoteVolume: string;
}

const spotAllCache: { ts: number; map: Map<string, Binance24hRaw> } = { ts: 0, map: new Map() };
const fapiAllCache: { ts: number; map: Map<string, Binance24hRaw> } = { ts: 0, map: new Map() };
const dapiAllCache: { ts: number; map: Map<string, Binance24hRaw> } = { ts: 0, map: new Map() };
const yahooTickerCache = new Map<string, { ts: number; ticker: TickerData }>();

function mapBinance24h(
  canonicalSymbol: string,
  d: Binance24hRaw,
  source?: BinanceSource,
  providerSymbol?: string
): TickerData {
  const price = Number(d.lastPrice);
  const fallbackChange = Number(d.priceChange);
  const fallbackPct = Number(d.priceChangePercent);
  const fallbackHigh = Number(d.highPrice);
  const fallbackLow = Number(d.lowPrice);
  const daily = source
    ? applyBinanceDailyRef(
        source,
        providerSymbol ?? d.symbol,
        price,
        fallbackChange,
        fallbackPct,
        fallbackHigh,
        fallbackLow
      )
    : {
        priceChange: fallbackChange,
        priceChangePercent: fallbackPct,
        highPrice: fallbackHigh,
        lowPrice: fallbackLow,
      };
  lastDemoPriceMap.set(canonicalSymbol, price);
  return {
    symbol: canonicalSymbol,
    price,
    priceChange: daily.priceChange,
    priceChangePercent: daily.priceChangePercent,
    highPrice: daily.highPrice,
    lowPrice: daily.lowPrice,
    volume: Number(d.volume),
    quoteVolume: Number(d.quoteVolume),
    lastDirection: 'flat',
    updatedAt: Date.now(),
  };
}

function makeDemoTicker(sym: string): TickerData {
  const base = lastDemoPriceMap.get(sym) ?? DEMO_BASE_PRICES[sym] ?? 100;
  const pct = (Math.random() - 0.45) * 2.5;
  const chg = (base * pct) / 100;
  return {
    symbol: sym,
    price: base,
    priceChange: chg,
    priceChangePercent: pct,
    highPrice: base * 1.015,
    lowPrice: base * 0.985,
    volume: 125000,
    quoteVolume: 125000 * base,
    lastDirection: 'flat',
    updatedAt: Date.now(),
  };
}

async function fetchSpotTickersBatch(infos: SymbolInfo[]): Promise<TickerData[]> {
  if (infos.length === 0) return [];
  const results: TickerData[] = [];
  const chunks: SymbolInfo[][] = [];
  for (let i = 0; i < infos.length; i += 100) {
    chunks.push(infos.slice(i, i + 100));
  }

  for (const chunk of chunks) {
    try {
      const encoded = encodeURIComponent(JSON.stringify(chunk.map((c) => c.providerSymbol.toUpperCase())));
      const res = await fetchSpotWithFallback(`/api/v3/ticker/tradingDay?symbols=${encoded}`);
      const data = (await res.json()) as Binance24hRaw[];
      for (const d of data) {
        recordBinanceDailyRef(
          'binance_spot',
          d.symbol,
          typeof d.openTime === 'number' ? d.openTime : Date.now(),
          Number(d.openPrice),
          Number(d.highPrice),
          Number(d.lowPrice)
        );
        results.push(mapBinance24h(d.symbol, d, 'binance_spot', d.symbol));
      }
    } catch {
      // Fallback to cached all-tickers endpoint (handles invalid/mixed symbol 400 errors)
      try {
        if (Date.now() - spotAllCache.ts > 4000 || spotAllCache.map.size === 0) {
          const res = await fetchSpotWithFallback('/api/v3/ticker/24hr', 12000);
          const all = (await res.json()) as Binance24hRaw[];
          spotAllCache.map = new Map(all.map((x) => [x.symbol, x]));
          spotAllCache.ts = Date.now();
        }
        const matched: { info: SymbolInfo; hit: Binance24hRaw }[] = [];
        for (const info of chunk) {
          const hit = spotAllCache.map.get(info.providerSymbol.toUpperCase());
          if (hit) matched.push({ info, hit });
        }
        await ensureBinanceDailyRefsBatch(
          'binance_spot',
          matched.map((m) => m.info)
        );
        for (const { info, hit } of matched) {
          results.push(mapBinance24h(info.symbol, hit, 'binance_spot', info.providerSymbol));
        }
      } catch {
        for (const info of chunk) results.push(makeDemoTicker(info.symbol));
      }
    }
  }
  return results;
}

async function fetchFapiTickersBatch(infos: SymbolInfo[]): Promise<TickerData[]> {
  if (infos.length === 0) return [];
  try {
    const dailyPromise = ensureBinanceDailyRefsBatch('binance_fapi', infos);
    if (infos.length === 1) {
      const info = infos[0];
      const [d] = await Promise.all([
        fetchJsonWithFallback<Binance24hRaw>(
          FAPI_REST_BASES,
          `/fapi/v1/ticker/24hr?symbol=${encodeURIComponent(info.providerSymbol.toUpperCase())}`,
          8000,
          'fapi'
        ),
        dailyPromise,
      ]);
      return [mapBinance24h(info.symbol, d, 'binance_fapi', info.providerSymbol)];
    }
    if (Date.now() - fapiAllCache.ts > 4000 || fapiAllCache.map.size === 0) {
      const [all] = await Promise.all([
        fetchJsonWithFallback<Binance24hRaw[]>(
          FAPI_REST_BASES,
          '/fapi/v1/ticker/24hr',
          10000,
          'fapi'
        ),
        dailyPromise,
      ]);
      fapiAllCache.map = new Map(all.map((x) => [x.symbol, x]));
      fapiAllCache.ts = Date.now();
    } else {
      await dailyPromise;
    }
    const out: TickerData[] = [];
    for (const info of infos) {
      const hit = fapiAllCache.map.get(info.providerSymbol.toUpperCase());
      if (hit) out.push(mapBinance24h(info.symbol, hit, 'binance_fapi', info.providerSymbol));
    }
    return out;
  } catch {
    return infos.map((info) => makeDemoTicker(info.symbol));
  }
}

async function fetchDapiTickersBatch(infos: SymbolInfo[]): Promise<TickerData[]> {
  if (infos.length === 0) return [];
  try {
    const dailyPromise = ensureBinanceDailyRefsBatch('binance_dapi', infos);
    if (Date.now() - dapiAllCache.ts > 4000 || dapiAllCache.map.size === 0) {
      const [all] = await Promise.all([
        fetchJsonWithFallback<Binance24hRaw[]>(
          DAPI_REST_BASES,
          '/dapi/v1/ticker/24hr',
          10000,
          'dapi'
        ),
        dailyPromise,
      ]);
      dapiAllCache.map = new Map(all.map((x) => [x.symbol, x]));
      dapiAllCache.ts = Date.now();
    } else {
      await dailyPromise;
    }
    const out: TickerData[] = [];
    for (const info of infos) {
      const hit = dapiAllCache.map.get(info.providerSymbol.toUpperCase());
      if (hit) out.push(mapBinance24h(info.symbol, hit, 'binance_dapi', info.providerSymbol));
    }
    return out;
  } catch {
    return infos.map((info) => makeDemoTicker(info.symbol));
  }
}

async function fetchSingleYahooTicker(info: SymbolInfo): Promise<TickerData | null> {
  const cached = yahooTickerCache.get(info.symbol);
  if (cached && Date.now() - cached.ts < 5000) {
    return cached.ticker;
  }
  try {
    const data = await fetchYahooJson<YahooChartResponse>(
      `/v8/finance/chart/${encodeURIComponent(info.providerSymbol)}?interval=1d&range=5d`,
      8000
    );
    const res = data.chart?.result?.[0];
    const meta = res?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;

    const price = meta.regularMarketPrice;
    const rawCloses = (res?.indicators?.quote?.[0]?.close ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    const prevClose =
      rawCloses.length >= 2
        ? rawCloses[rawCloses.length - 2]
        : typeof meta.previousClose === 'number'
        ? meta.previousClose
        : typeof meta.chartPreviousClose === 'number'
        ? meta.chartPreviousClose
        : price;

    const priceChange = price - prevClose;
    const priceChangePercent = prevClose > 0 ? (priceChange / prevClose) * 100 : 0;
    const highs = (res?.indicators?.quote?.[0]?.high ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    const lows = (res?.indicators?.quote?.[0]?.low ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    const vols = (res?.indicators?.quote?.[0]?.volume ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );

    const highPrice =
      typeof meta.regularMarketDayHigh === 'number'
        ? meta.regularMarketDayHigh
        : highs.length > 0
        ? highs[highs.length - 1]
        : price;
    const lowPrice =
      typeof meta.regularMarketDayLow === 'number'
        ? meta.regularMarketDayLow
        : lows.length > 0
        ? lows[lows.length - 1]
        : price;
    const volume =
      typeof meta.regularMarketVolume === 'number'
        ? meta.regularMarketVolume
        : vols.length > 0
        ? vols[vols.length - 1]
        : 0;

    lastDemoPriceMap.set(info.symbol, price);
    const ticker: TickerData = {
      symbol: info.symbol,
      price,
      priceChange,
      priceChangePercent,
      highPrice,
      lowPrice,
      volume,
      quoteVolume: volume * price,
      lastDirection: 'flat',
      updatedAt: Date.now(),
    };
    yahooTickerCache.set(info.symbol, { ts: Date.now(), ticker });
    return ticker;
  } catch {
    return null;
  }
}

async function fetchYahooTickersBatch(infos: SymbolInfo[]): Promise<TickerData[]> {
  if (infos.length === 0) return [];
  const out: TickerData[] = [];
  const concurrency = 6;
  let idx = 0;

  async function worker() {
    while (idx < infos.length) {
      const current = infos[idx++];
      const t = await fetchSingleYahooTicker(current);
      if (t) out.push(t);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, infos.length) }, () => worker());
  await Promise.all(workers);
  return out;
}

async function fetchMt5TickersBatch(infos: SymbolInfo[]): Promise<TickerData[]> {
  if (infos.length === 0) return [];
  try {
    const syms = infos.map((i) => i.symbol).join(',');
    const data = await fetchJsonWithTimeout<Mt5TickersResponse>(
      `${MT5_BASE}/tickers?symbols=${encodeURIComponent(syms)}`,
      5000
    );
    const list = Array.isArray(data?.tickers) ? data.tickers : [];
    const out: TickerData[] = [];
    for (const t of list) {
      if (!t || !t.symbol || !Number.isFinite(t.price)) continue;
      lastDemoPriceMap.set(t.symbol, t.price);
      out.push({
        symbol: t.symbol,
        price: t.price,
        priceChange: Number(t.priceChange ?? 0),
        priceChangePercent: Number(t.priceChangePercent ?? 0),
        highPrice: Number(t.highPrice ?? t.price),
        lowPrice: Number(t.lowPrice ?? t.price),
        volume: Number(t.volume ?? 0),
        quoteVolume: Number(t.quoteVolume ?? 0),
        lastDirection: 'flat',
        updatedAt: t.updatedAt ?? Date.now(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetch24hTickers(symbols: string[]): Promise<TickerData[]> {
  if (symbols.length === 0) return [];
  const unique = Array.from(new Set(symbols.map((s) => s.toUpperCase())));
  const groups: Record<DataSource, SymbolInfo[]> = {
    binance_spot: [],
    binance_fapi: [],
    binance_dapi: [],
    yahoo: [],
    twelvedata_fxcm: [],
    mt5: [],
  };

  let needsMt5Catalog = false;
  for (const sym of unique) {
    const info = getSymbolInfo(sym);
    if (
      info.source !== 'binance_spot' &&
      info.source !== 'binance_fapi' &&
      info.source !== 'binance_dapi' &&
      info.source !== 'twelvedata_fxcm'
    ) {
      needsMt5Catalog = true;
    }
  }

  if (needsMt5Catalog && isMt5BridgeEnabled()) {
    await ensureMt5CatalogLoaded();
  }

  const mt5Group: SymbolInfo[] = [];
  const mt5FallbackOrigin = new Map<string, SymbolInfo>();
  for (const sym of unique) {
    const info = getSymbolInfo(sym);
    if (info.source === 'twelvedata_fxcm') {
      groups.twelvedata_fxcm.push(info);
      continue;
    }
    const mt5Sym = resolveMt5SymbolForInfo(info);
    if (mt5Sym) {
      mt5Group.push(info);
      if (info.source !== 'mt5') {
        mt5FallbackOrigin.set(info.symbol.toUpperCase(), info);
      }
    } else if (info.source !== 'mt5') {
      groups[info.source].push(info);
    }
  }

  const mt5Tickers = mt5Group.length > 0 ? await fetchMt5TickersBatch(mt5Group) : [];
  const mt5HitSet = new Set(mt5Tickers.map((t) => t.symbol.toUpperCase()));
  for (const info of mt5Group) {
    const up = info.symbol.toUpperCase();
    if (!mt5HitSet.has(up)) {
      const origin = mt5FallbackOrigin.get(up);
      if (origin && origin.source !== 'mt5') {
        groups[origin.source].push(origin);
      }
    }
  }

  const [spot, fapi, dapi, yahoo, tdFxcm] = await Promise.all([
    fetchSpotTickersBatch(groups.binance_spot),
    fetchFapiTickersBatch(groups.binance_fapi),
    fetchDapiTickersBatch(groups.binance_dapi),
    fetchYahooTickersBatch(groups.yahoo),
    fetchTwelveDataFxcmTickersBatch(groups.twelvedata_fxcm),
  ]);

  return [...spot, ...fapi, ...dapi, ...mt5Tickers, ...yahoo, ...tdFxcm];
}

export type BinanceScreenerMarket = 'spot' | 'futures';

export interface BinanceScreenerItem {
  symbol: string;
  providerSymbol: string;
  baseAsset: string;
  quoteAsset: string;
  market: BinanceScreenerMarket;
  price: number;
  priceChange: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
}

export interface BinanceScreenerResult {
  market: BinanceScreenerMarket;
  items: BinanceScreenerItem[];
  updatedAt: number;
}

const SCREENER_CACHE_TTL_MS = 10_000;
const screenerCache: Record<BinanceScreenerMarket, { ts: number; items: BinanceScreenerItem[] }> = {
  spot: { ts: 0, items: [] },
  futures: { ts: 0, items: [] },
};
const screenerInflight: Partial<Record<BinanceScreenerMarket, Promise<BinanceScreenerResult>>> = {};

export async function fetchBinance24hScreener(
  market: BinanceScreenerMarket,
  force = false
): Promise<BinanceScreenerResult> {
  const now = Date.now();
  const cached = screenerCache[market];
  if (!force && cached.items.length > 0 && now - cached.ts < SCREENER_CACHE_TTL_MS) {
    return {
      market,
      items: cached.items,
      updatedAt: cached.ts,
    };
  }

  const existing = screenerInflight[market];
  if (existing) {
    return existing;
  }

  const task = (async (): Promise<BinanceScreenerResult> => {
    if (market === 'spot') {
      const catalogReady = loadedSpot && cachedSpotSymbols && cachedSpotSymbols.length > 0;
      const catalogPromise = catalogReady ? Promise.resolve() : fetchExchangeSymbols().catch(() => {});
      const tickerPromise =
        !force && spotAllCache.map.size > 0 && Date.now() - spotAllCache.ts < SCREENER_CACHE_TTL_MS
          ? Promise.resolve(Array.from(spotAllCache.map.values()))
          : fetchSpotWithFallback('/api/v3/ticker/24hr', 12000).then(async (res) => {
              const all = (await res.json()) as Binance24hRaw[];
              spotAllCache.map = new Map(all.map((x) => [x.symbol.toUpperCase(), x]));
              spotAllCache.ts = Date.now();
              return all;
            });

      const [, rawList] = await Promise.all([catalogPromise, tickerPromise]);

      const spotLookup = new Map<string, SymbolInfo>();
      if (cachedSpotSymbols && cachedSpotSymbols.length > 0) {
        for (const info of cachedSpotSymbols) {
          spotLookup.set(info.providerSymbol.toUpperCase(), info);
        }
      }

      const items: BinanceScreenerItem[] = [];
      for (const raw of rawList) {
        if (!raw || !raw.symbol) continue;
        const provUpper = raw.symbol.toUpperCase();
        const catalogInfo = spotLookup.get(provUpper);
        if (spotLookup.size > 0 && !catalogInfo) continue;

        const price = Number(raw.lastPrice);
        const quoteVolume = Number(raw.quoteVolume);
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quoteVolume) || quoteVolume <= 0) {
          continue;
        }

        const info = catalogInfo ?? getSymbolInfo(provUpper);
        const priceChange = Number(raw.priceChange);
        const priceChangePercent = Number(raw.priceChangePercent);
        const highPrice = Number(raw.highPrice);
        const lowPrice = Number(raw.lowPrice);
        const volume = Number(raw.volume);

        items.push({
          symbol: info.symbol,
          providerSymbol: provUpper,
          baseAsset: info.baseAsset,
          quoteAsset: info.quoteAsset,
          market: 'spot',
          price,
          priceChange: Number.isFinite(priceChange) ? priceChange : 0,
          priceChangePercent: Number.isFinite(priceChangePercent) ? priceChangePercent : 0,
          highPrice: Number.isFinite(highPrice) ? highPrice : price,
          lowPrice: Number.isFinite(lowPrice) ? lowPrice : price,
          volume: Number.isFinite(volume) ? volume : 0,
          quoteVolume,
        });
      }

      const updatedAt = Date.now();
      screenerCache.spot = { ts: updatedAt, items };
      return { market: 'spot', items, updatedAt };
    }

    // Binance USD-M Futures Perpetual
    const catalogReady = loadedFapi && cachedFapiSymbols && cachedFapiSymbols.length > 0;
    const catalogPromise = catalogReady ? Promise.resolve() : fetchExchangeSymbols().catch(() => {});
    const tickerPromise =
      !force && fapiAllCache.map.size > 0 && Date.now() - fapiAllCache.ts < SCREENER_CACHE_TTL_MS
        ? Promise.resolve(Array.from(fapiAllCache.map.values()))
        : fetchJsonWithFallback<Binance24hRaw[]>(
            FAPI_REST_BASES,
            '/fapi/v1/ticker/24hr',
            12000,
            'fapi'
          ).then((all) => {
            fapiAllCache.map = new Map(all.map((x) => [x.symbol.toUpperCase(), x]));
            fapiAllCache.ts = Date.now();
            return all;
          });

    const [, rawList] = await Promise.all([catalogPromise, tickerPromise]);

    const fapiLookup = new Map<string, SymbolInfo>();
    if (cachedFapiSymbols && cachedFapiSymbols.length > 0) {
      for (const info of cachedFapiSymbols) {
        if (info.contractType === 'PERPETUAL') {
          fapiLookup.set(info.providerSymbol.toUpperCase(), info);
        }
      }
    }

    const items: BinanceScreenerItem[] = [];
    for (const raw of rawList) {
      if (!raw || !raw.symbol) continue;
      const provUpper = raw.symbol.toUpperCase();
      if (fapiLookup.size > 0) {
        if (!fapiLookup.has(provUpper)) continue;
      } else if (/_\d{6}$/.test(provUpper)) {
        continue;
      }

      const price = Number(raw.lastPrice);
      const quoteVolume = Number(raw.quoteVolume);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quoteVolume) || quoteVolume <= 0) {
        continue;
      }

      const catalogInfo = fapiLookup.get(provUpper);
      const canonical = catalogInfo?.symbol ?? `${provUpper}.P`;
      const info = catalogInfo ?? getSymbolInfo(canonical);
      const priceChange = Number(raw.priceChange);
      const priceChangePercent = Number(raw.priceChangePercent);
      const highPrice = Number(raw.highPrice);
      const lowPrice = Number(raw.lowPrice);
      const volume = Number(raw.volume);

      items.push({
        symbol: canonical,
        providerSymbol: provUpper,
        baseAsset: info.baseAsset,
        quoteAsset: info.quoteAsset,
        market: 'futures',
        price,
        priceChange: Number.isFinite(priceChange) ? priceChange : 0,
        priceChangePercent: Number.isFinite(priceChangePercent) ? priceChangePercent : 0,
        highPrice: Number.isFinite(highPrice) ? highPrice : price,
        lowPrice: Number.isFinite(lowPrice) ? lowPrice : price,
        volume: Number.isFinite(volume) ? volume : 0,
        quoteVolume,
      });
    }

    const updatedAt = Date.now();
    screenerCache.futures = { ts: updatedAt, items };
    return { market: 'futures', items, updatedAt };
  })().finally(() => {
    delete screenerInflight[market];
  });

  screenerInflight[market] = task;
  return task;
}

// ---------- WebSocket & Polling Realtime Managers ----------
type KlineCallback = (candle: Candle, isClosed: boolean, isDemo?: boolean) => void;

interface KlineSubEntry {
  info: SymbolInfo;
  interval: Interval;
  ws: WebSocket | null;
  callbacks: Set<KlineCallback>;
  retries: number;
  baseIdx: number;
  reconnectTimer: number | null;
  pollTimer: number | null;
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
  private onlineListenerAttached = false;

  private handleOnline = () => {
    this.subs.forEach((entry) => {
      if (entry.closedByUs) return;
      const src = entry.info.source;
      if (src !== 'binance_spot' && src !== 'binance_fapi' && src !== 'binance_dapi') return;
      const notOpen = !entry.ws || entry.ws.readyState !== WebSocket.OPEN;
      if (!notOpen && entry.reconnectTimer === null) return;
      if (entry.reconnectTimer) {
        window.clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      entry.retries = 0;
      safeCloseWs(entry.ws);
      entry.ws = null;
      this.connectBinance(entry.info, entry.interval, entry);
    });
  };

  private ensureOnlineListener() {
    if (this.onlineListenerAttached || typeof window === 'undefined') return;
    window.addEventListener('online', this.handleOnline);
    this.onlineListenerAttached = true;
  }

  subscribe(symbol: string, interval: Interval, cb: KlineCallback): () => void {
    const info = getSymbolInfo(symbol);
    const key = `${info.source}:${info.symbol.toLowerCase()}@kline_${interval}`;
    let entry = this.subs.get(key);
    if (!entry) {
      entry = {
        info,
        interval,
        ws: null,
        callbacks: new Set(),
        retries: 0,
        baseIdx: 0,
        reconnectTimer: null,
        pollTimer: null,
        demoTimer: null,
        closedByUs: false,
      };
      this.subs.set(key, entry);
      const isBinance =
        info.source === 'binance_spot' ||
        info.source === 'binance_fapi' ||
        info.source === 'binance_dapi';

      if (isBinance) {
        this.ensureOnlineListener();
        this.connectBinance(info, interval, entry);
      } else if (info.source === 'twelvedata_fxcm') {
        this.startFxcmLivePoll(info, interval, entry);
      } else if (info.source === 'mt5') {
        if (isMt5BridgeEnabled()) {
          void this.startWithMt5OrFallback(info, interval, entry);
        } else {
          this.startDemoTicks(info.symbol, interval, entry);
        }
      } else if (isMt5BridgeEnabled()) {
        void this.startWithMt5OrFallback(info, interval, entry);
      } else if (info.source === 'yahoo') {
        this.startYahooPoll(info, interval, entry);
      } else {
        this.startDemoTicks(info.symbol, interval, entry);
      }
    }
    entry.callbacks.add(cb);

    return () => {
      const cur = this.subs.get(key);
      if (!cur) return;
      cur.callbacks.delete(cb);
      if (cur.callbacks.size === 0) {
        cur.closedByUs = true;
        if (cur.reconnectTimer) window.clearTimeout(cur.reconnectTimer);
        if (cur.pollTimer) window.clearInterval(cur.pollTimer);
        if (cur.demoTimer) window.clearInterval(cur.demoTimer);
        safeCloseWs(cur.ws);
        this.subs.delete(key);
      }
    };
  }

  private startFallbackNonBinance(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    if (entry.closedByUs || entry.pollTimer || entry.demoTimer) return;
    if (info.source === 'mt5') {
      // Strictly never fall back to FXCM or Yahoo for MT5 symbols
      this.startDemoTicks(info.symbol, interval, entry);
    } else if (info.source === 'twelvedata_fxcm') {
      this.startFxcmLivePoll(info, interval, entry);
    } else if (info.source === 'yahoo') {
      this.startYahooPoll(info, interval, entry);
    } else {
      this.startDemoTicks(info.symbol, interval, entry);
    }
  }

  private async startWithMt5OrFallback(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    await ensureMt5CatalogLoaded();
    if (entry.closedByUs) return;
    const mt5Sym = resolveMt5SymbolForInfo(info);
    if (mt5Sym) {
      this.connectMt5(info, interval, entry);
    } else {
      this.startFallbackNonBinance(info, interval, entry);
    }
  }

  private connectMt5(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    if (entry.closedByUs) return;
    const proto = getWsProtocol();
    const host = typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
    const url = `${proto}//${host}${MT5_BASE}/ws/kline?symbol=${encodeURIComponent(info.symbol)}&interval=${encodeURIComponent(interval)}`;

    try {
      const ws = new WebSocket(url);
      entry.ws = ws;

      ws.onopen = () => {
        if (entry.closedByUs || entry.ws !== ws) return;
        entry.retries = 0;
        if (entry.pollTimer) {
          window.clearInterval(entry.pollTimer);
          entry.pollTimer = null;
        }
        if (entry.demoTimer) {
          window.clearInterval(entry.demoTimer);
          entry.demoTimer = null;
        }
      };

      ws.onmessage = (event) => {
        if (entry.closedByUs || entry.ws !== ws) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            candle?: Candle;
            isClosed?: boolean;
          };
          if (!msg?.candle || !Number.isFinite(msg.candle.close)) return;
          const candle: Candle = {
            time: Number(msg.candle.time),
            open: Number(msg.candle.open),
            high: Number(msg.candle.high),
            low: Number(msg.candle.low),
            close: Number(msg.candle.close),
            volume: Number(msg.candle.volume ?? 0),
          };
          lastDemoPriceMap.set(info.symbol, candle.close);
          updateCachedKlineBar(info.symbol, interval, candle, Boolean(msg.isClosed), 'MT5');
          entry.callbacks.forEach((cb) => cb(candle, Boolean(msg.isClosed), false));
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        if (entry.ws !== ws) return;
        ws.close();
      };

      ws.onclose = () => {
        if (entry.closedByUs || entry.ws !== ws) return;
        entry.ws = null;
        entry.retries += 1;
        if (entry.retries >= 2) {
          this.startFallbackNonBinance(info, interval, entry);
        }
        if (!isMt5BridgeEnabled()) return;
        const delay = Math.min(15000, 1500 * Math.pow(1.6, entry.retries));
        entry.reconnectTimer = window.setTimeout(() => {
          entry.reconnectTimer = null;
          this.connectMt5(info, interval, entry);
        }, delay);
      };
    } catch {
      this.startFallbackNonBinance(info, interval, entry);
    }
  }

  private startFxcmLivePoll(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    const step = INTERVAL_SECONDS[interval];
    const cacheKey = `${info.symbol}:${interval}`;
    const fxcmKey = (info.fxcmSymbol ?? info.symbol).toUpperCase();

    const poll = async () => {
      if (entry.closedByUs || (typeof document !== 'undefined' && document.hidden)) return;
      const rates = await fetchFxcmRatesMap();
      const rate = rates.get(fxcmKey);
      if (!rate || entry.closedByUs) return;

      const price = rate.mid;
      const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
      const prev = latestTdCandleMap.get(cacheKey);
      let nextBar: Candle;

      if (!prev || nowBucket > prev.time) {
        const openPrice = prev ? prev.close : price;
        nextBar = {
          time: nowBucket,
          open: openPrice,
          high: Math.max(openPrice, price),
          low: Math.min(openPrice, price),
          close: price,
          volume: 0,
        };
      } else {
        nextBar = {
          time: prev.time,
          open: prev.open,
          high: Math.max(prev.high, price),
          low: Math.min(prev.low, price),
          close: price,
          volume: prev.volume,
        };
      }

      latestTdCandleMap.set(cacheKey, nextBar);
      const cached = tdCandleCache.get(cacheKey);
      if (cached && cached.candles.length > 0) {
        const lastIdx = cached.candles.length - 1;
        if (cached.candles[lastIdx].time === nextBar.time) {
          cached.candles[lastIdx] = nextBar;
        } else if (nextBar.time > cached.candles[lastIdx].time) {
          cached.candles.push(nextBar);
        }
      }

      lastDemoPriceMap.set(info.symbol, price);
      updateCachedKlineBar(info.symbol, interval, nextBar, false, info.exchange);
      entry.callbacks.forEach((cb) => cb(nextBar, false));
    };

    entry.pollTimer = window.setInterval(() => {
      void poll();
    }, 3000);
  }

  private startYahooPoll(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    const cfg = YAHOO_INTERVAL_CONFIG[interval];
    const pollRange =
      cfg.native === '1d' || cfg.native === '1wk' || cfg.native === '1mo'
        ? cfg.range
        : cfg.aggSeconds > 0
        ? '5d'
        : '1d';

    const poll = async () => {
      if (entry.closedByUs || (typeof document !== 'undefined' && document.hidden)) return;
      try {
        const data = await fetchYahooJson<YahooChartResponse>(
          `/v8/finance/chart/${encodeURIComponent(info.providerSymbol)}?interval=${cfg.native}&range=${pollRange}&includePrePost=false`,
          7000
        );
        const bars = parseYahooCandles(data, cfg.aggSeconds);
        const latest = bars[bars.length - 1];
        if (!latest || entry.closedByUs) return;
        lastDemoPriceMap.set(info.symbol, latest.close);
        updateCachedKlineBar(info.symbol, interval, latest, false, info.exchange);
        entry.callbacks.forEach((cb) => cb(latest, false));
      } catch {
        // Silent retry on next interval tick
      }
    };

    entry.pollTimer = window.setInterval(() => {
      void poll();
    }, 5000);
  }

  private startBinanceRestPoll(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    if (entry.closedByUs || entry.pollTimer) return;
    const rateSource: BinanceRateLimitSource =
      info.source === 'binance_fapi'
        ? 'fapi'
        : info.source === 'binance_dapi'
        ? 'dapi'
        : 'spot';
    let inflight = false;

    const poll = async () => {
      if (entry.closedByUs || inflight) return;
      if (entry.ws && entry.ws.readyState === WebSocket.OPEN) {
        if (entry.pollTimer) {
          window.clearInterval(entry.pollTimer);
          entry.pollTimer = null;
        }
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      if (getBinanceRateLimitInfo(rateSource)) return;

      inflight = true;
      let res: FetchKlinesResult;
      try {
        res = await fetchKlinesNetwork(info.symbol, interval, 2);
      } catch {
        return;
      } finally {
        inflight = false;
      }

      if (entry.closedByUs || res.isDemo || res.candles.length === 0) return;
      if (entry.ws && entry.ws.readyState === WebSocket.OPEN) {
        if (entry.pollTimer) {
          window.clearInterval(entry.pollTimer);
          entry.pollTimer = null;
        }
        return;
      }

      for (let i = 0; i < res.candles.length; i += 1) {
        const bar = res.candles[i];
        const isClosed = i < res.candles.length - 1;
        lastDemoPriceMap.set(info.symbol, bar.close);
        if (
          interval === '1d' &&
          !isClosed &&
          getUtcDayStartMs(bar.time * 1000) === getUtcDayStartMs()
        ) {
          recordBinanceDailyRef(
            info.source as BinanceSource,
            info.providerSymbol,
            bar.time * 1000,
            bar.open,
            bar.high,
            bar.low
          );
        }
        updateCachedKlineBar(info.symbol, interval, bar, isClosed, info.exchange);
        entry.callbacks.forEach((cb) => cb(bar, isClosed, false));
      }
    };

    void poll();
    entry.pollTimer = window.setInterval(() => {
      void poll();
    }, 3500);
  }

  private connectBinance(info: SymbolInfo, interval: Interval, entry: KlineSubEntry) {
    if (entry.closedByUs) return;
    if (entry.reconnectTimer) {
      window.clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    if (entry.ws) {
      safeCloseWs(entry.ws);
      entry.ws = null;
    }
    const bases =
      info.source === 'binance_fapi'
        ? FAPI_WS_BASES
        : info.source === 'binance_dapi'
        ? DAPI_WS_BASES
        : SPOT_WS_BASES;
    const base = bases[entry.baseIdx % bases.length];
    const stream = `${info.providerSymbol.toLowerCase()}@kline_${interval}`;

    try {
      const ws = new WebSocket(`${base}/${stream}`);
      entry.ws = ws;

      ws.onopen = () => {
        if (entry.closedByUs || entry.ws !== ws) return;
        entry.retries = 0;
        if (entry.pollTimer) {
          window.clearInterval(entry.pollTimer);
          entry.pollTimer = null;
        }
        if (entry.demoTimer) {
          window.clearInterval(entry.demoTimer);
          entry.demoTimer = null;
        }
      };

      ws.onmessage = (event) => {
        if (entry.closedByUs || entry.ws !== ws) return;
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
          lastDemoPriceMap.set(info.symbol, candle.close);
          if (
            interval === '1d' &&
            (info.source === 'binance_spot' ||
              info.source === 'binance_fapi' ||
              info.source === 'binance_dapi')
          ) {
            recordBinanceDailyRef(
              info.source,
              info.providerSymbol,
              k.t,
              candle.open,
              candle.high,
              candle.low
            );
          }
          updateCachedKlineBar(info.symbol, interval, candle, k.x, info.exchange);
          entry.callbacks.forEach((cb) => cb(candle, k.x, false));
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        if (entry.ws !== ws) return;
        ws.close();
      };

      ws.onclose = () => {
        if (entry.closedByUs || entry.ws !== ws) return;
        entry.ws = null;
        entry.retries += 1;
        entry.baseIdx += 1;
        if (!entry.pollTimer) {
          this.startBinanceRestPoll(info, interval, entry);
        }
        const delay = Math.min(15000, 1000 * Math.pow(1.6, entry.retries));
        if (entry.reconnectTimer) {
          window.clearTimeout(entry.reconnectTimer);
        }
        entry.reconnectTimer = window.setTimeout(() => {
          entry.reconnectTimer = null;
          this.connectBinance(info, interval, entry);
        }, delay);
      };
    } catch {
      if (!entry.pollTimer) {
        this.startBinanceRestPoll(info, interval, entry);
      }
      if (!entry.reconnectTimer) {
        entry.reconnectTimer = window.setTimeout(() => {
          entry.reconnectTimer = null;
          this.connectBinance(info, interval, entry);
        }, 15000);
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
      entry.callbacks.forEach((cb) => cb(candle, false, true));
    }, 1500);
  }
}

export const klineWS = new KlineWebSocketManager();

type TickerCallback = (updates: Partial<TickerData>[]) => void;

interface WsStreamState {
  ws: WebSocket | null;
  baseIdx: number;
  retries: number;
  reconnectTimer: number | null;
  watchdogTimer: number | null;
  lastMessageAt: number;
}

class TickerWebSocketManager {
  private cb: TickerCallback | null = null;
  private closed = true;
  private listenersAttached = false;
  private pendingUpdates = new Map<string, Partial<TickerData>>();
  private flushTimer: number | null = null;

  private enqueueUpdates(updates: Partial<TickerData>[]) {
    if (this.closed || !this.cb || updates.length === 0) return;
    for (let i = 0; i < updates.length; i += 1) {
      const u = updates[i];
      if (!u.symbol) continue;
      this.pendingUpdates.set(u.symbol, u);
    }
    if (this.flushTimer === null) {
      this.flushTimer = window.setTimeout(() => {
        this.flushPendingUpdates();
      }, 150);
    }
  }

  private flushPendingUpdates() {
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.closed || !this.cb || this.pendingUpdates.size === 0) {
      this.pendingUpdates.clear();
      return;
    }
    const batch = Array.from(this.pendingUpdates.values());
    this.pendingUpdates.clear();
    this.cb(batch);
  }

  private lastSubscribedSymbols: string[] = [];
  private spotSymbols = new Set<string>();
  private fapiProviderToCanonicals = new Map<string, string[]>();
  private dapiSymbols = new Set<string>();
  private mt5Symbols = new Map<string, string>();
  private mt5WsSymbolsKey = '';
  private mt5FallbackPollInfos = new Map<string, SymbolInfo>();
  private yahooInfos = new Map<string, SymbolInfo>();
  private fxcmInfos = new Map<string, SymbolInfo>();

  private spotState: WsStreamState = {
    ws: null,
    baseIdx: 0,
    retries: 0,
    reconnectTimer: null,
    watchdogTimer: null,
    lastMessageAt: 0,
  };
  private fapiState: WsStreamState = {
    ws: null,
    baseIdx: 0,
    retries: 0,
    reconnectTimer: null,
    watchdogTimer: null,
    lastMessageAt: 0,
  };
  private dapiState: WsStreamState = {
    ws: null,
    baseIdx: 0,
    retries: 0,
    reconnectTimer: null,
    watchdogTimer: null,
    lastMessageAt: 0,
  };
  private mt5State: WsStreamState = {
    ws: null,
    baseIdx: 0,
    retries: 0,
    reconnectTimer: null,
    watchdogTimer: null,
    lastMessageAt: 0,
  };
  private mt5PollTimer: number | null = null;
  private yahooPollTimer: number | null = null;
  private fxcmPollTimer: number | null = null;

  private handleOnline = () => {
    this.recoverStaleStreams(true);
  };

  private handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && !document.hidden) {
      this.recoverStaleStreams(false);
    }
  };

  private attachListeners() {
    this.detachListeners();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.listenersAttached = true;
  }

  private detachListeners() {
    if (!this.listenersAttached) return;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.listenersAttached = false;
  }

  private isSpotNeeded(): boolean {
    return (
      this.spotSymbols.size > 0 ||
      (this.fapiProviderToCanonicals.size === 0 &&
        this.dapiSymbols.size === 0 &&
        this.mt5Symbols.size === 0 &&
        this.yahooInfos.size === 0 &&
        this.fxcmInfos.size === 0)
    );
  }

  private recoverStaleStreams(forceDisconnected: boolean) {
    if (this.closed) return;
    const now = Date.now();
    const checks: { state: WsStreamState; needed: boolean }[] = [
      { state: this.spotState, needed: this.isSpotNeeded() },
      { state: this.fapiState, needed: this.fapiProviderToCanonicals.size > 0 },
      { state: this.dapiState, needed: this.dapiSymbols.size > 0 },
      { state: this.mt5State, needed: this.mt5Symbols.size > 0 },
    ];
    for (const { state, needed } of checks) {
      if (!needed) continue;
      const isStale =
        state.ws !== null && state.lastMessageAt > 0 && now - state.lastMessageAt > 15_000;
      const isDisconnected = !state.ws || state.ws.readyState !== WebSocket.OPEN;
      if (state.reconnectTimer !== null || (forceDisconnected && isDisconnected) || isStale) {
        state.retries = 0;
        this.closeState(state);
      }
    }
    this.syncStreams();
  }

  start(cb: TickerCallback) {
    this.cb = cb;
    this.closed = false;
    this.attachListeners();
    this.syncStreams();
  }

  refreshMt5Routing() {
    if (this.lastSubscribedSymbols.length > 0) {
      this.setSubscribedSymbols(this.lastSubscribedSymbols);
    }
  }

  setSubscribedSymbols(symbols: string[]) {
    this.lastSubscribedSymbols = Array.from(new Set(symbols.map((s) => s.toUpperCase())));
    const nextSpot = new Set<string>();
    const nextFapi = new Map<string, string[]>();
    const nextDapi = new Set<string>();
    const nextMt5 = new Map<string, string>();
    const nextMt5Infos = new Map<string, SymbolInfo>();
    const nextYahoo = new Map<string, SymbolInfo>();
    const nextFxcm = new Map<string, SymbolInfo>();

    for (const sym of this.lastSubscribedSymbols) {
      const info = getSymbolInfo(sym);
      if (info.source === 'binance_spot') {
        nextSpot.add(info.providerSymbol.toUpperCase());
      } else if (info.source === 'binance_fapi') {
        const prov = info.providerSymbol.toUpperCase();
        const arr = nextFapi.get(prov) ?? [];
        if (!arr.includes(info.symbol)) arr.push(info.symbol);
        nextFapi.set(prov, arr);
      } else if (info.source === 'binance_dapi') {
        nextDapi.add(info.providerSymbol.toUpperCase());
      } else if (info.source === 'twelvedata_fxcm') {
        nextFxcm.set(info.symbol, info);
      } else {
        const mt5Sym = resolveMt5SymbolForInfo(info);
        if (mt5Sym) {
          nextMt5.set(info.symbol, mt5Sym);
          nextMt5Infos.set(info.symbol, info);
        } else if (info.source === 'yahoo') {
          nextYahoo.set(info.symbol, info);
        }
      }
    }

    const nextMt5Key = Array.from(nextMt5.keys()).sort().join(',');
    const mt5Changed = nextMt5Key !== this.mt5WsSymbolsKey;

    this.spotSymbols = nextSpot;
    this.fapiProviderToCanonicals = nextFapi;
    this.dapiSymbols = nextDapi;
    this.mt5Symbols = nextMt5;
    this.mt5FallbackPollInfos = nextMt5Infos;
    this.yahooInfos = nextYahoo;
    this.fxcmInfos = nextFxcm;

    if (mt5Changed) {
      this.mt5WsSymbolsKey = nextMt5Key;
      this.closeState(this.mt5State);
    }

    if (!this.closed) {
      this.syncStreams();
    }
  }

  stop() {
    this.closed = true;
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.pendingUpdates.clear();
    this.detachListeners();
    this.closeState(this.spotState);
    this.closeState(this.fapiState);
    this.closeState(this.dapiState);
    this.closeState(this.mt5State);
    if (this.mt5PollTimer) {
      window.clearInterval(this.mt5PollTimer);
      this.mt5PollTimer = null;
    }
    if (this.yahooPollTimer) {
      window.clearInterval(this.yahooPollTimer);
      this.yahooPollTimer = null;
    }
    if (this.fxcmPollTimer) {
      window.clearInterval(this.fxcmPollTimer);
      this.fxcmPollTimer = null;
    }
  }

  private closeState(state: WsStreamState) {
    if (state.reconnectTimer) {
      window.clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }
    if (state.watchdogTimer) {
      window.clearInterval(state.watchdogTimer);
      state.watchdogTimer = null;
    }
    state.lastMessageAt = 0;
    safeCloseWs(state.ws);
    state.ws = null;
  }

  private syncStreams() {
    if (this.closed) return;

    // Spot stream: keep open if subscribed or no symbols configured yet
    if (this.isSpotNeeded()) {
      if (!this.spotState.ws && !this.spotState.reconnectTimer) {
        this.connectMiniTicker('spot', SPOT_WS_BASES, this.spotState);
      }
    } else {
      this.closeState(this.spotState);
    }

    // FAPI stream: lazy open only when Futures USD-M symbols are subscribed
    if (this.fapiProviderToCanonicals.size > 0) {
      if (!this.fapiState.ws && !this.fapiState.reconnectTimer) {
        this.connectMiniTicker('fapi', FAPI_WS_BASES, this.fapiState);
      }
    } else {
      this.closeState(this.fapiState);
    }

    // DAPI stream: lazy open only when Futures COIN-M symbols are subscribed
    if (this.dapiSymbols.size > 0) {
      if (!this.dapiState.ws && !this.dapiState.reconnectTimer) {
        this.connectMiniTicker('dapi', DAPI_WS_BASES, this.dapiState);
      }
    } else {
      this.closeState(this.dapiState);
    }

    // MT5 local ticker WebSocket: active only when MT5-routed symbols are subscribed
    if (this.mt5Symbols.size > 0) {
      if (!this.mt5State.ws && !this.mt5State.reconnectTimer) {
        this.connectMt5Tickers();
      }
    } else {
      this.closeState(this.mt5State);
      if (this.mt5PollTimer) {
        window.clearInterval(this.mt5PollTimer);
        this.mt5PollTimer = null;
      }
    }

    // Yahoo polling timer: active only when Yahoo symbols are subscribed
    if (this.yahooInfos.size > 0) {
      if (!this.yahooPollTimer) {
        this.yahooPollTimer = window.setInterval(() => {
          void this.pollYahooTickers();
        }, 15000);
      }
    } else if (this.yahooPollTimer) {
      window.clearInterval(this.yahooPollTimer);
      this.yahooPollTimer = null;
    }

    // FXCM + Twelve Data polling timer: active only when twelvedata_fxcm symbols are subscribed
    if (this.fxcmInfos.size > 0) {
      if (!this.fxcmPollTimer) {
        this.fxcmPollTimer = window.setInterval(() => {
          void this.pollFxcmTickers();
        }, 3000);
      }
    } else if (this.fxcmPollTimer) {
      window.clearInterval(this.fxcmPollTimer);
      this.fxcmPollTimer = null;
    }
  }

  private connectMt5Tickers() {
    if (this.closed || this.mt5Symbols.size === 0) return;
    const state = this.mt5State;
    if (state.watchdogTimer) {
      window.clearInterval(state.watchdogTimer);
      state.watchdogTimer = null;
    }
    const list = Array.from(this.mt5Symbols.keys());
    const proto = getWsProtocol();
    const host = typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
    const url = `${proto}//${host}${MT5_BASE}/ws/tickers?symbols=${encodeURIComponent(list.join(','))}`;

    try {
      const ws = new WebSocket(url);
      state.ws = ws;

      ws.onopen = () => {
        state.retries = 0;
        state.lastMessageAt = Date.now();
        if (this.mt5PollTimer) {
          window.clearInterval(this.mt5PollTimer);
          this.mt5PollTimer = null;
        }
        state.watchdogTimer = window.setInterval(() => {
          if (this.closed || state.ws !== ws) {
            if (state.watchdogTimer) {
              window.clearInterval(state.watchdogTimer);
              state.watchdogTimer = null;
            }
            return;
          }
          if (typeof document !== 'undefined' && document.hidden) return;
          if (Date.now() - state.lastMessageAt > 30_000) {
            ws.close();
          }
        }, 10000);
      };

      ws.onmessage = (event) => {
        state.lastMessageAt = Date.now();
        if (!this.cb) return;
        try {
          const msg = JSON.parse(event.data as string) as { updates?: Partial<TickerData>[] };
          if (Array.isArray(msg?.updates) && msg.updates.length > 0) {
            for (const u of msg.updates) {
              if (u.symbol && typeof u.price === 'number') {
                lastDemoPriceMap.set(u.symbol, u.price);
              }
            }
            this.enqueueUpdates(msg.updates);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => ws.close();

      ws.onclose = () => {
        if (state.watchdogTimer) {
          window.clearInterval(state.watchdogTimer);
          state.watchdogTimer = null;
        }
        state.ws = null;
        if (this.closed || this.mt5Symbols.size === 0) return;
        state.retries += 1;
        if (state.retries >= 2 && !this.mt5PollTimer) {
          this.mt5PollTimer = window.setInterval(() => {
            void this.pollMt5FallbackTickers();
          }, 3000);
        }
        const delay = Math.min(15000, 1500 * Math.pow(1.5, state.retries));
        state.reconnectTimer = window.setTimeout(() => {
          state.reconnectTimer = null;
          this.connectMt5Tickers();
        }, delay);
      };
    } catch {
      state.ws = null;
      if (!this.mt5PollTimer) {
        this.mt5PollTimer = window.setInterval(() => {
          void this.pollMt5FallbackTickers();
        }, 3000);
      }
    }
  }

  private async pollMt5FallbackTickers() {
    if (this.closed || !this.cb || this.mt5FallbackPollInfos.size === 0) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const infos = Array.from(this.mt5FallbackPollInfos.values());
    const mt5Hits = await fetchMt5TickersBatch(infos);
    if (mt5Hits.length > 0 && !this.closed && this.cb) {
      this.cb(mt5Hits);
      return;
    }
    // If MT5 is completely offline, fall back to FXCM/Yahoo for non-MT5-only symbols
    const fxcmFallback = infos.filter((i) => i.source === 'twelvedata_fxcm');
    const yahooFallback = infos.filter((i) => i.source === 'yahoo');
    const [fx, yh] = await Promise.all([
      fetchTwelveDataFxcmTickersBatch(fxcmFallback),
      fetchYahooTickersBatch(yahooFallback),
    ]);
    const merged = [...fx, ...yh];
    if (merged.length > 0 && !this.closed && this.cb) {
      this.cb(merged);
    }
  }

  private async pollFxcmTickers() {
    if (this.closed || !this.cb || this.fxcmInfos.size === 0) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const infos = Array.from(this.fxcmInfos.values());
    const tickers = await fetchTwelveDataFxcmTickersBatch(infos);
    if (tickers.length > 0 && !this.closed && this.cb) {
      this.cb(tickers);
    }
  }

  private async pollYahooTickers() {
    if (this.closed || !this.cb || this.yahooInfos.size === 0) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const infos = Array.from(this.yahooInfos.values());
    const tickers = await fetchYahooTickersBatch(infos);
    if (tickers.length > 0 && !this.closed && this.cb) {
      this.cb(tickers);
    }
  }

  private connectMiniTicker(
    kind: 'spot' | 'fapi' | 'dapi',
    bases: string[],
    state: WsStreamState
  ) {
    if (this.closed) return;
    if (state.watchdogTimer) {
      window.clearInterval(state.watchdogTimer);
      state.watchdogTimer = null;
    }
    const base = bases[state.baseIdx % bases.length];
    try {
      const ws = new WebSocket(`${base}/!miniTicker@arr`);
      state.ws = ws;

      ws.onopen = () => {
        state.retries = 0;
        state.lastMessageAt = Date.now();
        if (state.watchdogTimer) {
          window.clearInterval(state.watchdogTimer);
        }
        state.watchdogTimer = window.setInterval(() => {
          if (this.closed || state.ws !== ws) {
            if (state.watchdogTimer) {
              window.clearInterval(state.watchdogTimer);
              state.watchdogTimer = null;
            }
            return;
          }
          if (typeof document !== 'undefined' && document.hidden) return;
          if (Date.now() - state.lastMessageAt > 15_000) {
            ws.close();
          }
        }, 5000);
      };

      ws.onmessage = (event) => {
        state.lastMessageAt = Date.now();
        if (!this.cb) return;
        if (kind === 'spot' && this.spotSymbols.size === 0) return;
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
          const source: BinanceSource =
            kind === 'spot'
              ? 'binance_spot'
              : kind === 'fapi'
              ? 'binance_fapi'
              : 'binance_dapi';
          const todayStart = getUtcDayStartMs();
          const updates: Partial<TickerData>[] = [];
          for (const item of arr) {
            const symUpper = item.s.toUpperCase();
            let targetSymbols: string[] | null = null;
            if (kind === 'spot') {
              if (this.spotSymbols.size > 0 && !this.spotSymbols.has(symUpper)) continue;
              targetSymbols = [symUpper];
            } else if (kind === 'fapi') {
              const canonicals = this.fapiProviderToCanonicals.get(symUpper);
              if (!canonicals || canonicals.length === 0) continue;
              targetSymbols = canonicals;
            } else {
              if (!this.dapiSymbols.has(symUpper)) continue;
              targetSymbols = [symUpper];
            }

            const close = Number(item.c);
            const open = Number(item.o);
            const cachedRef = binanceDailyRefCache.get(getBinanceDailyKey(source, symUpper));
            if (!cachedRef || cachedRef.dayStartMs !== todayStart) {
              void fetchSingleBinanceDailyRef(source, symUpper);
            }
            const fallbackChange = close - open;
            const fallbackPct = open > 0 ? (fallbackChange / open) * 100 : 0;
            const daily = applyBinanceDailyRef(
              source,
              symUpper,
              close,
              fallbackChange,
              fallbackPct,
              Number(item.h),
              Number(item.l)
            );
            const vol = Number(item.v);
            const qVol = Number(item.q);

            for (const sym of targetSymbols) {
              updates.push({
                symbol: sym,
                price: close,
                priceChange: daily.priceChange,
                priceChangePercent: daily.priceChangePercent,
                highPrice: daily.highPrice,
                lowPrice: daily.lowPrice,
                volume: vol,
                quoteVolume: qVol,
              });
            }
          }
          if (updates.length > 0) this.enqueueUpdates(updates);
        } catch {
          // ignore
        }
      };

      ws.onerror = () => ws.close();

      ws.onclose = () => {
        if (state.watchdogTimer) {
          window.clearInterval(state.watchdogTimer);
          state.watchdogTimer = null;
        }
        state.ws = null;
        if (this.closed) return;
        const stillNeeded =
          kind === 'spot'
            ? this.spotSymbols.size > 0
            : kind === 'fapi'
            ? this.fapiProviderToCanonicals.size > 0
            : this.dapiSymbols.size > 0;
        if (!stillNeeded) return;
        state.retries += 1;
        state.baseIdx += 1;
        const delay = Math.min(15000, 1500 * Math.pow(1.5, state.retries));
        state.reconnectTimer = window.setTimeout(() => {
          state.reconnectTimer = null;
          this.connectMiniTicker(kind, bases, state);
        }, delay);
      };
    } catch {
      state.ws = null;
    }
  }
}

export const tickerWS = new TickerWebSocketManager();
