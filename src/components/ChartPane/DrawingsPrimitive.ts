import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  PrimitiveHoveredItem,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import { isFibGannTool } from '../../constants/drawingTools';
import type {
  Candle,
  DrawingObject,
  DrawingTool,
  Interval,
  ThemeMode,
} from '../../types/trading';
import { formatPrice } from '../../utils/indicators';
import { drawFibGannCanvas } from './canvasFibGannRenderer';
import {
  applyColorOpacity,
  extendLine,
  formatDuration,
  getContrastTextColor,
  getHandlePositions,
  getLineDash,
  hitTestDrawings,
  pointToXY,
  timeToXCoord,
  type XY,
} from './drawingGeometry';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export interface DrawingsPrimitiveState {
  drawings: DrawingObject[];
  draft: DrawingObject | null;
  selectedDrawingId: string | null;
  hideDrawings: boolean;
  activeTool: DrawingTool;
  interval: Interval;
  theme: ThemeMode;
  getCandles: () => Candle[];
}

interface DrawingPriceLabelItem {
  id: string;
  price: number;
  color: string;
  opacity: number;
}

const CHART_FONT =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

function getThemeColors(theme: ThemeMode) {
  if (theme === 'light') {
    return {
      bgPanel: '#ffffff',
      bgElevated: '#f0f3fa',
      borderStrong: '#d1d4dc',
      accent: '#2962ff',
      textSecondary: '#6a6d78',
    };
  }
  return {
    bgPanel: '#131722',
    bgElevated: '#1e222d',
    borderStrong: '#363a45',
    accent: '#2962ff',
    textSecondary: '#787b86',
  };
}

function snapHalf(v: number): number {
  return Math.floor(v) + 0.5;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawHandleCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strokeColor: string,
  bgPanel: string
): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fillStyle = bgPanel;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
  ctx.restore();
}

function drawOnLineText(
  ctx: CanvasRenderingContext2D,
  d: DrawingObject,
  xStart: number,
  xEnd: number,
  yLine: number
): void {
  if (!d.text || d.showText === false) return;
  const hAlign = d.textHAlign ?? 'center';
  const vAlign = d.textVAlign ?? 'top';
  const x =
    hAlign === 'left' ? xStart + 8 : hAlign === 'right' ? xEnd - 10 : (xStart + xEnd) / 2;
  const textAlign: CanvasTextAlign =
    hAlign === 'left' ? 'left' : hAlign === 'right' ? 'right' : 'center';
  const fontSize = d.fontSize ?? 12;
  const y =
    vAlign === 'top'
      ? yLine - 6
      : vAlign === 'bottom'
      ? yLine + fontSize + 5
      : yLine + fontSize * 0.35;

  ctx.save();
  ctx.globalAlpha = (d.textOpacity ?? 100) / 100;
  ctx.fillStyle = d.textColor ?? d.color;
  ctx.font = `${d.fontItalic ? 'italic ' : ''}${d.fontBold ? 700 : 500} ${fontSize}px ${CHART_FONT}`;
  ctx.textAlign = textAlign;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(d.text, x, y);
  ctx.restore();
}

class DrawingPriceAxisView implements ISeriesPrimitiveAxisView {
  private _item: DrawingPriceLabelItem;
  private _getSeries: () => ISeriesApi<SeriesType> | null;
  private _getChart: () => IChartApi | null;
  private _coordinate = -10000;
  private _visible = false;

  constructor(
    item: DrawingPriceLabelItem,
    getSeries: () => ISeriesApi<SeriesType> | null,
    getChart: () => IChartApi | null
  ) {
    this._item = item;
    this._getSeries = getSeries;
    this._getChart = getChart;
  }

  update(): void {
    const series = this._getSeries();
    const chart = this._getChart();
    if (!series || !chart) {
      this._visible = false;
      this._coordinate = -10000;
      return;
    }
    try {
      const y = series.priceToCoordinate(this._item.price);
      const paneHeight = chart.paneSize(0).height;
      if (
        y === null ||
        !Number.isFinite(y) ||
        (paneHeight > 0 && (y < -20 || y > paneHeight + 20))
      ) {
        this._visible = false;
        this._coordinate = -10000;
      } else {
        this._visible = true;
        this._coordinate = y;
      }
    } catch {
      this._visible = false;
      this._coordinate = -10000;
    }
  }

  coordinate(): number {
    return this._coordinate;
  }

  text(): string {
    const series = this._getSeries();
    try {
      return series?.priceFormatter().format(this._item.price) ?? formatPrice(this._item.price);
    } catch {
      return formatPrice(this._item.price);
    }
  }

  textColor(): string {
    return getContrastTextColor(this._item.color);
  }

