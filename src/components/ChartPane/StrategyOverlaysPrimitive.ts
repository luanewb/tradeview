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
import type { Candle } from '../../types/trading';
import type { PineTradeMarker } from '../../utils/pineEngine';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export interface OverlayShapeSeries {
  style: string;
  location: 'belowbar' | 'abovebar' | 'top' | 'bottom' | 'absolute';
  color: string;
  textColor: string;
  text: string;
  points: { time: number; color?: string }[];
}

export interface OverlayTradeGroup {
  markers: PineTradeMarker[];
  showSignalLabels: boolean;
  showQuantity: boolean;
}

export interface StrategyOverlaysData {
  candlesByTime: Map<number, Candle>;
  shapes: OverlayShapeSeries[];
  tradeGroups: OverlayTradeGroup[];
  theme: 'dark' | 'light';
}

interface PreparedShapeSeries {
  sNorm: string;
  isLabelUp: boolean;
  isLabelDown: boolean;
  hasText: boolean;
  location: OverlayShapeSeries['location'];
  color: string;
  textColor: string;
  text: string;
  points: { time: number; color?: string }[];
}

interface PreparedTradeItem {
  isClose: boolean;
  isAbove: boolean;
  color: string;
  price: number;
  lines: string[];
}

interface PreparedTradeBucket {
  time: number;
  items: PreparedTradeItem[];
}

const SHAPE_LABEL_FONT =
  '700 10px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
const SHAPE_TEXT_FONT =
  '500 10px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
const TRADE_FONT =
  '500 10.5px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
const MAX_TEXT_WIDTH_CACHE = 512;

function formatTradeQty(qty: number, sign: '+' | '-'): string {
  const abs = Math.abs(qty);
  if (!Number.isFinite(abs) || abs === 0) return '';
  let str: string;
  if (abs >= 100) str = abs.toFixed(2);
  else if (abs >= 1) str = abs.toFixed(3);
  else str = abs.toFixed(4);
  str = str.replace(/\.?0+$/, '');
  return `${sign}${str}`;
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

function drawTradeArrowFast(
  ctx: CanvasRenderingContext2D,
  x: number,
  tipY: number,
  dir: 'up' | 'down',
  color: string,
  withCloseCap: boolean
): void {
  const headH = 5;
  const headW = 4.5;
  const shaftH = 7;
  const shaftW = 2.6;

  ctx.fillStyle = color;
  if (dir === 'up') {
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x - headW, tipY + headH);
    ctx.lineTo(x - shaftW / 2, tipY + headH);
    ctx.lineTo(x - shaftW / 2, tipY + headH + shaftH);
    ctx.lineTo(x + shaftW / 2, tipY + headH + shaftH);
    ctx.lineTo(x + shaftW / 2, tipY + headH);
    ctx.lineTo(x + headW, tipY + headH);
    ctx.closePath();
    ctx.fill();
    if (withCloseCap) {
      ctx.fillRect(x - 4.5, tipY + headH + shaftH - 1.5, 9, 2.4);
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x - headW, tipY - headH);
    ctx.lineTo(x - shaftW / 2, tipY - headH);
    ctx.lineTo(x - shaftW / 2, tipY - headH - shaftH);
    ctx.lineTo(x + shaftW / 2, tipY - headH - shaftH);
    ctx.lineTo(x + shaftW / 2, tipY - headH);
    ctx.lineTo(x + headW, tipY - headH);
    ctx.closePath();
    ctx.fill();
    if (withCloseCap) {
      ctx.fillRect(x - 4.5, tipY - headH - shaftH - 0.9, 9, 2.4);
    }
  }
}

function drawExecutionTriangleFast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: 'left' | 'right',
  color: string
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  if (side === 'left') {
    ctx.moveTo(x - 5, y - 3);
    ctx.lineTo(x, y);
    ctx.lineTo(x - 5, y + 3);
  } else {
    ctx.moveTo(x + 5, y - 3);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 5, y + 3);
  }
  ctx.closePath();
  ctx.fill();
}

function isSortedByTime<T extends { time: number }>(arr: T[]): boolean {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].time < arr[i - 1].time) return false;
  }
  return true;
}

