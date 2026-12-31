import { create } from 'zustand';
import {
  type AccountUser,
  type SyncStatus,
  applyFullProfileSnapshot,
  beaconSaveAccountProfile,
  changeAccountPassword,
  collectFullProfileSnapshot,
  computeSnapshotFingerprint,
  fetchAccountProfile,
  fetchCurrentSession,
  isApplyingRemoteSnapshot,
  loginAccount,
  logoutAccount,
  registerAccount,
  saveAccountProfile,
} from '../services/accountSync';
import { isAdminUser } from '../utils/adminAuth';
import {
  clearStoredAlertSyncPacket,
  reconcileLocalAlertsAfterBootstrap,
  syncStoredAlertCacheFromStore,
} from '../services/alertSync';
import {
  clearStoredIndicatorSyncPacket,
  reconcileLocalIndicatorsAfterBootstrap,
  syncStoredIndicatorCacheFromStore,
} from '../services/indicatorSync';
import {
  clearStoredRightPanelSyncPacket,
  reconcileLocalRightPanelAfterBootstrap,
  syncStoredRightPanelCacheFromStore,
} from '../services/rightPanelSync';
import {
  clearStoredPositionDrawingSyncPacket,
  reconcileLocalPositionDrawingsAfterBootstrap,
  syncStoredPositionDrawingCacheFromStore,
} from '../services/positionDrawingSync';
import {
  clearStoredPaperTradingSyncPacket,
  reconcileLocalPaperTradingAfterBootstrap,
  syncStoredPaperTradingCacheFromStore,
} from '../services/paperTradingSync';
import {
  clearStoredWatchlistSyncPacket,
  reconcileLocalWatchlistAfterBootstrap,
  syncStoredWatchlistCacheFromStore,
} from '../services/watchlistSync';
import { useTradeStore } from './useTradeStore';

interface AuthState {
  user: AccountUser | null;
  initialized: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  lastError: string | null;
  authModalOpen: boolean;
  authModalTab: 'login' | 'register';
  changePasswordModalOpen: boolean;

