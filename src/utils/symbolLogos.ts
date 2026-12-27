import type { MarketCategory, SymbolInfo } from '../types/trading';

export type SymbolLogoSpec =
  | { kind: 'single'; urls: string[]; pendingLookup?: boolean }
  | { kind: 'forex_pair'; baseUrls: string[]; quoteUrls: string[] };

const STORAGE_KEY = 'tradeview-tv-logoids-v2';
const MAX_PERSISTED_ENTRIES = 1500;
const MAX_CONCURRENT = 4;

const failedUrlSet = new Set<string>();
const loadedUrlDims = new Map<string, { w: number; h: number }>();

export function isLogoUrlFailed(url: string): boolean {
  return failedUrlSet.has(url);
}

export function markLogoUrlFailed(url: string): void {
  failedUrlSet.add(url);
}

export function getLogoUrlDims(url: string): { w: number; h: number } | undefined {
  return loadedUrlDims.get(url);
}

export function setLogoUrlDims(url: string, w: number, h: number): void {
  if (w > 0 && h > 0) {
    loadedUrlDims.set(url, { w, h });
  }
}

const CURRENCY_TO_COUNTRY: Record<string, string> = {
  USD: 'US',
  EUR: 'EU',
  GBP: 'GB',
  JPY: 'JP',
  CHF: 'CH',
  AUD: 'AU',
  CAD: 'CA',
  NZD: 'NZ',
  VND: 'VN',
  CNH: 'CN',
  CNY: 'CN',
  SGD: 'SG',
  HKD: 'HK',
  KRW: 'KR',
  THB: 'TH',
  MXN: 'MX',
  TRY: 'TR',
  ZAR: 'ZA',
  INR: 'IN',
  PLN: 'PL',
  SEK: 'SE',
  NOK: 'NO',
  BRL: 'BR',
  ARS: 'AR',
  IDR: 'ID',
  AED: 'AE',
  DKK: 'DK',
  CZK: 'CZ',
  HUF: 'HU',
  ILS: 'IL',
  MYR: 'MY',
  PHP: 'PH',
  RUB: 'RU',
  SAR: 'SA',
  TWD: 'TW',
  COP: 'CO',
  CLP: 'CL',
  PEN: 'PE',
  KZT: 'KZ',
};

const TV_CRYPTO_LOGOID_OVERRIDES: Record<string, string> = {
  ANT: 'anthropic',
  OPENAI: 'openai',
  SPCX: 'spacex',
  BTW: 'crypto/XTVCBTWBI',
  JUP: 'crypto/XTVCJUPI',
  RENDER: 'crypto/XTVCRNDR',
  S: 'crypto/XTVCSONI',
  M: 'crypto/XTVCMEMECORE',
  AI: 'crypto/XTVCAISL',
  BIO: 'crypto/XTVCBIOPR',
  RED: 'crypto/XTVCREDS',
  BANK: 'crypto/XTVCBANKLO',
  POL: 'crypto/XTVCPOLYG',
};

const VERIFIED_STANDARD_CRYPTO_BASES = new Set<string>([
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI',
  'PEPE', 'TON', 'DOT', 'TRX', 'LTC', 'BCH', 'UNI', 'NEAR', 'APT', 'ARB',
  'OP', 'FIL', 'ATOM', 'INJ', 'AAVE', 'FET', 'TIA', 'SEI', 'WIF', 'BONK',
  'FLOKI', 'HBAR', 'VET', 'ICP', 'ETC', 'ALGO', 'FTM', 'STX', 'RUNE', 'ONDO',
  'ENA', 'TAO', 'WLD', 'GRT', 'SAND', 'MANA', 'SHIB', 'MATIC', 'ZEC', 'XAUT',
  'USDT', 'USDC', 'FDUSD',
]);

