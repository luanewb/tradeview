import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAuthenticatedSession, isAdminUser } from './accountPlugin.mjs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'binance-api.json');
const ORDER_LINKS_FILE = path.join(DATA_DIR, 'binance-order-links.json');
const ORDER_LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ORDER_LINKS = 500;
const MAX_BODY_BYTES = 1024 * 1024;
const RECV_WINDOW = 10000;
const BREAKEVEN_ENTRY_FEE_RATE = 0.0005; // 0.05% taker/buffer
const BREAKEVEN_EXIT_FEE_RATE = 0.0002; // 0.02% maker
const TIME_OFFSET_TTL_MS = 5 * 60 * 1000;
const EXCHANGE_INFO_TTL_MS = 10 * 60 * 1000;
const DUAL_SIDE_TTL_MS = 5 * 60 * 1000;
const ACCOUNT_CACHE_TTL_MS = 10 * 1000;
const ACCOUNT_HIGH_WEIGHT_TTL_MS = 30 * 1000;
const OPEN_ORDERS_CACHE_TTL_MS = 30 * 1000;
const USER_TRADES_CACHE_TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;

const BASE_URLS = {
  futures: {
    mainnet: 'https://fapi.binance.com',
    testnet: 'https://testnet.binancefuture.com',
  },
  spot: {
    mainnet: 'https://api.binance.com',
    testnet: 'https://testnet.binance.vision',
  },
};

const DEFAULT_CONFIG = {
  apiKey: '',
  apiSecret: '',
  mode: 'testnet',
  marketType: 'futures',
  defaultLeverage: 10,
  marginType: 'ISOLATED',
  workingType: 'MARK_PRICE',
  tpWorkingType: 'CONTRACT_PRICE',
  slWorkingType: 'MARK_PRICE',
};

const timeOffsetCache = new Map();
const exchangeInfoCache = new Map();
const dualSideCache = new Map();
const rateLimitUntilMap = new Map();
const highWeightUntilMap = new Map();
const accountCache = new Map();
const accountInflight = new Map();
const openOrdersCache = new Map();
const userTradesCache = new Map();
const lastKnownFuturesPositions = new Map();
let orderLinksMemory = null;

function isTruthyFlag(v) {
  return v === true || v === 'true' || v === 1 || v === '1';
}

function makeOrderLinkKey(market, mode, symbol, orderId) {
  return `${market}:${mode}:${normalizeSymbol(symbol)}:${String(orderId)}`;
}

function readOrderLinks() {
  if (orderLinksMemory && typeof orderLinksMemory === 'object') {
    return orderLinksMemory;
  }
  try {
    if (!fs.existsSync(ORDER_LINKS_FILE)) {
      orderLinksMemory = {};
      return orderLinksMemory;
    }
    const raw = fs.readFileSync(ORDER_LINKS_FILE, 'utf8');
    if (!raw.trim()) {
      orderLinksMemory = {};
      return orderLinksMemory;
    }
    const parsed = JSON.parse(raw);
    orderLinksMemory =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    return orderLinksMemory;
  } catch {
    orderLinksMemory = {};
    return orderLinksMemory;
  }
}

function writeOrderLinks(links) {
  const now = Date.now();
  const entries = Object.entries(links || {}).filter(
    ([, val]) =>
      val &&
      typeof val === 'object' &&
      now - Number(val.createdAt || 0) <= ORDER_LINK_TTL_MS
  );
  entries.sort((a, b) => Number(b[1].createdAt || 0) - Number(a[1].createdAt || 0));
  const pruned = Object.fromEntries(entries.slice(0, MAX_ORDER_LINKS));
  orderLinksMemory = pruned;
  try {
    ensureDir();
    const tmpPath = `${ORDER_LINKS_FILE}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
    fs.writeFileSync(tmpPath, JSON.stringify(pruned, null, 2), 'utf8');
    fs.renameSync(tmpPath, ORDER_LINKS_FILE);
  } catch {
    // ignore disk write errors; in-memory map stays up to date
  }
}

function setOrderLink(market, mode, symbol, orderId, entry) {
  const links = { ...readOrderLinks() };
  links[makeOrderLinkKey(market, mode, symbol, orderId)] = entry;
  writeOrderLinks(links);
}

function takeOrderLink(market, mode, symbol, orderId) {
  const key = makeOrderLinkKey(market, mode, symbol, orderId);
  const links = readOrderLinks();
  const existing = links[key] || null;
  if (!existing) return null;
  const next = { ...links };
  delete next[key];
  writeOrderLinks(next);
  return existing;
}

function moveOrderLink(market, mode, symbol, oldOrderId, newOrderId) {
  const oldKey = makeOrderLinkKey(market, mode, symbol, oldOrderId);
  const newKey = makeOrderLinkKey(market, mode, symbol, newOrderId);
  if (oldKey === newKey) return;
  const links = readOrderLinks();
  const existing = links[oldKey];
  if (!existing) return;
  const next = { ...links };
  delete next[oldKey];
  next[newKey] = { ...existing, createdAt: Date.now() };
  writeOrderLinks(next);
}

function pruneOrderLinksForSymbol(market, mode, symbol) {
  const prefix = `${market}:${mode}:${normalizeSymbol(symbol)}:`;
  const links = readOrderLinks();
  let changed = false;
  const next = {};
  for (const [k, v] of Object.entries(links)) {
    if (k.startsWith(prefix)) {
      changed = true;
    } else {
      next[k] = v;
    }
  }
  if (changed) {
    writeOrderLinks(next);
  }
}

function invalidateAccountCaches(mode, market) {
  if (!mode && !market) {
    accountCache.clear();
    openOrdersCache.clear();
    userTradesCache.clear();
    return;
  }
  const matches = (key) => {
    const parts = key.split(':');
    const kMarket = parts[0];
    const kMode = parts[1];
    if (market && kMarket !== market) return false;
    if (mode && kMode !== mode) return false;
    return true;
  };
  for (const k of accountCache.keys()) {
    if (matches(k)) accountCache.delete(k);
  }
  for (const k of openOrdersCache.keys()) {
    if (matches(k)) openOrdersCache.delete(k);
  }
  for (const k of userTradesCache.keys()) {
    if (matches(k)) userTradesCache.delete(k);
  }
}

function recordRateLimit(market, mode, res, data) {
  const now = Date.now();
  const fallbackMs = res.status === 418 ? 120_000 : 60_000;
  const retryAfterHeader = res.headers?.get?.('retry-after');
  const retryAfterSecHeader = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const retryAfterMs =
    Number.isFinite(retryAfterSecHeader) && retryAfterSecHeader > 0
      ? now + retryAfterSecHeader * 1000
      : 0;

  let bannedUntilMs = 0;
  const msg = typeof data?.msg === 'string' ? data.msg : '';
  const bannedMatch = msg.match(/banned until (\d{10,15})/i);
  if (bannedMatch) {
    const parsed = Number(bannedMatch[1]);
    if (Number.isFinite(parsed) && parsed > now) {
      bannedUntilMs = parsed;
    }
  }

  const untilMs = Math.max(now + fallbackMs, retryAfterMs, bannedUntilMs);
  const retryAfterSec = Math.max(1, Math.ceil((untilMs - now) / 1000));
  const untilTimeStr = new Date(untilMs).toLocaleTimeString();
  const reason =
    res.status === 418 || bannedUntilMs > 0
      ? `Binance ${market} IP banned until ${untilTimeStr} (${retryAfterSec}s cooldown).`
      : `Binance ${market} API rate-limited until ${untilTimeStr} (${retryAfterSec}s cooldown).`;

  rateLimitUntilMap.set(`${market}:${mode}`, { untilMs, reason });
  return { untilMs, retryAfterSec, reason };
}

function assertNotRateLimited(market, mode) {
  const key = `${market}:${mode}`;
  const entry = rateLimitUntilMap.get(key);
  if (!entry) return;
  const now = Date.now();
  if (entry.untilMs <= now) {
    rateLimitUntilMap.delete(key);
    return;
  }
  const retryAfterSec = Math.max(1, Math.ceil((entry.untilMs - now) / 1000));
  const err = new Error(
    `Binance ${market} API rate-limited/banned. Paused for ${retryAfterSec}s (until ${new Date(entry.untilMs).toLocaleTimeString()}).`
  );
  err.statusCode = 429;
  err.binanceCode = -1003;
  err.retryAfterSec = retryAfterSec;
  err.retryAfterMs = entry.untilMs;
  throw err;
}

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function normalizeMode(value) {
  return value === 'mainnet' ? 'mainnet' : 'testnet';
}

function normalizeMarket(value) {
  return value === 'spot' ? 'spot' : 'futures';
}

function normalizeMarginType(value) {
  return value === 'CROSSED' ? 'CROSSED' : 'ISOLATED';
}

function normalizeWorkingType(value) {
  return value === 'CONTRACT_PRICE' ? 'CONTRACT_PRICE' : 'MARK_PRICE';
}

function normalizeLeverage(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 10;
  return Math.max(1, Math.min(125, Math.round(num)));
}

function normalizeSymbol(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return s.endsWith('.P') ? s.slice(0, -2) : s;
}

function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return { ...DEFAULT_CONFIG };
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    if (!raw.trim()) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CONFIG };
    const slWorkingType =
      parsed.slWorkingType !== undefined
        ? normalizeWorkingType(parsed.slWorkingType)
        : normalizeWorkingType(parsed.workingType);
    const tpWorkingType =
      parsed.tpWorkingType !== undefined
        ? normalizeWorkingType(parsed.tpWorkingType)
        : DEFAULT_CONFIG.tpWorkingType;
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      apiSecret: typeof parsed.apiSecret === 'string' ? parsed.apiSecret.trim() : '',
      mode: normalizeMode(parsed.mode),
      marketType: normalizeMarket(parsed.marketType),
      defaultLeverage: normalizeLeverage(parsed.defaultLeverage),
      marginType: normalizeMarginType(parsed.marginType),
      workingType: slWorkingType,
      tpWorkingType,
      slWorkingType,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function writeConfig(cfg) {
  ensureDir();
  const tmpPath = `${CONFIG_FILE}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmpPath, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmpPath, CONFIG_FILE);
}

function maskApiKey(key) {
  if (!key) return '';
  if (key.length <= 8) return `${key.slice(0, 2)}****`;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function toPublicConfig(cfg) {
  return {
    configured: Boolean(cfg.apiKey && cfg.apiSecret),
    apiKeyMasked: maskApiKey(cfg.apiKey),
    mode: cfg.mode,
    marketType: cfg.marketType,
    defaultLeverage: cfg.defaultLeverage,
    marginType: cfg.marginType,
    workingType: cfg.workingType,
    tpWorkingType: cfg.tpWorkingType,
    slWorkingType: cfg.slWorkingType,
  };
}

function getBaseUrl(market, mode) {
  const m = normalizeMarket(market);
  const env = normalizeMode(mode);
  return BASE_URLS[m][env];
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('Invalid JSON payload');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON syntax');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (aborted) return;
      aborted = true;
      reject(err);
    });
  });
}

