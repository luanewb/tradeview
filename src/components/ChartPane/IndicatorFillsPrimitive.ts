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
import type { PineFillOutput } from '../../utils/pineEngine';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export class IndicatorFillsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private fills: PineFillOutput[] = [];
  private paneView: IPrimitivePaneView;

  constructor(fills: PineFillOutput[] = []) {
    this.fills = fills;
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

  updateFills(fills: PineFillOutput[]): void {
    this.fills = fills;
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

      for (const fill of this.fills) {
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

        // Build aligned coordinate lists for plot & gradient fills
        const d2Map = new Map<number, number>();
        for (const p of fill.data2) d2Map.set(p.time, p.value);

        const coords: { x: number; y1: number; y2: number }[] = [];
        for (const p1 of fill.data1) {
          const v2 = d2Map.get(p1.time);
          if (v2 === undefined) continue;
          const xRaw = timeScale.timeToCoordinate(p1.time as Time);
          const y1Raw = series.priceToCoordinate(p1.value);
          const y2Raw = series.priceToCoordinate(v2);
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
