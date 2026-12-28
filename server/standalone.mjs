import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

// Ensure module-level DATA_DIR in accountPlugin.mjs and binanceTradePlugin.mjs
// always resolves to <APP_ROOT>/data regardless of where the process was launched from.
process.chdir(APP_ROOT);

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number.parseInt(process.env.PORT || '5173', 10) || 5173;
const DIST_DIR = path.resolve(process.env.DIST_DIR || path.join(APP_ROOT, 'dist'));
const MAX_PROXY_BODY_BYTES = 15 * 1024 * 1024;
const PROXY_TIMEOUT_MS = 20000;

const { createAccountMiddleware, closeAllProfileEventStreams } = await import('./accountPlugin.mjs');
const { createBinanceTradeMiddleware } = await import('./binanceTradePlugin.mjs');
const { createSnapshotMiddleware } = await import('./snapshotPlugin.mjs');
const { createPriceCacheMiddleware } = await import('./priceCachePlugin.mjs');
const { createMarketIntelMiddleware } = await import('./marketIntelPlugin.mjs');

const accountMiddleware = createAccountMiddleware();
const binanceTradeMiddleware = createBinanceTradeMiddleware();
const snapshotMiddleware = createSnapshotMiddleware();
const priceCacheMiddleware = createPriceCacheMiddleware();
const marketIntelMiddleware = createMarketIntelMiddleware();

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

const PROXY_ROUTES = [
  {
    prefix: '/api/yahoo2',
    target: 'https://query2.finance.yahoo.com',
    headers: { 'User-Agent': DEFAULT_BROWSER_UA, Accept: 'application/json' },
  },
  {
    prefix: '/api/yahoo',
    target: 'https://query1.finance.yahoo.com',
    headers: { 'User-Agent': DEFAULT_BROWSER_UA, Accept: 'application/json' },
  },
  {
    prefix: '/api/twelvedata',
    target: 'https://api.twelvedata.com',
    headers: { Accept: 'application/json' },
  },
  {
    prefix: '/api/fxcm-rates',
    target: 'https://rates.fxcm.com',
    headers: { Accept: 'application/xml, text/xml, */*' },
  },
  {
    prefix: '/api/binance-fapi',
    target: 'https://fapi.binance.com',
    headers: { Accept: 'application/json' },
  },
  {
    prefix: '/api/binance-dapi',
    target: 'https://dapi.binance.com',
    headers: { Accept: 'application/json' },
  },
  {
    prefix: '/api/binance-spot2',
    target: 'https://api.binance.com',
    headers: { Accept: 'application/json' },
  },
  {
    prefix: '/api/binance-spot',
    target: 'https://data-api.binance.vision',
    headers: { Accept: 'application/json' },
  },
  {
    prefix: '/api/telegram',
    target: 'https://api.telegram.org',
    headers: { Accept: 'application/json' },
  },
  {
    prefix: '/api/tv-search',
    target: 'https://symbol-search.tradingview.com',
    headers: {
      Origin: 'https://www.tradingview.com',
      Referer: 'https://www.tradingview.com/',
      'User-Agent': DEFAULT_BROWSER_UA,
      Accept: 'application/json',
    },
  },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const HOP_OR_ENCODING_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'upgrade',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
]);

function sendJson(res, statusCode, payload) {
  if (res.headersSent) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Request payload too large');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      resolve(chunks.length ? Buffer.concat(chunks) : undefined);
    });

    req.on('error', (err) => {
      if (aborted) return;
      aborted = true;
      reject(err);
    });
  });
}

function matchProxyRoute(pathname) {
  for (const route of PROXY_ROUTES) {
    if (pathname === route.prefix || pathname.startsWith(`${route.prefix}/`)) {
      return route;
    }
  }
  return null;
}

async function handleProxy(req, res, route, pathname, search) {
  const method = (req.method || 'GET').toUpperCase();
  const strippedPath = pathname.slice(route.prefix.length) || '/';
  const targetUrl = `${route.target}${strippedPath}${search}`;

  const upstreamHeaders = { ...route.headers };
  const incomingContentType = req.headers['content-type'];
  if (incomingContentType && method !== 'GET' && method !== 'HEAD') {
    upstreamHeaders['Content-Type'] = String(incomingContentType);
  }

  let body;
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      body = await readRawBody(req, MAX_PROXY_BODY_BYTES);
    } catch (err) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
      sendJson(res, status, { error: String(err?.message || 'Invalid request body') });
      return;
    }
  }

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: upstreamHeaders,
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });

    const responseBuffer = Buffer.from(await upstream.arrayBuffer());
    res.statusCode = upstream.status;

    upstream.headers.forEach((value, key) => {
      if (!HOP_OR_ENCODING_HEADERS.has(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });
    res.setHeader('Content-Length', String(responseBuffer.length));

    if (method === 'HEAD') {
      res.end();
    } else {
      res.end(responseBuffer);
    }
  } catch (err) {
    sendJson(res, 502, {
      error: 'Upstream proxy error',
      detail: String(err?.message || err),
    });
  }
}

