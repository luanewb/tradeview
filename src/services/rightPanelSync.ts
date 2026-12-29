import type { RightPanelTab } from '../types/trading';
import {
  type RightPanelSyncData,
  beaconPatchAccountRightPanel,
  patchAccountRightPanel,
} from './accountSync';
import { TAB_CLIENT_ID, subscribeProfileEvent } from './profileEvents';
import {
  handleWatchlistAuthUnauthorized,
  isAutoSyncClean,
  markWatchlistSyncBaseline,
  useAuthStore,
} from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';

export const RIGHT_PANEL_SYNC_STORAGE_KEY = 'tradeview-right-panel-sync-v1';
const RIGHT_PANEL_SYNC_CHANNEL = 'tradeview-right-panel-sync';
const PATCH_DEBOUNCE_MS = 150;

export interface RightPanelSyncPacket extends RightPanelSyncData {
  senderId: string;
  userId: string | null;
  force?: boolean;
}

function isValidRightPanelTab(raw: unknown): raw is RightPanelTab {
  return (
    raw === null ||
    raw === 'watchlist' ||
    raw === 'alerts' ||
    raw === 'order' ||
    raw === 'objects' ||
    raw === 'movers'
  );
}

function normalizeRightSidebarWidth(raw: unknown, fallback = 315): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(260, Math.min(480, Math.round(raw)));
  }
  return fallback;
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

export function buildRightPanelSyncPacket(
  userIdOverride?: string | null
): RightPanelSyncPacket {
  const s = useTradeStore.getState();
  const userId =
    userIdOverride !== undefined ? userIdOverride : useAuthStore.getState().user?.id ?? null;
  return {
    rightPanelTab: s.rightPanelTab,
    rightSidebarWidth: s.rightSidebarWidth,
    rightPanelUpdatedAt: s.rightPanelUpdatedAt,
    senderId: TAB_CLIENT_ID,
    userId,
  };
}

