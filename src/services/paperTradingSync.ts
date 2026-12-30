import type { PaperOrder, PaperPosition, PaperTradeHistory } from '../types/trading';
import {
  type PaperTradingSyncData,
  beaconPatchAccountPaperTrading,
  patchAccountPaperTrading,
} from './accountSync';
import { TAB_CLIENT_ID, subscribeProfileEvent } from './profileEvents';
import {
  handleWatchlistAuthUnauthorized,
  isAutoSyncClean,
  markWatchlistSyncBaseline,
  useAuthStore,
} from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';

export const PAPER_TRADING_SYNC_STORAGE_KEY = 'tradeview-paper-trading-sync-v1';
const PAPER_TRADING_SYNC_CHANNEL = 'tradeview-paper-trading-sync';
const PATCH_DEBOUNCE_MS = 150;

export interface PaperTradingSyncPacket extends PaperTradingSyncData {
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

function clonePositions(positions: PaperPosition[]): PaperPosition[] {
  return positions.map((p) => ({ ...p }));
}

function cloneOrders(orders: PaperOrder[]): PaperOrder[] {
  return orders.map((o) => ({ ...o }));
}

function cloneOrderHistory(history: PaperTradeHistory[]): PaperTradeHistory[] {
  return history.slice(0, 200).map((h) => ({ ...h }));
}

function isValidPaperTradingData(raw: unknown): raw is PaperTradingSyncData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<PaperTradingSyncData>;
  return (
    typeof obj.balance === 'number' &&
    Number.isFinite(obj.balance) &&
    typeof obj.realizedPnl === 'number' &&
    Number.isFinite(obj.realizedPnl) &&
    Array.isArray(obj.positions) &&
    Array.isArray(obj.openOrders) &&
    Array.isArray(obj.orderHistory)
  );
}

export function buildPaperTradingSyncPacket(
  userIdOverride?: string | null
): PaperTradingSyncPacket {
  const s = useTradeStore.getState();
  const userId =
    userIdOverride !== undefined ? userIdOverride : useAuthStore.getState().user?.id ?? null;
  return {
    balance: s.balance,
    realizedPnl: s.realizedPnl,
    positions: clonePositions(s.positions),
    openOrders: cloneOrders(s.openOrders),
    orderHistory: cloneOrderHistory(s.orderHistory),
    paperTradingUpdatedAt: s.paperTradingUpdatedAt,
    senderId: TAB_CLIENT_ID,
    userId,
  };
}