function getCacheControl(relPath) {
  const normalized = relPath.replace(/\\/g, '/').toLowerCase();
  if (normalized.startsWith('assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  if (
    normalized === 'index.html' ||
    normalized === 'sw.js' ||
    normalized === 'manifest.webmanifest'
  ) {
    return 'no-cache';
  }
  return 'public, max-age=3600';
}

function serveFile(req, res, filePath, relPath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
  } catch {
    return false;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Cache-Control', getCacheControl(relPath));

  if ((req.method || 'GET').toUpperCase() === 'HEAD') {
    res.end();
    return true;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Failed to read static file' });
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
  return true;
}

function handleStatic(req, res, pathname) {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  let decodedPathname;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    sendJson(res, 400, { error: 'Malformed URL path' });
    return;
  }

  if (decodedPathname.includes('\0')) {
    sendJson(res, 400, { error: 'Invalid URL path' });
    return;
  }

  const safeRel = decodedPathname.replace(/^[/\\]+/, '');
  const candidate = path.resolve(DIST_DIR, safeRel);
  const distPrefix = DIST_DIR.endsWith(path.sep) ? DIST_DIR : `${DIST_DIR}${path.sep}`;

  if (candidate !== DIST_DIR && !candidate.startsWith(distPrefix)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  if (safeRel && serveFile(req, res, candidate, safeRel)) {
    return;
  }

  const indexRel = 'index.html';
  const indexPath = path.join(DIST_DIR, indexRel);
  if (serveFile(req, res, indexPath, indexRel)) {
    return;
  }

  sendJson(res, 404, { error: 'Frontend build (dist/index.html) not found.' });
}

function runMiddleware(middleware, req, res) {
  return new Promise((resolve) => {
    let calledNext = false;
    const next = () => {
      if (!calledNext) {
        calledNext = true;
        resolve(true);
      }
    };
    Promise.resolve(middleware(req, res, next))
      .then(() => {
        if (!calledNext) resolve(false);
      })
      .catch((err) => {
        if (!res.headersSent) {
          sendJson(res, 500, { error: String(err?.message || 'Internal server error') });
        }
        resolve(false);
      });
  });
}

const server = http.createServer(async (req, res) => {
  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
  const search = qIdx === -1 ? '' : rawUrl.slice(qIdx);

  // 1. Account & profile API
  if (
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/profile' ||
    pathname.startsWith('/api/profile/')
  ) {
    await runMiddleware(accountMiddleware, req, res);
    return;
  }

  // 2. Binance Trading API
  if (pathname.startsWith('/api/binance-trade/')) {
    await runMiddleware(binanceTradeMiddleware, req, res);
    return;
  }

  // 2b. Chart snapshots API & /x/<id>/ viewer
  if (
    pathname === '/api/snapshots' ||
    pathname.startsWith('/api/snapshots/') ||
    pathname.startsWith('/x/')
  ) {
    const handled = await runMiddleware(snapshotMiddleware, req, res);
    if (!handled || res.writableEnded) return;
  }

  // 2c. Local disk price cache API
  if (pathname === '/api/price-cache' || pathname.startsWith('/api/price-cache/')) {
    await runMiddleware(priceCacheMiddleware, req, res);
    return;
  }

  // 2d. Market Intel & FTMO Restricted Calendar API
  if (pathname.startsWith('/api/market-intel/')) {
    await runMiddleware(marketIntelMiddleware, req, res);
    return;
  }

  // 3. MT5 Bridge disabled in standalone portable build
  if (pathname === '/api/mt5' || pathname.startsWith('/api/mt5/')) {
    sendJson(res, 503, { error: 'MT5 Bridge is not enabled in TradeView Portable.' });
    return;
  }

  // 4. Market & Telegram reverse proxies
  const proxyRoute = matchProxyRoute(pathname);
  if (proxyRoute) {
    await handleProxy(req, res, proxyRoute, pathname, search);
    return;
  }

  // 5. Unknown API route
  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'API route not found' });
    return;
  }

  // 6. Static dist files + SPA fallback
  handleStatic(req, res, pathname);
});

server.on('error', (err) => {
  console.error(`[TradeView] Failed to start server: ${err?.message || err}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const displayHost = HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST;
  console.log(`[TradeView Standalone] Listening on http://${displayHost}:${PORT}`);
  console.log(`[TradeView Standalone] Serving static files from ${DIST_DIR}`);
  console.log(`[TradeView Standalone] Data directory: ${path.join(APP_ROOT, 'data')}`);
  console.log(`[TradeView Standalone] Screenshot directory: ${path.join(APP_ROOT, 'screenshot')}`);
});

function shutdown(signal) {
  console.log(`[TradeView Standalone] Received ${signal}, shutting down...`);
  closeAllProfileEventStreams();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
