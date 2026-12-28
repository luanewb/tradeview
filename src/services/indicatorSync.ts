import {
  type IndicatorSyncData,
  beaconPatchAccountIndicators,
  patchAccountIndicators,
} from './accountSync';
import { TAB_CLIENT_ID, subscribeProfileEvent } from './profileEvents';
import {
  handleWatchlistAuthUnauthorized,
  isAutoSyncClean,
  markWatchlistSyncBaseline,
  useAuthStore,
} from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';

export const INDICATOR_SYNC_STORAGE_KEY = 'tradeview-indicator-sync-v1';
const INDICATOR_SYNC_CHANNEL = 'tradeview-indicator-sync';
const PATCH_DEBOUNCE_MS = 150;

export interface IndicatorSyncPacket extends IndicatorSyncData {
  senderId: string;
  userId: string | null;
  force?: boolean;
}

let broadcastChannel: BroadcastChannel | null = null;
let patchTimer: number | null = null;
let inflightPatch: Promise<boolean> | null = null;
let pendingPatch = false;

function clearPatchTimer(): void {
  if (patchTimer !== null) {
    window.clearTimeout(patchTimer);
    patchTimer = null;
  }
}

export function buildIndicatorSyncPacket(
  userIdOverride?: string | null
): IndicatorSyncPacket {
  const s = useTradeStore.getState();
  const userId =
    userIdOverride !== undefined ? userIdOverride : useAuthStore.getState().user?.id ?? null;
  return {
    favoriteIndicators: s.favoriteIndicators,
    pineScripts: s.pineScripts,
    indicatorsUpdatedAt: s.indicatorsUpdatedAt,
    senderId: TAB_CLIENT_ID,
    userId,
  };
}

