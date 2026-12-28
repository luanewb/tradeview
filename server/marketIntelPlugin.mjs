const BINANCE_PRODUCTS_URL =
  'https://www.binance.com/bapi/asset/v2/public/asset-service/product/get-products?includeEtf=false';
const BINANCE_FAPI_TICKER_URL = 'https://fapi.binance.com/fapi/v1/ticker/24hr';
const COINGECKO_MARKETS_URL = 'https://api.coingecko.com/api/v3/coins/markets';
const TV_CALENDAR_URL = 'https://economic-calendar.tradingview.com/events';
const FF_THISWEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const FF_NEXTWEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_nextweek.json';

const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

const BINANCE_PRODUCTS_TTL_MS = 5 * 60_000;
const FUTURES_TICKER_TTL_MS = 60_000;
const COINGECKO_TTL_MS = 5 * 60_000;
const TV_CALENDAR_TTL_MS = 15 * 60_000;
const FF_CALENDAR_TTL_MS = 30 * 60_000;

const QUOTE_PRIORITY = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'BTC', 'ETH', 'BNB'];
const USD_STABLE_QUOTES = new Set(['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'USD']);
const STRIP_QUOTES = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'USD', 'BTC', 'ETH'];

const CURRENCY_TO_COUNTRY = {
  USD: 'US',
  EUR: 'EU',
  GBP: 'GB',
  CAD: 'CA',
  AUD: 'AU',
  NZD: 'NZ',
  JPY: 'JP',
  CHF: 'CH',
};

const COUNTRY_TO_CURRENCY = Object.fromEntries(
  Object.entries(CURRENCY_TO_COUNTRY).map(([cur, code]) => [code, cur])
);

let productsCache = { fetchedAt: 0, products: [], bySymbol: new Map(), byBase: new Map(), inflight: null };
const futuresTickerCache = new Map();
const coingeckoCache = new Map();
const tvCalendarCache = new Map();
let ffCache = { fetchedAt: 0, events: [], inflight: null };

function sendJson(res, statusCode, payload) {
  if (res.headersSent) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function toFiniteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hasMonitoringTag(tags) {
  return Array.isArray(tags) && tags.some((t) => String(t).trim().toLowerCase() === 'monitoring');
}

function quoteRank(quote) {
  const idx = QUOTE_PRIORITY.indexOf(String(quote || '').toUpperCase());
  return idx === -1 ? QUOTE_PRIORITY.length : idx;
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 8000) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': DEFAULT_UA, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

async function loadBinanceProducts(force = false) {
  const now = Date.now();
  if (!force && productsCache.products.length > 0 && now - productsCache.fetchedAt < BINANCE_PRODUCTS_TTL_MS) {
    return productsCache;
  }
  if (productsCache.inflight) {
    return productsCache.inflight;
  }

  const task = (async () => {
    try {
      const json = await fetchJsonWithTimeout(BINANCE_PRODUCTS_URL, {}, 10_000);
      const raw = Array.isArray(json?.data) ? json.data : [];
      const bySymbol = new Map();
      const byBase = new Map();

      for (const p of raw) {
        if (!p || !p.s || !p.b || !p.q) continue;
        const sym = String(p.s).toUpperCase();
        const base = String(p.b).toUpperCase();
        const quote = String(p.q).toUpperCase();
        bySymbol.set(sym, p);

        const existing = byBase.get(base);
        if (!existing || quoteRank(quote) < quoteRank(existing.q)) {
          byBase.set(base, p);
        }
      }

      productsCache = {
        fetchedAt: Date.now(),
        products: raw,
        bySymbol,
        byBase,
        inflight: null,
      };
      return productsCache;
    } catch (err) {
      productsCache.inflight = null;
      if (productsCache.products.length > 0) {
        return productsCache;
      }
      throw err;
    }
  })();

  productsCache.inflight = task;
  return task;
}

function buildMonitoringList(cache) {
  const chosenByBase = new Map();
  for (const p of cache.products) {
    if (!p || !p.s || !p.b || !p.q) continue;
    if (p.st && String(p.st).toUpperCase() !== 'TRADING') continue;
    if (!hasMonitoringTag(p.tags)) continue;

    const base = String(p.b).toUpperCase();
    const quote = String(p.q).toUpperCase();
    const prev = chosenByBase.get(base);
    if (!prev || quoteRank(quote) < quoteRank(prev.q)) {
      chosenByBase.set(base, p);
    }
  }

  const coins = [];
  for (const p of chosenByBase.values()) {
    const quote = String(p.q).toUpperCase();
    const price = toFiniteNumber(p.c);
    const circulatingSupply = toFiniteNumber(p.cs);
    const isUsdQuote = USD_STABLE_QUOTES.has(quote);
    const marketCap = isUsdQuote && price !== null && circulatingSupply !== null && circulatingSupply > 0
      ? price * circulatingSupply
      : null;
    const spotVolume24h = isUsdQuote ? toFiniteNumber(p.qv) : null;

    coins.push({
      symbol: String(p.s).toUpperCase(),
      baseAsset: String(p.b).toUpperCase(),
      name: String(p.an || p.b),
      price: isUsdQuote ? price : null,
      marketCap,
      circulatingSupply: circulatingSupply && circulatingSupply > 0 ? circulatingSupply : null,
      spotVolume24h,
      tags: Array.isArray(p.tags) ? p.tags.map((t) => String(t)) : ['Monitoring'],
    });
  }

  coins.sort((a, b) => (b.spotVolume24h ?? -1) - (a.spotVolume24h ?? -1));
  return {
    updatedAt: cache.fetchedAt || Date.now(),
    count: coins.length,
    coins,
  };
}

function normalizeCryptoSymbol(rawSymbol) {
  const original = String(rawSymbol || '').trim().toUpperCase();
  let cleaned = original
    .replace(/\.(P|PERP|SPOT|FXCM|B|BINANCE)$/i, '')
    .replace(/(_PERP|-PERP)$/i, '')
    .replace(/[\/\-]/g, '')
    .replace(/[^A-Z0-9]/g, '');

  if (!cleaned) return null;

  let baseAsset = cleaned;
  let quoteAsset = null;
  for (const q of STRIP_QUOTES) {
    if (cleaned.endsWith(q) && cleaned.length - q.length >= 2) {
      baseAsset = cleaned.slice(0, -q.length);
      quoteAsset = q;
      break;
    }
  }

  let strippedBase = baseAsset;
  const multMatch = baseAsset.match(/^(1000000|10000|1000|1M)([A-Z]{2,})$/);
  if (multMatch) {
    strippedBase = multMatch[2];
  }

  return {
    query: original,
    cleaned,
    baseAsset,
    strippedBase,
    quoteAsset,
  };
}

async function fetchFuturesTicker(symbol) {
  if (!symbol) return null;
  const key = symbol.toUpperCase();
  const cached = futuresTickerCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < FUTURES_TICKER_TTL_MS) {
    return cached.data;
  }

  try {
    const data = await fetchJsonWithTimeout(
      `${BINANCE_FAPI_TICKER_URL}?symbol=${encodeURIComponent(key)}`,
      {},
      4000
    );
    const valid = data && data.symbol && toFiniteNumber(data.lastPrice) !== null ? data : null;
    futuresTickerCache.set(key, { fetchedAt: Date.now(), data: valid });
    return valid;
  } catch {
    futuresTickerCache.set(key, { fetchedAt: Date.now(), data: null });
    return null;
  }
}

async function fetchCoinGeckoFallback(symbol) {
  const key = String(symbol || '').trim().toLowerCase();
  if (!key) return null;
  const cached = coingeckoCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < COINGECKO_TTL_MS) {
    return cached.data;
  }

  try {
    const url = `${COINGECKO_MARKETS_URL}?vs_currency=usd&symbols=${encodeURIComponent(key)}&order=market_cap_desc&per_page=5&page=1`;
    const list = await fetchJsonWithTimeout(url, {}, 5000);
    if (!Array.isArray(list) || list.length === 0) {
      coingeckoCache.set(key, { fetchedAt: Date.now(), data: null });
      return null;
    }
    const exact = list.filter((item) => String(item?.symbol || '').toLowerCase() === key);
    const pool = exact.length > 0 ? exact : list;
    pool.sort((a, b) => (toFiniteNumber(b?.market_cap) ?? 0) - (toFiniteNumber(a?.market_cap) ?? 0));
    const best = pool[0] || null;
    coingeckoCache.set(key, { fetchedAt: Date.now(), data: best });
    return best;
  } catch {
    coingeckoCache.set(key, { fetchedAt: Date.now(), data: null });
    return null;
  }
}