  backColor(): string {
    return applyColorOpacity(this._item.color, this._item.opacity);
  }

  visible(): boolean {
    return this._visible;
  }

  tickVisible(): boolean {
    return false;
  }
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType> | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _state: DrawingsPrimitiveState = {
    drawings: [],
    draft: null,
    selectedDrawingId: null,
    hideDrawings: false,
    activeTool: 'cursor',
    interval: '1h',
    theme: 'dark',
    getCandles: () => [],
  };
  private _axisViews: DrawingPriceAxisView[] = [];
  private _axisSig = '';
  private readonly _paneView: IPrimitivePaneView;
  private readonly _paneViewsArray: readonly IPrimitivePaneView[];
  private readonly _renderer: IPrimitivePaneRenderer;

  constructor() {
    this._renderer = {
      draw: (target: CanvasRenderTarget) => this._draw(target),
    };
    this._paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'top',
      renderer: () => this._renderer,
    };
    this._paneViewsArray = [this._paneView];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._chart = param.chart;
    this._series = param.series;
    this._requestUpdate = param.requestUpdate;
    this._syncAxisViews(true);
    this._requestUpdate?.();
  }

  detached(): void {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  setState(next: DrawingsPrimitiveState): void {
    this._state = next;
    this._syncAxisViews(false);
    this._requestUpdate?.();
  }

  setDraft(draft: DrawingObject | null): void {
    this._state = { ...this._state, draft };
    this._requestUpdate?.();
  }

  requestUpdate(): void {
    this._requestUpdate?.();
  }

  updateAllViews(): void {
    for (const view of this._axisViews) {
      view.update();
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViewsArray;
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this._axisViews;
  }

  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    const chart = this._chart;
    const series = this._series;
    const st = this._state;
    if (!chart || !series || st.hideDrawings || st.activeTool !== 'cursor') return null;
    const candles = st.getCandles();
    if (candles.length === 0) return null;

    let size: { width: number; height: number };
    try {
      size = chart.paneSize(0);
    } catch {
      return null;
    }
    if (size.width <= 0 || size.height <= 0) return null;

    const hit = hitTestDrawings(x, y, {
      drawings: st.drawings,
      selectedDrawingId: st.selectedDrawingId,
      chart,
      series,
      candles,
      stepSec: INTERVAL_SECONDS[st.interval],
      width: size.width,
      height: size.height,
    });
    if (!hit) return null;

    return {
      cursorStyle: hit.cursor,
      externalId: hit.drawing.id,
      zOrder: 'top',
      distance: hit.distance,
      hitTestPriority: hit.handleIdx === 'body' ? 1 : 2,
      itemType: 'primitive',
    };
  }

  private _syncAxisViews(force: boolean): void {
    const st = this._state;
    const items: DrawingPriceLabelItem[] = st.hideDrawings
      ? []
      : st.drawings
          .filter(
            (d) =>
              (d.tool === 'hline' || d.tool === 'hray' || d.tool === 'crossline') &&
              d.showPriceLabel !== false &&
              d.points.length > 0
          )
          .map((d) => ({
            id: d.id,
            price: d.points[0].price,
            color: d.color,
            opacity: d.opacity ?? 100,
          }));

    const sig = items.map((i) => `${i.id}|${i.price}|${i.color}|${i.opacity}`).join(';');
    if (!force && sig === this._axisSig) return;
    this._axisSig = sig;

    const getSeries = () => this._series;
    const getChart = () => this._chart;
    this._axisViews = items.map((item) => {
      const v = new DrawingPriceAxisView(item, getSeries, getChart);
      v.update();
      return v;
    });
  }

  private _draw(target: CanvasRenderTarget): void {
    const chart = this._chart;
    const series = this._series;
    const st = this._state;
    if (!chart || !series || st.hideDrawings) return;

    const candles = st.getCandles();
    if (candles.length === 0) return;
    if (st.drawings.length === 0 && !st.draft) return;

    const stepSec = INTERVAL_SECONDS[st.interval];
    const palette = getThemeColors(st.theme);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;
      if (width <= 0 || height <= 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();

      for (const d of st.drawings) {
        this._drawShape(ctx, d, false, chart, series, candles, stepSec, width, height, palette);
      }
      if (st.draft) {
        this._drawShape(
          ctx,
          st.draft,
          true,
          chart,
          series,
          candles,
          stepSec,
          width,
          height,
          palette
        );
      }

      ctx.restore();
    });
  }

  private _drawShape(
    ctx: CanvasRenderingContext2D,
    d: DrawingObject,
    isDraft: boolean,
    chart: IChartApi,
    series: ISeriesApi<SeriesType>,
    candles: Candle[],
    stepSec: number,
    width: number,
    height: number,
    palette: ReturnType<typeof getThemeColors>
  ): void {
    const coords = d.points
      .map((pt) => pointToXY(pt, chart, series, candles, stepSec))
      .filter((c): c is XY => c !== null);
    if (coords.length === 0) return;

    const isSelected = !isDraft && this._state.selectedDrawingId === d.id;
    const showHandles = isSelected || isDraft;
    const strokeOpacity = Math.max(0, Math.min(1, (d.opacity ?? 100) / 100));
    const dash = getLineDash(d.lineStyle);

    const drawHandles = () => {
      if (!showHandles) return;
      const handles = getHandlePositions(d, coords, width, height);
      for (const h of handles) {
        drawHandleCircle(ctx, h.x, h.y, d.color, palette.bgPanel);
      }
    };

    if (d.tool === 'hline') {
      const p = coords[0];
      const y = d.lineWidth <= 1.5 ? snapHalf(p.y) : p.y;
      ctx.save();
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.restore();
      drawOnLineText(ctx, d, 10, width - 12, p.y);
      drawHandles();
      return;
    }

    if (d.tool === 'hray') {
      const p = coords[0];
      const y = d.lineWidth <= 1.5 ? snapHalf(p.y) : p.y;
      ctx.save();
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(p.x, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.restore();
      drawOnLineText(ctx, d, p.x, width - 12, p.y);
      drawHandles();
      return;
    }

    if (d.tool === 'crossline') {
      const p = coords[0];
      const x = d.lineWidth <= 1.5 ? snapHalf(p.x) : p.x;
      const y = d.lineWidth <= 1.5 ? snapHalf(p.y) : p.y;
      ctx.save();
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      ctx.restore();
      drawHandles();
      return;
    }

    if (d.tool === 'vline') {
      const p = coords[0];
      const x = d.lineWidth <= 1.5 ? snapHalf(p.x) : p.x;
      ctx.save();
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      ctx.restore();
      drawHandles();
      return;
    }

    if (d.tool === 'text') {
      const p = coords[0];
      const textVal = d.text || 'Text';
      const fontSize = d.fontSize ?? 12;
      const boxW = Math.max(44, textVal.length * (fontSize * 0.62) + 14);
      const boxH = fontSize + 10;

      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = palette.bgElevated;
      drawRoundedRect(ctx, p.x - 4, p.y - fontSize - 4, boxW, boxH, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSelected ? palette.accent : palette.borderStrong;
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.setLineDash([]);
      ctx.stroke();

      ctx.globalAlpha = (d.textOpacity ?? d.opacity ?? 100) / 100;
      ctx.fillStyle = d.textColor ?? d.color;
      ctx.font = `${d.fontItalic ? 'italic ' : ''}${d.fontBold ? 700 : 500} ${fontSize}px ${CHART_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(textVal, p.x + 3, p.y - 1);
      ctx.restore();
      return;
    }

    if (coords.length < 2) return;

    if (isFibGannTool(d.tool)) {
      drawFibGannCanvas({
        ctx,
        d,
        coords,
        width,
        height,
        priceToY: (price) => series.priceToCoordinate(price),
        timeToX: (time) => timeToXCoord(time, chart, candles, stepSec),
        strokeOpacity,
        dash,
        drawHandles,
      });
      return;
    }

    const [p1, p2] = coords;

    if (d.tool === 'infoline') {
      const ext = extendLine(p1, p2, width, height, Boolean(d.extendLeft), Boolean(d.extendRight));
      const priceDelta = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price !== 0 ? (priceDelta / d.points[0].price) * 100 : 0;
      const isUp = priceDelta >= 0;
      const barCount = Math.round(Math.abs(d.points[1].time - d.points[0].time) / stepSec);
      const dur = formatDuration(d.points[1].time - d.points[0].time);
      const angleDeg = Math.round((Math.atan2(-(p2.y - p1.y), p2.x - p1.x) * 180) / Math.PI);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const boxW = 152;
      const boxH = 50;
      const boxX = Math.max(6, Math.min(width - boxW - 6, midX + 12));
      const boxY = Math.max(6, Math.min(height - boxH - 6, midY - boxH / 2));

      ctx.save();
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(ext.x1, ext.y1);
      ctx.lineTo(ext.x2, ext.y2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = palette.bgElevated;
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 4);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = d.color;
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `600 10.5px ${CHART_FONT}`;
      ctx.fillStyle = isUp ? '#089981' : '#F23645';
      ctx.fillText(
        `${isUp ? '+' : ''}${formatPrice(priceDelta)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`,
        boxX + 8,
        boxY + 15
      );
      ctx.font = `400 10px ${CHART_FONT}`;
      ctx.fillStyle = palette.textSecondary;
      ctx.fillText(`${barCount} bars · ${dur}`, boxX + 8, boxY + 30);
      ctx.fillText(`Angle: ${angleDeg}°`, boxX + 8, boxY + 43);
      ctx.restore();

      drawOnLineText(ctx, d, Math.min(p1.x, p2.x), Math.max(p1.x, p2.x), midY - 12);
      drawHandles();
      return;
    }

    if (d.tool === 'trendangle') {
      const ext = extendLine(p1, p2, width, height, Boolean(d.extendLeft), Boolean(d.extendRight));
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const rad = Math.atan2(-dy, dx);
      const deg = Math.round((rad * 180) / Math.PI);
      const r = 34;

      ctx.save();
      // Horizontal baseline
      ctx.globalAlpha = 0.5 * strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p1.x + 74, p1.y);
      ctx.stroke();

      // Angle arc
      ctx.globalAlpha = strokeOpacity;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, r, 0, Math.atan2(dy, dx), dy <= 0);
      ctx.stroke();

      // Main line
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(ext.x1, ext.y1);
      ctx.lineTo(ext.x2, ext.y2);
      ctx.stroke();

      // Degree label
      ctx.fillStyle = d.color;
      ctx.font = `600 11px ${CHART_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`${deg}°`, p1.x + r + 10, p1.y + (dy <= 0 ? -8 : 16));
      ctx.restore();

      drawOnLineText(ctx, d, Math.min(p1.x, p2.x), Math.max(p1.x, p2.x), (p1.y + p2.y) / 2);
      drawHandles();
      return;
    }

    if (d.tool === 'trendline' || d.tool === 'ray' || d.tool === 'extended') {
      const extLeft = d.tool === 'extended' || Boolean(d.extendLeft);
      const extRight = d.tool === 'ray' || d.tool === 'extended' || Boolean(d.extendRight);
      const ext = extendLine(p1, p2, width, height, extLeft, extRight);
      ctx.save();
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(ext.x1, ext.y1);
      ctx.lineTo(ext.x2, ext.y2);
      ctx.stroke();
      ctx.restore();

      drawOnLineText(ctx, d, Math.min(p1.x, p2.x), Math.max(p1.x, p2.x), (p1.y + p2.y) / 2);
      drawHandles();
      return;
    }

    if (d.tool === 'rectangle') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.max(2, Math.abs(p2.x - p1.x));
      const h = Math.max(2, Math.abs(p2.y - p1.y));
      ctx.save();
      ctx.globalAlpha = 0.14 * strokeOpacity;
      ctx.fillStyle = d.color;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();

      drawOnLineText(ctx, d, x, x + w, y + h / 2);
      drawHandles();
      return;
    }

    if (d.tool === 'measure') {
      const priceDelta = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price !== 0 ? (priceDelta / d.points[0].price) * 100 : 0;
      const isUp = priceDelta >= 0;
      const fill = isUp ? 'rgba(41, 98, 255, 0.14)' : 'rgba(242, 54, 69, 0.14)';
      const borderColor = isUp ? '#2962FF' : '#F23645';

      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.max(2, Math.abs(p2.x - p1.x));
      const h = Math.max(2, Math.abs(p2.y - p1.y));
      const midX = x + w / 2;
      const barCount = Math.round(Math.abs(d.points[1].time - d.points[0].time) / stepSec);
      const dur = formatDuration(d.points[1].time - d.points[0].time);
      const labelY = isUp ? Math.max(28, y - 8) : Math.min(height - 34, y + h + 8);
      const boxY = isUp ? labelY - 38 : labelY;
      const badgeX = Math.max(6, Math.min(width - 156, midX - 75));
      const badgeY = Math.max(4, Math.min(height - 44, boxY));
      const textCenterX = Math.max(81, Math.min(width - 81, midX));

      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.strokeRect(x, y, w, h);

      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(midX, y);
      ctx.lineTo(midX, y + h);
      ctx.moveTo(x, y + h / 2);
      ctx.lineTo(x + w, y + h / 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = borderColor;
      drawRoundedRect(ctx, badgeX, badgeY, 150, 38, 4);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 11px ${CHART_FONT}`;
      ctx.fillText(
        `${isUp ? '+' : ''}${formatPrice(priceDelta)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`,
        textCenterX,
        Math.max(19, Math.min(height - 29, boxY + 15))
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.font = `400 10px ${CHART_FONT}`;
      ctx.fillText(
        `${barCount} bars · ${dur}`,
        textCenterX,
        Math.max(33, Math.min(height - 15, boxY + 30))
      );
      ctx.restore();

      drawHandles();
    }
  }
}
