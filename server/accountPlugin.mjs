import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data', 'accounts');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

const SESSION_COOKIE_NAME = 'tv_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_MAX_AGE_SEC = Math.floor(SESSION_TTL_MS / 1000);
const MAX_BODY_BYTES = 15 * 1024 * 1024;
const USERNAME_RE = /^[a-zA-Z0-9._-]+$/;
const SAFE_USER_ID_RE = /^[a-zA-Z0-9-]+$/;

const MAX_PROFILE_CACHE_ENTRIES = 64;
const fileWriteQueues = new Map();
let usersCache = null;
let sessionsCache = null;
const profileCache = new Map();

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueFileWrite(filePath, task) {
  const prev = fileWriteQueues.get(filePath) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  fileWriteQueues.set(filePath, next);
  const cleanup = () => {
    if (fileWriteQueues.get(filePath) === next) {
      fileWriteQueues.delete(filePath);
    }
  };
  next.then(cleanup, cleanup);
  return next;
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonAtomicAsync(filePath, value) {
  return enqueueFileWrite(filePath, async () => {
    const dir = path.dirname(filePath);
    await fsp.mkdir(dir, { recursive: true });
    const tmpPath = `${filePath}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
    const json = JSON.stringify(value);
    try {
      await fsp.writeFile(tmpPath, json, 'utf8');
      try {
        await fsp.rename(tmpPath, filePath);
      } catch (renameErr) {
        if (renameErr && (renameErr.code === 'EPERM' || renameErr.code === 'EACCES')) {
          await delay(20);
          await fsp.rename(tmpPath, filePath);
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
  });
}

function loadUsers() {
  if (usersCache === null) {
    const data = readJsonFile(USERS_FILE, { users: [] });
    usersCache = Array.isArray(data?.users) ? data.users : [];
  }
  return usersCache;
}

function saveUsers(users) {
  usersCache = users;
  return writeJsonAtomicAsync(USERS_FILE, { users });
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function loadSessions() {
  if (sessionsCache === null) {
    const data = readJsonFile(SESSIONS_FILE, { sessions: [] });
    sessionsCache = Array.isArray(data?.sessions) ? data.sessions : [];
  }
  const now = Date.now();
  return sessionsCache.filter(
    (s) => s && typeof s.tokenHash === 'string' && typeof s.userId === 'string' && s.expiresAt > now
  );
}

function saveSessions(sessions) {
  const now = Date.now();
  const active = sessions.filter((s) => s && s.expiresAt > now);
  sessionsCache = active;
  return writeJsonAtomicAsync(SESSIONS_FILE, { sessions: active });
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), String(salt), 64).toString('hex');
}

function verifyPassword(password, salt, expectedHashHex) {
  if (typeof salt !== 'string' || typeof expectedHashHex !== 'string') return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export const ADMIN_USERNAME = 'luandev';

export function isAdminUser(user) {
  if (!user || typeof user !== 'object') return false;
  if (user.isAdmin === true) return true;
  const uname = String(user.usernameLower || user.username || '').trim().toLowerCase();
  return uname === ADMIN_USERNAME;
}

function toPublicUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    isAdmin: isAdminUser(user),
    createdAt: user.createdAt,
  };
}

function getProfileFilePath(userId) {
  if (typeof userId !== 'string' || !SAFE_USER_ID_RE.test(userId)) {
    throw new Error('Invalid user id');
  }
  return path.join(PROFILES_DIR, `${userId}.json`);
}

function setProfileCache(userId, meta) {
  if (profileCache.has(userId)) {
    profileCache.delete(userId);
  }
  profileCache.set(userId, meta);
  while (profileCache.size > MAX_PROFILE_CACHE_ENTRIES) {
    const oldestKey = profileCache.keys().next().value;
    if (oldestKey === undefined) break;
    profileCache.delete(oldestKey);
  }
}

async function loadProfileMeta(userId) {
  const cached = profileCache.get(userId);
  if (cached) {
    profileCache.delete(userId);
    profileCache.set(userId, cached);
    return cached;
  }
  try {
    const filePath = getProfileFilePath(userId);
    const raw = await fsp.readFile(filePath, 'utf8');
    if (!raw.trim()) {
      const empty = { exists: false, updatedAt: null, data: null };
      setProfileCache(userId, empty);
      return empty;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
      const empty = { exists: false, updatedAt: null, data: null };
      setProfileCache(userId, empty);
      return empty;
    }
    const meta = {
      exists: true,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : null,
      data: parsed.data,
    };
    setProfileCache(userId, meta);
    return meta;
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const empty = { exists: false, updatedAt: null, data: null };
      setProfileCache(userId, empty);
      return empty;
    }
    return { exists: false, updatedAt: null, data: null };
  }
}

async function saveProfileData(userId, profileData) {
  const filePath = getProfileFilePath(userId);
  const updatedAt = Date.now();
  setProfileCache(userId, { exists: true, updatedAt, data: profileData });
  await writeJsonAtomicAsync(filePath, {
    version: 1,
    updatedAt,
    data: profileData,
  });
  return updatedAt;
}

function parseCookies(headerValue) {
  const out = {};
  if (!headerValue || typeof headerValue !== 'string') return out;
  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req) {
  if (req?.socket?.encrypted) return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

function stripPortFromHost(rawHost) {
  const host = String(rawHost || '').split(',')[0].trim().toLowerCase();
  if (!host) return '';
  if (host.startsWith('[')) {
    const endIdx = host.indexOf(']');
    if (endIdx !== -1) return host.slice(1, endIdx);
  }
  const colonIdx = host.indexOf(':');
  return colonIdx === -1 ? host : host.slice(0, colonIdx);
}

export function isLocalRequest(req) {
  if (req?.headers?.['cf-connecting-ip'] || req?.headers?.['cf-ray']) {
    return false;
  }
  const hostname = stripPortFromHost(req?.headers?.['x-forwarded-host'] || req?.headers?.host);
  const localHosts = ['localhost', '127.0.0.1', '::1'];
  if (!localHosts.includes(hostname)) {
    return false;
  }
  const remoteAddr = req?.socket?.remoteAddress;
  if (remoteAddr) {
    const localAddrs = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
    if (!localAddrs.includes(remoteAddr)) {
      return false;
    }
  }
  return true;
}

function setSessionCookie(res, rawToken, req) {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}${secureFlag}`
  );
}

function clearSessionCookie(res, req) {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
  );
}

async function createSessionForUser(res, userId, req) {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const sessions = loadSessions();
  sessions.push({
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  await saveSessions(sessions);
  setSessionCookie(res, rawToken, req);
}

export function getAuthenticatedSession(req) {
  const cookies = parseCookies(req.headers?.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const sessions = loadSessions();
  const session = sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return null;
  const users = loadUsers();
  const user = users.find((u) => u.id === session.userId);
  if (!user) return null;
  return { session, user, tokenHash };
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

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const sseClientsByUser = new Map();
const SSE_HEARTBEAT_MS = 25000;

function mergeCustomSymbolsLists(existing, incoming) {
  const bySymbol = new Map();
  const addList = (list) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.symbol !== 'string' || typeof item.providerSymbol !== 'string') continue;
      bySymbol.set(item.symbol.toUpperCase(), item);
    }
  };
  addList(existing);
  addList(incoming);
  return Array.from(bySymbol.values()).slice(-200);
}

function extractWatchlistSyncFromProfile(profileData) {
  if (!isPlainObject(profileData) || !isPlainObject(profileData.storeState)) return null;
  const st = profileData.storeState;
  if (!Array.isArray(st.watchlists) || st.watchlists.length === 0) return null;
  const activeWatchlistId =
    typeof st.activeWatchlistId === 'string' &&
    st.watchlists.some((w) => w && w.id === st.activeWatchlistId)
      ? st.activeWatchlistId
      : st.watchlists[0].id;
  const watchlistsUpdatedAt =
    typeof st.watchlistsUpdatedAt === 'number' && Number.isFinite(st.watchlistsUpdatedAt)
      ? st.watchlistsUpdatedAt
      : 0;
  return {
    watchlists: st.watchlists,
    activeWatchlistId,
    showWatchlistChg: st.showWatchlistChg !== false,
    watchlistSort:
      st.watchlistSort === 'manual' ||
      st.watchlistSort === 'symbol' ||
      st.watchlistSort === 'price' ||
      st.watchlistSort === 'changePercent'
        ? st.watchlistSort
        : 'manual',
    watchlistSortDir: st.watchlistSortDir === 'desc' ? 'desc' : 'asc',
    watchlistsUpdatedAt,
    customSymbols: Array.isArray(profileData.customSymbols) ? profileData.customSymbols : [],
  };
}

function normalizeTelegramConfig(raw) {
  if (!isPlainObject(raw)) return undefined;
  return {
    botToken: String(raw.botToken ?? ''),
    chatId: String(raw.chatId ?? ''),
    enabled: Boolean(raw.enabled),
    notifyOrders: raw.notifyOrders !== false,
  };
}

function normalizeAlertSort(raw, fallback = 'created_desc') {
  if (
    raw === 'created_desc' ||
    raw === 'created_asc' ||
    raw === 'ticker_asc' ||
    raw === 'ticker_desc' ||
    raw === 'name_asc' ||
    raw === 'triggered_desc' ||
    raw === 'status'
  ) {
    return raw;
  }
  return fallback;
}

function normalizeAlertLogSort(raw, fallback = 'date_desc') {
  if (raw === 'date_desc' || raw === 'date_asc' || raw === 'ticker_asc') {
    return raw;
  }
  return fallback;
}

function normalizeAlertStatusFilter(raw, fallback = 'all') {
  if (raw === 'all' || raw === 'active' || raw === 'inactive') {
    return raw;
  }
  return fallback;
}

function normalizeAlertNotificationDefaults(raw, fallback = { toast: false, sound: true }) {
  const base = isPlainObject(fallback) ? fallback : { toast: false, sound: true };
  if (!isPlainObject(raw)) {
    return {
      toast: typeof base.toast === 'boolean' ? base.toast : false,
      sound: typeof base.sound === 'boolean' ? base.sound : true,
      ...(typeof base.browser === 'boolean' ? { browser: base.browser } : {}),
      ...(typeof base.telegram === 'boolean' ? { telegram: base.telegram } : {}),
    };
  }
  return {
    toast:
      typeof raw.toast === 'boolean'
        ? raw.toast
        : typeof base.toast === 'boolean'
        ? base.toast
        : false,
    sound:
      typeof raw.sound === 'boolean'
        ? raw.sound
        : typeof base.sound === 'boolean'
        ? base.sound
        : true,
    ...(typeof raw.browser === 'boolean'
      ? { browser: raw.browser }
      : typeof base.browser === 'boolean'
      ? { browser: base.browser }
      : {}),
    ...(typeof raw.telegram === 'boolean'
      ? { telegram: raw.telegram }
      : typeof base.telegram === 'boolean'
      ? { telegram: base.telegram }
      : {}),
  };
}

function extractAlertSyncFromProfile(profileData) {
  if (!isPlainObject(profileData) || !isPlainObject(profileData.storeState)) return null;
  const st = profileData.storeState;
  if (!Array.isArray(st.alerts) && !Array.isArray(st.alertLogs)) return null;
  const tg = normalizeTelegramConfig(st.telegramConfig);
  const alertsUpdatedAt =
    typeof st.alertsUpdatedAt === 'number' && Number.isFinite(st.alertsUpdatedAt)
      ? st.alertsUpdatedAt
      : 0;
  return {
    alerts: Array.isArray(st.alerts) ? st.alerts : [],
    alertLogs: Array.isArray(st.alertLogs) ? st.alertLogs.slice(0, 200) : [],
    ...(tg ? { telegramConfig: tg } : {}),
    alertSort: normalizeAlertSort(st.alertSort, 'created_desc'),
    alertLogSort: normalizeAlertLogSort(st.alertLogSort, 'date_desc'),
    alertStatusFilter: normalizeAlertStatusFilter(st.alertStatusFilter, 'all'),
    alertCurrentSymbolOnly: Boolean(st.alertCurrentSymbolOnly),
    alertNotificationDefaults: normalizeAlertNotificationDefaults(st.alertNotificationDefaults),
    alertsUpdatedAt,
  };
}

function normalizeFavoriteIndicators(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function normalizePineScripts(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.name !== 'string' ||
      typeof item.code !== 'string'
    ) {
      continue;
    }
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0;
    const updatedAt =
      typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
        ? item.updatedAt
        : createdAt;
    out.push({
      id: item.id,
      name: item.name,
      code: item.code,
      createdAt,
      updatedAt,
    });
  }
  return out;
}

function extractIndicatorSyncFromProfile(profileData) {
  if (!isPlainObject(profileData) || !isPlainObject(profileData.storeState)) return null;
  const st = profileData.storeState;
  if (!Array.isArray(st.favoriteIndicators) && !Array.isArray(st.pineScripts)) return null;
  const indicatorsUpdatedAt =
    typeof st.indicatorsUpdatedAt === 'number' && Number.isFinite(st.indicatorsUpdatedAt)
      ? st.indicatorsUpdatedAt
      : 0;
  return {
    favoriteIndicators: normalizeFavoriteIndicators(st.favoriteIndicators) ?? [],
    pineScripts: normalizePineScripts(st.pineScripts) ?? [],
    indicatorsUpdatedAt,
  };
}

function isValidRightPanelTab(raw) {
  return (
    raw === null ||
    raw === 'watchlist' ||
    raw === 'alerts' ||
    raw === 'order' ||
    raw === 'objects' ||
    raw === 'movers'
  );
}

function normalizeRightPanelTab(raw, fallback = 'watchlist') {
  return isValidRightPanelTab(raw) ? raw : fallback;
}

function normalizeRightSidebarWidth(raw, fallback = 315) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(260, Math.min(480, Math.round(raw)));
  }
  return fallback;
}

