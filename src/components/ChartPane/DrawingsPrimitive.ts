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
import {
  getPositionRR,
  isFibGannTool,
  isFreehandTool,
  isGeometricGroupTool,
  isPatternGroupTool,
  isPositionTool,
} from '../../constants/drawingTools';
import type {
  Candle,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  Interval,
  PriceAlert,
  ThemeMode,
} from '../../types/trading';
import { getAlertConditionSummary } from '../../utils/alerts';
import { formatPrice, formatVolume } from '../../utils/indicators';
import { formatChartCrosshairTime } from '../../utils/timezones';
import { drawFibGannCanvas } from './canvasFibGannRenderer';
import { drawGeometricCanvas } from './canvasGeometricRenderer';
import { drawPatternsCanvas } from './canvasPatternsRenderer';
import {
  applyColorOpacity,
  computeDrawingAlertBadges,
  computeVolumeProfile,
  extendLine,
  findFirstCandleAtOrAfter,
  findLastCandleAtOrBefore,
  formatDuration,
  getContrastTextColor,
  getHandlePositions,
  getLineDash,
  getVolumeProfileMidY,
  hexToRgba,
  hitTestAlertBadges,
  hitTestDrawings,
  pointToXY,
  simulatePositionTrade,
  timeToXCoord,
  type AlertBadgeLayout,
  type XY,
} from './drawingGeometry';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export interface DrawingsPrimitiveState {
  drawings: DrawingObject[];
  alerts: PriceAlert[];
  draft: DrawingObject | null;
  magnetSnapPoint: DrawingPoint | null;
  drawingCursorPoint: DrawingPoint | null;
  selectedDrawingId: string | null;
  hideDrawings: boolean;
  activeTool: DrawingTool;
  interval: Interval;
  theme: ThemeMode;
  effectiveTimezone: string;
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

function isIntradayInterval(interval: Interval): boolean {
  return interval !== '1d' && interval !== '3d' && interval !== '1w' && interval !== '1M';
}

function getThemeColors(theme: ThemeMode) {
  if (theme === 'light') {
    return {
      bgPanel: '#ffffff',
      bgElevated: '#f0f3fa',
      borderStrong: '#d1d4dc',
      accent: '#2962ff',
      textSecondary: '#6a6d78',
      crosshair: '#9598A1',
      crosshairLabelBg: '#1E222D',
    };
  }
  return {
    bgPanel: '#131722',
    bgElevated: '#1e222d',
    borderStrong: '#363a45',
    accent: '#2962ff',
    textSecondary: '#787b86',
    crosshair: '#758696',
    crosshairLabelBg: '#363A45',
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

function drawHandleSquare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strokeColor: string,
  bgPanel: string
): void {
  const size = 9;
  const half = size / 2;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  drawRoundedRect(ctx, x - half, y - half, size, size, 2.5);
  ctx.fillStyle = bgPanel;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
  ctx.restore();
}

function getColorLuminance(color: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function drawAlertClockBadge(
  ctx: CanvasRenderingContext2D,
  badge: AlertBadgeLayout,
  isHovered: boolean,
  palette: ReturnType<typeof getThemeColors>
): void {
  const { x: cx, y: cy, color } = badge;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);

  if (isHovered) {
    ctx.beginPath();
    ctx.arc(cx, cy, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(color, 0.24);
    ctx.fill();
  }

  // Alarm clock bell ears (top-left & top-right)
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 6.8, cy - 4.0);
  ctx.lineTo(cx - 4.0, cy - 6.8);
  ctx.moveTo(cx + 4.0, cy - 6.8);
  ctx.lineTo(cx + 6.8, cy - 4.0);
  ctx.stroke();

  // Alarm clock feet
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 3.6, cy + 5.4);
  ctx.lineTo(cx - 4.8, cy + 7.0);
  ctx.moveTo(cx + 3.6, cy + 5.4);
  ctx.lineTo(cx + 4.8, cy + 7.0);
  ctx.stroke();

  // Filled circular body matching line color
  ctx.beginPath();
  ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // Clock hands inside circle (dark cutout on dark theme, white cutout on light theme, fallback if too close)
  const bgLum = getColorLuminance(palette.bgPanel);
  const badgeLum = getColorLuminance(color);
  const handColor =
    bgLum !== null && badgeLum !== null && Math.abs(bgLum - badgeLum) < 0.18
      ? getContrastTextColor(color)
      : palette.bgPanel;

  ctx.strokeStyle = handColor;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 3.4);
  ctx.lineTo(cx, cy + 0.3);
  ctx.lineTo(cx + 2.5, cy + 1.8);
  ctx.stroke();

  ctx.restore();
}

function drawAlertBadgeTooltip(
  ctx: CanvasRenderingContext2D,
  badge: AlertBadgeLayout,
  width: number,
  height: number,
  palette: ReturnType<typeof getThemeColors>
): void {
  const { alert } = badge;
  const customName = alert.name?.trim();
  const summary = getAlertConditionSummary(alert);
  const priceStr =
    Number.isFinite(alert.price) && alert.price > 0 ? formatPrice(alert.price) : '';
  let label = customName || summary;
  if (priceStr && !label.includes(priceStr)) {
    label = `${label} · ${priceStr}`;
  }

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.font = `500 11px ${CHART_FONT}`;
  const textW = ctx.measureText(label).width;
  const padX = 8;
  const pillW = Math.ceil(textW + padX * 2);
  const pillH = 22;
  const pillX = Math.max(6, Math.min(width - pillW - 6, badge.x - pillW / 2));
  const showBelow = badge.y + 14 + pillH <= height - 4;
  const pillY = showBelow ? badge.y + 14 : Math.max(4, badge.y - 14 - pillH);

  ctx.fillStyle = palette.bgElevated;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 4);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.borderStrong;
  ctx.stroke();

  ctx.fillStyle = palette.textSecondary;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, pillX + padX, pillY + pillH / 2);
  ctx.restore();
}

