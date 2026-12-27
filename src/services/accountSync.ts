import {
  getPersistedCustomSymbols,
  replacePersistedCustomSymbols,
} from '../constants/markets';
import {
  getTwelveDataApiKey,
  hasCustomTwelveDataKey,
  isMt5BridgeEnabled,
  setMt5BridgeEnabled,
  setTwelveDataApiKey,
} from './marketData';
import {
  extractPersistedTradeSnapshot,
  useTradeStore,
} from '../store/useTradeStore';
import type { SymbolInfo } from '../types/trading';

export interface AccountUser {
  id: string;
  username: string;
  displayName: string;
  isAdmin?: boolean;
  createdAt: number;
}

export interface AccountProfilePayload {
  storeState: Record<string, unknown>;
  customSymbols: SymbolInfo[];
  mt5BridgeEnabled: boolean;
  twelveDataApiKey: string;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

interface SessionResponse {
  user: AccountUser | null;
  hasProfile: boolean;
  profileUpdatedAt: number | null;
}

interface ProfileResponse {
  profile: AccountProfilePayload | null;
  updatedAt: number | null;
}

let applyingRemote = false;

export function isApplyingRemoteSnapshot(): boolean {
  return applyingRemote;
}

export function collectFullProfileSnapshot(): AccountProfilePayload {
  return {
    storeState: extractPersistedTradeSnapshot(useTradeStore.getState()),
    customSymbols: getPersistedCustomSymbols(),
    mt5BridgeEnabled: isMt5BridgeEnabled(),
    twelveDataApiKey: hasCustomTwelveDataKey() ? getTwelveDataApiKey() : '',
  };
}

export function computeSnapshotFingerprint(payload: AccountProfilePayload): string {
  try {
    return JSON.stringify(payload);
  } catch {
    return '';
  }
}

export function applyFullProfileSnapshot(
  payload: AccountProfilePayload,
  options?: { respectUrlLayoutId?: boolean; preferredLayoutId?: string | null }
): void {
  if (!payload || typeof payload !== 'object') return;
  applyingRemote = true;
  try {
    if (Array.isArray(payload.customSymbols)) {
      replacePersistedCustomSymbols(payload.customSymbols);
    }
    if (typeof payload.mt5BridgeEnabled === 'boolean') {
      setMt5BridgeEnabled(payload.mt5BridgeEnabled);
    }
    if (typeof payload.twelveDataApiKey === 'string') {
      setTwelveDataApiKey(payload.twelveDataApiKey);
    }
    if (payload.storeState && typeof payload.storeState === 'object' && !Array.isArray(payload.storeState)) {
      useTradeStore.getState().hydrateFromAccountSnapshot(payload.storeState, options);
    }
  } finally {
    applyingRemote = false;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data;
}

export function fetchCurrentSession(): Promise<SessionResponse> {
  return requestJson<SessionResponse>('/api/auth/me', { method: 'GET' });
}

export function registerAccount(params: {
  username: string;
  password: string;
  displayName?: string;
  initialProfile?: AccountProfilePayload;
}): Promise<SessionResponse> {
  return requestJson<SessionResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function loginAccount(params: {
  username: string;
  password: string;
}): Promise<SessionResponse> {
  return requestJson<SessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function logoutAccount(): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function changeAccountPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function fetchAccountProfile(): Promise<ProfileResponse> {
  return requestJson<ProfileResponse>('/api/profile', { method: 'GET' });
}

export function saveAccountProfile(
  payload: AccountProfilePayload
): Promise<{ ok: boolean; updatedAt: number }> {
  return requestJson<{ ok: boolean; updatedAt: number }>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify({ data: payload }),
  });
}

export function beaconSaveAccountProfile(payload: AccountProfilePayload): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify({ data: payload })], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile', blob);
  } catch {
    return false;
  }
}