function extractRightPanelSyncFromProfile(profileData) {
  if (!isPlainObject(profileData) || !isPlainObject(profileData.storeState)) return null;
  const st = profileData.storeState;
  if (
    !('rightPanelTab' in st) &&
    typeof st.rightSidebarWidth !== 'number' &&
    typeof st.rightPanelUpdatedAt !== 'number'
  ) {
    return null;
  }
  const rightPanelUpdatedAt =
    typeof st.rightPanelUpdatedAt === 'number' && Number.isFinite(st.rightPanelUpdatedAt)
      ? st.rightPanelUpdatedAt
      : 0;
  return {
    rightPanelTab: normalizeRightPanelTab(st.rightPanelTab, 'watchlist'),
    rightSidebarWidth: normalizeRightSidebarWidth(st.rightSidebarWidth, 315),
    rightPanelUpdatedAt,
  };
}

function isSyncedOrderPositionDrawing(d) {
  if (!isPlainObject(d)) return false;
  if (d.tool !== 'long_position' && d.tool !== 'short_position') return false;
  return Boolean(
    d.fromFilledOrder ||
      d.linkedPositionId ||
      (typeof d.id === 'string' && d.id.startsWith('drw-pos-'))
  );
}

function cloneDrawingObj(d) {
  return {
    ...d,
    fromFilledOrder: true,
    points: Array.isArray(d.points) ? d.points.map((pt) => ({ ...pt })) : [],
    ...(Array.isArray(d.customLevels)
      ? { customLevels: d.customLevels.map((lvl) => ({ ...lvl })) }
      : {}),
    ...(isPlainObject(d.visibility) ? { visibility: { ...d.visibility } } : {}),
  };
}

