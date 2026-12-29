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
import type {
  PineBoxOutput,
  PineLabelOutput,
  PineLineFillOutput,
  PineLineOutput,
} from '../../utils/pineEngine';

type CanvasRenderTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

export interface PineDrawingsData {
  candles: Candle[];
  lines: PineLineOutput[];
  labels: PineLabelOutput[];
  boxes: PineBoxOutput[];
  linefills: PineLineFillOutput[];
}

function isTransparent(c: string | undefined): boolean {
  if (!c) return true;
  const trim = c.trim();
  if (!trim || trim === 'na') return true;
  const rgba = trim.match(/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i);
  if (rgba && Number(rgba[1]) <= 0.001) return true;
  if (/^#[0-9a-f]{8}$/i.test(trim) && parseInt(trim.slice(7, 9), 16) === 0) return true;
  return false;
}

function lineDashFor(style: 'solid' | 'dashed' | 'dotted'): number[] {
  if (style === 'dashed') return [5, 3];
  if (style === 'dotted') return [2, 2];
  return [];
}

function labelFontSize(sz: string): number {
  switch (sz) {
    case 'size.tiny':
      return 9.5;
    case 'size.small':
      return 11;
    case 'size.normal':
      return 12.5;
    case 'size.large':
      return 14;
    case 'size.huge':
      return 16;
    default:
      return 11;
  }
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

export class PineDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private data: PineDrawingsData;
  private medianStepSec = 60;
  private lineMap = new Map<string, PineLineOutput>();
  private paneView: IPrimitivePaneView;

  constructor(data: PineDrawingsData) {
    this.data = data;
    this.rebuildCache(data);
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'normal',
      renderer: (): IPrimitivePaneRenderer => ({
        draw: (target: CanvasRenderTarget) => this.draw(target),
      }),
    };
  }

  private rebuildCache(data: PineDrawingsData): void {
    const { candles, lines } = data;
    let step = 60;
    const n = candles.length;
    if (n >= 2) {
      const diffs: number[] = [];
      const limit = Math.min(n - 1, 40);
      for (let i = 1; i <= limit; i++) {
        const d = candles[i].time - candles[i - 1].time;
        if (d > 0) diffs.push(d);
      }
      if (diffs.length > 0) {
        diffs.sort((a, b) => a - b);
        step = diffs[Math.floor(diffs.length / 2)];
      }
    }
    this.medianStepSec = step;
    const map = new Map<string, PineLineOutput>();
    for (let i = 0; i < lines.length; i++) {
      map.set(lines[i].id, lines[i]);
    }
    this.lineMap = map;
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

  updateData(data: PineDrawingsData): void {
    this.data = data;
    this.rebuildCache(data);
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series) return;
    const { candles, lines, labels, boxes, linefills } = this.data;
    if (
      candles.length === 0 ||
      (lines.length === 0 && labels.length === 0 && boxes.length === 0 && linefills.length === 0)
    ) {
      return;
    }

    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();
    const n = candles.length;
    const lastIdx = n - 1;
    const firstTime = candles[0].time;
    const lastTime = candles[lastIdx].time;
    const medianStepSec = this.medianStepSec;
    const lineMap = this.lineMap;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const w = mediaSize.width;
      const h = mediaSize.height;
      if (w <= 0 || h <= 0) return;

      const c0 = timeScale.logicalToCoordinate(0 as Logical);
      const c1 = timeScale.logicalToCoordinate(1 as Logical);
      const barSpacing =
        c0 !== null && c1 !== null && Math.abs(Number(c1) - Number(c0)) > 0
          ? Math.abs(Number(c1) - Number(c0))
          : Number(timeScale.options().barSpacing) || 7;

      const findCandleIndexBySec = (sec: number): number => {
        let lo = 0;
        let hi = lastIdx;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const t = candles[mid].time;
          if (t === sec) return mid;
          if (t < sec) lo = mid + 1;
          else hi = mid - 1;
        }
        return Math.max(0, Math.min(lastIdx, hi));
      };

      const xToCoord = (x: number, xloc: 'bar_index' | 'bar_time'): number | null => {
        if (!Number.isFinite(x)) return null;
        if (xloc === 'bar_time') {
          const sec = x > 1e12 ? x / 1000 : x;
          if (sec < firstTime) {
            const firstCoord = timeScale.timeToCoordinate(firstTime as Time);
            if (firstCoord === null) return null;
            return Number(firstCoord) + ((sec - firstTime) / medianStepSec) * barSpacing;
          }
          if (sec > lastTime) {
            const lastCoord = timeScale.timeToCoordinate(lastTime as Time);
            if (lastCoord === null) return null;
            return Number(lastCoord) + ((sec - lastTime) / medianStepSec) * barSpacing;
          }
          const direct = timeScale.timeToCoordinate(sec as Time);
          if (direct !== null) return Number(direct);
          const idx = findCandleIndexBySec(sec);
          const coord = timeScale.logicalToCoordinate(idx as Logical);
          return coord !== null ? Number(coord) : null;
        }
        // bar_index
        const idx = Math.round(x);
        if (idx >= 0 && idx < n) {
          const direct = timeScale.timeToCoordinate(candles[idx].time as Time);
          if (direct !== null) return Number(direct);
        }
        const logical = timeScale.logicalToCoordinate(x as Logical);
        if (logical !== null) return Number(logical);
        if (x > lastIdx) {
          const lastCoord = timeScale.logicalToCoordinate(lastIdx as Logical);
          if (lastCoord !== null) return Number(lastCoord) + (x - lastIdx) * barSpacing;
        }
        const firstCoord = timeScale.logicalToCoordinate(0 as Logical);
        if (firstCoord !== null) return Number(firstCoord) + x * barSpacing;
        return null;
      };

      const yToCoord = (y: number): number | null => {
        if (!Number.isFinite(y)) return null;
        const c = series.priceToCoordinate(y);
        return c !== null && Number.isFinite(Number(c)) ? Number(c) : null;
      };

      const computeLineCoords = (ln: PineLineOutput): { x1: number; y1: number; x2: number; y2: number } | null => {
        let x1 = xToCoord(ln.x1, ln.xloc);
        let y1 = yToCoord(ln.y1);
        let x2 = xToCoord(ln.x2, ln.xloc);
        let y2 = yToCoord(ln.y2);
        if (x1 === null || y1 === null || x2 === null || y2 === null) return null;

        const dx = x2 - x1;
        const dy = y2 - y1;
        if (ln.extend === 'right' || ln.extend === 'both') {
          const targetX = Math.max(w, x1, x2);
          if (Math.abs(dx) > 0.001) {
            const slope = dy / dx;
            if (x2 >= x1) {
              y2 = y1 + slope * (targetX - x1);
              x2 = targetX;
            } else {
              y1 = y2 + slope * (targetX - x2);
              x1 = targetX;
            }
          } else {
            x2 = targetX;
          }
        }
        if (ln.extend === 'left' || ln.extend === 'both') {
          const targetX = Math.min(0, x1, x2);
          if (Math.abs(dx) > 0.001) {
            const slope = dy / dx;
            if (x1 <= x2) {
              y1 = y2 + slope * (targetX - x2);
              x1 = targetX;
            } else {
              y2 = y1 + slope * (targetX - x1);
              x2 = targetX;
            }
          } else {
            x1 = targetX;
          }
        }
        return { x1, y1, x2, y2 };
      };

      // 1) Linefills
      if (linefills.length > 0) {
        for (const lf of linefills) {
          if (isTransparent(lf.color)) continue;
          const l1 = lineMap.get(lf.line1);
          const l2 = lineMap.get(lf.line2);
          if (!l1 || !l2) continue;
          const cA = computeLineCoords(l1);
          const cB = computeLineCoords(l2);
          if (!cA || !cB) continue;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cA.x1, cA.y1);
          ctx.lineTo(cA.x2, cA.y2);
          ctx.lineTo(cB.x2, cB.y2);
          ctx.lineTo(cB.x1, cB.y1);
          ctx.closePath();
          ctx.fillStyle = lf.color;
          ctx.fill();
          ctx.restore();
        }
      }

      // 2) Boxes (Order Blocks, FVG, Premium/Discount/Equilibrium)
      for (const bx of boxes) {
        let xL = xToCoord(bx.left, bx.xloc);
        let xR = xToCoord(bx.right, bx.xloc);
        const yT = yToCoord(bx.top);
        const yB = yToCoord(bx.bottom);
        if (xL === null || xR === null || yT === null || yB === null) continue;

        if (bx.extend === 'right' || bx.extend === 'both') xR = w;
        if (bx.extend === 'left' || bx.extend === 'both') xL = 0;

        const left = Math.min(xL, xR);
        const right = Math.max(xL, xR);
        const top = Math.min(yT, yB);
        const bottom = Math.max(yT, yB);
        if (right < -20 || left > w + 20 || bottom < -20 || top > h + 20) continue;

        const rw = Math.max(1, right - left);
        const rh = Math.max(1, bottom - top);

        ctx.save();
        if (!isTransparent(bx.bgcolor)) {
          ctx.fillStyle = bx.bgcolor;
          ctx.fillRect(left, top, rw, rh);
        }
        if (bx.borderWidth > 0 && !isTransparent(bx.borderColor)) {
          ctx.strokeStyle = bx.borderColor;
          ctx.lineWidth = bx.borderWidth;
          ctx.setLineDash(lineDashFor(bx.borderStyle));
          ctx.strokeRect(left, top, rw, rh);
        }
        if (bx.text) {
          const fs = labelFontSize(bx.textSize || 'size.tiny');
          ctx.font = `500 ${fs}px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif`;
          ctx.fillStyle = bx.textColor || '#D1D4DC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(bx.text, left + rw / 2, top + rh / 2);
        }
        ctx.restore();
      }

      // 3) Lines (BOS/CHoCH, TP/SL, EQH/EQL, Strong/Weak H/L, PDH/PDL)
      for (const ln of lines) {
        if (isTransparent(ln.color)) continue;
        const coords = computeLineCoords(ln);
        if (!coords) continue;
        const { x1, y1, x2, y2 } = coords;
        if (
          Math.max(x1, x2) < -20 ||
          Math.min(x1, x2) > w + 20 ||
          Math.max(y1, y2) < -20 ||
          Math.min(y1, y2) > h + 20
        ) {
          continue;
        }
        ctx.save();
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = ln.width;
        ctx.setLineDash(lineDashFor(ln.style));
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // 4) Labels (BOS/CHoCH, HH/LH/HL/LL, EQH/EQL, Strong/Weak H/L, etc.)
      for (const lb of labels) {
        if (!lb.text) continue;
        const x = xToCoord(lb.x, lb.xloc);
        const y = yToCoord(lb.y);
        if (x === null || y === null) continue;
        if (x < -120 || x > w + 120 || y < -80 || y > h + 80) continue;

        const fs = labelFontSize(lb.size);
        const lineH = fs + 3;
        const textLines = lb.text.split('\n');
        const hasBg = !isTransparent(lb.color);

        ctx.save();
        ctx.font = `600 ${fs}px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif`;
        let maxW = 0;
        for (const tl of textLines) {
          const mw = ctx.measureText(tl).width;
          if (mw > maxW) maxW = mw;
        }
        const padX = hasBg ? 5 : 2;
        const padY = hasBg ? 3 : 1;
        const boxW = maxW + padX * 2;
        const boxH = textLines.length * lineH + padY * 2 - 2;
        const gap = hasBg ? 5 : 2;

        const st = lb.style.replace(/^label\./, '');
        let boxX = x - boxW / 2;
        let boxY = y - boxH / 2;
        if (st === 'style_label_down') {
          boxY = y - boxH - gap;
        } else if (st === 'style_label_up') {
          boxY = y + gap;
        } else if (st === 'style_label_left') {
          boxX = x + gap;
        } else if (st === 'style_label_right') {
          boxX = x - boxW - gap;
        }

        if (hasBg) {
          ctx.fillStyle = lb.color;
          drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 3);
          ctx.fill();
          if (st === 'style_label_down') {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - 3.5, boxY + boxH - 0.5);
            ctx.lineTo(x + 3.5, boxY + boxH - 0.5);
            ctx.closePath();
            ctx.fill();
          } else if (st === 'style_label_up') {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - 3.5, boxY + 0.5);
            ctx.lineTo(x + 3.5, boxY + 0.5);
            ctx.closePath();
            ctx.fill();
          } else if (st === 'style_label_left') {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(boxX + 0.5, y - 3.5);
            ctx.lineTo(boxX + 0.5, y + 3.5);
            ctx.closePath();
            ctx.fill();
          } else if (st === 'style_label_right') {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(boxX + boxW - 0.5, y - 3.5);
            ctx.lineTo(boxX + boxW - 0.5, y + 3.5);
            ctx.closePath();
            ctx.fill();
          }
        }

        ctx.fillStyle = lb.textColor || '#D1D4DC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < textLines.length; i++) {
          const ly = boxY + padY + lineH * i + lineH / 2 - 1;
          ctx.fillText(textLines[i], boxX + boxW / 2, ly);
        }
        ctx.restore();
      }
    });
  }
}
