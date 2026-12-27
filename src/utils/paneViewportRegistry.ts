import type { ChartPaneConfig, ChartViewportState, Interval } from '../types/trading';

export interface LivePaneViewportSnapshot {
  autoScale: boolean;
  viewport: ChartViewportState;
}

type ViewportCapturer = () => LivePaneViewportSnapshot | null;

const capturers = new Map<string, ViewportCapturer>();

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
  return Object.keys(out).length > 0 ? out : undefined;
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
    const nextViewport = cloneViewportState(snap.viewport);
    if (
      pane.autoScale === snap.autoScale &&
      areViewportsEqual(pane.viewport, nextViewport)
    ) {
      return pane;
    }
    return {
      ...pane,
      autoScale: snap.autoScale,
      viewport: nextViewport,
    };
  });
}