export function readStoredPaperTradingSyncPacket(): PaperTradingSyncPacket | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PAPER_TRADING_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PaperTradingSyncPacket;
    if (!isValidPaperTradingData(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredPaperTradingSyncPacket(packet: PaperTradingSyncPacket): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const { force: _force, ...toStore } = packet;
    localStorage.setItem(PAPER_TRADING_SYNC_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredPaperTradingSyncPacket(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(PAPER_TRADING_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function postToBroadcastChannel(packet: PaperTradingSyncPacket): void {
  try {
    broadcastChannel?.postMessage(packet);
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function applyIncomingPaperTradingPacket(
  packet: PaperTradingSyncPacket,
  options?: { force?: boolean; relayToSiblings?: boolean }
): boolean {
  if (!isValidPaperTradingData(packet)) {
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
  const applied = useTradeStore.getState().syncPaperTradingFromRemote(packet, { force });
  if (applied && wasClean) {
    markWatchlistSyncBaseline();
  }
  if (applied && options?.relayToSiblings) {
    const relayPacket: PaperTradingSyncPacket = {
      balance: packet.balance,
      realizedPnl: packet.realizedPnl,
      positions: clonePositions(packet.positions),
      openOrders: cloneOrders(packet.openOrders),
      orderHistory: cloneOrderHistory(packet.orderHistory),
      paperTradingUpdatedAt: packet.paperTradingUpdatedAt,
      senderId: TAB_CLIENT_ID,
      userId: packet.userId !== undefined ? packet.userId : currentUserId,
      force: undefined,
    };
    writeStoredPaperTradingSyncPacket(relayPacket);
    postToBroadcastChannel(relayPacket);
  }
  return applied;
}

export function sendPaperTradingPatchToServer(): Promise<boolean> {
  if (!useAuthStore.getState().user) return Promise.resolve(false);
  if (inflightPatch) {
    pendingPatch = true;
    return inflightPatch;
  }

  clearPatchTimer();
  const packet = buildPaperTradingSyncPacket();

  inflightPatch = (async () => {
    try {
      const res = await patchAccountPaperTrading({
        balance: packet.balance,
        realizedPnl: packet.realizedPnl,
        positions: packet.positions,
        openOrders: packet.openOrders,
        orderHistory: packet.orderHistory,
        paperTradingUpdatedAt: packet.paperTradingUpdatedAt,
        clientId: TAB_CLIENT_ID,
      });

      if (res.stale && res.paperTradingSync) {
        const currentUserId = useAuthStore.getState().user?.id ?? null;
        applyIncomingPaperTradingPacket(
          {
            ...res.paperTradingSync,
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
        schedulePaperTradingPatch();
      }
    }
  })();

  return inflightPatch;
}

function schedulePaperTradingPatch(): void {
  if (!useAuthStore.getState().user) return;
  clearPatchTimer();
  patchTimer = window.setTimeout(() => {
    patchTimer = null;
    void sendPaperTradingPatchToServer();
  }, PATCH_DEBOUNCE_MS);
}

export function publishLocalPaperTradingChange(): void {
  const packet = buildPaperTradingSyncPacket();
  writeStoredPaperTradingSyncPacket(packet);
  postToBroadcastChannel(packet);
  if (useAuthStore.getState().user) {
    schedulePaperTradingPatch();
  }
}

export function flushPendingPaperTradingPatch(): void {
  if (patchTimer === null) return;
  if (!useAuthStore.getState().user) {
    clearPatchTimer();
    return;
  }
  clearPatchTimer();
  const packet = buildPaperTradingSyncPacket();
  beaconPatchAccountPaperTrading({
    balance: packet.balance,
    realizedPnl: packet.realizedPnl,
    positions: packet.positions,
    openOrders: packet.openOrders,
    orderHistory: packet.orderHistory,
    paperTradingUpdatedAt: packet.paperTradingUpdatedAt,
    clientId: TAB_CLIENT_ID,
  });
}

export function syncStoredPaperTradingCacheFromStore(
  userId: string | null,
  broadcastToSiblings = false
): void {
  const packet = buildPaperTradingSyncPacket(userId);
  writeStoredPaperTradingSyncPacket(packet);
  if (broadcastToSiblings) {
    postToBroadcastChannel({ ...packet, force: true });
  }
}

export function reconcileLocalPaperTradingAfterBootstrap(userId: string): void {
  const stored = readStoredPaperTradingSyncPacket();
  const currentTs = useTradeStore.getState().paperTradingUpdatedAt;
  if (
    stored &&
    stored.userId === userId &&
    typeof stored.paperTradingUpdatedAt === 'number' &&
    stored.paperTradingUpdatedAt > currentTs
  ) {
    const applied = applyIncomingPaperTradingPacket(
      { ...stored, senderId: 'local-cache', userId },
      { relayToSiblings: false }
    );
    if (applied) {
      void sendPaperTradingPatchToServer();
      return;
    }
  }
  syncStoredPaperTradingCacheFromStore(userId, false);
}

function handleSsePayload(rawData: string, userId: string): void {
  try {
    const parsed = JSON.parse(rawData) as {
      senderId?: string;
      userId?: string | null;
      paperTradingSync?: PaperTradingSyncData | null;
    } & Partial<PaperTradingSyncData>;

    const candidate =
      parsed.paperTradingSync !== undefined ? parsed.paperTradingSync : parsed;
    if (!isValidPaperTradingData(candidate)) {
      return;
    }
    if (parsed.senderId && parsed.senderId === TAB_CLIENT_ID) {
      return;
    }

    applyIncomingPaperTradingPacket(
      {
        balance: candidate.balance,
        realizedPnl: candidate.realizedPnl,
        positions: candidate.positions,
        openOrders: candidate.openOrders,
        orderHistory: candidate.orderHistory,
        paperTradingUpdatedAt:
          typeof candidate.paperTradingUpdatedAt === 'number' &&
          Number.isFinite(candidate.paperTradingUpdatedAt)
            ? candidate.paperTradingUpdatedAt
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

export function startPaperTradingSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(PAPER_TRADING_SYNC_CHANNEL);
      broadcastChannel = channel;
      channel.onmessage = (ev: MessageEvent<PaperTradingSyncPacket>) => {
        const data = ev.data;
        if (!data || typeof data !== 'object') return;
        applyIncomingPaperTradingPacket(data, { force: Boolean(data.force) });
      };
    } catch {
      channel = null;
      broadcastChannel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== PAPER_TRADING_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as PaperTradingSyncPacket;
      applyIncomingPaperTradingPacket(parsed);
    } catch {
      // Ignore malformed storage event
    }
  };

  const syncFromCache = () => {
    const stored = readStoredPaperTradingSyncPacket();
    if (stored) {
      applyIncomingPaperTradingPacket(stored);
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
  const unsubPaperTrading = subscribeProfileEvent('paperTrading', handleSsePayload);

  return () => {
    clearPatchTimer();
    unsubConnected();
    unsubPaperTrading();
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