async function handleCoinInfo(rawSymbol, force = false) {
  const norm = normalizeCryptoSymbol(rawSymbol);
  if (!norm) {
    return { status: 400, payload: { error: 'Invalid symbol parameter' } };
  }

  const futuresCandidates = [
    `${norm.baseAsset}USDT`,
    ...(norm.strippedBase !== norm.baseAsset ? [`${norm.strippedBase}USDT`] : []),
  ];

  const [productsResult, futuresResult] = await Promise.all([
    loadBinanceProducts(force).catch((err) => ({ error: err, bySymbol: new Map(), byBase: new Map(), products: [] })),
    (async () => {
      for (const candidate of futuresCandidates) {
        const ticker = await fetchFuturesTicker(candidate);
        if (ticker) return { ticker, symbol: candidate };
      }
      return { ticker: null, symbol: null };
    })(),
  ]);

  const bySymbol = productsResult.bySymbol;
  const byBase = productsResult.byBase;
  const spotProduct =
    bySymbol.get(norm.cleaned) ||
    bySymbol.get(`${norm.baseAsset}USDT`) ||
    bySymbol.get(`${norm.strippedBase}USDT`) ||
    byBase.get(norm.baseAsset) ||
    byBase.get(norm.strippedBase) ||
    null;

  const isOnBinanceSpot = Boolean(spotProduct);
  const spotTags = spotProduct && Array.isArray(spotProduct.tags)
    ? spotProduct.tags.map((t) => String(t))
    : [];
  const isMonitoring = hasMonitoringTag(spotTags);
  const spotQuote = spotProduct ? String(spotProduct.q || '').toUpperCase() : null;
  const spotIsUsdQuote = spotQuote ? USD_STABLE_QUOTES.has(spotQuote) : false;

  const spotPrice = spotProduct && spotIsUsdQuote ? toFiniteNumber(spotProduct.c) : null;
  const spotOpen = spotProduct && spotIsUsdQuote ? toFiniteNumber(spotProduct.o) : null;
  const spotChangePct =
    spotPrice !== null && spotOpen !== null && spotOpen > 0
      ? ((spotPrice - spotOpen) / spotOpen) * 100
      : null;
  const spotCircSupply = spotProduct ? toFiniteNumber(spotProduct.cs) : null;
  const spotMarketCap =
    spotPrice !== null && spotCircSupply !== null && spotCircSupply > 0
      ? spotPrice * spotCircSupply
      : null;
  const spotVolume24h = spotProduct && spotIsUsdQuote ? toFiniteNumber(spotProduct.qv) : null;

  const fTicker = futuresResult.ticker;
  const futuresVolume24h = fTicker ? toFiniteNumber(fTicker.quoteVolume) : null;
  const futuresPrice = fTicker ? toFiniteNumber(fTicker.lastPrice) : null;
  const futuresChangePct = fTicker ? toFiniteNumber(fTicker.priceChangePercent) : null;

  let price = spotPrice ?? futuresPrice ?? null;
  let change24hPct = spotChangePct ?? futuresChangePct ?? null;
  let marketCap = spotMarketCap;
  let circulatingSupply = spotCircSupply && spotCircSupply > 0 ? spotCircSupply : null;
  let fdv = null;
  let marketCapRank = null;
  let globalVolume24h = null;
  let name = spotProduct ? String(spotProduct.an || norm.strippedBase) : norm.strippedBase;
  let image = null;
  let source = isOnBinanceSpot ? 'binance' : fTicker ? 'binance-futures' : 'none';

  const needsCg = marketCap === null || !isOnBinanceSpot;
  if (needsCg) {
    const cg = await fetchCoinGeckoFallback(norm.strippedBase);
    if (cg) {
      if (marketCap === null) {
        marketCap = toFiniteNumber(cg.market_cap);
      }
      if (circulatingSupply === null) {
        const cs = toFiniteNumber(cg.circulating_supply);
        circulatingSupply = cs && cs > 0 ? cs : null;
      }
      fdv = toFiniteNumber(cg.fully_diluted_valuation);
      marketCapRank = toFiniteNumber(cg.market_cap_rank);
      globalVolume24h = toFiniteNumber(cg.total_volume);
      if (price === null) {
        price = toFiniteNumber(cg.current_price);
      }
      if (change24hPct === null) {
        change24hPct = toFiniteNumber(cg.price_change_percentage_24h);
      }
      if (!spotProduct && cg.name) {
        name = String(cg.name);
      }
      if (cg.image) {
        image = String(cg.image);
      }
      source = isOnBinanceSpot ? 'binance+coingecko' : fTicker ? 'binance-futures+coingecko' : 'coingecko';
    }
  }

  return {
    status: 200,
    payload: {
      query: norm.query,
      baseAsset: spotProduct ? String(spotProduct.b).toUpperCase() : norm.baseAsset,
      name,
      image,
      price,
      change24hPct,
      marketCap,
      fdv,
      marketCapRank,
      circulatingSupply,
      spotVolume24h,
      futuresVolume24h,
      globalVolume24h,
      isOnBinanceSpot,
      isMonitoring,
      tags: spotTags,
      spotSymbol: spotProduct ? String(spotProduct.s).toUpperCase() : null,
      futuresSymbol: futuresResult.symbol,
      source,
      updatedAt: Date.now(),
    },
  };
}