function prepareShapes(shapes: OverlayShapeSeries[]): PreparedShapeSeries[] {
  return shapes.map((sh) => {
    const sNorm = sh.style.replace(/^shape\./, '').toLowerCase();
    return {
      sNorm,
      isLabelUp: sNorm === 'labelup',
      isLabelDown: sNorm === 'labeldown',
      hasText: sh.text.length > 0,
      location: sh.location,
      color: sh.color,
      textColor: sh.textColor,
      text: sh.text,
      points: isSortedByTime(sh.points) ? sh.points : [...sh.points].sort((a, b) => a.time - b.time),
    };
  });
}

function prepareTradeGroups(tradeGroups: OverlayTradeGroup[]): PreparedTradeBucket[][] {
  return tradeGroups.map((group) => {
    if (group.markers.length === 0) return [];
    const sorted = isSortedByTime(group.markers)
      ? group.markers
      : [...group.markers].sort((a, b) => a.time - b.time);

    const buckets: PreparedTradeBucket[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const m = sorted[i];
      const isClose = m.kind === 'close_long' || m.kind === 'close_short';
      const isAbove = m.kind === 'close_long' || m.kind === 'entry_short';
      const color = isClose
        ? '#B535F6'
        : m.kind === 'entry_long'
        ? '#2962FF'
        : '#F23645';

      const lines: string[] = [];
      if (group.showSignalLabels && m.text) {
        lines.push(m.text);
      }
      if (group.showQuantity && m.qty > 0) {
        const sign: '+' | '-' =
          m.kind === 'entry_long' || m.kind === 'close_short' ? '+' : '-';
        const qtyStr = formatTradeQty(m.qty, sign);
        if (qtyStr) lines.push(qtyStr);
      }

      const item: PreparedTradeItem = { isClose, isAbove, color, price: m.price, lines };
      const lastBucket = buckets.length > 0 ? buckets[buckets.length - 1] : null;
      if (lastBucket && lastBucket.time === m.time) {
        lastBucket.items.push(item);
      } else {
        buckets.push({ time: m.time, items: [item] });
      }
    }

    for (let i = 0; i < buckets.length; i++) {
      const items = buckets[i].items;
      if (items.length > 1) {
        items.sort((a, b) => (a.isClose ? 0 : 1) - (b.isClose ? 0 : 1));
      }
    }

    return buckets;
  });
}