function getStepDecimals(stepStr) {
  const raw = String(stepStr || '').trim();
  if (!raw) return 0;
  // Normalize scientific notation like 1e-7
  if (/[eE]/.test(raw)) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const exp = raw.toLowerCase().split('e')[1];
    const expNum = Number(exp);
    const mantissa = raw.toLowerCase().split('e')[0];
    const fracLen = (mantissa.split('.')[1] || '').replace(/0+$/, '').length;
    return Math.max(0, fracLen - expNum);
  }
  const dotIdx = raw.indexOf('.');
  if (dotIdx === -1) return 0;
  return raw.slice(dotIdx + 1).replace(/0+$/, '').length;
}

function roundToStep(value, stepSize, mode = 'nearest') {
  const val = Number(value);
  const step = Number(stepSize);
  if (!Number.isFinite(val)) return 0;
  if (!Number.isFinite(step) || step <= 0) return val;
  const decimals = getStepDecimals(stepSize);
  const factor = Math.pow(10, Math.min(decimals, 12));
  const scaledVal = val / step;
  let units;
  if (mode === 'floor') {
    units = Math.floor(scaledVal + 1e-9);
  } else if (mode === 'ceil') {
    units = Math.ceil(scaledVal - 1e-9);
  } else {
    units = Math.round(scaledVal);
  }
  return Math.round(units * step * factor) / factor;
}

function formatByStep(value, stepSize, mode = 'nearest') {
  const rounded = roundToStep(value, stepSize, mode);
  const decimals = getStepDecimals(stepSize);
  if (decimals <= 0) return String(Math.round(rounded));
  const fixed = rounded.toFixed(Math.min(decimals, 12));
  return fixed.replace(/\.?0+$/, '') || '0';
}

function computeBreakevenPrice(entryPrice, entrySide, tickSize) {
  const entry = Number(entryPrice);
  if (!Number.isFinite(entry) || entry <= 0) return 0;
  const isBuy = String(entrySide || '').toUpperCase() === 'BUY';
  const raw = isBuy
    ? (entry * (1 + BREAKEVEN_ENTRY_FEE_RATE)) / (1 - BREAKEVEN_EXIT_FEE_RATE)
    : (entry * (1 - BREAKEVEN_ENTRY_FEE_RATE)) / (1 + BREAKEVEN_EXIT_FEE_RATE);
  return roundToStep(raw, tickSize, isBuy ? 'ceil' : 'floor');
}

function isSlOnLossSide(entrySide, slPrice, bePrice) {
  const sl = Number(slPrice);
  const be = Number(bePrice);
  if (!Number.isFinite(sl) || !Number.isFinite(be) || be <= 0) return false;
  const isBuy = String(entrySide || '').toUpperCase() === 'BUY';
  return isBuy ? sl < be - 1e-12 : sl > be + 1e-12;
}

function buildQueryString(params) {
  const entries = [];
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    entries.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return entries.join('&');
}

function signQuery(queryString, apiSecret) {
  return crypto.createHmac('sha256', apiSecret).update(queryString).digest('hex');
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseBinanceResponse(res, market, mode) {
  if (market && mode) {
    const usedWeightRaw = res.headers?.get?.('x-mbx-used-weight-1m');
    const usedWeight = usedWeightRaw ? Number(usedWeightRaw) : NaN;
    if (market === 'futures' && Number.isFinite(usedWeight) && usedWeight >= 1800) {
      highWeightUntilMap.set(`${market}:${mode}`, Date.now() + 20_000);
    }
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!res.ok) {
    const code = typeof data?.code === 'number' ? data.code : undefined;
    const msg =
      typeof data?.msg === 'string'
        ? data.msg
        : typeof data?.raw === 'string'
        ? data.raw.slice(0, 200)
        : `HTTP ${res.status}`;
    const err = new Error(code !== undefined ? `[${code}] ${msg}` : msg);
    err.statusCode = res.status;
    err.binanceCode = code;
    err.binanceMsg = msg;
    err.payload = data;
    if (market && mode && (res.status === 429 || res.status === 418 || code === -1003)) {
      const info = recordRateLimit(market, mode, res, data);
      err.retryAfterSec = info.retryAfterSec;
      err.retryAfterMs = info.untilMs;
    }
    throw err;
  }
  return data;
}

async function getTimeOffset(market, mode, forceRefresh = false) {
  assertNotRateLimited(market, mode);
  const cacheKey = `${market}:${mode}`;
  const cached = timeOffsetCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < TIME_OFFSET_TTL_MS) {
    return cached.offset;
  }
  const baseUrl = getBaseUrl(market, mode);
  const timePath = market === 'futures' ? '/fapi/v1/time' : '/api/v3/time';
  try {
    const localBefore = Date.now();
    const res = await fetchWithTimeout(`${baseUrl}${timePath}`, {
      headers: { Accept: 'application/json' },
    });
    const data = await parseBinanceResponse(res, market, mode);
    const localAfter = Date.now();
    const serverTime = Number(data?.serverTime);
    if (Number.isFinite(serverTime)) {
      const localMid = Math.round((localBefore + localAfter) / 2);
      const offset = serverTime - localMid;
      timeOffsetCache.set(cacheKey, { offset, ts: Date.now() });
      return offset;
    }
  } catch (err) {
    if (err?.binanceCode === -1003 || err?.statusCode === 429 || err?.statusCode === 418) {
      throw err;
    }
    // Fallback to 0 offset if time endpoint is unreachable
  }
  return cached?.offset ?? 0;
}

async function binancePublicRequest(market, mode, endpoint, params = {}) {
  assertNotRateLimited(market, mode);
  const baseUrl = getBaseUrl(market, mode);
  const qs = buildQueryString(params);
  const url = `${baseUrl}${endpoint}${qs ? `?${qs}` : ''}`;
  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return parseBinanceResponse(res, market, mode);
}

async function binanceSignedRequest({
  market,
  mode,
  apiKey,
  apiSecret,
  method = 'GET',
  endpoint,
  params = {},
  _retried = false,
}) {
  if (!apiKey || !apiSecret) {
    const err = new Error('Binance API key and secret are not configured.');
    err.statusCode = 400;
    throw err;
  }
  assertNotRateLimited(market, mode);
  const baseUrl = getBaseUrl(market, mode);
  const offset = await getTimeOffset(market, mode, _retried);
  const fullParams = {
    ...params,
    recvWindow: RECV_WINDOW,
    timestamp: Date.now() + offset,
  };
  const qs = buildQueryString(fullParams);
  const signature = signQuery(qs, apiSecret);
  const signedQs = `${qs}&signature=${signature}`;
  const headers = {
    'X-MBX-APIKEY': apiKey,
    Accept: 'application/json',
  };

  let url = `${baseUrl}${endpoint}`;
  let body;
  if (method === 'GET' || method === 'DELETE') {
    url = `${url}?${signedQs}`;
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = signedQs;
  }

  try {
    const res = await fetchWithTimeout(url, { method, headers, body });
    return await parseBinanceResponse(res, market, mode);
  } catch (err) {
    // Retry once on timestamp drift (-1021)
    if (!_retried && err?.binanceCode === -1021) {
      return binanceSignedRequest({
        market,
        mode,
        apiKey,
        apiSecret,
        method,
        endpoint,
        params,
        _retried: true,
      });
    }
    throw err;
  }
}

function parseSymbolFilters(symObj, market) {
  const filters = Array.isArray(symObj?.filters) ? symObj.filters : [];
  const priceFilter = filters.find((f) => f.filterType === 'PRICE_FILTER');
  const lotFilter = filters.find((f) => f.filterType === 'LOT_SIZE');
  const marketLotFilter = filters.find((f) => f.filterType === 'MARKET_LOT_SIZE');
  const notionalFilter = filters.find(
    (f) => f.filterType === 'MIN_NOTIONAL' || f.filterType === 'NOTIONAL'
  );

  const tickSize = String(priceFilter?.tickSize || '0.01');
  const stepSize = String(lotFilter?.stepSize || marketLotFilter?.stepSize || '0.001');
  const minQty = Number(lotFilter?.minQty || marketLotFilter?.minQty || 0);
  const maxQty = Number(lotFilter?.maxQty || 0);
  const minNotional = Number(
    notionalFilter?.notional ?? notionalFilter?.minNotional ?? (market === 'futures' ? 5 : 5)
  );

  return {
    symbol: symObj.symbol,
    market,
    status: symObj.status || 'TRADING',
    tickSize,
    stepSize,
    minQty: Number.isFinite(minQty) ? minQty : 0,
    maxQty: Number.isFinite(maxQty) ? maxQty : 0,
    minNotional: Number.isFinite(minNotional) ? minNotional : 5,
    pricePrecision:
      typeof symObj.pricePrecision === 'number'
        ? symObj.pricePrecision
        : getStepDecimals(tickSize),
    quantityPrecision:
      typeof symObj.quantityPrecision === 'number'
        ? symObj.quantityPrecision
        : getStepDecimals(stepSize),
  };
}

async function getExchangeInfoMap(market, mode, forceRefresh = false) {
  const cacheKey = `${market}:${mode}`;
  const cached = exchangeInfoCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < EXCHANGE_INFO_TTL_MS) {
    return cached.map;
  }
  const endpoint = market === 'futures' ? '/fapi/v1/exchangeInfo' : '/api/v3/exchangeInfo';
  const data = await binancePublicRequest(market, mode, endpoint);
  const map = new Map();
  const list = Array.isArray(data?.symbols) ? data.symbols : [];
  for (const s of list) {
    if (!s || typeof s.symbol !== 'string') continue;
    map.set(s.symbol.toUpperCase(), parseSymbolFilters(s, market));
  }
  exchangeInfoCache.set(cacheKey, { map, ts: Date.now() });
  return map;
}

async function getSymbolFilters(symbol, market, mode) {
  const norm = normalizeSymbol(symbol);
  let map = await getExchangeInfoMap(market, mode, false);
  let info = map.get(norm);
  if (!info) {
    map = await getExchangeInfoMap(market, mode, true);
    info = map.get(norm);
  }
  if (!info) {
    const err = new Error(`Symbol ${norm} not found on Binance ${market} (${mode}).`);
    err.statusCode = 400;
    throw err;
  }
  return info;
}

async function getFuturesMarkPrice(symbol, mode) {
  try {
    const data = await binancePublicRequest('futures', mode, '/fapi/v1/premiumIndex', {
      symbol: normalizeSymbol(symbol),
    });
    const p = Number(data?.markPrice ?? data?.indexPrice ?? 0);
    return Number.isFinite(p) && p > 0 ? p : undefined;
  } catch {
    return undefined;
  }
}

