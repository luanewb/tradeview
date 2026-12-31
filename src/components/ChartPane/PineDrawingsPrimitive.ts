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

interface PreparedLine {
  raw: PineLineOutput;
  transparent: boolean;
  dash: number[];
  x1Norm: number;
  x2Norm: number;
}

interface PreparedBox {
  raw: PineBoxOutput;
  bgTransparent: boolean;
  borderTransparent: boolean;
  borderDash: number[];
  fontStr: string | null;
  xLNorm: number;
  xRNorm: number;
}

interface PreparedLabel {
  raw: PineLabelOutput;
  textLines: string[];
  hasBg: boolean;
  styleNorm: string;
  fontStr: string;
  lineH: number;
  xNorm: number;
}

interface PreparedLineFill {
  color: string;
  l1: PreparedLine;
  l2: PreparedLine;
}

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
const DASH_SOLID: number[] = [];
const DASH_DASHED: number[] = [5, 3];
const DASH_DOTTED: number[] = [2, 2];
const MAX_TEXT_WIDTH_CACHE = 2048;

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
  if (style === 'dashed') return DASH_DASHED;
  if (style === 'dotted') return DASH_DOTTED;
  return DASH_SOLID;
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

function normalizeX(x: number, xloc: 'bar_index' | 'bar_time'): number {
  if (xloc === 'bar_time' && Number.isFinite(x) && x > 1e12) {
    return x / 1000;
  }
  return x;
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
  private preparedLines: PreparedLine[] = [];
  private preparedBoxes: PreparedBox[] = [];
  private preparedLabels: PreparedLabel[] = [];
  private preparedLineFills: PreparedLineFill[] = [];
  private textWidthCache = new Map<string, number>();
  private lineCoordsCache = new Map<string, { x1: number; y1: number; x2: number; y2: number } | null>();
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly paneView: IPrimitivePaneView;
  private readonly paneViewsArray: readonly IPrimitivePaneView[];

  constructor(data: PineDrawingsData) {
    this.data = data;
    this.rebuildCache(data);
    this.renderer = {
      draw: (target: CanvasRenderTarget) => this.draw(target),
    };
    this.paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'normal',
      renderer: () => this.renderer,
    };
    this.paneViewsArray = [this.paneView];
  }

  private rebuildCache(data: PineDrawingsData): void {
    const { candles, lines, boxes, labels, linefills } = data;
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

    const lineMap = new Map<string, PreparedLine>();
    const preparedLines: PreparedLine[] = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const prep: PreparedLine = {
        raw,
        transparent: isTransparent(raw.color),
        dash: lineDashFor(raw.style),
        x1Norm: normalizeX(raw.x1, raw.xloc),
        x2Norm: normalizeX(raw.x2, raw.xloc),
      };
      preparedLines[i] = prep;
      lineMap.set(raw.id, prep);
    }

    const preparedLineFills: PreparedLineFill[] = [];
    for (let i = 0; i < linefills.length; i++) {
      const lf = linefills[i];
      if (isTransparent(lf.color)) continue;
      const l1 = lineMap.get(lf.line1);
      const l2 = lineMap.get(lf.line2);
      if (!l1 || !l2) continue;
      preparedLineFills.push({ color: lf.color, l1, l2 });
    }

    const preparedBoxes: PreparedBox[] = new Array(boxes.length);
    for (let i = 0; i < boxes.length; i++) {
      const raw = boxes[i];
      const fs = raw.text ? labelFontSize(raw.textSize || 'size.tiny') : 0;
      preparedBoxes[i] = {
        raw,
        bgTransparent: isTransparent(raw.bgcolor),
        borderTransparent: raw.borderWidth <= 0 || isTransparent(raw.borderColor),
        borderDash: lineDashFor(raw.borderStyle),
        fontStr: raw.text ? `500 ${fs}px ${FONT_FAMILY}` : null,
        xLNorm: normalizeX(raw.left, raw.xloc),
        xRNorm: normalizeX(raw.right, raw.xloc),
      };
    }

    const preparedLabels: PreparedLabel[] = [];
    for (let i = 0; i < labels.length; i++) {
      const raw = labels[i];
      if (!raw.text) continue;
      const fs = labelFontSize(raw.size);
      preparedLabels.push({
        raw,
        textLines: raw.text.split('\n'),
        hasBg: !isTransparent(raw.color),
        styleNorm: raw.style.replace(/^label\./, ''),
        fontStr: `600 ${fs}px ${FONT_FAMILY}`,
        lineH: fs + 3,
        xNorm: normalizeX(raw.x, raw.xloc),
      });
    }

    this.preparedLines = preparedLines;
    this.preparedBoxes = preparedBoxes;
    this.preparedLabels = preparedLabels;
    this.preparedLineFills = preparedLineFills;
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

  updateData(data: PineDrawingsData): void {
    this.data = data;
    this.rebuildCache(data);
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsArray;
  }

  private draw(target: CanvasRenderTarget): void {
    if (!this.chart || !this.series) return;
    const { candles } = this.data;
    const preparedLines = this.preparedLines;
    const preparedBoxes = this.preparedBoxes;
    const preparedLabels = this.preparedLabels;
    const preparedLineFills = this.preparedLineFills;
    if (
      candles.length === 0 ||
      (preparedLines.length === 0 &&
        preparedLabels.length === 0 &&
        preparedBoxes.length === 0 &&
        preparedLineFills.length === 0)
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
    const lineCoordsCache = this.lineCoordsCache;
    const hasLineFills = preparedLineFills.length > 0;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const w = mediaSize.width;
      const h = mediaSize.height;
      if (w <= 0 || h <= 0) return;

      const c0Raw = timeScale.logicalToCoordinate(0 as Logical);
      const c1Raw = timeScale.logicalToCoordinate(1 as Logical);
      const c0 = c0Raw !== null ? Number(c0Raw) : null;
      const c1 = c1Raw !== null ? Number(c1Raw) : null;
      const barSpacing =
        c0 !== null && c1 !== null && Math.abs(c1 - c0) > 0
          ? Math.abs(c1 - c0)
          : Number(timeScale.options().barSpacing) || 7;
      const hasC0 = c0 !== null && Number.isFinite(c0);

      const visLogical = timeScale.getVisibleLogicalRange();
      const hasVisLog =
        visLogical !== null &&
        Number.isFinite(Number(visLogical.from)) &&
        Number.isFinite(Number(visLogical.to));
      const visFromLog = hasVisLog ? Number(visLogical.from) : -Infinity;
      const visToLog = hasVisLog ? Number(visLogical.to) : Infinity;

      const visRange = timeScale.getVisibleRange();
      const visFromTime =
        visRange && typeof visRange.from === 'number' && Number.isFinite(visRange.from)
          ? visRange.from
          : null;
      const visToTime =
        visRange && typeof visRange.to === 'number' && Number.isFinite(visRange.to)
          ? visRange.to
          : null;
      const hasVisTime = visFromTime !== null && visToTime !== null;
      const timePad = medianStepSec * 4;

      let firstCoordInit = false;
      let firstCoordVal: number | null = null;
      let lastCoordInit = false;
      let lastCoordVal: number | null = null;

      const getFirstCoord = (): number | null => {
        if (!firstCoordInit) {
          firstCoordInit = true;
          const v = timeScale.timeToCoordinate(firstTime as Time);
          firstCoordVal = v !== null ? Number(v) : null;
        }
        return firstCoordVal;
      };

      const getLastCoord = (): number | null => {
        if (!lastCoordInit) {
          lastCoordInit = true;
          const v = timeScale.timeToCoordinate(lastTime as Time);
          lastCoordVal = v !== null ? Number(v) : null;
        }
        return lastCoordVal;
      };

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

      const xToCoord = (xNorm: number, xloc: 'bar_index' | 'bar_time'): number | null => {
        if (!Number.isFinite(xNorm)) return null;
        if (xloc === 'bar_time') {
          if (xNorm < firstTime) {
            const fc = getFirstCoord();
            if (fc === null) return null;
            return fc + ((xNorm - firstTime) / medianStepSec) * barSpacing;
          }
          if (xNorm > lastTime) {
            const lc = getLastCoord();
            if (lc === null) return null;
            return lc + ((xNorm - lastTime) / medianStepSec) * barSpacing;
          }
          const direct = timeScale.timeToCoordinate(xNorm as Time);
          if (direct !== null) return Number(direct);
          const idx = findCandleIndexBySec(xNorm);
          if (hasC0) return c0 + idx * barSpacing;
          const coord = timeScale.logicalToCoordinate(idx as Logical);
          return coord !== null ? Number(coord) : null;
        }
        // bar_index fast path
        if (hasC0) {
          return c0 + xNorm * barSpacing;
        }
        const logical = timeScale.logicalToCoordinate(xNorm as Logical);
        if (logical !== null) return Number(logical);
        if (xNorm > lastIdx) {
          const lc = timeScale.logicalToCoordinate(lastIdx as Logical);
          if (lc !== null) return Number(lc) + (xNorm - lastIdx) * barSpacing;
        }
        const fc = timeScale.logicalToCoordinate(0 as Logical);
        if (fc !== null) return Number(fc) + xNorm * barSpacing;
        return null;
      };

      const yToCoord = (y: number): number | null => {
        if (!Number.isFinite(y)) return null;
        const c = series.priceToCoordinate(y);
        return c !== null && Number.isFinite(Number(c)) ? Number(c) : null;
      };

      const isSpanVisible = (
        x1Norm: number,
        x2Norm: number,
        xloc: 'bar_index' | 'bar_time',
        extend: PineLineOutput['extend']
      ): boolean => {
        if (extend === 'both') return true;
        const lo = x1Norm <= x2Norm ? x1Norm : x2Norm;
        const hi = x1Norm <= x2Norm ? x2Norm : x1Norm;
        if (xloc === 'bar_index') {
          if (!hasVisLog) return true;
          if (extend === 'right') return lo <= visToLog + 4;
          if (extend === 'left') return hi >= visFromLog - 4;
          return hi >= visFromLog - 4 && lo <= visToLog + 4;
        }
        if (!hasVisTime) return true;
        if (extend === 'right') return lo <= visToTime + timePad;
        if (extend === 'left') return hi >= visFromTime - timePad;
        return hi >= visFromTime - timePad && lo <= visToTime + timePad;
      };

      const computeLineCoords = (
        pl: PreparedLine
      ): { x1: number; y1: number; x2: number; y2: number } | null => {
        const ln = pl.raw;
        if (hasLineFills) {
          const cached = lineCoordsCache.get(ln.id);
          if (cached !== undefined) return cached;
        }
        let x1 = xToCoord(pl.x1Norm, ln.xloc);
        let y1 = yToCoord(ln.y1);
        let x2 = xToCoord(pl.x2Norm, ln.xloc);
        let y2 = yToCoord(ln.y2);
        let res: { x1: number; y1: number; x2: number; y2: number } | null = null;
        if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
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
          res = { x1, y1, x2, y2 };
        }
        if (hasLineFills) {
          lineCoordsCache.set(ln.id, res);
        }
        return res;
      };

      // 1) Linefills
      if (hasLineFills) {
        lineCoordsCache.clear();
        ctx.save();
        for (let i = 0; i < preparedLineFills.length; i++) {
          const lf = preparedLineFills[i];
          if (
            !isSpanVisible(lf.l1.x1Norm, lf.l1.x2Norm, lf.l1.raw.xloc, lf.l1.raw.extend) &&
            !isSpanVisible(lf.l2.x1Norm, lf.l2.x2Norm, lf.l2.raw.xloc, lf.l2.raw.extend)
          ) {
            continue;
          }
          const cA = computeLineCoords(lf.l1);
          const cB = computeLineCoords(lf.l2);
          if (!cA || !cB) continue;
          ctx.beginPath();
          ctx.moveTo(cA.x1, cA.y1);
          ctx.lineTo(cA.x2, cA.y2);
          ctx.lineTo(cB.x2, cB.y2);
          ctx.lineTo(cB.x1, cB.y1);
          ctx.closePath();
          ctx.fillStyle = lf.color;
          ctx.fill();
        }
        ctx.restore();
      }

      // 2) Boxes (Order Blocks, FVG, Premium/Discount/Equilibrium)
      if (preparedBoxes.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let lastDash: number[] | null = null;
        let lastFont: string | null = null;
        for (let i = 0; i < preparedBoxes.length; i++) {
          const pb = preparedBoxes[i];
          const bx = pb.raw;
          if (!isSpanVisible(pb.xLNorm, pb.xRNorm, bx.xloc, bx.extend)) continue;
          let xL = xToCoord(pb.xLNorm, bx.xloc);
          let xR = xToCoord(pb.xRNorm, bx.xloc);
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

          if (!pb.bgTransparent) {
            ctx.fillStyle = bx.bgcolor;
            ctx.fillRect(left, top, rw, rh);
          }
          if (!pb.borderTransparent) {
            ctx.strokeStyle = bx.borderColor;
            ctx.lineWidth = bx.borderWidth;
            if (lastDash !== pb.borderDash) {
              ctx.setLineDash(pb.borderDash);
              lastDash = pb.borderDash;
            }
            ctx.strokeRect(left, top, rw, rh);
          }
          if (pb.fontStr) {
            if (lastFont !== pb.fontStr) {
              ctx.font = pb.fontStr;
              lastFont = pb.fontStr;
            }
            ctx.fillStyle = bx.textColor || '#D1D4DC';
            ctx.fillText(bx.text!, left + rw / 2, top + rh / 2);
          }
        }
        ctx.restore();
      }

      // 3) Lines (BOS/CHoCH, TP/SL, EQH/EQL, Strong/Weak H/L, PDH/PDL)
      if (preparedLines.length > 0) {
        ctx.save();
        let lastDash: number[] | null = null;
        for (let i = 0; i < preparedLines.length; i++) {
          const pl = preparedLines[i];
          if (pl.transparent) continue;
          const ln = pl.raw;
          if (!isSpanVisible(pl.x1Norm, pl.x2Norm, ln.xloc, ln.extend)) continue;
          const coords = computeLineCoords(pl);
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
          ctx.strokeStyle = ln.color;
          ctx.lineWidth = ln.width;
          if (lastDash !== pl.dash) {
            ctx.setLineDash(pl.dash);
            lastDash = pl.dash;
          }
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4) Labels (BOS/CHoCH, HH/LH/HL/LL, EQH/EQL, Strong/Weak H/L, etc.)
      if (preparedLabels.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let lastFont: string | null = null;
        for (let i = 0; i < preparedLabels.length; i++) {
          const plb = preparedLabels[i];
          const lb = plb.raw;
          if (lb.xloc === 'bar_index') {
            if (hasVisLog && (plb.xNorm < visFromLog - 12 || plb.xNorm > visToLog + 12)) {
              continue;
            }
          } else if (
            hasVisTime &&
            (plb.xNorm < visFromTime - timePad * 3 || plb.xNorm > visToTime + timePad * 3)
          ) {
            continue;
          }

          const x = xToCoord(plb.xNorm, lb.xloc);
          const y = yToCoord(lb.y);
          if (x === null || y === null) continue;
          if (x < -120 || x > w + 120 || y < -80 || y > h + 80) continue;

          if (lastFont !== plb.fontStr) {
            ctx.font = plb.fontStr;
            lastFont = plb.fontStr;
          }
          const textLines = plb.textLines;
          const lineH = plb.lineH;
          const hasBg = plb.hasBg;
          let maxW = 0;
          for (let j = 0; j < textLines.length; j++) {
            const mw = this.measureCached(ctx, plb.fontStr, textLines[j]);
            if (mw > maxW) maxW = mw;
          }
          const padX = hasBg ? 5 : 2;
          const padY = hasBg ? 3 : 1;
          const boxW = maxW + padX * 2;
          const boxH = textLines.length * lineH + padY * 2 - 2;
          const gap = hasBg ? 5 : 2;

          const st = plb.styleNorm;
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
          for (let j = 0; j < textLines.length; j++) {
            const ly = boxY + padY + lineH * j + lineH / 2 - 1;
            ctx.fillText(textLines[j], boxX + boxW / 2, ly);
          }
        }
        ctx.restore();
      }

      if (hasLineFills) {
        lineCoordsCache.clear();
      }
    });
  }
}