function findTimeSlice<T extends { time: number }>(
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

export class StrategyOverlaysPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private candlesByTime: Map<number, Candle>;
  private theme: 'dark' | 'light';
  private preparedShapes: PreparedShapeSeries[] = [];
  private preparedTradeGroups: PreparedTradeBucket[][] = [];
  private textWidthCache = new Map<string, number>();
  private aboveY = new Map<number, number>();
  private belowY = new Map<number, number>();
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly paneView: IPrimitivePaneView;
  private readonly paneViewsArray: readonly IPrimitivePaneView[];

  constructor(data: StrategyOverlaysData) {
    this.candlesByTime = data.candlesByTime;
    this.theme = data.theme;
    this.preparedShapes = prepareShapes(data.shapes);
    this.preparedTradeGroups = prepareTradeGroups(data.tradeGroups);
    this.renderer = {
      draw: (target: CanvasRenderTarget) => this.draw(target),
    };
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'top',
      renderer: () => this.renderer,
    };
    this.paneViewsArray = [this.paneView];
  }

  private measureCached(ctx: CanvasRenderingContext2D, fontStr: string, text: string): number {
    const key = `${fontStr}\0${text}`;
    const cached = this.textWidthCache.get(key);
    if (cached !== undefined) return cached;
    const w = ctx.measureText(text).width;
    if (this.textWidthCache.size >= MAX_TEXT_WIDTH_CACHE) {
      this.textWidthCache.clear();
    }
    this.textWidthCache.set(key, w);
    return w;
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

  updateData(data: StrategyOverlaysData): void {
    this.candlesByTime = data.candlesByTime;
    this.theme = data.theme;
    this.preparedShapes = prepareShapes(data.shapes);
    this.preparedTradeGroups = prepareTradeGroups(data.tradeGroups);
    this.requestUpdate?.();
  }

  setTheme(theme: 'dark' | 'light'): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsArray;
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series) return;
    const preparedShapes = this.preparedShapes;
    const preparedTradeGroups = this.preparedTradeGroups;
    if (preparedShapes.length === 0 && preparedTradeGroups.length === 0) return;

    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();
    const candlesByTime = this.candlesByTime;
    const theme = this.theme;
    const aboveY = this.aboveY;
    const belowY = this.belowY;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const w = mediaSize.width;
      const h = mediaSize.height;
      if (w <= 0 || h <= 0) return;

      const c0Raw = timeScale.logicalToCoordinate(0 as Logical);
      const c1Raw = timeScale.logicalToCoordinate(1 as Logical);
      const barSpacing =
        c0Raw !== null && c1Raw !== null && Math.abs(Number(c1Raw) - Number(c0Raw)) > 0
          ? Math.abs(Number(c1Raw) - Number(c0Raw))
          : Number(timeScale.options().barSpacing) || 7;
      const halfBar = Math.max(2, Math.min(10, barSpacing * 0.42));
      const showShapeText = barSpacing >= 2.5;
      const showTradeText = barSpacing >= 3.5;
      const labelColor = theme === 'dark' ? '#D1D4DC' : '#131722';
      const haloColor =
        theme === 'dark' ? 'rgba(19, 23, 34, 0.88)' : 'rgba(255, 255, 255, 0.90)';

      const visRange = timeScale.getVisibleRange();
      const visFrom =
        visRange && typeof visRange.from === 'number' && Number.isFinite(visRange.from)
          ? visRange.from
          : null;
      const visTo =
        visRange && typeof visRange.to === 'number' && Number.isFinite(visRange.to)
          ? visRange.to
          : null;

      aboveY.clear();
      belowY.clear();

      const ensureBarAnchors = (time: number): boolean => {
        if (aboveY.has(time)) return true;
        const c = candlesByTime.get(time);
        if (!c) return false;
        const yHighRaw = series.priceToCoordinate(c.high);
        const yLowRaw = series.priceToCoordinate(c.low);
        if (yHighRaw === null || yLowRaw === null) return false;
        const yHigh = Number(yHighRaw);
        const yLow = Number(yLowRaw);
        if (!Number.isFinite(yHigh) || !Number.isFinite(yLow)) return false;
        aboveY.set(time, Math.min(yHigh, yLow) - 6);
        belowY.set(time, Math.max(yHigh, yLow) + 6);
        return true;
      };

      // ============================================================
      // Pass 1: Plotshapes (closest to candle)
      // ============================================================
      if (preparedShapes.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = 3;
        ctx.strokeStyle = haloColor;

        for (let si = 0; si < preparedShapes.length; si++) {
          const shape = preparedShapes[si];
          if (shape.points.length === 0) continue;
          const [ptStart, ptEnd] = findTimeSlice(shape.points, visFrom, visTo, 3);
          if (ptEnd < ptStart) continue;

          const sNorm = shape.sNorm;
          const isLabelUp = shape.isLabelUp;
          const isLabelDown = shape.isLabelDown;
          const hasText = shape.hasText;
          let pillW = 26;
          if (isLabelUp || isLabelDown) {
            ctx.font = SHAPE_LABEL_FONT;
            const measured = hasText ? this.measureCached(ctx, SHAPE_LABEL_FONT, shape.text) : 0;
            pillW = Math.max(26, Math.ceil(measured + 10));
          } else if (hasText && showShapeText) {
            ctx.font = SHAPE_TEXT_FONT;
            ctx.lineWidth = 3;
            ctx.strokeStyle = haloColor;
          }

          const pillH = 16;
          const ptrH = 4;
          const txtCol = shape.textColor || '#FFFFFF';
          const shapeColor = shape.color;

          for (let pi = ptStart; pi <= ptEnd; pi++) {
            const pt = shape.points[pi];
            const xRaw = timeScale.timeToCoordinate(pt.time as Time);
            if (xRaw === null) continue;
            const x = Number(xRaw);
            if (!Number.isFinite(x) || x < -60 || x > w + 60) continue;

            const col = pt.color || shapeColor;
            let anchorY: number | null = null;
            let placedAbove = false;
            if (shape.location === 'top') {
              anchorY = 14;
              placedAbove = false;
            } else if (shape.location === 'bottom') {
              anchorY = h - 14;
              placedAbove = true;
            } else if (shape.location === 'absolute') {
              const c = candlesByTime.get(pt.time);
              if (!c) continue;
              const cy = series.priceToCoordinate(c.close);
              if (cy === null) continue;
              anchorY = Number(cy);
            } else if (shape.location === 'abovebar') {
              if (!ensureBarAnchors(pt.time)) continue;
              anchorY = aboveY.get(pt.time)!;
              placedAbove = true;
            } else {
              if (!ensureBarAnchors(pt.time)) continue;
              anchorY = belowY.get(pt.time)!;
              placedAbove = false;
            }
            if (!Number.isFinite(anchorY)) continue;

            if (isLabelUp || isLabelDown) {
              if (isLabelUp) {
                const tipY = shape.location === 'abovebar' ? anchorY - pillH - ptrH : anchorY;
                const boxY = tipY + ptrH;
                const boxX = x - pillW / 2;

                ctx.fillStyle = col;
                drawRoundedRect(ctx, boxX, boxY, pillW, pillH, 3);
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(x, tipY);
                ctx.lineTo(x - 4, boxY + 0.5);
                ctx.lineTo(x + 4, boxY + 0.5);
                ctx.closePath();
                ctx.fill();

                if (hasText) {
                  ctx.fillStyle = txtCol;
                  ctx.fillText(shape.text, x, boxY + pillH / 2 + 0.5);
                }

                if (shape.location === 'belowbar') {
                  belowY.set(pt.time, anchorY + 22);
                } else if (shape.location === 'abovebar') {
                  aboveY.set(pt.time, anchorY - 22);
                }
              } else {
                const tipY = shape.location === 'belowbar' ? anchorY + pillH + ptrH : anchorY;
                const boxY = tipY - ptrH - pillH;
                const boxX = x - pillW / 2;

                ctx.fillStyle = col;
                drawRoundedRect(ctx, boxX, boxY, pillW, pillH, 3);
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(x, tipY);
                ctx.lineTo(x - 4, boxY + pillH - 0.5);
                ctx.lineTo(x + 4, boxY + pillH - 0.5);
                ctx.closePath();
                ctx.fill();

                if (hasText) {
                  ctx.fillStyle = txtCol;
                  ctx.fillText(shape.text, x, boxY + pillH / 2 + 0.5);
                }

                if (shape.location === 'abovebar') {
                  aboveY.set(pt.time, anchorY - 22);
                } else if (shape.location === 'belowbar') {
                  belowY.set(pt.time, anchorY + 22);
                }
              }
              continue;
            }

            // Non-label shapes
            const iconSize = 9;
            const iconCy = placedAbove ? anchorY - iconSize / 2 : anchorY + iconSize / 2;

            ctx.fillStyle = col;
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.6;

            switch (sNorm) {
              case 'triangleup':
              case 'arrowup':
                ctx.beginPath();
                ctx.moveTo(x, iconCy - 4.5);
                ctx.lineTo(x - 4.5, iconCy + 4.5);
                ctx.lineTo(x + 4.5, iconCy + 4.5);
                ctx.closePath();
                ctx.fill();
                break;
              case 'triangledown':
              case 'arrowdown':
                ctx.beginPath();
                ctx.moveTo(x, iconCy + 4.5);
                ctx.lineTo(x - 4.5, iconCy - 4.5);
                ctx.lineTo(x + 4.5, iconCy - 4.5);
                ctx.closePath();
                ctx.fill();
                break;
              case 'square':
                ctx.fillRect(x - 4, iconCy - 4, 8, 8);
                break;
              case 'diamond':
                ctx.beginPath();
                ctx.moveTo(x, iconCy - 5);
                ctx.lineTo(x + 5, iconCy);
                ctx.lineTo(x, iconCy + 5);
                ctx.lineTo(x - 5, iconCy);
                ctx.closePath();
                ctx.fill();
                break;
              case 'cross':
                ctx.beginPath();
                ctx.moveTo(x - 4, iconCy);
                ctx.lineTo(x + 4, iconCy);
                ctx.moveTo(x, iconCy - 4);
                ctx.lineTo(x, iconCy + 4);
                ctx.stroke();
                break;
              case 'xcross':
                ctx.beginPath();
                ctx.moveTo(x - 3.5, iconCy - 3.5);
                ctx.lineTo(x + 3.5, iconCy + 3.5);
                ctx.moveTo(x + 3.5, iconCy - 3.5);
                ctx.lineTo(x - 3.5, iconCy + 3.5);
                ctx.stroke();
                break;
              case 'flag':
                ctx.beginPath();
                ctx.moveTo(x - 3, iconCy + 4.5);
                ctx.lineTo(x - 3, iconCy - 4.5);
                ctx.stroke();
                ctx.fillRect(x - 3, iconCy - 4.5, 7, 5);
                break;
              case 'circle':
              default:
                ctx.beginPath();
                ctx.arc(x, iconCy, 4, 0, Math.PI * 2);
                ctx.fill();
                break;
            }

            let advance = 18;
            if (hasText && showShapeText) {
              const textY = placedAbove ? iconCy - 10 : iconCy + 11;
              ctx.lineWidth = 3;
              ctx.strokeStyle = haloColor;
              ctx.strokeText(shape.text, x, textY);
              ctx.fillText(shape.text, x, textY);
              advance = 26;
            }

            if (shape.location === 'abovebar') {
              aboveY.set(pt.time, anchorY - advance);
            } else if (shape.location === 'belowbar') {
              belowY.set(pt.time, anchorY + advance);
            }
          }
        }
        ctx.restore();
      }

      // ============================================================
      // Pass 2: Strategy Trade Markers (Close Position + Entry)
      // ============================================================
      if (preparedTradeGroups.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = TRADE_FONT;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = 3;
        ctx.strokeStyle = haloColor;

        const lineH = 12.5;
        const arrowTotalH = 12;

        for (let gi = 0; gi < preparedTradeGroups.length; gi++) {
          const buckets = preparedTradeGroups[gi];
          if (buckets.length === 0) continue;

          const [bStart, bEnd] = findTimeSlice(buckets, visFrom, visTo, 3);
          for (let bi = bStart; bi <= bEnd; bi++) {
            const bucket = buckets[bi];
            const xRaw = timeScale.timeToCoordinate(bucket.time as Time);
            if (xRaw === null) continue;
            const x = Number(xRaw);
            if (!Number.isFinite(x) || x < -80 || x > w + 80) continue;

            const time = bucket.time;
            const items = bucket.items;
            for (let mi = 0; mi < items.length; mi++) {
              const m = items[mi];
              // Price-level execution triangle marker
              const pyRaw = series.priceToCoordinate(m.price);
              if (pyRaw !== null) {
                const py = Number(pyRaw);
                if (Number.isFinite(py)) {
                  if (m.isClose) {
                    drawExecutionTriangleFast(ctx, x + halfBar + 1, py, 'right', '#B535F6');
                  } else {
                    drawExecutionTriangleFast(ctx, x - halfBar - 1, py, 'left', m.color);
                  }
                }
              }

              if (!ensureBarAnchors(time)) continue;
              const lines = showTradeText ? m.lines : null;
              const lineCount = lines ? lines.length : 0;
              const textBlockH = lineCount > 0 ? lineCount * lineH + 2 : 0;

              if (m.isAbove) {
                const curY = aboveY.get(time)!;
                drawTradeArrowFast(ctx, x, curY, 'down', m.color, m.isClose);
                if (lineCount > 0 && lines) {
                  let textY = curY - arrowTotalH - 8;
                  ctx.fillStyle = labelColor;
                  for (let li = lineCount - 1; li >= 0; li--) {
                    ctx.strokeText(lines[li], x, textY);
                    ctx.fillText(lines[li], x, textY);
                    textY -= lineH;
                  }
                }
                aboveY.set(time, curY - arrowTotalH - textBlockH - 5);
              } else {
                const curY = belowY.get(time)!;
                drawTradeArrowFast(ctx, x, curY, 'up', m.color, m.isClose);
                if (lineCount > 0 && lines) {
                  let textY = curY + arrowTotalH + 9;
                  ctx.fillStyle = labelColor;
                  for (let li = 0; li < lineCount; li++) {
                    ctx.strokeText(lines[li], x, textY);
                    ctx.fillText(lines[li], x, textY);
                    textY += lineH;
                  }
                }
                belowY.set(time, curY + arrowTotalH + textBlockH + 5);
              }
            }
          }
        }
        ctx.restore();
      }

      aboveY.clear();
      belowY.clear();
    });
  }
}