async function getSpotPrice(symbol, mode) {
  try {
    const data = await binancePublicRequest('spot', mode, '/api/v3/ticker/price', {
      symbol: normalizeSymbol(symbol),
    });
    const p = Number(data?.price ?? 0);
    return Number.isFinite(p) && p > 0 ? p : undefined;
  } catch {
    return undefined;
  }
}

async function getDualSidePosition(cfg, forceRefresh = false) {
  if (!cfg.apiKey || !cfg.apiSecret) return false;
  const cacheKey = `${cfg.mode}:${maskApiKey(cfg.apiKey)}`;
  const cached = dualSideCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < DUAL_SIDE_TTL_MS) {
    return cached.dual;
  }
  try {
    const res = await binanceSignedRequest({
      market: 'futures',
      mode: cfg.mode,
      apiKey: cfg.apiKey,
      apiSecret: cfg.apiSecret,
      method: 'GET',
      endpoint: '/fapi/v1/positionSide/dual',
    });
    const dual = Boolean(res?.dualSidePosition);
    dualSideCache.set(cacheKey, { dual, ts: Date.now() });
    return dual;
  } catch {
    return cached?.dual ?? false;
  }
}

async function placeFuturesConditionalOrder({
  cfg,
  symbol,
  side,
  type,
  triggerPriceStr,
  limitPriceStr,
  quantityStr,
  workingType,
  dualSidePosition,
  positionSide,
  closePosition = false,
}) {
  const hasLimitPrice = Boolean(limitPriceStr);
  const effectiveClosePosition = hasLimitPrice ? false : closePosition;

  const buildAlgoParams = (useClosePosition) => {
    const p = {
      algoType: 'CONDITIONAL',
      symbol,
      side,
      type,
      triggerPrice: triggerPriceStr,
      workingType,
    };
    if (hasLimitPrice) {
      p.price = limitPriceStr;
      p.timeInForce = 'GTC';
    }
    if (useClosePosition && !hasLimitPrice) {
      p.closePosition = 'true';
      if (dualSidePosition) p.positionSide = positionSide;
    } else {
      p.quantity = quantityStr;
      if (dualSidePosition) p.positionSide = positionSide;
      else p.reduceOnly = 'true';
    }
    return p;
  };

  const buildLegacyParams = (useClosePosition) => {
    const p = {
      symbol,
      side,
      type,
      stopPrice: triggerPriceStr,
      workingType,
    };
    if (hasLimitPrice) {
      p.price = limitPriceStr;
      p.timeInForce = 'GTC';
    }
    if (useClosePosition && !hasLimitPrice) {
      p.closePosition = 'true';
      if (dualSidePosition) p.positionSide = positionSide;
    } else {
      p.quantity = quantityStr;
      if (dualSidePosition) p.positionSide = positionSide;
      else p.reduceOnly = 'true';
    }
    return p;
  };

  try {
    const res = await binanceSignedRequest({
      market: 'futures',
      mode: cfg.mode,
      apiKey: cfg.apiKey,
      apiSecret: cfg.apiSecret,
      method: 'POST',
      endpoint: '/fapi/v1/algoOrder',
      params: buildAlgoParams(effectiveClosePosition),
    });
    return { ok: true, via: 'algo', data: res };
  } catch (algoErr) {
    const shouldFallback =
      algoErr?.statusCode === 404 ||
      algoErr?.binanceCode === -404 ||
      algoErr?.binanceCode === -1121;
    if (!shouldFallback) {
      if (algoErr?.binanceCode === -4120 || algoErr?.binanceCode === -2021) {
        return { ok: false, error: algoErr.message };
      }
      // If closePosition was rejected on /fapi/v1/algoOrder, retry with quantity + reduceOnly
      if (effectiveClosePosition && quantityStr) {
        try {
          const retryRes = await binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'POST',
            endpoint: '/fapi/v1/algoOrder',
            params: buildAlgoParams(false),
          });
          return { ok: true, via: 'algo', data: retryRes };
        } catch (retryErr) {
          return { ok: false, error: retryErr.message || algoErr.message };
        }
      }
      // If algo endpoint returned a validation error like "Order would immediately trigger", don't retry legacy
      if (algoErr?.statusCode && algoErr.statusCode >= 400 && algoErr.statusCode < 500 && algoErr.statusCode !== 404) {
        return { ok: false, error: algoErr.message };
      }
    }
    try {
      const res = await binanceSignedRequest({
        market: 'futures',
        mode: cfg.mode,
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        method: 'POST',
        endpoint: '/fapi/v1/order',
        params: buildLegacyParams(effectiveClosePosition),
      });
      return { ok: true, via: 'legacy', data: res };
    } catch (legacyErr) {
      if (effectiveClosePosition && quantityStr && legacyErr?.binanceCode !== -2021) {
        try {
          const res = await binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'POST',
            endpoint: '/fapi/v1/order',
            params: buildLegacyParams(false),
          });
          return { ok: true, via: 'legacy', data: res };
        } catch (legacyQtyErr) {
          return { ok: false, error: legacyQtyErr.message || legacyErr.message || algoErr.message };
        }
      }
      return { ok: false, error: algoErr.message || legacyErr.message };
    }
  }
}