function isFtmoRestrictedEvent(currency, title, indicator = '', importance = 0) {
  const cur = String(currency || '').toUpperCase();
  const t = String(title || '').trim();
  const ind = String(indicator || '').trim();
  const combined = `${t} ${ind}`.trim();
  const imp = Number(importance) || 0;

  if (cur === 'USD') {
    if (/\b(federal funds rate|fomc decision|fomc statement|fomc press conference|fomc meeting minutes|fomc minutes)\b/i.test(combined)) {
      return true;
    }
    if (/^interest rate$/i.test(t) && /fomc|fed funds/i.test(ind)) {
      return true;
    }
    if (/\bnon[- ]?farm\s*(payrolls?|employment change)\b/i.test(combined) && !/\b(adp|private)\b/i.test(combined)) {
      return true;
    }
    if (/^unemployment rate$/i.test(t) && imp >= 1) {
      return true;
    }
    if (/\baverage hourly earnings\b/i.test(combined) && imp >= 1) {
      return true;
    }
    if (/\b(gdp growth rate qoq adv|advance gdp|gdp advance)\b/i.test(combined)) {
      return true;
    }
    if (
      imp >= 1 &&
      /\b(inflation rate|core inflation rate|cpi)\b/i.test(combined) &&
      !/\b(cleveland|ny fed|wage earner|index|pce)\b/i.test(combined)
    ) {
      return true;
    }
    return false;
  }

  if (cur === 'EUR') {
    return /\b(ecb interest rate decision|main refinancing rate|deposit facility rate|ecb refinancing rate|ecb press conference)\b/i.test(
      combined
    );
  }

  if (cur === 'GBP') {
    if (/\b(official bank rate|boe bank rate|mpc official bank rate|mpc vote)\b/i.test(combined)) {
      return true;
    }
    if (/^interest rate$/i.test(t) && /\b(boe|bank rate)\b/i.test(ind)) {
      return true;
    }
    if (imp >= 1 && /\b(inflation rate yoy|cpi y\/y|cpi yy)\b/i.test(combined)) {
      return true;
    }
    return false;
  }

  if (cur === 'CAD') {
    if (/\b(boc rate decision|overnight rate|boc rate statement)\b/i.test(combined)) {
      return true;
    }
    if (/^interest rate$/i.test(t) && /\bboc\b/i.test(ind)) {
      return true;
    }
    if (imp >= 1 && /\b(inflation rate|core inflation rate|cpi)\b/i.test(combined) && !/\bindex\b/i.test(combined)) {
      return true;
    }
    if (/\b(employment change|unemployment rate)\b/i.test(combined) && !/\b(part time|full time)\b/i.test(combined)) {
      return true;
    }
    return false;
  }

  if (cur === 'AUD') {
    if (/\b(rba interest rate decision|rba cash rate|cash rate|rba rate statement)\b/i.test(combined)) {
      return true;
    }
    if (
      (imp >= 1 && /\b(quarterly inflation rate|cpi q\/q|cpi y\/y|cpi m\/m)\b/i.test(combined)) ||
      (/\bcpi\s*(qq|yy|mm)\b/i.test(combined) && !/\b(trimmed|median|weightd)\b/i.test(combined))
    ) {
      return true;
    }
    if (/\b(employment change|unemployment rate)\b/i.test(combined) && !/\b(full time|part time)\b/i.test(combined)) {
      return true;
    }
    if (/\b(gdp growth rate qoq|gdp q\/q|real gdp qq)\b/i.test(combined)) {
      return true;
    }
    return false;
  }

  if (cur === 'NZD') {
    if (/\b(rbnz interest rate decision|official cash rate|rbnz rate statement)\b/i.test(combined)) {
      return true;
    }
    if (/\b(inflation rate qoq|cpi q\/q|cpi qq)\b/i.test(combined)) {
      return true;
    }
    if (/\b(employment change|unemployment rate)\b/i.test(combined)) {
      return true;
    }
    return false;
  }

  if (cur === 'JPY') {
    if (/\b(boj policy rate|boj rate decision|boj interest rate)\b/i.test(combined)) {
      return true;
    }
    if (/^interest rate$/i.test(t) && /\bboj\b/i.test(ind)) {
      return true;
    }
    if (imp >= 1 && /\b(inflation rate yoy|cpi.*nationwide|national core cpi)\b/i.test(combined)) {
      return true;
    }
    return false;
  }

  if (cur === 'CHF') {
    if (/\b(snb interest rate decision|snb policy rate)\b/i.test(combined)) {
      return true;
    }
    if (/\b(inflation rate yoy|cpi m\/m|cpi y\/y|cpi yy)\b/i.test(combined) && !/\bindex\b/i.test(combined)) {
      return true;
    }
    return false;
  }

  return false;
}

