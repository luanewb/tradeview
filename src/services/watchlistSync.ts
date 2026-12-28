import { getPersistedCustomSymbols } from '../constants/markets';
import {
  type WatchlistSyncData,
  beaconPatchAccountWatchlists,
  patchAccountWatchlists,
} from './accountSync';
import {
  handleWatchlistAuthUnauthorized,
  isAutoSyncClean,
  markWatchlistSyncBaseline,
  useAuthStore,
} from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';

export const WATCHLIST_SYNC_STORAGE_KEY = 'tradeview-watchlist-sync-v1';
const WATCHLIST_SYNC_CHANNEL = 'tradeview-watchlist-sync';
const WATCHLIST_SSE_LOCK_PREFIX = 'tradeview-watchlist-sse-leader-';
const PATCH_DEBOUNCE_MS = 150;

export interface WatchlistSyncPacket extends WatchlistSyncData {
  senderId: string;
  userId: string | null;
  force?: boolean;
}

function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const TAB_CLIENT_ID = createClientId();

let broadcastChannel: BroadcastChannel | null = null;
let patchTimer: number | null = null;
let inflightPatch: Promise<boolean> | null = null;
let pendingPatch = false;

function clearPatchTimer() {
  if (patchTimer !== null) {
    window.clearTimeout(patchTimer);
    patchTimer = null;
  }
}

export function buildWatchlistSyncPacket(
  userIdOverride?: string | null
): WatchlistSyncPacket {
  const s = useTradeStore.getState();
  const userId =
    userIdOverride !== undefined ? userIdOverride : useAuthStore.getState().user?.id ?? null;
  return {
    watchlists: s.watchlists,
    activeWatchlistId: s.activeWatchlistId,
    showWatchlistChg: s.showWatchlistChg,
    watchlistSort: s.watchlistSort,
    watchlistSortDir: s.watchlistSortDir,
    watchlistsUpdatedAt: s.watchlistsUpdatedAt,
    customSymbols: getPersistedCustomSymbols(),
    senderId: TAB_CLIENT_ID,
    userId,
  };
}