export function readStoredRightPanelSyncPacket(): RightPanelSyncPacket | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(RIGHT_PANEL_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RightPanelSyncPacket;
    if (!parsed || typeof parsed !== 'object' || !isValidRightPanelTab(parsed.rightPanelTab)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredRightPanelSyncPacket(packet: RightPanelSyncPacket): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const { force: _force, ...toStore } = packet;
    localStorage.setItem(RIGHT_PANEL_SYNC_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredRightPanelSyncPacket(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(RIGHT_PANEL_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function postToBroadcastChannel(packet: RightPanelSyncPacket): void {
  try {
    broadcastChannel?.postMessage(packet);
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function applyIncomingRightPanelPacket(
  packet: RightPanelSyncPacket,
  options?: { force?: boolean; relayToSiblings?: boolean }
): boolean {
  if (!packet || typeof packet !== 'object' || !isValidRightPanelTab(packet.rightPanelTab)) {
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
  const applied = useTradeStore.getState().syncRightPanelFromRemote(packet, { force });
  if (applied && wasClean) {
    markWatchlistSyncBaseline();
  }
  if (applied && options?.relayToSiblings) {
    const relayPacket: RightPanelSyncPacket = {
      ...packet,
      rightSidebarWidth: normalizeRightSidebarWidth(
        packet.rightSidebarWidth,
        useTradeStore.getState().rightSidebarWidth
      ),
      senderId: TAB_CLIENT_ID,
      userId: packet.userId !== undefined ? packet.userId : currentUserId,
      force: undefined,
    };
    writeStoredRightPanelSyncPacket(relayPacket);
    postToBroadcastChannel(relayPacket);
  }
  return applied;
}

export function sendRightPanelPatchToServer(): Promise<boolean> {
  if (!useAuthStore.getState().user) return Promise.resolve(false);
  if (inflightPatch) {
    pendingPatch = true;
    return inflightPatch;
  }

  clearPatchTimer();
  const packet = buildRightPanelSyncPacket();

  inflightPatch = (async () => {
    try {
      const res = await patchAccountRightPanel({
        rightPanelTab: packet.rightPanelTab,
        rightSidebarWidth: packet.rightSidebarWidth,
        rightPanelUpdatedAt: packet.rightPanelUpdatedAt,
        clientId: TAB_CLIENT_ID,
      });

      if (res.stale && res.rightPanelSync) {
        const currentUserId = useAuthStore.getState().user?.id ?? null;
        applyIncomingRightPanelPacket(
          {
            ...res.rightPanelSync,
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
        scheduleRightPanelPatch();
      }
    }
  })();

  return inflightPatch;
}

function scheduleRightPanelPatch(): void {
  if (!useAuthStore.getState().user) return;
  clearPatchTimer();
  patchTimer = window.setTimeout(() => {
    patchTimer = null;
    void sendRightPanelPatchToServer();
  }, PATCH_DEBOUNCE_MS);
}

export function publishLocalRightPanelChange(): void {
  const packet = buildRightPanelSyncPacket();
  writeStoredRightPanelSyncPacket(packet);
  postToBroadcastChannel(packet);
  if (useAuthStore.getState().user) {
    scheduleRightPanelPatch();
  }
}

export function flushPendingRightPanelPatch(): void {
  if (patchTimer === null) return;
  if (!useAuthStore.getState().user) {
    clearPatchTimer();
    return;
  }
  clearPatchTimer();
  const packet = buildRightPanelSyncPacket();
  beaconPatchAccountRightPanel({
    rightPanelTab: packet.rightPanelTab,
    rightSidebarWidth: packet.rightSidebarWidth,
    rightPanelUpdatedAt: packet.rightPanelUpdatedAt,
    clientId: TAB_CLIENT_ID,
  });
}

export function syncStoredRightPanelCacheFromStore(
  userId: string | null,
  broadcastToSiblings = false
): void {
  const packet = buildRightPanelSyncPacket(userId);
  writeStoredRightPanelSyncPacket(packet);
  if (broadcastToSiblings) {
    postToBroadcastChannel({ ...packet, force: true });
  }
}

export function reconcileLocalRightPanelAfterBootstrap(userId: string): void {
  const stored = readStoredRightPanelSyncPacket();
  const currentTs = useTradeStore.getState().rightPanelUpdatedAt;
  if (
    stored &&
    stored.userId === userId &&
    typeof stored.rightPanelUpdatedAt === 'number' &&
    stored.rightPanelUpdatedAt > currentTs
  ) {
    const applied = applyIncomingRightPanelPacket(
      { ...stored, senderId: 'local-cache', userId },
      { relayToSiblings: false }
    );
    if (applied) {
      void sendRightPanelPatchToServer();
      return;
    }
  }
  syncStoredRightPanelCacheFromStore(userId, false);
}

function handleSsePayload(rawData: string, userId: string): void {
  try {
    const parsed = JSON.parse(rawData) as {
      senderId?: string;
      userId?: string | null;
      rightPanelSync?: RightPanelSyncData | null;
    } & Partial<RightPanelSyncData>;

    const candidate = parsed.rightPanelSync !== undefined ? parsed.rightPanelSync : parsed;
    if (!candidate || typeof candidate !== 'object' || !isValidRightPanelTab(candidate.rightPanelTab)) {
      return;
    }
    if (parsed.senderId && parsed.senderId === TAB_CLIENT_ID) {
      return;
    }

    applyIncomingRightPanelPacket(
      {
        rightPanelTab: candidate.rightPanelTab,
        rightSidebarWidth: normalizeRightSidebarWidth(
          candidate.rightSidebarWidth,
          useTradeStore.getState().rightSidebarWidth
        ),
        rightPanelUpdatedAt:
          typeof candidate.rightPanelUpdatedAt === 'number' &&
          Number.isFinite(candidate.rightPanelUpdatedAt)
            ? candidate.rightPanelUpdatedAt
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

export function startRightPanelSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(RIGHT_PANEL_SYNC_CHANNEL);
      broadcastChannel = channel;
      channel.onmessage = (ev: MessageEvent<RightPanelSyncPacket>) => {
        const data = ev.data;
        if (!data || typeof data !== 'object') return;
        applyIncomingRightPanelPacket(data, { force: Boolean(data.force) });
      };
    } catch {
      channel = null;
      broadcastChannel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== RIGHT_PANEL_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as RightPanelSyncPacket;
      applyIncomingRightPanelPacket(parsed);
    } catch {
      // Ignore malformed storage event
    }
  };

  const syncFromCache = () => {
    const stored = readStoredRightPanelSyncPacket();
    if (stored) {
      applyIncomingRightPanelPacket(stored);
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
  const unsubRightPanel = subscribeProfileEvent('rightPanel', handleSsePayload);

  return () => {
    clearPatchTimer();
    unsubConnected();
    unsubRightPanel();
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
