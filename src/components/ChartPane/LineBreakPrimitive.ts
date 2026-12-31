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

export class LineBreakPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private segments: LineBreakPoint[][];
  private defaultColor: string;
  private lineWidth: number;
  private lineStyle: 'solid' | 'dashed' | 'dotted';
  private stepLine: boolean;
  private paneView: IPrimitivePaneView;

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
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'normal',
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
    return [this.paneView];
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series || this.segments.length === 0) return;
    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();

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
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (this.lineStyle === 'dashed') ctx.setLineDash([6, 4]);
      else if (this.lineStyle === 'dotted') ctx.setLineDash([2, 3]);
      else ctx.setLineDash([]);

      let segStart = 0;
      if (hasVis) {
        let lo = 0;
        let hi = this.segments.length - 1;
        segStart = this.segments.length;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const s = this.segments[mid];
          if (s.length > 0 && s[s.length - 1].time >= visFrom) {
            segStart = mid;
            hi = mid - 1;
          } else {
            lo = mid + 1;
          }
        }
      }

      for (let si = segStart; si < this.segments.length; si++) {
        const seg = this.segments[si];
        if (seg.length === 0) continue;
        if (hasVis && seg[0].time > visTo) break;

        let pStart = 0;
        let pEnd = seg.length - 1;
        if (hasVis) {
          let lo = 0;
          let hi = seg.length - 1;
          let first = seg.length - 1;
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
          hi = seg.length - 1;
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
          pEnd = Math.min(seg.length - 1, last + 1);
        }

        const pts: { x: number; y: number; color: string }[] = [];
        let minX = Infinity;
        let maxX = -Infinity;
        for (let pi = pStart; pi <= pEnd; pi++) {
          const p = seg[pi];
          const xRaw = timeScale.timeToCoordinate(p.time as Time);
          const yRaw = series.priceToCoordinate(p.value);
          if (xRaw === null || yRaw === null) continue;
          const x = Number(xRaw);
          const y = Number(yRaw);
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          pts.push({ x, y, color: p.color || this.defaultColor });
        }

        if (pts.length === 0) continue;
        if (maxX < -halfBar - 10 || minX > w + halfBar + 10) continue;

        if (pts.length === 1) {
          const pt = pts[0];
          ctx.beginPath();
          ctx.strokeStyle = pt.color;
          ctx.moveTo(pt.x - halfBar, pt.y);
          ctx.lineTo(pt.x + halfBar, pt.y);
          ctx.stroke();
          continue;
        }

        let currentColor = pts[0].color;
        ctx.beginPath();
        ctx.strokeStyle = currentColor;
        ctx.moveTo(pts[0].x, pts[0].y);

        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const cur = pts[i];
          if (cur.color !== currentColor) {
            ctx.stroke();
            currentColor = cur.color;
            ctx.beginPath();
            ctx.strokeStyle = currentColor;
            ctx.moveTo(prev.x, prev.y);
          }
          if (this.stepLine) {
            ctx.lineTo(cur.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
          } else {
            ctx.lineTo(cur.x, cur.y);
          }
        }
        ctx.stroke();
      }

      ctx.restore();
    });
  }
}
