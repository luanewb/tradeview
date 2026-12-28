import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'screenshot');
const INDEX_FILE = path.join(SCREENSHOT_DIR, 'index.json');

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 8;
const SAFE_ID_RE = /^[A-Za-z0-9]{6,16}$/;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function ensureDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

function readIndex() {
  try {
    if (!fs.existsSync(INDEX_FILE)) return { snapshots: {} };
    const raw = fs.readFileSync(INDEX_FILE, 'utf8');
    if (!raw.trim()) return { snapshots: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.snapshots || typeof parsed.snapshots !== 'object') {
      return { snapshots: {} };
    }
    return parsed;
  } catch {
    return { snapshots: {} };
  }
}

function writeIndexAtomic(index) {
  ensureDir();
  const tmpPath = `${INDEX_FILE}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmpPath, JSON.stringify(index, null, 2), 'utf8');
  fs.renameSync(tmpPath, INDEX_FILE);
}

function generateUniqueId(index) {
  const snapshots = index?.snapshots || {};
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = crypto.randomBytes(ID_LENGTH);
    let id = '';
    for (let i = 0; i < ID_LENGTH; i += 1) {
      id += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
    }
    if (!snapshots[id] && !fs.existsSync(path.join(SCREENSHOT_DIR, `${id}.png`))) {
      return id;
    }
  }
  return crypto.randomBytes(6).toString('hex');
}

function sanitizeToken(val, fallback) {
  const raw = String(val ?? '').trim();
  const cleaned = raw
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 32);
  return cleaned || fallback;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendJson(res, statusCode, payload) {
  if (res.headersSent) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html, method = 'GET') {
  if (res.headersSent) return;
  const buf = Buffer.from(html, 'utf8');
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'no-store');
  if (method === 'HEAD') {
    res.end();
    return;
  }
  res.end(buf);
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
        const err = new Error('Snapshot payload too large');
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
        const err = new Error('Invalid JSON payload');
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

function resolvePublicOrigin(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : req.socket?.encrypted
      ? 'https'
      : 'http';

  const forwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const host = forwardedHost || String(req.headers.host || 'localhost:5173').trim();
  return `${proto}://${host}`;
}

