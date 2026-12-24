import { formatGannRatio, getRequiredPointCount } from '../../constants/drawingTools';
import type { DrawingObject, FibLevelConfig } from '../../types/trading';
import { formatPrice } from '../../utils/indicators';
import {
  PHI,
  clampLabelPos,
  extendRayFromOrigin,
  extendSegment,
  fmtLevel,
  getActiveLevels,
  hexToRgba,
  normalizeAngle,
  type XY,
} from './drawingGeometry';

export interface CanvasFibGannParams {
  ctx: CanvasRenderingContext2D;
  d: DrawingObject;
  coords: XY[];
  width: number;
  height: number;
  priceToY: (price: number) => number | null;
  timeToX: (time: number) => number | null;
  strokeOpacity: number;
  dash: number[];
  drawHandles: () => void;
}

const CHART_FONT =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

function strokeLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number,
  alpha: number,
  dash: number[] = []
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  pts: XY[],
  color: string,
  width: number,
  alpha: number,
  dash: number[] = []
): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

function fillPolygon(
  ctx: CanvasRenderingContext2D,
  pts: XY[],
  fillStyle: string
): void {
  if (pts.length < 3) return;
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  alpha: number,
  fontSize: number,
  fontWeight = 500,
  align: CanvasTextAlign = 'left'
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.font = `${fontWeight} ${fontSize}px ${CHART_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawFibGannCanvas(params: CanvasFibGannParams): void {
  const {
    ctx,
    d,
    coords,
    width,
    height,
    priceToY,
    timeToX,
    strokeOpacity,
    dash,
    drawHandles,
  } = params;

  const required = getRequiredPointCount(d.tool);
  if (coords.length < 2) return;

  // Intermediate preview for 3-point tools when only 2 points have been picked
  if (required === 3 && coords.length === 2) {
    const [p1, p2] = coords;
    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, d.color, Math.max(1, d.lineWidth), strokeOpacity, [4, 4]);
    drawHandles();
    return;
  }

  const showBg = d.showBackground !== false;
  const bgAlpha = Math.max(0, Math.min(0.6, (d.bgOpacity ?? 12) / 100));
  const showLabels = d.showLabels !== false;
  const levels = getActiveLevels(d);
  const baseLineW = Math.max(1, d.lineWidth || 1);

  // 1. FIB RETRACEMENT (2 points)
  if (d.tool === 'fibonacci') {
    const [p1, p2] = coords;
    const xStart = d.extendLeft ? 0 : Math.min(p1.x, p2.x);
    const xEnd = d.extendRight ? width : Math.max(p1.x, p2.x, Math.min(p1.x, p2.x) + 80);
    const w = Math.max(10, xEnd - xStart);
    const startPrice = d.reverse ? d.points[0].price : d.points[1].price;
    const priceDiff = d.reverse
      ? d.points[0].price - d.points[1].price
      : d.points[1].price - d.points[0].price;
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    for (let idx = 0; idx < sorted.length; idx++) {
      const fib = sorted[idx];
      const levelPrice = startPrice - priceDiff * fib.level;
      const y = priceToY(levelPrice);
      if (y === null || !Number.isFinite(y)) continue;

      const nextFib = sorted[idx + 1];
      if (showBg && nextFib) {
        const nextY = priceToY(startPrice - priceDiff * nextFib.level);
        if (nextY !== null && Number.isFinite(nextY)) {
          ctx.fillStyle = hexToRgba(nextFib.color, bgAlpha);
          ctx.fillRect(xStart, Math.min(y, nextY), w, Math.abs(nextY - y));
        }
      }

      strokeLine(ctx, xStart, y, xEnd, y, fib.color, baseLineW, strokeOpacity, dash);
      if (showLabels) {
        drawText(
          ctx,
          `${fmtLevel(fib.level)} (${formatPrice(levelPrice)})`,
          xStart + 4,
          y - 3,
          fib.color,
          strokeOpacity,
          10.5,
          500
        );
      }
    }

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, '#787B86', 1, strokeOpacity * 0.8, [4, 4]);
    drawHandles();
    return;
  }

  // 2. TREND-BASED FIB EXTENSION (3 points)
  if (d.tool === 'fib_extension') {
    const [p1, p2, p3] = coords;
    const rawDiff = d.points[1].price - d.points[0].price;
    const priceDiff = d.reverse ? -rawDiff : rawDiff;
    const basePrice = d.points[2].price;
    const xStart = d.extendLeft ? 0 : Math.min(p2.x, p3.x);
    const xEnd = d.extendRight ? width : Math.max(p2.x, p3.x, Math.min(p2.x, p3.x) + 180);
    const w = Math.max(40, xEnd - xStart);
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    for (let idx = 0; idx < sorted.length; idx++) {
      const fib = sorted[idx];
      const levelPrice = basePrice + priceDiff * fib.level;
      const y = priceToY(levelPrice);
      if (y === null || !Number.isFinite(y)) continue;

      const nextFib = sorted[idx + 1];
      if (showBg && nextFib) {
        const nextY = priceToY(basePrice + priceDiff * nextFib.level);
        if (nextY !== null && Number.isFinite(nextY)) {
          ctx.fillStyle = hexToRgba(nextFib.color, bgAlpha);
          ctx.fillRect(xStart, Math.min(y, nextY), w, Math.abs(nextY - y));
        }
      }

      strokeLine(ctx, xStart, y, xEnd, y, fib.color, baseLineW, strokeOpacity, dash);
      if (showLabels) {
        drawText(
          ctx,
          `${fmtLevel(fib.level)} (${formatPrice(levelPrice)})`,
          xStart + 4,
          y - 3,
          fib.color,
          strokeOpacity,
          10.5,
          500
        );
      }
    }

    strokePolyline(ctx, [p1, p2, p3], '#787B86', 1, strokeOpacity * 0.8, [4, 4]);
    drawHandles();
    return;
  }

  // 3. FIB CHANNEL (3 points)
  if (d.tool === 'fib_channel') {
    const [p1, p2, p3] = coords;
    const vx = p2.x - p1.x;
    const vy = p2.y - p1.y;
    const vLenSq = vx * vx + vy * vy;
    if (vLenSq < 0.25) {
      drawHandles();
      return;
    }
    const projT = ((p3.x - p1.x) * vx + (p3.y - p1.y) * vy) / vLenSq;
    const perpX = p3.x - (p1.x + projT * vx);
    const perpY = p3.y - (p1.y + projT * vy);
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    const getLinePts = (lvl: number) => {
      const f = d.reverse ? 1 - lvl : lvl;
      const a = { x: p1.x + f * perpX, y: p1.y + f * perpY };
      const b = { x: p2.x + f * perpX, y: p2.y + f * perpY };
      return extendSegment(a, b, width, height, Boolean(d.extendLeft), Boolean(d.extendRight));
    };

    for (let idx = 0; idx < sorted.length; idx++) {
      const fib = sorted[idx];
      const cur = getLinePts(fib.level);
      const nextFib = sorted[idx + 1];
      if (showBg && nextFib) {
        const next = getLinePts(nextFib.level);
        fillPolygon(
          ctx,
          [
            { x: cur.x1, y: cur.y1 },
            { x: cur.x2, y: cur.y2 },
            { x: next.x2, y: next.y2 },
            { x: next.x1, y: next.y1 },
          ],
          hexToRgba(nextFib.color, bgAlpha)
        );
      }

      strokeLine(ctx, cur.x1, cur.y1, cur.x2, cur.y2, fib.color, baseLineW, strokeOpacity, dash);
      if (showLabels) {
        const f = d.reverse ? 1 - fib.level : fib.level;
        drawText(
          ctx,
          fmtLevel(fib.level),
          p1.x + f * perpX + 4,
          p1.y + f * perpY - 4,
          fib.color,
          strokeOpacity,
          10.5,
          500
        );
      }
    }

    strokeLine(ctx, p1.x, p1.y, p3.x, p3.y, '#787B86', 1, strokeOpacity * 0.65, [3, 3]);
    drawHandles();
    return;
  }

  // 4. FIB TIME ZONE (2 points)
  if (d.tool === 'fib_timezone') {
    const [p1, p2] = coords;
    const dt = d.points[1].time - d.points[0].time;
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const items = sorted
      .map((fib) => {
        const x = dt === 0 ? (fib.level === 0 ? p1.x : null) : timeToX(d.points[0].time + fib.level * dt);
        return x !== null && Number.isFinite(x) ? { fib, x } : null;
      })
      .filter((it): it is { fib: FibLevelConfig; x: number } => it !== null);

    for (let idx = 0; idx < items.length; idx++) {
      const { fib, x } = items[idx];
      const next = items[idx + 1];
      if (showBg && next && idx % 2 === 0) {
        const rx = Math.max(-50, Math.min(x, next.x));
        const rw = Math.min(width + 100, Math.abs(next.x - x));
        ctx.fillStyle = hexToRgba(fib.color, bgAlpha * 0.65);
        ctx.fillRect(rx, 0, rw, height);
      }
      if (x >= -50 && x <= width + 50) {
        strokeLine(ctx, x, 0, x, height, fib.color, baseLineW, strokeOpacity, dash);
        if (showLabels) {
          drawText(ctx, fmtLevel(fib.level), x + 4, 18, fib.color, strokeOpacity, 10.5, 600);
        }
      }
    }

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, '#787B86', 1, strokeOpacity * 0.8, [4, 4]);
    drawHandles();
    return;
  }

  // 5. FIB SPEED RESISTANCE FAN (2 points)
  if (d.tool === 'fib_speed_fan') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const hasSize = Math.hypot(dx, dy) >= 1;

    const rx = Math.min(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.max(4, Math.abs(dx));
    const rh = Math.max(4, Math.abs(dy));
    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha * 0.5);
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.save();
    ctx.globalAlpha = strokeOpacity * 0.45;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();

    if (hasSize) {
      const priceRays = sorted.map((fib) => {
        const target = { x: p2.x, y: p1.y + fib.level * dy };
        const far = extendRayFromOrigin(p1.x, p1.y, target.x - p1.x, target.y - p1.y, width, height);
        return { fib, target, far };
      });
      const timeRays = sorted
        .filter((f) => f.level < 1)
        .map((fib) => {
          const target = { x: p1.x + fib.level * dx, y: p2.y };
          const far = extendRayFromOrigin(p1.x, p1.y, target.x - p1.x, target.y - p1.y, width, height);
          return { fib, target, far };
        });

      if (showBg) {
        for (let i = 0; i < priceRays.length - 1; i++) {
          fillPolygon(ctx, [p1, priceRays[i].far, priceRays[i + 1].far], hexToRgba(priceRays[i].fib.color, bgAlpha * 0.6));
        }
        for (let i = 0; i < timeRays.length - 1; i++) {
          fillPolygon(ctx, [p1, timeRays[i].far, timeRays[i + 1].far], hexToRgba(timeRays[i].fib.color, bgAlpha * 0.6));
        }
      }

      for (const fib of sorted) {
        strokeLine(ctx, p1.x, p1.y + fib.level * dy, p2.x, p1.y + fib.level * dy, fib.color, 1, strokeOpacity * 0.25, [3, 3]);
        strokeLine(ctx, p1.x + fib.level * dx, p1.y, p1.x + fib.level * dx, p2.y, fib.color, 1, strokeOpacity * 0.25, [3, 3]);
      }

      for (const r of [...priceRays, ...timeRays]) {
        strokeLine(
          ctx,
          p1.x,
          p1.y,
          r.far.x,
          r.far.y,
          r.fib.color,
          r.fib.level === 1 ? baseLineW + 0.5 : baseLineW,
          strokeOpacity,
          dash
        );
        if (showLabels) {
          drawText(
            ctx,
            fmtLevel(r.fib.level),
            r.target.x + (dx >= 0 ? 4 : -26),
            r.target.y + 4,
            r.fib.color,
            strokeOpacity,
            10,
            600
          );
        }
      }
    }

    drawHandles();
    return;
  }

  // 6. TREND-BASED FIB TIME (3 points)
  if (d.tool === 'fib_trend_time') {
    const [p1, p2, p3] = coords;
    const dt = d.points[1].time - d.points[0].time;
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const items = sorted
      .map((fib) => {
        const x = dt === 0 ? (fib.level === 0 ? p3.x : null) : timeToX(d.points[2].time + fib.level * dt);
        return x !== null && Number.isFinite(x) ? { fib, x } : null;
      })
      .filter((it): it is { fib: FibLevelConfig; x: number } => it !== null);

    for (let idx = 0; idx < items.length; idx++) {
      const { fib, x } = items[idx];
      const next = items[idx + 1];
      if (showBg && next && idx % 2 === 0) {
        const rx = Math.max(-50, Math.min(x, next.x));
        const rw = Math.min(width + 100, Math.abs(next.x - x));
        ctx.fillStyle = hexToRgba(fib.color, bgAlpha * 0.65);
        ctx.fillRect(rx, 0, rw, height);
      }
      if (x >= -50 && x <= width + 50) {
        strokeLine(ctx, x, 0, x, height, fib.color, baseLineW, strokeOpacity, dash);
        if (showLabels) {
          drawText(ctx, fmtLevel(fib.level), x + 4, 18, fib.color, strokeOpacity, 10.5, 600);
        }
      }
    }

    strokePolyline(ctx, [p1, p2, p3], '#787B86', 1, strokeOpacity * 0.8, [4, 4]);
    drawHandles();
    return;
  }

  // 7. FIB CIRCLES (2 points)
  if (d.tool === 'fib_circles') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const baseR = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    const sorted = [...levels].sort((a, b) => b.level - a.level);

    if (baseR >= 1) {
      for (const fib of sorted) {
        const r = fib.level * baseR;
        if (r > Math.max(width, height) * 3) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, r, 0, Math.PI * 2);
        if (showBg) {
          ctx.fillStyle = hexToRgba(fib.color, bgAlpha * 0.35);
          ctx.fill();
        }
        ctx.globalAlpha = strokeOpacity;
        ctx.strokeStyle = fib.color;
        ctx.lineWidth = baseLineW;
        ctx.setLineDash(dash);
        ctx.stroke();
        ctx.restore();

        if (showLabels) {
          const lx = p1.x + r * Math.cos(theta);
          const ly = p1.y + r * Math.sin(theta);
          if (lx > 4 && lx < width - 28 && ly > 12 && ly < height - 6) {
            drawText(ctx, fmtLevel(fib.level), lx + 4, ly - 4, fib.color, strokeOpacity, 10, 600);
          }
        }
      }
    }

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, '#787B86', 1, strokeOpacity * 0.75, [4, 4]);
    drawHandles();
    return;
  }

  // 8. FIB SPIRAL (2 points)
  if (d.tool === 'fib_spiral') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const r0 = Math.max(4, Math.hypot(dx, dy));
    const theta0 = Math.atan2(dy, dx);
    const dir = d.reverse ? -1 : 1;
    const maxR = Math.max(width, height) * 2.5;

    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let t = -2.5 * Math.PI; t <= 3.5 * Math.PI; t += 0.06) {
      const r = r0 * Math.pow(PHI, (2 * t) / Math.PI);
      if (!Number.isFinite(r) || r > maxR) break;
      const angle = theta0 + dir * t;
      const x = p1.x + r * Math.cos(angle);
      const y = p1.y + r * Math.sin(angle);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    if (started) {
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = Math.max(1.5, baseLineW);
      ctx.setLineDash(dash);
      ctx.stroke();
    }
    ctx.restore();

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, '#787B86', 1, strokeOpacity * 0.75, [4, 4]);
    drawHandles();
    return;
  }

  // 9. FIB SPEED RESISTANCE ARCS (2 points)
  if (d.tool === 'fib_arcs') {
    const [p1, p2] = coords;
    const center = d.reverse ? p1 : p2;
    const target = d.reverse ? p2 : p1;
    const dx = target.x - center.x;
    const dy = target.y - center.y;
    const baseR = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    const sorted = [...levels].sort((a, b) => b.level - a.level);

    if (baseR >= 1) {
      for (const fib of sorted) {
        const r = fib.level * baseR;
        if (r > Math.max(width, height) * 3) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(center.x, center.y, r, theta - Math.PI / 2, theta + Math.PI / 2, false);
        if (showBg) {
          ctx.fillStyle = hexToRgba(fib.color, bgAlpha * 0.4);
          ctx.fill();
        }
        ctx.globalAlpha = strokeOpacity;
        ctx.strokeStyle = fib.color;
        ctx.lineWidth = baseLineW;
        ctx.setLineDash(dash);
        ctx.stroke();
        ctx.restore();

        if (showLabels) {
          const lx = center.x + r * Math.cos(theta);
          const ly = center.y + r * Math.sin(theta);
          if (lx > 4 && lx < width - 28 && ly > 12 && ly < height - 6) {
            drawText(ctx, fmtLevel(fib.level), lx + 3, ly - 3, fib.color, strokeOpacity, 10, 600);
          }
        }
      }
    }

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, '#787B86', 1, strokeOpacity * 0.75, [4, 4]);
    drawHandles();
    return;
  }

  // 10. FIB WEDGE (3 points)
  if (d.tool === 'fib_wedge') {
    const [p1, p2, p3] = coords;
    const r2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const r3 = Math.hypot(p3.x - p1.x, p3.y - p1.y);
    const a2 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const a3 = Math.atan2(p3.y - p1.y, p3.x - p1.x);
    const delta = normalizeAngle(a3 - a2);
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    const sampleArcPoints = (lvl: number): XY[] => {
      const steps = 28;
      const pts: XY[] = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const ang = a2 + u * delta;
        const r = lvl * (r2 * (1 - u) + r3 * u);
        pts.push({ x: p1.x + r * Math.cos(ang), y: p1.y + r * Math.sin(ang) });
      }
      return pts;
    };

    if (r2 >= 1 && r3 >= 1) {
      for (let idx = 0; idx < sorted.length; idx++) {
        const fib = sorted[idx];
        const pts = sampleArcPoints(fib.level);
        if (showBg) {
          const prevPts = idx > 0 ? sampleArcPoints(sorted[idx - 1].level) : [p1];
          fillPolygon(ctx, [...pts, ...prevPts.slice().reverse()], hexToRgba(fib.color, bgAlpha * 0.65));
        }
        strokePolyline(ctx, pts, fib.color, baseLineW, strokeOpacity, dash);
        if (showLabels) {
          const midPt = pts[Math.floor(pts.length / 2)];
          if (midPt) {
            drawText(ctx, fmtLevel(fib.level), midPt.x + 3, midPt.y - 3, fib.color, strokeOpacity, 10, 600);
          }
        }
      }
    }

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, d.color, Math.max(1.2, baseLineW), strokeOpacity);
    strokeLine(ctx, p1.x, p1.y, p3.x, p3.y, d.color, Math.max(1.2, baseLineW), strokeOpacity);
    drawHandles();
    return;
  }

  // 11. PITCHFAN (3 points)
  if (d.tool === 'pitchfan') {
    const [p1, p2, p3] = coords;
    const mid = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    const rays: Array<{ label: string; color: string; far: XY; level: number; side: number }> = [];
    for (const fib of sorted) {
      if (fib.level === 0) {
        rays.push({
          label: '0',
          color: fib.color,
          far: extendRayFromOrigin(p1.x, p1.y, mid.x - p1.x, mid.y - p1.y, width, height),
          level: 0,
          side: 0,
        });
      } else {
        const t2 = { x: mid.x + fib.level * (p2.x - mid.x), y: mid.y + fib.level * (p2.y - mid.y) };
        const t3 = { x: mid.x + fib.level * (p3.x - mid.x), y: mid.y + fib.level * (p3.y - mid.y) };
        rays.push({
          label: fmtLevel(fib.level),
          color: fib.color,
          far: extendRayFromOrigin(p1.x, p1.y, t2.x - p1.x, t2.y - p1.y, width, height),
          level: fib.level,
          side: -1,
        });
        rays.push({
          label: fmtLevel(fib.level),
          color: fib.color,
          far: extendRayFromOrigin(p1.x, p1.y, t3.x - p1.x, t3.y - p1.y, width, height),
          level: fib.level,
          side: 1,
        });
      }
    }

    if (showBg) {
      const negRays = rays.filter((r) => r.side <= 0).sort((a, b) => a.level - b.level);
      const posRays = rays.filter((r) => r.side >= 0).sort((a, b) => a.level - b.level);
      for (const branch of [negRays, posRays]) {
        for (let i = 0; i < branch.length - 1; i++) {
          fillPolygon(ctx, [p1, branch[i].far, branch[i + 1].far], hexToRgba(branch[i + 1].color, bgAlpha * 0.6));
        }
      }
    }

    for (const r of rays) {
      strokeLine(
        ctx,
        p1.x,
        p1.y,
        r.far.x,
        r.far.y,
        r.color,
        r.level === 0 || r.level === 1 ? baseLineW + 0.5 : baseLineW,
        strokeOpacity,
        dash
      );
      if (showLabels) {
        const lp = clampLabelPos(p1.x, p1.y, r.far.x, r.far.y, width, height);
        drawText(ctx, r.label, lp.x + 3, lp.y - 3, r.color, strokeOpacity, 10, 600);
      }
    }

    strokeLine(ctx, p2.x, p2.y, p3.x, p3.y, '#787B86', 1, strokeOpacity * 0.75, [4, 4]);
    drawHandles();
    return;
  }

  // 12. GANN BOX (2 points)
  if (d.tool === 'gann_box') {
    const [p1, p2] = coords;
    const left = Math.min(p1.x, p2.x);
    const right = Math.max(p1.x, p2.x);
    const top = Math.min(p1.y, p2.y);
    const bottom = Math.max(p1.y, p2.y);
    const w = Math.max(4, right - left);
    const h = Math.max(4, bottom - top);
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha * 0.5);
      ctx.fillRect(left, top, w, h);
    }
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = baseLineW;
    ctx.strokeRect(left, top, w, h);
    ctx.restore();

    for (let idx = 0; idx < sorted.length; idx++) {
      const lvl = sorted[idx];
      const x = left + lvl.level * w;
      const y = top + lvl.level * h;
      const next = sorted[idx + 1];
      if (showBg && next && idx % 2 === 0) {
        ctx.fillStyle = hexToRgba(lvl.color, bgAlpha * 0.45);
        ctx.fillRect(left, y, w, (next.level - lvl.level) * h);
      }
      const lw = lvl.level === 0 || lvl.level === 1 ? baseLineW : 1;
      strokeLine(ctx, left, y, right, y, lvl.color, lw, strokeOpacity, dash);
      strokeLine(ctx, x, top, x, bottom, lvl.color, lw, strokeOpacity, dash);
      if (showLabels) {
        drawText(ctx, fmtLevel(lvl.level), right + 4, y + 3, lvl.color, strokeOpacity, 9.5, 500);
        drawText(ctx, fmtLevel(lvl.level), x, bottom + 12, lvl.color, strokeOpacity, 9.5, 500, 'center');
      }
    }

    strokeLine(ctx, p1.x, p1.y, p2.x, p2.y, d.color, 1, strokeOpacity * 0.7);
    strokeLine(ctx, p1.x, p2.y, p2.x, p1.y, d.color, 1, strokeOpacity * 0.45, [3, 3]);
    strokeLine(ctx, p1.x, p1.y, p2.x, (p1.y + p2.y) / 2, d.color, 1, strokeOpacity * 0.45);
    strokeLine(ctx, p1.x, p1.y, (p1.x + p2.x) / 2, p2.y, d.color, 1, strokeOpacity * 0.45);
    drawHandles();
    return;
  }

  // 13. GANN SQUARE FIXED (2 points, locked 1:1 visual square)
  if (d.tool === 'gann_square_fixed') {
    const [p1, p2] = coords;
    const sx = p2.x >= p1.x ? 1 : -1;
    const sy = p2.y >= p1.y ? 1 : -1;
    const side = Math.max(20, Math.max(Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y)));
    const q2 = { x: p1.x + sx * side, y: p1.y + sy * side };
    const left = Math.min(p1.x, q2.x);
    const top = Math.min(p1.y, q2.y);
    const midX = left + side / 2;
    const midY = top + side / 2;
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha * 0.5);
      ctx.fillRect(left, top, side, side);
    }
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = baseLineW;
    ctx.strokeRect(left, top, side, side);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, side, side);
    ctx.clip();

    for (const lvl of sorted) {
      const x = left + lvl.level * side;
      const y = top + lvl.level * side;
      strokeLine(ctx, left, y, left + side, y, lvl.color, 1, strokeOpacity * 0.65);
      strokeLine(ctx, x, top, x, top + side, lvl.color, 1, strokeOpacity * 0.65);
      if (lvl.level > 0) {
        ctx.save();
        ctx.globalAlpha = strokeOpacity * 0.65;
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = 1;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, lvl.level * side, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    strokeLine(ctx, left, top, left + side, top + side, d.color, 1.1, strokeOpacity * 0.85);
    strokeLine(ctx, left, top + side, left + side, top, d.color, 1.1, strokeOpacity * 0.85);
    strokePolyline(
      ctx,
      [
        { x: midX, y: top },
        { x: left + side, y: midY },
        { x: midX, y: top + side },
        { x: left, y: midY },
        { x: midX, y: top },
      ],
      d.color,
      1,
      strokeOpacity * 0.7
    );
    ctx.restore();

    if (showLabels) {
      for (const lvl of sorted) {
        drawText(
          ctx,
          fmtLevel(lvl.level),
          left + side + 4,
          top + lvl.level * side + 3,
          lvl.color,
          strokeOpacity,
          9.5,
          500
        );
      }
    }
    drawHandles();
    return;
  }

  // 14. GANN SQUARE (2 points, flexible price-time box with fan & elliptical arcs)
  if (d.tool === 'gann_square') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const left = Math.min(p1.x, p2.x);
    const top = Math.min(p1.y, p2.y);
    const w = Math.max(4, Math.abs(dx));
    const h = Math.max(4, Math.abs(dy));
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const fanRatios = [0.25, 1 / 3, 0.5, 1];

    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha * 0.5);
      ctx.fillRect(left, top, w, h);
    }
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = baseLineW;
    ctx.strokeRect(left, top, w, h);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, w, h);
    ctx.clip();

    for (const lvl of sorted) {
      const x = left + lvl.level * w;
      const y = top + lvl.level * h;
      strokeLine(ctx, left, y, left + w, y, lvl.color, 1, strokeOpacity * 0.6);
      strokeLine(ctx, x, top, x, top + h, lvl.color, 1, strokeOpacity * 0.6);
      if (lvl.level > 0) {
        ctx.save();
        ctx.globalAlpha = strokeOpacity * 0.65;
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = 1;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.ellipse(p1.x, p1.y, lvl.level * w, lvl.level * h, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const r of fanRatios) {
      strokeLine(
        ctx,
        p1.x,
        p1.y,
        p2.x,
        p1.y + r * dy,
        d.color,
        r === 1 ? 1.2 : 1,
        strokeOpacity * (r === 1 ? 0.9 : 0.6)
      );
      if (r < 1) {
        strokeLine(ctx, p1.x, p1.y, p1.x + r * dx, p2.y, d.color, 1, strokeOpacity * 0.6);
      }
    }
    ctx.restore();

    if (showLabels) {
      for (const lvl of sorted) {
        drawText(
          ctx,
          fmtLevel(lvl.level),
          left + w + 4,
          top + lvl.level * h + 3,
          lvl.color,
          strokeOpacity,
          9.5,
          500
        );
        drawText(
          ctx,
          fmtLevel(lvl.level),
          left + lvl.level * w,
          top + h + 12,
          lvl.color,
          strokeOpacity,
          9.5,
          500,
          'center'
        );
      }
    }
    drawHandles();
    return;
  }

  // 15. GANN FAN (2 points)
  if (d.tool === 'gann_fan') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const hasSize = Math.hypot(dx, dy) >= 1;

    if (hasSize) {
      const rays = sorted.map((fib) => {
        const far = extendRayFromOrigin(p1.x, p1.y, dx, dy * fib.level, width, height);
        return { fib, far };
      });

      if (showBg) {
        for (let i = 0; i < rays.length - 1; i++) {
          fillPolygon(ctx, [p1, rays[i].far, rays[i + 1].far], hexToRgba(rays[i].fib.color, bgAlpha * 0.7));
        }
      }

      for (const r of rays) {
        const isOneToOne = Math.abs(r.fib.level - 1) < 0.01;
        strokeLine(
          ctx,
          p1.x,
          p1.y,
          r.far.x,
          r.far.y,
          r.fib.color,
          isOneToOne ? baseLineW + 0.8 : baseLineW,
          strokeOpacity,
          dash
        );
        if (showLabels) {
          const lp = clampLabelPos(p1.x, p1.y, r.far.x, r.far.y, width, height);
          drawText(
            ctx,
            formatGannRatio(r.fib.level),
            lp.x + 3,
            lp.y - 3,
            r.fib.color,
            strokeOpacity,
            10,
            isOneToOne ? 700 : 600
          );
        }
      }
    }

    drawHandles();
  }
}