function classifyEventBucket(title, indicator = '') {
  const s = `${title} ${indicator}`.toLowerCase();
  if (/minutes/.test(s)) return 'minutes';
  if (/press conference/.test(s)) return 'press';
  if (/statement/.test(s)) return 'statement';
  if (/fomc|federal funds|bank rate|cash rate|overnight rate|policy rate|refinancing|deposit facility|interest rate/.test(s)) {
    return 'rate';
  }
  if (/mpc vote/.test(s)) return 'vote';
  if (/non[- ]?farm|nfp/.test(s)) return 'nfp';
  if (/unemployment/.test(s)) return 'unemp';
  if (/hourly earnings/.test(s)) return 'wages';
  if (/employment change/.test(s)) return 'emp';
  if (/core.*(cpi|inflation)/.test(s)) {
    if (/yoy|yy|y\/y/.test(s)) return 'core_cpi_yoy';
    if (/qoq|qq|q\/q/.test(s)) return 'core_cpi_qoq';
    return 'core_cpi_mom';
  }
  if (/cpi|inflation/.test(s)) {
    if (/yoy|yy|y\/y/.test(s)) return 'cpi_yoy';
    if (/qoq|qq|q\/q/.test(s)) return 'cpi_qoq';
    return 'cpi_mom';
  }
  if (/gdp/.test(s)) return 'gdp';
  return s.replace(/[^a-z0-9]/g, '').slice(0, 24);
}