export interface OnLineTextCutout {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface OnLineTextLayout {
  lines: string[];
  font: string;
  lineHeight: number;
  x: number;
  textAlign: CanvasTextAlign;
  firstLineCenterY: number;
  cutoutRect: OnLineTextCutout | null;
}

function computeOnLineTextLayout(
  ctx: CanvasRenderingContext2D,
  d: DrawingObject,
  xStart: number,
  xEnd: number,
  yLine: number
): OnLineTextLayout | null {
  if (!d.text || d.showText === false) return null;
  const hAlign = d.textHAlign ?? 'center';
  const vAlign = d.textVAlign ?? 'top';
  const fontSize = d.fontSize ?? 12;
  const font = `${d.fontItalic ? 'italic ' : ''}${d.fontBold ? 700 : 500} ${fontSize}px ${CHART_FONT}`;
  const lines = d.text.split(/\r?\n/);
  const lineHeight = Math.round(fontSize * 1.25);
  const totalH = lines.length * lineHeight;

  ctx.save();
  ctx.font = font;
  let maxW = 0;
  for (const line of lines) {
    const w = ctx.measureText(line).width;
    if (w > maxW) maxW = w;
  }
  ctx.restore();

  const loX = Math.min(xStart, xEnd);
  const hiX = Math.max(xStart, xEnd);
  let x: number;
  let textAlign: CanvasTextAlign;
  let boxLeft: number;
  if (hAlign === 'left') {
    x = loX + 10;
    textAlign = 'left';
    boxLeft = x;
  } else if (hAlign === 'right') {
    x = hiX - 6;
    textAlign = 'right';
    boxLeft = x - maxW;
  } else {
    x = (loX + hiX) / 2;
    textAlign = 'center';
    boxLeft = x - maxW / 2;
  }

  let blockTop: number;
  let cutoutRect: OnLineTextCutout | null = null;
  if (vAlign === 'top') {
    blockTop = yLine - 5 - totalH;
  } else if (vAlign === 'bottom') {
    blockTop = yLine + 5;
  } else {
    blockTop = yLine - totalH / 2;
    cutoutRect = {
      x: boxLeft - 5,
      y: blockTop - 2,
      w: maxW + 10,
      h: totalH + 4,
    };
  }

  return {
    lines,
    font,
    lineHeight,
    x,
    textAlign,
    firstLineCenterY: blockTop + lineHeight / 2,
    cutoutRect,
  };
}

function renderOnLineTextLayout(
  ctx: CanvasRenderingContext2D,
  d: DrawingObject,
  layout: OnLineTextLayout
): void {
  ctx.save();
  ctx.globalAlpha = (d.textOpacity ?? 100) / 100;
  ctx.fillStyle = d.textColor ?? d.color;
  ctx.font = layout.font;
  ctx.textAlign = layout.textAlign;
  ctx.textBaseline = 'middle';
  for (let i = 0; i < layout.lines.length; i++) {
    ctx.fillText(layout.lines[i], layout.x, layout.firstLineCenterY + i * layout.lineHeight);
  }
  ctx.restore();
}

function clipExcludingRect(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rect: OnLineTextCutout | null
): void {
  if (!rect) return;
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip('evenodd');
}

function drawOnLineText(
  ctx: CanvasRenderingContext2D,
  d: DrawingObject,
  xStart: number,
  xEnd: number,
  yLine: number
): void {
  const layout = computeOnLineTextLayout(ctx, d, xStart, xEnd, yLine);
  if (layout) renderOnLineTextLayout(ctx, d, layout);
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

  update(paneHeight?: number): void {
    const series = this._getSeries();
    const chart = this._getChart();
    if (!series || !chart) {
      this._visible = false;
      this._coordinate = -10000;
      return;
    }
    try {
      const y = series.priceToCoordinate(this._item.price);
      const h = paneHeight !== undefined ? paneHeight : chart.paneSize(0).height;
      if (
        y === null ||
        !Number.isFinite(y) ||
        (h > 0 && (y < -20 || y > h + 20))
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

class CrosshairPriceAxisView implements ISeriesPrimitiveAxisView {
  private _getState: () => DrawingsPrimitiveState;
  private _getSeries: () => ISeriesApi<SeriesType> | null;
  private _getChart: () => IChartApi | null;
  private _coordinate = -10000;
  private _visible = false;
  private _price = 0;

  constructor(
    getState: () => DrawingsPrimitiveState,
    getSeries: () => ISeriesApi<SeriesType> | null,
    getChart: () => IChartApi | null
  ) {
    this._getState = getState;
    this._getSeries = getSeries;
    this._getChart = getChart;
  }

  update(): void {
    const st = this._getState();
    const series = this._getSeries();
    const chart = this._getChart();
    const pt = st.activeTool !== 'cursor' ? (st.magnetSnapPoint ?? st.drawingCursorPoint) : null;
    if (!series || !chart || !pt) {
      this._visible = false;
      this._coordinate = -10000;
      return;
    }
    try {
      const y = series.priceToCoordinate(pt.price);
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
        this._price = pt.price;
      }
    } catch {
      this._visible = false;
      this._coordinate = -10000;
    }
  }

  coordinate(): number {
    return -10000;
  }

  fixedCoordinate(): number | undefined {
    return this._visible ? this._coordinate : undefined;
  }

  text(): string {
    const series = this._getSeries();
    try {
      return series?.priceFormatter().format(this._price) ?? formatPrice(this._price);
    } catch {
      return formatPrice(this._price);
    }
  }

  textColor(): string {
    return '#FFFFFF';
  }

  backColor(): string {
    return getThemeColors(this._getState().theme).crosshairLabelBg;
  }

  visible(): boolean {
    return this._visible;
  }

  tickVisible(): boolean {
    return false;
  }
}

class CrosshairTimeAxisView implements ISeriesPrimitiveAxisView {
  private _getState: () => DrawingsPrimitiveState;
  private _getChart: () => IChartApi | null;
  private _coordinate = -10000;
  private _visible = false;
  private _time = 0;

  constructor(getState: () => DrawingsPrimitiveState, getChart: () => IChartApi | null) {
    this._getState = getState;
    this._getChart = getChart;
  }

  update(): void {
    const st = this._getState();
    const chart = this._getChart();
    const pt = st.activeTool !== 'cursor' ? (st.magnetSnapPoint ?? st.drawingCursorPoint) : null;
    if (!chart || !pt) {
      this._visible = false;
      this._coordinate = -10000;
      return;
    }
    const candles = st.getCandles();
    if (candles.length === 0) {
      this._visible = false;
      this._coordinate = -10000;
      return;
    }
    try {
      const x = timeToXCoord(
        pt.time,
        chart,
        candles,
        INTERVAL_SECONDS[st.interval],
        !isFreehandTool(st.activeTool)
      );
      const paneWidth = chart.paneSize(0).width;
      if (
        x === null ||
        !Number.isFinite(x) ||
        (paneWidth > 0 && (x < 0 || x > paneWidth))
      ) {
        this._visible = false;
        this._coordinate = -10000;
      } else {
        this._visible = true;
        this._coordinate = x;
        this._time = pt.time;
      }
    } catch {
      this._visible = false;
      this._coordinate = -10000;
    }
  }

  coordinate(): number {
    return -10000;
  }

  fixedCoordinate(): number | undefined {
    return this._visible ? this._coordinate : undefined;
  }

  text(): string {
    const st = this._getState();
    return formatChartCrosshairTime(
      this._time as Time,
      isIntradayInterval(st.interval),
      st.effectiveTimezone
    );
  }

  textColor(): string {
    return '#FFFFFF';
  }

  backColor(): string {
    return getThemeColors(this._getState().theme).crosshairLabelBg;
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
    alerts: [],
    draft: null,
    magnetSnapPoint: null,
    drawingCursorPoint: null,
    selectedDrawingId: null,
    hideDrawings: false,
    activeTool: 'cursor',
    interval: '1h',
    theme: 'dark',
    effectiveTimezone: 'UTC',
    getCandles: () => [],
  };
  private _axisViews: DrawingPriceAxisView[] = [];
  private _combinedPriceAxisViews: ISeriesPrimitiveAxisView[] = [];
  private readonly _crosshairPriceView: CrosshairPriceAxisView;
  private readonly _crosshairTimeView: CrosshairTimeAxisView;
  private readonly _timeAxisViewsArray: readonly ISeriesPrimitiveAxisView[];
  private _axisSig = '';
  private _hasVolumeProfileAxis = false;
  private _lastVpCandleSig = '';
  private _crosshairWasVisible = false;
  private _hoveredDrawingId: string | null = null;
  private _hoveredAlertId: string | null = null;
  private _draggingDrawingId: string | null = null;
  private _dragPreview: { id: string; points: DrawingPoint[] } | null = null;
  private readonly _paneView: IPrimitivePaneView;
  private readonly _paneViewsArray: readonly IPrimitivePaneView[];
  private readonly _renderer: IPrimitivePaneRenderer;

  constructor() {
    this._crosshairPriceView = new CrosshairPriceAxisView(
      () => this._state,
      () => this._series,
      () => this._chart
    );
    this._crosshairTimeView = new CrosshairTimeAxisView(
      () => this._state,
      () => this._chart
    );
    this._combinedPriceAxisViews = [this._crosshairPriceView];
    this._timeAxisViewsArray = [this._crosshairTimeView];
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
    this._crosshairPriceView.update();
    this._crosshairTimeView.update();
    this._requestUpdate?.();
  }

  detached(): void {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  setState(next: DrawingsPrimitiveState): void {
    this._state = next;
    if (next.hideDrawings || next.activeTool !== 'cursor') {
      this._hoveredDrawingId = null;
      this._hoveredAlertId = null;
    }
    this._syncAxisViews(false);
    this._crosshairPriceView.update();
    this._crosshairTimeView.update();
    this._requestUpdate?.();
  }

  setHoveredDrawingId(id: string | null): void {
    if (id === this._hoveredDrawingId) return;
    this._hoveredDrawingId = id;
    this._requestUpdate?.();
  }

  setHoveredAlertId(id: string | null): void {
    if (id === this._hoveredAlertId) return;
    this._hoveredAlertId = id;
    this._requestUpdate?.();
  }

  setDraggingDrawingId(id: string | null): void {
    if (id === this._draggingDrawingId) return;
    this._draggingDrawingId = id;
    this._requestUpdate?.();
  }

  setDragPreview(id: string | null, points: DrawingPoint[] | null): void {
    this._dragPreview = id && points ? { id, points } : null;
    this._syncAxisViews(false);
    for (const view of this._axisViews) {
      view.update();
    }
    this._requestUpdate?.();
  }

  private _resolveDrawing(d: DrawingObject): DrawingObject {
    const pv = this._dragPreview;
    if (pv && pv.id === d.id) {
      return { ...d, points: pv.points };
    }
    return d;
  }

  setDraft(draft: DrawingObject | null): void {
    this._state = { ...this._state, draft };
    this._requestUpdate?.();
  }

  setMagnetSnapPoint(pt: DrawingPoint | null): void {
    const prev = this._state.magnetSnapPoint;
    if (prev === pt) return;
    if (prev && pt && prev.time === pt.time && prev.price === pt.price) return;
    this._state = { ...this._state, magnetSnapPoint: pt };
    this._crosshairPriceView.update();
    this._crosshairTimeView.update();
    this._requestUpdate?.();
  }

  setDrawingCursorPoint(pt: DrawingPoint | null): void {
    const prev = this._state.drawingCursorPoint;
    if (prev === pt) return;
    if (prev && pt && prev.time === pt.time && prev.price === pt.price) return;
    this._state = { ...this._state, drawingCursorPoint: pt };
    this._crosshairPriceView.update();
    this._crosshairTimeView.update();
    this._requestUpdate?.();
  }

  setDrawHoverState(
    cursorPt: DrawingPoint | null,
    snapPt: DrawingPoint | null,
    draft?: DrawingObject | null
  ): void {
    const prevCursor = this._state.drawingCursorPoint;
    const prevSnap = this._state.magnetSnapPoint;
    const sameCursor =
      prevCursor === cursorPt ||
      Boolean(prevCursor && cursorPt && prevCursor.time === cursorPt.time && prevCursor.price === cursorPt.price);
    const sameSnap =
      prevSnap === snapPt ||
      Boolean(prevSnap && snapPt && prevSnap.time === snapPt.time && prevSnap.price === snapPt.price);
    const updateDraft = draft !== undefined;
    if (sameCursor && sameSnap && !updateDraft) return;
    this._state = {
      ...this._state,
      drawingCursorPoint: cursorPt,
      magnetSnapPoint: snapPt,
      ...(updateDraft ? { draft } : {}),
    };
    this._crosshairPriceView.update();
    this._crosshairTimeView.update();
    this._crosshairWasVisible = this._crosshairPriceView.visible() || this._crosshairTimeView.visible();
    this._requestUpdate?.();
  }

  requestUpdate(): void {
    this._requestUpdate?.();
  }

  updateAllViews(): void {
    if (this._hasVolumeProfileAxis) {
      const candles = this._state.getCandles();
      const n = candles.length;
      const last = n > 0 ? candles[n - 1] : null;
      const sig = last ? `${n}:${last.time}:${last.high}:${last.low}:${last.volume}` : '0';
      if (sig !== this._lastVpCandleSig) {
        this._lastVpCandleSig = sig;
        this._syncAxisViews(false);
      }
    }
    if (this._axisViews.length > 0 && this._chart) {
      let paneHeight = 0;
      try {
        paneHeight = this._chart.paneSize(0).height;
      } catch {
        paneHeight = 0;
      }
      for (const view of this._axisViews) {
        view.update(paneHeight);
      }
    }
    if (this._state.activeTool !== 'cursor' || this._crosshairWasVisible) {
      this._crosshairPriceView.update();
      this._crosshairTimeView.update();
      this._crosshairWasVisible =
        this._crosshairPriceView.visible() || this._crosshairTimeView.visible();
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViewsArray;
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this._combinedPriceAxisViews;
  }

  timeAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this._timeAxisViewsArray;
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

    const stepSec = INTERVAL_SECONDS[st.interval];
    if (st.alerts.length > 0) {
      const badges = computeDrawingAlertBadges({
        drawings: st.drawings,
        alerts: st.alerts,
        chart,
        series,
        candles,
        stepSec,
        width: size.width,
        height: size.height,
      });
      const hitBadge = hitTestAlertBadges(x, y, badges);
      if (hitBadge) {
        return {
          cursorStyle: 'pointer',
          externalId: `alert:${hitBadge.alert.id}`,
          zOrder: 'top',
          distance: Math.hypot(x - hitBadge.x, y - hitBadge.y),
          hitTestPriority: 3,
          itemType: 'primitive',
        };
      }
    }

    const hit = hitTestDrawings(x, y, {
      drawings: st.drawings,
      selectedDrawingId: st.selectedDrawingId,
      chart,
      series,
      candles,
      stepSec,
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
    const items: DrawingPriceLabelItem[] = [];
    let hasVp = false;
    if (!st.hideDrawings) {
      const candles = st.getCandles();
      for (const rawD of st.drawings) {
        const d = this._resolveDrawing(rawD);
        if (d.showPriceLabel === false) continue;
        if (
          (d.tool === 'hline' || d.tool === 'hray' || d.tool === 'crossline') &&
          d.points.length > 0
        ) {
          items.push({
            id: d.id,
            price: d.points[0].price,
            color: d.color,
            opacity: d.opacity ?? 100,
          });
        } else if (isPositionTool(d.tool) && d.points.length >= 3) {
          const entryP = d.points[0].price;
          const tpP = d.points[1].price;
          const slP = d.points[2].price;
          const hasTp = Math.abs(tpP - entryP) > 1e-12;
          const hasSl = Math.abs(slP - entryP) > 1e-12;
          if (hasTp) {
            items.push({
              id: `${d.id}-tp`,
              price: tpP,
              color: d.profitColor ?? '#089981',
              opacity: 100,
            });
          }
          if (!d.linkedPositionId) {
            items.push({
              id: `${d.id}-entry`,
              price: entryP,
              color: d.color || '#787B86',
              opacity: 100,
            });
          }
          if (hasSl) {
            const isLong = d.tool === 'long_position';
            const isSlInProfit = isLong ? slP > entryP : slP < entryP;
            items.push({
              id: `${d.id}-sl`,
              price: slP,
              color: isSlInProfit ? d.profitColor ?? '#089981' : d.stopColor ?? '#F23645',
              opacity: 100,
            });
          }
        } else if (
          d.tool === 'volume_profile' &&
          d.vpShowPoc !== false &&
          d.points.length >= 2
        ) {
          hasVp = true;
          const vp = computeVolumeProfile(
            candles,
            d.points[0].time,
            d.points[1].time,
            d.vpRows ?? 24,
            d.vpValueAreaPct ?? 70
          );
          if (vp) {
            items.push({
              id: `${d.id}-poc`,
              price: vp.pocPrice,
              color: d.vpPocColor ?? '#F23645',
              opacity: 100,
            });
          }
        }
      }
      if (hasVp) {
        const last = candles.length > 0 ? candles[candles.length - 1] : null;
        this._lastVpCandleSig = last
          ? `${candles.length}:${last.time}:${last.high}:${last.low}:${last.volume}`
          : '0';
      }
    }
    this._hasVolumeProfileAxis = hasVp;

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
    this._combinedPriceAxisViews = [...this._axisViews, this._crosshairPriceView];
  }

  private _draw(target: CanvasRenderTarget): void {
    const chart = this._chart;
    const series = this._series;
    const st = this._state;
    if (!chart || !series) return;
    const isDrawingMode = st.activeTool !== 'cursor';
    if (st.hideDrawings && !isDrawingMode) return;

    const candles = st.getCandles();
    if (candles.length === 0) return;
    if (
      (st.hideDrawings || st.drawings.length === 0) &&
      !st.draft &&
      !st.magnetSnapPoint &&
      !(isDrawingMode && st.drawingCursorPoint)
    ) {
      return;
    }

    const stepSec = INTERVAL_SECONDS[st.interval];
    const palette = getThemeColors(st.theme);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;
      if (width <= 0 || height <= 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();

      if (!st.hideDrawings) {
        const resolvedDrawings = this._dragPreview
          ? st.drawings.map((d) => this._resolveDrawing(d))
          : st.drawings;
        for (const d of resolvedDrawings) {
          this._drawShape(ctx, d, false, chart, series, candles, stepSec, width, height, palette);
        }
        if (st.alerts.length > 0) {
          const badges = computeDrawingAlertBadges({
            drawings: resolvedDrawings,
            alerts: st.alerts,
            chart,
            series,
            candles,
            stepSec,
            width,
            height,
          });
          let hoveredBadge: AlertBadgeLayout | null = null;
          for (const badge of badges) {
            const isHovered = badge.alert.id === this._hoveredAlertId;
            if (isHovered) hoveredBadge = badge;
            drawAlertClockBadge(ctx, badge, isHovered, palette);
          }
          if (hoveredBadge) {
            drawAlertBadgeTooltip(ctx, hoveredBadge, width, height, palette);
          }
        }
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

      if (isDrawingMode) {
        const activePt = st.magnetSnapPoint ?? st.drawingCursorPoint;
        if (activePt) {
          const ptXY = pointToXY(
            activePt,
            chart,
            series,
            candles,
            stepSec,
            !isFreehandTool(st.activeTool)
          );
          if (ptXY) {
            const cx = snapHalf(ptXY.x);
            const cy = snapHalf(ptXY.y);
            ctx.save();
            ctx.globalAlpha = 1;
            ctx.strokeStyle = palette.crosshair;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(cx, 0);
            ctx.lineTo(cx, height);
            ctx.moveTo(0, cy);
            ctx.lineTo(width, cy);
            ctx.stroke();

            ctx.setLineDash([]);
            // Soft outer halo
            ctx.beginPath();
            ctx.arc(ptXY.x, ptXY.y, 9, 0, Math.PI * 2);
            ctx.fillStyle = st.magnetSnapPoint
              ? 'rgba(41, 98, 255, 0.22)'
              : 'rgba(41, 98, 255, 0.14)';
            ctx.fill();
            // Crisp ring
            ctx.beginPath();
            ctx.arc(ptXY.x, ptXY.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#2962FF';
            ctx.fill();
            // Inner dot
            ctx.beginPath();
            ctx.arc(ptXY.x, ptXY.y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = palette.bgPanel;
            ctx.fill();
            ctx.restore();
          }
        }
      } else if (st.magnetSnapPoint) {
        const snapXY = pointToXY(st.magnetSnapPoint, chart, series, candles, stepSec);
        if (snapXY) {
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.setLineDash([]);
          // Soft outer halo
          ctx.beginPath();
          ctx.arc(snapXY.x, snapXY.y, 9, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(41, 98, 255, 0.22)';
          ctx.fill();
          // Crisp ring
          ctx.beginPath();
          ctx.arc(snapXY.x, snapXY.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#2962FF';
          ctx.fill();
          // Inner dot
          ctx.beginPath();
          ctx.arc(snapXY.x, snapXY.y, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = palette.bgPanel;
          ctx.fill();
          ctx.restore();
        }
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
      .map((pt) => pointToXY(pt, chart, series, candles, stepSec, !isFreehandTool(d.tool)))
      .filter((c): c is XY => c !== null);
    if (coords.length === 0) return;

    const isSelected = !isDraft && this._state.selectedDrawingId === d.id;
    const isHovered = !isDraft && this._hoveredDrawingId === d.id;
    const isDragging = !isDraft && this._draggingDrawingId === d.id;
    const showHandles =
      isSelected ||
      isDraft ||
      ((isPositionTool(d.tool) || d.tool === 'rectangle') && (isHovered || isDragging));
    const strokeOpacity = Math.max(0, Math.min(1, (d.opacity ?? 100) / 100));
    const dash = getLineDash(d.lineStyle);

    const drawHandles = () => {
      if (!showHandles) return;
      const vpMidY =
        d.tool === 'volume_profile' ? getVolumeProfileMidY(d, series, candles) : undefined;
      const handles = getHandlePositions(d, coords, width, height, vpMidY);
      for (const h of handles) {
        const color = h.strokeColor ?? d.color;
        if (h.shape === 'square') {
          drawHandleSquare(ctx, h.x, h.y, color, palette.bgPanel);
        } else {
          drawHandleCircle(ctx, h.x, h.y, color, palette.bgPanel);
        }
      }
    };

    if (d.tool === 'hline') {
      const p = coords[0];
      const y = d.lineWidth <= 1.5 ? snapHalf(p.y) : p.y;
      const textLayout = computeOnLineTextLayout(ctx, d, 10, width - 10, p.y);
      ctx.save();
      clipExcludingRect(ctx, width, height, textLayout?.cutoutRect ?? null);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.restore();
      if (textLayout) renderOnLineTextLayout(ctx, d, textLayout);
      drawHandles();
      return;
    }

    if (d.tool === 'hray') {
      const p = coords[0];
      const y = d.lineWidth <= 1.5 ? snapHalf(p.y) : p.y;
      const textStartX = Math.max(10, p.x);
      const textEndX = Math.max(textStartX, width - 10);
      const textLayout = computeOnLineTextLayout(ctx, d, textStartX, textEndX, p.y);
      ctx.save();
      clipExcludingRect(ctx, width, height, textLayout?.cutoutRect ?? null);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(p.x, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.restore();
      if (textLayout) renderOnLineTextLayout(ctx, d, textLayout);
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

    if (isGeometricGroupTool(d.tool)) {
      drawGeometricCanvas({
        ctx,
        d,
        coords,
        width,
        height,
        strokeOpacity,
        dash,
        isSelected,
        isDraft,
        accentColor: palette.accent,
        drawHandles,
        drawOnLineText,
        getOnLineTextCutout: (c, drw, xs, xe, yl) =>
          computeOnLineTextLayout(c, drw, xs, xe, yl)?.cutoutRect ?? null,
        prepareOnLineText: (c, drw, xs, xe, yl) => {
          const layout = computeOnLineTextLayout(c, drw, xs, xe, yl);
          if (!layout) return null;
          return {
            cutoutRect: layout.cutoutRect,
            render: () => renderOnLineTextLayout(c, drw, layout),
          };
        },
      });
      return;
    }

    if (coords.length < 2) return;

    if (isPatternGroupTool(d.tool)) {
      drawPatternsCanvas({
        ctx,
        d,
        coords,
        width,
        height,
        strokeOpacity,
        dash,
        isSelected,
        isDraft,
        theme: this._state.theme,
        drawHandles,
      });
      return;
    }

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

      const textLayout = computeOnLineTextLayout(
        ctx,
        d,
        Math.min(p1.x, p2.x),
        Math.max(p1.x, p2.x),
        midY - 12
      );
      ctx.save();
      ctx.save();
      clipExcludingRect(ctx, width, height, textLayout?.cutoutRect ?? null);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(ext.x1, ext.y1);
      ctx.lineTo(ext.x2, ext.y2);
      ctx.stroke();
      ctx.restore();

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

      if (textLayout) renderOnLineTextLayout(ctx, d, textLayout);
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
      const textLayout = computeOnLineTextLayout(
        ctx,
        d,
        Math.min(p1.x, p2.x),
        Math.max(p1.x, p2.x),
        (p1.y + p2.y) / 2
      );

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
      ctx.save();
      clipExcludingRect(ctx, width, height, textLayout?.cutoutRect ?? null);
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(ext.x1, ext.y1);
      ctx.lineTo(ext.x2, ext.y2);
      ctx.stroke();
      ctx.restore();

      // Degree label
      ctx.fillStyle = d.color;
      ctx.font = `600 11px ${CHART_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`${deg}°`, p1.x + r + 10, p1.y + (dy <= 0 ? -8 : 16));
      ctx.restore();

      if (textLayout) renderOnLineTextLayout(ctx, d, textLayout);
      drawHandles();
      return;
    }

    if (d.tool === 'trendline' || d.tool === 'ray' || d.tool === 'extended') {
      const extLeft = d.tool === 'extended' || Boolean(d.extendLeft);
      const extRight = d.tool === 'ray' || d.tool === 'extended' || Boolean(d.extendRight);
      const ext = extendLine(p1, p2, width, height, extLeft, extRight);
      const textLayout = computeOnLineTextLayout(
        ctx,
        d,
        Math.min(p1.x, p2.x),
        Math.max(p1.x, p2.x),
        (p1.y + p2.y) / 2
      );
      ctx.save();
      clipExcludingRect(ctx, width, height, textLayout?.cutoutRect ?? null);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(ext.x1, ext.y1);
      ctx.lineTo(ext.x2, ext.y2);
      ctx.stroke();
      ctx.restore();

      if (textLayout) renderOnLineTextLayout(ctx, d, textLayout);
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
      const badgeAbove = p2.y <= p1.y;
      const labelY = badgeAbove ? Math.max(28, y - 8) : Math.min(height - 34, y + h + 8);
      const boxY = badgeAbove ? labelY - 38 : labelY;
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
      return;
    }

    if (isPositionTool(d.tool)) {
      if (coords.length < 3) return;
      const entryPt = d.points[0];
      const tpPt = d.points[1];
      const slPt = d.points[2];
      const x1 = Math.min(coords[0].x, coords[1].x);
      const x2 = Math.max(coords[0].x, coords[1].x);
      const boxW = Math.max(12, x2 - x1);
      const yEntry = coords[0].y;
      const yTp = coords[1].y;
      const ySl = coords[2].y;
      const profitColor = d.profitColor ?? '#089981';
      const stopColor = d.stopColor ?? '#F23645';
      const bgAlpha = Math.max(0, Math.min(1, (d.bgOpacity ?? 20) / 100)) * strokeOpacity;
      const hasTp = Math.abs(tpPt.price - entryPt.price) > 1e-12;
      const hasSl = Math.abs(slPt.price - entryPt.price) > 1e-12;
      const isLongPos = d.tool === 'long_position';
      const isSlInProfit = hasSl && (isLongPos ? slPt.price > entryPt.price : slPt.price < entryPt.price);

      ctx.save();
      if (d.showBackground !== false) {
        if (hasTp) {
          ctx.fillStyle = hexToRgba(profitColor, bgAlpha);
          ctx.fillRect(x1, Math.min(yEntry, yTp), boxW, Math.max(1, Math.abs(yTp - yEntry)));
        }
        if (hasSl && !isSlInProfit) {
          ctx.fillStyle = hexToRgba(stopColor, bgAlpha);
          ctx.fillRect(x1, Math.min(yEntry, ySl), boxW, Math.max(1, Math.abs(ySl - yEntry)));
        }
      }

      // Subtle TP / SL edge lines
      ctx.globalAlpha = 0.75 * strokeOpacity;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      if (hasTp) {
        ctx.strokeStyle = profitColor;
        ctx.beginPath();
        ctx.moveTo(x1, yTp);
        ctx.lineTo(x1 + boxW, yTp);
        ctx.stroke();
      }

      if (hasSl) {
        ctx.strokeStyle = isSlInProfit ? profitColor : stopColor;
        if (isSlInProfit) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, ySl);
        ctx.lineTo(x1 + boxW, ySl);
        ctx.stroke();
        if (isSlInProfit) ctx.setLineDash([]);
      }

      // Entry horizontal line
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color || '#787B86';
      ctx.lineWidth = Math.max(1, d.lineWidth);
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x1, yEntry);
      ctx.lineTo(x1 + boxW, yEntry);
      ctx.stroke();

      // Trade execution simulation & dashed arrow from fill to live/exit price
      const trade = simulatePositionTrade(d, candles, stepSec);
      if (
        trade.status !== 'pending' &&
        trade.fillTime !== null &&
        trade.exitTime !== null &&
        trade.exitPrice !== null
      ) {
        const rawFillX =
          trade.fillIdx === trade.startIdx
            ? x1
            : (timeToXCoord(trade.fillTime, chart, candles, stepSec) ?? x1);
        const startX = Math.max(x1, Math.min(x1 + boxW, rawFillX));
        const rawExitX = timeToXCoord(trade.exitTime, chart, candles, stepSec);
        const endY = series.priceToCoordinate(trade.exitPrice);
        if (
          rawExitX !== null &&
          endY !== null &&
          Number.isFinite(rawExitX) &&
          Number.isFinite(endY)
        ) {
          const endX = Math.max(x1, Math.min(x1 + boxW, rawExitX));
          const arrowColor = this._state.theme === 'dark' ? '#9598A1' : '#787B86';
          ctx.save();
          ctx.strokeStyle = arrowColor;
          ctx.globalAlpha = 0.9 * strokeOpacity;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(startX, yEntry);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          if (Math.hypot(endX - startX, endY - yEntry) >= 6) {
            const angle = Math.atan2(endY - yEntry, endX - startX);
            const headLen = 7;
            const spread = Math.PI / 6.5;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(
              endX - headLen * Math.cos(angle - spread),
              endY - headLen * Math.sin(angle - spread)
            );
            ctx.lineTo(endX, endY);
            ctx.lineTo(
              endX - headLen * Math.cos(angle + spread),
              endY - headLen * Math.sin(angle + spread)
            );
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      const showPosLabels = d.showLabels !== false || isHovered || isDragging || isDraft;
      if (showPosLabels) {
        const tpPct = entryPt.price !== 0 ? ((tpPt.price - entryPt.price) / entryPt.price) * 100 : 0;
        const slPct = entryPt.price !== 0 ? ((slPt.price - entryPt.price) / entryPt.price) * 100 : 0;
        const rr = getPositionRR(d);
        const midX = x1 + boxW / 2;
        const pillH = 20;
        const labelBgAlpha = d.showBackground === false ? 0 : bgAlpha;
        const resolveLabelFg = (bg: string): string =>
          labelBgAlpha >= 0.5
            ? getContrastTextColor(bg)
            : this._state.theme === 'dark'
            ? '#FFFFFF'
            : '#131722';

        const drawPill = (
          text: string,
          centerY: number,
          bg: string,
          borderColor?: string
        ) => {
          ctx.font = `600 10.5px ${CHART_FONT}`;
          const tw = ctx.measureText(text).width;
          const pw = tw + 14;
          const px = Math.max(4, Math.min(width - pw - 4, midX - pw / 2));
          const py = Math.max(3, Math.min(height - pillH - 3, centerY - pillH / 2));
          if (labelBgAlpha > 0) {
            ctx.globalAlpha = labelBgAlpha;
            ctx.setLineDash([]);
            ctx.fillStyle = bg;
            drawRoundedRect(ctx, px, py, pw, pillH, 4);
            ctx.fill();
            if (borderColor) {
              ctx.globalAlpha = Math.min(0.85, labelBgAlpha + 0.25);
              ctx.strokeStyle = borderColor;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }
          ctx.globalAlpha = strokeOpacity;
          ctx.fillStyle = resolveLabelFg(bg);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, px + pw / 2, py + pillH / 2 + 0.5);
        };

        const tpText = `${tpPct >= 0 ? '+' : ''}${tpPct.toFixed(2)}%`;
        const slText = `${slPct >= 0 ? '+' : ''}${slPct.toFixed(2)}%`;
        const rrLine = `R:R ${rr !== null ? rr.toFixed(2) : '—'}`;

        let midText: string;
        let midBg: string;
        let midBorder: string;
        const activeBorder = labelBgAlpha >= 0.5 ? 'rgba(255, 255, 255, 0.82)' : undefined;

        if (trade.status === 'pending') {
          midText = `Entry: ${formatPrice(entryPt.price, d.symbol)} · ${rrLine}`;
          midBg = this._state.theme === 'dark' ? '#363A45' : '#1E222D';
          midBorder = palette.borderStrong;
        } else if (trade.status === 'open') {
          midText = `${trade.pnlPct >= 0 ? '+' : ''}${trade.pnlPct.toFixed(2)}% · ${rrLine}`;
          midBg = trade.pnl >= 0 ? profitColor : stopColor;
          midBorder = activeBorder ?? midBg;
        } else if (trade.status === 'closed_tp') {
          midText = `+${Math.abs(trade.pnlPct).toFixed(2)}% · ${rrLine}`;
          midBg = profitColor;
          midBorder = activeBorder ?? midBg;
        } else if (trade.status === 'closed_sl') {
          midText = `-${Math.abs(trade.pnlPct).toFixed(2)}% · ${rrLine}`;
          midBg = stopColor;
          midBorder = activeBorder ?? midBg;
        } else {
          midText = `${trade.pnlPct >= 0 ? '+' : ''}${trade.pnlPct.toFixed(2)}% · ${rrLine}`;
          midBg = trade.pnl >= 0 ? profitColor : stopColor;
          midBorder = activeBorder ?? midBg;
        }

        if (hasTp) {
          drawPill(tpText, yTp < yEntry ? yTp - 14 : yTp + 14, profitColor);
        }
        drawPill(midText, yEntry, midBg, midBorder);
        if (hasSl) {
          drawPill(slText, ySl < yEntry ? ySl - 14 : ySl + 14, stopColor);
        }
      }
      ctx.restore();

      drawHandles();
      return;
    }

    if (d.tool === 'price_range') {
      const priceDelta = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price !== 0 ? (priceDelta / d.points[0].price) * 100 : 0;
      const isUp = priceDelta >= 0;
      const xStart = d.extendLeft ? 0 : Math.min(p1.x, p2.x);
      const xEnd = d.extendRight ? width : Math.max(p1.x, p2.x);
      const w = Math.max(2, xEnd - xStart);
      const yTop = Math.min(p1.y, p2.y);
      const yBot = Math.max(p1.y, p2.y);
      const h = Math.max(2, yBot - yTop);
      const midX = (Math.min(p1.x, p2.x) + Math.max(p1.x, p2.x)) / 2;
      const bgAlpha = Math.max(0, Math.min(0.6, (d.bgOpacity ?? 16) / 100)) * strokeOpacity;

      ctx.save();
      if (d.showBackground !== false) {
        ctx.fillStyle = hexToRgba(d.color, bgAlpha);
        ctx.fillRect(xStart, yTop, w, h);
      }

      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = Math.max(1, d.lineWidth);
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(xStart, p1.y);
      ctx.lineTo(xEnd, p1.y);
      ctx.moveTo(xStart, p2.y);
      ctx.lineTo(xEnd, p2.y);
      ctx.stroke();

      // Center vertical arrow
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1.2, d.lineWidth);
      ctx.beginPath();
      ctx.moveTo(midX, p1.y);
      ctx.lineTo(midX, p2.y);
      ctx.stroke();
      if (Math.abs(p2.y - p1.y) > 8) {
        const dir = p2.y < p1.y ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(midX - 5, p2.y + dir * 6);
        ctx.lineTo(midX, p2.y);
        ctx.lineTo(midX + 5, p2.y + dir * 6);
        ctx.stroke();
      }

      if (d.showLabels !== false) {
        const text = `${isUp ? '+' : ''}${formatPrice(priceDelta)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`;
        ctx.font = `600 11px ${CHART_FONT}`;
        const pw = ctx.measureText(text).width + 16;
        const ph = 22;
        const px = Math.max(4, Math.min(width - pw - 4, midX - pw / 2));
        const desiredY = isUp ? yTop - ph - 6 : yBot + 6;
        const py = Math.max(4, Math.min(height - ph - 4, desiredY));
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = d.color;
        drawRoundedRect(ctx, px, py, pw, ph, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = getContrastTextColor(d.color);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, px + pw / 2, py + ph / 2 + 0.5);
      }
      ctx.restore();

      drawHandles();
      return;
    }

    if (d.tool === 'date_range') {
      const x1 = Math.min(p1.x, p2.x);
      const x2 = Math.max(p1.x, p2.x);
      const w = Math.max(2, x2 - x1);
      const y1 = Math.min(p1.y, p2.y);
      const y2 = Math.max(p1.y, p2.y);
      const h = Math.max(2, y2 - y1);
      const midY = (y1 + y2) / 2;
      const midX = (x1 + x2) / 2;
      const bgAlpha = Math.max(0, Math.min(0.6, (d.bgOpacity ?? 16) / 100)) * strokeOpacity;

      ctx.save();
      if (d.showBackground !== false) {
        ctx.fillStyle = hexToRgba(d.color, bgAlpha);
        ctx.fillRect(x1, y1, w, h);
      }

      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = Math.max(1, d.lineWidth);
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(p1.x, y1);
      ctx.lineTo(p1.x, y2);
      ctx.moveTo(p2.x, y1);
      ctx.lineTo(p2.x, y2);
      ctx.stroke();

      // Center horizontal arrow
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1.2, d.lineWidth);
      ctx.beginPath();
      ctx.moveTo(p1.x, midY);
      ctx.lineTo(p2.x, midY);
      ctx.stroke();
      if (Math.abs(p2.x - p1.x) > 8) {
        const dir = p2.x > p1.x ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(p2.x + dir * 6, midY - 5);
        ctx.lineTo(p2.x, midY);
        ctx.lineTo(p2.x + dir * 6, midY + 5);
        ctx.stroke();
      }

      if (d.showLabels !== false) {
        const tLo = Math.min(d.points[0].time, d.points[1].time);
        const tHi = Math.max(d.points[0].time, d.points[1].time);
        let totalVol = 0;
        const firstIdx = findFirstCandleAtOrAfter(candles, tLo);
        const lastIdx = findLastCandleAtOrBefore(candles, tHi);
        for (let i = firstIdx; i <= lastIdx; i++) {
          const vol = candles[i].volume;
          if (vol > 0) totalVol += vol;
        }
        const barCount = Math.round((tHi - tLo) / stepSec);
        const dur = formatDuration(tHi - tLo);
        const line1 = `${barCount} bars, ${dur}`;
        const line2 = `Vol ${formatVolume(totalVol)}`;

        ctx.font = `600 10.5px ${CHART_FONT}`;
        const w1 = ctx.measureText(line1).width;
        ctx.font = `400 10px ${CHART_FONT}`;
        const w2 = ctx.measureText(line2).width;
        const pw = Math.max(w1, w2) + 18;
        const ph = 36;
        const px = Math.max(4, Math.min(width - pw - 4, midX - pw / 2));
        const desiredY = y2 + 6 + ph <= height - 4 ? y2 + 6 : y1 - ph - 6;
        const py = Math.max(4, Math.min(height - ph - 4, desiredY));
        const fg = getContrastTextColor(d.color);

        ctx.globalAlpha = 0.95;
        ctx.fillStyle = d.color;
        drawRoundedRect(ctx, px, py, pw, ph, 4);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = `600 10.5px ${CHART_FONT}`;
        ctx.fillText(line1, px + pw / 2, py + 14);
        ctx.globalAlpha = 0.9;
        ctx.font = `400 10px ${CHART_FONT}`;
        ctx.fillText(line2, px + pw / 2, py + 29);
      }
      ctx.restore();

      drawHandles();
      return;
    }

    if (d.tool === 'volume_profile') {
      const xLeft = Math.min(p1.x, p2.x);
      const xRight = Math.max(p1.x, p2.x);
      const rangeW = Math.max(12, xRight - xLeft);
      const vp = computeVolumeProfile(
        candles,
        d.points[0].time,
        d.points[1].time,
        d.vpRows ?? 24,
        d.vpValueAreaPct ?? 70
      );

      if (!vp) {
        const yTop = Math.min(p1.y, p2.y);
        const h = Math.max(24, Math.abs(p2.y - p1.y));
        ctx.save();
        ctx.strokeStyle = d.color || '#787B86';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(xLeft, yTop, rangeW, h);
        ctx.setLineDash([]);
        ctx.fillStyle = palette.textSecondary;
        ctx.font = `500 11px ${CHART_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No volume data', xLeft + rangeW / 2, yTop + h / 2);
        ctx.restore();
        drawHandles();
        return;
      }

      const yTop = series.priceToCoordinate(vp.maxPrice) ?? Math.min(p1.y, p2.y);
      const yBot = series.priceToCoordinate(vp.minPrice) ?? Math.max(p1.y, p2.y);
      const boxTop = Math.min(yTop, yBot);
      const boxH = Math.max(4, Math.abs(yBot - yTop));
      const maxBarW = Math.max(8, rangeW * (Math.max(10, Math.min(100, d.vpWidthPct ?? 30)) / 100));
      const placement = d.vpPlacement ?? 'left';
      const upColor = d.vpUpColor ?? '#2962FF';
      const downColor = d.vpDownColor ?? '#F2A900';
      const pocColor = d.vpPocColor ?? '#F23645';

      ctx.save();
      // Subtle vertical dashed range borders
      ctx.strokeStyle = palette.textSecondary;
      ctx.globalAlpha = 0.45 * strokeOpacity;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xLeft, boxTop);
      ctx.lineTo(xLeft, boxTop + boxH);
      ctx.moveTo(xRight, boxTop);
      ctx.lineTo(xRight, boxTop + boxH);
      ctx.stroke();

      if (isSelected || isDraft) {
        ctx.strokeStyle = d.color || '#2962FF';
        ctx.globalAlpha = 0.55;
        ctx.strokeRect(xLeft, boxTop, rangeW, boxH);
      }

      // Draw histogram rows (Up / Down split, VA highlighted)
      ctx.setLineDash([]);
      for (let i = 0; i < vp.rows.length; i++) {
        const row = vp.rows[i];
        if (row.totalVol <= 0 || vp.maxRowVol <= 0) continue;
        const ryTop = series.priceToCoordinate(row.priceHigh);
        const ryBot = series.priceToCoordinate(row.priceLow);
        if (ryTop === null || ryBot === null) continue;
        const rowY = Math.min(ryTop, ryBot);
        const barH = Math.max(1, Math.abs(ryBot - ryTop) - 1);
        const totalW = (row.totalVol / vp.maxRowVol) * maxBarW;
        const upW = (row.upVol / row.totalVol) * totalW;
        const downW = totalW - upW;
        const inVA = i >= vp.vaLowIdx && i <= vp.vaHighIdx;
        ctx.globalAlpha = (inVA ? 0.72 : 0.28) * strokeOpacity;

        if (placement === 'left') {
          if (upW > 0.3) {
            ctx.fillStyle = upColor;
            ctx.fillRect(xLeft, rowY, upW, barH);
          }
          if (downW > 0.3) {
            ctx.fillStyle = downColor;
            ctx.fillRect(xLeft + upW, rowY, downW, barH);
          }
        } else {
          if (upW > 0.3) {
            ctx.fillStyle = upColor;
            ctx.fillRect(xRight - upW, rowY, upW, barH);
          }
          if (downW > 0.3) {
            ctx.fillStyle = downColor;
            ctx.fillRect(xRight - totalW, rowY, downW, barH);
          }
        }
      }

      const tagX = placement === 'right' ? xLeft + 4 : xRight - 4;
      const tagAlign: CanvasTextAlign = placement === 'right' ? 'left' : 'right';

      // VAH / VAL dashed lines
      if (d.vpShowVa !== false) {
        const yVah = series.priceToCoordinate(vp.vahPrice);
        const yVal = series.priceToCoordinate(vp.valPrice);
        ctx.strokeStyle = '#787B86';
        ctx.globalAlpha = 0.65 * strokeOpacity;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        if (yVah !== null) {
          ctx.beginPath();
          ctx.moveTo(xLeft, yVah);
          ctx.lineTo(xRight, yVah);
          ctx.stroke();
          if (d.showLabels !== false) {
            ctx.setLineDash([]);
            ctx.fillStyle = palette.textSecondary;
            ctx.globalAlpha = 0.9;
            ctx.font = `600 9.5px ${CHART_FONT}`;
            ctx.textAlign = tagAlign;
            ctx.textBaseline = 'bottom';
            ctx.fillText('VAH', tagX, yVah - 2);
            ctx.setLineDash([4, 3]);
          }
        }
        if (yVal !== null) {
          ctx.strokeStyle = '#787B86';
          ctx.globalAlpha = 0.65 * strokeOpacity;
          ctx.beginPath();
          ctx.moveTo(xLeft, yVal);
          ctx.lineTo(xRight, yVal);
          ctx.stroke();
          if (d.showLabels !== false) {
            ctx.setLineDash([]);
            ctx.fillStyle = palette.textSecondary;
            ctx.globalAlpha = 0.9;
            ctx.font = `600 9.5px ${CHART_FONT}`;
            ctx.textAlign = tagAlign;
            ctx.textBaseline = 'top';
            ctx.fillText('VAL', tagX, yVal + 2);
          }
        }
      }

      // POC line
      if (d.vpShowPoc !== false) {
        const yPoc = series.priceToCoordinate(vp.pocPrice);
        if (yPoc !== null) {
          const pocEnd = d.extendRight ? width : xRight;
          ctx.strokeStyle = pocColor;
          ctx.globalAlpha = strokeOpacity;
          ctx.lineWidth = Math.max(1.5, d.lineWidth);
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(xLeft, yPoc);
          ctx.lineTo(pocEnd, yPoc);
          ctx.stroke();
          if (d.showLabels !== false) {
            ctx.fillStyle = pocColor;
            ctx.globalAlpha = 1;
            ctx.font = `700 9.5px ${CHART_FONT}`;
            ctx.textAlign = tagAlign;
            ctx.textBaseline = 'bottom';
            ctx.fillText('POC', tagX, yPoc - 2);
          }
        }
      }
      ctx.restore();

      drawHandles();
      return;
    }
  }
}
