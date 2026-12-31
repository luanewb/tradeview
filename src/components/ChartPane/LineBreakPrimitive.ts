import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export interface LineBreakPoint {
  time: number;
  value: number;
  color?: string;
}

const DASH_SOLID: number[] = [];
const DASH_DASHED: number[] = [6, 4];
const DASH_DOTTED: number[] = [2, 3];

export class LineBreakPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private segments: LineBreakPoint[][];
  private defaultColor: string;
  private lineWidth: number;
  private lineStyle: 'solid' | 'dashed' | 'dotted';
  private stepLine: boolean;
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly paneView: IPrimitivePaneView;
  private readonly paneViewsArray: readonly IPrimitivePaneView[];

  constructor(
    segments: LineBreakPoint[][],
    defaultColor: string,
    lineWidth = 2,
    lineStyle: 'solid' | 'dashed' | 'dotted' = 'solid',
    stepLine = false
  ) {
    this.segments = segments;
    this.defaultColor = defaultColor;
    this.lineWidth = lineWidth;
    this.lineStyle = lineStyle;
    this.stepLine = stepLine;
    this.renderer = {
      draw: (target: CanvasRenderTarget) => this.draw(target),
    };
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'normal',
      renderer: () => this.renderer,
    };
    this.paneViewsArray = [this.paneView];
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

  updateSegments(segments: LineBreakPoint[][]): void {
    this.segments = segments;
    this.requestUpdate?.();
  }

  updateStyle(color: string, lineWidth: number, lineStyle: 'solid' | 'dashed' | 'dotted'): void {
    if (
      this.defaultColor === color &&
      this.lineWidth === lineWidth &&
      this.lineStyle === lineStyle
    ) {
      return;
    }
    this.defaultColor = color;
    this.lineWidth = lineWidth;
    this.lineStyle = lineStyle;
    this.requestUpdate?.();
  }

  patchTail(
    tail: LineBreakPoint[],
    candleIndexByTime: Map<number, number>,
    opts?: { removedLast?: boolean }
  ): boolean {
    if (opts?.removedLast) {
      if (this.segments.length === 0) return true;
      const lastSeg = this.segments[this.segments.length - 1];
      if (lastSeg.length > 0) {
        lastSeg.pop();
        if (lastSeg.length === 0) this.segments.pop();
        this.requestUpdate?.();
      }
      return true;
    }
    if (tail.length === 0) return true;
    let dirty = false;
    for (let i = 0; i < tail.length; i++) {
      const pt = tail[i];
      const lastSeg = this.segments.length > 0 ? this.segments[this.segments.length - 1] : undefined;
      const lastPt = lastSeg && lastSeg.length > 0 ? lastSeg[lastSeg.length - 1] : undefined;
      if (lastPt && lastPt.time === pt.time) {
        if (lastPt.value !== pt.value || lastPt.color !== pt.color) {
          lastPt.value = pt.value;
          lastPt.color = pt.color;
          dirty = true;
        }
      } else if (!lastPt || pt.time > lastPt.time) {
        const prevIdx = lastPt ? candleIndexByTime.get(lastPt.time) : undefined;
        const curIdx = candleIndexByTime.get(pt.time);
        if (lastSeg && prevIdx !== undefined && curIdx !== undefined && curIdx - prevIdx === 1) {
          lastSeg.push({ time: pt.time, value: pt.value, color: pt.color });
        } else {
          this.segments.push([{ time: pt.time, value: pt.value, color: pt.color }]);
        }
        dirty = true;
      } else {
        return false;
      }
    }
    if (dirty) {
      this.requestUpdate?.();
    }
    return true;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsArray;
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series || this.segments.length === 0) return;
    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();
    const segments = this.segments;
    const defaultColor = this.defaultColor;
    const stepLine = this.stepLine;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const w = mediaSize.width;
      const h = mediaSize.height;
      if (w <= 0 || h <= 0) return;

      const barSpacing = Number(timeScale.options().barSpacing) || 7;
      const halfBar = Math.max(2, Math.min(8, barSpacing * 0.38));

      const visRange = timeScale.getVisibleRange();
      const visFrom =
        visRange && typeof visRange.from === 'number' && Number.isFinite(visRange.from)
          ? visRange.from
          : null;
      const visTo =
        visRange && typeof visRange.to === 'number' && Number.isFinite(visRange.to)
          ? visRange.to
          : null;
      const hasVis = visFrom !== null && visTo !== null;

      ctx.save();
      ctx.lineWidth = this.lineWidth;
      ctx.lineCap = this.lineWidth > 2 ? 'round' : 'butt';
      ctx.lineJoin = this.lineWidth > 2 ? 'round' : 'miter';
      ctx.setLineDash(
        this.lineStyle === 'dashed'
          ? DASH_DASHED
          : this.lineStyle === 'dotted'
          ? DASH_DOTTED
          : DASH_SOLID
      );

      let segStart = 0;
      if (hasVis) {
        let lo = 0;
        let hi = segments.length - 1;
        segStart = segments.length;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const s = segments[mid];
          if (s.length > 0 && s[s.length - 1].time >= visFrom) {
            segStart = mid;
            hi = mid - 1;
          } else {
            lo = mid + 1;
          }
        }
      }

      for (let si = segStart; si < segments.length; si++) {
        const seg = segments[si];
        const segLen = seg.length;
        if (segLen === 0) continue;
        if (hasVis && seg[0].time > visTo) break;

        let pStart = 0;
        let pEnd = segLen - 1;
        if (hasVis) {
          let lo = 0;
          let hi = segLen - 1;
          let first = segLen - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (seg[mid].time >= visFrom) {
              first = mid;
              hi = mid - 1;
            } else {
              lo = mid + 1;
            }
          }
          lo = first;
          hi = segLen - 1;
          let last = first;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (seg[mid].time <= visTo) {
              last = mid;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }
          pStart = Math.max(0, first - 1);
          pEnd = Math.min(segLen - 1, last + 1);
        }

        let count = 0;
        let firstX = 0;
        let firstY = 0;
        let firstColor = defaultColor;
        let prevX = 0;
        let prevY = 0;
        let currentColor = defaultColor;

        for (let pi = pStart; pi <= pEnd; pi++) {
          const p = seg[pi];
          const xRaw = timeScale.timeToCoordinate(p.time as Time);
          if (xRaw === null) continue;
          const x = Number(xRaw);
          if (!Number.isFinite(x)) continue;
          const yRaw = series.priceToCoordinate(p.value);
          if (yRaw === null) continue;
          const y = Number(yRaw);
          if (!Number.isFinite(y)) continue;

          const col = p.color || defaultColor;
          if (count === 0) {
            firstX = x;
            firstY = y;
            firstColor = col;
            prevX = x;
            prevY = y;
            count = 1;
          } else {
            if (count === 1) {
              currentColor = firstColor;
              ctx.beginPath();
              ctx.strokeStyle = currentColor;
              ctx.moveTo(firstX, firstY);
            }
            if (col !== currentColor) {
              ctx.stroke();
              currentColor = col;
              ctx.beginPath();
              ctx.strokeStyle = currentColor;
              ctx.moveTo(prevX, prevY);
            }
            if (stepLine) {
              ctx.lineTo(x, prevY);
              ctx.lineTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
            prevX = x;
            prevY = y;
            count++;
          }
        }

        if (count === 1) {
          if (firstX >= -halfBar - 10 && firstX <= w + halfBar + 10) {
            ctx.beginPath();
            ctx.strokeStyle = firstColor;
            ctx.moveTo(firstX - halfBar, firstY);
            ctx.lineTo(firstX + halfBar, firstY);
            ctx.stroke();
          }
        } else if (count >= 2) {
          ctx.stroke();
        }
      }

      ctx.restore();
    });
  }
}