function resolveSnapshotFile(id) {
  if (!SAFE_ID_RE.test(id)) return null;
  const index = readIndex();
  const entry = index.snapshots[id] || null;
  const dirPrefix = SCREENSHOT_DIR.endsWith(path.sep)
    ? SCREENSHOT_DIR
    : `${SCREENSHOT_DIR}${path.sep}`;

  if (entry && typeof entry.filename === 'string' && entry.filename) {
    const safeName = path.basename(entry.filename);
    const fullPath = path.resolve(SCREENSHOT_DIR, safeName);
    if (fullPath.startsWith(dirPrefix) && fs.existsSync(fullPath)) {
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile()) {
          return { entry, filePath: fullPath, filename: safeName, stat };
        }
      } catch {
        // fall through
      }
    }
  }

  // Fallback: direct <id>.png
  const fallbackName = `${id}.png`;
  const fallbackPath = path.resolve(SCREENSHOT_DIR, fallbackName);
  if (fallbackPath.startsWith(dirPrefix) && fs.existsSync(fallbackPath)) {
    try {
      const stat = fs.statSync(fallbackPath);
      if (stat.isFile()) {
        return {
          entry: {
            id,
            filename: fallbackName,
            symbol: 'CHART',
            description: '',
            interval: '1h',
            intervalLabel: '1h',
            exchange: '',
            author: '',
            theme: 'dark',
            width: 0,
            height: 0,
            createdAt: stat.mtimeMs,
          },
          filePath: fallbackPath,
          filename: fallbackName,
          stat,
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

function renderNotFoundPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Snapshot not found — TradeView</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #131722;
      color: #d1d4dc;
      font-family: -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif;
      padding: 24px;
    }
    .card {
      max-width: 420px;
      width: 100%;
      background: #1e222d;
      border: 1px solid #2a2e39;
      border-radius: 10px;
      padding: 28px 24px;
      text-align: center;
    }
    h1 { margin: 0 0 8px; font-size: 20px; color: #f0f3fa; }
    p { margin: 0 0 20px; font-size: 14px; color: #9598a1; line-height: 1.5; }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 9px 18px;
      border-radius: 6px;
      background: #2962ff;
      color: #ffffff;
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
    }
    a:hover { background: #1e53e5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Snapshot not found</h1>
    <p>This chart snapshot does not exist or may have been removed from the server.</p>
    <a href="/">Launch TradeView</a>
  </div>
</body>
</html>`;
}

function renderViewerPage(entry, origin) {
  const id = String(entry.id || '');
  const isLight = entry.theme === 'light';
  const symbol = String(entry.symbol || 'CHART');
  const description = String(entry.description || '');
  const interval = String(entry.interval || '1h');
  const intervalLabel = String(entry.intervalLabel || interval);
  const exchange = String(entry.exchange || '');
  const author = String(entry.author || '');
  const filename = String(entry.filename || `${id}.png`);
  const width = Number(entry.width) || 0;
  const height = Number(entry.height) || 0;

  const pagePath = `/x/${id}/`;
  const imagePath = `/x/${id}.png`;
  const downloadPath = `/x/${id}.png?download=1`;
  const launchHref = `/?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`;

  const fullPageUrl = `${origin}${pagePath}`;
  const fullImageUrl = `${origin}${imagePath}`;
  const pageTitle = `${symbol} (${intervalLabel}) — TradeView Snapshot`;
  const ogTitle = `${symbol} · ${intervalLabel}${exchange ? ` · ${exchange}` : ''} — TradeView`;
  const ogDescription = `${description || symbol} chart snapshot (${intervalLabel})${author ? ` by ${author}` : ''}`;
  const altText = `${exchange ? `${exchange}:` : ''}${symbol} (${intervalLabel}) Chart Snapshot${author ? ` by ${author}` : ''}`;

  const bgPage = isLight ? '#f0f3fa' : '#0b0e14';
  const bgHeader = isLight ? '#ffffff' : '#131722';
  const borderCol = isLight ? '#e0e3eb' : '#2a2e39';
  const textMain = isLight ? '#131722' : '#f0f3fa';
  const textMuted = isLight ? '#5d606b' : '#9598a1';
  const btnGhostHover = isLight ? '#f0f3fa' : '#2a2e39';
  const pillBg = isLight ? '#f0f3fa' : '#1e222d';

  const sizeMetaTags =
    width > 0 && height > 0
      ? `  <meta property="og:image:width" content="${escapeHtml(width)}" />\n  <meta property="og:image:height" content="${escapeHtml(height)}" />`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(ogDescription)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="TradeView" />
  <meta property="og:title" content="${escapeHtml(ogTitle)}" />
  <meta property="og:description" content="${escapeHtml(ogDescription)}" />
  <meta property="og:url" content="${escapeHtml(fullPageUrl)}" />
  <meta property="og:image" content="${escapeHtml(fullImageUrl)}" />
  <meta property="og:image:type" content="image/png" />
${sizeMetaTags}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(ogTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(ogDescription)}" />
  <meta name="twitter:image" content="${escapeHtml(fullImageUrl)}" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      background: ${bgPage};
      color: ${textMain};
      font-family: -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif;
    }
    .header {
      position: sticky;
      top: 0;
      z-index: 20;
      height: 56px;
      background: ${bgHeader};
      border-bottom: 1px solid ${borderCol};
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 20px;
      gap: 12px;
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: ${textMain};
      text-decoration: none;
      font-weight: 700;
      font-size: 18px;
      letter-spacing: -0.02em;
      white-space: nowrap;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: ${pillBg};
      border: 1px solid ${borderCol};
      color: ${textMuted};
      font-size: 12.5px;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .badge strong {
      color: ${textMain};
      font-weight: 600;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      padding: 0 14px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: ${textMain};
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
    }
    .btn-ghost {
      border-color: ${borderCol};
    }
    .btn-ghost:hover {
      background: ${btnGhostHover};
    }
    .btn-primary {
      background: ${isLight ? '#131722' : '#f0f3fa'};
      color: ${isLight ? '#ffffff' : '#131722'};
      font-weight: 600;
    }
    .btn-primary:hover {
      opacity: 0.9;
    }
    .main {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      min-height: calc(100vh - 56px);
    }
    .image-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      max-width: 100%;
    }
    .tv-snapshot-image {
      display: block;
      max-width: 100%;
      max-height: calc(100vh - 98px);
      width: auto;
      height: auto;
      border-radius: 6px;
      border: 1px solid ${borderCol};
      box-shadow: 0 12px 36px rgba(0, 0, 0, ${isLight ? '0.12' : '0.45'});
      cursor: zoom-in;
      background: ${bgHeader};
    }
    .tv-snapshot-image.zoomed {
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }
    @media (max-width: 640px) {
      .header { padding: 0 12px; height: 52px; }
      .brand-text, .badge, .btn-label-hide-sm { display: none; }
      .btn { padding: 0 10px; font-size: 13px; height: 34px; }
      .main { padding: 10px; min-height: calc(100vh - 52px); }
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="header-left">
      <a class="brand" href="/" title="TradeView">
        <svg width="28" height="20" viewBox="0 0 36 26" fill="none" aria-hidden="true">
          <path d="M14 22H7V11H2V5h12v17z" fill="currentColor" />
          <circle cx="19.5" cy="8.5" r="3.5" fill="currentColor" />
          <path d="M24 22h-6.2l7-17H31l-7 17z" fill="currentColor" />
        </svg>
        <span class="brand-text">TradeView</span>
      </a>
      <span class="badge">
        <strong>${escapeHtml(symbol)}</strong>
        <span>&middot;</span>
        <span>${escapeHtml(intervalLabel)}</span>
        ${exchange ? `<span>&middot;</span><span>${escapeHtml(exchange)}</span>` : ''}
      </span>
    </div>
    <div class="header-actions">
      <button type="button" class="btn btn-ghost" id="copyLinkBtn" title="Copy link">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
        </svg>
        <span id="copyLinkText">Copy link</span>
      </button>
      <a class="btn btn-ghost" href="${escapeHtml(downloadPath)}" download="${escapeHtml(filename)}" title="Download PNG">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        <span class="btn-label-hide-sm">Download</span>
      </a>
      <a class="btn btn-primary" href="${escapeHtml(launchHref)}" title="Launch chart">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/>
          <polyline points="16 7 22 7 22 13"/>
        </svg>
        <span>Launch chart</span>
      </a>
    </div>
  </header>
  <main class="main">
    <div class="image-wrap">
      <img src="${escapeHtml(imagePath)}" alt="${escapeHtml(altText)}" class="tv-snapshot-image" id="snapshotImg" />
    </div>
  </main>
  <script>
    (function () {
      var btn = document.getElementById('copyLinkBtn');
      var text = document.getElementById('copyLinkText');
      var img = document.getElementById('snapshotImg');
      var timer = null;

      function fallbackCopy(val) {
        var ta = document.createElement('textarea');
        ta.value = val;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
      }

      if (btn) {
        btn.addEventListener('click', function () {
          var url = window.location.href;
          var done = function () {
            if (text) text.textContent = 'Copied!';
            if (timer) clearTimeout(timer);
            timer = setTimeout(function () {
              if (text) text.textContent = 'Copy link';
            }, 2000);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(done).catch(function () {
              fallbackCopy(url);
              done();
            });
          } else {
            fallbackCopy(url);
            done();
          }
        });
      }

      if (img) {
        img.addEventListener('click', function () {
          img.classList.toggle('zoomed');
        });
      }
    })();
  </script>
</body>
</html>`;
}

export function createSnapshotMiddleware() {
  return async (req, res, next) => {
    const rawUrl = req.url || '/';
    const qIdx = rawUrl.indexOf('?');
    const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
    const search = qIdx === -1 ? '' : rawUrl.slice(qIdx);
    const method = (req.method || 'GET').toUpperCase();

    // 1. POST /api/snapshots — save screenshot PNG + metadata
    if (pathname === '/api/snapshots') {
      if (method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }
      try {
        const body = await readJsonBody(req, MAX_BODY_BYTES);
        const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : '';
        if (!imageDataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
          sendJson(res, 400, { error: 'Invalid PNG image data URL' });
          return;
        }
        const base64 = imageDataUrl.slice(PNG_DATA_URL_PREFIX.length);
        if (!base64) {
          sendJson(res, 400, { error: 'Empty image payload' });
          return;
        }
        const pngBuffer = Buffer.from(base64, 'base64');
        if (
          pngBuffer.length < 24 ||
          pngBuffer.length > MAX_IMAGE_BYTES ||
          !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)
        ) {
          sendJson(res, 400, { error: 'Corrupt or oversized PNG payload' });
          return;
        }

        ensureDir();
        const index = readIndex();
        const id = generateUniqueId(index);
        const symbol = String(body?.symbol || 'CHART').trim().slice(0, 40) || 'CHART';
        const description = String(body?.description || '').trim().slice(0, 120);
        const interval = String(body?.interval || '1h').trim().slice(0, 16) || '1h';
        const intervalLabel = String(body?.intervalLabel || interval).trim().slice(0, 24) || interval;
        const exchange = String(body?.exchange || '').trim().slice(0, 32);
        const author = String(body?.author || '').trim().slice(0, 64);
        const theme = body?.theme === 'light' ? 'light' : 'dark';
        const width = pngBuffer.readUInt32BE(16);
        const height = pngBuffer.readUInt32BE(20);
        const createdAt = Date.now();

        const filename = `${sanitizeToken(symbol, 'CHART')}_${sanitizeToken(interval, '1h')}_${id}.png`;
        const filePath = path.join(SCREENSHOT_DIR, filename);
        const tmpPath = `${filePath}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
        fs.writeFileSync(tmpPath, pngBuffer);
        fs.renameSync(tmpPath, filePath);

        index.snapshots[id] = {
          id,
          filename,
          symbol,
          description,
          interval,
          intervalLabel,
          exchange,
          author,
          theme,
          width,
          height,
          createdAt,
        };
        writeIndexAtomic(index);

        sendJson(res, 201, {
          ok: true,
          id,
          filename,
          url: `/x/${id}/`,
          imageUrl: `/x/${id}.png`,
          createdAt,
        });
      } catch (err) {
        const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
        const message =
          status >= 500 ? 'Failed to save snapshot' : String(err?.message || 'Bad request');
        sendJson(res, status, { error: message });
      }
      return;
    }

    // 2. GET /x/<id>.png — serve original PNG
    const pngMatch = /^\/x\/([^/]+)\.png$/.exec(pathname);
    if (pngMatch) {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }
      const id = pngMatch[1];
      const found = resolveSnapshotFile(id);
      if (!found) {
        sendJson(res, 404, { error: 'Snapshot image not found' });
        return;
      }
      const params = new URLSearchParams(search);
      const isDownload = params.get('download') === '1';
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Length', String(found.stat.size));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${found.filename.replace(/"/g, '')}"`
      );
      if (method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(found.filePath);
      stream.on('error', () => {
        if (!res.headersSent) sendJson(res, 500, { error: 'Failed to read snapshot image' });
        else res.destroy();
      });
      stream.pipe(res);
      return;
    }

    // 3. GET /x/<id> or /x/<id>/ — TradingView-style snapshot viewer page
    if (pathname.startsWith('/x/')) {
      if (method !== 'GET' && method !== 'HEAD') {
        sendHtml(res, 405, renderNotFoundPage(), method);
        return;
      }
      const pageMatch = /^\/x\/([^/]+)\/?$/.exec(pathname);
      if (!pageMatch) {
        sendHtml(res, 404, renderNotFoundPage(), method);
        return;
      }
      const id = pageMatch[1];
      const found = resolveSnapshotFile(id);
      if (!found) {
        sendHtml(res, 404, renderNotFoundPage(), method);
        return;
      }
      const origin = resolvePublicOrigin(req);
      sendHtml(res, 200, renderViewerPage(found.entry, origin), method);
      return;
    }

    if (typeof next === 'function') next();
  };
}

export function tradeviewSnapshotPlugin() {
  const middleware = createSnapshotMiddleware();
  return {
    name: 'tradeview-snapshot-plugin',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