function formatTvValue(rawVal, unit, scale) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return null;
  const num = Number(rawVal);
  if (!Number.isFinite(num)) return String(rawVal);
  const abs = Math.abs(num);
  let text;
  if (scale === 'K' || scale === 'M' || scale === 'B') {
    text = `${Number.isInteger(num) ? num : num.toFixed(1)}${scale}`;
  } else if (abs >= 1000) {
    text = num.toFixed(0);
  } else if (Number.isInteger(num)) {
    text = String(num);
  } else {
    text = String(Number(num.toFixed(2)));
  }
  if (unit && unit !== 'null') {
    return unit === '%' ? `${text}%` : `${text} ${unit}`;
  }
  return text;
}

function normalizeTvTitle(rawTitle, rawIndicator) {
  const title = String(rawTitle || '').trim();
  const ind = String(rawIndicator || '').trim();
  if (/^interest rate$/i.test(title) && ind) {
    return `${title} (${ind.replace(/\s*\*\s*$/, '').trim()})`;
  }
  return title || ind;
}

async function fetchTvEventsForRange(countryCodes, fromSec, toSec) {
  const sortedCodes = [...new Set(countryCodes)].sort().join(',');
  const fromDay = Math.floor(fromSec / 86400);
  const toDay = Math.ceil(toSec / 86400);
  const cacheKey = `${sortedCodes}:${fromDay}:${toDay}`;
  const cached = tvCalendarCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < TV_CALENDAR_TTL_MS) {
    return cached.events;
  }

  const fromIso = new Date(fromDay * 86400 * 1000).toISOString();
  const toIso = new Date((toDay * 86400 + 86399) * 1000).toISOString();
  const url = `${TV_CALENDAR_URL}?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&countries=${encodeURIComponent(sortedCodes)}&minImportance=0`;

  const json = await fetchJsonWithTimeout(
    url,
    {
      Origin: 'https://www.tradingview.com',
      Referer: 'https://www.tradingview.com/',
    },
    10_000
  );

  const result = Array.isArray(json?.result) ? json.result : [];
  tvCalendarCache.set(cacheKey, { fetchedAt: Date.now(), events: result });

  // Prevent unbounded cache growth
  if (tvCalendarCache.size > 60) {
    const oldestKey = tvCalendarCache.keys().next().value;
    if (oldestKey) tvCalendarCache.delete(oldestKey);
  }
  return result;
}

