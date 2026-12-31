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
import type { Candle, DrawingPoint, Interval, OrderSide, ThemeMode } from '../../types/trading';
import { formatPrice } from '../../utils/indicators';
import { pointToXY } from './drawingGeometry';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export type TradingLineKind = 'position' | 'limit' | 'tp' | 'sl';

export interface TradingLineItem {
  id: string;
  kind: TradingLineKind;
  broker: 'paper' | 'binance' | 'mt5';
  symbol: string;
  side: OrderSide;
  price: number;
  qty: number;
  ticket?: number;
  entryPrice?: number; // for position tp/sl pnl calculation
  leverage?: number;
  positionSide?: string;
  orderId?: string;
  algoId?: string;
  isAlgo?: boolean;
  linkedPositionId?: string;
  label: string;
  pnlText?: string;
  color: string;
  closeable?: boolean;
  draggable?: boolean;
}

export interface TradingLineDragPreview {
  mode: 'move_limit' | 'new_tpsl' | 'move_tpsl';
  lineId: string;
  kind: 'limit' | 'tp' | 'sl';
  side: OrderSide;
  entryPrice?: number;
  qty: number;
  price: number;
  label: string;
  color: string;
  warning?: string;
  snapPoint?: DrawingPoint | null;
}

export interface TradingLineHitResult {
  item: TradingLineItem;
  target: 'line' | 'closeBtn';
}

interface LineLayout {
  item: TradingLineItem;
  y: number;
  pillX: number;
  pillY: number;
  pillW: number;
  pillH: number;
  closeX: number;
  closeY: number;
  closeR: number;
  hasClose: boolean;
}

const CHART_FONT =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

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

interface AxisEntry {
  id: string;
  price: number;
  color: string;
  textColor: string;
}

class TradingLineAxisView implements ISeriesPrimitiveAxisView {
  private _entry: AxisEntry;
  private _symbol: string;
  private _getSeries: () => ISeriesApi<SeriesType> | null;
  private _getChart: () => IChartApi | null;
  private _coordinate = -10000;
  private _visible = false;

  constructor(
    entry: AxisEntry,
    symbol: string,
    getSeries: () => ISeriesApi<SeriesType> | null,
    getChart: () => IChartApi | null
  ) {
    this._entry = entry;
    this._symbol = symbol;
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
      const y = series.priceToCoordinate(this._entry.price);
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
      return (
        series?.priceFormatter().format(this._entry.price) ??
        formatPrice(this._entry.price, this._symbol)
      );
    } catch {
      return formatPrice(this._entry.price, this._symbol);
    }
  }

  textColor(): string {
    return this._entry.textColor;
  }

  backColor(): string {
    return this._entry.color;
  }

  visible(): boolean {
    return this._visible;
  }

  tickVisible(): boolean {
    return false;
  }
}

export class TradingLinesPrimitive implements ISeriesPrimitive<Time> {
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType> | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _lines: TradingLineItem[] = [];
  private _theme: ThemeMode = 'dark';
  private _symbol = '';
  private _interval: Interval = '1h';
  private _getCandles: () => Candle[] = () => [];
  private _dragPreview: TradingLineDragPreview | null = null;
  private _hoveredLineId: string | null = null;
  private _hoveredTarget: 'line' | 'closeBtn' | null = null;
  private _axisViews: TradingLineAxisView[] = [];
  private _axisSig = '';
  private _layouts: LineLayout[] = [];
  private _layoutsDirty = true;
  private _textWidthCache = new Map<string, number>();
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

  private _measureCached(ctx: CanvasRenderingContext2D, font: string, text: string): number {
    const key = `${font}\0${text}`;
    const cached = this._textWidthCache.get(key);
    if (cached !== undefined) return cached;
    const w = ctx.measureText(text).width;
    if (this._textWidthCache.size >= 256) this._textWidthCache.clear();
    this._textWidthCache.set(key, w);
    return w;
  }