  openAuthModal: (tab?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  setAuthModalTab: (tab: 'login' | 'register') => void;
  setChangePasswordModalOpen: (open: boolean) => void;

  bootstrapSession: (options?: {
    preserveCurrentLocalLayout?: boolean;
    preferredLayoutId?: string | null;
  }) => Promise<void>;
  register: (input: {
    username: string;
    password: string;
    displayName?: string;
    saveCurrentSettings: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  login: (input: {
    username: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: (options?: { resetLocal?: boolean }) => Promise<void>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  syncNow: (silent?: boolean) => Promise<boolean>;
  pullFromAccount: () => Promise<boolean>;
  scheduleAutoSync: () => void;
  flushBeaconSync: () => void;
}

const SYNC_DEBOUNCE_MS = 800;

let syncTimer: number | null = null;
let lastSyncedFingerprint = '';
let inflightSave: Promise<boolean> | null = null;
let pendingResync = false;

function clearSyncTimer() {
  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
    syncTimer = null;
  }
}

export function resetSyncBaseline() {
  lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
}

export function isAutoSyncClean(): boolean {
  if (syncTimer !== null || inflightSave !== null) return false;
  return computeSnapshotFingerprint(collectFullProfileSnapshot()) === lastSyncedFingerprint;
}

export function markWatchlistSyncBaseline(updatedAt?: number): void {
  if (syncTimer !== null || inflightSave !== null) return;
  lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
  if (updatedAt !== undefined && useAuthStore.getState().user) {
    useAuthStore.setState({
      syncStatus: 'synced',
      lastSyncedAt: updatedAt,
      lastError: null,
    });
  }
}

export function handleWatchlistAuthUnauthorized(): void {
  useTradeStore.getState().setAdminSession(false);
  useAuthStore.setState({ user: null, syncStatus: 'idle', lastError: null });
  lastSyncedFingerprint = '';
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,
  syncStatus: 'idle',
  lastSyncedAt: null,
  lastError: null,
  authModalOpen: false,
  authModalTab: 'login',
  changePasswordModalOpen: false,

  openAuthModal: (tab = 'login') =>
    set({ authModalOpen: true, authModalTab: tab }),
  closeAuthModal: () => set({ authModalOpen: false }),
  setAuthModalTab: (tab) => set({ authModalTab: tab }),
  setChangePasswordModalOpen: (open) => set({ changePasswordModalOpen: open }),

  bootstrapSession: async (options) => {
    try {
      const session = await fetchCurrentSession();
      if (!session.user) {
        lastSyncedFingerprint = '';
        useTradeStore.getState().setAdminSession(false);
        set({
          user: null,
          initialized: true,
          syncStatus: 'idle',
          lastSyncedAt: null,
          lastError: null,
        });
        return;
      }

      const admin = isAdminUser(session.user);
      useTradeStore.getState().setAdminSession(admin);

      set({
        user: session.user,
        initialized: true,
        syncStatus: session.hasProfile ? 'syncing' : 'idle',
        lastSyncedAt: session.profileUpdatedAt,
        lastError: null,
      });

      if (session.hasProfile && !options?.preserveCurrentLocalLayout) {
        try {
          const res = await fetchAccountProfile();
          if (res.profile) {
            applyFullProfileSnapshot(res.profile, {
              respectUrlLayoutId: true,
              preferredLayoutId: options?.preferredLayoutId ?? null,
            });
            if (admin) {
              void useTradeStore.getState().loadBinanceConfig();
            } else {
              useTradeStore.getState().setAdminSession(false);
            }
            lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
            set({
              syncStatus: 'synced',
              lastSyncedAt: res.updatedAt ?? Date.now(),
              lastError: null,
            });
            reconcileLocalWatchlistAfterBootstrap(session.user.id);
            reconcileLocalAlertsAfterBootstrap(session.user.id);
            reconcileLocalIndicatorsAfterBootstrap(session.user.id);
            reconcileLocalRightPanelAfterBootstrap(session.user.id);
            reconcileLocalPositionDrawingsAfterBootstrap(session.user.id);
            reconcileLocalPaperTradingAfterBootstrap(session.user.id);
            return;
          }
        } catch (err) {
          set({
            syncStatus: 'error',
            lastError: err instanceof Error ? err.message : 'Failed to load profile',
          });
          return;
        }
      }

      if (admin) {
        void useTradeStore.getState().loadBinanceConfig();
      } else {
        useTradeStore.getState().setAdminSession(false);
      }

      lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
      if (options?.preserveCurrentLocalLayout) {
        await get().syncNow(true);
        syncStoredWatchlistCacheFromStore(session.user.id, false);
        syncStoredAlertCacheFromStore(session.user.id, false);
        syncStoredIndicatorCacheFromStore(session.user.id, false);
        syncStoredRightPanelCacheFromStore(session.user.id, false);
        syncStoredPositionDrawingCacheFromStore(session.user.id, false);
        syncStoredPaperTradingCacheFromStore(session.user.id, false);
      } else if (!session.hasProfile) {
        await get().syncNow(true);
        syncStoredWatchlistCacheFromStore(session.user.id, false);
        syncStoredAlertCacheFromStore(session.user.id, false);
        syncStoredIndicatorCacheFromStore(session.user.id, false);
        syncStoredRightPanelCacheFromStore(session.user.id, false);
        syncStoredPositionDrawingCacheFromStore(session.user.id, false);
        syncStoredPaperTradingCacheFromStore(session.user.id, false);
      } else {
        set({ syncStatus: 'synced', lastSyncedAt: session.profileUpdatedAt ?? Date.now() });
        reconcileLocalWatchlistAfterBootstrap(session.user.id);
        reconcileLocalAlertsAfterBootstrap(session.user.id);
        reconcileLocalIndicatorsAfterBootstrap(session.user.id);
        reconcileLocalRightPanelAfterBootstrap(session.user.id);
        reconcileLocalPositionDrawingsAfterBootstrap(session.user.id);
        reconcileLocalPaperTradingAfterBootstrap(session.user.id);
      }
    } catch {
      set({
        initialized: true,
        syncStatus: 'offline',
      });
    }
  },

  register: async ({ username, password, displayName, saveCurrentSettings }) => {
    clearSyncTimer();
    try {
      const initialProfile = saveCurrentSettings ? collectFullProfileSnapshot() : undefined;
      const res = await registerAccount({
        username,
        password,
        displayName,
        initialProfile,
      });
      if (!res.user) {
        return { ok: false, error: 'Registration failed.' };
      }

      const admin = isAdminUser(res.user);
      useTradeStore.getState().setAdminSession(admin);

      if (!saveCurrentSettings) {
        useTradeStore.getState().resetWorkspaceToDefaults();
      }

      set({
        user: res.user,
        initialized: true,
        authModalOpen: false,
        syncStatus: saveCurrentSettings ? 'synced' : 'idle',
        lastSyncedAt: res.profileUpdatedAt ?? Date.now(),
        lastError: null,
      });

      if (admin) {
        void useTradeStore.getState().loadBinanceConfig();
      }

      if (saveCurrentSettings) {
        lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
        syncStoredWatchlistCacheFromStore(res.user.id, false);
        syncStoredAlertCacheFromStore(res.user.id, false);
        syncStoredIndicatorCacheFromStore(res.user.id, false);
        syncStoredRightPanelCacheFromStore(res.user.id, false);
        syncStoredPositionDrawingCacheFromStore(res.user.id, false);
        syncStoredPaperTradingCacheFromStore(res.user.id, false);
      } else {
        await get().syncNow(true);
        syncStoredWatchlistCacheFromStore(res.user.id, true);
        syncStoredAlertCacheFromStore(res.user.id, true);
        syncStoredIndicatorCacheFromStore(res.user.id, true);
        syncStoredRightPanelCacheFromStore(res.user.id, true);
        syncStoredPositionDrawingCacheFromStore(res.user.id, true);
        syncStoredPaperTradingCacheFromStore(res.user.id, true);
      }

      useTradeStore
        .getState()
        .pushNotification(
          'Account created',
          `Signed in as ${res.user.displayName}. Your chart settings now auto-sync.`,
          'info'
        );
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create account.',
      };
    }
  },

  login: async ({ username, password }) => {
    clearSyncTimer();
    try {
      const res = await loginAccount({ username, password });
      if (!res.user) {
        return { ok: false, error: 'Sign in failed.' };
      }

      const admin = isAdminUser(res.user);
      useTradeStore.getState().setAdminSession(admin);

      set({
        user: res.user,
        initialized: true,
        authModalOpen: false,
        syncStatus: 'syncing',
        lastError: null,
      });

      if (admin) {
        void useTradeStore.getState().loadBinanceConfig();
      }

      const profileRes = await fetchAccountProfile();
      if (profileRes.profile) {
        applyFullProfileSnapshot(profileRes.profile, { respectUrlLayoutId: true });
        if (!admin) {
          useTradeStore.getState().setAdminSession(false);
        }
        lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
        syncStoredWatchlistCacheFromStore(res.user.id, true);
        syncStoredAlertCacheFromStore(res.user.id, true);
        syncStoredIndicatorCacheFromStore(res.user.id, true);
        syncStoredRightPanelCacheFromStore(res.user.id, true);
        syncStoredPositionDrawingCacheFromStore(res.user.id, true);
        syncStoredPaperTradingCacheFromStore(res.user.id, true);
        set({
          syncStatus: 'synced',
          lastSyncedAt: profileRes.updatedAt ?? Date.now(),
          lastError: null,
        });
        useTradeStore
          .getState()
          .pushNotification(
            `Signed in as ${res.user.displayName}`,
            'Loaded your saved chart settings.',
            'info'
          );
      } else {
        await get().syncNow(true);
        useTradeStore
          .getState()
          .pushNotification(
            `Signed in as ${res.user.displayName}`,
            'Saved your current chart settings to this account.',
            'info'
          );
      }

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid username or password',
      };
    }
  },

  logout: async (options) => {
    if (get().user && syncTimer !== null) {
      clearSyncTimer();
      await get().syncNow(true);
    } else {
      clearSyncTimer();
    }

    try {
      await logoutAccount();
    } catch {
      // Ignore network errors when clearing client state
    }

    lastSyncedFingerprint = '';
    set({
      user: null,
      syncStatus: 'idle',
      lastSyncedAt: null,
      lastError: null,
      changePasswordModalOpen: false,
    });

    if (options?.resetLocal) {
      useTradeStore.getState().resetWorkspaceToDefaults();
      clearStoredWatchlistSyncPacket();
      clearStoredAlertSyncPacket();
      clearStoredIndicatorSyncPacket();
      clearStoredRightPanelSyncPacket();
      clearStoredPositionDrawingSyncPacket();
      clearStoredPaperTradingSyncPacket();
    } else {
      syncStoredWatchlistCacheFromStore(null, false);
      syncStoredAlertCacheFromStore(null, false);
      syncStoredIndicatorCacheFromStore(null, false);
      syncStoredRightPanelCacheFromStore(null, false);
      syncStoredPositionDrawingCacheFromStore(null, false);
      syncStoredPaperTradingCacheFromStore(null, false);
    }

    useTradeStore.getState().setAdminSession(false);

    useTradeStore
      .getState()
      .pushNotification('Signed out', 'You can sign back in anytime to restore your settings.', 'info');
  },

  changePassword: async ({ currentPassword, newPassword }) => {
    try {
      await changeAccountPassword({ currentPassword, newPassword });
      set({ changePasswordModalOpen: false });
      useTradeStore
        .getState()
        .pushNotification('Password updated', 'Your account password has been changed.', 'info');
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update password.',
      };
    }
  },

  syncNow: async (silent = false) => {
    const { user } = get();
    if (!user) return false;
    if (inflightSave) {
      pendingResync = true;
      return inflightSave;
    }

    clearSyncTimer();
    const payload = collectFullProfileSnapshot();
    const fingerprint = computeSnapshotFingerprint(payload);
    if (silent && fingerprint && fingerprint === lastSyncedFingerprint) {
      return true;
    }
    set({ syncStatus: 'syncing', lastError: null });

    inflightSave = (async () => {
      try {
        const res = await saveAccountProfile(payload);
        lastSyncedFingerprint = fingerprint;
        set({
          syncStatus: 'synced',
          lastSyncedAt: res.updatedAt ?? Date.now(),
          lastError: null,
        });
        if (!silent) {
          useTradeStore
            .getState()
            .pushNotification('Settings synced', 'Chart settings saved to your account.', 'info');
        }
        return true;
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          useTradeStore.getState().setAdminSession(false);
          set({ user: null, syncStatus: 'idle', lastError: null });
          lastSyncedFingerprint = '';
        } else {
          const message = err instanceof Error ? err.message : 'Sync failed';
          set({ syncStatus: 'error', lastError: message });
          if (!silent) {
            useTradeStore.getState().pushNotification('Sync failed', message, 'alert');
          }
        }
        return false;
      } finally {
        inflightSave = null;
        if (pendingResync && get().user) {
          pendingResync = false;
          get().scheduleAutoSync();
        }
      }
    })();

    return inflightSave;
  },