async function cancelFuturesSingleOrder({ cfg, symbol, isAlgo, algoId, orderId }) {
  const sym = normalizeSymbol(symbol);
  if (!sym) return false;
  try {
    if (isAlgo && algoId) {
      await binanceSignedRequest({
        market: 'futures',
        mode: cfg.mode,
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        method: 'DELETE',
        endpoint: '/fapi/v1/algoOrder',
        params: { symbol: sym, algoId },
      });
      return true;
    }
    if (orderId) {
      await binanceSignedRequest({
        market: 'futures',
        mode: cfg.mode,
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        method: 'DELETE',
        endpoint: '/fapi/v1/order',
        params: { symbol: sym, orderId },
      });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function cleanupOrphanedFuturesTpSl({
  cfg,
  symbol,
  entrySide,
  positionSide = 'BOTH',
  knownPositions,
}) {
  const sym = normalizeSymbol(symbol);
  const normEntrySide = String(entrySide || '').toUpperCase();
  if (!sym || (normEntrySide !== 'BUY' && normEntrySide !== 'SELL')) {
    return { canceledCount: 0, canceledIds: [] };
  }
  const closeSide = normEntrySide === 'BUY' ? 'SELL' : 'BUY';
  const normPosSide = String(positionSide || 'BOTH').toUpperCase();

  let posList = Array.isArray(knownPositions) ? knownPositions : null;
  if (!posList) {
    try {
      const riskRes = await binanceSignedRequest({
        market: 'futures',
        mode: cfg.mode,
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        method: 'GET',
        endpoint: '/fapi/v2/positionRisk',
        params: { symbol: sym },
      });
      posList = Array.isArray(riskRes) ? riskRes : [];
    } catch {
      return { canceledCount: 0, canceledIds: [] };
    }
  }

  const hasActivePosOnSide = posList.some((p) => {
    if (!p || normalizeSymbol(p.symbol) !== sym) return false;
    let isLong = false;
    let hasQty = false;
    if (typeof p.positionAmt !== 'undefined') {
      const amt = Number(p.positionAmt ?? 0);
      hasQty = Number.isFinite(amt) && Math.abs(amt) > 0;
      isLong = amt > 0;
    } else {
      const qty = Number(p.qty ?? 0);
      hasQty = Number.isFinite(qty) && qty > 0;
      isLong = String(p.side || '').toLowerCase() === 'buy';
    }
    if (!hasQty) return false;
    const sameDir = normEntrySide === 'BUY' ? isLong : !isLong;
    if (!sameDir) return false;
    if (normPosSide !== 'BOTH') {
      return String(p.positionSide || '').toUpperCase() === normPosSide;
    }
    return true;
  });

  if (hasActivePosOnSide) {
    return { canceledCount: 0, canceledIds: [] };
  }

  let regularOpen = [];
  let algoOpen = [];
  try {
    [regularOpen, algoOpen] = await Promise.all([
      binanceSignedRequest({
        market: 'futures',
        mode: cfg.mode,
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        method: 'GET',
        endpoint: '/fapi/v1/openOrders',
        params: { symbol: sym },
      }).catch(() => []),
      binanceSignedRequest({
        market: 'futures',
        mode: cfg.mode,
        apiKey: cfg.apiKey,
        apiSecret: cfg.apiSecret,
        method: 'GET',
        endpoint: '/fapi/v1/openAlgoOrders',
        params: { symbol: sym },
      }).catch(() => []),
    ]);
  } catch {
    return { canceledCount: 0, canceledIds: [] };
  }

  const rawAlgoList = Array.isArray(algoOpen)
    ? algoOpen
    : Array.isArray(algoOpen?.orders)
    ? algoOpen.orders
    : [];
  const allOrders = [
    ...(Array.isArray(regularOpen) ? regularOpen : []).map((o) =>
      normalizeFuturesOpenOrder(o, false)
    ),
    ...rawAlgoList.map((o) => normalizeFuturesOpenOrder(o, true)),
  ].filter((o) => normalizeSymbol(o.symbol) === sym);

  const posSideMatches = (ordPosSide) =>
    normPosSide === 'BOTH' ||
    !ordPosSide ||
    String(ordPosSide).toUpperCase() === 'BOTH' ||
    String(ordPosSide).toUpperCase() === normPosSide;

  const hasRemainingEntryLimit = allOrders.some((o) => {
    const t = o.type.toUpperCase();
    return (
      !o.reduceOnly &&
      !o.closePosition &&
      !t.includes('TAKE_PROFIT') &&
      !t.includes('STOP') &&
      o.side.toUpperCase() === normEntrySide &&
      posSideMatches(o.positionSide)
    );
  });

  if (hasRemainingEntryLimit) {
    return { canceledCount: 0, canceledIds: [] };
  }

  const orphaned = allOrders.filter((o) => {
    const t = o.type.toUpperCase();
    if (!t.includes('TAKE_PROFIT') && !t.includes('STOP')) return false;
    if (o.side.toUpperCase() !== closeSide) return false;
    if (!posSideMatches(o.positionSide)) return false;
    return (
      o.reduceOnly ||
      o.closePosition ||
      (normPosSide !== 'BOTH' && String(o.positionSide || '').toUpperCase() === normPosSide)
    );
  });

  if (orphaned.length === 0) {
    return { canceledCount: 0, canceledIds: [] };
  }

  const results = await Promise.all(
    orphaned.map(async (o) => {
      const ok = await cancelFuturesSingleOrder({
        cfg,
        symbol: sym,
        isAlgo: o.isAlgo,
        algoId: o.algoId,
        orderId: o.orderId,
      });
      return ok ? o.id : null;
    })
  );
  const canceledIds = results.filter(Boolean);
  return { canceledCount: canceledIds.length, canceledIds };
}

function normalizeFuturesOpenOrder(o, isAlgo = false) {
  const triggerPrice = Number(o.triggerPrice ?? o.stopPrice ?? 0);
  const price = Number(o.price ?? 0);
  const qty = Number(o.origQty ?? o.quantity ?? 0);
  const closePosition = isTruthyFlag(o.closePosition);
  return {
    id: String(isAlgo ? o.algoId ?? o.clientAlgoId : o.orderId ?? o.clientOrderId),
    orderId: isAlgo ? undefined : o.orderId !== undefined ? String(o.orderId) : undefined,
    algoId: isAlgo ? String(o.algoId ?? '') : undefined,
    isAlgo,
    symbol: String(o.symbol || ''),
    side: String(o.side || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
    type: String(o.orderType || o.type || (isAlgo ? 'CONDITIONAL' : 'LIMIT')),
    qty: Number.isFinite(qty) ? qty : 0,
    price: Number.isFinite(price) && price > 0 ? price : triggerPrice,
    stopPrice: Number.isFinite(triggerPrice) && triggerPrice > 0 ? triggerPrice : undefined,
    reduceOnly: isTruthyFlag(o.reduceOnly) || closePosition,
    closePosition,
    positionSide: o.positionSide ? String(o.positionSide) : undefined,
    workingType:
      typeof o.workingType === 'string' && o.workingType.trim()
        ? normalizeWorkingType(o.workingType)
        : undefined,
    status: String(o.algoStatus || o.status || 'NEW'),
    time: Number(o.createTime ?? o.time ?? o.updateTime ?? Date.now()),
  };
}

export function createBinanceTradeMiddleware() {
  return async (req, res, next) => {
    const rawUrl = req.url || '';
    const qIdx = rawUrl.indexOf('?');
    const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
    if (!pathname.startsWith('/api/binance-trade/')) {
      next();
      return;
    }

    const auth = getAuthenticatedSession(req);
    if (!auth) {
      sendJson(res, 401, {
        error: 'Sign in as an admin account to access Binance Trading API.',
      });
      return;
    }
    if (!isAdminUser(auth.user)) {
      sendJson(res, 403, {
        error: 'Binance Trading API is restricted to admin accounts.',
      });
      return;
    }

    const searchParams = new URLSearchParams(qIdx === -1 ? '' : rawUrl.slice(qIdx + 1));
    const method = (req.method || 'GET').toUpperCase();

    try {
      // 1. GET config (masked)
      if (pathname === '/api/binance-trade/config' && method === 'GET') {
        sendJson(res, 200, toPublicConfig(readConfig()));
        return;
      }

      // 2. POST config
      if (pathname === '/api/binance-trade/config' && method === 'POST') {
        const body = await readJsonBody(req);
        const cur = readConfig();
        const nextSlWorkingType =
          body.slWorkingType !== undefined
            ? normalizeWorkingType(body.slWorkingType)
            : body.workingType !== undefined
              ? normalizeWorkingType(body.workingType)
              : cur.slWorkingType;
        const nextTpWorkingType =
          body.tpWorkingType !== undefined
            ? normalizeWorkingType(body.tpWorkingType)
            : cur.tpWorkingType;
        const nextCfg = {
          apiKey:
            typeof body.apiKey === 'string' && body.apiKey.trim()
              ? body.apiKey.trim()
              : cur.apiKey,
          apiSecret:
            typeof body.apiSecret === 'string' && body.apiSecret.trim()
              ? body.apiSecret.trim()
              : cur.apiSecret,
          mode: body.mode !== undefined ? normalizeMode(body.mode) : cur.mode,
          marketType:
            body.marketType !== undefined ? normalizeMarket(body.marketType) : cur.marketType,
          defaultLeverage:
            body.defaultLeverage !== undefined
              ? normalizeLeverage(body.defaultLeverage)
              : cur.defaultLeverage,
          marginType:
            body.marginType !== undefined ? normalizeMarginType(body.marginType) : cur.marginType,
          workingType: nextSlWorkingType,
          tpWorkingType: nextTpWorkingType,
          slWorkingType: nextSlWorkingType,
        };
        writeConfig(nextCfg);
        dualSideCache.clear();
        lastKnownFuturesPositions.clear();
        invalidateAccountCaches();
        sendJson(res, 200, toPublicConfig(nextCfg));
        return;
      }

      // 3. DELETE config (clear keys only)
      if (pathname === '/api/binance-trade/config' && method === 'DELETE') {
        const cur = readConfig();
        const nextCfg = { ...cur, apiKey: '', apiSecret: '' };
        writeConfig(nextCfg);
        dualSideCache.clear();
        lastKnownFuturesPositions.clear();
        invalidateAccountCaches();
        sendJson(res, 200, toPublicConfig(nextCfg));
        return;
      }

      // 4. POST test
      if (pathname === '/api/binance-trade/test' && method === 'POST') {
        const body = await readJsonBody(req);
        const saved = readConfig();
        const mode = body.mode !== undefined ? normalizeMode(body.mode) : saved.mode;
        const market =
          body.marketType !== undefined ? normalizeMarket(body.marketType) : saved.marketType;
        const apiKey =
          typeof body.apiKey === 'string' && body.apiKey.trim()
            ? body.apiKey.trim()
            : saved.apiKey;
        const apiSecret =
          typeof body.apiSecret === 'string' && body.apiSecret.trim()
            ? body.apiSecret.trim()
            : saved.apiSecret;

        if (!apiKey || !apiSecret) {
          sendJson(res, 200, {
            ok: false,
            mode,
            marketType: market,
            error: 'Please enter both API Key and API Secret.',
          });
          return;
        }

        try {
          if (market === 'futures') {
            const acc = await binanceSignedRequest({
              market: 'futures',
              mode,
              apiKey,
              apiSecret,
              method: 'GET',
              endpoint: '/fapi/v2/account',
            });
            let dualSidePosition = false;
            try {
              const dualRes = await binanceSignedRequest({
                market: 'futures',
                mode,
                apiKey,
                apiSecret,
                method: 'GET',
                endpoint: '/fapi/v1/positionSide/dual',
              });
              dualSidePosition = Boolean(dualRes?.dualSidePosition);
            } catch {
              dualSidePosition = false;
            }
            sendJson(res, 200, {
              ok: true,
              mode,
              marketType: market,
              availableBalance: Number(acc?.availableBalance ?? 0),
              walletBalance: Number(acc?.totalWalletBalance ?? 0),
              canTrade: acc?.canTrade !== false,
              dualSidePosition,
            });
            return;
          }

          const acc = await binanceSignedRequest({
            market: 'spot',
            mode,
            apiKey,
            apiSecret,
            method: 'GET',
            endpoint: '/api/v3/account',
          });
          const balances = Array.isArray(acc?.balances) ? acc.balances : [];
          const usdt = balances.find((b) => b.asset === 'USDT');
          const free = Number(usdt?.free ?? 0);
          const locked = Number(usdt?.locked ?? 0);
          sendJson(res, 200, {
            ok: true,
            mode,
            marketType: market,
            availableBalance: free,
            walletBalance: free + locked,
            canTrade: acc?.canTrade !== false,
            dualSidePosition: false,
          });
          return;
        } catch (err) {
          sendJson(res, 200, {
            ok: false,
            mode,
            marketType: market,
            error: err?.message || 'Connection failed',
          });
          return;
        }
      }

      // 5. GET symbol-info
      if (pathname === '/api/binance-trade/symbol-info' && method === 'GET') {
        const cfg = readConfig();
        const symbol = normalizeSymbol(searchParams.get('symbol') || '');
        if (!symbol) {
          sendJson(res, 400, { error: 'Missing symbol query parameter.' });
          return;
        }
        const market = searchParams.get('market')
          ? normalizeMarket(searchParams.get('market'))
          : cfg.marketType;
        const mode = searchParams.get('mode') ? normalizeMode(searchParams.get('mode')) : cfg.mode;

        const [filters, markPrice] = await Promise.all([
          getSymbolFilters(symbol, market, mode),
          market === 'futures' ? getFuturesMarkPrice(symbol, mode) : getSpotPrice(symbol, mode),
        ]);
        sendJson(res, 200, { ...filters, markPrice });
        return;
      }

      // 6. GET account
      if (pathname === '/api/binance-trade/account' && method === 'GET') {
        const cfg = readConfig();
        if (!cfg.apiKey || !cfg.apiSecret) {
          sendJson(res, 400, { error: 'Binance API is not configured.' });
          return;
        }
        const market = searchParams.get('market')
          ? normalizeMarket(searchParams.get('market'))
          : cfg.marketType;
        const activeSymbol = normalizeSymbol(searchParams.get('symbol') || '');
        const force = searchParams.get('force') === '1';
        const includeTrades = searchParams.get('includeTrades') === '1';

        assertNotRateLimited(market, cfg.mode);

        const apiKeyMask = maskApiKey(cfg.apiKey);
        const accKey = `${market}:${cfg.mode}:${apiKeyMask}`;
        const tradesKey = `${accKey}:${activeSymbol || '_all'}`;
        const now = Date.now();
        const highWeightUntil = highWeightUntilMap.get(`${market}:${cfg.mode}`) ?? 0;
        const effectiveAccountTtl =
          highWeightUntil > now ? ACCOUNT_HIGH_WEIGHT_TTL_MS : ACCOUNT_CACHE_TTL_MS;

        const cachedAcc = accountCache.get(accKey);
        const cachedTradesPre = userTradesCache.get(tradesKey);
        const hasFreshTrades =
          cachedTradesPre && now - cachedTradesPre.ts < USER_TRADES_CACHE_TTL_MS;

        if (
          !force &&
          cachedAcc &&
          now - cachedAcc.ts < effectiveAccountTtl &&
          (!includeTrades || hasFreshTrades)
        ) {
          sendJson(res, 200, cachedAcc.snapshot);
          return;
        }

        if (!force && accountInflight.has(accKey)) {
          const snapshot = await accountInflight.get(accKey);
          sendJson(res, 200, snapshot);
          return;
        }

        const loadSnapshot = async () => {
          const loadNow = Date.now();
          if (market === 'futures') {
            const cachedOrders = openOrdersCache.get(accKey);
            const needOrders =
              force || !cachedOrders || loadNow - cachedOrders.ts >= OPEN_ORDERS_CACHE_TTL_MS;

            const [acc, riskRes, loadedOpenOrders, dualSidePosition] = await Promise.all([
              binanceSignedRequest({
                market: 'futures',
                mode: cfg.mode,
                apiKey: cfg.apiKey,
                apiSecret: cfg.apiSecret,
                method: 'GET',
                endpoint: '/fapi/v2/account',
              }),
              binanceSignedRequest({
                market: 'futures',
                mode: cfg.mode,
                apiKey: cfg.apiKey,
                apiSecret: cfg.apiSecret,
                method: 'GET',
                endpoint: '/fapi/v2/positionRisk',
              }),
              needOrders
                ? Promise.all([
                    binanceSignedRequest({
                      market: 'futures',
                      mode: cfg.mode,
                      apiKey: cfg.apiKey,
                      apiSecret: cfg.apiSecret,
                      method: 'GET',
                      endpoint: '/fapi/v1/openOrders',
                    }),
                    binanceSignedRequest({
                      market: 'futures',
                      mode: cfg.mode,
                      apiKey: cfg.apiKey,
                      apiSecret: cfg.apiSecret,
                      method: 'GET',
                      endpoint: '/fapi/v1/openAlgoOrders',
                    }).catch(() => []),
                  ]).then(([openOrdersRes, algoOrdersRes]) => {
                    const regularOrders = (Array.isArray(openOrdersRes) ? openOrdersRes : []).map((o) =>
                      normalizeFuturesOpenOrder(o, false)
                    );
                    const rawAlgoList = Array.isArray(algoOrdersRes)
                      ? algoOrdersRes
                      : Array.isArray(algoOrdersRes?.orders)
                      ? algoOrdersRes.orders
                      : [];
                    const algoOrders = rawAlgoList.map((o) => normalizeFuturesOpenOrder(o, true));
                    const merged = [...regularOrders, ...algoOrders].sort((a, b) => b.time - a.time);
                    openOrdersCache.set(accKey, { orders: merged, ts: Date.now() });
                    return merged;
                  })
                : Promise.resolve(cachedOrders.orders),
              getDualSidePosition(cfg),
            ]);

            const positions = (Array.isArray(riskRes) ? riskRes : [])
              .map((p) => {
                const amt = Number(p.positionAmt ?? 0);
                if (!Number.isFinite(amt) || Math.abs(amt) <= 0) return null;
                const entryPrice = Number(p.entryPrice ?? 0);
                const markPrice = Number(p.markPrice ?? entryPrice);
                const unRealizedProfit = Number(p.unRealizedProfit ?? 0);
                const leverage = Number(p.leverage ?? 1);
                const isolatedMargin = Number(p.isolatedMargin ?? 0);
                const notional = Math.abs(amt * markPrice);
                const marginBase =
                  String(p.marginType || '').toLowerCase() === 'isolated' && isolatedMargin > 0
                    ? isolatedMargin - unRealizedProfit
                    : leverage > 0
                    ? notional / leverage
                    : 0;
                const roe = marginBase > 0 ? (unRealizedProfit / marginBase) * 100 : 0;
                return {
                  symbol: String(p.symbol),
                  side: amt > 0 ? 'buy' : 'sell',
                  positionSide: String(p.positionSide || 'BOTH'),
                  qty: Math.abs(amt),
                  entryPrice,
                  markPrice,
                  liquidationPrice: Number(p.liquidationPrice ?? 0),
                  unrealizedPnl: unRealizedProfit,
                  roe,
                  leverage,
                  marginType: String(p.marginType || 'cross').toUpperCase() === 'ISOLATED' ? 'ISOLATED' : 'CROSSED',
                  notional,
                  updateTime: Number(p.updateTime ?? Date.now()),
                };
              })
              .filter(Boolean);

            let openOrders = loadedOpenOrders;
            const prevPositions = lastKnownFuturesPositions.get(accKey);
            lastKnownFuturesPositions.set(
              accKey,
              positions.map((p) => ({
                symbol: p.symbol,
                side: p.side,
                positionSide: p.positionSide,
                qty: p.qty,
              }))
            );
            if (Array.isArray(prevPositions) && prevPositions.length > 0) {
              const makePosKey = (p) =>
                `${p.symbol.toUpperCase()}:${(p.positionSide || 'BOTH').toUpperCase()}:${p.side}`;
              const nextPosKeys = new Set(positions.map(makePosKey));
              const closedPositions = prevPositions.filter((p) => !nextPosKeys.has(makePosKey(p)));
              if (closedPositions.length > 0) {
                const cleanupResults = await Promise.all(
                  closedPositions.map((prevPos) =>
                    cleanupOrphanedFuturesTpSl({
                      cfg,
                      symbol: prevPos.symbol,
                      entrySide: prevPos.side === 'buy' ? 'BUY' : 'SELL',
                      positionSide: prevPos.positionSide,
                      knownPositions: positions,
                    }).catch(() => ({ canceledCount: 0, canceledIds: [] }))
                  )
                );
                const canceledIdSet = new Set(
                  cleanupResults.flatMap((r) => (Array.isArray(r?.canceledIds) ? r.canceledIds : []))
                );
                if (canceledIdSet.size > 0) {
                  openOrders = openOrders.filter((o) => !canceledIdSet.has(o.id));
                  openOrdersCache.set(accKey, { orders: openOrders, ts: Date.now() });
                }
              }
            }

            const cachedTrades = userTradesCache.get(tradesKey);
            const needTrades =
              (includeTrades || !cachedTrades) &&
              (force || !cachedTrades || Date.now() - cachedTrades.ts >= USER_TRADES_CACHE_TTL_MS);

            let trades = cachedTrades?.trades ?? [];
            if (needTrades) {
              // Collect recent trades for activeSymbol + open position symbols (max 3 calls)
              const tradeSymbols = new Set();
              if (activeSymbol && !activeSymbol.includes('=') && !activeSymbol.startsWith('^')) {
                tradeSymbols.add(activeSymbol);
              }
              for (const pos of positions) tradeSymbols.add(pos.symbol);
              for (const ord of openOrders) tradeSymbols.add(ord.symbol);
              const tradeTargets = Array.from(tradeSymbols).slice(0, 3);

              const tradeResults = await Promise.all(
                tradeTargets.map((sym) =>
                  binanceSignedRequest({
                    market: 'futures',
                    mode: cfg.mode,
                    apiKey: cfg.apiKey,
                    apiSecret: cfg.apiSecret,
                    method: 'GET',
                    endpoint: '/fapi/v1/userTrades',
                    params: { symbol: sym, limit: 25 },
                  }).catch(() => [])
                )
              );
              trades = tradeResults
                .flat()
                .filter((t) => t && t.id !== undefined)
                .map((t) => ({
                  id: String(t.id),
                  symbol: String(t.symbol),
                  side: String(t.side || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
                  qty: Number(t.qty ?? 0),
                  price: Number(t.price ?? 0),
                  realizedPnl: Number(t.realizedPnl ?? 0),
                  commission: Number(t.commission ?? 0),
                  commissionAsset: String(t.commissionAsset || 'USDT'),
                  time: Number(t.time ?? Date.now()),
                }))
                .sort((a, b) => b.time - a.time)
                .slice(0, 60);
              userTradesCache.set(tradesKey, { trades, ts: Date.now() });
            }

            const availableBalance = Number(acc?.availableBalance ?? 0);
            const walletBalance = Number(acc?.totalWalletBalance ?? 0);
            const unrealizedPnl = Number(acc?.totalUnrealizedProfit ?? 0);
            const equity = Number(acc?.totalMarginBalance ?? walletBalance + unrealizedPnl);

            const snapshot = {
              market: 'futures',
              mode: cfg.mode,
              availableBalance,
              walletBalance,
              unrealizedPnl,
              equity,
              dualSidePosition,
              positions,
              openOrders,
              trades,
              balances: [],
              updatedAt: Date.now(),
            };
            accountCache.set(accKey, { snapshot, ts: Date.now() });
            return snapshot;
          }

          // Spot account
          const cachedOrders = openOrdersCache.get(accKey);
          const needOrders =
            force || !cachedOrders || loadNow - cachedOrders.ts >= OPEN_ORDERS_CACHE_TTL_MS;
          const cachedTrades = userTradesCache.get(tradesKey);
          const needTrades =
            (includeTrades || !cachedTrades) &&
            (force || !cachedTrades || loadNow - cachedTrades.ts >= USER_TRADES_CACHE_TTL_MS);

          const [acc, openOrders, trades] = await Promise.all([
            binanceSignedRequest({
              market: 'spot',
              mode: cfg.mode,
              apiKey: cfg.apiKey,
              apiSecret: cfg.apiSecret,
              method: 'GET',
              endpoint: '/api/v3/account',
            }),
            needOrders
              ? binanceSignedRequest({
                  market: 'spot',
                  mode: cfg.mode,
                  apiKey: cfg.apiKey,
                  apiSecret: cfg.apiSecret,
                  method: 'GET',
                  endpoint: '/api/v3/openOrders',
                }).then((openOrdersRes) => {
                  const mapped = (Array.isArray(openOrdersRes) ? openOrdersRes : [])
                    .map((o) => ({
                      id: String(o.orderId),
                      orderId: String(o.orderId),
                      isAlgo: false,
                      symbol: String(o.symbol),
                      side: String(o.side || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
                      type: String(o.type || 'LIMIT'),
                      qty: Number(o.origQty ?? 0),
                      price: Number(o.price ?? 0) > 0 ? Number(o.price) : Number(o.stopPrice ?? 0),
                      stopPrice: Number(o.stopPrice ?? 0) > 0 ? Number(o.stopPrice) : undefined,
                      reduceOnly: false,
                      status: String(o.status || 'NEW'),
                      time: Number(o.time ?? Date.now()),
                    }))
                    .sort((a, b) => b.time - a.time);
                  openOrdersCache.set(accKey, { orders: mapped, ts: Date.now() });
                  return mapped;
                })
              : Promise.resolve(cachedOrders.orders),
            needTrades
              ? (activeSymbol
                  ? binanceSignedRequest({
                      market: 'spot',
                      mode: cfg.mode,
                      apiKey: cfg.apiKey,
                      apiSecret: cfg.apiSecret,
                      method: 'GET',
                      endpoint: '/api/v3/myTrades',
                      params: { symbol: activeSymbol, limit: 30 },
                    }).catch(() => [])
                  : Promise.resolve([])
                ).then((tradesRes) => {
                  const mapped = (Array.isArray(tradesRes) ? tradesRes : [])
                    .map((t) => ({
                      id: String(t.id),
                      symbol: String(t.symbol),
                      side: t.isBuyer ? 'buy' : 'sell',
                      qty: Number(t.qty ?? 0),
                      price: Number(t.price ?? 0),
                      realizedPnl: 0,
                      commission: Number(t.commission ?? 0),
                      commissionAsset: String(t.commissionAsset || ''),
                      time: Number(t.time ?? Date.now()),
                    }))
                    .sort((a, b) => b.time - a.time);
                  userTradesCache.set(tradesKey, { trades: mapped, ts: Date.now() });
                  return mapped;
                })
              : Promise.resolve(cachedTrades?.trades ?? []),
          ]);

          const balances = (Array.isArray(acc?.balances) ? acc.balances : [])
            .map((b) => ({
              asset: String(b.asset),
              free: Number(b.free ?? 0),
              locked: Number(b.locked ?? 0),
            }))
            .filter((b) => b.free > 0 || b.locked > 0)
            .sort((a, b) => (a.asset === 'USDT' ? -1 : b.asset === 'USDT' ? 1 : b.free + b.locked - (a.free + a.locked)));

          const usdt = balances.find((b) => b.asset === 'USDT');
          const availableBalance = usdt ? usdt.free : 0;
          const walletBalance = usdt ? usdt.free + usdt.locked : 0;

          const snapshot = {
            market: 'spot',
            mode: cfg.mode,
            availableBalance,
            walletBalance,
            unrealizedPnl: 0,
            equity: walletBalance,
            dualSidePosition: false,
            positions: [],
            openOrders,
            trades,
            balances,
            updatedAt: Date.now(),
          };
          accountCache.set(accKey, { snapshot, ts: Date.now() });
          return snapshot;
        };

        const inflightPromise = loadSnapshot().finally(() => {
          accountInflight.delete(accKey);
        });
        accountInflight.set(accKey, inflightPromise);
        const snapshot = await inflightPromise;
        sendJson(res, 200, snapshot);
        return;
      }

      // 7. POST order
      if (pathname === '/api/binance-trade/order' && method === 'POST') {
        const cfg = readConfig();
        if (!cfg.apiKey || !cfg.apiSecret) {
          sendJson(res, 400, { error: 'Binance API is not configured. Open API Settings first.' });
          return;
        }
        const body = await readJsonBody(req);
        const symbol = normalizeSymbol(body.symbol || '');
        const market = body.market ? normalizeMarket(body.market) : cfg.marketType;
        const side = String(body.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
        const orderType = String(body.type || 'LIMIT').toUpperCase() === 'MARKET' ? 'MARKET' : 'LIMIT';
        const rawQty = Number(body.quantity);
        const rawPrice = body.price !== undefined ? Number(body.price) : undefined;
        const rawTp = body.takeProfit !== undefined ? Number(body.takeProfit) : undefined;
        const rawSl = body.stopLoss !== undefined ? Number(body.stopLoss) : undefined;
        const breakevenOnSl = Boolean(body.breakevenOnSl);
        const leverage = body.leverage !== undefined ? normalizeLeverage(body.leverage) : cfg.defaultLeverage;
        const marginType = body.marginType ? normalizeMarginType(body.marginType) : cfg.marginType;
        const fallbackWorkingType = body.workingType ? normalizeWorkingType(body.workingType) : undefined;
        const tpWorkingType = body.tpWorkingType
          ? normalizeWorkingType(body.tpWorkingType)
          : (fallbackWorkingType ?? cfg.tpWorkingType);
        const slWorkingType = body.slWorkingType
          ? normalizeWorkingType(body.slWorkingType)
          : (fallbackWorkingType ?? cfg.slWorkingType);

        if (!symbol) {
          sendJson(res, 400, { error: 'Missing trading symbol.' });
          return;
        }
        if (!Number.isFinite(rawQty) || rawQty <= 0) {
          sendJson(res, 400, { error: 'Quantity must be greater than 0.' });
          return;
        }
        if (orderType === 'LIMIT' && (!Number.isFinite(rawPrice) || rawPrice <= 0)) {
          sendJson(res, 400, { error: 'Limit order requires a valid price.' });
          return;
        }

        const filters = await getSymbolFilters(symbol, market, cfg.mode);
        const qtyStr = formatByStep(rawQty, filters.stepSize, 'floor');
        const qtyNum = Number(qtyStr);
        if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum < filters.minQty) {
          sendJson(res, 400, {
            error: `Quantity ${qtyStr} is below minimum ${filters.minQty} for ${symbol}.`,
          });
          return;
        }

        const refPrice =
          orderType === 'LIMIT'
            ? rawPrice
            : (market === 'futures'
                ? await getFuturesMarkPrice(symbol, cfg.mode)
                : await getSpotPrice(symbol, cfg.mode)) ?? rawPrice ?? 0;

        const priceStr =
          orderType === 'LIMIT' ? formatByStep(rawPrice, filters.tickSize, 'nearest') : undefined;
        const priceNum = priceStr ? Number(priceStr) : refPrice;

        if (refPrice > 0 && qtyNum * refPrice < filters.minNotional) {
          sendJson(res, 400, {
            error: `Order value $${(qtyNum * refPrice).toFixed(2)} is below minimum notional $${filters.minNotional} for ${symbol}.`,
          });
          return;
        }

        const warnings = [];

        if (market === 'futures') {
          const dualSidePosition = await getDualSidePosition(cfg);
          const positionSide = side === 'BUY' ? 'LONG' : 'SHORT';

          // Best-effort marginType & leverage setup
          try {
            await binanceSignedRequest({
              market: 'futures',
              mode: cfg.mode,
              apiKey: cfg.apiKey,
              apiSecret: cfg.apiSecret,
              method: 'POST',
              endpoint: '/fapi/v1/marginType',
              params: { symbol, marginType },
            });
          } catch (mErr) {
            if (mErr?.binanceCode !== -4046 && mErr?.binanceCode !== -4048) {
              warnings.push(`Margin mode note: ${mErr?.binanceMsg || mErr?.message}`);
            }
          }

          try {
            await binanceSignedRequest({
              market: 'futures',
              mode: cfg.mode,
              apiKey: cfg.apiKey,
              apiSecret: cfg.apiSecret,
              method: 'POST',
              endpoint: '/fapi/v1/leverage',
              params: { symbol, leverage },
            });
          } catch (lErr) {
            warnings.push(`Leverage note: ${lErr?.binanceMsg || lErr?.message}`);
          }

          const orderParams = {
            symbol,
            side,
            type: orderType,
            quantity: qtyStr,
          };
          if (orderType === 'LIMIT') {
            orderParams.price = priceStr;
            orderParams.timeInForce = 'GTC';
          }
          if (dualSidePosition) {
            orderParams.positionSide = positionSide;
          }

          const mainOrder = await binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'POST',
            endpoint: '/fapi/v1/order',
            params: orderParams,
          });

          const closeSide = side === 'BUY' ? 'SELL' : 'BUY';
          let tpOrder = null;
          let slOrder = null;
          const linkedChildren = [];
          const useClosePosition = orderType === 'MARKET';

          if (Number.isFinite(rawTp) && rawTp > 0) {
            const tpStr = formatByStep(rawTp, filters.tickSize, 'nearest');
            const tpRes = await placeFuturesConditionalOrder({
              cfg,
              symbol,
              side: closeSide,
              type: 'TAKE_PROFIT_MARKET',
              triggerPriceStr: tpStr,
              quantityStr: qtyStr,
              workingType: tpWorkingType,
              dualSidePosition,
              positionSide,
              closePosition: useClosePosition,
            });
            if (tpRes.ok) {
              tpOrder = tpRes.data;
              linkedChildren.push({
                kind: 'tp',
                isAlgo: tpRes.via === 'algo',
                algoId: tpRes.via === 'algo' ? String(tpRes.data?.algoId ?? '') : undefined,
                orderId: tpRes.via !== 'algo' ? String(tpRes.data?.orderId ?? '') : undefined,
              });
            } else {
              warnings.push(`TP failed: ${tpRes.error}`);
            }
          }

          if (Number.isFinite(rawSl) && rawSl > 0) {
            const slStr = formatByStep(rawSl, filters.tickSize, 'nearest');
            const slNum = Number(slStr);
            const entryRef =
              orderType === 'LIMIT'
                ? priceNum
                : Number(mainOrder?.avgPrice) > 0
                ? Number(mainOrder.avgPrice)
                : refPrice;
            let useBeStop = false;
            let bePriceStr = undefined;
            if (breakevenOnSl && Number.isFinite(entryRef) && entryRef > 0) {
              const bePrice = computeBreakevenPrice(entryRef, side, filters.tickSize);
              if (bePrice > 0 && isSlOnLossSide(side, slNum, bePrice)) {
                useBeStop = true;
                bePriceStr = formatByStep(bePrice, filters.tickSize, side === 'BUY' ? 'ceil' : 'floor');
              }
            }
            const slRes = await placeFuturesConditionalOrder({
              cfg,
              symbol,
              side: closeSide,
              type: useBeStop ? 'STOP' : 'STOP_MARKET',
              triggerPriceStr: slStr,
              limitPriceStr: useBeStop ? bePriceStr : undefined,
              quantityStr: qtyStr,
              workingType: slWorkingType,
              dualSidePosition,
              positionSide,
              closePosition: useBeStop ? false : useClosePosition,
            });
            if (slRes.ok) {
              slOrder = slRes.data;
              linkedChildren.push({
                kind: 'sl',
                isAlgo: slRes.via === 'algo',
                algoId: slRes.via === 'algo' ? String(slRes.data?.algoId ?? '') : undefined,
                orderId: slRes.via !== 'algo' ? String(slRes.data?.orderId ?? '') : undefined,
              });
            } else {
              warnings.push(
                useBeStop ? `SL→BE failed: ${slRes.error}` : `SL failed: ${slRes.error}`
              );
            }
          }

          if (orderType === 'LIMIT' && mainOrder?.orderId !== undefined && linkedChildren.length > 0) {
            setOrderLink('futures', cfg.mode, symbol, String(mainOrder.orderId), {
              symbol,
              market: 'futures',
              mode: cfg.mode,
              entrySide: side,
              positionSide: dualSidePosition ? positionSide : 'BOTH',
              qty: qtyNum,
              createdAt: Date.now(),
              children: linkedChildren,
            });
          }

          invalidateAccountCaches(cfg.mode, 'futures');
          sendJson(res, 200, {
            ok: true,
            market: 'futures',
            mode: cfg.mode,
            symbol,
            side,
            type: orderType,
            quantity: qtyNum,
            price: priceNum,
            leverage,
            order: mainOrder,
            tpOrder,
            slOrder,
            warnings,
          });
          return;
        }

        // Spot execution
        const spotParams = {
          symbol,
          side,
          type: orderType,
          quantity: qtyStr,
        };
        if (orderType === 'LIMIT') {
          spotParams.price = priceStr;
          spotParams.timeInForce = 'GTC';
        }
        const mainOrder = await binanceSignedRequest({
          market: 'spot',
          mode: cfg.mode,
          apiKey: cfg.apiKey,
          apiSecret: cfg.apiSecret,
          method: 'POST',
          endpoint: '/api/v3/order',
          params: spotParams,
        });

        let tpOrder = null;
        let slOrder = null;
        const hasTp = Number.isFinite(rawTp) && rawTp > 0;
        const hasSl = Number.isFinite(rawSl) && rawSl > 0;

        if (side === 'BUY' && (hasTp || hasSl)) {
          if (orderType === 'LIMIT') {
            warnings.push('Spot TP/SL cannot be pre-attached before a Limit Buy order fills.');
          } else {
            const execQty = Number(mainOrder?.executedQty ?? qtyNum);
            // Slightly trim 0.1% buffer when commission is paid in base asset
            const exitQtyStr = formatByStep(execQty * 0.999, filters.stepSize, 'floor');
            const exitQtyNum = Number(exitQtyStr);
            if (exitQtyNum >= filters.minQty) {
              if (hasTp && hasSl) {
                try {
                  const tpStr = formatByStep(rawTp, filters.tickSize, 'nearest');
                  const slTriggerStr = formatByStep(rawSl, filters.tickSize, 'nearest');
                  const slLimitStr = formatByStep(rawSl * 0.998, filters.tickSize, 'floor');
                  const ocoRes = await binanceSignedRequest({
                    market: 'spot',
                    mode: cfg.mode,
                    apiKey: cfg.apiKey,
                    apiSecret: cfg.apiSecret,
                    method: 'POST',
                    endpoint: '/api/v3/orderList/oco',
                    params: {
                      symbol,
                      side: 'SELL',
                      quantity: exitQtyStr,
                      aboveType: 'LIMIT_MAKER',
                      abovePrice: tpStr,
                      belowType: 'STOP_LOSS_LIMIT',
                      belowStopPrice: slTriggerStr,
                      belowPrice: slLimitStr,
                      belowTimeInForce: 'GTC',
                    },
                  });
                  tpOrder = ocoRes;
                  slOrder = ocoRes;
                } catch (ocoErr) {
                  warnings.push(`Spot OCO TP/SL failed: ${ocoErr?.message}`);
                }
              } else if (hasTp) {
                try {
                  const tpStr = formatByStep(rawTp, filters.tickSize, 'nearest');
                  tpOrder = await binanceSignedRequest({
                    market: 'spot',
                    mode: cfg.mode,
                    apiKey: cfg.apiKey,
                    apiSecret: cfg.apiSecret,
                    method: 'POST',
                    endpoint: '/api/v3/order',
                    params: {
                      symbol,
                      side: 'SELL',
                      type: 'LIMIT',
                      timeInForce: 'GTC',
                      quantity: exitQtyStr,
                      price: tpStr,
                    },
                  });
                } catch (e) {
                  warnings.push(`Spot TP failed: ${e?.message}`);
                }
              } else if (hasSl) {
                try {
                  const slTriggerStr = formatByStep(rawSl, filters.tickSize, 'nearest');
                  const slLimitStr = formatByStep(rawSl * 0.998, filters.tickSize, 'floor');
                  slOrder = await binanceSignedRequest({
                    market: 'spot',
                    mode: cfg.mode,
                    apiKey: cfg.apiKey,
                    apiSecret: cfg.apiSecret,
                    method: 'POST',
                    endpoint: '/api/v3/order',
                    params: {
                      symbol,
                      side: 'SELL',
                      type: 'STOP_LOSS_LIMIT',
                      timeInForce: 'GTC',
                      quantity: exitQtyStr,
                      stopPrice: slTriggerStr,
                      price: slLimitStr,
                    },
                  });
                } catch (e) {
                  warnings.push(`Spot SL failed: ${e?.message}`);
                }
              }
            } else {
              warnings.push('Executed Spot qty is below minimum lot size for TP/SL order.');
            }
          }
        }

        invalidateAccountCaches(cfg.mode, 'spot');
        sendJson(res, 200, {
          ok: true,
          market: 'spot',
          mode: cfg.mode,
          symbol,
          side,
          type: orderType,
          quantity: qtyNum,
          price: priceNum,
          order: mainOrder,
          tpOrder,
          slOrder,
          warnings,
        });
        return;
      }

      // 8. POST close-position (Futures)
      if (pathname === '/api/binance-trade/close-position' && method === 'POST') {
        const cfg = readConfig();
        if (!cfg.apiKey || !cfg.apiSecret) {
          sendJson(res, 400, { error: 'Binance API is not configured.' });
          return;
        }
        const body = await readJsonBody(req);
        const symbol = normalizeSymbol(body.symbol || '');
        if (!symbol) {
          sendJson(res, 400, { error: 'Missing symbol.' });
          return;
        }
        const dualSidePosition = await getDualSidePosition(cfg);
        const filters = await getSymbolFilters(symbol, 'futures', cfg.mode);

        // Fetch fresh position size if needed
        const riskRes = await binanceSignedRequest({
          market: 'futures',
          mode: cfg.mode,
          apiKey: cfg.apiKey,
          apiSecret: cfg.apiSecret,
          method: 'GET',
          endpoint: '/fapi/v2/positionRisk',
          params: { symbol },
        });
        const list = Array.isArray(riskRes) ? riskRes : [];
        const targetPos = list.find((p) => {
          const amt = Number(p.positionAmt ?? 0);
          if (Math.abs(amt) <= 0) return false;
          if (body.positionSide && String(body.positionSide) !== 'BOTH') {
            return String(p.positionSide) === String(body.positionSide);
          }
          return true;
        });

        if (!targetPos) {
          sendJson(res, 400, { error: `No open position found for ${symbol}.` });
          return;
        }

        const amt = Number(targetPos.positionAmt);
        const closeSide = amt > 0 ? 'SELL' : 'BUY';
        const reqQty = body.quantity ? Number(body.quantity) : Math.abs(amt);
        const closeQtyStr = formatByStep(Math.min(Math.abs(amt), reqQty), filters.stepSize, 'floor');

        const closeParams = {
          symbol,
          side: closeSide,
          type: 'MARKET',
          quantity: closeQtyStr,
        };
        if (dualSidePosition) {
          closeParams.positionSide = String(targetPos.positionSide || (amt > 0 ? 'LONG' : 'SHORT'));
        } else {
          closeParams.reduceOnly = 'true';
        }

        const order = await binanceSignedRequest({
          market: 'futures',
          mode: cfg.mode,
          apiKey: cfg.apiKey,
          apiSecret: cfg.apiSecret,
          method: 'POST',
          endpoint: '/fapi/v1/order',
          params: closeParams,
        });

        if (body.cancelOpenOrders !== false) {
          await binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'DELETE',
            endpoint: '/fapi/v1/allOpenOrders',
            params: { symbol },
          }).catch(() => null);
          await binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'DELETE',
            endpoint: '/fapi/v1/algoOpenOrders',
            params: { symbol },
          }).catch(() => null);
          pruneOrderLinksForSymbol('futures', cfg.mode, symbol);
        }

        invalidateAccountCaches(cfg.mode, 'futures');
        sendJson(res, 200, { ok: true, order });
        return;
      }

      // 9. PUT order (modify pending Limit order price)
      if (pathname === '/api/binance-trade/order' && method === 'PUT') {
        const cfg = readConfig();
        if (!cfg.apiKey || !cfg.apiSecret) {
          sendJson(res, 400, { error: 'Binance API is not configured.' });
          return;
        }
        const body = await readJsonBody(req);
        const symbol = normalizeSymbol(body.symbol || '');
        const market = body.market ? normalizeMarket(body.market) : cfg.marketType;
        const orderId = body.orderId ? String(body.orderId) : '';
        const side = String(body.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
        const rawQty = Number(body.quantity);
        const rawPrice = Number(body.price);

        if (!symbol || !orderId) {
          sendJson(res, 400, { error: 'Missing symbol or orderId.' });
          return;
        }
        if (!Number.isFinite(rawQty) || rawQty <= 0 || !Number.isFinite(rawPrice) || rawPrice <= 0) {
          sendJson(res, 400, { error: 'Invalid quantity or price.' });
          return;
        }

        const filters = await getSymbolFilters(symbol, market, cfg.mode);
        const qtyStr = formatByStep(rawQty, filters.stepSize, 'floor');
        const priceStr = formatByStep(rawPrice, filters.tickSize, 'nearest');
        const qtyNum = Number(qtyStr);
        const priceNum = Number(priceStr);
        if (qtyNum < filters.minQty || qtyNum <= 0) {
          sendJson(res, 400, {
            error: `Quantity ${qtyStr} is below minimum ${filters.minQty} for ${symbol}.`,
          });
          return;
        }

        let order = null;
        if (market === 'futures') {
          try {
            order = await binanceSignedRequest({
              market: 'futures',
              mode: cfg.mode,
              apiKey: cfg.apiKey,
              apiSecret: cfg.apiSecret,
              method: 'PUT',
              endpoint: '/fapi/v1/order',
              params: { symbol, orderId, side, quantity: qtyStr, price: priceStr },
            });
          } catch {
            // Fallback: cancel & replace
            const dualSidePosition = await getDualSidePosition(cfg);
            const positionSide = side === 'BUY' ? 'LONG' : 'SHORT';
            await binanceSignedRequest({
              market: 'futures',
              mode: cfg.mode,
              apiKey: cfg.apiKey,
              apiSecret: cfg.apiSecret,
              method: 'DELETE',
              endpoint: '/fapi/v1/order',
              params: { symbol, orderId },
            }).catch(() => null);
            const replaceParams = {
              symbol,
              side,
              type: 'LIMIT',
              timeInForce: 'GTC',
              quantity: qtyStr,
              price: priceStr,
            };
            if (dualSidePosition) replaceParams.positionSide = positionSide;
            order = await binanceSignedRequest({
              market: 'futures',
              mode: cfg.mode,
              apiKey: cfg.apiKey,
              apiSecret: cfg.apiSecret,
              method: 'POST',
              endpoint: '/fapi/v1/order',
              params: replaceParams,
            });
            if (order?.orderId !== undefined && String(order.orderId) !== String(orderId)) {
              moveOrderLink('futures', cfg.mode, symbol, String(orderId), String(order.orderId));
            }
          }
        } else {
          await binanceSignedRequest({
            market: 'spot',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'DELETE',
            endpoint: '/api/v3/order',
            params: { symbol, orderId },
          });
          order = await binanceSignedRequest({
            market: 'spot',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'POST',
            endpoint: '/api/v3/order',
            params: {
              symbol,
              side,
              type: 'LIMIT',
              timeInForce: 'GTC',
              quantity: qtyStr,
              price: priceStr,
            },
          });
        }

        invalidateAccountCaches(cfg.mode, market);
        sendJson(res, 200, { ok: true, order, price: priceNum });
        return;
      }

      // 10. POST position-tpsl (Futures: set, move, or remove conditional TP/SL order)
      if (pathname === '/api/binance-trade/position-tpsl' && method === 'POST') {
        const cfg = readConfig();
        if (!cfg.apiKey || !cfg.apiSecret) {
          sendJson(res, 400, { error: 'Binance API is not configured.' });
          return;
        }
        const body = await readJsonBody(req);
        const symbol = normalizeSymbol(body.symbol || '');
        const market = body.market ? normalizeMarket(body.market) : 'futures';
        if (market !== 'futures') {
          sendJson(res, 400, {
            error: 'Setting/moving position TP/SL from chart is only supported for Binance Futures.',
          });
          return;
        }
        const posSide = String(body.side || 'buy').toLowerCase() === 'sell' ? 'sell' : 'buy';
        const kind = body.kind === 'sl' ? 'sl' : 'tp';
        const rawQty = Number(body.quantity);
        const rawPrice = body.price === null || body.price === undefined ? null : Number(body.price);
        const rawEntryPrice = body.entryPrice !== undefined ? Number(body.entryPrice) : undefined;
        const breakevenOnSl = Boolean(body.breakevenOnSl);
        const workingType = body.workingType
          ? normalizeWorkingType(body.workingType)
          : kind === 'tp'
            ? cfg.tpWorkingType
            : cfg.slWorkingType;

        if (!symbol) {
          sendJson(res, 400, { error: 'Missing symbol.' });
          return;
        }
        if (rawPrice !== null && (!Number.isFinite(rawPrice) || rawPrice <= 0)) {
          sendJson(res, 400, { error: 'Invalid TP/SL price.' });
          return;
        }
        if (rawPrice !== null && (!Number.isFinite(rawQty) || rawQty <= 0)) {
          sendJson(res, 400, { error: 'Invalid position quantity.' });
          return;
        }

        const filters = await getSymbolFilters(symbol, 'futures', cfg.mode);
        const dualSidePosition = await getDualSidePosition(cfg);
        const hedgePositionSide =
          body.positionSide && String(body.positionSide) !== 'BOTH'
            ? String(body.positionSide)
            : posSide === 'buy'
            ? 'LONG'
            : 'SHORT';

        // Cancel existing conditional orders of the same kind & side
        const matchType = (t) => {
          const upper = String(t || '').toUpperCase();
          return kind === 'tp'
            ? upper.includes('TAKE_PROFIT')
            : upper === 'STOP' || upper === 'STOP_MARKET' || upper === 'STOP_LOSS';
        };
        const matchPosSide = (pSide) => {
          if (!dualSidePosition) return true;
          return !pSide || String(pSide) === 'BOTH' || String(pSide) === hedgePositionSide;
        };

        const [regularOpen, algoOpen] = await Promise.all([
          binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'GET',
            endpoint: '/fapi/v1/openOrders',
            params: { symbol },
          }).catch(() => []),
          binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'GET',
            endpoint: '/fapi/v1/openAlgoOrders',
            params: { symbol },
          }).catch(() => []),
        ]);

        const regList = Array.isArray(regularOpen) ? regularOpen : [];
        const algoList = Array.isArray(algoOpen?.orders)
          ? algoOpen.orders
          : Array.isArray(algoOpen)
          ? algoOpen
          : [];

        await Promise.all([
          ...regList
            .filter((o) => matchType(o?.type) && matchPosSide(o?.positionSide))
            .map((o) =>
              binanceSignedRequest({
                market: 'futures',
                mode: cfg.mode,
                apiKey: cfg.apiKey,
                apiSecret: cfg.apiSecret,
                method: 'DELETE',
                endpoint: '/fapi/v1/order',
                params: { symbol, orderId: o.orderId },
              }).catch(() => null)
            ),
          ...algoList
            .filter((o) => matchType(o?.orderType || o?.type) && matchPosSide(o?.positionSide))
            .map((o) =>
              binanceSignedRequest({
                market: 'futures',
                mode: cfg.mode,
                apiKey: cfg.apiKey,
                apiSecret: cfg.apiSecret,
                method: 'DELETE',
                endpoint: '/fapi/v1/algoOrder',
                params: { symbol, algoId: o.algoId },
              }).catch(() => null)
            ),
        ]);

        let placedOrder = null;
        let useBeStop = false;
        let bePriceStr = undefined;
        if (rawPrice !== null) {
          const triggerPriceStr = formatByStep(rawPrice, filters.tickSize, 'nearest');
          const qtyStr = formatByStep(rawQty, filters.stepSize, 'floor');
          const closeSide = posSide === 'buy' ? 'SELL' : 'BUY';
          const entrySide = posSide === 'buy' ? 'BUY' : 'SELL';

          if (kind === 'sl' && breakevenOnSl) {
            let entryPrice =
              rawEntryPrice !== undefined && Number.isFinite(rawEntryPrice) && rawEntryPrice > 0
                ? rawEntryPrice
                : 0;
            if (entryPrice <= 0) {
              try {
                const riskRes = await binanceSignedRequest({
                  market: 'futures',
                  mode: cfg.mode,
                  apiKey: cfg.apiKey,
                  apiSecret: cfg.apiSecret,
                  method: 'GET',
                  endpoint: '/fapi/v2/positionRisk',
                  params: { symbol },
                });
                const list = Array.isArray(riskRes) ? riskRes : [];
                const targetPos = list.find((p) => {
                  const amt = Number(p.positionAmt ?? 0);
                  if (Math.abs(amt) <= 0) return false;
                  if (dualSidePosition && body.positionSide && String(body.positionSide) !== 'BOTH') {
                    return String(p.positionSide) === String(body.positionSide);
                  }
                  return true;
                });
                entryPrice = Number(targetPos?.entryPrice ?? 0);
              } catch {
                entryPrice = 0;
              }
            }
            if (entryPrice > 0) {
              const bePrice = computeBreakevenPrice(entryPrice, entrySide, filters.tickSize);
              const slNum = Number(triggerPriceStr);
              if (bePrice > 0 && isSlOnLossSide(entrySide, slNum, bePrice)) {
                useBeStop = true;
                bePriceStr = formatByStep(bePrice, filters.tickSize, entrySide === 'BUY' ? 'ceil' : 'floor');
              }
            }
          }

          const placeRes = await placeFuturesConditionalOrder({
            cfg,
            symbol,
            side: closeSide,
            type: kind === 'tp' ? 'TAKE_PROFIT_MARKET' : useBeStop ? 'STOP' : 'STOP_MARKET',
            triggerPriceStr,
            limitPriceStr: useBeStop ? bePriceStr : undefined,
            quantityStr: qtyStr,
            workingType,
            dualSidePosition,
            positionSide: hedgePositionSide,
            closePosition: useBeStop ? false : true,
          });
          if (!placeRes.ok) {
            sendJson(res, 400, { error: placeRes.error || `Failed to place ${kind.toUpperCase()} order.` });
            return;
          }
          placedOrder = placeRes.data;
        }

        invalidateAccountCaches(cfg.mode, 'futures');
        sendJson(res, 200, {
          ok: true,
          order: placedOrder,
          orderMode: kind === 'sl' ? (useBeStop ? 'breakeven_stop_limit' : 'stop_market') : undefined,
          breakevenPrice: useBeStop && bePriceStr ? Number(bePriceStr) : undefined,
        });
        return;
      }

      // 11. DELETE order
      if (pathname === '/api/binance-trade/order' && method === 'DELETE') {
        const cfg = readConfig();
        if (!cfg.apiKey || !cfg.apiSecret) {
          sendJson(res, 400, { error: 'Binance API is not configured.' });
          return;
        }
        const body = await readJsonBody(req).catch(() => ({}));
        const symbol = normalizeSymbol(body.symbol || searchParams.get('symbol') || '');
        const market = normalizeMarket(body.market || searchParams.get('market') || cfg.marketType);
        const orderId = body.orderId || searchParams.get('orderId');
        const algoId = body.algoId || searchParams.get('algoId');

        if (!symbol) {
          sendJson(res, 400, { error: 'Missing symbol.' });
          return;
        }

        if (market === 'futures' && algoId) {
          const data = await binanceSignedRequest({
            market: 'futures',
            mode: cfg.mode,
            apiKey: cfg.apiKey,
            apiSecret: cfg.apiSecret,
            method: 'DELETE',
            endpoint: '/fapi/v1/algoOrder',
            params: { symbol, algoId },
          });
          invalidateAccountCaches(cfg.mode, 'futures');
          sendJson(res, 200, { ok: true, data });
          return;
        }

        if (!orderId) {
          sendJson(res, 400, { error: 'Missing orderId or algoId.' });
          return;
        }

        const endpoint = market === 'futures' ? '/fapi/v1/order' : '/api/v3/order';
        const data = await binanceSignedRequest({
          market,
          mode: cfg.mode,
          apiKey: cfg.apiKey,
          apiSecret: cfg.apiSecret,
          method: 'DELETE',
          endpoint,
          params: { symbol, orderId },
        });
        let canceledLinkedCount = 0;
        if (market === 'futures') {
          const link = takeOrderLink('futures', cfg.mode, symbol, String(orderId));
          if (link && Array.isArray(link.children) && link.children.length > 0) {
            const childResults = await Promise.all(
              link.children.map((child) =>
                cancelFuturesSingleOrder({
                  cfg,
                  symbol,
                  isAlgo: Boolean(child.isAlgo),
                  algoId: child.algoId,
                  orderId: child.orderId,
                })
              )
            );
            canceledLinkedCount = childResults.filter(Boolean).length;
          } else {
            const canceledType = String(data?.type || '').toUpperCase();
            const isEntryOrder =
              !isTruthyFlag(data?.reduceOnly) &&
              !isTruthyFlag(data?.closePosition) &&
              !canceledType.includes('STOP') &&
              !canceledType.includes('TAKE_PROFIT');
            if (isEntryOrder) {
              const cleanup = await cleanupOrphanedFuturesTpSl({
                cfg,
                symbol,
                entrySide: data?.side,
                positionSide: data?.positionSide || 'BOTH',
              });
              canceledLinkedCount = cleanup.canceledCount;
            }
          }
        }
        invalidateAccountCaches(cfg.mode, market);
        sendJson(res, 200, { ok: true, data, canceledLinkedCount });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const status =
        typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      if (err?.retryAfterSec) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
      }
      sendJson(res, status, {
        error: String(err?.message || 'Binance trade proxy error'),
        code: err?.binanceCode,
        retryAfterSec: err?.retryAfterSec,
        retryAfterMs: err?.retryAfterMs,
      });
    }
  };
}

export function tradeviewBinanceTradePlugin() {
  const middleware = createBinanceTradeMiddleware();
  return {
    name: 'tradeview-binance-trade-plugin',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
