import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { PineFillOutput } from '../../utils/pineEngine';

export type IndicatorPrimitiveFill =
  | PineFillOutput
  | { kind: 'bgcolor'; bars: { time: number; color: string }[]; title?: string };

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

type PreparedFill =
  | { kind: 'bgcolor'; bars: { time: number; color: string }[]; title?: string }
  | { kind: 'hline'; price1: number; price2: number; color: string; title?: string }
  | {
      kind: 'plot';
      times: Float64Array;
      v1: Float64Array;
      v2: Float64Array;
      color: string;
      title?: string;
    }
  | {
      kind: 'gradient';
      times: Float64Array;
      v1: Float64Array;
      v2: Float64Array;
      topValue: number;
      bottomValue: number;
      topColor: string;
      bottomColor: string;
      title?: string;
    };

function isAscendingTime(arr: { time: number }[]): boolean {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].time < arr[i - 1].time) return false;
  }
  return true;
}

function alignSeries(
  data1: { time: number; value: number }[],
  data2: { time: number; value: number }[]
): { times: Float64Array; v1: Float64Array; v2: Float64Array } {
  const n1 = data1.length;
  const n2 = data2.length;
  if (n1 === 0 || n2 === 0) {
    return {
      times: new Float64Array(0),
      v1: new Float64Array(0),
      v2: new Float64Array(0),
    };
  }

  // Fast O(N) monotonic two-pointer merge when both series are ascending
  if (isAscendingTime(data1) && isAscendingTime(data2)) {
    const maxLen = Math.min(n1, n2);
    const times = new Float64Array(maxLen);
    const v1 = new Float64Array(maxLen);
    const v2 = new Float64Array(maxLen);
    let i = 0;
    let j = 0;
    let out = 0;
    while (i < n1 && j < n2) {
      const t1 = data1[i].time;
      const t2 = data2[j].time;
      if (t1 === t2) {
        times[out] = t1;
        v1[out] = data1[i].value;
        v2[out] = data2[j].value;
        out++;
        i++;
        j++;
      } else if (t1 < t2) {
        i++;
      } else {
        j++;
      }
    }
    if (out === maxLen) return { times, v1, v2 };
    return {
      times: times.subarray(0, out),
      v1: v1.subarray(0, out),
      v2: v2.subarray(0, out),
    };
  }

  // Fallback for unsorted inputs
  const d2Map = new Map<number, number>();
  for (let i = 0; i < n2; i++) {
    d2Map.set(data2[i].time, data2[i].value);
  }
  const aligned: { time: number; v1: number; v2: number }[] = [];
  for (let i = 0; i < n1; i++) {
    const p1 = data1[i];
    const val2 = d2Map.get(p1.time);
    if (val2 === undefined) continue;
    aligned.push({ time: p1.time, v1: p1.value, v2: val2 });
  }
  aligned.sort((a, b) => a.time - b.time);
  const len = aligned.length;
  const times = new Float64Array(len);
  const v1 = new Float64Array(len);
  const v2 = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    times[i] = aligned[i].time;
    v1[i] = aligned[i].v1;
    v2[i] = aligned[i].v2;
  }
  return { times, v1, v2 };
}

function prepareFills(fills: IndicatorPrimitiveFill[]): PreparedFill[] {
  return fills.map((fill) => {
    if (fill.kind === 'bgcolor') {
      return {
        kind: 'bgcolor',
        bars: isAscendingTime(fill.bars) ? fill.bars : [...fill.bars].sort((a, b) => a.time - b.time),
        title: fill.title,
      };
    }
    if (fill.kind === 'hline') {
      return fill;
    }
    const { times, v1, v2 } = alignSeries(fill.data1, fill.data2);
    if (fill.kind === 'plot') {
      return { kind: 'plot', times, v1, v2, color: fill.color, title: fill.title };
    }
    return {
      kind: 'gradient',
      times,
      v1,
      v2,
      topValue: fill.topValue,
      bottomValue: fill.bottomValue,
      topColor: fill.topColor,
      bottomColor: fill.bottomColor,
      title: fill.title,
    };
  });
}

function findTimeBounds<T extends { time: number }>(
  arr: T[],
  visFrom: number | null,
  visTo: number | null,
  pad: number
): [number, number] {
  const n = arr.length;
  if (n === 0) return [0, -1];
  if (visFrom === null || visTo === null) return [0, n - 1];
  let lo = 0;
  let hi = n - 1;
  let first = n;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].time >= visFrom) {
      first = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  if (first >= n) return [0, -1];
  lo = first;
  hi = n - 1;
  let last = first - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].time <= visTo) {
      last = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (last < first) return [0, -1];
  return [Math.max(0, first - pad), Math.min(n - 1, last + pad)];
}

