import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import {
  getDefaultLevelsForTool,
  getRequiredPointCount,
  isChartPatternTool,
  isElliottWaveTool,
  isFreehandTool,
} from '../../constants/drawingTools';
import type {
  Candle,
  DrawingObject,
  DrawingPoint,
  FibLevelConfig,
  Interval,
  MagnetStrength,
  PriceAlert,
} from '../../types/trading';
import { isIndicatorOrStrategyAlert } from '../../utils/alerts';

export interface XY {
  x: number;
  y: number;
}

export interface HandlePos {
  x: number;
  y: number;
  idx: number;
  cursor: string;
  shape?: 'circle' | 'square';
  strokeColor?: string;
}

export interface DrawingHitResult {
  drawing: DrawingObject;
  handleIdx: number | 'body';
  cursor: string;
  distance: number;
}

export interface VolumeProfileRow {
  priceLow: number;
  priceHigh: number;
  upVol: number;
  downVol: number;
  totalVol: number;
}

export interface VolumeProfileResult {
  minPrice: number;
  maxPrice: number;
  totalVol: number;
  maxRowVol: number;
  pocIdx: number;
  pocPrice: number;
  vaLowIdx: number;
  vaHighIdx: number;
  vahPrice: number;
  valPrice: number;
  rows: VolumeProfileRow[];
}

const vpCacheByCandles = new WeakMap<
  Candle[],
  Map<
    string,
    {
      len: number;
      lastTime: number;
      lastHigh: number;
      lastLow: number;
      lastVol: number;
      result: VolumeProfileResult | null;
    }
  >
>();

const posTradeCacheByCandles = new WeakMap<
  Candle[],
  Map<
    string,
    {
      len: number;
      lastTime: number;
      lastHigh: number;
      lastLow: number;
      lastClose: number;
      result: PositionTradeState;
    }
  >
>();

const MAX_GEOM_CACHE_ENTRIES = 64;

