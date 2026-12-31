import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';

const CACHE_DIR = path.resolve(process.cwd(), 'data', 'price-cache');
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_RAM_ENTRIES = 200;
const MAX_CANDLES_PER_ENTRY = 10000;
const MAX_DISK_FILES = 300;
const PRUNE_TARGET_FILES = 250;
const PRUNE_INTERVAL_MS = 60_000;

// Explicit interval tokens so '1m' (minute) and '1M' (month) never collide on Windows NTFS.
const SAFE_INTERVAL_TOKENS = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '2h': '2h',
  '4h': '4h',
  '6h': '6h',
  '12h': '12h',
  '1d': '1d',
  '3d': '3d',
  '1w': '1w',
  '1M': '1mo',
};

const VALID_SYMBOL_RE = /^[A-Z0-9._!:-]{1,64}$/;
const INTRADAY_INTERVALS = new Set(['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h']);
const MAX_INTRADAY_FUTURE_SEC = 300;

const ramCache = new Map();
const fileWriteQueues = new Map();
let dirReadyPromise = null;
let lastPruneAt = 0;
let isPruning = false;

function ensureDir() {
  if (!dirReadyPromise) {
    dirReadyPromise = fsp.mkdir(CACHE_DIR, { recursive: true }).catch((err) => {
      dirReadyPromise = null;
      throw err;
    });
  }
  return dirReadyPromise;
}

function enqueueKeyWrite(key, task) {
  const prev = fileWriteQueues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  fileWriteQueues.set(key, next);
  const cleanup = () => {
    if (fileWriteQueues.get(key) === next) {
      fileWriteQueues.delete(key);
    }
  };
  next.then(cleanup, cleanup);
  return next;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeSymbol(raw) {
  const sym = String(raw ?? '').trim().toUpperCase();
  if (!sym || sym.includes('..') || sym.includes('/') || sym.includes('\\')) return null;
  if (!VALID_SYMBOL_RE.test(sym)) return null;
  return sym;
}

function buildCacheKeyInfo(rawSymbol, rawInterval) {
  const symbol = sanitizeSymbol(rawSymbol);
  const interval = String(rawInterval ?? '').trim();
  const intervalToken = Object.prototype.hasOwnProperty.call(SAFE_INTERVAL_TOKENS, interval)
    ? SAFE_INTERVAL_TOKENS[interval]
    : null;
  if (!symbol || !intervalToken) return null;
  const safeFileSymbol = symbol
    .replace(/[^A-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 64);
  if (!safeFileSymbol) return null;
  const key = `${symbol}__${intervalToken}`;
  const fileName = `${safeFileSymbol}__${intervalToken}.json`;
  const filePath = path.resolve(CACHE_DIR, fileName);
  const dirPrefix = CACHE_DIR.endsWith(path.sep) ? CACHE_DIR : `${CACHE_DIR}${path.sep}`;
  if (!filePath.startsWith(dirPrefix)) return null;
  return { symbol, interval, intervalToken, key, filePath };
}

function getRamEntry(key) {
  const entry = ramCache.get(key);
  if (!entry) return null;
  ramCache.delete(key);
  ramCache.set(key, entry);
  return entry;
}

function setRamEntry(key, entry) {
  if (ramCache.has(key)) {
    ramCache.delete(key);
  }
  ramCache.set(key, entry);
  while (ramCache.size > MAX_RAM_ENTRIES) {
    const oldestKey = ramCache.keys().next().value;
    if (oldestKey === undefined) break;
    ramCache.delete(oldestKey);
  }
}

function sanitizeCandles(raw, interval) {
  if (!Array.isArray(raw)) return [];
  const maxTimeSec = INTRADAY_INTERVALS.has(interval)
    ? Math.floor(Date.now() / 1000) + MAX_INTRADAY_FUTURE_SEC
    : Infinity;
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i];
    if (!c || typeof c !== 'object') continue;
    const time = Number(c.time);
    const open = Number(c.open);
    const high = Number(c.high);
    const low = Number(c.low);
    const close = Number(c.close);
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      continue;
    }
    if (time > maxTimeSec) {
      continue;
    }
    const volRaw = Number(c.volume);
    const volume = Number.isFinite(volRaw) ? volRaw : 0;
    out.push({ time, open, high, low, close, volume });
  }
  return out;
}