const TV_STOCK_SLUGS: Record<string, string> = {
  AAPL: 'apple',
  MSFT: 'microsoft',
  NVDA: 'nvidia',
  AMZN: 'amazon',
  GOOGL: 'alphabet',
  GOOG: 'alphabet',
  META: 'meta-platforms',
  TSLA: 'tesla',
  AMD: 'advanced-micro-devices',
  MU: 'micron-technology',
  NFLX: 'netflix',
  INTC: 'intel',
  ORCL: 'oracle',
  AVGO: 'broadcom',
  TSM: 'taiwan-semiconductor',
  JPM: 'jpmorgan-chase',
  V: 'visa',
  MA: 'mastercard',
  WMT: 'walmart',
  COST: 'costco-wholesale',
  DIS: 'walt-disney',
  NKE: 'nike',
  SBUX: 'starbucks',
  MCD: 'mcdonalds',
  KO: 'coca-cola',
  PEP: 'pepsico',
  BA: 'boeing',
  COIN: 'coinbase',
  PLTR: 'palantir',
  PYPL: 'paypal',
  UBER: 'uber',
  ABNB: 'airbnb',
  SHOP: 'shopify',
  SPOT: 'spotify-technology',
  BABA: 'alibaba',
  ARM: 'arm',
  QCOM: 'qualcomm',
  ADBE: 'adobe',
  CRM: 'salesforce',
  CSCO: 'cisco',
  IBM: 'ibm',
  NET: 'cloudflare-inc',
  CRWD: 'crowdstrike',
  PANW: 'palo-alto-networks',
  SNOW: 'snowflake',
  DDOG: 'datadog',
  HOOD: 'robinhood',
  MSTR: 'microstrategy',
  RIVN: 'rivian',
  F: 'ford',
  GM: 'general-motors',
  GS: 'goldman-sachs',
  BAC: 'bank-of-america',
  BLK: 'blackrock',
  XOM: 'exxon',
  CVX: 'chevron',
  LLY: 'eli-lilly',
  JNJ: 'johnson-and-johnson',
  PFE: 'pfizer',
  UNH: 'unitedhealth',
  HD: 'home-depot',
  PG: 'procter-and-gamble',
};

const US_EXCHANGES = new Set([
  'NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'BATS', 'CBOE', 'NYSE ARCA',
]);

const MULTIPLIER_PREFIX_RE = /^(1000000|100000|10000|1000|1M)(?=[A-Z]{2,})/;
const STRIP_QUOTE_RE = /(USDT|USDC|FDUSD|BUSD|TUSD|USD1|BTC|ETH|BNB|TRY|EUR|JPY|BRL|USD)$/;

export function cleanCryptoBase(baseAsset: string): string {
  const upper = baseAsset.trim().toUpperCase();
  return upper.replace(MULTIPLIER_PREFIX_RE, '');
}