const FF_SUPPLEMENT_RE =
  /\b(fomc meeting minutes|fomc minutes|fomc press conference|fomc statement|ecb press conference|mpc official bank rate votes|rba rate statement|rbnz rate statement|boc rate statement|boj press conference|snb policy rate)\b/i;

async function fetchFfSupplementEvents() {
  const now = Date.now();
  if (now - ffCache.fetchedAt < FF_CALENDAR_TTL_MS) {
    return ffCache.events;
  }
  if (ffCache.inflight) {
    return ffCache.inflight;
  }

  const task = (async () => {
    const collected = [];
    for (const url of [FF_THISWEEK_URL, FF_NEXTWEEK_URL]) {
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': DEFAULT_UA },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) continue;
        const text = await res.text();
        if (!text.trim().startsWith('[')) continue;
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (!item || !item.title || !item.country || !item.date) continue;
            if (!FF_SUPPLEMENT_RE.test(String(item.title))) continue;
            collected.push(item);
          }
        }
      } catch {
        // Silently ignore rate limits / HTML blocks on ForexFactory fallback
      }
    }
    ffCache = { fetchedAt: Date.now(), events: collected, inflight: null };
    return collected;
  })();

  ffCache.inflight = task;
  return task;
}

async function handleFtmoEvents(currenciesParam, fromParam, toParam) {
  const requested = String(currenciesParam || '')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => Boolean(CURRENCY_TO_COUNTRY[c]));

  const currencies = [...new Set(requested)];
  if (currencies.length === 0) {
    return { status: 200, payload: { updatedAt: Date.now(), events: [] } };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const rawFrom = Number(fromParam);
  const rawTo = Number(toParam);
  let fromSec = Number.isFinite(rawFrom) && rawFrom > 0 ? Math.floor(rawFrom) : nowSec - 14 * 86400;
  let toSec = Number.isFinite(rawTo) && rawTo > 0 ? Math.floor(rawTo) : nowSec + 35 * 86400;
  if (toSec <= fromSec) {
    toSec = fromSec + 30 * 86400;
  }
  const maxSpan = 120 * 86400;
  if (toSec - fromSec > maxSpan) {
    fromSec = toSec - maxSpan;
  }

  const currencySet = new Set(currencies);
  const countryCodes = currencies.map((c) => CURRENCY_TO_COUNTRY[c]);

  const [tvRaw, ffRaw] = await Promise.all([
    fetchTvEventsForRange(countryCodes, fromSec, toSec).catch(() => []),
    fetchFfSupplementEvents().catch(() => []),
  ]);

  const merged = [];

  for (const ev of tvRaw) {
    if (!ev || !ev.date || !ev.country) continue;
    const country = String(ev.country).toUpperCase();
    const currency = COUNTRY_TO_CURRENCY[country];
    if (!currency || !currencySet.has(currency)) continue;
    if (!isFtmoRestrictedEvent(currency, ev.title, ev.indicator, ev.importance)) continue;

    const ms = Date.parse(ev.date);
    if (!Number.isFinite(ms)) continue;
    const time = Math.floor(ms / 1000);
    if (time < fromSec || time > toSec) continue;

    const title = normalizeTvTitle(ev.title, ev.indicator);
    const unit = ev.unit ? String(ev.unit) : '';
    const scale = ev.scale ? String(ev.scale) : '';
    merged.push({
      id: `tv:${ev.id ?? `${currency}:${time}:${title}`}`,
      currency,
      country,
      title,
      time,
      actual: formatTvValue(ev.actual, unit, scale),
      forecast: formatTvValue(ev.forecast, unit, scale),
      previous: formatTvValue(ev.previous, unit, scale),
      unit,
      restrictedWindowStart: time - 120,
      restrictedWindowEnd: time + 120,
      source: 'tradingview',
      _bucket: classifyEventBucket(ev.title, ev.indicator),
    });
  }

  for (const ev of ffRaw) {
    const currency = String(ev.country).toUpperCase();
    const country = CURRENCY_TO_COUNTRY[currency];
    if (!country || !currencySet.has(currency)) continue;
    if (!isFtmoRestrictedEvent(currency, ev.title, '', 1)) continue;

    const ms = Date.parse(ev.date);
    if (!Number.isFinite(ms)) continue;
    const time = Math.floor(ms / 1000);
    if (time < fromSec || time > toSec) continue;

    const title = String(ev.title).trim();
    merged.push({
      id: `ff:${currency}:${time}:${title.toLowerCase().replace(/\s+/g, '-')}`,
      currency,
      country,
      title,
      time,
      actual: ev.actual ? String(ev.actual) : null,
      forecast: ev.forecast ? String(ev.forecast) : null,
      previous: ev.previous ? String(ev.previous) : null,
      unit: '',
      restrictedWindowStart: time - 120,
      restrictedWindowEnd: time + 120,
      source: 'forexfactory',
      _bucket: classifyEventBucket(title, ''),
    });
  }

  // Deduplicate by (currency, bucket, timestamp within 120s)
  const deduped = [];
  for (const item of merged) {
    const dup = deduped.find(
      (existing) =>
        existing.currency === item.currency &&
        existing._bucket === item._bucket &&
        Math.abs(existing.time - item.time) <= 120
    );
    if (!dup) {
      deduped.push(item);
    } else if (dup.source === 'forexfactory' && item.source === 'tradingview') {
      Object.assign(dup, item);
    }
  }

  deduped.sort((a, b) => a.time - b.time || a.currency.localeCompare(b.currency));
  const events = deduped.map(({ _bucket, ...rest }) => rest);

  return {
    status: 200,
    payload: {
      updatedAt: Date.now(),
      events,
    },
  };
}

