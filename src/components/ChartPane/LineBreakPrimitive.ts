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

      ctx.save();
      ctx.lineWidth = this.lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (this.lineStyle === 'dashed') ctx.setLineDash([6, 4]);
      else if (this.lineStyle === 'dotted') ctx.setLineDash([2, 3]);
      else ctx.setLineDash([]);

      for (const seg of this.segments) {
        if (seg.length === 0) continue;

        const pts: { x: number; y: number; color: string }[] = [];
        let minX = Infinity;
        let maxX = -Infinity;
        for (const p of seg) {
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
