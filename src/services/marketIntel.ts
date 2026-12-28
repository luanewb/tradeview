import type { SymbolInfo } from '../types/trading';

export interface CoinIntelInfo {
  query: string;
  baseAsset: string;
  name: string;
  image: string | null;
  price: number | null;
  change24hPct: number | null;
  marketCap: number | null;
  fdv: number | null;
  marketCapRank: number | null;
  circulatingSupply: number | null;
  spotVolume24h: number | null;
  futuresVolume24h: number | null;
  globalVolume24h: number | null;
  isOnBinanceSpot: boolean;
  isMonitoring: boolean;
  tags: string[];
  spotSymbol: string | null;
  futuresSymbol: string | null;
  source: string;
  updatedAt: number;
}

export interface MonitoringCoinItem {
  symbol: string;
  baseAsset: string;
  name: string;
  price: number | null;
  marketCap: number | null;
  circulatingSupply: number | null;
  spotVolume24h: number | null;
  tags: string[];
}

export interface MonitoringListResponse {
  updatedAt: number;
  count: number;
  coins: MonitoringCoinItem[];
}

export interface FtmoEventItem {
  id: string;
  currency: string;
  country: string;
  title: string;
  time: number; // Unix seconds
  actual: string | null;
  forecast: string | null;
  previous: string | null;
  unit: string;
  restrictedWindowStart: number; // time - 120
  restrictedWindowEnd: number; // time + 120
  source: 'tradingview' | 'forexfactory';
}

export const FTMO_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'JPY', 'CHF'] as const;
const FTMO_CURRENCY_SET = new Set<string>(FTMO_CURRENCIES);

const COIN_INFO_TTL_MS = 60_000;
const MONITORING_LIST_TTL_MS = 5 * 60_000;
const FTMO_EVENTS_TTL_MS = 10 * 60_000;

const coinInfoCache = new Map<string, { fetchedAt: number; data: CoinIntelInfo }>();
const coinInfoInflight = new Map<string, Promise<CoinIntelInfo>>();

let monitoringCache: { fetchedAt: number; data: MonitoringListResponse } | null = null;
let monitoringInflight: Promise<MonitoringListResponse> | null = null;

const ftmoEventsCache = new Map<string, { fetchedAt: number; events: FtmoEventItem[] }>();
const ftmoEventsInflight = new Map<string, Promise<FtmoEventItem[]>>();

export function extractCryptoBaseAsset(symbol: string): string {
  const cleaned = String(symbol || '')
    .trim()
    .toUpperCase()
    .replace(/\.(P|PERP|SPOT|FXCM|B|BINANCE)$/i, '')
    .replace(/(_PERP|-PERP)$/i, '')
    .replace(/[\/\-]/g, '')
    .replace(/[^A-Z0-9]/g, '');

  const quotes = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'USD', 'BTC', 'ETH'];
  let base = cleaned;
  for (const q of quotes) {
    if (cleaned.endsWith(q) && cleaned.length - q.length >= 2) {
      base = cleaned.slice(0, -q.length);
      break;
    }
  }
  const multMatch = base.match(/^(1000000|10000|1000|1M)([A-Z]{2,})$/);
  return multMatch ? multMatch[2] : base;
}

