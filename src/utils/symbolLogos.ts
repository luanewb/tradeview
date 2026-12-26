import type { SymbolInfo } from '../types/trading';

export type SymbolLogoSpec =
  | { kind: 'single'; urls: string[] }
  | { kind: 'forex_pair'; baseUrls: string[]; quoteUrls: string[] };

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
  COST: 'costco',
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
  SPOT: 'spotify',
  BABA: 'alibaba',
  ARM: 'arm-holdings',
  QCOM: 'qualcomm',
  ADBE: 'adobe',
  CRM: 'salesforce',
  CSCO: 'cisco',
  IBM: 'ibm',
  NET: 'cloudflare',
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

const MULTIPLIER_PREFIX_RE = /^(1000000|100000|10000|1000|1M)(?=[A-Z]{2,})/;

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
  if (base === 'HG' || sym === 'COPPER') {
    return { kind: 'single', urls: dedupe([tv('metal/copper'), 'https://s3-symbol-logo.tradingview.com/metal/copper.svg']) };
  }
  if (base === 'WTI' || base === 'BRENT' || base === 'HO' || sym === 'USOIL' || sym === 'UKOIL' || sym === 'HOIL') {
    return { kind: 'single', urls: dedupe([tv('crude-oil'), 'https://s3-symbol-logo.tradingview.com/crude-oil.svg']) };
  }
  if (base === 'NG' || sym === 'NGAS') {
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

  // US Stocks & ETFs
  const rawTicker = sym;
  const ticker = rawTicker.replace(/\./g, '-');
  const stockUrls: string[] = [];
  const slug = TV_STOCK_SLUGS[rawTicker];
  if (slug) {
    stockUrls.push(`https://s3-symbol-logo.tradingview.com/${slug}${big}.svg`);
    if (big !== '') {
      stockUrls.push(`https://s3-symbol-logo.tradingview.com/${slug}.svg`);
    }
  }
  stockUrls.push(`https://assets.parqet.com/logos/symbol/${encodeURIComponent(rawTicker)}?format=svg`);
  stockUrls.push(`https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/${encodeURIComponent(ticker)}.png`);
  return { kind: 'single', urls: dedupe(stockUrls) };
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