export function findFirstCandleAtOrAfter(candles: Candle[], targetTime: number): number {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function findLastCandleAtOrBefore(candles: Candle[], targetTime: number): number {
  let lo = -1;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (candles[mid].time <= targetTime) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function computeVolumeProfile(
  candles: Candle[],
  tStart: number,
  tEnd: number,
  rowCount = 24,
  vaPct = 70
): VolumeProfileResult | null {
  const n = candles.length;
  if (n === 0) return null;
  const loT = Math.min(tStart, tEnd);
  const hiT = Math.max(tStart, tEnd);
  const count = Math.max(6, Math.min(120, Math.round(rowCount)));
  const last = candles[n - 1];
  const touchesLive = hiT >= last.time;
  const cacheKey = `${loT}:${hiT}:${count}:${vaPct}`;

  let inner = vpCacheByCandles.get(candles);
  if (inner) {
    const cached = inner.get(cacheKey);
    if (
      cached &&
      cached.len === n &&
      (!touchesLive ||
        (cached.lastTime === last.time &&
          cached.lastHigh === last.high &&
          cached.lastLow === last.low &&
          cached.lastVol === last.volume))
    ) {
      return cached.result;
    }
  } else {
    inner = new Map();
    vpCacheByCandles.set(candles, inner);
  }

  const firstIdx = findFirstCandleAtOrAfter(candles, loT);
  const lastIdx = findLastCandleAtOrBefore(candles, hiT);
  if (firstIdx >= n || lastIdx < firstIdx) {
    if (inner.size >= MAX_GEOM_CACHE_ENTRIES) inner.clear();
    inner.set(cacheKey, {
      len: n,
      lastTime: last.time,
      lastHigh: last.high,
      lastLow: last.low,
      lastVol: last.volume,
      result: null,
    });
    return null;
  }

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (let i = firstIdx; i <= lastIdx; i++) {
    const c = candles[i];
    if (c.low < minPrice) minPrice = c.low;
    if (c.high > maxPrice) maxPrice = c.high;
  }
  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) {
    if (inner.size >= MAX_GEOM_CACHE_ENTRIES) inner.clear();
    inner.set(cacheKey, {
      len: n,
      lastTime: last.time,
      lastHigh: last.high,
      lastLow: last.low,
      lastVol: last.volume,
      result: null,
    });
    return null;
  }
  if (maxPrice <= minPrice) {
    const eps = Math.max(Math.abs(minPrice) * 0.001, 1e-6);
    maxPrice = minPrice + eps;
  }

  const step = (maxPrice - minPrice) / count;
  const rows: VolumeProfileRow[] = new Array(count);
  for (let i = 0; i < count; i++) {
    rows[i] = {
      priceLow: minPrice + i * step,
      priceHigh: minPrice + (i + 1) * step,
      upVol: 0,
      downVol: 0,
      totalVol: 0,
    };
  }

  let totalVol = 0;
  for (let i = firstIdx; i <= lastIdx; i++) {
    const c = candles[i];
    const vol = c.volume > 0 ? c.volume : 0;
    if (vol === 0) continue;
    totalVol += vol;
    const isUp = c.close >= c.open;
    const cRange = c.high - c.low;
    if (cRange <= 0) {
      const idx = Math.max(0, Math.min(count - 1, Math.floor((c.close - minPrice) / step)));
      if (isUp) rows[idx].upVol += vol;
      else rows[idx].downVol += vol;
      rows[idx].totalVol += vol;
      continue;
    }
    const startIdx = Math.max(0, Math.min(count - 1, Math.floor((c.low - minPrice) / step)));
    const endIdx = Math.max(0, Math.min(count - 1, Math.floor((c.high - minPrice) / step)));
    for (let r = startIdx; r <= endIdx; r++) {
      const overlap = Math.min(c.high, rows[r].priceHigh) - Math.max(c.low, rows[r].priceLow);
      if (overlap <= 0) continue;
      const portion = vol * (overlap / cRange);
      if (isUp) rows[r].upVol += portion;
      else rows[r].downVol += portion;
      rows[r].totalVol += portion;
    }
  }

  let pocIdx = 0;
  let maxRowVol = 0;
  for (let i = 0; i < count; i++) {
    if (rows[i].totalVol > maxRowVol) {
      maxRowVol = rows[i].totalVol;
      pocIdx = i;
    }
  }
  const pocPrice = (rows[pocIdx].priceLow + rows[pocIdx].priceHigh) / 2;

  let vaLowIdx = pocIdx;
  let vaHighIdx = pocIdx;
  let accVol = rows[pocIdx].totalVol;
  const targetVol = totalVol * Math.max(0.1, Math.min(1, vaPct / 100));

  while (accVol < targetVol && (vaLowIdx > 0 || vaHighIdx < count - 1)) {
    let upSum = 0;
    let upStep = 0;
    if (vaHighIdx < count - 1) {
      upSum += rows[vaHighIdx + 1].totalVol;
      upStep = 1;
      if (vaHighIdx + 2 < count) {
        upSum += rows[vaHighIdx + 2].totalVol;
        upStep = 2;
      }
    }
    let downSum = 0;
    let downStep = 0;
    if (vaLowIdx > 0) {
      downSum += rows[vaLowIdx - 1].totalVol;
      downStep = 1;
      if (vaLowIdx - 2 >= 0) {
        downSum += rows[vaLowIdx - 2].totalVol;
        downStep = 2;
      }
    }
    if (upStep === 0 && downStep === 0) break;
    if (upStep > 0 && (downStep === 0 || upSum >= downSum)) {
      accVol += upSum;
      vaHighIdx += upStep;
    } else {
      accVol += downSum;
      vaLowIdx -= downStep;
    }
  }

  const result: VolumeProfileResult = {
    minPrice,
    maxPrice,
    totalVol,
    maxRowVol,
    pocIdx,
    pocPrice,
    vaLowIdx,
    vaHighIdx,
    vahPrice: rows[vaHighIdx].priceHigh,
    valPrice: rows[vaLowIdx].priceLow,
    rows,
  };
  if (inner.size >= MAX_GEOM_CACHE_ENTRIES) inner.clear();
  inner.set(cacheKey, {
    len: n,
    lastTime: last.time,
    lastHigh: last.high,
    lastLow: last.low,
    lastVol: last.volume,
    result,
  });
  return result;
}

export function getVolumeProfileMidY(
  d: DrawingObject,
  series: ISeriesApi<SeriesType>,
  candles: Candle[]
): number | undefined {
  if (d.tool !== 'volume_profile' || d.points.length < 2) return undefined;
  const vp = computeVolumeProfile(
    candles,
    d.points[0].time,
    d.points[1].time,
    d.vpRows ?? 24,
    d.vpValueAreaPct ?? 70
  );
  if (!vp) return undefined;
  const y = series.priceToCoordinate((vp.minPrice + vp.maxPrice) / 2);
  return y !== null && Number.isFinite(y) ? y : undefined;
}

export const PHI = 1.61803398875;

export function formatDuration(sec: number): string {
  const abs = Math.abs(sec);
  const d = Math.floor(abs / 86400);
  const h = Math.floor((abs % 86400) / 3600);
  const m = Math.floor((abs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export function isVisibleOnInterval(d: DrawingObject, interval: Interval): boolean {
  if (!d.visibility) return true;
  if (['1m', '3m', '5m', '15m', '30m'].includes(interval)) return d.visibility.minutes;
  if (['1h', '2h', '4h', '6h', '12h'].includes(interval)) return d.visibility.hours;
  if (['1d', '3d'].includes(interval)) return d.visibility.days;
  if (interval === '1w') return d.visibility.weeks;
  if (interval === '1M') return d.visibility.months;
  return true;
}

function getLastBarEndTime(lastTime: number, stepSec: number): number {
  if (stepSec >= 2592000) {
    const dt = new Date(lastTime * 1000);
    return Math.floor(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000);
  }
  return lastTime + stepSec;
}

function getFutureOrPastBarTime(baseTime: number, barOffset: number, stepSec: number): number {
  if (barOffset === 0) return baseTime;
  if (stepSec >= 2592000) {
    const dt = new Date(baseTime * 1000);
    return Math.floor(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + barOffset, 1) / 1000);
  }
  return Math.round(baseTime + barOffset * stepSec);
}

export function timeToLogicalIndex(
  time: number,
  candles: Candle[],
  stepSec: number,
  snapToBar = true
): number {
  if (candles.length === 0) return 0;

  const first = candles[0].time;
  const lastIdx = candles.length - 1;
  const last = candles[lastIdx].time;

  if (time < first) {
    const raw = (time - first) / stepSec;
    return snapToBar ? Math.floor(raw) : raw;
  }
  if (time === first) {
    return 0;
  }
  if (time >= last) {
    if (snapToBar) {
      const lastEnd = getLastBarEndTime(last, stepSec);
      if (time < lastEnd) return lastIdx;
      return lastIdx + 1 + Math.floor((time - lastEnd) / stepSec);
    }
    return lastIdx + (time - last) / stepSec;
  }
  let lo = 0;
  let hi = lastIdx;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time <= time) lo = mid;
    else hi = mid;
  }
  if (snapToBar) {
    return lo;
  }
  const span = candles[hi].time - candles[lo].time || stepSec;
  return lo + (time - candles[lo].time) / span;
}

export function logicalIndexToTime(
  logical: number,
  candles: Candle[],
  stepSec: number
): number {
  if (candles.length === 0) return 0;
  const lastIdx = candles.length - 1;
  if (logical <= 0) {
    return Math.round(candles[0].time + logical * stepSec);
  }
  if (logical >= lastIdx) {
    return Math.round(candles[lastIdx].time + (logical - lastIdx) * stepSec);
  }
  const idx = Math.floor(logical);
  const frac = logical - idx;
  const t0 = candles[idx].time;
  const t1 = candles[idx + 1]?.time ?? t0 + stepSec;
  return Math.round(t0 + frac * (t1 - t0));
}

export function shiftDrawingPointTimeByBars(
  point: DrawingPoint,
  deltaBars: number,
  candles: Candle[],
  stepSec: number
): DrawingPoint {
  if (deltaBars === 0) return point;
  if (candles.length === 0) {
    return { ...point, time: Math.round(point.time + deltaBars * stepSec) };
  }
  const logical = timeToLogicalIndex(point.time, candles, stepSec, false);
  return { ...point, time: logicalIndexToTime(logical + deltaBars, candles, stepSec) };
}

export function timeToXCoord(
  time: number,
  chart: IChartApi,
  candles: Candle[],
  stepSec: number,
  snapToBar = true
): number | null {
  if (candles.length === 0) return null;

  const logical = timeToLogicalIndex(time, candles, stepSec, snapToBar);

  const ts = chart.timeScale();
  const i0 = Math.floor(logical);
  const frac = logical - i0;
  const x0 = ts.logicalToCoordinate(
    i0 as unknown as Parameters<ReturnType<IChartApi['timeScale']>['logicalToCoordinate']>[0]
  );
  if (x0 === null) return null;
  if (Math.abs(frac) < 1e-6) return x0;
  const x1 = ts.logicalToCoordinate(
    (i0 + 1) as unknown as Parameters<ReturnType<IChartApi['timeScale']>['logicalToCoordinate']>[0]
  );
  return x1 === null ? x0 : x0 + frac * (x1 - x0);
}

export function pointToXY(
  pt: DrawingPoint,
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number,
  snapToBar = true
): XY | null {
  const y = series.priceToCoordinate(pt.price);
  if (y === null || candles.length === 0) return null;
  const x = timeToXCoord(pt.time, chart, candles, stepSec, snapToBar);
  if (x === null) return null;
  return { x, y };
}

export interface XYToPointResult {
  point: DrawingPoint;
  snapped: boolean;
}

function findNearestCandleIndex(candles: Candle[], targetTime: number): number {
  const n = candles.length;
  if (n <= 1) return 0;
  const idx = findFirstCandleAtOrAfter(candles, targetTime);
  if (idx <= 0) return 0;
  if (idx >= n) return n - 1;
  return Math.abs(candles[idx].time - targetTime) < Math.abs(candles[idx - 1].time - targetTime)
    ? idx
    : idx - 1;
}

export function xyToPointWithSnap(
  x: number,
  y: number,
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number,
  magnet: boolean,
  magnetStrength: MagnetStrength = 'weak',
  options?: { fallbackTime?: number; snapToBar?: boolean }
): XYToPointResult | null {
  const priceRaw = series.coordinateToPrice(y);
  const logicalRaw = chart.timeScale().coordinateToLogical(x);
  if (priceRaw === null || logicalRaw === null || candles.length === 0) return null;

  const logical = Number(logicalRaw);
  const lastIdx = candles.length - 1;
  const snapToBar = options?.snapToBar !== false;
  let time: number;
  if (snapToBar) {
    const barIdx = Math.round(logical);
    if (barIdx <= 0) {
      time = getFutureOrPastBarTime(candles[0].time, barIdx, stepSec);
    } else if (barIdx >= lastIdx) {
      time = getFutureOrPastBarTime(candles[lastIdx].time, barIdx - lastIdx, stepSec);
    } else {
      time = candles[barIdx].time;
    }
  } else if (logical <= 0) {
    time = Math.round(candles[0].time + logical * stepSec);
  } else if (logical >= lastIdx) {
    time = Math.round(candles[lastIdx].time + (logical - lastIdx) * stepSec);
  } else {
    const idx = Math.floor(logical);
    const frac = logical - idx;
    const t0 = candles[idx].time;
    const t1 = candles[idx + 1]?.time ?? t0 + stepSec;
    time = Math.round(t0 + frac * (t1 - t0));
  }

  let price = Number(priceRaw);
  if (!magnet) {
    return { point: { time, price }, snapped: false };
  }

  const centerIdx = Math.round(logical);
  const clampedCenter = Math.max(0, Math.min(lastIdx, centerIdx));

  if (magnetStrength === 'strong') {
    const useFallback =
      options?.fallbackTime !== undefined && (centerIdx < 0 || centerIdx > lastIdx);
    const idx = useFallback ? findNearestCandleIndex(candles, options.fallbackTime!) : clampedCenter;
    const c = candles[idx];
    const candidates = [c.open, c.high, c.low, c.close];
    let bestPrice = price;
    let bestDy = Infinity;
    for (const v of candidates) {
      const cy = series.priceToCoordinate(v);
      if (cy === null) continue;
      const dy = Math.abs(cy - y);
      if (dy < bestDy) {
        bestDy = dy;
        bestPrice = v;
      }
    }
    if (bestDy < Infinity) {
      return {
        point: { time: useFallback ? time : c.time, price: bestPrice },
        snapped: true,
      };
    }
    return { point: { time, price }, snapped: false };
  }

  // Weak Magnet: generous pixel-space vertical snap + neighboring bars + optional fallback bar
  const WEAK_Y_RADIUS = 50;
  let barSpacingPx = 12;
  const ts = chart.timeScale();
  const xCenter = ts.logicalToCoordinate(
    clampedCenter as unknown as Parameters<typeof ts.logicalToCoordinate>[0]
  );
  const neighbor = clampedCenter < lastIdx ? clampedCenter + 1 : clampedCenter - 1;
  if (xCenter !== null && neighbor >= 0 && neighbor <= lastIdx) {
    const xNeighbor = ts.logicalToCoordinate(
      neighbor as unknown as Parameters<typeof ts.logicalToCoordinate>[0]
    );
    if (xNeighbor !== null && Math.abs(xNeighbor - xCenter) > 0) {
      barSpacingPx = Math.abs(xNeighbor - xCenter);
    }
  }
  const WEAK_X_RADIUS = Math.max(24, barSpacingPx * 0.9);

  const candidateIndices = new Set<number>();
  for (let delta = -1; delta <= 1; delta++) {
    const idx = centerIdx + delta;
    if (idx >= 0 && idx <= lastIdx) {
      candidateIndices.add(idx);
    }
  }

  let bestScore = Infinity;
  let bestPrice = price;
  let bestTime = time;
  let snapped = false;
  let matchedX = false;

  for (const idx of candidateIndices) {
    const c = candles[idx];
    const cx = timeToXCoord(c.time, chart, candles, stepSec);
    if (cx === null || Math.abs(cx - x) > WEAK_X_RADIUS) continue;
    matchedX = true;
    const dx = Math.abs(cx - x);
    for (const v of [c.open, c.high, c.low, c.close]) {
      const cy = series.priceToCoordinate(v);
      if (cy === null) continue;
      const dy = Math.abs(cy - y);
      if (dy <= WEAK_Y_RADIUS) {
        const score = dy + dx * 0.35;
        if (score < bestScore) {
          bestScore = score;
          bestPrice = v;
          bestTime = c.time;
          snapped = true;
        }
      }
    }
  }

  // Fallback for dragging an hray body in empty space right of the last bar
  if (!matchedX && options?.fallbackTime !== undefined) {
    const fbIdx = findNearestCandleIndex(candles, options.fallbackTime);
    const c = candles[fbIdx];
    let bestDy = Infinity;
    for (const v of [c.open, c.high, c.low, c.close]) {
      const cy = series.priceToCoordinate(v);
      if (cy === null) continue;
      const dy = Math.abs(cy - y);
      if (dy <= WEAK_Y_RADIUS && dy < bestDy) {
        bestDy = dy;
        bestPrice = v;
        bestTime = time;
        snapped = true;
      }
    }
  }

  return { point: { time: bestTime, price: bestPrice }, snapped };
}

export function xyToPoint(
  x: number,
  y: number,
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number,
  magnet: boolean,
  magnetStrength: MagnetStrength = 'weak',
  options?: { snapToBar?: boolean }
): DrawingPoint | null {
  return (
    xyToPointWithSnap(x, y, chart, series, candles, stepSec, magnet, magnetStrength, options)
      ?.point ?? null
  );
}

export function snapPointToAngle45(
  anchor: DrawingPoint,
  rawX: number,
  rawY: number,
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number
): DrawingPoint | null {
  const anchorXY = pointToXY(anchor, chart, series, candles, stepSec);
  if (!anchorXY) return null;

  const dx = rawX - anchorXY.x;
  const dy = rawY - anchorXY.y;
  if (Math.hypot(dx, dy) < 1e-6) {
    return { ...anchor };
  }

  const sector = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;

  // Horizontal (0° / 180°): preserve exact anchor price to prevent drift on zoom/pan
  if (sector === 0 || sector === 4) {
    const pt = xyToPoint(rawX, anchorXY.y, chart, series, candles, stepSec, false);
    return pt ? { time: pt.time, price: anchor.price } : { ...anchor };
  }

  // Vertical (±90°): preserve exact anchor time
  if (sector === 2 || sector === 6) {
    const pt = xyToPoint(anchorXY.x, rawY, chart, series, candles, stepSec, false);
    return pt ? { time: anchor.time, price: pt.price } : { ...anchor };
  }

  // Diagonal (±45° / ±135°): project onto the 45° ray in screen space
  const angle = sector * (Math.PI / 4);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const proj = dx * ux + dy * uy;
  const snappedX = anchorXY.x + proj * ux;
  const snappedY = anchorXY.y + proj * uy;
  const rawPt = xyToPoint(snappedX, snappedY, chart, series, candles, stepSec, false);
  if (!rawPt) return { ...anchor };
  const barX = timeToXCoord(rawPt.time, chart, candles, stepSec, true);
  if (barX !== null) {
    const slope = sector === 1 || sector === 5 ? 1 : -1;
    const alignedY = anchorXY.y + slope * (barX - anchorXY.x);
    const alignedPrice = series.coordinateToPrice(alignedY);
    if (alignedPrice !== null && Number.isFinite(Number(alignedPrice))) {
      return { time: rawPt.time, price: Number(alignedPrice) };
    }
  }
  return rawPt;
}

export function extendLine(
  p1: XY,
  p2: XY,
  width: number,
  height: number,
  extendLeft: boolean,
  extendRight: boolean
): { x1: number; y1: number; x2: number; y2: number } {
  if (!extendLeft && !extendRight) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const scale = (Math.max(width, height) * 4) / len;
  return {
    x1: extendLeft ? p1.x - dx * scale : p1.x,
    y1: extendLeft ? p1.y - dy * scale : p1.y,
    x2: extendRight ? p1.x + dx * scale : p2.x,
    y2: extendRight ? p1.y + dy * scale : p2.y,
  };
}

export function extendRayFromOrigin(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  width: number,
  height: number
): XY {
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return { x: ox, y: oy };
  const scale = (Math.max(width, height) * 3.5) / len;
  return { x: ox + dx * scale, y: oy + dy * scale };
}

export function extendSegment(
  p1: XY,
  p2: XY,
  width: number,
  height: number,
  extendLeft: boolean,
  extendRight: boolean
): { x1: number; y1: number; x2: number; y2: number } {
  if (!extendLeft && !extendRight) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const scale = (Math.max(width, height) * 3.5) / len;
  return {
    x1: extendLeft ? p1.x - dx * scale : p1.x,
    y1: extendLeft ? p1.y - dy * scale : p1.y,
    x2: extendRight ? p1.x + dx * scale : p2.x,
    y2: extendRight ? p1.y + dy * scale : p2.y,
  };
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function clampLabelPos(
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  width: number,
  height: number
): XY {
  const dx = tx - ox;
  const dy = ty - oy;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { x: ox, y: oy };
  const pad = 28;
  let tMax = 1;
  if (dx > 0.001) tMax = Math.min(tMax, (width - pad - ox) / dx);
  if (dx < -0.001) tMax = Math.min(tMax, (pad - ox) / dx);
  if (dy > 0.001) tMax = Math.min(tMax, (height - pad - oy) / dy);
  if (dy < -0.001) tMax = Math.min(tMax, (pad - oy) / dy);
  tMax = Math.max(0.08, Math.min(0.88, tMax));
  return { x: ox + dx * tMax, y: oy + dy * tMax };
}

export function fmtLevel(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
}

export function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
    return null;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
  }
  return null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(41, 98, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function getContrastTextColor(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#FFFFFF';
  const lum = 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  return lum > 0.36 ? '#131722' : '#FFFFFF';
}

export function applyColorOpacity(hex: string, opacity: number): string {
  if (opacity >= 100) return hex;
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const alpha = Math.max(0.15, Math.min(1, opacity / 100));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function getActiveLevels(d: DrawingObject): FibLevelConfig[] {
  const list = d.customLevels ?? getDefaultLevelsForTool(d.tool);
  return list.filter((l) => l.enabled);
}

export function getLineDash(style: DrawingObject['lineStyle']): number[] {
  if (style === 'dashed') return [6, 4];
  if (style === 'dotted') return [2, 3];
  return [];
}

export function getHandlePositions(
  d: DrawingObject,
  coords: XY[],
  width: number,
  height: number,
  vpMidY?: number
): HandlePos[] {
  if (coords.length === 0) return [];
  if (d.tool === 'brush' || d.tool === 'highlighter' || d.tool === 'text') {
    return [];
  }
  if (d.tool === 'arrow_mark_up' || d.tool === 'arrow_mark_down') {
    return [{ x: coords[0].x, y: coords[0].y, idx: 0, cursor: 'move' }];
  }
  if (d.tool === 'circle') {
    const out: HandlePos[] = [{ x: coords[0].x, y: coords[0].y, idx: 0, cursor: 'move' }];
    if (coords.length >= 2) {
      out.push({ x: coords[1].x, y: coords[1].y, idx: 1, cursor: 'grab' });
    }
    return out;
  }
  if (d.tool === 'hline') {
    return [
      {
        x: Math.max(20, Math.min(width - 20, coords[0].x)),
        y: coords[0].y,
        idx: 0,
        cursor: 'ns-resize',
      },
    ];
  }
  if (d.tool === 'hray' || d.tool === 'crossline') {
    return [{ x: coords[0].x, y: coords[0].y, idx: 0, cursor: 'move' }];
  }
  if (d.tool === 'vline') {
    return [{ x: coords[0].x, y: height / 2, idx: 0, cursor: 'ew-resize' }];
  }
  if (d.tool === 'long_position' || d.tool === 'short_position') {
    if (coords.length < 3) return [];
    if (d.linkedPositionId) {
      return [
        { x: coords[0].x, y: coords[1].y, idx: 1, cursor: 'ns-resize' },
        { x: coords[0].x, y: coords[2].y, idx: 2, cursor: 'ns-resize' },
        { x: coords[1].x, y: coords[0].y, idx: 3, cursor: 'ew-resize' },
      ];
    }
    return [
      { x: coords[0].x, y: coords[0].y, idx: 0, cursor: 'move' },
      { x: coords[0].x, y: coords[1].y, idx: 1, cursor: 'ns-resize' },
      { x: coords[0].x, y: coords[2].y, idx: 2, cursor: 'ns-resize' },
      { x: coords[1].x, y: coords[0].y, idx: 3, cursor: 'ew-resize' },
    ];
  }
  if (d.tool === 'volume_profile') {
    if (coords.length < 2) return [];
    const hy = vpMidY !== undefined ? vpMidY : (coords[0].y + coords[1].y) / 2;
    return [
      { x: coords[0].x, y: hy, idx: 0, cursor: 'ew-resize' },
      { x: coords[1].x, y: hy, idx: 1, cursor: 'ew-resize' },
    ];
  }
  if (d.tool === 'rectangle') {
    if (coords.length < 2) return [];
    const xLeft = Math.min(coords[0].x, coords[1].x);
    const xRight = Math.max(coords[0].x, coords[1].x);
    const yTop = Math.min(coords[0].y, coords[1].y);
    const yBottom = Math.max(coords[0].y, coords[1].y);
    const xMid = (xLeft + xRight) / 2;
    const yMid = (yTop + yBottom) / 2;
    const w = xRight - xLeft;
    const h = yBottom - yTop;
    const handles: HandlePos[] = [
      { x: xLeft, y: yTop, idx: 0, cursor: 'nwse-resize', shape: 'circle', strokeColor: '#2962FF' },
      { x: xRight, y: yTop, idx: 1, cursor: 'nesw-resize', shape: 'circle', strokeColor: '#2962FF' },
      { x: xRight, y: yBottom, idx: 2, cursor: 'nwse-resize', shape: 'circle', strokeColor: '#2962FF' },
      { x: xLeft, y: yBottom, idx: 3, cursor: 'nesw-resize', shape: 'circle', strokeColor: '#2962FF' },
    ];
    if (w >= 18) {
      handles.push(
        { x: xMid, y: yTop, idx: 4, cursor: 'ns-resize', shape: 'square', strokeColor: '#2962FF' },
        { x: xMid, y: yBottom, idx: 6, cursor: 'ns-resize', shape: 'square', strokeColor: '#2962FF' }
      );
    }
    if (h >= 18) {
      handles.push(
        { x: xRight, y: yMid, idx: 5, cursor: 'ew-resize', shape: 'square', strokeColor: '#2962FF' },
        { x: xLeft, y: yMid, idx: 7, cursor: 'ew-resize', shape: 'square', strokeColor: '#2962FF' }
      );
    }
    return handles;
  }
  if (d.tool === 'price_range' || d.tool === 'date_range') {
    return coords.slice(0, 2).map((c, idx) => ({
      x: c.x,
      y: c.y,
      idx,
      cursor: 'nwse-resize',
    }));
  }
  if (d.tool === 'time_cycles') {
    const hy = Math.max(12, height - 10);
    return coords.slice(0, 2).map((c, idx) => ({
      x: c.x,
      y: hy,
      idx,
      cursor: 'ew-resize',
    }));
  }
  if (d.tool === 'measure') {
    if (coords.length < 2) return [];
    return [{ x: coords[1].x, y: coords[1].y, idx: 1, cursor: 'grab' }];
  }
  return coords.map((c, idx) => ({ x: c.x, y: c.y, idx, cursor: 'grab' }));
}

export function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function pointInRect(
  px: number,
  py: number,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}

export function pointInTriangle(px: number, py: number, a: XY, b: XY, c: XY): boolean {
  const v0x = c.x - a.x;
  const v0y = c.y - a.y;
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = px - a.x;
  const v2y = py - a.y;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-6) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

export function getRotatedRectCorners(p1: XY, p2: XY, p3: XY): [XY, XY, XY, XY] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return [p1, p2, p3, p3];
  }
  const nx = -dy / len;
  const ny = dx / len;
  const proj = (p3.x - p1.x) * nx + (p3.y - p1.y) * ny;
  const perpX = nx * proj;
  const perpY = ny * proj;
  return [
    p1,
    p2,
    { x: p2.x + perpX, y: p2.y + perpY },
    { x: p1.x + perpX, y: p1.y + perpY },
  ];
}

export interface TrianglePatternGeometry {
  fillPolygons: XY[][];
  upperLine: [XY, XY];
  lowerLine: [XY, XY];
}

function evalLineYAtX(p1: XY, p2: XY, x: number): number | null {
  const dx = p2.x - p1.x;
  if (Math.abs(dx) < 1e-4) return null;
  return p1.y + ((p2.y - p1.y) / dx) * (x - p1.x);
}

export function computeTrianglePatternGeometry(
  a: XY,
  b: XY,
  c: XY,
  d: XY,
  width: number
): TrianglePatternGeometry {
  const xMin = Math.min(a.x, b.x, c.x, d.x);
  const xMax = Math.max(a.x, b.x, c.x, d.x);
  const span = Math.max(20, xMax - xMin);
  const maxExtend = Math.max(width * 2.5, span * 8);

  const det = (a.x - c.x) * (b.y - d.y) - (a.y - c.y) * (b.x - d.x);
  let ix: number | null = null;
  let iy: number | null = null;
  if (Math.abs(det) > 1e-5) {
    const t = ((a.x - b.x) * (b.y - d.y) - (a.y - b.y) * (b.x - d.x)) / det;
    const candX = a.x + t * (c.x - a.x);
    const candY = a.y + t * (c.y - a.y);
    if (Number.isFinite(candX) && Number.isFinite(candY)) {
      ix = candX;
      iy = candY;
    }
  }

  // Case A: Converging to the right (standard TradingView symmetrical/ascending/descending triangle)
  if (ix !== null && iy !== null && ix >= xMax - 1 && ix <= xMax + maxExtend) {
    const yAcL = evalLineYAtX(a, c, xMin);
    const yBdL = evalLineYAtX(b, d, xMin);
    if (yAcL !== null && yBdL !== null) {
      const topL: XY = { x: xMin, y: yAcL };
      const botL: XY = { x: xMin, y: yBdL };
      const apex: XY = { x: ix, y: iy };
      return {
        fillPolygons: [[topL, botL, apex]],
        upperLine: [topL, apex],
        lowerLine: [botL, apex],
      };
    }
  }

  // Case B: Converging to the left (expanding/broadening triangle)
  if (ix !== null && iy !== null && ix <= xMin + 1 && ix >= xMin - maxExtend) {
    const yAcR = evalLineYAtX(a, c, xMax);
    const yBdR = evalLineYAtX(b, d, xMax);
    if (yAcR !== null && yBdR !== null) {
      const topR: XY = { x: xMax, y: yAcR };
      const botR: XY = { x: xMax, y: yBdR };
      const apex: XY = { x: ix, y: iy };
      return {
        fillPolygons: [[apex, topR, botR]],
        upperLine: [apex, topR],
        lowerLine: [apex, botR],
      };
    }
  }

  // Case C: Crossing strictly inside [xMin, xMax]
  if (ix !== null && iy !== null && ix > xMin + 1 && ix < xMax - 1) {
    const yAcL = evalLineYAtX(a, c, xMin);
    const yBdL = evalLineYAtX(b, d, xMin);
    const yAcR = evalLineYAtX(a, c, xMax);
    const yBdR = evalLineYAtX(b, d, xMax);
    if (yAcL !== null && yBdL !== null && yAcR !== null && yBdR !== null) {
      const topL: XY = { x: xMin, y: yAcL };
      const botL: XY = { x: xMin, y: yBdL };
      const topR: XY = { x: xMax, y: yAcR };
      const botR: XY = { x: xMax, y: yBdR };
      const apex: XY = { x: ix, y: iy };
      return {
        fillPolygons: [
          [topL, botL, apex],
          [apex, topR, botR],
        ],
        upperLine: [topL, topR],
        lowerLine: [botL, botR],
      };
    }
  }

  // Case D: Parallel or intersection beyond maxExtend — clipped trapezoid
  const extendLeft = ix !== null && ix < xMin - maxExtend;
  const xStart = extendLeft ? Math.max(-200, xMin - span * 2) : xMin;
  const xEnd = extendLeft ? xMax : Math.min(width + 200, xMax + span * 2);
  const yAcL = evalLineYAtX(a, c, xStart);
  const yBdL = evalLineYAtX(b, d, xStart);
  const yAcR = evalLineYAtX(a, c, xEnd);
  const yBdR = evalLineYAtX(b, d, xEnd);
  if (yAcL !== null && yBdL !== null && yAcR !== null && yBdR !== null) {
    const pTopL: XY = { x: xStart, y: yAcL };
    const pTopR: XY = { x: xEnd, y: yAcR };
    const pBotR: XY = { x: xEnd, y: yBdR };
    const pBotL: XY = { x: xStart, y: yBdL };
    return {
      fillPolygons: [[pTopL, pTopR, pBotR, pBotL]],
      upperLine: [pTopL, pTopR],
      lowerLine: [pBotL, pBotR],
    };
  }

  // Ultimate fallback for degenerate vertical lines
  return {
    fillPolygons: [
      [a, b, c],
      [b, c, d],
    ],
    upperLine: [a, c],
    lowerLine: [b, d],
  };
}

export function getEllipseParams(
  p1: XY,
  p2: XY,
  p3?: XY
): { cx: number; cy: number; rx: number; ry: number; angle: number } {
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  const rx = len / 2;
  const angle = Math.atan2(dy, dx);
  if (!p3 || len < 1e-6) {
    return { cx, cy, rx, ry: Math.max(2, rx * 0.5), angle };
  }
  const nx = -dy / len;
  const ny = dx / len;
  const ry = Math.abs((p3.x - cx) * nx + (p3.y - cy) * ny);
  return { cx, cy, rx, ry, angle };
}

export function getQuadControlThroughMid(p1: XY, p2: XY, pMid: XY): XY {
  return {
    x: 2 * pMid.x - 0.5 * (p1.x + p2.x),
    y: 2 * pMid.y - 0.5 * (p1.y + p2.y),
  };
}

export function sampleQuadBezier(p1: XY, cp: XY, p2: XY, steps = 32): XY[] {
  const pts: XY[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * p1.x + 2 * mt * t * cp.x + t * t * p2.x,
      y: mt * mt * p1.y + 2 * mt * t * cp.y + t * t * p2.y,
    });
  }
  return pts;
}