function normalizePositionDrawings(raw) {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set();
  const out = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;
    if (typeof item.symbol !== 'string' || !item.symbol.trim()) continue;
    if (item.tool !== 'long_position' && item.tool !== 'short_position') continue;
    if (!Array.isArray(item.points)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    out.push(cloneDrawingObj(item));
  }
  return out;
}

function replaceSyncedOrderPositionDrawingsInList(drawings, positionDrawings) {
  const manual = Array.isArray(drawings)
    ? drawings.filter((d) => !isSyncedOrderPositionDrawing(d))
    : [];
  if (!Array.isArray(positionDrawings) || positionDrawings.length === 0) return manual;
  return [...manual, ...positionDrawings.map(cloneDrawingObj)];
}

function extractPositionDrawingSyncFromProfile(profileData) {
  if (!isPlainObject(profileData) || !isPlainObject(profileData.storeState)) return null;
  const st = profileData.storeState;
  const hasTs =
    typeof st.positionDrawingsUpdatedAt === 'number' &&
    Number.isFinite(st.positionDrawingsUpdatedAt);
  const fromActive = Array.isArray(st.drawings)
    ? st.drawings.filter(isSyncedOrderPositionDrawing)
    : [];
  if (!hasTs && fromActive.length === 0) {
    return null;
  }
  return {
    positionDrawings: normalizePositionDrawings(fromActive),
    positionDrawingsUpdatedAt: hasTs ? st.positionDrawingsUpdatedAt : 0,
  };
}

function normalizePaperPositions(raw) {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set();
  const out = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;
    if (typeof item.symbol !== 'string' || !item.symbol.trim()) continue;
    if (item.side !== 'buy' && item.side !== 'sell') continue;
    if (typeof item.qty !== 'number' || !Number.isFinite(item.qty) || item.qty <= 0) continue;
    if (
      typeof item.entryPrice !== 'number' ||
      !Number.isFinite(item.entryPrice) ||
      item.entryPrice <= 0
    ) {
      continue;
    }
    if (typeof item.openedAt !== 'number' || !Number.isFinite(item.openedAt)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    const clean = {
      id: item.id,
      symbol: item.symbol,
      side: item.side,
      qty: item.qty,
      entryPrice: item.entryPrice,
      openedAt: item.openedAt,
    };
    if (typeof item.takeProfit === 'number' && Number.isFinite(item.takeProfit)) {
      clean.takeProfit = item.takeProfit;
    }
    if (typeof item.stopLoss === 'number' && Number.isFinite(item.stopLoss)) {
      clean.stopLoss = item.stopLoss;
    }
    if (typeof item.linkedDrawingId === 'string' && item.linkedDrawingId.trim()) {
      clean.linkedDrawingId = item.linkedDrawingId;
    }
    out.push(clean);
  }
  return out;
}

function normalizePaperOrders(raw) {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set();
  const out = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;
    if (typeof item.symbol !== 'string' || !item.symbol.trim()) continue;
    if (item.side !== 'buy' && item.side !== 'sell') continue;
    if (item.type !== 'market' && item.type !== 'limit') continue;
    if (typeof item.qty !== 'number' || !Number.isFinite(item.qty) || item.qty <= 0) continue;
    if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price <= 0) continue;
    if (typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    const clean = {
      id: item.id,
      symbol: item.symbol,
      side: item.side,
      type: item.type,
      qty: item.qty,
      price: item.price,
      createdAt: item.createdAt,
    };
    if (typeof item.takeProfit === 'number' && Number.isFinite(item.takeProfit)) {
      clean.takeProfit = item.takeProfit;
    }
    if (typeof item.stopLoss === 'number' && Number.isFinite(item.stopLoss)) {
      clean.stopLoss = item.stopLoss;
    }
    out.push(clean);
  }
  return out;
}

function normalizePaperOrderHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set();
  const out = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;
    if (typeof item.symbol !== 'string' || !item.symbol.trim()) continue;
    if (item.side !== 'buy' && item.side !== 'sell') continue;
    if (item.reason !== 'manual' && item.reason !== 'tp' && item.reason !== 'sl') continue;
    if (typeof item.qty !== 'number' || !Number.isFinite(item.qty)) continue;
    if (typeof item.entryPrice !== 'number' || !Number.isFinite(item.entryPrice)) continue;
    if (typeof item.exitPrice !== 'number' || !Number.isFinite(item.exitPrice)) continue;
    if (typeof item.pnl !== 'number' || !Number.isFinite(item.pnl)) continue;
    if (typeof item.openedAt !== 'number' || !Number.isFinite(item.openedAt)) continue;
    if (typeof item.closedAt !== 'number' || !Number.isFinite(item.closedAt)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    out.push({
      id: item.id,
      symbol: item.symbol,
      side: item.side,
      qty: item.qty,
      entryPrice: item.entryPrice,
      exitPrice: item.exitPrice,
      pnl: item.pnl,
      reason: item.reason,
      openedAt: item.openedAt,
      closedAt: item.closedAt,
    });
    if (out.length >= 200) break;
  }
  return out;
}

function extractPaperTradingSyncFromProfile(profileData) {
  if (!isPlainObject(profileData) || !isPlainObject(profileData.storeState)) return null;
  const st = profileData.storeState;
  const hasTs =
    typeof st.paperTradingUpdatedAt === 'number' && Number.isFinite(st.paperTradingUpdatedAt);
  const hasFields =
    Array.isArray(st.positions) ||
    Array.isArray(st.openOrders) ||
    Array.isArray(st.orderHistory) ||
    typeof st.balance === 'number' ||
    typeof st.realizedPnl === 'number';
  if (!hasTs && !hasFields) {
    return null;
  }
  return {
    balance: typeof st.balance === 'number' && Number.isFinite(st.balance) ? st.balance : 100000,
    realizedPnl:
      typeof st.realizedPnl === 'number' && Number.isFinite(st.realizedPnl) ? st.realizedPnl : 0,
    positions: normalizePaperPositions(st.positions),
    openOrders: normalizePaperOrders(st.openOrders),
    orderHistory: normalizePaperOrderHistory(st.orderHistory),
    paperTradingUpdatedAt: hasTs ? st.paperTradingUpdatedAt : 0,
  };
}

function broadcastPaperTradingEvent(userId, payload, excludeClientId) {
  const clients = sseClientsByUser.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: paperTrading\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      if (client.res.destroyed || client.res.writableEnded) {
        removeSseClient(userId, client);
        continue;
      }
      client.res.write(frame);
    } catch {
      removeSseClient(userId, client);
    }
  }
}

function broadcastPositionDrawingsEvent(userId, payload, excludeClientId) {
  const clients = sseClientsByUser.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: positionDrawings\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      if (client.res.destroyed || client.res.writableEnded) {
        removeSseClient(userId, client);
        continue;
      }
      client.res.write(frame);
    } catch {
      removeSseClient(userId, client);
    }
  }
}