export async function fetchCoinIntel(symbol: string, force = false): Promise<CoinIntelInfo> {
  const key = String(symbol || '').trim().toUpperCase();
  if (!key) {
    throw new Error('Symbol is required');
  }

  const cached = coinInfoCache.get(key);
  if (!force && cached && Date.now() - cached.fetchedAt < COIN_INFO_TTL_MS) {
    return cached.data;
  }

  const inflight = !force ? coinInfoInflight.get(key) : null;
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const url = `/api/market-intel/coin-info?symbol=${encodeURIComponent(key)}${force ? '&force=1' : ''}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as CoinIntelInfo;
      coinInfoCache.set(key, { fetchedAt: Date.now(), data });
      return data;
    } finally {
      coinInfoInflight.delete(key);
    }
  })();

  coinInfoInflight.set(key, task);
  return task;
}

export async function fetchMonitoringList(force = false): Promise<MonitoringListResponse> {
  if (!force && monitoringCache && Date.now() - monitoringCache.fetchedAt < MONITORING_LIST_TTL_MS) {
    return monitoringCache.data;
  }
  if (!force && monitoringInflight) {
    return monitoringInflight;
  }

  const task = (async () => {
    try {
      const url = `/api/market-intel/monitoring-list${force ? '?force=1' : ''}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as MonitoringListResponse;
      monitoringCache = { fetchedAt: Date.now(), data };
      return data;
    } finally {
      monitoringInflight = null;
    }
  })();

  monitoringInflight = task;
  return task;
}

export function getFtmoCurrenciesForSymbol(symbol: string, symbolInfo?: SymbolInfo): string[] {
  const upper = String(symbol || '').trim().toUpperCase();
  const baseUpper = String(symbolInfo?.baseAsset || '').toUpperCase();
  const quoteUpper = String(symbolInfo?.quoteAsset || '').toUpperCase();

  // Gold / XAU instruments are bound to USD restricted events under FTMO rules
  if (baseUpper === 'XAU' || upper.startsWith('XAU') || upper === 'GC1!') {
    return ['USD'];
  }

  // Forex pairs
  const isForexCategory = symbolInfo?.category === 'forex';
  const stripped = upper.replace(/\.[A-Z0-9]+$/, '').replace(/[\/\-_]/g, '');
  const looksLikeFxPair = /^[A-Z]{6}$/.test(stripped) && (
    FTMO_CURRENCY_SET.has(stripped.slice(0, 3)) &&
    FTMO_CURRENCY_SET.has(stripped.slice(3, 6))
  );

  if (!isForexCategory && !looksLikeFxPair) {
    return [];
  }

  const candidates = isForexCategory && baseUpper && quoteUpper
    ? [baseUpper, quoteUpper]
    : [stripped.slice(0, 3), stripped.slice(3, 6)];

  const result: string[] = [];
  for (const c of candidates) {
    if (FTMO_CURRENCY_SET.has(c) && !result.includes(c)) {
      result.push(c);
    }
  }
  return result;
}

export async function fetchFtmoRestrictedEvents(
  currencies: string[],
  fromSec?: number,
  toSec?: number,
  force = false
): Promise<FtmoEventItem[]> {
  const normalized = [...new Set(currencies.map((c) => c.toUpperCase()).filter((c) => FTMO_CURRENCY_SET.has(c)))].sort();
  if (normalized.length === 0) return [];

  const curKey = normalized.join(',');
  const cacheKey = `${curKey}:${fromSec ? Math.floor(fromSec / 86400) : 'd'}:${toSec ? Math.floor(toSec / 86400) : 'd'}`;

  const cached = ftmoEventsCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAt < FTMO_EVENTS_TTL_MS) {
    return cached.events;
  }

  const inflight = !force ? ftmoEventsInflight.get(cacheKey) : null;
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const params = new URLSearchParams({ currencies: curKey });
      if (fromSec !== undefined && Number.isFinite(fromSec)) {
        params.set('from', String(Math.floor(fromSec)));
      }
      if (toSec !== undefined && Number.isFinite(toSec)) {
        params.set('to', String(Math.floor(toSec)));
      }
      const res = await fetch(`/api/market-intel/ftmo-events?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { events?: FtmoEventItem[] };
      const events = Array.isArray(data?.events) ? data.events : [];
      ftmoEventsCache.set(cacheKey, { fetchedAt: Date.now(), events });
      return events;
    } finally {
      ftmoEventsInflight.delete(cacheKey);
    }
  })();

  ftmoEventsInflight.set(cacheKey, task);
  return task;
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

export function formatCompactSupply(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
}
