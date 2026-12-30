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
import type {
  AlertLogEntry,
  AlertLogSortKey,
  AlertNotificationsConfig,
  AlertSortKey,
  AlertStatusFilter,
  DrawingObject,
  PaperOrder,
  PaperPosition,
  PaperTradeHistory,
  PineScriptItem,
  PriceAlert,
  RightPanelTab,
  SymbolInfo,
  TelegramConfig,
  WatchlistList,
  WatchlistSortKey,
} from '../types/trading';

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

export interface WatchlistSyncData {
  watchlists: WatchlistList[];
  activeWatchlistId: string;
  showWatchlistChg: boolean;
  watchlistSort: WatchlistSortKey;
  watchlistSortDir: 'asc' | 'desc';
  watchlistsUpdatedAt: number;
  customSymbols?: SymbolInfo[];
}

export interface WatchlistPatchRequest extends WatchlistSyncData {
  clientId: string;
}

export interface WatchlistPatchResponse {
  ok: boolean;
  stale?: boolean;
  watchlistsUpdatedAt?: number;
  updatedAt?: number;
  watchlistSync?: WatchlistSyncData;
}

export interface AlertSyncData {
  alerts: PriceAlert[];
  alertLogs: AlertLogEntry[];
  telegramConfig?: TelegramConfig;
  alertSort?: AlertSortKey;
  alertLogSort?: AlertLogSortKey;
  alertStatusFilter?: AlertStatusFilter;
  alertCurrentSymbolOnly?: boolean;
  alertNotificationDefaults?: AlertNotificationsConfig;
  alertsUpdatedAt: number;
}

export interface AlertPatchRequest extends AlertSyncData {
  clientId: string;
}

export interface AlertPatchResponse {
  ok: boolean;
  stale?: boolean;
  alertsUpdatedAt?: number;
  updatedAt?: number;
  alertSync?: AlertSyncData;
}

export interface IndicatorSyncData {
  favoriteIndicators: string[];
  pineScripts: PineScriptItem[];
  indicatorsUpdatedAt: number;
}

export interface IndicatorPatchRequest extends IndicatorSyncData {
  clientId: string;
}

export interface IndicatorPatchResponse {
  ok: boolean;
  stale?: boolean;
  indicatorsUpdatedAt?: number;
  updatedAt?: number;
  indicatorSync?: IndicatorSyncData;
}

export interface RightPanelSyncData {
  rightPanelTab: RightPanelTab;
  rightSidebarWidth: number;
  rightPanelUpdatedAt: number;
}

export interface RightPanelPatchRequest extends RightPanelSyncData {
  clientId: string;
}

export interface RightPanelPatchResponse {
  ok: boolean;
  stale?: boolean;
  rightPanelUpdatedAt?: number;
  updatedAt?: number;
  rightPanelSync?: RightPanelSyncData;
}

export interface PositionDrawingSyncData {
  positionDrawings: DrawingObject[];
  positionDrawingsUpdatedAt: number;
}

export interface PositionDrawingPatchRequest extends PositionDrawingSyncData {
  clientId: string;
}

export interface PositionDrawingPatchResponse {
  ok: boolean;
  stale?: boolean;
  positionDrawingsUpdatedAt?: number;
  updatedAt?: number;
  positionDrawingSync?: PositionDrawingSyncData;
}

export interface PaperTradingSyncData {
  balance: number;
  realizedPnl: number;
  positions: PaperPosition[];
  openOrders: PaperOrder[];
  orderHistory: PaperTradeHistory[];
  paperTradingUpdatedAt: number;
}

export interface PaperTradingPatchRequest extends PaperTradingSyncData {
  clientId: string;
}

export interface PaperTradingPatchResponse {
  ok: boolean;
  stale?: boolean;
  paperTradingUpdatedAt?: number;
  updatedAt?: number;
  paperTradingSync?: PaperTradingSyncData;
}

interface SessionResponse {
  user: AccountUser | null;
  hasProfile: boolean;
  profileUpdatedAt: number | null;
}

interface ProfileResponse {
  profile: AccountProfilePayload | null;
  updatedAt: number | null;
}

let applyingRemoteDepth = 0;

export function isApplyingRemoteSnapshot(): boolean {
  return applyingRemoteDepth > 0;
}

export function runWithRemoteSnapshotGuard<T>(fn: () => T): T {
  applyingRemoteDepth += 1;
  try {
    return fn();
  } finally {
    applyingRemoteDepth -= 1;
  }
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
  runWithRemoteSnapshotGuard(() => {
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
  });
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

export function patchAccountWatchlists(
  payload: WatchlistPatchRequest
): Promise<WatchlistPatchResponse> {
  return requestJson<WatchlistPatchResponse>('/api/profile/watchlists', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function beaconPatchAccountWatchlists(
  payload: WatchlistPatchRequest
): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile/watchlists', blob);
  } catch {
    return false;
  }
}

export function patchAccountAlerts(
  payload: AlertPatchRequest
): Promise<AlertPatchResponse> {
  return requestJson<AlertPatchResponse>('/api/profile/alerts', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function beaconPatchAccountAlerts(
  payload: AlertPatchRequest
): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile/alerts', blob);
  } catch {
    return false;
  }
}

export function patchAccountIndicators(
  payload: IndicatorPatchRequest
): Promise<IndicatorPatchResponse> {
  return requestJson<IndicatorPatchResponse>('/api/profile/indicators', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function beaconPatchAccountIndicators(
  payload: IndicatorPatchRequest
): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile/indicators', blob);
  } catch {
    return false;
  }
}

export function patchAccountRightPanel(
  payload: RightPanelPatchRequest
): Promise<RightPanelPatchResponse> {
  return requestJson<RightPanelPatchResponse>('/api/profile/right-panel', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function beaconPatchAccountRightPanel(
  payload: RightPanelPatchRequest
): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile/right-panel', blob);
  } catch {
    return false;
  }
}

export function patchAccountPositionDrawings(
  payload: PositionDrawingPatchRequest
): Promise<PositionDrawingPatchResponse> {
  return requestJson<PositionDrawingPatchResponse>('/api/profile/position-drawings', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function beaconPatchAccountPositionDrawings(
  payload: PositionDrawingPatchRequest
): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile/position-drawings', blob);
  } catch {
    return false;
  }
}

export function patchAccountPaperTrading(
  payload: PaperTradingPatchRequest
): Promise<PaperTradingPatchResponse> {
  return requestJson<PaperTradingPatchResponse>('/api/profile/paper-trading', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function beaconPatchAccountPaperTrading(
  payload: PaperTradingPatchRequest
): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], {
      type: 'application/json',
    });
    return navigator.sendBeacon('/api/profile/paper-trading', blob);
  } catch {
    return false;
  }
}

export async function claimAlertTriggerOnServer(
  claimKey: string,
  ttlMs = 900_000
): Promise<boolean> {
  try {
    const res = await fetch('/api/profile/alerts/claim', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimKey, ttlMs }),
    });
    if (!res.ok) {
      // Fail-open for unauthenticated (401), static server (404), or transient errors
      return true;
    }
    const data = (await res.json().catch(() => null)) as { claimed?: boolean } | null;
    if (data && typeof data.claimed === 'boolean') {
      return data.claimed;
    }
    return true;
  } catch {
    return true;
  }
}