export function sampleCubicBezier(p1: XY, cp1: XY, cp2: XY, p2: XY, steps = 36): XY[] {
  const pts: XY[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    pts.push({
      x: mt2 * mt * p1.x + 3 * mt2 * t * cp1.x + 3 * mt * t2 * cp2.x + t2 * t * p2.x,
      y: mt2 * mt * p1.y + 3 * mt2 * t * cp1.y + 3 * mt * t2 * cp2.y + t2 * t * p2.y,
    });
  }
  return pts;
}

export function getDefaultDoubleCurveControlXY(p1: XY, p2: XY): [XY, XY] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return [
      { x: p1.x, y: p1.y - 24 },
      { x: p2.x, y: p2.y + 24 },
    ];
  }
  const nx = -dy / len;
  const ny = dx / len;
  const offset = Math.max(18, len * 0.25);
  return [
    { x: p1.x + dx / 3 + nx * offset, y: p1.y + dy / 3 + ny * offset },
    { x: p1.x + (2 * dx) / 3 - nx * offset, y: p1.y + (2 * dy) / 3 - ny * offset },
  ];
}

export function pointInPolygon(px: number, py: number, poly: XY[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getDrawingBodyHitDistance(
  x: number,
  y: number,
  d: DrawingObject,
  coords: XY[],
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number,
  width: number,
  height: number,
  hitMargin = 8
): number | null {
  if (coords.length === 0) return null;
  const lineTol = Math.max(7, hitMargin);
  const wideTol = Math.max(8, hitMargin);
  const fineTol = Math.max(6, hitMargin);
  const rectPad = Math.max(4, Math.round(hitMargin * 0.5));

  if (d.tool === 'hline') {
    const dist = Math.abs(y - coords[0].y);
    return dist <= lineTol ? dist : null;
  }
  if (d.tool === 'hray') {
    const p = coords[0];
    if (x < p.x - fineTol) return null;
    const dist = Math.abs(y - p.y);
    return dist <= lineTol ? dist : null;
  }
  if (d.tool === 'vline') {
    const dist = Math.abs(x - coords[0].x);
    return dist <= lineTol ? dist : null;
  }
  if (d.tool === 'crossline') {
    const p = coords[0];
    const dist = Math.min(Math.abs(y - p.y), Math.abs(x - p.x));
    return dist <= lineTol ? dist : null;
  }
  if (d.tool === 'arrow_mark_up') {
    const p = coords[0];
    return pointInRect(x, y, p.x - 12 - rectPad, p.y - 2 - rectPad, 24 + rectPad * 2, 30 + rectPad * 2) ? 1 : null;
  }
  if (d.tool === 'arrow_mark_down') {
    const p = coords[0];
    return pointInRect(x, y, p.x - 12 - rectPad, p.y - 28 - rectPad, 24 + rectPad * 2, 30 + rectPad * 2) ? 1 : null;
  }
  if (d.tool === 'text') {
    const p = coords[0];
    const textVal = d.text || 'Text';
    const fontSize = d.fontSize ?? 12;
    const w = Math.max(44, textVal.length * (fontSize * 0.62) + 14);
    const h = fontSize + 10;
    return pointInRect(x, y, p.x - 4 - rectPad, p.y - fontSize - 4 - rectPad, w + rectPad * 2, h + rectPad * 2) ? 0 : null;
  }

  if (coords.length < 2) return null;
  const required = getRequiredPointCount(d.tool);
  if (required === 3 && coords.length < 3) {
    const dist = distToSegment(x, y, coords[0].x, coords[0].y, coords[1].x, coords[1].y);
    return dist <= lineTol ? dist : null;
  }

  const [p1, p2] = coords;

  if (
    d.tool === 'trendline' ||
    d.tool === 'ray' ||
    d.tool === 'extended' ||
    d.tool === 'infoline' ||
    d.tool === 'trendangle'
  ) {
    const extLeft = d.tool === 'extended' || Boolean(d.extendLeft);
    const extRight = d.tool === 'ray' || d.tool === 'extended' || Boolean(d.extendRight);
    const ext = extendLine(p1, p2, width, height, extLeft, extRight);
    const dist = distToSegment(x, y, ext.x1, ext.y1, ext.x2, ext.y2);
    return dist <= lineTol ? dist : null;
  }

  if (d.tool === 'long_position' || d.tool === 'short_position') {
    if (coords.length < 3) return null;
    const x1 = Math.min(coords[0].x, coords[1].x);
    const x2 = Math.max(coords[0].x, coords[1].x);
    const yMin = Math.min(coords[0].y, coords[1].y, coords[2].y);
    const yMax = Math.max(coords[0].y, coords[1].y, coords[2].y);
    const padY = yMax - yMin < 8 ? 8 : 4;
    return pointInRect(
      x,
      y,
      x1 - 4,
      yMin - padY,
      Math.max(12, x2 - x1) + 8,
      Math.max(4, yMax - yMin) + padY * 2
    )
      ? 2
      : null;
  }

  if (d.tool === 'price_range') {
    const xStart = d.extendLeft ? 0 : Math.min(p1.x, p2.x);
    const xEnd = d.extendRight ? width : Math.max(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(2, xEnd - xStart);
    const rh = Math.max(2, Math.abs(p2.y - p1.y));
    return pointInRect(x, y, xStart - 4, ry - 4, rw + 8, rh + 8) ? 2 : null;
  }

  if (d.tool === 'volume_profile') {
    const xLeft = Math.min(p1.x, p2.x);
    const xRight = Math.max(p1.x, p2.x);
    const vp = computeVolumeProfile(
      candles,
      d.points[0].time,
      d.points[1].time,
      d.vpRows ?? 24,
      d.vpValueAreaPct ?? 70
    );
    if (vp) {
      const yTop = series.priceToCoordinate(vp.maxPrice);
      const yBot = series.priceToCoordinate(vp.minPrice);
      if (yTop !== null && yBot !== null) {
        const ry = Math.min(yTop, yBot);
        const rh = Math.max(4, Math.abs(yBot - yTop));
        if (pointInRect(x, y, xLeft - 4, ry - 4, Math.max(8, xRight - xLeft) + 8, rh + 8)) {
          return 2;
        }
      }
      if (d.extendRight && d.vpShowPoc !== false) {
        const yPoc = series.priceToCoordinate(vp.pocPrice);
        if (yPoc !== null && x >= xLeft - 4 && Math.abs(y - yPoc) <= 6) {
          return Math.abs(y - yPoc);
        }
      }
      return null;
    }
    const rx = xLeft;
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(8, xRight - xLeft);
    const rh = Math.max(8, Math.abs(p2.y - p1.y));
    return pointInRect(x, y, rx - 4, ry - 4, rw + 8, rh + 8) ? 2 : null;
  }

  if (d.tool === 'brush' || d.tool === 'highlighter') {
    let best = Infinity;
    for (let i = 0; i < coords.length - 1; i++) {
      best = Math.min(
        best,
        distToSegment(x, y, coords[i].x, coords[i].y, coords[i + 1].x, coords[i + 1].y)
      );
    }
    const threshold = Math.max(wideTol, d.lineWidth / 2 + 4);
    return best <= threshold ? best : null;
  }

  if (d.tool === 'arrow' || d.tool === 'arrow_marker') {
    const extLeft = d.tool === 'arrow' && Boolean(d.extendLeft);
    const extRight = d.tool === 'arrow' && Boolean(d.extendRight);
    const ext = extendLine(p1, p2, width, height, extLeft, extRight);
    const dist = distToSegment(x, y, ext.x1, ext.y1, ext.x2, ext.y2);
    return dist <= wideTol ? dist : null;
  }

  if (d.tool === 'rotated_rectangle') {
    const p3 = coords[2];
    const corners = getRotatedRectCorners(p1, p2, p3);
    if (pointInPolygon(x, y, corners)) return 2;
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      best = Math.min(best, distToSegment(x, y, a.x, a.y, b.x, b.y));
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'circle') {
    const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const dist = Math.hypot(x - p1.x, y - p1.y);
    if (dist <= r + lineTol) {
      return Math.abs(dist - r) <= lineTol ? Math.abs(dist - r) : 3;
    }
    return null;
  }

  if (d.tool === 'ellipse') {
    const { cx, cy, rx, ry, angle } = getEllipseParams(p1, p2, coords[2]);
    if (rx < 2 || ry < 2) {
      const dist = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
      return dist <= lineTol ? dist : null;
    }
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const dx = x - cx;
    const dy = y - cy;
    const ux = dx * cos - dy * sin;
    const uy = dx * sin + dy * cos;
    const norm = (ux * ux) / (rx * rx) + (uy * uy) / (ry * ry);
    if (norm <= 1.15) {
      return Math.abs(Math.sqrt(norm) - 1) < 0.12 ? 1 : 3;
    }
    return null;
  }

  if (d.tool === 'triangle') {
    const p3 = coords[2];
    if (pointInTriangle(x, y, p1, p2, p3)) return 2;
    const edgeDist = Math.min(
      distToSegment(x, y, p1.x, p1.y, p2.x, p2.y),
      distToSegment(x, y, p2.x, p2.y, p3.x, p3.y),
      distToSegment(x, y, p3.x, p3.y, p1.x, p1.y)
    );
    return edgeDist <= lineTol ? edgeDist : null;
  }

  if (d.tool === 'path' || d.tool === 'polyline') {
    if (d.tool === 'polyline' && d.closed && coords.length >= 3 && pointInPolygon(x, y, coords)) {
      return 2;
    }
    let best = Infinity;
    for (let i = 0; i < coords.length - 1; i++) {
      best = Math.min(
        best,
        distToSegment(x, y, coords[i].x, coords[i].y, coords[i + 1].x, coords[i + 1].y)
      );
    }
    if (d.tool === 'polyline' && d.closed && coords.length >= 3) {
      best = Math.min(
        best,
        distToSegment(x, y, coords[coords.length - 1].x, coords[coords.length - 1].y, coords[0].x, coords[0].y)
      );
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'arc') {
    const p3 = coords[2];
    const cp = getQuadControlThroughMid(p1, p2, p3);
    const sampled = sampleQuadBezier(p1, cp, p2, 32);
    if (pointInPolygon(x, y, sampled)) return 2;
    let best = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    for (let i = 0; i < sampled.length - 1; i++) {
      best = Math.min(
        best,
        distToSegment(x, y, sampled[i].x, sampled[i].y, sampled[i + 1].x, sampled[i + 1].y)
      );
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'curve') {
    const p3 = coords[2];
    const cp = getQuadControlThroughMid(p1, p2, p3);
    const sampled = sampleQuadBezier(p1, cp, p2, 32);
    let best = Infinity;
    for (let i = 0; i < sampled.length - 1; i++) {
      best = Math.min(
        best,
        distToSegment(x, y, sampled[i].x, sampled[i].y, sampled[i + 1].x, sampled[i + 1].y)
      );
    }
    return best <= wideTol ? best : null;
  }

  if (d.tool === 'double_curve') {
    let cp1: XY;
    let cp2: XY;
    if (coords.length >= 4) {
      cp1 = coords[2];
      cp2 = coords[3];
    } else {
      [cp1, cp2] = getDefaultDoubleCurveControlXY(p1, p2);
    }
    const sampled = sampleCubicBezier(p1, cp1, cp2, p2, 36);
    let best = Infinity;
    for (let i = 0; i < sampled.length - 1; i++) {
      best = Math.min(
        best,
        distToSegment(x, y, sampled[i].x, sampled[i].y, sampled[i + 1].x, sampled[i + 1].y)
      );
    }
    return best <= wideTol ? best : null;
  }

  if (d.tool === 'rectangle') {
    const rx1 = d.extendLeft ? 0 : Math.min(p1.x, p2.x);
    const rx2 = d.extendRight ? width : Math.max(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(2, rx2 - rx1);
    const rh = Math.max(2, Math.abs(p2.y - p1.y));
    return pointInRect(x, y, rx1 - rectPad, ry - rectPad, rw + rectPad * 2, rh + rectPad * 2) ? 2 : null;
  }

  if (d.tool === 'measure' || d.tool === 'date_range') {
    const rx = Math.min(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(2, Math.abs(p2.x - p1.x));
    const rh = Math.max(2, Math.abs(p2.y - p1.y));
    return pointInRect(x, y, rx - rectPad, ry - rectPad, rw + rectPad * 2, rh + rectPad * 2) ? 2 : null;
  }

  if (d.tool === 'fibonacci') {
    const xStart = d.extendLeft ? 0 : Math.min(p1.x, p2.x);
    const xEnd = d.extendRight ? width : Math.max(p1.x, p2.x, Math.min(p1.x, p2.x) + 80);
    const w = Math.max(10, xEnd - xStart);
    const ry = Math.min(p1.y, p2.y);
    const rh = Math.max(12, Math.abs(p2.y - p1.y));
    if (pointInRect(x, y, xStart, ry, w, rh)) return 3;
    const dLine = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    return dLine <= lineTol ? dLine : null;
  }

  if (d.tool === 'fib_extension') {
    const p3 = coords[2];
    const d12 = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    const d23 = distToSegment(x, y, p2.x, p2.y, p3.x, p3.y);
    let best = Math.min(d12, d23);
    const rawDiff = d.points[1].price - d.points[0].price;
    const priceDiff = d.reverse ? -rawDiff : rawDiff;
    const basePrice = d.points[2].price;
    const xStart = d.extendLeft ? 0 : Math.min(p2.x, p3.x);
    const xEnd = d.extendRight ? width : Math.max(p2.x, p3.x, Math.min(p2.x, p3.x) + 180);
    if (x >= xStart - rectPad && x <= xEnd + rectPad) {
      const levels = getActiveLevels(d);
      for (const fib of levels) {
        const ly = series.priceToCoordinate(basePrice + priceDiff * fib.level);
        if (ly !== null && Number.isFinite(ly)) {
          best = Math.min(best, Math.abs(y - ly));
        }
      }
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'fib_channel') {
    const p3 = coords[2];
    const vx = p2.x - p1.x;
    const vy = p2.y - p1.y;
    const vLenSq = vx * vx + vy * vy;
    if (vLenSq < 0.25) return null;
    const projT = ((p3.x - p1.x) * vx + (p3.y - p1.y) * vy) / vLenSq;
    const perpX = p3.x - (p1.x + projT * vx);
    const perpY = p3.y - (p1.y + projT * vy);
    const levels = getActiveLevels(d);
    let best = Infinity;
    for (const fib of levels) {
      const f = d.reverse ? 1 - fib.level : fib.level;
      const a = { x: p1.x + f * perpX, y: p1.y + f * perpY };
      const b = { x: p2.x + f * perpX, y: p2.y + f * perpY };
      const seg = extendSegment(a, b, width, height, Boolean(d.extendLeft), Boolean(d.extendRight));
      best = Math.min(best, distToSegment(x, y, seg.x1, seg.y1, seg.x2, seg.y2));
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'fib_timezone') {
    let best = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    if (best <= wideTol) return best;
    const dt = d.points[1].time - d.points[0].time;
    const levels = getActiveLevels(d);
    for (const fib of levels) {
      const lx =
        dt === 0 ? (fib.level === 0 ? p1.x : null) : timeToXCoord(d.points[0].time + fib.level * dt, chart, candles, stepSec);
      if (lx !== null && Number.isFinite(lx) && lx >= -50 && lx <= width + 50) {
        best = Math.min(best, Math.abs(x - lx));
      }
    }
    return best <= fineTol ? best : null;
  }

  if (d.tool === 'fib_speed_fan') {
    const rx = Math.min(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(4, Math.abs(p2.x - p1.x));
    const rh = Math.max(4, Math.abs(p2.y - p1.y));
    if (pointInRect(x, y, rx, ry, rw, rh)) return 3;
    const dLine = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    return dLine <= lineTol ? dLine : null;
  }

  if (d.tool === 'fib_trend_time') {
    const p3 = coords[2];
    let best = Math.min(
      distToSegment(x, y, p1.x, p1.y, p2.x, p2.y),
      distToSegment(x, y, p2.x, p2.y, p3.x, p3.y)
    );
    if (best <= lineTol) return best;
    const dt = d.points[1].time - d.points[0].time;
    const levels = getActiveLevels(d);
    for (const fib of levels) {
      const lx =
        dt === 0 ? (fib.level === 0 ? p3.x : null) : timeToXCoord(d.points[2].time + fib.level * dt, chart, candles, stepSec);
      if (lx !== null && Number.isFinite(lx) && lx >= -50 && lx <= width + 50) {
        best = Math.min(best, Math.abs(x - lx));
      }
    }
    return best <= fineTol ? best : null;
  }

  if (d.tool === 'fib_circles') {
    const dLine = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    if (dLine <= wideTol) return dLine;
    const baseR = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const ringDist = Math.abs(Math.hypot(x - p1.x, y - p1.y) - Math.min(baseR, 300));
    return ringDist <= lineTol ? ringDist : null;
  }

  if (d.tool === 'fib_spiral') {
    let best = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    if (best <= wideTol) return best;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const r0 = Math.max(4, Math.hypot(dx, dy));
    const theta0 = Math.atan2(dy, dx);
    const dir = d.reverse ? -1 : 1;
    const maxR = Math.max(width, height) * 2.5;
    let prev: XY | null = null;
    for (let t = -2.5 * Math.PI; t <= 3.5 * Math.PI; t += 0.06) {
      const r = r0 * Math.pow(PHI, (2 * t) / Math.PI);
      if (!Number.isFinite(r) || r > maxR) break;
      const angle = theta0 + dir * t;
      const cur = { x: p1.x + r * Math.cos(angle), y: p1.y + r * Math.sin(angle) };
      if (prev) {
        best = Math.min(best, distToSegment(x, y, prev.x, prev.y, cur.x, cur.y));
        if (best <= wideTol) return best;
      }
      prev = cur;
    }
    return best <= wideTol ? best : null;
  }

  if (d.tool === 'fib_arcs') {
    let best = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    if (best <= wideTol) return best;
    const center = d.reverse ? p1 : p2;
    const target = d.reverse ? p2 : p1;
    const baseR = Math.hypot(target.x - center.x, target.y - center.y);
    const theta = Math.atan2(target.y - center.y, target.x - center.x);
    const ptAngle = Math.atan2(y - center.y, x - center.x);
    if (Math.abs(normalizeAngle(ptAngle - theta)) <= Math.PI / 2 + 0.1 && baseR >= 1) {
      const ptDist = Math.hypot(x - center.x, y - center.y);
      const levels = getActiveLevels(d);
      for (const fib of levels) {
        const r = fib.level * baseR;
        if (r > Math.max(width, height) * 3) continue;
        best = Math.min(best, Math.abs(ptDist - r));
      }
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'fib_wedge' || d.tool === 'pitchfan') {
    const p3 = coords[2];
    if (pointInTriangle(x, y, p1, p2, p3)) return 3;
    const edgeDist = Math.min(
      distToSegment(x, y, p1.x, p1.y, p2.x, p2.y),
      distToSegment(x, y, p1.x, p1.y, p3.x, p3.y),
      distToSegment(x, y, p2.x, p2.y, p3.x, p3.y)
    );
    return edgeDist <= lineTol ? edgeDist : null;
  }

  if (d.tool === 'gann_box' || d.tool === 'gann_square') {
    const rx = Math.min(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(4, Math.abs(p2.x - p1.x));
    const rh = Math.max(4, Math.abs(p2.y - p1.y));
    return pointInRect(x, y, rx, ry, rw, rh) ? 3 : null;
  }

  if (d.tool === 'gann_square_fixed') {
    const sx = p2.x >= p1.x ? 1 : -1;
    const sy = p2.y >= p1.y ? 1 : -1;
    const side = Math.max(20, Math.max(Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y)));
    const q2x = p1.x + sx * side;
    const q2y = p1.y + sy * side;
    const left = Math.min(p1.x, q2x);
    const top = Math.min(p1.y, q2y);
    return pointInRect(x, y, left, top, side, side) ? 3 : null;
  }

  if (d.tool === 'gann_fan') {
    let best = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
    if (best <= wideTol) return best;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    if (Math.hypot(dx, dy) >= 1) {
      const levels = getActiveLevels(d);
      for (const fib of levels) {
        const far = extendRayFromOrigin(p1.x, p1.y, dx, dy * fib.level, width, height);
        best = Math.min(best, distToSegment(x, y, p1.x, p1.y, far.x, far.y));
      }
    }
    return best <= fineTol ? best : null;
  }

  if (isChartPatternTool(d.tool) || isElliottWaveTool(d.tool)) {
    let best = Infinity;
    for (let i = 0; i < coords.length - 1; i++) {
      best = Math.min(
        best,
        distToSegment(x, y, coords[i].x, coords[i].y, coords[i + 1].x, coords[i + 1].y)
      );
    }
    if (d.tool === 'xabcd_pattern' || d.tool === 'cypher_pattern') {
      if (coords.length >= 3 && pointInTriangle(x, y, coords[0], coords[1], coords[2])) return 2;
      if (coords.length >= 5 && pointInTriangle(x, y, coords[2], coords[3], coords[4])) return 2;
    } else if (d.tool === 'head_and_shoulders') {
      if (coords.length >= 3 && pointInTriangle(x, y, coords[0], coords[1], coords[2])) return 2;
      if (coords.length >= 5) {
        if (pointInTriangle(x, y, coords[2], coords[3], coords[4])) return 2;
        const n1 = coords[2];
        const n2 = coords[4];
        const dx = n2.x - n1.x;
        const dy = n2.y - n1.y;
        const xLeft = d.extendLeft ? 0 : Math.min(coords[0].x, coords[coords.length - 1].x) - 24;
        const xRight = d.extendRight ? width : Math.max(coords[0].x, coords[coords.length - 1].x) + 24;
        const slope = Math.abs(dx) > 0.5 ? dy / dx : 0;
        const yLeft = n1.y + slope * (xLeft - n1.x);
        const yRight = n1.y + slope * (xRight - n1.x);
        best = Math.min(best, distToSegment(x, y, xLeft, yLeft, xRight, yRight));
      }
      if (coords.length >= 7 && pointInTriangle(x, y, coords[4], coords[5], coords[6])) return 2;
    } else if (d.tool === 'triangle_pattern') {
      if (coords.length >= 4) {
        const geom = computeTrianglePatternGeometry(
          coords[0],
          coords[1],
          coords[2],
          coords[3],
          width
        );
        if (geom.fillPolygons.some((poly) => pointInPolygon(x, y, poly))) return 2;
        best = Math.min(
          best,
          distToSegment(
            x,
            y,
            geom.upperLine[0].x,
            geom.upperLine[0].y,
            geom.upperLine[1].x,
            geom.upperLine[1].y
          ),
          distToSegment(
            x,
            y,
            geom.lowerLine[0].x,
            geom.lowerLine[0].y,
            geom.lowerLine[1].x,
            geom.lowerLine[1].y
          )
        );
      } else if (coords.length >= 3) {
        if (pointInTriangle(x, y, coords[0], coords[1], coords[2])) return 2;
        best = Math.min(best, distToSegment(x, y, coords[0].x, coords[0].y, coords[2].x, coords[2].y));
      }
    } else if (d.tool === 'three_drives_pattern') {
      if (coords.length >= 3 && pointInTriangle(x, y, coords[0], coords[1], coords[2])) return 2;
      if (coords.length >= 5 && pointInTriangle(x, y, coords[2], coords[3], coords[4])) return 2;
      if (coords.length >= 7 && pointInTriangle(x, y, coords[4], coords[5], coords[6])) return 2;
    } else if (d.tool === 'elliott_triangle') {
      if (coords.length >= 4) {
        const upperEnd = coords.length >= 6 ? coords[5] : coords[3];
        best = Math.min(best, distToSegment(x, y, coords[1].x, coords[1].y, upperEnd.x, upperEnd.y));
      }
      if (coords.length >= 5) {
        best = Math.min(best, distToSegment(x, y, coords[2].x, coords[2].y, coords[4].x, coords[4].y));
      }
    }
    return best <= lineTol ? best : null;
  }

  if (d.tool === 'cyclic_lines') {
    const dx = Math.abs(p2.x - p1.x);
    if (dx < 4) {
      const dist = Math.min(Math.abs(x - p1.x), Math.abs(x - p2.x));
      return dist <= lineTol ? dist : null;
    }
    const kNear = Math.round((x - p1.x) / dx);
    const dist = Math.abs(x - (p1.x + kNear * dx));
    return dist <= lineTol ? dist : null;
  }

  if (d.tool === 'time_cycles') {
    const x0 = Math.min(p1.x, p2.x);
    const dx = Math.abs(p2.x - p1.x);
    if (dx < 4) {
      if (y < height - 24) return null;
      const dist = Math.min(Math.abs(x - p1.x), Math.abs(x - p2.x));
      return dist <= lineTol ? dist : null;
    }
    const rx = dx / 2;
    const ry = Math.min(dx / 2, height * 0.45);
    if (y > height + lineTol || y < height - ry - lineTol) return null;
    const k = Math.floor((x - x0) / dx);
    const cx = x0 + k * dx + rx;
    const nx = (x - cx) / rx;
    const ny = (height - y) / ry;
    if (ny < -0.08) return null;
    const r = Math.hypot(nx, ny);
    const edgeDist = Math.abs(r - 1) * Math.min(rx, ry);
    if (edgeDist <= lineTol) return edgeDist;
    if (d.showBackground !== false && r <= 1 && ny >= 0) return 3;
    return null;
  }

  if (d.tool === 'sine_line') {
    const halfPeriod = p2.x - p1.x;
    if (Math.abs(halfPeriod) < 4) {
      const dist = distToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
      return dist <= lineTol ? dist : null;
    }
    const yMid = (p1.y + p2.y) / 2;
    const amp = (p1.y - p2.y) / 2;
    const evalY = (px: number) => yMid + amp * Math.cos((Math.PI * (px - p1.x)) / halfPeriod);
    let best = Infinity;
    const sampleStart = x - 6;
    const sampleEnd = x + 6;
    let prev: XY = { x: sampleStart, y: evalY(sampleStart) };
    for (let sx = sampleStart + 2; sx <= sampleEnd; sx += 2) {
      const cur: XY = { x: sx, y: evalY(sx) };
      best = Math.min(best, distToSegment(x, y, prev.x, prev.y, cur.x, cur.y));
      prev = cur;
    }
    return best <= wideTol ? best : null;
  }

  return null;
}

export function hitTestDrawings(
  x: number,
  y: number,
  params: {
    drawings: DrawingObject[];
    selectedDrawingId: string | null;
    chart: IChartApi;
    series: ISeriesApi<SeriesType>;
    candles: Candle[];
    stepSec: number;
    width: number;
    height: number;
    hitRadius?: number;
    handleRadius?: number;
  }
): DrawingHitResult | null {
  const {
    drawings,
    selectedDrawingId,
    chart,
    series,
    candles,
    stepSec,
    width,
    height,
    hitRadius = 8,
    handleRadius = 8,
  } = params;
  if (candles.length === 0) return null;

  // 1. Check anchor handles of the currently selected drawing first
  if (selectedDrawingId) {
    const selected = drawings.find((d) => d.id === selectedDrawingId);
    if (selected) {
      const coords = selected.points
        .map((pt) => pointToXY(pt, chart, series, candles, stepSec, !isFreehandTool(selected.tool)))
        .filter((c): c is XY => c !== null);
      const vpMidY =
        selected.tool === 'volume_profile'
          ? getVolumeProfileMidY(selected, series, candles)
          : undefined;
      const handles = getHandlePositions(selected, coords, width, height, vpMidY);
      let bestHandle: { handle: HandlePos; dist: number } | null = null;
      for (const h of handles) {
        const dist = Math.hypot(x - h.x, y - h.y);
        if (dist <= handleRadius && (!bestHandle || dist < bestHandle.dist)) {
          bestHandle = { handle: h, dist };
        }
      }
      if (bestHandle) {
        return {
          drawing: selected,
          handleIdx: bestHandle.handle.idx,
          cursor: bestHandle.handle.cursor,
          distance: bestHandle.dist,
        };
      }
    }
  }

  // 1b. Check visible handles of hovered position/rectangle drawings even before selection
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    if (d.id === selectedDrawingId) continue;
    if (d.tool !== 'long_position' && d.tool !== 'short_position' && d.tool !== 'rectangle') continue;
    const coords = d.points
      .map((pt) => pointToXY(pt, chart, series, candles, stepSec, !isFreehandTool(d.tool)))
      .filter((c): c is XY => c !== null);
    const handles = getHandlePositions(d, coords, width, height);
    let bestHandle: { handle: HandlePos; dist: number } | null = null;
    for (const h of handles) {
      const dist = Math.hypot(x - h.x, y - h.y);
      if (dist <= handleRadius && (!bestHandle || dist < bestHandle.dist)) {
        bestHandle = { handle: h, dist };
      }
    }
    if (bestHandle) {
      return {
        drawing: d,
        handleIdx: bestHandle.handle.idx,
        cursor: bestHandle.handle.cursor,
        distance: bestHandle.dist,
      };
    }
  }

  // 2. Check drawing bodies from top-most to bottom-most
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    const coords = d.points
      .map((pt) => pointToXY(pt, chart, series, candles, stepSec, !isFreehandTool(d.tool)))
      .filter((c): c is XY => c !== null);
    const dist = getDrawingBodyHitDistance(
      x,
      y,
      d,
      coords,
      chart,
      series,
      candles,
      stepSec,
      width,
      height,
      hitRadius
    );
    if (dist !== null) {
      return {
        drawing: d,
        handleIdx: 'body',
        cursor: d.linkedPositionId ? 'pointer' : 'move',
        distance: dist,
      };
    }
  }

  return null;
}

export type PositionTradeStatus =
  | 'pending'
  | 'open'
  | 'closed_tp'
  | 'closed_sl'
  | 'closed_end';

export interface PositionTradeState {
  status: PositionTradeStatus;
  startIdx: number;
  fillIdx: number;
  fillTime: number | null;
  fillPrice: number;
  exitTime: number | null;
  exitPrice: number | null;
  pnl: number;
  pnlPct: number;
}

function containsPrice(a: number, b: number, target: number): boolean {
  return (a <= target && target <= b) || (b <= target && target <= a);
}

export function simulatePositionTrade(
  d: DrawingObject,
  candles: Candle[],
  stepSec: number
): PositionTradeState {
  const entryPrice = d.points[0]?.price ?? 0;
  const pending: PositionTradeState = {
    status: 'pending',
    startIdx: -1,
    fillIdx: -1,
    fillTime: null,
    fillPrice: entryPrice,
    exitTime: null,
    exitPrice: null,
    pnl: 0,
    pnlPct: 0,
  };

  const n = candles.length;
  if (d.points.length < 3 || n === 0) return pending;

  const tpPrice = d.points[1].price;
  const slPrice = d.points[2].price;
  const isLong = d.tool === 'long_position';
  const tStart = Math.min(d.points[0].time, d.points[1].time);
  const tEnd = Math.max(d.points[0].time, d.points[1].time);
  const last = candles[n - 1];
  const touchesLive = Boolean(d.linkedPositionId) || tEnd + stepSec * 0.5 >= last.time;
  const cacheKey = `${d.id}:${d.tool}:${d.linkedPositionId ?? ''}:${tStart}:${tEnd}:${entryPrice}:${tpPrice}:${slPrice}:${stepSec}`;

  let inner = posTradeCacheByCandles.get(candles);
  if (inner) {
    const cached = inner.get(cacheKey);
    if (
      cached &&
      cached.len === n &&
      (!touchesLive ||
        (cached.lastTime === last.time &&
          cached.lastHigh === last.high &&
          cached.lastLow === last.low &&
          cached.lastClose === last.close))
    ) {
      return cached.result;
    }
  } else {
    inner = new Map();
    posTradeCacheByCandles.set(candles, inner);
  }

  const saveAndReturn = (result: PositionTradeState): PositionTradeState => {
    if (inner!.size >= MAX_GEOM_CACHE_ENTRIES) inner!.clear();
    inner!.set(cacheKey, {
      len: n,
      lastTime: last.time,
      lastHigh: last.high,
      lastLow: last.low,
      lastClose: last.close,
      result,
    });
    return result;
  };

  if (d.linkedPositionId) {
    const rawStartIdx = findFirstCandleAtOrAfter(candles, tStart - stepSec * 0.5);
    const startIdx = Math.max(0, Math.min(n - 1, rawStartIdx));
    const exitPrice = last.close;
    const pnl = isLong ? exitPrice - entryPrice : entryPrice - exitPrice;
    const pnlPct = entryPrice !== 0 ? (pnl / entryPrice) * 100 : 0;
    return saveAndReturn({
      status: 'open',
      startIdx,
      fillIdx: startIdx,
      fillTime: candles[startIdx]?.time ?? d.points[0].time,
      fillPrice: entryPrice,
      exitTime: last.time,
      exitPrice,
      pnl,
      pnlPct,
    });
  }

  const startIdx = findFirstCandleAtOrAfter(candles, tStart - stepSec * 0.5);
  const endIdx = findLastCandleAtOrBefore(candles, tEnd + stepSec * 0.5);
  if (startIdx >= n || endIdx < startIdx) return saveAndReturn(pending);

  const hasTp = Math.abs(tpPrice - entryPrice) > 1e-12;
  const hasSl = Math.abs(slPrice - entryPrice) > 1e-12;
  let filled = false;
  let fillIdx = -1;
  let fillTime: number | null = null;

  const testSeg = (a: number, b: number, barIdx: number, barTime: number): PositionTradeState | null => {
    let segStart = a;
    if (!filled) {
      if (containsPrice(a, b, entryPrice)) {
        filled = true;
        fillIdx = barIdx;
        fillTime = barTime;
        segStart = entryPrice;
      } else {
        return null;
      }
    }
    const hitTp = hasTp && containsPrice(segStart, b, tpPrice);
    const hitSl = hasSl && containsPrice(segStart, b, slPrice);
    if (hitTp || hitSl) {
      const winnerIsTp =
        hitTp && hitSl
          ? Math.abs(tpPrice - segStart) < Math.abs(slPrice - segStart)
          : hitTp;
      const exitPrice = winnerIsTp ? tpPrice : slPrice;
      const pnl = isLong ? exitPrice - entryPrice : entryPrice - exitPrice;
      const pnlPct = entryPrice !== 0 ? (pnl / entryPrice) * 100 : 0;
      return {
        status: winnerIsTp ? 'closed_tp' : 'closed_sl',
        startIdx,
        fillIdx,
        fillTime,
        fillPrice: entryPrice,
        exitTime: barTime,
        exitPrice,
        pnl,
        pnlPct,
      };
    }
    return null;
  };

  for (let i = startIdx; i <= endIdx; i++) {
    const c = candles[i];
    const t = c.time;
    if (i > startIdx) {
      const hit = testSeg(candles[i - 1].close, c.open, i, t);
      if (hit) return saveAndReturn(hit);
    }
    if (c.close >= c.open) {
      let hit = testSeg(c.open, c.low, i, t);
      if (hit) return saveAndReturn(hit);
      hit = testSeg(c.low, c.high, i, t);
      if (hit) return saveAndReturn(hit);
      hit = testSeg(c.high, c.close, i, t);
      if (hit) return saveAndReturn(hit);
    } else {
      let hit = testSeg(c.open, c.high, i, t);
      if (hit) return saveAndReturn(hit);
      hit = testSeg(c.high, c.low, i, t);
      if (hit) return saveAndReturn(hit);
      hit = testSeg(c.low, c.close, i, t);
      if (hit) return saveAndReturn(hit);
    }
  }

  if (!filled) return saveAndReturn(pending);

  const exitCandle = candles[endIdx];
  const exitPrice = exitCandle.close;
  const pnl = isLong ? exitPrice - entryPrice : entryPrice - exitPrice;
  const pnlPct = entryPrice !== 0 ? (pnl / entryPrice) * 100 : 0;
  const isLiveOpen = endIdx === n - 1;
  return saveAndReturn({
    status: isLiveOpen ? 'open' : 'closed_end',
    startIdx,
    fillIdx,
    fillTime,
    fillPrice: entryPrice,
    exitTime: exitCandle.time,
    exitPrice,
    pnl,
    pnlPct,
  });
}

export interface AlertBadgeLayout {
  alert: PriceAlert;
  drawing: DrawingObject;
  x: number;
  y: number;
  color: string;
  radius: number;
}

export function computeDrawingAlertBadges(params: {
  drawings: DrawingObject[];
  alerts: PriceAlert[];
  chart: IChartApi;
  series: ISeriesApi<SeriesType>;
  candles: Candle[];
  stepSec: number;
  width: number;
  height: number;
}): AlertBadgeLayout[] {
  const { drawings, alerts, chart, series, candles, stepSec, width, height } = params;
  if (drawings.length === 0 || alerts.length === 0 || candles.length === 0) return [];
  if (width <= 0 || height <= 0) return [];

  const byDrawing = new Map<string, PriceAlert[]>();
  for (const a of alerts) {
    if (!a.active || !a.sourceDrawingId || isIndicatorOrStrategyAlert(a)) continue;
    const list = byDrawing.get(a.sourceDrawingId);
    if (list) list.push(a);
    else byDrawing.set(a.sourceDrawingId, [a]);
  }
  if (byDrawing.size === 0) return [];

  const badges: AlertBadgeLayout[] = [];
  const radius = 7;

  for (const d of drawings) {
    const linked = byDrawing.get(d.id);
    if (!linked || linked.length === 0) continue;
    const coords = d.points
      .map((pt) => pointToXY(pt, chart, series, candles, stepSec, !isFreehandTool(d.tool)))
      .filter((c): c is XY => c !== null);
    if (coords.length === 0) continue;

    let baseX: number;
    let baseY: number;

    if (d.tool === 'hray') {
      const p = coords[0];
      if (p.x > width + 10 || p.y < -20 || p.y > height + 20) continue;
      baseX = Math.max(18, Math.min(width - 18, p.x - 10));
      baseY = p.y + 15 <= height - 12 ? p.y + 15 : Math.max(14, p.y - 15);
    } else if (d.tool === 'hline' || d.tool === 'crossline') {
      const p = coords[0];
      if (p.y < -20 || p.y > height + 20) continue;
      baseX = Math.max(18, Math.min(width - 18, p.x));
      baseY = p.y + 15 <= height - 12 ? p.y + 15 : Math.max(14, p.y - 15);
    } else if (
      (d.tool === 'trendline' ||
        d.tool === 'ray' ||
        d.tool === 'extended' ||
        d.tool === 'infoline' ||
        d.tool === 'trendangle') &&
      coords.length >= 2
    ) {
      const p1 = coords[0];
      const p2 = coords[1];
      const p1Inside = p1.x >= 18 && p1.x <= width - 18 && p1.y >= 14 && p1.y <= height - 14;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      if (
        !p1Inside &&
        (p1.y < -40 || p1.y > height + 40) &&
        (p2.y < -40 || p2.y > height + 40) &&
        (midY < -40 || midY > height + 40)
      ) {
        continue;
      }
      const anchorX = p1Inside ? p1.x : midX;
      const anchorY = p1Inside ? p1.y : midY;
      baseX = Math.max(18, Math.min(width - 18, anchorX));
      baseY = anchorY + 15 <= height - 12 ? anchorY + 15 : Math.max(14, anchorY - 15);
    } else {
      const p = coords[0];
      if (p.x < -30 || p.x > width + 30 || p.y < -30 || p.y > height + 30) continue;
      baseX = Math.max(18, Math.min(width - 18, p.x));
      baseY = p.y + 15 <= height - 12 ? p.y + 15 : Math.max(14, p.y - 15);
    }

    for (let idx = 0; idx < linked.length; idx++) {
      badges.push({
        alert: linked[idx],
        drawing: d,
        x: Math.min(width - 14, baseX + idx * 18),
        y: baseY,
        color: d.color,
        radius,
      });
    }
  }

  return badges;
}

export function hitTestAlertBadges(
  x: number,
  y: number,
  badges: AlertBadgeLayout[],
  extraRadius = 4
): AlertBadgeLayout | null {
  let best: { badge: AlertBadgeLayout; dist: number } | null = null;
  for (let i = badges.length - 1; i >= 0; i--) {
    const badge = badges[i];
    const dist = Math.hypot(x - badge.x, y - badge.y);
    if (dist <= badge.radius + extraRadius && (!best || dist < best.dist)) {
      best = { badge, dist };
    }
  }
  return best ? best.badge : null;
}
