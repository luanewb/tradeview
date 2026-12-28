import {
  type AlertSyncData,
  beaconPatchAccountAlerts,
  patchAccountAlerts,
} from './accountSync';
import { TAB_CLIENT_ID, subscribeProfileEvent } from './profileEvents';
import {
  handleWatchlistAuthUnauthorized,
  isAutoSyncClean,
  markWatchlistSyncBaseline,
  useAuthStore,
} from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';

export const ALERT_SYNC_STORAGE_KEY = 'tradeview-alert-sync-v1';
const ALERT_SYNC_CHANNEL = 'tradeview-alert-sync';
const PATCH_DEBOUNCE_MS = 150;

export interface AlertSyncPacket extends AlertSyncData {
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

export function buildAlertSyncPacket(userIdOverride?: string | null): AlertSyncPacket {
  const s = useTradeStore.getState();
  const userId =
    userIdOverride !== undefined ? userIdOverride : useAuthStore.getState().user?.id ?? null;
  return {
    alerts: s.alerts,
    alertLogs: s.alertLogs,
    telegramConfig: s.telegramConfig,
    alertSort: s.alertSort,
    alertLogSort: s.alertLogSort,
    alertStatusFilter: s.alertStatusFilter,
    alertCurrentSymbolOnly: s.alertCurrentSymbolOnly,
    alertNotificationDefaults: s.alertNotificationDefaults,
    alertsUpdatedAt: s.alertsUpdatedAt,
    senderId: TAB_CLIENT_ID,
    userId,
  };
}

export function readStoredAlertSyncPacket(): AlertSyncPacket | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ALERT_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AlertSyncPacket;
    if (!parsed || !Array.isArray(parsed.alerts) || !Array.isArray(parsed.alertLogs)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredAlertSyncPacket(packet: AlertSyncPacket): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const { force: _force, ...toStore } = packet;
    localStorage.setItem(ALERT_SYNC_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredAlertSyncPacket(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(ALERT_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function postToBroadcastChannel(packet: AlertSyncPacket): void {
  try {
    broadcastChannel?.postMessage(packet);
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function applyIncomingAlertPacket(
  packet: AlertSyncPacket,
  options?: { force?: boolean; relayToSiblings?: boolean }
): boolean {
  if (!packet || !Array.isArray(packet.alerts) || !Array.isArray(packet.alertLogs)) {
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
  const applied = useTradeStore.getState().syncAlertsFromRemote(packet, { force });
  if (applied && wasClean) {
    markWatchlistSyncBaseline();
  }
  if (applied && options?.relayToSiblings) {
    const relayPacket: AlertSyncPacket = {
      ...packet,
      senderId: TAB_CLIENT_ID,
      userId: packet.userId !== undefined ? packet.userId : currentUserId,
      force: undefined,
    };
    writeStoredAlertSyncPacket(relayPacket);
    postToBroadcastChannel(relayPacket);
  }
  return applied;
}

export function sendAlertPatchToServer(): Promise<boolean> {
  if (!useAuthStore.getState().user) return Promise.resolve(false);
  if (inflightPatch) {
    pendingPatch = true;
    return inflightPatch;
  }

  clearPatchTimer();
  const packet = buildAlertSyncPacket();

  inflightPatch = (async () => {
    try {
      const res = await patchAccountAlerts({
        alerts: packet.alerts,
        alertLogs: packet.alertLogs,
        telegramConfig: packet.telegramConfig,
        alertSort: packet.alertSort,
        alertLogSort: packet.alertLogSort,
        alertStatusFilter: packet.alertStatusFilter,
        alertCurrentSymbolOnly: packet.alertCurrentSymbolOnly,
        alertNotificationDefaults: packet.alertNotificationDefaults,
        alertsUpdatedAt: packet.alertsUpdatedAt,
        clientId: TAB_CLIENT_ID,
      });

      if (res.stale && res.alertSync) {
        const currentUserId = useAuthStore.getState().user?.id ?? null;
        applyIncomingAlertPacket(
          {
            ...res.alertSync,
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
        scheduleAlertPatch();
      }
    }
  })();

  return inflightPatch;
}

function scheduleAlertPatch(): void {
  if (!useAuthStore.getState().user) return;
  clearPatchTimer();
  patchTimer = window.setTimeout(() => {
    patchTimer = null;
    void sendAlertPatchToServer();
  }, PATCH_DEBOUNCE_MS);
}

export function publishLocalAlertChange(): void {
  const packet = buildAlertSyncPacket();
  writeStoredAlertSyncPacket(packet);
  postToBroadcastChannel(packet);
  if (useAuthStore.getState().user) {
    scheduleAlertPatch();
  }
}

export function flushPendingAlertPatch(): void {
  if (patchTimer === null) return;
  if (!useAuthStore.getState().user) {
    clearPatchTimer();
    return;
  }
  clearPatchTimer();
  const packet = buildAlertSyncPacket();
  beaconPatchAccountAlerts({
    alerts: packet.alerts,
    alertLogs: packet.alertLogs,
    telegramConfig: packet.telegramConfig,
    alertSort: packet.alertSort,
    alertLogSort: packet.alertLogSort,
    alertStatusFilter: packet.alertStatusFilter,
    alertCurrentSymbolOnly: packet.alertCurrentSymbolOnly,
    alertNotificationDefaults: packet.alertNotificationDefaults,
    alertsUpdatedAt: packet.alertsUpdatedAt,
    clientId: TAB_CLIENT_ID,
  });
}

export function syncStoredAlertCacheFromStore(
  userId: string | null,
  broadcastToSiblings = false
): void {
  const packet = buildAlertSyncPacket(userId);
  writeStoredAlertSyncPacket(packet);
  if (broadcastToSiblings) {
    postToBroadcastChannel({ ...packet, force: true });
  }
}

export function reconcileLocalAlertsAfterBootstrap(userId: string): void {
  const stored = readStoredAlertSyncPacket();
  const currentTs = useTradeStore.getState().alertsUpdatedAt;
  if (
    stored &&
    stored.userId === userId &&
    typeof stored.alertsUpdatedAt === 'number' &&
    stored.alertsUpdatedAt > currentTs
  ) {
    const applied = applyIncomingAlertPacket(
      { ...stored, senderId: 'local-cache', userId },
      { relayToSiblings: false }
    );
    if (applied) {
      void sendAlertPatchToServer();
      return;
    }
  }
  syncStoredAlertCacheFromStore(userId, false);
}

function handleSsePayload(rawData: string, userId: string): void {
  try {
    const parsed = JSON.parse(rawData) as {
      senderId?: string;
      userId?: string | null;
      alertSync?: AlertSyncData | null;
    } & Partial<AlertSyncData>;

    const candidate = parsed.alertSync !== undefined ? parsed.alertSync : parsed;
    if (!candidate || !Array.isArray(candidate.alerts) || !Array.isArray(candidate.alertLogs)) {
      return;
    }
    if (parsed.senderId && parsed.senderId === TAB_CLIENT_ID) {
      return;
    }

    applyIncomingAlertPacket(
      {
        alerts: candidate.alerts,
        alertLogs: candidate.alertLogs,
        telegramConfig: candidate.telegramConfig,
        alertSort: candidate.alertSort,
        alertLogSort: candidate.alertLogSort,
        alertStatusFilter: candidate.alertStatusFilter,
        alertCurrentSymbolOnly: candidate.alertCurrentSymbolOnly,
        alertNotificationDefaults: candidate.alertNotificationDefaults,
        alertsUpdatedAt: candidate.alertsUpdatedAt ?? 0,
        senderId: parsed.senderId || 'server',
        userId: parsed.userId !== undefined ? parsed.userId : userId,
      },
      { relayToSiblings: true }
    );
  } catch {
    // Ignore malformed SSE payload
  }
}

export function startAlertSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(ALERT_SYNC_CHANNEL);
      broadcastChannel = channel;
      channel.onmessage = (ev: MessageEvent<AlertSyncPacket>) => {
        const data = ev.data;
        if (!data || typeof data !== 'object') return;
        applyIncomingAlertPacket(data, { force: Boolean(data.force) });
      };
    } catch {
      channel = null;
      broadcastChannel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== ALERT_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as AlertSyncPacket;
      applyIncomingAlertPacket(parsed);
    } catch {
      // Ignore malformed storage event
    }
  };

  const syncFromCache = () => {
    const stored = readStoredAlertSyncPacket();
    if (stored) {
      applyIncomingAlertPacket(stored);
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
  const unsubAlerts = subscribeProfileEvent('alerts', handleSsePayload);

  return () => {
    clearPatchTimer();
    unsubConnected();
    unsubAlerts();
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