function mergeCandles(existing, incoming) {
  // O(1) tail fast path for small ascending delta updates
  if (Array.isArray(existing) && existing.length > 0 && incoming.length > 0 && incoming.length <= 8) {
    let ascending = true;
    for (let i = 1; i < incoming.length; i += 1) {
      if (incoming[i].time < incoming[i - 1].time) {
        ascending = false;
        break;
      }
    }
    if (ascending && incoming[0].time >= existing[existing.length - 1].time) {
      const out = existing.slice();
      for (let i = 0; i < incoming.length; i += 1) {
        const c = incoming[i];
        const lastIdx = out.length - 1;
        if (c.time === out[lastIdx].time) {
          out[lastIdx] = c;
        } else {
          out.push(c);
        }
      }
      if (out.length > MAX_CANDLES_PER_ENTRY) {
        return out.slice(out.length - MAX_CANDLES_PER_ENTRY);
      }
      return out;
    }
  }

  const byTime = new Map();
  if (Array.isArray(existing)) {
    for (let i = 0; i < existing.length; i += 1) {
      const c = existing[i];
      if (c && Number.isFinite(c.time)) byTime.set(c.time, c);
    }
  }
  for (let i = 0; i < incoming.length; i += 1) {
    const c = incoming[i];
    byTime.set(c.time, c);
  }
  const merged = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  if (merged.length > MAX_CANDLES_PER_ENTRY) {
    return merged.slice(merged.length - MAX_CANDLES_PER_ENTRY);
  }
  return merged;
}