function findTimeBoundsTyped(
  times: Float64Array,
  visFrom: number | null,
  visTo: number | null,
  pad: number
): [number, number] {
  const n = times.length;
  if (n === 0) return [0, -1];
  if (visFrom === null || visTo === null) return [0, n - 1];
  let lo = 0;
  let hi = n - 1;
  let first = n;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] >= visFrom) {
      first = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  if (first >= n) return [0, -1];
  lo = first;
  hi = n - 1;
  let last = first - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= visTo) {
      last = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (last < first) return [0, -1];
  return [Math.max(0, first - pad), Math.min(n - 1, last + pad)];
}

export class IndicatorFillsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private fills: PreparedFill[] = [];
  private bufX = new Float64Array(256);
  private bufY1 = new Float64Array(256);
  private bufY2 = new Float64Array(256);
  private xCache = new Map<number, number | null>();
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly paneView: IPrimitivePaneView;
  private readonly paneViewsArray: readonly IPrimitivePaneView[];

  constructor(fills: IndicatorPrimitiveFill[] = []) {
    this.fills = prepareFills(fills);
    this.renderer = {
      draw: (target: CanvasRenderTarget) => this.draw(target),
    };
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'bottom',
      renderer: () => this.renderer,
    };
    this.paneViewsArray = [this.paneView];
  }

  private ensureCapacity(n: number): void {
    if (this.bufX.length >= n) return;
    let cap = this.bufX.length;
    while (cap < n) cap *= 2;
    this.bufX = new Float64Array(cap);
    this.bufY1 = new Float64Array(cap);
    this.bufY2 = new Float64Array(cap);
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series as ISeriesApi<SeriesType>;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  updateFills(fills: IndicatorPrimitiveFill[]): void {
    this.fills = prepareFills(fills);
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsArray;
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series || this.fills.length === 0) return;
    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();
    const fills = this.fills;
    const useXCache = fills.length > 1;
    const xCache = this.xCache;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const w = mediaSize.width;
      const h = mediaSize.height;
      if (w <= 0 || h <= 0) return;

      const visRange = timeScale.getVisibleRange();
      const visFrom =
        visRange && typeof visRange.from === 'number' && Number.isFinite(visRange.from)
          ? visRange.from
          : null;
      const visTo =
        visRange && typeof visRange.to === 'number' && Number.isFinite(visRange.to)
          ? visRange.to
          : null;

      const c0 = timeScale.logicalToCoordinate(0 as Logical);
      const c1 = timeScale.logicalToCoordinate(1 as Logical);
      const barSpacing =
        c0 !== null && c1 !== null && Math.abs(Number(c1) - Number(c0)) > 0
          ? Math.abs(Number(c1) - Number(c0))
          : Number(timeScale.options().barSpacing) || 7;
      const halfBar = barSpacing / 2;
      const maxGap = barSpacing * 1.5;
      const stride = barSpacing < 1 ? Math.max(1, Math.floor(1 / barSpacing)) : 1;

      if (useXCache) xCache.clear();

      const timeToX = (t: number): number | null => {
        if (useXCache) {
          const cached = xCache.get(t);
          if (cached !== undefined) return cached;
        }
        const xRaw = timeScale.timeToCoordinate(t as Time);
        const val = xRaw !== null && Number.isFinite(Number(xRaw)) ? Number(xRaw) : null;
        if (useXCache) xCache.set(t, val);
        return val;
      };

      for (let fi = 0; fi < fills.length; fi++) {
        const fill = fills[fi];
        if (fill.kind === 'bgcolor') {
          if (fill.bars.length === 0) continue;
          const [bStart, bEnd] = findTimeBounds(fill.bars, visFrom, visTo, 2);
          if (bEnd < bStart) continue;

          ctx.save();
          let hasSpan = false;
          let spanStart = 0;
          let spanEnd = 0;
          let spanColor = '';

          for (let i = bStart; i <= bEnd; i++) {
            const b = fill.bars[i];
            const x = timeToX(b.time);
            if (x === null || x + halfBar < 0 || x - halfBar > w) continue;
            if (!hasSpan) {
              hasSpan = true;
              spanStart = x;
              spanEnd = x;
              spanColor = b.color;
            } else if (b.color === spanColor && Math.abs(x - spanEnd) <= maxGap) {
              spanEnd = x;
            } else {
              const left = Math.max(0, Math.floor(spanStart - halfBar));
              const right = Math.min(w, Math.ceil(spanEnd + halfBar));
              const spanW = right - left;
              if (spanW > 0) {
                ctx.fillStyle = spanColor;
                ctx.fillRect(left, 0, spanW, h);
              }
              spanStart = x;
              spanEnd = x;
              spanColor = b.color;
            }
          }
          if (hasSpan) {
            const left = Math.max(0, Math.floor(spanStart - halfBar));
            const right = Math.min(w, Math.ceil(spanEnd + halfBar));
            const spanW = right - left;
            if (spanW > 0) {
              ctx.fillStyle = spanColor;
              ctx.fillRect(left, 0, spanW, h);
            }
          }
          ctx.restore();
          continue;
        }

        if (fill.kind === 'hline') {
          const y1Raw = series.priceToCoordinate(fill.price1);
          const y2Raw = series.priceToCoordinate(fill.price2);
          if (y1Raw === null || y2Raw === null) continue;
          const y1 = Number(y1Raw);
          const y2 = Number(y2Raw);
          if (!Number.isFinite(y1) || !Number.isFinite(y2)) continue;
          const top = Math.min(y1, y2);
          const height = Math.abs(y2 - y1);
          if (height <= 0.1) continue;
          ctx.save();
          ctx.fillStyle = fill.color;
          ctx.fillRect(0, top, w, height);
          ctx.restore();
          continue;
        }

        // Build aligned coordinate buffers for plot & gradient fills within visible viewport
        const [fStart, fEnd] = findTimeBoundsTyped(fill.times, visFrom, visTo, 1);
        if (fEnd < fStart) continue;

        const maxPts = Math.ceil((fEnd - fStart + 1) / stride) + 2;
        this.ensureCapacity(maxPts);
        const bufX = this.bufX;
        const bufY1 = this.bufY1;
        const bufY2 = this.bufY2;
        let count = 0;

        for (let i = fStart; ; i += stride) {
          if (i > fEnd) i = fEnd;
          const x = timeToX(fill.times[i]);
          if (x !== null) {
            const y1Raw = series.priceToCoordinate(fill.v1[i]);
            const y2Raw = series.priceToCoordinate(fill.v2[i]);
            if (y1Raw !== null && y2Raw !== null) {
              const y1 = Number(y1Raw);
              const y2 = Number(y2Raw);
              if (Number.isFinite(y1) && Number.isFinite(y2)) {
                bufX[count] = x;
                bufY1[count] = y1;
                bufY2[count] = y2;
                count++;
              }
            }
          }
          if (i === fEnd) break;
        }

        if (count < 2) continue;

        if (fill.kind === 'plot') {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(bufX[0], bufY1[0]);
          for (let i = 1; i < count; i++) ctx.lineTo(bufX[i], bufY1[i]);
          for (let i = count - 1; i >= 0; i--) ctx.lineTo(bufX[i], bufY2[i]);
          ctx.closePath();
          ctx.fillStyle = fill.color;
          ctx.fill();
          ctx.restore();
          continue;
        }

        if (fill.kind === 'gradient') {
          const yTopRaw = series.priceToCoordinate(fill.topValue);
          const yBotRaw = series.priceToCoordinate(fill.bottomValue);
          if (yTopRaw === null || yBotRaw === null) continue;
          const yTop = Number(yTopRaw);
          const yBot = Number(yBotRaw);
          if (!Number.isFinite(yTop) || !Number.isFinite(yBot)) continue;
          const rectTop = Math.min(yTop, yBot);
          const rectH = Math.abs(yBot - yTop);
          if (rectH <= 0.5) continue;

          ctx.save();
          ctx.beginPath();
          ctx.rect(0, rectTop, w, rectH);
          ctx.clip();

          ctx.beginPath();
          ctx.moveTo(bufX[0], bufY1[0]);
          for (let i = 1; i < count; i++) ctx.lineTo(bufX[i], bufY1[i]);
          for (let i = count - 1; i >= 0; i--) ctx.lineTo(bufX[i], bufY2[i]);
          ctx.closePath();

          const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
          grad.addColorStop(0, fill.topColor);
          grad.addColorStop(1, fill.bottomColor);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.restore();
        }
      }

      if (useXCache) xCache.clear();
    });
  }
}