  setState(
    lines: TradingLineItem[],
    theme: ThemeMode,
    symbol: string,
    interval?: Interval,
    getCandles?: () => Candle[]
  ): void {
    if (getCandles !== undefined) this._getCandles = getCandles;
    if (
      this._lines.length === 0 &&
      lines.length === 0 &&
      !this._dragPreview &&
      this._theme === theme &&
      this._symbol === symbol &&
      (interval === undefined || this._interval === interval)
    ) {
      return;
    }
    this._lines = lines;
    this._theme = theme;
    this._symbol = symbol;
    if (interval !== undefined) this._interval = interval;
    this._layoutsDirty = true;
    this._syncAxisViews(false);
    this._requestUpdate?.();
  }

  setDragPreview(preview: TradingLineDragPreview | null): void {
    this._dragPreview = preview;
    this._layoutsDirty = true;
    this._syncAxisViews(false);
    this._requestUpdate?.();
  }

  setHoveredLine(lineId: string | null, target: 'line' | 'closeBtn' | null): void {
    if (this._hoveredLineId === lineId && this._hoveredTarget === target) return;
    this._hoveredLineId = lineId;
    this._hoveredTarget = target;
    this._requestUpdate?.();
  }

  updateAllViews(): void {
    this._layoutsDirty = true;
    if (this._axisViews.length > 0 && this._chart) {
      let paneHeight = 0;
      try {
        paneHeight = this._chart.paneSize(0).height;
      } catch {
        paneHeight = 0;
      }
      for (const v of this._axisViews) v.update(paneHeight);
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViewsArray;
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this._axisViews;
  }

  private _syncAxisViews(force: boolean): void {
    const entries: AxisEntry[] = [];
    const draggingMoveId =
      this._dragPreview &&
      (this._dragPreview.mode === 'move_limit' || this._dragPreview.mode === 'move_tpsl')
        ? this._dragPreview.lineId
        : null;

    for (const l of this._lines) {
      if (!Number.isFinite(l.price) || l.price <= 0) continue;
      if (draggingMoveId && l.id === draggingMoveId) continue;
      entries.push({
        id: l.id,
        price: l.price,
        color: l.color,
        textColor: '#FFFFFF',
      });
    }
    if (this._dragPreview && Number.isFinite(this._dragPreview.price) && this._dragPreview.price > 0) {
      entries.push({
        id: `preview-${this._dragPreview.lineId}`,
        price: this._dragPreview.price,
        color: this._dragPreview.color,
        textColor: '#FFFFFF',
      });
    }

    const sig = `${this._symbol}|${entries
      .map((e) => `${e.id}:${e.price}:${e.color}`)
      .join(';')}`;
    if (!force && sig === this._axisSig) return;
    this._axisSig = sig;

    const getSeries = () => this._series;
    const getChart = () => this._chart;
    this._axisViews = entries.map((e) => {
      const v = new TradingLineAxisView(e, this._symbol, getSeries, getChart);
      v.update();
      return v;
    });
  }

  private _computeLayouts(): void {
    this._layoutsDirty = false;
    const chart = this._chart;
    const series = this._series;
    if (!chart || !series) {
      this._layouts = [];
      return;
    }
    let width = 0;
    let height = 0;
    try {
      const sz = chart.paneSize(0);
      width = sz.width;
      height = sz.height;
    } catch {
      this._layouts = [];
      return;
    }
    if (width <= 0 || height <= 0) {
      this._layouts = [];
      return;
    }

    // Approximate width using a shared formula consistent with drawing; exact x adjusted in _draw
    const layouts: LineLayout[] = [];
    const pillH = 20;
    const rightMargin = 8;

    for (const item of this._lines) {
      if (!Number.isFinite(item.price) || item.price <= 0) continue;
      const y = series.priceToCoordinate(item.price);
      if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) continue;
      const hasClose = Boolean(item.closeable);
      const textStr = item.pnlText ? `${item.label}  ${item.pnlText}` : item.label;
      const estW = Math.max(70, Math.min(width - 40, textStr.length * 6.5 + (hasClose ? 34 : 16)));
      const pillX = Math.max(6, width - estW - rightMargin);
      const pillY = y - pillH / 2;
      const closeR = 8;
      const closeX = pillX + estW - 11;
      const closeY = y;
      layouts.push({
        item,
        y,
        pillX,
        pillY,
        pillW: estW,
        pillH,
        closeX,
        closeY,
        closeR,
        hasClose,
      });
    }
    this._layouts = layouts;
  }

