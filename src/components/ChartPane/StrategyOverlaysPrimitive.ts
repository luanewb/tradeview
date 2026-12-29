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

function drawTradeArrow(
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

  ctx.save();
  ctx.fillStyle = color;

  if (dir === 'up') {
    // Arrow points UP toward candle (tipY is top)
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
      // Horizontal close-bar cap across the bottom tail
      const capY = tipY + headH + shaftH;
      ctx.fillRect(x - 4.5, capY - 1.5, 9, 2.4);
    }
  } else {
    // Arrow points DOWN toward candle (tipY is bottom)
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
      // Horizontal close-bar cap across the top tail
      const capY = tipY - headH - shaftH;
      ctx.fillRect(x - 4.5, capY - 0.9, 9, 2.4);
    }
  }
  ctx.restore();
}

function drawExecutionTriangle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: 'left' | 'right',
  color: string
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  if (side === 'left') {
    // Right-pointing triangle (▸) positioned just left of the bar
    ctx.moveTo(x - 5, y - 3);
    ctx.lineTo(x, y);
    ctx.lineTo(x - 5, y + 3);
  } else {
    // Left-pointing triangle (◂) positioned just right of the bar
    ctx.moveTo(x + 5, y - 3);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 5, y + 3);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  haloColor: string
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = 3;
  ctx.strokeStyle = haloColor;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function isSortedByTime<T extends { time: number }>(arr: T[]): boolean {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].time < arr[i - 1].time) return false;
  }
  return true;
}