export function readStoredWatchlistSyncPacket(): WatchlistSyncPacket | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WATCHLIST_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WatchlistSyncPacket;
    if (!parsed || !Array.isArray(parsed.watchlists) || parsed.watchlists.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredWatchlistSyncPacket(packet: WatchlistSyncPacket): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const { force: _force, ...toStore } = packet;
    localStorage.setItem(WATCHLIST_SYNC_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredWatchlistSyncPacket(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(WATCHLIST_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function postToBroadcastChannel(packet: WatchlistSyncPacket): void {
  try {
    broadcastChannel?.postMessage(packet);
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function applyIncomingWatchlistPacket(
  packet: WatchlistSyncPacket,
  options?: { force?: boolean; relayToSiblings?: boolean }
): boolean {
  if (!packet || !Array.isArray(packet.watchlists) || packet.watchlists.length === 0) {
    return false;
  }
  const force = Boolean(options?.force);
  if (packet.senderId === TAB_CLIENT_ID && !force) {
    return false;
  }

  const currentUserId = useAuthStore.getState().user?.id ?? null;
  if (
    !force &&
    packet.userId !== undefined &&
    packet.userId !== null &&
    currentUserId !== null &&
    packet.userId !== currentUserId
  ) {
    return false;
  }

  const wasClean = isAutoSyncClean();
  const applied = useTradeStore.getState().syncWatchlistsFromRemote(packet, { force });
  if (applied && wasClean) {
    markWatchlistSyncBaseline();
  }
  if (applied && options?.relayToSiblings) {
    const relayPacket: WatchlistSyncPacket = {
      ...packet,
      senderId: TAB_CLIENT_ID,
      userId: packet.userId !== undefined ? packet.userId : currentUserId,
      force: undefined,
    };
    writeStoredWatchlistSyncPacket(relayPacket);
    postToBroadcastChannel(relayPacket);
  }
  return applied;
}

export function sendWatchlistPatchToServer(): Promise<boolean> {
  if (!useAuthStore.getState().user) return Promise.resolve(false);
  if (inflightPatch) {
    pendingPatch = true;
    return inflightPatch;
  }

  clearPatchTimer();
  const packet = buildWatchlistSyncPacket();

  inflightPatch = (async () => {
    try {
      const res = await patchAccountWatchlists({
        watchlists: packet.watchlists,
        activeWatchlistId: packet.activeWatchlistId,
        showWatchlistChg: packet.showWatchlistChg,
        watchlistSort: packet.watchlistSort,
        watchlistSortDir: packet.watchlistSortDir,
        watchlistsUpdatedAt: packet.watchlistsUpdatedAt,
        customSymbols: packet.customSymbols,
        clientId: TAB_CLIENT_ID,
      });

      if (res.stale && res.watchlistSync) {
        const currentUserId = useAuthStore.getState().user?.id ?? null;
        applyIncomingWatchlistPacket(
          {
            ...res.watchlistSync,
            senderId: 'server',
            userId: currentUserId,
          },
          { relayToSiblings: true }
        );
      } else {
        markWatchlistSyncBaseline(res.updatedAt);
      }
      return true;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        handleWatchlistAuthUnauthorized();
      }
      return false;
    } finally {
      inflightPatch = null;
      if (pendingPatch && useAuthStore.getState().user) {
        pendingPatch = false;
        scheduleWatchlistPatch();
      }
    }
  })();

  return inflightPatch;
}

function scheduleWatchlistPatch(): void {
  if (!useAuthStore.getState().user) return;
  clearPatchTimer();
  patchTimer = window.setTimeout(() => {
    patchTimer = null;
    void sendWatchlistPatchToServer();
  }, PATCH_DEBOUNCE_MS);
}

export function publishLocalWatchlistChange(): void {
  const packet = buildWatchlistSyncPacket();
  writeStoredWatchlistSyncPacket(packet);
  postToBroadcastChannel(packet);
  if (useAuthStore.getState().user) {
    scheduleWatchlistPatch();
  }
}

export function flushPendingWatchlistPatch(): void {
  if (patchTimer === null) return;
  if (!useAuthStore.getState().user) {
    clearPatchTimer();
    return;
  }
  clearPatchTimer();
  const packet = buildWatchlistSyncPacket();
  beaconPatchAccountWatchlists({
    watchlists: packet.watchlists,
    activeWatchlistId: packet.activeWatchlistId,
    showWatchlistChg: packet.showWatchlistChg,
    watchlistSort: packet.watchlistSort,
    watchlistSortDir: packet.watchlistSortDir,
    watchlistsUpdatedAt: packet.watchlistsUpdatedAt,
    customSymbols: packet.customSymbols,
    clientId: TAB_CLIENT_ID,
  });
}

export function syncStoredWatchlistCacheFromStore(
  userId: string | null,
  broadcastToSiblings = false
): void {
  const packet = buildWatchlistSyncPacket(userId);
  writeStoredWatchlistSyncPacket(packet);
  if (broadcastToSiblings) {
    postToBroadcastChannel({ ...packet, force: true });
  }
}

export function reconcileLocalWatchlistAfterBootstrap(userId: string): void {
  const stored = readStoredWatchlistSyncPacket();
  const currentTs = useTradeStore.getState().watchlistsUpdatedAt;
  if (
    stored &&
    stored.userId === userId &&
    typeof stored.watchlistsUpdatedAt === 'number' &&
    stored.watchlistsUpdatedAt > currentTs
  ) {
    const applied = applyIncomingWatchlistPacket(
      { ...stored, senderId: 'local-cache', userId },
      { relayToSiblings: false }
    );
    if (applied) {
      void sendWatchlistPatchToServer();
      return;
    }
  }
  syncStoredWatchlistCacheFromStore(userId, false);
}

function handleSsePayload(rawData: string, userId: string): void {
  try {
    const parsed = JSON.parse(rawData) as {
      senderId?: string;
      userId?: string | null;
      watchlistSync?: WatchlistSyncData | null;
    } & Partial<WatchlistSyncData>;

    const candidate = parsed.watchlistSync !== undefined ? parsed.watchlistSync : parsed;
    if (!candidate || !Array.isArray(candidate.watchlists) || candidate.watchlists.length === 0) {
      return;
    }
    if (parsed.senderId && parsed.senderId === TAB_CLIENT_ID) {
      return;
    }

    applyIncomingWatchlistPacket(
      {
        watchlists: candidate.watchlists,
        activeWatchlistId: candidate.activeWatchlistId ?? '',
        showWatchlistChg: Boolean(candidate.showWatchlistChg),
        watchlistSort: candidate.watchlistSort ?? 'manual',
        watchlistSortDir: candidate.watchlistSortDir ?? 'asc',
        watchlistsUpdatedAt: candidate.watchlistsUpdatedAt ?? 0,
        customSymbols: candidate.customSymbols,
        senderId: parsed.senderId || 'server',
        userId: parsed.userId !== undefined ? parsed.userId : userId,
      },
      { relayToSiblings: true }
    );
  } catch {
    // Ignore malformed SSE payload
  }
}

export function startWatchlistSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(WATCHLIST_SYNC_CHANNEL);
      broadcastChannel = channel;
      channel.onmessage = (ev: MessageEvent<WatchlistSyncPacket>) => {
        const data = ev.data;
        if (!data || typeof data !== 'object') return;
        applyIncomingWatchlistPacket(data, { force: Boolean(data.force) });
      };
    } catch {
      channel = null;
      broadcastChannel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== WATCHLIST_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as WatchlistSyncPacket;
      applyIncomingWatchlistPacket(parsed);
    } catch {
      // Ignore malformed storage event
    }
  };

  const syncFromCache = () => {
    const stored = readStoredWatchlistSyncPacket();
    if (stored) {
      applyIncomingWatchlistPacket(stored);
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      syncFromCache();
    }
  };

  const onFocus = () => {
    syncFromCache();
  };

  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onFocus);

  // Reactive SSE leader controller (1 SSE connection per browser via Web Locks)
  let currentLeaderUserId: string | null = null;
  let leaderAbort: AbortController | null = null;
  let activeEventSource: EventSource | null = null;
  let disposed = false;

  const stopSseLeader = () => {
    currentLeaderUserId = null;
    if (activeEventSource) {
      activeEventSource.close();
      activeEventSource = null;
    }
    if (leaderAbort) {
      leaderAbort.abort();
      leaderAbort = null;
    }
  };

  const openStreamForUser = (userId: string, signal: AbortSignal): Promise<void> => {
    return new Promise<void>((resolve) => {
      if (signal.aborted || disposed) {
        resolve();
        return;
      }

      const es = new EventSource(
        `/api/profile/events?clientId=${encodeURIComponent(TAB_CLIENT_ID)}`,
        { withCredentials: true }
      );
      activeEventSource = es;

      const finish = () => {
        if (activeEventSource === es) {
          activeEventSource = null;
        }
        es.close();
        signal.removeEventListener('abort', finish);
        resolve();
      };

      signal.addEventListener('abort', finish, { once: true });

      es.addEventListener('connected', (ev) => {
        const msg = ev as MessageEvent<string>;
        if (msg.data) {
          handleSsePayload(msg.data, userId);
        }
      });

      es.addEventListener('watchlist', (ev) => {
        const msg = ev as MessageEvent<string>;
        if (msg.data) {
          handleSsePayload(msg.data, userId);
        }
      });

      es.onerror = () => {
        if (!useAuthStore.getState().user) {
          finish();
        }
      };
    });
  };

  const startSseLeader = (userId: string) => {
    if (currentLeaderUserId === userId) return;
    stopSseLeader();
    currentLeaderUserId = userId;
    const ac = new AbortController();
    leaderAbort = ac;

    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      const lockName = `${WATCHLIST_SSE_LOCK_PREFIX}${userId}`;
      void navigator.locks
        .request(lockName, { signal: ac.signal }, () => openStreamForUser(userId, ac.signal))
        .catch((err) => {
          if (err && typeof err === 'object' && (err as DOMException).name === 'AbortError') {
            return;
          }
          if (!ac.signal.aborted && !disposed) {
            void openStreamForUser(userId, ac.signal);
          }
        });
    } else {
      void openStreamForUser(userId, ac.signal);
    }
  };

  const initialUserId = useAuthStore.getState().user?.id ?? null;
  if (initialUserId) {
    startSseLeader(initialUserId);
  }

  const unsubAuth = useAuthStore.subscribe((state) => {
    const nextUserId = state.user?.id ?? null;
    if (nextUserId) {
      startSseLeader(nextUserId);
    } else {
      stopSseLeader();
    }
  });

  return () => {
    disposed = true;
    clearPatchTimer();
    stopSseLeader();
    unsubAuth();
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onFocus);
    if (channel) {
      channel.close();
      if (broadcastChannel === channel) {
        broadcastChannel = null;
      }
    }
  };
}