async function writeDiskEntryAtomic(keyInfo, entry) {
  await ensureDir();
  const tmpPath = `${keyInfo.filePath}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const json = JSON.stringify(entry);
  try {
    await fsp.writeFile(tmpPath, json, 'utf8');
    try {
      await fsp.rename(tmpPath, keyInfo.filePath);
    } catch (renameErr) {
      if (renameErr && (renameErr.code === 'EPERM' || renameErr.code === 'EACCES')) {
        await delay(20);
        await fsp.rename(tmpPath, keyInfo.filePath);
      } else {
        throw renameErr;
      }
    }
  } catch (err) {
    try {
      await fsp.unlink(tmpPath);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
}

async function readDiskEntry(keyInfo) {
  const fromRam = getRamEntry(keyInfo.key);
  if (fromRam) {
    const sanitized = sanitizeCandles(fromRam.candles, keyInfo.interval);
    if (sanitized.length < fromRam.candles.length) {
      if (sanitized.length === 0) {
        ramCache.delete(keyInfo.key);
        return null;
      }
      const cleaned = { ...fromRam, candles: sanitized };
      setRamEntry(keyInfo.key, cleaned);
      void enqueueKeyWrite(keyInfo.key, () => writeDiskEntryAtomic(keyInfo, cleaned)).catch(() => {
        // best-effort self-heal
      });
      return cleaned;
    }
    return fromRam;
  }

  try {
    const raw = await fsp.readFile(keyInfo.filePath, 'utf8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const rawCandles = Array.isArray(parsed.candles) ? parsed.candles : [];
    const candles = sanitizeCandles(rawCandles, keyInfo.interval);
    if (candles.length === 0) return null;
    const entry = {
      symbol: keyInfo.symbol,
      interval: keyInfo.interval,
      fetchedAt: Number.isFinite(Number(parsed.fetchedAt)) ? Number(parsed.fetchedAt) : 0,
      activeExchange:
        typeof parsed.activeExchange === 'string' && parsed.activeExchange.trim()
          ? parsed.activeExchange.trim()
          : undefined,
      candles,
    };
    if (candles.length < rawCandles.length) {
      void enqueueKeyWrite(keyInfo.key, () => writeDiskEntryAtomic(keyInfo, entry)).catch(() => {
        // best-effort self-heal
      });
    }
    setRamEntry(keyInfo.key, entry);
    return entry;
  } catch {
    return null;
  }
}

async function maybePruneDiskCache() {
  const now = Date.now();
  if (isPruning || now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  isPruning = true;
  try {
    let entries;
    try {
      entries = await fsp.readdir(CACHE_DIR);
    } catch {
      return;
    }
    const files = entries.filter((name) => name.endsWith('.json'));
    if (files.length <= MAX_DISK_FILES) return;
    const stats = [];
    for (const name of files) {
      const fullPath = path.join(CACHE_DIR, name);
      try {
        const st = await fsp.stat(fullPath);
        if (st.isFile()) {
          stats.push({ name, fullPath, mtimeMs: st.mtimeMs });
        }
      } catch {
        // ignore missing files
      }
    }
    if (stats.length <= MAX_DISK_FILES) return;
    stats.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const removeCount = stats.length - PRUNE_TARGET_FILES;
    for (let i = 0; i < removeCount; i += 1) {
      try {
        await fsp.unlink(stats[i].fullPath);
      } catch {
        // ignore
      }
    }
  } catch {
    // best-effort pruning only
  } finally {
    isPruning = false;
  }
}

function sendJson(res, statusCode, payload) {
  if (res.headersSent) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Price cache payload too large');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const text = chunks.length ? Buffer.concat(chunks).toString('utf8') : '{}';
        resolve(JSON.parse(text));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

export function createPriceCacheMiddleware() {
  return async (req, res, next) => {
    const rawUrl = req.url || '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (pathname !== '/api/price-cache' && !pathname.startsWith('/api/price-cache/')) {
      if (typeof next === 'function') next();
      return;
    }

    const method = (req.method || 'GET').toUpperCase();

    if (method === 'GET') {
      const symbol = parsedUrl.searchParams.get('symbol');
      const interval = parsedUrl.searchParams.get('interval');
      const keyInfo = buildCacheKeyInfo(symbol, interval);
      if (!keyInfo) {
        sendJson(res, 400, { error: 'Invalid symbol or interval parameter' });
        return;
      }
      const entry = await readDiskEntry(keyInfo);
      if (!entry || entry.candles.length === 0) {
        sendJson(res, 200, { hit: false });
        return;
      }
      sendJson(res, 200, {
        hit: true,
        symbol: entry.symbol,
        interval: entry.interval,
        fetchedAt: entry.fetchedAt,
        activeExchange: entry.activeExchange,
        candles: entry.candles,
      });
      return;
    }

    if (method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req, MAX_BODY_BYTES);
      } catch (err) {
        sendJson(res, err?.statusCode || 400, { error: String(err?.message || 'Bad request') });
        return;
      }

      const keyInfo = buildCacheKeyInfo(body?.symbol, body?.interval);
      if (!keyInfo) {
        sendJson(res, 400, { error: 'Invalid symbol or interval' });
        return;
      }

      const incoming = sanitizeCandles(body?.candles, keyInfo.interval);
      if (incoming.length === 0) {
        sendJson(res, 400, { error: 'No valid candles provided' });
        return;
      }

      try {
        const result = await enqueueKeyWrite(keyInfo.key, async () => {
          const existing = await readDiskEntry(keyInfo);
          const incomingExchange =
            typeof body?.activeExchange === 'string' && body.activeExchange.trim()
              ? body.activeExchange.trim()
              : undefined;
          const replace = body?.replace === true;
          const exchangeChanged = Boolean(
            existing?.activeExchange &&
              incomingExchange &&
              existing.activeExchange.toUpperCase() !== incomingExchange.toUpperCase()
          );
          const existingFiltered =
            replace || exchangeChanged
              ? undefined
              : sanitizeCandles(existing?.candles, keyInfo.interval);
          const merged =
            replace || exchangeChanged
              ? mergeCandles(undefined, incoming)
              : mergeCandles(existingFiltered, incoming);
          const incomingFetchedAt = Number(body?.fetchedAt);
          const fetchedAt =
            replace || exchangeChanged
              ? Number.isFinite(incomingFetchedAt) && incomingFetchedAt > 0
                ? incomingFetchedAt
                : Date.now()
              : Math.max(
                  existing?.fetchedAt ?? 0,
                  Number.isFinite(incomingFetchedAt) && incomingFetchedAt > 0
                    ? incomingFetchedAt
                    : Date.now()
                );
          const activeExchange = incomingExchange ?? existing?.activeExchange;

          const nextEntry = {
            symbol: keyInfo.symbol,
            interval: keyInfo.interval,
            fetchedAt,
            activeExchange,
            candles: merged,
          };

          setRamEntry(keyInfo.key, nextEntry);
          await writeDiskEntryAtomic(keyInfo, nextEntry);
          return { count: merged.length, fetchedAt };
        });

        void maybePruneDiskCache();
        sendJson(res, 200, { ok: true, count: result.count, fetchedAt: result.fetchedAt });
      } catch (err) {
        sendJson(res, 500, { error: `Failed to persist price cache: ${String(err?.message || err)}` });
      }
      return;
    }

    if (method === 'DELETE') {
      const symbol = parsedUrl.searchParams.get('symbol');
      const interval = parsedUrl.searchParams.get('interval');
      if (symbol || interval) {
        const keyInfo = buildCacheKeyInfo(symbol, interval);
        if (!keyInfo) {
          sendJson(res, 400, { error: 'Invalid symbol or interval parameter' });
          return;
        }
        ramCache.delete(keyInfo.key);
        try {
          await enqueueKeyWrite(keyInfo.key, async () => {
            try {
              await fsp.unlink(keyInfo.filePath);
            } catch (err) {
              if (!err || err.code !== 'ENOENT') throw err;
            }
          });
          sendJson(res, 200, { ok: true, cleared: 1 });
        } catch (err) {
          sendJson(res, 500, { error: `Failed to delete price cache entry: ${String(err?.message || err)}` });
        }
        return;
      }

      ramCache.clear();
      let cleared = 0;
      try {
        let names = [];
        try {
          names = await fsp.readdir(CACHE_DIR);
        } catch (err) {
          if (!err || err.code !== 'ENOENT') throw err;
        }
        const files = names.filter((name) => name.endsWith('.json'));
        for (const name of files) {
          try {
            await fsp.unlink(path.join(CACHE_DIR, name));
            cleared += 1;
          } catch {
            // ignore individual delete error
          }
        }
        sendJson(res, 200, { ok: true, cleared });
      } catch (err) {
        sendJson(res, 500, { error: `Failed to clear price cache: ${String(err?.message || err)}` });
      }
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed' });
  };
}

export function tradeviewPriceCachePlugin() {
  const middleware = createPriceCacheMiddleware();
  return {
    name: 'tradeview-price-cache-plugin',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
