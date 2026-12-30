import {
  formatElliottWaveLabel,
  getPatternPointLabels,
} from '../../constants/drawingTools';
import type { DrawingObject, ThemeMode } from '../../types/trading';
import {
  computeTrianglePatternGeometry,
  getContrastTextColor,
  hexToRgba,
  type XY,
} from './drawingGeometry';

export interface PatternsCanvasDrawParams {
  ctx: CanvasRenderingContext2D;
  d: DrawingObject;
  coords: XY[];
  width: number;
  height: number;
  strokeOpacity: number;
  dash: number[];
  isSelected: boolean;
  isDraft: boolean;
  theme: ThemeMode;
  drawHandles: () => void;
}

const CHART_FONT =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

function drawRoundedPill(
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

function drawFilledTriangle(
  ctx: CanvasRenderingContext2D,
  a: XY,
  b: XY,
  c: XY,
  fillStyle: string
): void {
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPolyline(
  ctx: CanvasRenderingContext2D,
  coords: XY[],
  color: string,
  lineWidth: number,
  dash: number[],
  opacity: number
): void {
  if (coords.length < 2) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(coords[0].x, coords[0].y);
  for (let i = 1; i < coords.length; i++) {
    ctx.lineTo(coords[i].x, coords[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawVertexBadge(
  ctx: CanvasRenderingContext2D,
  pt: XY,
  text: string,
  isAbove: boolean,
  color: string,
  opacity: number
): void {
  ctx.save();
  ctx.font = `600 10.5px ${CHART_FONT}`;
  const tw = ctx.measureText(text).width;
  const pw = Math.max(18, Math.ceil(tw + 10));
  const ph = 18;
  const offset = 10;
  const px = pt.x - pw / 2;
  const py = isAbove ? pt.y - offset - ph : pt.y + offset;

  ctx.globalAlpha = Math.max(0.85, opacity);
  ctx.fillStyle = color;
  ctx.setLineDash([]);
  drawRoundedPill(ctx, px, py, pw, ph, 4);
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.fillStyle = getContrastTextColor(color);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pt.x, py + ph / 2 + 0.5);
  ctx.restore();
}

function drawElliottLabel(
  ctx: CanvasRenderingContext2D,
  pt: XY,
  text: string,
  isAbove: boolean,
  color: string,
  opacity: number,
  theme: ThemeMode
): void {
  ctx.save();
  ctx.font = `700 12px ${CHART_FONT}`;
  const offset = 12;
  const y = isAbove ? pt.y - offset : pt.y + offset;
  ctx.textAlign = 'center';
  ctx.textBaseline = isAbove ? 'bottom' : 'top';
  ctx.globalAlpha = opacity;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = theme === 'dark' ? 'rgba(19, 23, 34, 0.88)' : 'rgba(255, 255, 255, 0.9)';
  ctx.strokeText(text, pt.x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, pt.x, y);
  ctx.restore();
}

function drawRatioLine(
  ctx: CanvasRenderingContext2D,
  a: XY,
  b: XY,
  ratio: number | null,
  color: string,
  opacity: number,
  theme: ThemeMode,
  showLabels: boolean
): void {
  ctx.save();
  ctx.globalAlpha = 0.72 * opacity;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  if (showLabels && ratio !== null && Number.isFinite(ratio)) {
    const label = ratio.toFixed(3);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    ctx.setLineDash([]);
    ctx.font = `600 9.5px ${CHART_FONT}`;
    const tw = ctx.measureText(label).width;
    const pw = Math.ceil(tw + 8);
    const ph = 15;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = theme === 'dark' ? '#1E222D' : '#FFFFFF';
    drawRoundedPill(ctx, mx - pw / 2, my - ph / 2, pw, ph, 3);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = theme === 'dark' ? '#F0F3FA' : '#131722';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my + 0.5);
  }
  ctx.restore();
}

function safeRatio(num: number, den: number): number | null {
  const absDen = Math.abs(den);
  if (absDen < 1e-12 || !Number.isFinite(absDen) || !Number.isFinite(num)) return null;
  return Math.abs(num) / absDen;
}

function isPeakAt(coords: XY[], i: number): boolean {
  const cur = coords[i].y;
  const prev = coords[i - 1]?.y;
  const next = coords[i + 1]?.y;
  if (prev !== undefined && next !== undefined) {
    return cur <= (prev + next) / 2;
  }
  if (prev !== undefined) return cur <= prev;
  if (next !== undefined) return cur <= next;
  return true;
}

export function drawPatternsCanvas(params: PatternsCanvasDrawParams): void {
  const {
    ctx,
    d,
    coords,
    width,
    height,
    strokeOpacity,
    dash,
    theme,
    drawHandles,
  } = params;

  if (coords.length < 2) return;

  const showBg = d.showBackground !== false;
  const showLabels = d.showLabels !== false;
  const fillBase = d.bgColor ?? d.color;
  const bgAlpha = Math.max(0, Math.min(0.85, (d.bgOpacity ?? 20) / 100)) * strokeOpacity;
  const fillRgba = hexToRgba(fillBase, bgAlpha);
  const pts = d.points;
  const hasExactPrices = pts.length === coords.length;

  // --- CHART PATTERNS ---
  if (d.tool === 'xabcd_pattern') {
    if (showBg) {
      if (coords.length >= 3) drawFilledTriangle(ctx, coords[0], coords[1], coords[2], fillRgba);
      if (coords.length >= 5) drawFilledTriangle(ctx, coords[2], coords[3], coords[4], fillRgba);
    }
    if (coords.length >= 3) {
      const r = hasExactPrices ? safeRatio(pts[2].price - pts[1].price, pts[1].price - pts[0].price) : null;
      drawRatioLine(ctx, coords[0], coords[2], r, d.color, strokeOpacity, theme, showLabels);
    }
    if (coords.length >= 4) {
      const r = hasExactPrices ? safeRatio(pts[3].price - pts[2].price, pts[2].price - pts[1].price) : null;
      drawRatioLine(ctx, coords[1], coords[3], r, d.color, strokeOpacity, theme, showLabels);
    }
    if (coords.length >= 5) {
      const rBd = hasExactPrices ? safeRatio(pts[4].price - pts[3].price, pts[3].price - pts[2].price) : null;
      drawRatioLine(ctx, coords[2], coords[4], rBd, d.color, strokeOpacity, theme, showLabels);
      const rXd = hasExactPrices ? safeRatio(pts[4].price - pts[1].price, pts[1].price - pts[0].price) : null;
      drawRatioLine(ctx, coords[0], coords[4], rXd, d.color, strokeOpacity, theme, showLabels);
    }
    drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    if (showLabels) {
      const labels = ['X', 'A', 'B', 'C', 'D'];
      for (let i = 0; i < Math.min(coords.length, labels.length); i++) {
        drawVertexBadge(ctx, coords[i], labels[i], isPeakAt(coords, i), d.color, strokeOpacity);
      }
    }
    drawHandles();
    return;
  }

  if (d.tool === 'cypher_pattern') {
    if (showBg) {
      if (coords.length >= 3) drawFilledTriangle(ctx, coords[0], coords[1], coords[2], fillRgba);
      if (coords.length >= 5) drawFilledTriangle(ctx, coords[2], coords[3], coords[4], fillRgba);
    }
    if (coords.length >= 3) {
      const r = hasExactPrices ? safeRatio(pts[2].price - pts[1].price, pts[1].price - pts[0].price) : null;
      drawRatioLine(ctx, coords[0], coords[2], r, d.color, strokeOpacity, theme, showLabels);
    }
    if (coords.length >= 4) {
      const rXc = hasExactPrices ? safeRatio(pts[3].price - pts[0].price, pts[1].price - pts[0].price) : null;
      drawRatioLine(ctx, coords[0], coords[3], rXc, d.color, strokeOpacity, theme, showLabels);
    }
    if (coords.length >= 5) {
      const rXd = hasExactPrices ? safeRatio(pts[4].price - pts[3].price, pts[3].price - pts[0].price) : null;
      drawRatioLine(ctx, coords[0], coords[4], rXd, d.color, strokeOpacity, theme, showLabels);
    }
    drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    if (showLabels) {
      const labels = ['X', 'A', 'B', 'C', 'D'];
      for (let i = 0; i < Math.min(coords.length, labels.length); i++) {
        drawVertexBadge(ctx, coords[i], labels[i], isPeakAt(coords, i), d.color, strokeOpacity);
      }
    }
    drawHandles();
    return;
  }

  if (d.tool === 'head_and_shoulders') {
    if (showBg) {
      if (coords.length >= 3) drawFilledTriangle(ctx, coords[0], coords[1], coords[2], fillRgba);
      if (coords.length >= 5) drawFilledTriangle(ctx, coords[2], coords[3], coords[4], fillRgba);
      if (coords.length >= 7) drawFilledTriangle(ctx, coords[4], coords[5], coords[6], fillRgba);
    }
    // Neckline connecting P2 and P4
    if (coords.length >= 5) {
      const n1 = coords[2];
      const n2 = coords[4];
      const dx = n2.x - n1.x;
      const dy = n2.y - n1.y;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        let xLeft = Math.min(coords[0].x, coords[coords.length - 1].x) - 24;
        let xRight = Math.max(coords[0].x, coords[coords.length - 1].x) + 24;
        if (d.extendLeft) xLeft = 0;
        if (d.extendRight) xRight = width;
        const slope = Math.abs(dx) > 0.5 ? dy / dx : 0;
        const yLeft = n1.y + slope * (xLeft - n1.x);
        const yRight = n1.y + slope * (xRight - n1.x);
        ctx.save();
        ctx.globalAlpha = 0.85 * strokeOpacity;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = Math.max(1, d.lineWidth - 0.5);
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(xLeft, yLeft);
        ctx.lineTo(xRight, yRight);
        ctx.stroke();
        ctx.restore();
      }
    }
    drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    if (showLabels) {
      if (coords.length >= 2) {
        drawVertexBadge(
          ctx,
          coords[1],
          'Left Shoulder',
          isPeakAt(coords, 1),
          d.color,
          strokeOpacity
        );
      }
      if (coords.length >= 4) {
        drawVertexBadge(ctx, coords[3], 'Head', isPeakAt(coords, 3), d.color, strokeOpacity);
      }
      if (coords.length >= 6) {
        drawVertexBadge(
          ctx,
          coords[5],
          'Right Shoulder',
          isPeakAt(coords, 5),
          d.color,
          strokeOpacity
        );
      }
    }
    drawHandles();
    return;
  }

  if (d.tool === 'abcd_pattern') {
    if (coords.length >= 3) {
      const r = hasExactPrices ? safeRatio(pts[2].price - pts[1].price, pts[1].price - pts[0].price) : null;
      drawRatioLine(ctx, coords[0], coords[2], r, d.color, strokeOpacity, theme, showLabels);
    }
    if (coords.length >= 4) {
      const r = hasExactPrices ? safeRatio(pts[3].price - pts[2].price, pts[2].price - pts[1].price) : null;
      drawRatioLine(ctx, coords[1], coords[3], r, d.color, strokeOpacity, theme, showLabels);
    }
    drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    if (showLabels) {
      const labels = ['A', 'B', 'C', 'D'];
      for (let i = 0; i < Math.min(coords.length, labels.length); i++) {
        drawVertexBadge(ctx, coords[i], labels[i], isPeakAt(coords, i), d.color, strokeOpacity);
      }
    }
    drawHandles();
    return;
  }

  if (d.tool === 'triangle_pattern') {
    if (coords.length >= 4) {
      const geom = computeTrianglePatternGeometry(
        coords[0],
        coords[1],
        coords[2],
        coords[3],
        width
      );
      if (showBg) {
        ctx.save();
        ctx.fillStyle = fillRgba;
        for (const poly of geom.fillPolygons) {
          if (poly.length < 3) continue;
          ctx.beginPath();
          ctx.moveTo(poly[0].x, poly[0].y);
          for (let i = 1; i < poly.length; i++) {
            ctx.lineTo(poly[i].x, poly[i].y);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      drawPolyline(ctx, geom.upperLine, d.color, Math.max(1, d.lineWidth), dash, strokeOpacity);
      drawPolyline(ctx, geom.lowerLine, d.color, Math.max(1, d.lineWidth), dash, strokeOpacity);
      drawPolyline(
        ctx,
        coords,
        d.color,
        Math.max(1, d.lineWidth * 0.85),
        dash,
        strokeOpacity * 0.85
      );
    } else if (coords.length === 3) {
      if (showBg) {
        drawFilledTriangle(ctx, coords[0], coords[1], coords[2], fillRgba);
      }
      drawPolyline(ctx, [coords[0], coords[2]], d.color, Math.max(1, d.lineWidth), dash, strokeOpacity * 0.9);
      drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    } else {
      drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    }
    if (showLabels) {
      const labels = ['A', 'B', 'C', 'D'];
      for (let i = 0; i < Math.min(coords.length, labels.length); i++) {
        drawVertexBadge(ctx, coords[i], labels[i], isPeakAt(coords, i), d.color, strokeOpacity);
      }
    }
    drawHandles();
    return;
  }

  if (d.tool === 'three_drives_pattern') {
    if (showBg) {
      if (coords.length >= 3) drawFilledTriangle(ctx, coords[0], coords[1], coords[2], fillRgba);
      if (coords.length >= 5) drawFilledTriangle(ctx, coords[2], coords[3], coords[4], fillRgba);
      if (coords.length >= 7) drawFilledTriangle(ctx, coords[4], coords[5], coords[6], fillRgba);
    }
    const ratioPairs: Array<[number, number, number, number]> = [
      [0, 2, 1, 0],
      [1, 3, 2, 1],
      [2, 4, 3, 2],
      [3, 5, 4, 3],
      [4, 6, 5, 4],
    ];
    for (const [aIdx, bIdx] of ratioPairs) {
      if (coords.length > bIdx) {
        const r = hasExactPrices
          ? safeRatio(pts[bIdx].price - pts[bIdx - 1].price, pts[bIdx - 1].price - pts[aIdx].price)
          : null;
        drawRatioLine(ctx, coords[aIdx], coords[bIdx], r, d.color, strokeOpacity, theme, showLabels);
      }
    }
    drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);
    if (showLabels) {
      const driveLabels: Array<[number, string]> = [
        [1, '1'],
        [2, 'A'],
        [3, '2'],
        [4, 'B'],
        [5, '3'],
      ];
      for (const [idx, lbl] of driveLabels) {
        if (coords.length > idx) {
          drawVertexBadge(ctx, coords[idx], lbl, isPeakAt(coords, idx), d.color, strokeOpacity);
        }
      }
    }
    drawHandles();
    return;
  }

  // --- ELLIOTT WAVES ---
  if (
    d.tool === 'elliott_impulse' ||
    d.tool === 'elliott_correction' ||
    d.tool === 'elliott_triangle' ||
    d.tool === 'elliott_double_combo' ||
    d.tool === 'elliott_triple_combo'
  ) {
    drawPolyline(ctx, coords, d.color, d.lineWidth, dash, strokeOpacity);

    // Converging trendlines for Elliott Triangle wave (A-C-E & B-D)
    if (d.tool === 'elliott_triangle') {
      if (coords.length >= 4) {
        const upperEnd = coords.length >= 6 ? coords[5] : coords[3];
        ctx.save();
        ctx.globalAlpha = 0.65 * strokeOpacity;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(coords[1].x, coords[1].y);
        ctx.lineTo(upperEnd.x, upperEnd.y);
        ctx.stroke();
        ctx.restore();
      }
      if (coords.length >= 5) {
        ctx.save();
        ctx.globalAlpha = 0.65 * strokeOpacity;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(coords[2].x, coords[2].y);
        ctx.lineTo(coords[4].x, coords[4].y);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (showLabels) {
      const rawLabels = getPatternPointLabels(d.tool) ?? [];
      const degree = d.elliottDegree ?? 'intermediate';
      for (let i = 0; i < Math.min(coords.length, rawLabels.length); i++) {
        const raw = rawLabels[i];
        if (i === 0 && raw === '0') continue;
        const formatted = formatElliottWaveLabel(raw, degree);
        drawElliottLabel(
          ctx,
          coords[i],
          formatted,
          isPeakAt(coords, i),
          d.color,
          strokeOpacity,
          theme
        );
      }
    }
    drawHandles();
    return;
  }

  // --- CYCLES ---
  if (d.tool === 'cyclic_lines') {
    const x0 = coords[0].x;
    const dx = Math.abs(coords[1].x - x0);
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    if (dx < 4) {
      ctx.moveTo(Math.floor(x0) + 0.5, 0);
      ctx.lineTo(Math.floor(x0) + 0.5, height);
      ctx.moveTo(Math.floor(coords[1].x) + 0.5, 0);
      ctx.lineTo(Math.floor(coords[1].x) + 0.5, height);
    } else {
      const kStart = Math.floor((0 - x0) / dx) - 1;
      const kEnd = Math.ceil((width - x0) / dx) + 1;
      const total = kEnd - kStart;
      const stride = total > 400 ? Math.ceil(total / 400) : 1;
      for (let k = kStart; k <= kEnd; k += stride) {
        const x = Math.floor(x0 + k * dx) + 0.5;
        if (x < -2 || x > width + 2) continue;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
    }
    ctx.stroke();
    ctx.restore();
    drawHandles();
    return;
  }

  if (d.tool === 'time_cycles') {
    const x0 = Math.min(coords[0].x, coords[1].x);
    const dx = Math.abs(coords[1].x - coords[0].x);
    ctx.save();
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    if (dx < 4) {
      ctx.globalAlpha = strokeOpacity;
      ctx.beginPath();
      ctx.moveTo(x0, height - 18);
      ctx.lineTo(x0, height);
      ctx.moveTo(coords[1].x, height - 18);
      ctx.lineTo(coords[1].x, height);
      ctx.stroke();
    } else {
      const rx = dx / 2;
      const ry = Math.min(dx / 2, height * 0.45);
      const kStart = Math.floor((0 - x0) / dx) - 1;
      const kEnd = Math.ceil((width - x0) / dx) + 1;
      const total = kEnd - kStart;
      const stride = total > 300 ? Math.ceil(total / 300) : 1;
      for (let k = kStart; k <= kEnd; k += stride) {
        const segStart = x0 + k * dx;
        const cx = segStart + rx;
        if (segStart + dx < -4 || segStart > width + 4) continue;
        ctx.beginPath();
        ctx.ellipse(cx, height, rx, ry, 0, Math.PI, Math.PI * 2, false);
        if (showBg && bgAlpha > 0) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = fillRgba;
          ctx.fill();
        }
        ctx.globalAlpha = strokeOpacity;
        ctx.stroke();
      }
    }
    ctx.restore();
    drawHandles();
    return;
  }

  if (d.tool === 'sine_line') {
    const halfPeriod = coords[1].x - coords[0].x;
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (Math.abs(halfPeriod) < 4) {
      ctx.moveTo(coords[0].x, coords[0].y);
      ctx.lineTo(coords[1].x, coords[1].y);
    } else {
      const yMid = (coords[0].y + coords[1].y) / 2;
      const amp = (coords[0].y - coords[1].y) / 2;
      const step = Math.max(0.75, Math.min(2.5, Math.abs(halfPeriod) / 14));
      let started = false;
      for (let x = 0; x <= width + step; x += step) {
        const px = Math.min(width, x);
        const py = yMid + amp * Math.cos((Math.PI * (px - coords[0].x)) / halfPeriod);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        if (px >= width) break;
      }
    }
    ctx.stroke();
    ctx.restore();
    drawHandles();
    return;
  }
}