  pullFromAccount: async () => {
    const { user } = get();
    if (!user) return false;
    clearSyncTimer();
    set({ syncStatus: 'syncing', lastError: null });
    try {
      const res = await fetchAccountProfile();
      if (!res.profile) {
        set({ syncStatus: 'synced', lastError: null });
        useTradeStore
          .getState()
          .pushNotification('No saved profile yet', 'Save your current chart settings first.', 'info');
        return false;
      }
      applyFullProfileSnapshot(res.profile, { respectUrlLayoutId: true });
      if (!isAdminUser(user)) {
        useTradeStore.getState().setAdminSession(false);
      }
      lastSyncedFingerprint = computeSnapshotFingerprint(collectFullProfileSnapshot());
      syncStoredWatchlistCacheFromStore(user.id, true);
      syncStoredAlertCacheFromStore(user.id, true);
      syncStoredIndicatorCacheFromStore(user.id, true);
      syncStoredRightPanelCacheFromStore(user.id, true);
      syncStoredPositionDrawingCacheFromStore(user.id, true);
      syncStoredPaperTradingCacheFromStore(user.id, true);
      set({
        syncStatus: 'synced',
        lastSyncedAt: res.updatedAt ?? Date.now(),
        lastError: null,
      });
      useTradeStore
        .getState()
        .pushNotification('Settings reloaded', 'Applied the latest settings from your account.', 'info');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to reload profile';
      set({ syncStatus: 'error', lastError: message });
      useTradeStore.getState().pushNotification('Reload failed', message, 'alert');
      return false;
    }
  },

  scheduleAutoSync: () => {
    if (isApplyingRemoteSnapshot()) return;
    if (!get().user) return;
    clearSyncTimer();
    syncTimer = window.setTimeout(() => {
      syncTimer = null;
      if (isApplyingRemoteSnapshot() || !get().user) return;
      const payload = collectFullProfileSnapshot();
      const fingerprint = computeSnapshotFingerprint(payload);
      if (!fingerprint || fingerprint === lastSyncedFingerprint) return;
      void get().syncNow(true);
    }, SYNC_DEBOUNCE_MS);
  },

  flushBeaconSync: () => {
    if (isApplyingRemoteSnapshot()) return;
    if (!get().user) return;
    const payload = collectFullProfileSnapshot();
    const fingerprint = computeSnapshotFingerprint(payload);
    if (!fingerprint || fingerprint === lastSyncedFingerprint) return;

    clearSyncTimer();
    if (beaconSaveAccountProfile(payload)) {
      lastSyncedFingerprint = fingerprint;
    }
  },
}));
