import type { ChartPaneConfig, ChartViewportState, Interval } from '../types/trading';

export const MAX_VIEWPORT_HISTORY_PER_PANE = 100;

export interface LivePaneViewportSnapshot {
  autoScale: boolean;
  viewport: ChartViewportState;
}

type ViewportCapturer = () => LivePaneViewportSnapshot | null;

const capturers = new Map<string, ViewportCapturer>();

export function makeViewportKey(symbol: string, interval: Interval): string {
  return `${symbol.toUpperCase()}:${interval}`;
}

export function registerPaneViewportCapturer(
  paneId: string,
  fn: ViewportCapturer
): () => void {
  capturers.set(paneId, fn);
  return () => {
    if (capturers.get(paneId) === fn) {
      capturers.delete(paneId);
    }
  };
}

export function captureAllPaneViewports(): Record<string, LivePaneViewportSnapshot> {
  const out: Record<string, LivePaneViewportSnapshot> = {};
  capturers.forEach((fn, paneId) => {
    try {
      const snap = fn();
      if (snap) {
        out[paneId] = snap;
      }
    } catch {
      // Ignore disposed chart instances
    }
  });
  return out;
}

export function cloneViewportState(vp?: ChartViewportState): ChartViewportState | undefined {
  if (!vp || typeof vp !== 'object') return undefined;
  const out: ChartViewportState = {};
  if (typeof vp.symbol === 'string' && vp.symbol.trim().length > 0) {
    out.symbol = vp.symbol.toUpperCase();
  }
  if (typeof vp.interval === 'string' && vp.interval.trim().length > 0) {
    out.interval = vp.interval;
  }
  if (typeof vp.rightOffset === 'number' && Number.isFinite(vp.rightOffset)) {
    out.rightOffset = vp.rightOffset;
  }
  if (typeof vp.barSpan === 'number' && Number.isFinite(vp.barSpan) && vp.barSpan > 1) {
    out.barSpan = vp.barSpan;
  }
  if (typeof vp.anchorTime === 'number' && Number.isFinite(vp.anchorTime)) {
    out.anchorTime = vp.anchorTime;
  }
  if (typeof vp.anchorDelta === 'number' && Number.isFinite(vp.anchorDelta)) {
    out.anchorDelta = vp.anchorDelta;
  }
  if (vp.priceRange === null) {
    out.priceRange = null;
  } else if (
    vp.priceRange &&
    typeof vp.priceRange === 'object' &&
    typeof vp.priceRange.from === 'number' &&
    typeof vp.priceRange.to === 'number' &&
    Number.isFinite(vp.priceRange.from) &&
    Number.isFinite(vp.priceRange.to) &&
    vp.priceRange.from < vp.priceRange.to
  ) {
    out.priceRange = {
      from: vp.priceRange.from,
      to: vp.priceRange.to,
    };
  }
  if (typeof vp.autoScale === 'boolean') {
    out.autoScale = vp.autoScale;
  }
  if (typeof vp.updatedAt === 'number' && Number.isFinite(vp.updatedAt)) {
    out.updatedAt = vp.updatedAt;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function cloneViewportMap(
  map?: Record<string, ChartViewportState>,
  maxEntries = MAX_VIEWPORT_HISTORY_PER_PANE
): Record<string, ChartViewportState> | undefined {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return undefined;
  const entries: [string, ChartViewportState][] = [];
  for (const [key, raw] of Object.entries(map)) {
    if (!key) continue;
    const cloned = cloneViewportState(raw);
    if (cloned) {
      entries.push([key, cloned]);
    }
  }
  if (entries.length === 0) return undefined;
  if (entries.length > maxEntries) {
    entries.sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0));
    entries.length = maxEntries;
  }
  const out: Record<string, ChartViewportState> = {};
  for (const [k, v] of entries) {
    out[k] = v;
  }
  return out;
}

export function upsertPaneViewportMap(
  existingMap: Record<string, ChartViewportState> | undefined,
  symbol: string,
  interval: Interval,
  vp: ChartViewportState | undefined,
  autoScale: boolean,
  maxEntries = MAX_VIEWPORT_HISTORY_PER_PANE
): Record<string, ChartViewportState> | undefined {
  const base = cloneViewportMap(existingMap, maxEntries) ?? {};
  if (vp && isViewportMatchingPane(vp, symbol, interval)) {
    const key = makeViewportKey(symbol, interval);
    const entry = cloneViewportState({
      ...vp,
      symbol: symbol.toUpperCase(),
      interval,
      autoScale,
      updatedAt: vp.updatedAt ?? Date.now(),
    });
    if (entry) {
      base[key] = entry;
    }
  }
  return cloneViewportMap(base, maxEntries);
}

export function isViewportMatchingPane(
  vp: ChartViewportState | undefined,
  symbol: string,
  interval: Interval
): boolean {
  if (!vp) return false;
  if (vp.symbol && vp.symbol.toUpperCase() !== symbol.toUpperCase()) return false;
  if (vp.interval && vp.interval !== interval) return false;
  return true;
}

export function areViewportsEqual(
  a?: ChartViewportState,
  b?: ChartViewportState,
  eps = 1e-6
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if ((a.symbol ?? '') !== (b.symbol ?? '')) return false;
  if ((a.interval ?? '') !== (b.interval ?? '')) return false;
  if (a.autoScale !== b.autoScale) return false;
  const numEq = (x?: number, y?: number) => {
    if (x === undefined && y === undefined) return true;
    if (x === undefined || y === undefined) return false;
    return Math.abs(x - y) <= eps;
  };
  if (!numEq(a.rightOffset, b.rightOffset)) return false;
  if (!numEq(a.barSpan, b.barSpan)) return false;
  if (!numEq(a.anchorTime, b.anchorTime)) return false;
  if (!numEq(a.anchorDelta, b.anchorDelta)) return false;
  const pa = a.priceRange ?? null;
  const pb = b.priceRange ?? null;
  if (pa === null && pb === null) return true;
  if (pa === null || pb === null) return false;
  return Math.abs(pa.from - pb.from) <= eps && Math.abs(pa.to - pb.to) <= eps;
}

export function applyLivePaneViewportsToPanes(
  panes: ChartPaneConfig[],
  snapshots: Record<string, LivePaneViewportSnapshot>
): ChartPaneConfig[] {
  return panes.map((pane) => {
    const snap = snapshots[pane.id];
    if (!snap || !isViewportMatchingPane(snap.viewport, pane.symbol, pane.interval)) {
      return pane;
    }
    const nextViewport = cloneViewportState({
      ...snap.viewport,
      symbol: pane.symbol.toUpperCase(),
      interval: pane.interval,
      autoScale: snap.autoScale,
    });
    const key = makeViewportKey(pane.symbol, pane.interval);
    const existingMapEntry = pane.viewportByKey?.[key];
    if (
      pane.autoScale === snap.autoScale &&
      areViewportsEqual(pane.viewport, nextViewport) &&
      existingMapEntry &&
      areViewportsEqual(existingMapEntry, nextViewport)
    ) {
      return pane;
    }
    const stamped = nextViewport ? { ...nextViewport, updatedAt: Date.now() } : undefined;
    return {
      ...pane,
      autoScale: snap.autoScale,
      viewport: stamped,
      viewportByKey: upsertPaneViewportMap(
        pane.viewportByKey,
        pane.symbol,
        pane.interval,
        stamped,
        snap.autoScale
      ),
    };
  });
}