function broadcastRightPanelEvent(userId, payload, excludeClientId) {
  const clients = sseClientsByUser.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: rightPanel\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      if (client.res.destroyed || client.res.writableEnded) {
        removeSseClient(userId, client);
        continue;
      }
      client.res.write(frame);
    } catch {
      removeSseClient(userId, client);
    }
  }
}

function broadcastIndicatorEvent(userId, payload, excludeClientId) {
  const clients = sseClientsByUser.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: indicators\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      if (client.res.destroyed || client.res.writableEnded) {
        removeSseClient(userId, client);
        continue;
      }
      client.res.write(frame);
    } catch {
      removeSseClient(userId, client);
    }
  }
}

function removeSseClient(userId, client) {
  clearInterval(client.heartbeat);
  const set = sseClientsByUser.get(userId);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) {
    sseClientsByUser.delete(userId);
  }
}

function broadcastWatchlistEvent(userId, payload, excludeClientId) {
  const clients = sseClientsByUser.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: watchlist\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      if (client.res.destroyed || client.res.writableEnded) {
        removeSseClient(userId, client);
        continue;
      }
      client.res.write(frame);
    } catch {
      removeSseClient(userId, client);
    }
  }
}

function broadcastAlertEvent(userId, payload, excludeClientId) {
  const clients = sseClientsByUser.get(userId);
  if (!clients || clients.size === 0) return;
  const frame = `event: alerts\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      if (client.res.destroyed || client.res.writableEnded) {
        removeSseClient(userId, client);
        continue;
      }
      client.res.write(frame);
    } catch {
      removeSseClient(userId, client);
    }
  }
}

const alertTriggerClaims = new Map();
const MAX_ALERT_TRIGGER_CLAIMS = 5000;

function pruneAlertTriggerClaims(now) {
  for (const [key, exp] of alertTriggerClaims.entries()) {
    if (typeof exp !== 'number' || exp <= now) {
      alertTriggerClaims.delete(key);
    }
  }
  if (alertTriggerClaims.size > MAX_ALERT_TRIGGER_CLAIMS) {
    const excess = alertTriggerClaims.size - MAX_ALERT_TRIGGER_CLAIMS;
    let removed = 0;
    for (const key of alertTriggerClaims.keys()) {
      alertTriggerClaims.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function closeAllProfileEventStreams() {
  for (const [userId, clients] of Array.from(sseClientsByUser.entries())) {
    for (const client of Array.from(clients)) {
      clearInterval(client.heartbeat);
      try {
        if (!client.res.writableEnded) {
          client.res.end();
        }
      } catch {
        // ignore close errors
      }
    }
    sseClientsByUser.delete(userId);
  }
}

export function createAccountMiddleware() {
  return async (req, res, next) => {
    const rawUrl = req.url || '';
    const pathname = rawUrl.split('?')[0];
    if (
      !pathname.startsWith('/api/auth/') &&
      pathname !== '/api/profile' &&
      !pathname.startsWith('/api/profile/')
    ) {
      next();
      return;
    }

    const method = (req.method || 'GET').toUpperCase();

    try {
      if (pathname === '/api/auth/me' && method === 'GET') {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 200, { user: null, hasProfile: false, profileUpdatedAt: null });
          return;
        }
        const meta = await loadProfileMeta(auth.user.id);
        sendJson(res, 200, {
          user: toPublicUser(auth.user),
          hasProfile: meta.exists,
          profileUpdatedAt: meta.updatedAt,
        });
        return;
      }

      if (pathname === '/api/auth/register' && method === 'POST') {
        if (!isLocalRequest(req)) {
          sendJson(res, 403, {
            error: 'Account registration is disabled for remote access. Please sign in with an existing account.',
          });
          return;
        }
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const rawDisplayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        const displayName = (rawDisplayName || username).slice(0, 40);

        if (username.length < 3 || username.length > 32 || !USERNAME_RE.test(username)) {
          sendJson(res, 400, {
            error: 'Username must be 3–32 characters using letters, numbers, ".", "_", or "-".',
          });
          return;
        }
        if (password.length < 6 || password.length > 128) {
          sendJson(res, 400, {
            error: 'Password must be between 6 and 128 characters.',
          });
          return;
        }

        const usernameLower = username.toLowerCase();
        const users = loadUsers();
        if (users.some((u) => u.usernameLower === usernameLower)) {
          sendJson(res, 409, {
            error: 'An account with this username already exists.',
          });
          return;
        }

        const now = Date.now();
        const isFirstUser = users.length === 0;
        const salt = crypto.randomBytes(16).toString('hex');
        const passwordHash = hashPassword(password, salt);
        const user = {
          id: crypto.randomUUID(),
          username,
          usernameLower,
          displayName,
          isAdmin: isFirstUser,
          passwordSalt: salt,
          passwordHash,
          createdAt: now,
          updatedAt: now,
        };

        users.push(user);
        await saveUsers(users);

        let hasProfile = false;
        let profileUpdatedAt = null;
        if (isPlainObject(body.initialProfile)) {
          profileUpdatedAt = await saveProfileData(user.id, body.initialProfile);
          hasProfile = true;
        }

        await createSessionForUser(res, user.id, req);
        sendJson(res, 201, {
          user: toPublicUser(user),
          hasProfile,
          profileUpdatedAt,
        });
        return;
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';

        if (!username || !password) {
          sendJson(res, 400, { error: 'Username and password are required.' });
          return;
        }

        const usernameLower = username.toLowerCase();
        const users = loadUsers();
        const user = users.find((u) => u.usernameLower === usernameLower);
        if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
          sendJson(res, 401, { error: 'Invalid username or password' });
          return;
        }

        await createSessionForUser(res, user.id, req);
        const meta = await loadProfileMeta(user.id);
        sendJson(res, 200, {
          user: toPublicUser(user),
          hasProfile: meta.exists,
          profileUpdatedAt: meta.updatedAt,
        });
        return;
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const cookies = parseCookies(req.headers?.cookie);
        const rawToken = cookies[SESSION_COOKIE_NAME];
        if (rawToken) {
          const tokenHash = hashToken(rawToken);
          const sessions = loadSessions().filter((s) => s.tokenHash !== tokenHash);
          await saveSessions(sessions);
        }
        clearSessionCookie(res, req);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/auth/change-password' && method === 'POST') {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

        if (!verifyPassword(currentPassword, auth.user.passwordSalt, auth.user.passwordHash)) {
          sendJson(res, 401, { error: 'Current password is incorrect.' });
          return;
        }
        if (newPassword.length < 6 || newPassword.length > 128) {
          sendJson(res, 400, { error: 'New password must be between 6 and 128 characters.' });
          return;
        }

        const users = loadUsers();
        const target = users.find((u) => u.id === auth.user.id);
        if (!target) {
          sendJson(res, 404, { error: 'Account not found.' });
          return;
        }

        const nextSalt = crypto.randomBytes(16).toString('hex');
        target.passwordSalt = nextSalt;
        target.passwordHash = hashPassword(newPassword, nextSalt);
        target.updatedAt = Date.now();
        await saveUsers(users);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/profile/events' && method === 'GET') {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const parsedUrl = new URL(rawUrl, 'http://localhost');
        const clientId = parsedUrl.searchParams.get('clientId') || '';

        req.setTimeout?.(0);
        res.setTimeout?.(0);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders?.();

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const watchlistSync = extractWatchlistSyncFromProfile(meta.data);
        const alertSync = extractAlertSyncFromProfile(meta.data);
        const indicatorSync = extractIndicatorSyncFromProfile(meta.data);
        const rightPanelSync = extractRightPanelSyncFromProfile(meta.data);
        const positionDrawingSync = extractPositionDrawingSyncFromProfile(meta.data);
        const paperTradingSync = extractPaperTradingSyncFromProfile(meta.data);

        const client = {
          res,
          clientId,
          heartbeat: setInterval(() => {
            try {
              if (res.destroyed || res.writableEnded) {
                removeSseClient(userId, client);
                return;
              }
              res.write(': ping\n\n');
            } catch {
              removeSseClient(userId, client);
            }
          }, SSE_HEARTBEAT_MS),
        };
        if (typeof client.heartbeat.unref === 'function') {
          client.heartbeat.unref();
        }

        let clients = sseClientsByUser.get(userId);
        if (!clients) {
          clients = new Set();
          sseClientsByUser.set(userId, clients);
        }
        clients.add(client);

        const cleanup = () => {
          removeSseClient(userId, client);
        };
        req.on('close', cleanup);
        res.on('close', cleanup);

        res.write(
          `event: connected\ndata: ${JSON.stringify({ ok: true, watchlistSync, alertSync, indicatorSync, rightPanelSync, positionDrawingSync, paperTradingSync })}\n\n`
        );
        return;
      }

      if (
        pathname === '/api/profile/watchlists' &&
        (method === 'PATCH' || method === 'POST' || method === 'PUT')
      ) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        if (!Array.isArray(body.watchlists) || body.watchlists.length === 0) {
          sendJson(res, 400, { error: 'watchlists must be a non-empty array.' });
          return;
        }

        const incomingTs =
          typeof body.watchlistsUpdatedAt === 'number' &&
          Number.isFinite(body.watchlistsUpdatedAt)
            ? body.watchlistsUpdatedAt
            : Date.now();
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const existingWatchlist = extractWatchlistSyncFromProfile(meta.data);
        if (existingWatchlist && existingWatchlist.watchlistsUpdatedAt > incomingTs) {
          sendJson(res, 200, {
            ok: true,
            stale: true,
            watchlistsUpdatedAt: existingWatchlist.watchlistsUpdatedAt,
            watchlistSync: existingWatchlist,
          });
          return;
        }

        const existingProfile = isPlainObject(meta.data) ? meta.data : {};
        const existingStoreState = isPlainObject(existingProfile.storeState)
          ? existingProfile.storeState
          : {};
        const nextActiveWatchlistId =
          typeof body.activeWatchlistId === 'string' &&
          body.watchlists.some((w) => w && w.id === body.activeWatchlistId)
            ? body.activeWatchlistId
            : existingWatchlist &&
              body.watchlists.some((w) => w && w.id === existingWatchlist.activeWatchlistId)
            ? existingWatchlist.activeWatchlistId
            : body.watchlists[0].id;
        const nextShowWatchlistChg =
          typeof body.showWatchlistChg === 'boolean'
            ? body.showWatchlistChg
            : existingWatchlist?.showWatchlistChg ?? true;
        const nextSort =
          body.watchlistSort === 'manual' ||
          body.watchlistSort === 'symbol' ||
          body.watchlistSort === 'price' ||
          body.watchlistSort === 'changePercent'
            ? body.watchlistSort
            : existingWatchlist?.watchlistSort ?? 'manual';
        const nextSortDir =
          body.watchlistSortDir === 'asc' || body.watchlistSortDir === 'desc'
            ? body.watchlistSortDir
            : existingWatchlist?.watchlistSortDir ?? 'asc';
        const nextCustomSymbols = mergeCustomSymbolsLists(
          existingProfile.customSymbols,
          body.customSymbols
        );

        const nextWatchlistFields = {
          watchlists: body.watchlists,
          activeWatchlistId: nextActiveWatchlistId,
          showWatchlistChg: nextShowWatchlistChg,
          watchlistSort: nextSort,
          watchlistSortDir: nextSortDir,
          watchlistsUpdatedAt: incomingTs,
        };

        const nextProfile = {
          ...existingProfile,
          storeState: {
            ...existingStoreState,
            ...nextWatchlistFields,
          },
          customSymbols: nextCustomSymbols,
        };

        const updatedAt = await saveProfileData(userId, nextProfile);
        broadcastWatchlistEvent(
          userId,
          {
            ...nextWatchlistFields,
            customSymbols: nextCustomSymbols,
            senderId: clientId,
            userId,
          },
          clientId
        );

        sendJson(res, 200, {
          ok: true,
          stale: false,
          watchlistsUpdatedAt: incomingTs,
          updatedAt,
        });
        return;
      }

      if (pathname === '/api/profile/alerts/claim' && method === 'POST') {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        const rawKey = typeof body.claimKey === 'string' ? body.claimKey.trim() : '';
        if (!rawKey || rawKey.length > 300) {
          sendJson(res, 400, { error: 'Invalid claimKey.' });
          return;
        }
        const rawTtl =
          typeof body.ttlMs === 'number' && Number.isFinite(body.ttlMs)
            ? body.ttlMs
            : 900_000;
        const ttlMs = Math.max(5_000, Math.min(86_400_000, Math.round(rawTtl)));
        const now = Date.now();
        pruneAlertTriggerClaims(now);
        const scopedKey = `${auth.user.id}:${rawKey}`;
        const existingExp = alertTriggerClaims.get(scopedKey);
        if (typeof existingExp === 'number' && existingExp > now) {
          sendJson(res, 200, { ok: true, claimed: false });
          return;
        }
        alertTriggerClaims.set(scopedKey, now + ttlMs);
        sendJson(res, 200, { ok: true, claimed: true });
        return;
      }

      if (
        pathname === '/api/profile/alerts' &&
        (method === 'PATCH' || method === 'POST' || method === 'PUT')
      ) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        if (!Array.isArray(body.alerts) || !Array.isArray(body.alertLogs)) {
          sendJson(res, 400, { error: 'alerts and alertLogs must be arrays.' });
          return;
        }

        const incomingTs =
          typeof body.alertsUpdatedAt === 'number' && Number.isFinite(body.alertsUpdatedAt)
            ? body.alertsUpdatedAt
            : Date.now();
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const existingAlert = extractAlertSyncFromProfile(meta.data);
        if (existingAlert && existingAlert.alertsUpdatedAt > incomingTs) {
          sendJson(res, 200, {
            ok: true,
            stale: true,
            alertsUpdatedAt: existingAlert.alertsUpdatedAt,
            alertSync: existingAlert,
          });
          return;
        }

        const existingProfile = isPlainObject(meta.data) ? meta.data : {};
        const existingStoreState = isPlainObject(existingProfile.storeState)
          ? existingProfile.storeState
          : {};
        const normalizedTg = normalizeTelegramConfig(body.telegramConfig);
        const nextAlertSort =
          body.alertSort !== undefined
            ? normalizeAlertSort(body.alertSort, existingAlert?.alertSort ?? 'created_desc')
            : existingAlert?.alertSort ?? 'created_desc';
        const nextAlertLogSort =
          body.alertLogSort !== undefined
            ? normalizeAlertLogSort(body.alertLogSort, existingAlert?.alertLogSort ?? 'date_desc')
            : existingAlert?.alertLogSort ?? 'date_desc';
        const nextAlertStatusFilter =
          body.alertStatusFilter !== undefined
            ? normalizeAlertStatusFilter(
                body.alertStatusFilter,
                existingAlert?.alertStatusFilter ?? 'all'
              )
            : existingAlert?.alertStatusFilter ?? 'all';
        const nextAlertCurrentSymbolOnly =
          typeof body.alertCurrentSymbolOnly === 'boolean'
            ? body.alertCurrentSymbolOnly
            : existingAlert?.alertCurrentSymbolOnly ?? false;
        const nextAlertNotificationDefaults =
          body.alertNotificationDefaults !== undefined
            ? normalizeAlertNotificationDefaults(
                body.alertNotificationDefaults,
                existingAlert?.alertNotificationDefaults
              )
            : normalizeAlertNotificationDefaults(existingAlert?.alertNotificationDefaults);

        const nextAlertFields = {
          alerts: body.alerts,
          alertLogs: body.alertLogs.slice(0, 200),
          ...(normalizedTg ? { telegramConfig: normalizedTg } : {}),
          alertSort: nextAlertSort,
          alertLogSort: nextAlertLogSort,
          alertStatusFilter: nextAlertStatusFilter,
          alertCurrentSymbolOnly: nextAlertCurrentSymbolOnly,
          alertNotificationDefaults: nextAlertNotificationDefaults,
          alertsUpdatedAt: incomingTs,
        };

        const nextProfile = {
          ...existingProfile,
          storeState: {
            ...existingStoreState,
            ...nextAlertFields,
          },
        };

        const updatedAt = await saveProfileData(userId, nextProfile);
        broadcastAlertEvent(
          userId,
          {
            ...nextAlertFields,
            senderId: clientId,
            userId,
          },
          clientId
        );

        sendJson(res, 200, {
          ok: true,
          stale: false,
          alertsUpdatedAt: incomingTs,
          updatedAt,
        });
        return;
      }

      if (
        pathname === '/api/profile/indicators' &&
        (method === 'PATCH' || method === 'POST' || method === 'PUT')
      ) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        if (!Array.isArray(body.favoriteIndicators)) {
          sendJson(res, 400, { error: 'favoriteIndicators must be an array.' });
          return;
        }

        const incomingTs =
          typeof body.indicatorsUpdatedAt === 'number' &&
          Number.isFinite(body.indicatorsUpdatedAt)
            ? body.indicatorsUpdatedAt
            : Date.now();
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const existingIndicator = extractIndicatorSyncFromProfile(meta.data);
        if (existingIndicator && existingIndicator.indicatorsUpdatedAt > incomingTs) {
          sendJson(res, 200, {
            ok: true,
            stale: true,
            indicatorsUpdatedAt: existingIndicator.indicatorsUpdatedAt,
            indicatorSync: existingIndicator,
          });
          return;
        }

        const existingProfile = isPlainObject(meta.data) ? meta.data : {};
        const existingStoreState = isPlainObject(existingProfile.storeState)
          ? existingProfile.storeState
          : {};
        const nextIndicatorFields = {
          favoriteIndicators: normalizeFavoriteIndicators(body.favoriteIndicators) ?? [],
          pineScripts: Array.isArray(body.pineScripts)
            ? normalizePineScripts(body.pineScripts) ?? []
            : existingIndicator?.pineScripts ?? [],
          indicatorsUpdatedAt: incomingTs,
        };

        const nextProfile = {
          ...existingProfile,
          storeState: {
            ...existingStoreState,
            ...nextIndicatorFields,
          },
        };

        const updatedAt = await saveProfileData(userId, nextProfile);
        broadcastIndicatorEvent(
          userId,
          {
            ...nextIndicatorFields,
            senderId: clientId,
            userId,
          },
          clientId
        );

        sendJson(res, 200, {
          ok: true,
          stale: false,
          indicatorsUpdatedAt: incomingTs,
          updatedAt,
        });
        return;
      }

      if (
        pathname === '/api/profile/right-panel' &&
        (method === 'PATCH' || method === 'POST' || method === 'PUT')
      ) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        if (!isValidRightPanelTab(body.rightPanelTab)) {
          sendJson(res, 400, { error: 'Invalid rightPanelTab value.' });
          return;
        }

        const incomingTs =
          typeof body.rightPanelUpdatedAt === 'number' &&
          Number.isFinite(body.rightPanelUpdatedAt)
            ? body.rightPanelUpdatedAt
            : Date.now();
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const existingRightPanel = extractRightPanelSyncFromProfile(meta.data);
        if (existingRightPanel && existingRightPanel.rightPanelUpdatedAt > incomingTs) {
          sendJson(res, 200, {
            ok: true,
            stale: true,
            rightPanelUpdatedAt: existingRightPanel.rightPanelUpdatedAt,
            rightPanelSync: existingRightPanel,
          });
          return;
        }

        const existingProfile = isPlainObject(meta.data) ? meta.data : {};
        const existingStoreState = isPlainObject(existingProfile.storeState)
          ? existingProfile.storeState
          : {};
        const nextRightPanelFields = {
          rightPanelTab: body.rightPanelTab,
          rightSidebarWidth: normalizeRightSidebarWidth(
            body.rightSidebarWidth,
            existingRightPanel?.rightSidebarWidth ?? 315
          ),
          rightPanelUpdatedAt: incomingTs,
        };

        const nextProfile = {
          ...existingProfile,
          storeState: {
            ...existingStoreState,
            ...nextRightPanelFields,
          },
        };

        const updatedAt = await saveProfileData(userId, nextProfile);
        broadcastRightPanelEvent(
          userId,
          {
            ...nextRightPanelFields,
            senderId: clientId,
            userId,
          },
          clientId
        );

        sendJson(res, 200, {
          ok: true,
          stale: false,
          rightPanelUpdatedAt: incomingTs,
          updatedAt,
        });
        return;
      }

      if (
        pathname === '/api/profile/position-drawings' &&
        (method === 'PATCH' || method === 'POST' || method === 'PUT')
      ) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        if (!Array.isArray(body.positionDrawings)) {
          sendJson(res, 400, { error: 'positionDrawings must be an array.' });
          return;
        }

        const incomingTs =
          typeof body.positionDrawingsUpdatedAt === 'number' &&
          Number.isFinite(body.positionDrawingsUpdatedAt)
            ? body.positionDrawingsUpdatedAt
            : Date.now();
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const existingPos = extractPositionDrawingSyncFromProfile(meta.data);
        if (existingPos && existingPos.positionDrawingsUpdatedAt > incomingTs) {
          sendJson(res, 200, {
            ok: true,
            stale: true,
            positionDrawingsUpdatedAt: existingPos.positionDrawingsUpdatedAt,
            positionDrawingSync: existingPos,
          });
          return;
        }

        const existingProfile = isPlainObject(meta.data) ? meta.data : {};
        const existingStoreState = isPlainObject(existingProfile.storeState)
          ? existingProfile.storeState
          : {};
        const nextPositionDrawings = normalizePositionDrawings(body.positionDrawings);
        const nextDrawings = replaceSyncedOrderPositionDrawingsInList(
          existingStoreState.drawings,
          nextPositionDrawings
        );
        const nextSavedLayouts = Array.isArray(existingStoreState.savedLayouts)
          ? existingStoreState.savedLayouts.map((layoutEntry) =>
              isPlainObject(layoutEntry)
                ? {
                    ...layoutEntry,
                    drawings: replaceSyncedOrderPositionDrawingsInList(
                      layoutEntry.drawings,
                      nextPositionDrawings
                    ),
                  }
                : layoutEntry
            )
          : existingStoreState.savedLayouts;

        const nextProfile = {
          ...existingProfile,
          storeState: {
            ...existingStoreState,
            drawings: nextDrawings,
            ...(Array.isArray(nextSavedLayouts) ? { savedLayouts: nextSavedLayouts } : {}),
            positionDrawingsUpdatedAt: incomingTs,
          },
        };

        const updatedAt = await saveProfileData(userId, nextProfile);
        broadcastPositionDrawingsEvent(
          userId,
          {
            positionDrawings: nextPositionDrawings,
            positionDrawingsUpdatedAt: incomingTs,
            senderId: clientId,
            userId,
          },
          clientId
        );

        sendJson(res, 200, {
          ok: true,
          stale: false,
          positionDrawingsUpdatedAt: incomingTs,
          updatedAt,
        });
        return;
      }

      if (
        pathname === '/api/profile/paper-trading' &&
        (method === 'PATCH' || method === 'POST' || method === 'PUT')
      ) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        if (
          typeof body.balance !== 'number' ||
          !Number.isFinite(body.balance) ||
          typeof body.realizedPnl !== 'number' ||
          !Number.isFinite(body.realizedPnl) ||
          !Array.isArray(body.positions) ||
          !Array.isArray(body.openOrders) ||
          !Array.isArray(body.orderHistory)
        ) {
          sendJson(res, 400, {
            error: 'Invalid paper trading payload.',
          });
          return;
        }

        const incomingTs =
          typeof body.paperTradingUpdatedAt === 'number' &&
          Number.isFinite(body.paperTradingUpdatedAt)
            ? body.paperTradingUpdatedAt
            : Date.now();
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';

        const userId = auth.user.id;
        const meta = await loadProfileMeta(userId);
        const existingPaper = extractPaperTradingSyncFromProfile(meta.data);
        if (existingPaper && existingPaper.paperTradingUpdatedAt > incomingTs) {
          sendJson(res, 200, {
            ok: true,
            stale: true,
            paperTradingUpdatedAt: existingPaper.paperTradingUpdatedAt,
            paperTradingSync: existingPaper,
          });
          return;
        }

        const existingProfile = isPlainObject(meta.data) ? meta.data : {};
        const existingStoreState = isPlainObject(existingProfile.storeState)
          ? existingProfile.storeState
          : {};
        const nextPaperFields = {
          balance: body.balance,
          realizedPnl: body.realizedPnl,
          positions: normalizePaperPositions(body.positions),
          openOrders: normalizePaperOrders(body.openOrders),
          orderHistory: normalizePaperOrderHistory(body.orderHistory),
          paperTradingUpdatedAt: incomingTs,
        };

        const nextProfile = {
          ...existingProfile,
          storeState: {
            ...existingStoreState,
            ...nextPaperFields,
          },
        };

        const updatedAt = await saveProfileData(userId, nextProfile);
        broadcastPaperTradingEvent(
          userId,
          {
            ...nextPaperFields,
            senderId: clientId,
            userId,
          },
          clientId
        );

        sendJson(res, 200, {
          ok: true,
          stale: false,
          paperTradingUpdatedAt: incomingTs,
          updatedAt,
        });
        return;
      }

      if (pathname === '/api/profile' && method === 'GET') {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const meta = await loadProfileMeta(auth.user.id);
        sendJson(res, 200, {
          profile: meta.exists ? meta.data : null,
          updatedAt: meta.updatedAt,
        });
        return;
      }

      if (pathname === '/api/profile' && (method === 'PUT' || method === 'POST')) {
        const auth = getAuthenticatedSession(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Authentication required.' });
          return;
        }
        const body = await readJsonBody(req);
        const profileData = isPlainObject(body.data) ? body.data : body;
        if (!isPlainObject(profileData)) {
          sendJson(res, 400, { error: 'Profile data must be an object.' });
          return;
        }

        const userId = auth.user.id;
        const existingMeta = await loadProfileMeta(userId);
        const existingWl = extractWatchlistSyncFromProfile(existingMeta.data);
        const existingAlert = extractAlertSyncFromProfile(existingMeta.data);
        const existingInd = extractIndicatorSyncFromProfile(existingMeta.data);
        const existingRightPanel = extractRightPanelSyncFromProfile(existingMeta.data);
        const existingPos = extractPositionDrawingSyncFromProfile(existingMeta.data);
        const existingPaper = extractPaperTradingSyncFromProfile(existingMeta.data);
        const incomingStoreState = isPlainObject(profileData.storeState)
          ? profileData.storeState
          : null;
        const incomingWlTs =
          typeof incomingStoreState?.watchlistsUpdatedAt === 'number' &&
          Number.isFinite(incomingStoreState.watchlistsUpdatedAt)
            ? incomingStoreState.watchlistsUpdatedAt
            : 0;
        const incomingAlertTs =
          typeof incomingStoreState?.alertsUpdatedAt === 'number' &&
          Number.isFinite(incomingStoreState.alertsUpdatedAt)
            ? incomingStoreState.alertsUpdatedAt
            : 0;
        const incomingIndTs =
          typeof incomingStoreState?.indicatorsUpdatedAt === 'number' &&
          Number.isFinite(incomingStoreState.indicatorsUpdatedAt)
            ? incomingStoreState.indicatorsUpdatedAt
            : 0;
        const incomingRightPanelTs =
          typeof incomingStoreState?.rightPanelUpdatedAt === 'number' &&
          Number.isFinite(incomingStoreState.rightPanelUpdatedAt)
            ? incomingStoreState.rightPanelUpdatedAt
            : 0;
        const incomingPosTs =
          typeof incomingStoreState?.positionDrawingsUpdatedAt === 'number' &&
          Number.isFinite(incomingStoreState.positionDrawingsUpdatedAt)
            ? incomingStoreState.positionDrawingsUpdatedAt
            : 0;
        const incomingPaperTs =
          typeof incomingStoreState?.paperTradingUpdatedAt === 'number' &&
          Number.isFinite(incomingStoreState.paperTradingUpdatedAt)
            ? incomingStoreState.paperTradingUpdatedAt
            : 0;

        let shouldBroadcastWatchlist = false;
        let shouldBroadcastAlerts = false;
        let shouldBroadcastIndicators = false;
        let shouldBroadcastRightPanel = false;
        let shouldBroadcastPositionDrawings = false;
        let shouldBroadcastPaperTrading = false;
        let nextProfile = profileData;
        let nextStoreState = incomingStoreState ? { ...incomingStoreState } : null;

        if (existingWl && nextStoreState && existingWl.watchlistsUpdatedAt > incomingWlTs) {
          nextStoreState.watchlists = existingWl.watchlists;
          nextStoreState.activeWatchlistId = existingWl.activeWatchlistId;
          nextStoreState.showWatchlistChg = existingWl.showWatchlistChg;
          nextStoreState.watchlistSort = existingWl.watchlistSort;
          nextStoreState.watchlistSortDir = existingWl.watchlistSortDir;
          nextStoreState.watchlistsUpdatedAt = existingWl.watchlistsUpdatedAt;
          nextProfile = {
            ...nextProfile,
            storeState: nextStoreState,
            customSymbols: mergeCustomSymbolsLists(
              nextProfile.customSymbols,
              existingWl.customSymbols
            ),
          };
        } else if (
          nextStoreState &&
          Array.isArray(nextStoreState.watchlists) &&
          nextStoreState.watchlists.length > 0 &&
          (!existingWl || incomingWlTs > existingWl.watchlistsUpdatedAt)
        ) {
          shouldBroadcastWatchlist = true;
        }

        if (existingAlert && nextStoreState && existingAlert.alertsUpdatedAt > incomingAlertTs) {
          nextStoreState.alerts = existingAlert.alerts;
          nextStoreState.alertLogs = existingAlert.alertLogs;
          nextStoreState.alertSort = existingAlert.alertSort;
          nextStoreState.alertLogSort = existingAlert.alertLogSort;
          nextStoreState.alertStatusFilter = existingAlert.alertStatusFilter;
          nextStoreState.alertCurrentSymbolOnly = existingAlert.alertCurrentSymbolOnly;
          if (existingAlert.alertNotificationDefaults) {
            nextStoreState.alertNotificationDefaults = existingAlert.alertNotificationDefaults;
          }
          nextStoreState.alertsUpdatedAt = existingAlert.alertsUpdatedAt;
          if (existingAlert.telegramConfig) {
            nextStoreState.telegramConfig = existingAlert.telegramConfig;
          }
          nextProfile = {
            ...nextProfile,
            storeState: nextStoreState,
          };
        } else if (
          nextStoreState &&
          (Array.isArray(nextStoreState.alerts) || Array.isArray(nextStoreState.alertLogs)) &&
          (!existingAlert || incomingAlertTs > existingAlert.alertsUpdatedAt)
        ) {
          shouldBroadcastAlerts = true;
        }

        if (existingInd && nextStoreState && existingInd.indicatorsUpdatedAt > incomingIndTs) {
          nextStoreState.favoriteIndicators = existingInd.favoriteIndicators;
          nextStoreState.pineScripts = existingInd.pineScripts;
          nextStoreState.indicatorsUpdatedAt = existingInd.indicatorsUpdatedAt;
          nextProfile = {
            ...nextProfile,
            storeState: nextStoreState,
          };
        } else if (
          nextStoreState &&
          (Array.isArray(nextStoreState.favoriteIndicators) ||
            Array.isArray(nextStoreState.pineScripts)) &&
          (!existingInd || incomingIndTs > existingInd.indicatorsUpdatedAt)
        ) {
          shouldBroadcastIndicators = true;
        }

        if (
          existingRightPanel &&
          nextStoreState &&
          existingRightPanel.rightPanelUpdatedAt > incomingRightPanelTs
        ) {
          nextStoreState.rightPanelTab = existingRightPanel.rightPanelTab;
          nextStoreState.rightSidebarWidth = existingRightPanel.rightSidebarWidth;
          nextStoreState.rightPanelUpdatedAt = existingRightPanel.rightPanelUpdatedAt;
          nextProfile = {
            ...nextProfile,
            storeState: nextStoreState,
          };
        } else if (
          nextStoreState &&
          (isValidRightPanelTab(nextStoreState.rightPanelTab) ||
            typeof nextStoreState.rightSidebarWidth === 'number') &&
          (!existingRightPanel ||
            incomingRightPanelTs > existingRightPanel.rightPanelUpdatedAt)
        ) {
          shouldBroadcastRightPanel = true;
        }

        if (
          existingPos &&
          nextStoreState &&
          existingPos.positionDrawingsUpdatedAt > incomingPosTs
        ) {
          nextStoreState.drawings = replaceSyncedOrderPositionDrawingsInList(
            nextStoreState.drawings,
            existingPos.positionDrawings
          );
          if (Array.isArray(nextStoreState.savedLayouts)) {
            nextStoreState.savedLayouts = nextStoreState.savedLayouts.map((layoutEntry) =>
              isPlainObject(layoutEntry)
                ? {
                    ...layoutEntry,
                    drawings: replaceSyncedOrderPositionDrawingsInList(
                      layoutEntry.drawings,
                      existingPos.positionDrawings
                    ),
                  }
                : layoutEntry
            );
          }
          nextStoreState.positionDrawingsUpdatedAt = existingPos.positionDrawingsUpdatedAt;
          nextProfile = {
            ...nextProfile,
            storeState: nextStoreState,
          };
        } else if (
          nextStoreState &&
          (!existingPos || incomingPosTs > existingPos.positionDrawingsUpdatedAt)
        ) {
          shouldBroadcastPositionDrawings = true;
        }

        if (
          existingPaper &&
          nextStoreState &&
          existingPaper.paperTradingUpdatedAt > incomingPaperTs
        ) {
          nextStoreState.balance = existingPaper.balance;
          nextStoreState.realizedPnl = existingPaper.realizedPnl;
          nextStoreState.positions = existingPaper.positions;
          nextStoreState.openOrders = existingPaper.openOrders;
          nextStoreState.orderHistory = existingPaper.orderHistory;
          nextStoreState.paperTradingUpdatedAt = existingPaper.paperTradingUpdatedAt;
          nextProfile = {
            ...nextProfile,
            storeState: nextStoreState,
          };
        } else if (
          nextStoreState &&
          (Array.isArray(nextStoreState.positions) ||
            Array.isArray(nextStoreState.openOrders) ||
            Array.isArray(nextStoreState.orderHistory) ||
            typeof nextStoreState.balance === 'number' ||
            typeof nextStoreState.realizedPnl === 'number') &&
          (!existingPaper || incomingPaperTs > existingPaper.paperTradingUpdatedAt)
        ) {
          shouldBroadcastPaperTrading = true;
        }

        const updatedAt = await saveProfileData(userId, nextProfile);

        if (shouldBroadcastWatchlist) {
          const broadcastWl = extractWatchlistSyncFromProfile(nextProfile);
          if (broadcastWl) {
            broadcastWatchlistEvent(
              userId,
              {
                ...broadcastWl,
                senderId: '',
                userId,
              },
              ''
            );
          }
        }

        if (shouldBroadcastAlerts) {
          const broadcastAlerts = extractAlertSyncFromProfile(nextProfile);
          if (broadcastAlerts) {
            broadcastAlertEvent(
              userId,
              {
                ...broadcastAlerts,
                senderId: '',
                userId,
              },
              ''
            );
          }
        }

        if (shouldBroadcastIndicators) {
          const broadcastInd = extractIndicatorSyncFromProfile(nextProfile);
          if (broadcastInd) {
            broadcastIndicatorEvent(
              userId,
              {
                ...broadcastInd,
                senderId: '',
                userId,
              },
              ''
            );
          }
        }

        if (shouldBroadcastRightPanel) {
          const broadcastRp = extractRightPanelSyncFromProfile(nextProfile);
          if (broadcastRp) {
            broadcastRightPanelEvent(
              userId,
              {
                ...broadcastRp,
                senderId: '',
                userId,
              },
              ''
            );
          }
        }

        if (shouldBroadcastPositionDrawings) {
          const broadcastPos = extractPositionDrawingSyncFromProfile(nextProfile);
          if (broadcastPos) {
            broadcastPositionDrawingsEvent(
              userId,
              {
                ...broadcastPos,
                senderId: '',
                userId,
              },
              ''
            );
          }
        }

        if (shouldBroadcastPaperTrading) {
          const broadcastPaper = extractPaperTradingSyncFromProfile(nextProfile);
          if (broadcastPaper) {
            broadcastPaperTradingEvent(
              userId,
              {
                ...broadcastPaper,
                senderId: '',
                userId,
              },
              ''
            );
          }
        }

        sendJson(res, 200, { ok: true, updatedAt });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      const message = status >= 500 ? 'Internal server error' : String(err?.message || 'Bad request');
      sendJson(res, status, { error: message });
    }
  };
}

export function tradeviewAccountPlugin() {
  const middleware = createAccountMiddleware();
  return {
    name: 'tradeview-account-plugin',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
