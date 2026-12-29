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
  | { kind: 'plot'; aligned: { time: number; v1: number; v2: number }[]; color: string; title?: string }
  | {
      kind: 'gradient';
      aligned: { time: number; v1: number; v2: number }[];
      topValue: number;
      bottomValue: number;
      topColor: string;
      bottomColor: string;
      title?: string;
    };

function prepareFills(fills: IndicatorPrimitiveFill[]): PreparedFill[] {
  return fills.map((fill) => {
    if (fill.kind === 'bgcolor') {
      let sorted = true;
      for (let i = 1; i < fill.bars.length; i++) {
        if (fill.bars[i].time < fill.bars[i - 1].time) {
          sorted = false;
          break;
        }
      }
      return {
        kind: 'bgcolor',
        bars: sorted ? fill.bars : [...fill.bars].sort((a, b) => a.time - b.time),
        title: fill.title,
      };
    }
    if (fill.kind === 'hline') {
      return fill;
    }
    const d2Map = new Map<number, number>();
    for (let i = 0; i < fill.data2.length; i++) {
      d2Map.set(fill.data2[i].time, fill.data2[i].value);
    }
    const aligned: { time: number; v1: number; v2: number }[] = [];
    for (let i = 0; i < fill.data1.length; i++) {
      const p1 = fill.data1[i];
      const v2 = d2Map.get(p1.time);
      if (v2 === undefined) continue;
      aligned.push({ time: p1.time, v1: p1.value, v2 });
    }
    aligned.sort((a, b) => a.time - b.time);
    if (fill.kind === 'plot') {
      return { kind: 'plot', aligned, color: fill.color, title: fill.title };
    }
    return {
      kind: 'gradient',
      aligned,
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

export class IndicatorFillsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private fills: PreparedFill[] = [];
  private paneView: IPrimitivePaneView;

  constructor(fills: IndicatorPrimitiveFill[] = []) {
    this.fills = prepareFills(fills);
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'bottom',
      renderer: (): IPrimitivePaneRenderer => ({
        draw: (target: CanvasRenderTarget) => this.draw(target),
      }),
    };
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
    return [this.paneView];
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series || this.fills.length === 0) return;
    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();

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

      for (const fill of this.fills) {
        if (fill.kind === 'bgcolor') {
          if (fill.bars.length === 0) continue;
          const [bStart, bEnd] = findTimeBounds(fill.bars, visFrom, visTo, 2);
          if (bEnd < bStart) continue;
          const c0 = timeScale.logicalToCoordinate(0 as Logical);
          const c1 = timeScale.logicalToCoordinate(1 as Logical);
          const barSpacing =
            c0 !== null && c1 !== null && Math.abs(Number(c1) - Number(c0)) > 0
              ? Math.abs(Number(c1) - Number(c0))
              : Number(timeScale.options().barSpacing) || 7;
          const halfBar = barSpacing / 2;
          const maxGap = barSpacing * 1.5;

          const visibleBars: { x: number; color: string }[] = [];
          for (let i = bStart; i <= bEnd; i++) {
            const b = fill.bars[i];
            const xRaw = timeScale.timeToCoordinate(b.time as Time);
            if (xRaw === null) continue;
            const x = Number(xRaw);
            if (!Number.isFinite(x)) continue;
            if (x + halfBar < 0 || x - halfBar > w) continue;
            visibleBars.push({ x, color: b.color });
          }
          if (visibleBars.length === 0) continue;

          ctx.save();
          let spanStart = visibleBars[0].x;
          let spanEnd = visibleBars[0].x;
          let spanColor = visibleBars[0].color;

          const flushSpan = () => {
            const left = Math.max(0, Math.floor(spanStart - halfBar));
            const right = Math.min(w, Math.ceil(spanEnd + halfBar));
            const spanW = right - left;
            if (spanW > 0) {
              ctx.fillStyle = spanColor;
              ctx.fillRect(left, 0, spanW, h);
            }
          };

          for (let i = 1; i < visibleBars.length; i++) {
            const cur = visibleBars[i];
            if (cur.color === spanColor && Math.abs(cur.x - spanEnd) <= maxGap) {
              spanEnd = cur.x;
            } else {
              flushSpan();
              spanStart = cur.x;
              spanEnd = cur.x;
              spanColor = cur.color;
            }
          }
          flushSpan();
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

        // Build aligned coordinate lists for plot & gradient fills within visible viewport
        const [fStart, fEnd] = findTimeBounds(fill.aligned, visFrom, visTo, 1);
        if (fEnd < fStart) continue;

        const coords: { x: number; y1: number; y2: number }[] = [];
        for (let i = fStart; i <= fEnd; i++) {
          const p = fill.aligned[i];
          const xRaw = timeScale.timeToCoordinate(p.time as Time);
          const y1Raw = series.priceToCoordinate(p.v1);
          const y2Raw = series.priceToCoordinate(p.v2);
          if (xRaw === null || y1Raw === null || y2Raw === null) continue;
          const x = Number(xRaw);
          const y1 = Number(y1Raw);
          const y2 = Number(y2Raw);
          if (!Number.isFinite(x) || !Number.isFinite(y1) || !Number.isFinite(y2)) continue;
          coords.push({ x, y1, y2 });
        }

        if (coords.length < 2) continue;

        if (fill.kind === 'plot') {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(coords[0].x, coords[0].y1);
          for (let i = 1; i < coords.length; i++) ctx.lineTo(coords[i].x, coords[i].y1);
          for (let i = coords.length - 1; i >= 0; i--) ctx.lineTo(coords[i].x, coords[i].y2);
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
          ctx.moveTo(coords[0].x, coords[0].y1);
          for (let i = 1; i < coords.length; i++) ctx.lineTo(coords[i].x, coords[i].y1);
          for (let i = coords.length - 1; i >= 0; i--) ctx.lineTo(coords[i].x, coords[i].y2);
          ctx.closePath();

          const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
          grad.addColorStop(0, fill.topColor);
          grad.addColorStop(1, fill.bottomColor);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.restore();
        }
      }
    });
  }
}