export function readStoredIndicatorSyncPacket(): IndicatorSyncPacket | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(INDICATOR_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IndicatorSyncPacket;
    if (!parsed || !Array.isArray(parsed.favoriteIndicators)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredIndicatorSyncPacket(packet: IndicatorSyncPacket): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const { force: _force, ...toStore } = packet;
    localStorage.setItem(INDICATOR_SYNC_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredIndicatorSyncPacket(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(INDICATOR_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function postToBroadcastChannel(packet: IndicatorSyncPacket): void {
  try {
    broadcastChannel?.postMessage(packet);
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function applyIncomingIndicatorPacket(
  packet: IndicatorSyncPacket,
  options?: { force?: boolean; relayToSiblings?: boolean }
): boolean {
  if (!packet || !Array.isArray(packet.favoriteIndicators)) {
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
  const applied = useTradeStore.getState().syncIndicatorsFromRemote(packet, { force });
  if (applied && wasClean) {
    markWatchlistSyncBaseline();
  }
  if (applied && options?.relayToSiblings) {
    const relayPacket: IndicatorSyncPacket = {
      ...packet,
      senderId: TAB_CLIENT_ID,
      userId: packet.userId !== undefined ? packet.userId : currentUserId,
      force: undefined,
    };
    writeStoredIndicatorSyncPacket(relayPacket);
    postToBroadcastChannel(relayPacket);
  }
  return applied;
}

export function sendIndicatorPatchToServer(): Promise<boolean> {
  if (!useAuthStore.getState().user) return Promise.resolve(false);
  if (inflightPatch) {
    pendingPatch = true;
    return inflightPatch;
  }

  clearPatchTimer();
  const packet = buildIndicatorSyncPacket();

  inflightPatch = (async () => {
    try {
      const res = await patchAccountIndicators({
        favoriteIndicators: packet.favoriteIndicators,
        pineScripts: packet.pineScripts,
        indicatorsUpdatedAt: packet.indicatorsUpdatedAt,
        clientId: TAB_CLIENT_ID,
      });

      if (res.stale && res.indicatorSync) {
        const currentUserId = useAuthStore.getState().user?.id ?? null;
        applyIncomingIndicatorPacket(
          {
            ...res.indicatorSync,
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
        scheduleIndicatorPatch();
      }
    }
  })();

  return inflightPatch;
}

function scheduleIndicatorPatch(): void {
  if (!useAuthStore.getState().user) return;
  clearPatchTimer();
  patchTimer = window.setTimeout(() => {
    patchTimer = null;
    void sendIndicatorPatchToServer();
  }, PATCH_DEBOUNCE_MS);
}

export function publishLocalIndicatorChange(): void {
  const packet = buildIndicatorSyncPacket();
  writeStoredIndicatorSyncPacket(packet);
  postToBroadcastChannel(packet);
  if (useAuthStore.getState().user) {
    scheduleIndicatorPatch();
  }
}

export function flushPendingIndicatorPatch(): void {
  if (patchTimer === null) return;
  if (!useAuthStore.getState().user) {
    clearPatchTimer();
    return;
  }
  clearPatchTimer();
  const packet = buildIndicatorSyncPacket();
  beaconPatchAccountIndicators({
    favoriteIndicators: packet.favoriteIndicators,
    pineScripts: packet.pineScripts,
    indicatorsUpdatedAt: packet.indicatorsUpdatedAt,
    clientId: TAB_CLIENT_ID,
  });
}

export function syncStoredIndicatorCacheFromStore(
  userId: string | null,
  broadcastToSiblings = false
): void {
  const packet = buildIndicatorSyncPacket(userId);
  writeStoredIndicatorSyncPacket(packet);
  if (broadcastToSiblings) {
    postToBroadcastChannel({ ...packet, force: true });
  }
}

export function reconcileLocalIndicatorsAfterBootstrap(userId: string): void {
  const stored = readStoredIndicatorSyncPacket();
  const currentTs = useTradeStore.getState().indicatorsUpdatedAt;
  if (
    stored &&
    stored.userId === userId &&
    typeof stored.indicatorsUpdatedAt === 'number' &&
    stored.indicatorsUpdatedAt > currentTs
  ) {
    const applied = applyIncomingIndicatorPacket(
      { ...stored, senderId: 'local-cache', userId },
      { relayToSiblings: false }
    );
    if (applied) {
      void sendIndicatorPatchToServer();
      return;
    }
  }
  syncStoredIndicatorCacheFromStore(userId, false);
}

function handleSsePayload(rawData: string, userId: string): void {
  try {
    const parsed = JSON.parse(rawData) as {
      senderId?: string;
      userId?: string | null;
      indicatorSync?: IndicatorSyncData | null;
    } & Partial<IndicatorSyncData>;

    const candidate = parsed.indicatorSync !== undefined ? parsed.indicatorSync : parsed;
    if (!candidate || !Array.isArray(candidate.favoriteIndicators)) {
      return;
    }
    if (parsed.senderId && parsed.senderId === TAB_CLIENT_ID) {
      return;
    }

    applyIncomingIndicatorPacket(
      {
        favoriteIndicators: candidate.favoriteIndicators,
        pineScripts: Array.isArray(candidate.pineScripts)
          ? candidate.pineScripts
          : useTradeStore.getState().pineScripts,
        indicatorsUpdatedAt: candidate.indicatorsUpdatedAt ?? 0,
        senderId: parsed.senderId || 'server',
        userId: parsed.userId !== undefined ? parsed.userId : userId,
      },
      { relayToSiblings: true }
    );
  } catch {
    // Ignore malformed SSE payload
  }
}

export function startIndicatorSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(INDICATOR_SYNC_CHANNEL);
      broadcastChannel = channel;
      channel.onmessage = (ev: MessageEvent<IndicatorSyncPacket>) => {
        const data = ev.data;
        if (!data || typeof data !== 'object') return;
        applyIncomingIndicatorPacket(data, { force: Boolean(data.force) });
      };
    } catch {
      channel = null;
      broadcastChannel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== INDICATOR_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as IndicatorSyncPacket;
      applyIncomingIndicatorPacket(parsed);
    } catch {
      // Ignore malformed storage event
    }
  };

  const syncFromCache = () => {
    const stored = readStoredIndicatorSyncPacket();
    if (stored) {
      applyIncomingIndicatorPacket(stored);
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

  const unsubConnected = subscribeProfileEvent('connected', handleSsePayload);
  const unsubIndicators = subscribeProfileEvent('indicators', handleSsePayload);

  return () => {
    clearPatchTimer();
    unsubConnected();
    unsubIndicators();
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
