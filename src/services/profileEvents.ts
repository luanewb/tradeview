import { useAuthStore } from '../store/useAuthStore';

const PROFILE_SSE_LOCK_PREFIX = 'tradeview-profile-sse-leader-';

export type ProfileEventName =
  | 'connected'
  | 'watchlist'
  | 'alerts'
  | 'indicators'
  | 'rightPanel'
  | 'positionDrawings'
  | 'paperTrading';
export type ProfileEventHandler = (rawData: string, userId: string) => void;

function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const TAB_CLIENT_ID = createClientId();

const listeners: Record<ProfileEventName, Set<ProfileEventHandler>> = {
  connected: new Set(),
  watchlist: new Set(),
  alerts: new Set(),
  indicators: new Set(),
  rightPanel: new Set(),
  positionDrawings: new Set(),
  paperTrading: new Set(),
};

let refCount = 0;
let disposed = true;
let currentLeaderUserId: string | null = null;
let leaderAbort: AbortController | null = null;
let activeEventSource: EventSource | null = null;
let unsubAuth: (() => void) | null = null;

function dispatch(eventName: ProfileEventName, rawData: string, userId: string): void {
  const set = listeners[eventName];
  if (set.size === 0) return;
  for (const handler of Array.from(set)) {
    try {
      handler(rawData, userId);
    } catch {
      // Isolate individual listener errors
    }
  }
}

function stopSseLeader(): void {
  currentLeaderUserId = null;
  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }
  if (leaderAbort) {
    leaderAbort.abort();
    leaderAbort = null;
  }
}

function openStreamForUser(userId: string, signal: AbortSignal): Promise<void> {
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
        dispatch('connected', msg.data, userId);
      }
    });

    es.addEventListener('watchlist', (ev) => {
      const msg = ev as MessageEvent<string>;
      if (msg.data) {
        dispatch('watchlist', msg.data, userId);
      }
    });

    es.addEventListener('alerts', (ev) => {
      const msg = ev as MessageEvent<string>;
      if (msg.data) {
        dispatch('alerts', msg.data, userId);
      }
    });

    es.addEventListener('indicators', (ev) => {
      const msg = ev as MessageEvent<string>;
      if (msg.data) {
        dispatch('indicators', msg.data, userId);
      }
    });

    es.addEventListener('rightPanel', (ev) => {
      const msg = ev as MessageEvent<string>;
      if (msg.data) {
        dispatch('rightPanel', msg.data, userId);
      }
    });

    es.addEventListener('positionDrawings', (ev) => {
      const msg = ev as MessageEvent<string>;
      if (msg.data) {
        dispatch('positionDrawings', msg.data, userId);
      }
    });

    es.addEventListener('paperTrading', (ev) => {
      const msg = ev as MessageEvent<string>;
      if (msg.data) {
        dispatch('paperTrading', msg.data, userId);
      }
    });

    es.onerror = () => {
      if (!useAuthStore.getState().user) {
        finish();
      }
    };
  });
}

function startSseLeader(userId: string): void {
  if (currentLeaderUserId === userId) return;
  stopSseLeader();
  currentLeaderUserId = userId;
  const ac = new AbortController();
  leaderAbort = ac;

  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    const lockName = `${PROFILE_SSE_LOCK_PREFIX}${userId}`;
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
}

export function subscribeProfileEvent(
  eventName: ProfileEventName,
  handler: ProfileEventHandler
): () => void {
  listeners[eventName].add(handler);
  return () => {
    listeners[eventName].delete(handler);
  };
}

export function startProfileEventStream(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  refCount += 1;
  if (refCount === 1) {
    disposed = false;
    const initialUserId = useAuthStore.getState().user?.id ?? null;
    if (initialUserId) {
      startSseLeader(initialUserId);
    }
    unsubAuth = useAuthStore.subscribe((state) => {
      const nextUserId = state.user?.id ?? null;
      if (nextUserId) {
        startSseLeader(nextUserId);
      } else {
        stopSseLeader();
      }
    });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) {
      disposed = true;
      stopSseLeader();
      if (unsubAuth) {
        unsubAuth();
        unsubAuth = null;
      }
    }
  };
}
