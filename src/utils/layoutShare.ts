import type { Candle, Interval, SavedChartLayout } from '../types/trading';

interface SharedLayoutPayload {
  name: string;
  layout: SavedChartLayout['layout'];
  syncCrosshair: boolean;
  activePaneId: string;
  panes: SavedChartLayout['panes'];
  drawings: SavedChartLayout['drawings'];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeFilename(name: string): string {
  const cleaned = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').replace(/\s+/g, '_');
  return cleaned || 'layout';
}

export function encodeLayoutToHash(layout: SavedChartLayout): string {
  const payload: SharedLayoutPayload = {
    name: layout.name,
    layout: layout.layout,
    syncCrosshair: layout.syncCrosshair,
    activePaneId: layout.activePaneId,
    panes: layout.panes,
    drawings: layout.drawings,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return `#layout=${bytesToBase64Url(bytes)}`;
}

export function decodeLayoutFromHash(hash: string): Partial<SavedChartLayout> | null {
  if (!hash) return null;
  const prefix = '#layout=';
  const idx = hash.indexOf(prefix);
  if (idx === -1) return null;
  const encoded = hash.slice(idx + prefix.length).split('&')[0];
  if (!encoded) return null;
  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SavedChartLayout>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.panes) || parsed.panes.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function exportLayoutJsonFile(layout: SavedChartLayout): void {
  const payload: SharedLayoutPayload = {
    name: layout.name,
    layout: layout.layout,
    syncCrosshair: layout.syncCrosshair,
    activePaneId: layout.activePaneId,
    panes: layout.panes,
    drawings: layout.drawings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(layout.name)}.layout.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportCandlesCsv(symbol: string, interval: Interval, candles: Candle[]): void {
  const header = 'time,open,high,low,close,volume';
  const rows = candles.map((c) => {
    const iso = new Date(c.time * 1000).toISOString();
    return `${iso},${c.open},${c.high},${c.low},${c.close},${c.volume}`;
  });
  const blob = new Blob([[header, ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(symbol)}_${interval}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function getLayoutIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('layout');
}

export function buildLayoutUrl(layoutId: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('layout', layoutId);
  url.hash = '';
  return url.toString();
}

export function syncLayoutIdInUrl(layoutId: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.hash.startsWith('#layout=')) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get('layout') === layoutId) return;
  url.searchParams.set('layout', layoutId);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

export function openLayoutInNewTab(layoutId: string): boolean {
  const opened = window.open(buildLayoutUrl(layoutId), '_blank');
  return Boolean(opened);
}
