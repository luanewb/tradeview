import { isSyncedOrderPositionDrawing } from '../constants/drawingTools';
import type { DrawingObject } from '../types/trading';
import {
  type PositionDrawingSyncData,
  beaconPatchAccountPositionDrawings,
  patchAccountPositionDrawings,
} from './accountSync';
import { TAB_CLIENT_ID, subscribeProfileEvent } from './profileEvents';
import {
  handleWatchlistAuthUnauthorized,
  isAutoSyncClean,
  markWatchlistSyncBaseline,
  useAuthStore,
} from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';

export const POSITION_DRAWING_SYNC_STORAGE_KEY = 'tradeview-position-drawing-sync-v1';
const POSITION_DRAWING_SYNC_CHANNEL = 'tradeview-position-drawing-sync';
const PATCH_DEBOUNCE_MS = 150;

export interface PositionDrawingSyncPacket extends PositionDrawingSyncData {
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

function cloneSyncedOrderDrawings(drawings: DrawingObject[]): DrawingObject[] {
  return drawings.filter(isSyncedOrderPositionDrawing).map((d) => ({
    ...d,
    fromFilledOrder: true,
    points: d.points.map((pt) => ({ ...pt })),
    customLevels: d.customLevels ? d.customLevels.map((lvl) => ({ ...lvl })) : undefined,
    visibility: d.visibility ? { ...d.visibility } : undefined,
  }));
}

export function buildPositionDrawingSyncPacket(
  userIdOverride?: string | null
): PositionDrawingSyncPacket {
  const s = useTradeStore.getState();
  const userId =
    userIdOverride !== undefined ? userIdOverride : useAuthStore.getState().user?.id ?? null;
  return {
    positionDrawings: cloneSyncedOrderDrawings(s.drawings),
    positionDrawingsUpdatedAt: s.positionDrawingsUpdatedAt,
    senderId: TAB_CLIENT_ID,
    userId,
  };
}

export function readStoredPositionDrawingSyncPacket(): PositionDrawingSyncPacket | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(POSITION_DRAWING_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PositionDrawingSyncPacket;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.positionDrawings)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredPositionDrawingSyncPacket(packet: PositionDrawingSyncPacket): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const { force: _force, ...toStore } = packet;
    localStorage.setItem(POSITION_DRAWING_SYNC_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredPositionDrawingSyncPacket(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(POSITION_DRAWING_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function postToBroadcastChannel(packet: PositionDrawingSyncPacket): void {
  try {
    broadcastChannel?.postMessage(packet);
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function applyIncomingPositionDrawingPacket(
  packet: PositionDrawingSyncPacket,
  options?: { force?: boolean; relayToSiblings?: boolean }
): boolean {
  if (!packet || typeof packet !== 'object' || !Array.isArray(packet.positionDrawings)) {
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
  const applied = useTradeStore.getState().syncPositionDrawingsFromRemote(packet, { force });
  if (applied && wasClean) {
    markWatchlistSyncBaseline();
  }
  if (applied && options?.relayToSiblings) {
    const relayPacket: PositionDrawingSyncPacket = {
      positionDrawings: cloneSyncedOrderDrawings(packet.positionDrawings),
      positionDrawingsUpdatedAt: packet.positionDrawingsUpdatedAt,
      senderId: TAB_CLIENT_ID,
      userId: packet.userId !== undefined ? packet.userId : currentUserId,
      force: undefined,
    };
    writeStoredPositionDrawingSyncPacket(relayPacket);
    postToBroadcastChannel(relayPacket);
  }
  return applied;
}

export function sendPositionDrawingPatchToServer(): Promise<boolean> {
  if (!useAuthStore.getState().user) return Promise.resolve(false);
  if (inflightPatch) {
    pendingPatch = true;
    return inflightPatch;
  }

  clearPatchTimer();
  const packet = buildPositionDrawingSyncPacket();

  inflightPatch = (async () => {
    try {
      const res = await patchAccountPositionDrawings({
        positionDrawings: packet.positionDrawings,
        positionDrawingsUpdatedAt: packet.positionDrawingsUpdatedAt,
        clientId: TAB_CLIENT_ID,
      });

      if (res.stale && res.positionDrawingSync) {
        const currentUserId = useAuthStore.getState().user?.id ?? null;
        applyIncomingPositionDrawingPacket(
          {
            ...res.positionDrawingSync,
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
        schedulePositionDrawingPatch();
      }
    }
  })();

  return inflightPatch;
}

function schedulePositionDrawingPatch(): void {
  if (!useAuthStore.getState().user) return;
  clearPatchTimer();
  patchTimer = window.setTimeout(() => {
    patchTimer = null;
    void sendPositionDrawingPatchToServer();
  }, PATCH_DEBOUNCE_MS);
}

export function publishLocalPositionDrawingChange(): void {
  const packet = buildPositionDrawingSyncPacket();
  writeStoredPositionDrawingSyncPacket(packet);
  postToBroadcastChannel(packet);
  if (useAuthStore.getState().user) {
    schedulePositionDrawingPatch();
  }
}

export function flushPendingPositionDrawingPatch(): void {
  if (patchTimer === null) return;
  if (!useAuthStore.getState().user) {
    clearPatchTimer();
    return;
  }
  clearPatchTimer();
  const packet = buildPositionDrawingSyncPacket();
  beaconPatchAccountPositionDrawings({
    positionDrawings: packet.positionDrawings,
    positionDrawingsUpdatedAt: packet.positionDrawingsUpdatedAt,
    clientId: TAB_CLIENT_ID,
  });
}

export function syncStoredPositionDrawingCacheFromStore(
  userId: string | null,
  broadcastToSiblings = false
): void {
  const packet = buildPositionDrawingSyncPacket(userId);
  writeStoredPositionDrawingSyncPacket(packet);
  if (broadcastToSiblings) {
    postToBroadcastChannel({ ...packet, force: true });
  }
}

export function reconcileLocalPositionDrawingsAfterBootstrap(userId: string): void {
  const stored = readStoredPositionDrawingSyncPacket();
  const currentTs = useTradeStore.getState().positionDrawingsUpdatedAt;
  if (
    stored &&
    stored.userId === userId &&
    typeof stored.positionDrawingsUpdatedAt === 'number' &&
    stored.positionDrawingsUpdatedAt > currentTs
  ) {
    const applied = applyIncomingPositionDrawingPacket(
      { ...stored, senderId: 'local-cache', userId },
      { relayToSiblings: false }
    );
    if (applied) {
      void sendPositionDrawingPatchToServer();
      return;
    }
  }
  syncStoredPositionDrawingCacheFromStore(userId, false);
}

function handleSsePayload(rawData: string, userId: string): void {
  try {
    const parsed = JSON.parse(rawData) as {
      senderId?: string;
      userId?: string | null;
      positionDrawingSync?: PositionDrawingSyncData | null;
    } & Partial<PositionDrawingSyncData>;

    const candidate =
      parsed.positionDrawingSync !== undefined ? parsed.positionDrawingSync : parsed;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.positionDrawings)) {
      return;
    }
    if (parsed.senderId && parsed.senderId === TAB_CLIENT_ID) {
      return;
    }

    applyIncomingPositionDrawingPacket(
      {
        positionDrawings: candidate.positionDrawings,
        positionDrawingsUpdatedAt:
          typeof candidate.positionDrawingsUpdatedAt === 'number' &&
          Number.isFinite(candidate.positionDrawingsUpdatedAt)
            ? candidate.positionDrawingsUpdatedAt
            : 0,
        senderId: parsed.senderId || 'server',
        userId: parsed.userId !== undefined ? parsed.userId : userId,
      },
      { relayToSiblings: true }
    );
  } catch {
    // Ignore malformed SSE payload
  }
}

export function startPositionDrawingSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(POSITION_DRAWING_SYNC_CHANNEL);
      broadcastChannel = channel;
      channel.onmessage = (ev: MessageEvent<PositionDrawingSyncPacket>) => {
        const data = ev.data;
        if (!data || typeof data !== 'object') return;
        applyIncomingPositionDrawingPacket(data, { force: Boolean(data.force) });
      };
    } catch {
      channel = null;
      broadcastChannel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== POSITION_DRAWING_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as PositionDrawingSyncPacket;
      applyIncomingPositionDrawingPacket(parsed);
    } catch {
      // Ignore malformed storage event
    }
  };

  const syncFromCache = () => {
    const stored = readStoredPositionDrawingSyncPacket();
    if (stored) {
      applyIncomingPositionDrawingPacket(stored);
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
  const unsubPositionDrawings = subscribeProfileEvent('positionDrawings', handleSsePayload);

  return () => {
    clearPatchTimer();
    unsubConnected();
    unsubPositionDrawings();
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