function dedupe(urls: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const u of urls) {
    if (u && !seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

// Persistent TradingView logoid cache
function loadResolvedLogoIds(): Map<string, string> {
  const map = new Map<string, string>();
  try {
    if (typeof localStorage === 'undefined') return map;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.length > 0) {
          map.set(k, v);
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return map;
}

const resolvedLogoIdMap = loadResolvedLogoIds();
const negativeCheckedSet = new Set<string>();
const inFlightKeys = new Set<string>();
const listenersMap = new Map<string, Set<() => void>>();
const prefetchedQueries = new Set<string>();

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistLogoIds(): void {
  if (typeof localStorage === 'undefined' || persistTimer !== null) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(resolvedLogoIdMap.entries());
      const trimmed =
        entries.length > MAX_PERSISTED_ENTRIES
          ? entries.slice(entries.length - MAX_PERSISTED_ENTRIES)
          : entries;
      const obj: Record<string, string> = {};
      for (const [k, v] of trimmed) {
        obj[k] = v;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // ignore storage quota errors
    }
  }, 500);
}

function notifyLogoListeners(cacheKey: string): void {
  const set = listenersMap.get(cacheKey);
  if (!set) return;
  for (const fn of set) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function recordResolvedLogoId(cacheKey: string, logoid: string): void {
  if (!logoid) return;
  const prev = resolvedLogoIdMap.get(cacheKey);
  resolvedLogoIdMap.set(cacheKey, logoid);
  negativeCheckedSet.delete(cacheKey);
  if (prev !== logoid) {
    schedulePersistLogoIds();
    notifyLogoListeners(cacheKey);
  }
}

function recordNegativeLogoCheck(cacheKey: string): void {
  if (negativeCheckedSet.has(cacheKey)) return;
  negativeCheckedSet.add(cacheKey);
  notifyLogoListeners(cacheKey);
}

function isCommodityOrIndexSymbol(info: SymbolInfo): boolean {
  const sym = info.symbol.toUpperCase();
  const base = info.baseAsset.toUpperCase();
  if (
    base === 'XAU' || sym === 'XAUUSD' || sym === 'GC1!' ||
    base === 'XAG' || sym === 'XAGUSD' ||
    base === 'XPT' || sym === 'XPTUSD' ||
    base === 'XPD' || sym === 'XPDUSD' ||
    base === 'HG' || base === 'COPPER' || sym === 'COPPER' ||
    base === 'WTI' || base === 'BRENT' || base === 'HO' || sym === 'USOIL' || sym === 'UKOIL' || sym === 'HOIL' ||
    (info.contractType === 'TRADIFI_PERPETUAL' && (base === 'CL' || base === 'BZ')) ||
    base === 'NG' || base === 'NATGAS' || sym === 'NGAS' ||
    base === 'RB' || sym === 'RBOB' ||
    sym === 'DXY' || base === 'DXY' ||
    sym === 'SPX' || sym === 'ES1!' || sym === 'MES1!' || base === 'ES' || base === 'MES' || base === 'SPX' ||
    sym === 'NDX' || sym === 'NQ1!' || sym === 'MNQ1!' || base === 'NQ' || base === 'MNQ' || base === 'NDX' ||
    sym === 'DJI' || sym === 'YM1!' || sym === 'MYM1!' || base === 'YM' || base === 'MYM' || base === 'DJI' ||
    sym === 'RUT' || sym === 'RTY1!' || base === 'RTY' || base === 'RUT' ||
    sym === 'VIX' || base === 'VIX' ||
    sym === 'IXIC' || base === 'IXIC'
  ) {
    return true;
  }
  return false;
}

export function getLogoCacheKey(info: SymbolInfo): string | null {
  if (isCommodityOrIndexSymbol(info) || info.category === 'forex') {
    return null;
  }
  if (info.category === 'spot' || info.category === 'futures') {
    const clean = cleanCryptoBase(info.baseAsset);
    return clean ? `crypto:${clean}` : null;
  }
  if (info.category === 'stocks') {
    const sym = info.symbol.toUpperCase();
    return sym ? `stock:${sym}` : null;
  }
  return null;
}

export function subscribeTvLogoUpdate(
  cacheKey: string | null,
  listener: () => void
): () => void {
  if (!cacheKey) return () => {};
  let set = listenersMap.get(cacheKey);
  if (!set) {
    set = new Set();
    listenersMap.set(cacheKey, set);
  }
  set.add(listener);
  return () => {
    const cur = listenersMap.get(cacheKey);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) listenersMap.delete(cacheKey);
  };
}

interface TvSearchSymbol {
  symbol?: string;
  exchange?: string;
  type?: string;
  logoid?: string;
  'base-currency-logoid'?: string;
}

async function fetchTvSearch(params: Record<string, string>): Promise<TvSearchSymbol[]> {
  if (typeof fetch === 'undefined') return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`/api/tv-search/symbol_search/v3/?${qs}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { symbols?: TvSearchSymbol[] };
    return Array.isArray(data?.symbols) ? data.symbols : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Concurrency-limited queue
const pendingQueue: Array<() => Promise<void>> = [];
let activeCount = 0;

function runNext(): void {
  while (activeCount < MAX_CONCURRENT && pendingQueue.length > 0) {
    const task = pendingQueue.shift();
    if (!task) break;
    activeCount += 1;
    task()
      .catch(() => {})
      .finally(() => {
        activeCount -= 1;
        runNext();
      });
  }
}

function enqueueTask(task: () => Promise<void>): void {
  pendingQueue.push(task);
  runNext();
}

export function requestTvLogoResolution(info: SymbolInfo): void {
  const cacheKey = getLogoCacheKey(info);
  if (!cacheKey) return;
  if (resolvedLogoIdMap.has(cacheKey)) return;
  if (negativeCheckedSet.has(cacheKey)) return;
  if (inFlightKeys.has(cacheKey)) return;

  if (info.category === 'spot' || info.category === 'futures') {
    const clean = cleanCryptoBase(info.baseAsset);
    if (TV_CRYPTO_LOGOID_OVERRIDES[clean]) return;
    if (info.contractType === 'TRADIFI_PERPETUAL' && TV_STOCK_SLUGS[clean]) return;
  } else if (info.category === 'stocks') {
    if (TV_STOCK_SLUGS[info.symbol.toUpperCase()]) return;
  }

  inFlightKeys.add(cacheKey);
  enqueueTask(async () => {
    try {
      if (info.category === 'spot' || info.category === 'futures') {
        const symUpper = info.symbol.toUpperCase();
        const provUpper = info.providerSymbol.toUpperCase();
        const rawBase = info.baseAsset.toUpperCase();
        const cleanBase = cleanCryptoBase(rawBase);
        const isTradFi = info.contractType === 'TRADIFI_PERPETUAL';

        const accepted = new Set<string>([
          symUpper,
          provUpper,
          `${cleanBase}USDT`,
          `${cleanBase}USDT.P`,
          `${cleanBase}USDC`,
          `${cleanBase}USDC.P`,
          `${cleanBase}USD`,
          `${cleanBase}USD.P`,
          `${rawBase}USDT`,
          `${rawBase}USDT.P`,
        ]);

        const matchCrypto = (
          list: TvSearchSymbol[],
          requireSlugOnly = false
        ): string | null => {
          let fallbackMatch: string | null = null;
          for (const s of list) {
            if (s.type === 'derivative-metrics') continue;
            const sym = s.symbol?.toUpperCase() ?? '';
            if (!accepted.has(sym)) continue;
            const slugLogo = s.logoid ?? '';
            const baseLogo = s['base-currency-logoid'] ?? '';
            const candidate = slugLogo
              ? slugLogo
              : !requireSlugOnly &&
                  (baseLogo.startsWith('crypto/') || baseLogo.startsWith('metal/'))
                ? baseLogo
                : '';
            if (!candidate) continue;
            if (sym === symUpper) {
              return candidate;
            }
            if (!fallbackMatch) {
              fallbackMatch = candidate;
            }
          }
          return fallbackMatch;
        };

        let found = matchCrypto(
          await fetchTvSearch({
            text: symUpper,
            hl: '0',
            exchange: 'BINANCE',
            lang: 'en',
            domain: 'production',
          })
        );

        if (!found) {
          found = matchCrypto(
            await fetchTvSearch({
              text: `${cleanBase}USDT`,
              hl: '0',
              lang: 'en',
              domain: 'production',
            }),
            isTradFi
          );
        }

        if (found) {
          recordResolvedLogoId(cacheKey, found);
        } else {
          recordNegativeLogoCheck(cacheKey);
        }
        return;
      }

      if (info.category === 'stocks') {
        const tickerUpper = info.symbol.toUpperCase();
        const exUpper = info.exchange.toUpperCase();
        const list = await fetchTvSearch({
          text: tickerUpper,
          hl: '0',
          lang: 'en',
          domain: 'production',
        });

        let exactMatch: string | null = null;
        let fallbackMatch: string | null = null;

        for (const s of list) {
          if (s.symbol?.toUpperCase() !== tickerUpper || !s.logoid) continue;
          const sEx = (s.exchange ?? '').toUpperCase();
          if (sEx === exUpper || US_EXCHANGES.has(sEx)) {
            exactMatch = s.logoid;
            break;
          }
          if (!fallbackMatch && (s.type === 'stock' || s.type === 'fund' || s.type === 'dr')) {
            fallbackMatch = s.logoid;
          }
        }

        const resolved = exactMatch ?? fallbackMatch;
        if (resolved) {
          recordResolvedLogoId(cacheKey, resolved);
        } else {
          recordNegativeLogoCheck(cacheKey);
        }
      }
    } finally {
      inFlightKeys.delete(cacheKey);
    }
  });
}

function ingestSearchResults(list: TvSearchSymbol[]): void {
  const binanceResolvedBases = new Set<string>();
  for (const s of list) {
    if (s.type === 'derivative-metrics') continue;
    const rawSym = s.symbol?.toUpperCase();
    if (!rawSym) continue;
    const exUpper = (s.exchange ?? '').toUpperCase();
    const baseLogo = s['base-currency-logoid'];

    if (
      exUpper === 'BINANCE' &&
      (s.type === 'swap' || s.type === 'spot' || s.type === 'futures')
    ) {
      const logo =
        s.logoid ||
        (baseLogo &&
        (baseLogo.startsWith('crypto/') || baseLogo.startsWith('metal/'))
          ? baseLogo
          : '');
      if (logo) {
        const noPerp = rawSym.replace(/\.P$/, '');
        const rawBase = noPerp.replace(STRIP_QUOTE_RE, '');
        const clean = cleanCryptoBase(rawBase);
        if (
          clean &&
          clean !== rawSym &&
          !TV_CRYPTO_LOGOID_OVERRIDES[clean] &&
          clean !== 'XAU' &&
          clean !== 'XAG'
        ) {
          binanceResolvedBases.add(clean);
          if (s.logoid || !resolvedLogoIdMap.has(`crypto:${clean}`)) {
            recordResolvedLogoId(`crypto:${clean}`, logo);
          }
        }
      }
      continue;
    }

    if (baseLogo && baseLogo.startsWith('crypto/')) {
      const noPerp = rawSym.replace(/\.P$/, '');
      const rawBase = noPerp.replace(STRIP_QUOTE_RE, '');
      const clean = cleanCryptoBase(rawBase);
      if (
        clean &&
        clean !== rawSym &&
        !TV_CRYPTO_LOGOID_OVERRIDES[clean] &&
        clean !== 'XAU' &&
        clean !== 'XAG' &&
        !binanceResolvedBases.has(clean) &&
        !resolvedLogoIdMap.has(`crypto:${clean}`)
      ) {
        recordResolvedLogoId(`crypto:${clean}`, baseLogo);
      }
    }

    const stockLogo = s.logoid;
    if (
      stockLogo &&
      (s.type === 'stock' || s.type === 'fund' || s.type === 'dr') &&
      US_EXCHANGES.has(exUpper)
    ) {
      const key = `stock:${rawSym}`;
      if (!TV_STOCK_SLUGS[rawSym] && !resolvedLogoIdMap.has(key)) {
        recordResolvedLogoId(key, stockLogo);
      }
    }
  }
}

export function prefetchTvLogosForSearch(query: string, tab: 'all' | MarketCategory): void {
  const trimmed = query.trim();
  const dedupeKey = `${tab}:${trimmed.toUpperCase()}`;
  if (prefetchedQueries.has(dedupeKey)) return;
  prefetchedQueries.add(dedupeKey);

  if (!trimmed) {
    void fetchTvSearch({
      text: '',
      hl: '0',
      exchange: 'BINANCE',
      lang: 'en',
      search_type: 'crypto',
      start: '0',
      domain: 'production',
    }).then(ingestSearchResults);
    return;
  }

  const params: Record<string, string> = {
    text: trimmed,
    hl: '0',
    lang: 'en',
    domain: 'production',
  };
  if (tab === 'spot' || tab === 'futures') {
    params.exchange = 'BINANCE';
  }
  void fetchTvSearch(params).then(ingestSearchResults);
}

export function getSymbolLogoSpec(info: SymbolInfo, size: number): SymbolLogoSpec {
  const sym = info.symbol.toUpperCase();
  const base = info.baseAsset.toUpperCase();
  const quote = info.quoteAsset.toUpperCase();
  const big = size > 20 ? '--big' : '';
  const tv = (path: string) => `https://s3-symbol-logo.tradingview.com/${path}${big}.svg`;

  // Commodities / Metals / Energy (including TradFi crypto perps like XAUUSDT.P / XAGUSDT.P)
  if (base === 'XAU' || sym === 'XAUUSD' || sym === 'GC1!') {
    return { kind: 'single', urls: dedupe([tv('metal/gold'), 'https://s3-symbol-logo.tradingview.com/metal/gold.svg']) };
  }
  if (base === 'XAG' || sym === 'XAGUSD') {
    return { kind: 'single', urls: dedupe([tv('metal/silver'), 'https://s3-symbol-logo.tradingview.com/metal/silver.svg']) };
  }
  if (base === 'XPT' || sym === 'XPTUSD') {
    return { kind: 'single', urls: dedupe([tv('metal/platinum'), 'https://s3-symbol-logo.tradingview.com/metal/platinum.svg']) };
  }
  if (base === 'XPD' || sym === 'XPDUSD') {
    return { kind: 'single', urls: dedupe([tv('metal/palladium'), 'https://s3-symbol-logo.tradingview.com/metal/palladium.svg']) };
  }
  if (base === 'HG' || base === 'COPPER' || sym === 'COPPER') {
    return { kind: 'single', urls: dedupe([tv('metal/copper'), 'https://s3-symbol-logo.tradingview.com/metal/copper.svg']) };
  }
  if (
    base === 'WTI' ||
    base === 'BRENT' ||
    base === 'HO' ||
    sym === 'USOIL' ||
    sym === 'UKOIL' ||
    sym === 'HOIL' ||
    (info.contractType === 'TRADIFI_PERPETUAL' && (base === 'CL' || base === 'BZ'))
  ) {
    return { kind: 'single', urls: dedupe([tv('crude-oil'), 'https://s3-symbol-logo.tradingview.com/crude-oil.svg']) };
  }
  if (base === 'NG' || base === 'NATGAS' || sym === 'NGAS') {
    return { kind: 'single', urls: dedupe([tv('natural-gas'), 'https://s3-symbol-logo.tradingview.com/natural-gas.svg']) };
  }
  if (base === 'RB' || sym === 'RBOB') {
    return { kind: 'single', urls: dedupe([tv('gasoline'), 'https://s3-symbol-logo.tradingview.com/gasoline.svg']) };
  }

  // Indices & Index Futures
  if (sym === 'DXY' || base === 'DXY') {
    return { kind: 'single', urls: dedupe([tv('indices/u-s-dollar-index'), 'https://s3-symbol-logo.tradingview.com/indices/u-s-dollar-index.svg']) };
  }
  if (sym === 'SPX' || sym === 'ES1!' || sym === 'MES1!' || base === 'ES' || base === 'MES' || base === 'SPX') {
    return { kind: 'single', urls: dedupe([tv('indices/s-and-p-500'), 'https://s3-symbol-logo.tradingview.com/indices/s-and-p-500.svg']) };
  }
  if (sym === 'NDX' || sym === 'NQ1!' || sym === 'MNQ1!' || base === 'NQ' || base === 'MNQ' || base === 'NDX') {
    return { kind: 'single', urls: dedupe([tv('indices/nasdaq-100'), 'https://s3-symbol-logo.tradingview.com/indices/nasdaq-100.svg']) };
  }
  if (sym === 'DJI' || sym === 'YM1!' || sym === 'MYM1!' || base === 'YM' || base === 'MYM' || base === 'DJI') {
    return { kind: 'single', urls: dedupe([tv('indices/dow-30'), 'https://s3-symbol-logo.tradingview.com/indices/dow-30.svg']) };
  }
  if (sym === 'RUT' || sym === 'RTY1!' || base === 'RTY' || base === 'RUT') {
    return { kind: 'single', urls: dedupe([tv('indices/russell-2000'), 'https://s3-symbol-logo.tradingview.com/indices/russell-2000.svg']) };
  }
  if (sym === 'VIX' || base === 'VIX') {
    return { kind: 'single', urls: dedupe([tv('indices/volatility-s-and-p-500'), 'https://s3-symbol-logo.tradingview.com/indices/volatility-s-and-p-500.svg']) };
  }
  if (sym === 'IXIC' || base === 'IXIC') {
    return { kind: 'single', urls: dedupe([tv('indices/nasdaq-composite'), 'https://s3-symbol-logo.tradingview.com/indices/nasdaq-composite.svg']) };
  }

  // Forex dual overlapping flags
  if (info.category === 'forex') {
    const baseCC = CURRENCY_TO_COUNTRY[base];
    const quoteCC = CURRENCY_TO_COUNTRY[quote];
    if (baseCC && quoteCC) {
      return {
        kind: 'forex_pair',
        baseUrls: [`https://s3-symbol-logo.tradingview.com/country/${baseCC}.svg`],
        quoteUrls: [`https://s3-symbol-logo.tradingview.com/country/${quoteCC}.svg`],
      };
    }
    if (baseCC) {
      return {
        kind: 'single',
        urls: [`https://s3-symbol-logo.tradingview.com/country/${baseCC}.svg`],
      };
    }
  }

  // Crypto (Binance Spot & Futures/Perp)
  if (info.category === 'spot' || info.category === 'futures') {
    const clean = cleanCryptoBase(base);
    const lower = clean.toLowerCase();
    const cacheKey = `crypto:${clean}`;
    const isTradFi = info.contractType === 'TRADIFI_PERPETUAL';
    const exactId =
      TV_CRYPTO_LOGOID_OVERRIDES[clean] ??
      (isTradFi ? TV_STOCK_SLUGS[clean] : undefined) ??
      resolvedLogoIdMap.get(cacheKey);
    if (exactId) {
      const urls: string[] = [
        tv(exactId),
        `https://s3-symbol-logo.tradingview.com/${exactId}.svg`,
      ];
      if (!isTradFi && exactId.startsWith('crypto/')) {
        urls.push(`https://assets.coincap.io/assets/icons/${lower}@2x.png`);
        urls.push(`https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${lower}.svg`);
      }
      return {
        kind: 'single',
        urls: dedupe(urls),
      };
    }
    if (VERIFIED_STANDARD_CRYPTO_BASES.has(clean) || negativeCheckedSet.has(cacheKey)) {
      if (isTradFi) {
        return { kind: 'single', urls: [] };
      }
      const urls: string[] = [
        `https://s3-symbol-logo.tradingview.com/crypto/XTVC${clean}${big}.svg`,
      ];
      if (big !== '') {
        urls.push(`https://s3-symbol-logo.tradingview.com/crypto/XTVC${clean}.svg`);
      }
      urls.push(`https://assets.coincap.io/assets/icons/${lower}@2x.png`);
      urls.push(`https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${lower}.svg`);
      return { kind: 'single', urls: dedupe(urls) };
    }
    return { kind: 'single', urls: [], pendingLookup: true };
  }

  // US Stocks & ETFs
  const rawTicker = sym;
  const ticker = rawTicker.replace(/\./g, '-');
  const cacheKey = `stock:${rawTicker}`;
  const exactId = TV_STOCK_SLUGS[rawTicker] ?? resolvedLogoIdMap.get(cacheKey);
  if (exactId) {
    return {
      kind: 'single',
      urls: dedupe([
        tv(exactId),
        `https://s3-symbol-logo.tradingview.com/${exactId}.svg`,
        `https://assets.parqet.com/logos/symbol/${encodeURIComponent(rawTicker)}?format=svg`,
        `https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/${encodeURIComponent(ticker)}.png`,
      ]),
    };
  }
  if (negativeCheckedSet.has(cacheKey)) {
    return {
      kind: 'single',
      urls: dedupe([
        `https://assets.parqet.com/logos/symbol/${encodeURIComponent(rawTicker)}?format=svg`,
        `https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/${encodeURIComponent(ticker)}.png`,
      ]),
    };
  }
  return { kind: 'single', urls: [], pendingLookup: true };
}

export function getExchangeLogoUrl(exchange: string, isMt5Active = false): string | null {
  const ex = exchange.toUpperCase();
  if (isMt5Active || ex === 'MT5') return null;
  if (ex.includes('BINANCE')) return 'https://s3-symbol-logo.tradingview.com/source/BINANCE.svg';
  if (ex === 'NASDAQ') return 'https://s3-symbol-logo.tradingview.com/source/NASDAQ.svg';
  if (ex === 'NYSE') return 'https://s3-symbol-logo.tradingview.com/source/NYSE.svg';
  if (ex === 'CME') return 'https://s3-symbol-logo.tradingview.com/source/CME.svg';
  if (ex === 'COMEX') return 'https://s3-symbol-logo.tradingview.com/source/COMEX.svg';
  if (ex === 'NYMEX') return 'https://s3-symbol-logo.tradingview.com/source/NYMEX.svg';
  if (ex === 'ICE') return 'https://s3-symbol-logo.tradingview.com/provider/ice.svg';
  return null;
}