export function createMarketIntelMiddleware() {
  return async function marketIntelMiddleware(req, res, next) {
    const rawUrl = req.url || '/';
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, 'http://localhost');
    } catch {
      next();
      return;
    }

    const pathname = parsedUrl.pathname;
    if (!pathname.startsWith('/api/market-intel/')) {
      next();
      return;
    }

    if ((req.method || 'GET').toUpperCase() !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    try {
      if (pathname === '/api/market-intel/monitoring-list') {
        const force = parsedUrl.searchParams.get('force') === '1';
        const cache = await loadBinanceProducts(force);
        sendJson(res, 200, buildMonitoringList(cache));
        return;
      }

      if (pathname === '/api/market-intel/coin-info') {
        const symbol = parsedUrl.searchParams.get('symbol') || '';
        const force = parsedUrl.searchParams.get('force') === '1';
        const result = await handleCoinInfo(symbol, force);
        sendJson(res, result.status, result.payload);
        return;
      }

      if (pathname === '/api/market-intel/ftmo-events') {
        const currencies = parsedUrl.searchParams.get('currencies') || '';
        const from = parsedUrl.searchParams.get('from');
        const to = parsedUrl.searchParams.get('to');
        const result = await handleFtmoEvents(currencies, from, to);
        sendJson(res, result.status, result.payload);
        return;
      }

      sendJson(res, 404, { error: 'Market intel endpoint not found' });
    } catch (err) {
      sendJson(res, 502, {
        error: 'Market intel upstream error',
        detail: String(err?.message || err),
      });
    }
  };
}

export function tradeviewMarketIntelPlugin() {
  const middleware = createMarketIntelMiddleware();
  return {
    name: 'tradeview-market-intel-plugin',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