function normalizeOverlaysData(data: StrategyOverlaysData): StrategyOverlaysData {
  let shapesChanged = false;
  const shapes = data.shapes.map((sh) => {
    if (isSortedByTime(sh.points)) return sh;
    shapesChanged = true;
    return { ...sh, points: [...sh.points].sort((a, b) => a.time - b.time) };
  });
  let groupsChanged = false;
  const tradeGroups = data.tradeGroups.map((g) => {
    if (isSortedByTime(g.markers)) return g;
    groupsChanged = true;
    return { ...g, markers: [...g.markers].sort((a, b) => a.time - b.time) };
  });
  if (!shapesChanged && !groupsChanged) return data;
  return { ...data, shapes, tradeGroups };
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
  private data: StrategyOverlaysData;
  private paneView: IPrimitivePaneView;

  constructor(data: StrategyOverlaysData) {
    this.data = normalizeOverlaysData(data);
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'top',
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

  updateData(data: StrategyOverlaysData): void {
    this.data = normalizeOverlaysData(data);
    this.requestUpdate?.();
  }

  setTheme(theme: 'dark' | 'light'): void {
    if (this.data.theme === theme) return;
    this.data = { ...this.data, theme };
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series) return;
    const { candlesByTime, shapes, tradeGroups, theme } = this.data;
    if (shapes.length === 0 && tradeGroups.length === 0) return;

    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const w = mediaSize.width;
      const h = mediaSize.height;
      if (w <= 0 || h <= 0) return;

      const barSpacing = Number(timeScale.options().barSpacing) || 7;
      const halfBar = Math.max(2, Math.min(10, barSpacing * 0.42));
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

      // Per-bar vertical stacking cursors (grow away from candle)
      const aboveY = new Map<number, number>();
      const belowY = new Map<number, number>();

      const getAbove = (time: number): number | null => {
        const cached = aboveY.get(time);
        if (cached !== undefined) return cached;
        const c = candlesByTime.get(time);
        if (!c) return null;
        const yHighRaw = series.priceToCoordinate(c.high);
        const yLowRaw = series.priceToCoordinate(c.low);
        if (yHighRaw === null || yLowRaw === null) return null;
        const yHigh = Number(yHighRaw);
        const yLow = Number(yLowRaw);
        if (!Number.isFinite(yHigh) || !Number.isFinite(yLow)) return null;
        const y = Math.min(yHigh, yLow) - 6;
        aboveY.set(time, y);
        return y;
      };

      const getBelow = (time: number): number | null => {
        const cached = belowY.get(time);
        if (cached !== undefined) return cached;
        const c = candlesByTime.get(time);
        if (!c) return null;
        const yHighRaw = series.priceToCoordinate(c.high);
        const yLowRaw = series.priceToCoordinate(c.low);
        if (yHighRaw === null || yLowRaw === null) return null;
        const yHigh = Number(yHighRaw);
        const yLow = Number(yLowRaw);
        if (!Number.isFinite(yHigh) || !Number.isFinite(yLow)) return null;
        const y = Math.max(yHigh, yLow) + 6;
        belowY.set(time, y);
        return y;
      };

      // ============================================================
      // Pass 1: Plotshapes (closest to candle)
      // ============================================================
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const shape of shapes) {
        if (shape.points.length === 0) continue;
        const sNorm = shape.style.replace(/^shape\./, '').toLowerCase();
        const isLabelUp = sNorm === 'labelup';
        const isLabelDown = sNorm === 'labeldown';
        const hasText = shape.text.length > 0;

        const [ptStart, ptEnd] = findTimeSlice(shape.points, visFrom, visTo, 3);
        for (let pi = ptStart; pi <= ptEnd; pi++) {
          const pt = shape.points[pi];
          const xRaw = timeScale.timeToCoordinate(pt.time as Time);
          if (xRaw === null) continue;
          const x = Number(xRaw);
          if (!Number.isFinite(x) || x < -60 || x > w + 60) continue;

          const col = pt.color || shape.color;
          const txtCol = shape.textColor || '#FFFFFF';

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
            anchorY = getAbove(pt.time);
            placedAbove = true;
          } else {
            anchorY = getBelow(pt.time);
            placedAbove = false;
          }
          if (anchorY === null || !Number.isFinite(anchorY)) continue;

          if (isLabelUp || isLabelDown) {
            ctx.font =
              '700 10px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
            const measured = hasText ? ctx.measureText(shape.text).width : 0;
            const pillW = Math.max(26, Math.ceil(measured + 10));
            const pillH = 16;
            const ptrH = 4;

            if (isLabelUp) {
              const tipY = shape.location === 'abovebar' ? anchorY - pillH - ptrH : anchorY;
              const boxY = tipY + ptrH;
              const boxX = x - pillW / 2;

              ctx.fillStyle = col;
              drawRoundedRect(ctx, boxX, boxY, pillW, pillH, 3);
              ctx.fill();

              // Upward pointer on top edge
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
              // labeldown
              const tipY = shape.location === 'belowbar' ? anchorY + pillH + ptrH : anchorY;
              const boxY = tipY - ptrH - pillH;
              const boxX = x - pillW / 2;

              ctx.fillStyle = col;
              drawRoundedRect(ctx, boxX, boxY, pillW, pillH, 3);
              ctx.fill();

              // Downward pointer on bottom edge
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
          if (hasText) {
            ctx.font =
              '500 10px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
            const textY = placedAbove ? iconCy - 10 : iconCy + 11;
            drawHaloText(ctx, shape.text, x, textY, col, haloColor);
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

      // ============================================================
      // Pass 2: Strategy Trade Markers (Close Position + Entry)
      // ============================================================
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font =
        '500 10.5px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';

      const lineH = 12.5;
      const arrowTotalH = 12;

      for (const group of tradeGroups) {
        if (group.markers.length === 0) continue;

        // Group markers by bar time so closes render closer to the candle than entries
        const byTime = new Map<number, { x: number; items: PineTradeMarker[] }>();
        const [mStart, mEnd] = findTimeSlice(group.markers, visFrom, visTo, 3);
        for (let mi = mStart; mi <= mEnd; mi++) {
          const m = group.markers[mi];
          let bucket = byTime.get(m.time);
          if (!bucket) {
            const xRaw = timeScale.timeToCoordinate(m.time as Time);
            if (xRaw === null) continue;
            const x = Number(xRaw);
            if (!Number.isFinite(x) || x < -80 || x > w + 80) continue;
            bucket = { x, items: [] };
            byTime.set(m.time, bucket);
          }
          bucket.items.push(m);
        }

        byTime.forEach((bucket, time) => {
          const x = bucket.x;
          const barMarkers = bucket.items;
          // Sort closes before entries so close stays closer to the candle
          const ordered =
            barMarkers.length <= 1
              ? barMarkers
              : [...barMarkers].sort((a, b) => {
                  const aClose = a.kind === 'close_long' || a.kind === 'close_short' ? 0 : 1;
                  const bClose = b.kind === 'close_long' || b.kind === 'close_short' ? 0 : 1;
                  return aClose - bClose;
                });

          for (const m of ordered) {
            const isClose = m.kind === 'close_long' || m.kind === 'close_short';
            const isAbove = m.kind === 'close_long' || m.kind === 'entry_short';
            const color = isClose
              ? '#B535F6'
              : m.kind === 'entry_long'
              ? '#2962FF'
              : '#F23645';

            // Price-level execution triangle marker
            const pyRaw = series.priceToCoordinate(m.price);
            if (pyRaw !== null) {
              const py = Number(pyRaw);
              if (Number.isFinite(py)) {
                if (isClose) {
                  drawExecutionTriangle(ctx, x + halfBar + 1, py, 'right', '#B535F6');
                } else {
                  drawExecutionTriangle(ctx, x - halfBar - 1, py, 'left', color);
                }
              }
            }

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

            const textBlockH = lines.length > 0 ? lines.length * lineH + 2 : 0;

            if (isAbove) {
              const curY = getAbove(time);
              if (curY === null) continue;
              // Arrow points down toward candle
              drawTradeArrow(ctx, x, curY, 'down', color, isClose);

              if (lines.length > 0) {
                let textY = curY - arrowTotalH - 8;
                // Render bottom-to-top so primary label is above quantity or vice versa
                for (let li = lines.length - 1; li >= 0; li--) {
                  drawHaloText(ctx, lines[li], x, textY, labelColor, haloColor);
                  textY -= lineH;
                }
              }
              aboveY.set(time, curY - arrowTotalH - textBlockH - 5);
            } else {
              const curY = getBelow(time);
              if (curY === null) continue;
              // Arrow points up toward candle
              drawTradeArrow(ctx, x, curY, 'up', color, isClose);

              if (lines.length > 0) {
                let textY = curY + arrowTotalH + 9;
                for (let li = 0; li < lines.length; li++) {
                  drawHaloText(ctx, lines[li], x, textY, labelColor, haloColor);
                  textY += lineH;
                }
              }
              belowY.set(time, curY + arrowTotalH + textBlockH + 5);
            }
          }
        });
      }

      ctx.restore();
    });
  }
}