  hitTestLines(x: number, y: number): TradingLineHitResult | null {
    const chart = this._chart;
    const series = this._series;
    if (!chart || !series || this._lines.length === 0) return null;
    if (this._layoutsDirty) {
      this._computeLayouts();
    }

    // Check close buttons first on last computed exact layouts
    for (let i = this._layouts.length - 1; i >= 0; i--) {
      const l = this._layouts[i];
      if (l.hasClose && Math.hypot(x - l.closeX, y - l.closeY) <= l.closeR + 3) {
        return { item: l.item, target: 'closeBtn' };
      }
    }

    // Check pills next
    for (let i = this._layouts.length - 1; i >= 0; i--) {
      const l = this._layouts[i];
      if (
        x >= l.pillX - 2 &&
        x <= l.pillX + l.pillW + 2 &&
        y >= l.pillY - 2 &&
        y <= l.pillY + l.pillH + 2
      ) {
        return { item: l.item, target: 'line' };
      }
    }

    // Check horizontal lines (position lines prioritized over tp/sl/limit when overlapping)
    let best: { item: TradingLineItem; dist: number; priority: number } | null = null;
    for (const item of this._lines) {
      if (!Number.isFinite(item.price) || item.price <= 0) continue;
      const ly = series.priceToCoordinate(item.price);
      if (ly === null || !Number.isFinite(ly)) continue;
      const dist = Math.abs(y - ly);
      if (dist <= 6) {
        const priority = item.kind === 'position' ? 3 : item.kind === 'limit' ? 2 : 1;
        if (
          !best ||
          priority > best.priority ||
          (priority === best.priority && dist < best.dist)
        ) {
          best = { item, dist, priority };
        }
      }
    }
    if (best) {
      return { item: best.item, target: 'line' };
    }
    return null;
  }

  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    const hit = this.hitTestLines(x, y);
    if (!hit) return null;
    if (hit.target === 'closeBtn') {
      return {
        cursorStyle: 'pointer',
        externalId: `trading-close:${hit.item.id}`,
        zOrder: 'top',
        distance: 0,
        hitTestPriority: 4,
        itemType: 'primitive',
      };
    }
    if (hit.item.draggable) {
      return {
        cursorStyle: 'ns-resize',
        externalId: `trading-line:${hit.item.id}`,
        zOrder: 'top',
        distance: 2,
        hitTestPriority: 2,
        itemType: 'primitive',
      };
    }
    return null;
  }

  private _draw(target: CanvasRenderTarget): void {
    const chart = this._chart;
    const series = this._series;
    if (!chart || !series) return;
    if (this._lines.length === 0 && !this._dragPreview) return;

    const isDark = this._theme === 'dark';
    const preview = this._dragPreview;
    const movingId =
      preview && (preview.mode === 'move_limit' || preview.mode === 'move_tpsl')
        ? preview.lineId
        : null;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { width, height } = mediaSize;
      if (width <= 0 || height <= 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();

      const nextLayouts: LineLayout[] = [];
      const pillH = 20;
      const rightMargin = 8;

      for (const item of this._lines) {
        if (!Number.isFinite(item.price) || item.price <= 0) continue;
        const yRaw = series.priceToCoordinate(item.price);
        if (yRaw === null || !Number.isFinite(yRaw) || yRaw < -24 || yRaw > height + 24) continue;
        const y = snapHalf(yRaw);
        const isBeingMoved = movingId === item.id;
        const isHovered = this._hoveredLineId === item.id;
        const isCloseHovered = isHovered && this._hoveredTarget === 'closeBtn';

        // Draw horizontal line
        ctx.save();
        ctx.strokeStyle = item.color;
        ctx.globalAlpha = isBeingMoved ? 0.35 : isHovered ? 1 : 0.9;
        ctx.lineWidth = item.kind === 'position' ? (isHovered ? 2.5 : 2) : isHovered ? 1.5 : 1;
        if (item.kind === 'limit') ctx.setLineDash([6, 4]);
        else if (item.kind === 'tp' || item.kind === 'sl') ctx.setLineDash([3, 3]);
        else ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.restore();

        // Measure exact pill
        const pillFont = `600 10.5px ${CHART_FONT}`;
        ctx.font = pillFont;
        const labelW = this._measureCached(ctx, pillFont, item.label);
        const pnlW = item.pnlText ? this._measureCached(ctx, pillFont, item.pnlText) + 8 : 0;
        const hasClose = Boolean(item.closeable);
        const closeBoxW = hasClose ? 20 : 0;
        const pillW = Math.ceil(labelW + pnlW + 14 + closeBoxW);
        const pillX = Math.max(6, Math.round(width - pillW - rightMargin));
        const pillY = Math.round(yRaw - pillH / 2);

        const bg = isDark ? 'rgba(26, 30, 41, 0.95)' : 'rgba(255, 255, 255, 0.96)';
        ctx.save();
        ctx.globalAlpha = isBeingMoved ? 0.45 : 1;
        ctx.fillStyle = bg;
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 4);
        ctx.fill();
        ctx.lineWidth = isHovered ? 1.5 : 1;
        ctx.strokeStyle = item.color;
        ctx.stroke();

        // Left colored accent pill strip
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.moveTo(pillX + 3, pillY);
        ctx.lineTo(pillX + 4, pillY);
        ctx.lineTo(pillX + 4, pillY + pillH);
        ctx.lineTo(pillX + 3, pillY + pillH);
        ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - 3);
        ctx.lineTo(pillX, pillY + 3);
        ctx.quadraticCurveTo(pillX, pillY, pillX + 3, pillY);
        ctx.closePath();
        ctx.fill();

        // Label text
        ctx.font = `600 10.5px ${CHART_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isDark ? '#F0F3FA' : '#131722';
        ctx.fillText(item.label, pillX + 9, pillY + pillH / 2 + 0.5);

        // PnL text
        if (item.pnlText) {
          ctx.fillStyle = item.pnlText.startsWith('+')
            ? '#089981'
            : item.pnlText.startsWith('-')
            ? '#F23645'
            : item.color;
          ctx.fillText(item.pnlText, pillX + 9 + labelW + 6, pillY + pillH / 2 + 0.5);
        }

        // Close [×] button
        const closeX = pillX + pillW - 10;
        const closeY = pillY + pillH / 2;
        if (hasClose) {
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(pillX + pillW - closeBoxW, pillY + 3);
          ctx.lineTo(pillX + pillW - closeBoxW, pillY + pillH - 3);
          ctx.stroke();

          if (isCloseHovered) {
            ctx.fillStyle = 'rgba(242, 54, 69, 0.25)';
            ctx.beginPath();
            ctx.arc(closeX, closeY, 7.5, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.strokeStyle = isCloseHovered ? '#F23645' : isDark ? '#B2B5BE' : '#6A6D78';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(closeX - 3, closeY - 3);
          ctx.lineTo(closeX + 3, closeY + 3);
          ctx.moveTo(closeX + 3, closeY - 3);
          ctx.lineTo(closeX - 3, closeY + 3);
          ctx.stroke();
        }
        ctx.restore();

        // Subtle MT5 drag hint when hovering filled position entry line (and not dragging)
        if (isHovered && !preview && item.kind === 'position' && item.draggable) {
          const hint =
            item.side === 'buy'
              ? 'Kéo ↑ đặt TP · Kéo ↓ đặt SL'
              : 'Kéo ↓ đặt TP · Kéo ↑ đặt SL';
          ctx.save();
          ctx.font = `500 10px ${CHART_FONT}`;
          const hw = ctx.measureText(hint).width + 14;
          const hx = Math.max(8, pillX - hw - 8);
          const hy = pillY + 1;
          if (hx >= 8) {
            ctx.fillStyle = isDark ? 'rgba(30, 34, 45, 0.92)' : 'rgba(240, 243, 250, 0.95)';
            drawRoundedRect(ctx, hx, hy, hw, 18, 4);
            ctx.fill();
            ctx.strokeStyle = isDark ? '#363A45' : '#D1D4DC';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = isDark ? '#D1D4DC' : '#434651';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(hint, hx + hw / 2, hy + 9.5);
          }
          ctx.restore();
        }

        nextLayouts.push({
          item,
          y: yRaw,
          pillX,
          pillY,
          pillW,
          pillH,
          closeX,
          closeY,
          closeR: 8,
          hasClose,
        });
      }

      this._layouts = nextLayouts;
      this._layoutsDirty = false;

      // Active Drag Preview (MT5 TP/SL drag or Move Limit Order)
      if (preview && Number.isFinite(preview.price) && preview.price > 0) {
        const pyRaw = series.priceToCoordinate(preview.price);
        if (pyRaw !== null && Number.isFinite(pyRaw)) {
          const py = snapHalf(pyRaw);
          ctx.save();

          // Vertical guide line between entry and preview for TP/SL drag
          if (preview.entryPrice && preview.entryPrice > 0) {
            const eyRaw = series.priceToCoordinate(preview.entryPrice);
            if (eyRaw !== null && Number.isFinite(eyRaw)) {
              const guideX = Math.max(24, width - 280);
              ctx.strokeStyle = preview.color;
              ctx.globalAlpha = 0.25;
              ctx.fillStyle = preview.color;
              const rectY = Math.min(eyRaw, pyRaw);
              const rectH = Math.max(1, Math.abs(pyRaw - eyRaw));
              ctx.fillRect(0, rectY, width, rectH);

              ctx.globalAlpha = 0.8;
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(snapHalf(guideX), eyRaw);
              ctx.lineTo(snapHalf(guideX), pyRaw);
              ctx.stroke();
            }
          }

          // Preview horizontal line
          ctx.globalAlpha = 1;
          ctx.strokeStyle = preview.color;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(0, py);
          ctx.lineTo(width, py);
          ctx.stroke();

          // Preview pill badge
          ctx.setLineDash([]);
          ctx.font = `700 11px ${CHART_FONT}`;
          const tw = ctx.measureText(preview.label).width;
          const warnW = preview.warning ? ctx.measureText(preview.warning).width + 12 : 0;
          const pw = Math.ceil(tw + 20);
          const ph = 24;
          const px = Math.max(8, Math.min(width - pw - 10, width - pw - 12));
          const boxY = Math.max(4, Math.min(height - ph - 4, pyRaw - ph / 2));
          ctx.fillStyle = preview.color;
          drawRoundedRect(ctx, px, boxY, pw, ph, 4);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(preview.label, px + pw / 2, boxY + ph / 2 + 0.5);

          if (preview.warning) {
            const wx = Math.max(8, px - warnW - 8);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.94)';
            drawRoundedRect(ctx, wx, boxY + 2, warnW, 20, 4);
            ctx.fill();
            ctx.fillStyle = '#131722';
            ctx.font = `600 10px ${CHART_FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(preview.warning, wx + warnW / 2, boxY + 12.5);
          }

          // Blue magnet snap dot indicator matching DrawingsPrimitive
          if (preview.snapPoint) {
            const candles = this._getCandles();
            const snapXY = pointToXY(
              preview.snapPoint,
              chart,
              series,
              candles,
              INTERVAL_SECONDS[this._interval]
            );
            if (snapXY) {
              ctx.globalAlpha = 1;
              ctx.beginPath();
              ctx.arc(snapXY.x, snapXY.y, 9, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(41, 98, 255, 0.22)';
              ctx.fill();
              ctx.beginPath();
              ctx.arc(snapXY.x, snapXY.y, 5, 0, Math.PI * 2);
              ctx.fillStyle = '#2962FF';
              ctx.fill();
              ctx.beginPath();
              ctx.arc(snapXY.x, snapXY.y, 2.5, 0, Math.PI * 2);
              ctx.fillStyle = isDark ? '#131722' : '#ffffff';
              ctx.fill();
            }
          }

          ctx.restore();
        }
      }

      ctx.restore();
    });
  }
}
