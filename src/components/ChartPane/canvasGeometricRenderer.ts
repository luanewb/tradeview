import type { DrawingObject } from '../../types/trading';
import {
  extendLine,
  getDefaultDoubleCurveControlXY,
  getEllipseParams,
  getLineDash,
  getQuadControlThroughMid,
  getRotatedRectCorners,
  hexToRgba,
  type XY,
} from './drawingGeometry';

export interface GeometricCanvasDrawParams {
  ctx: CanvasRenderingContext2D;
  d: DrawingObject;
  coords: XY[];
  width: number;
  height: number;
  strokeOpacity: number;
  dash: number[];
  isSelected: boolean;
  isDraft: boolean;
  accentColor: string;
  drawHandles: () => void;
  drawOnLineText: (
    ctx: CanvasRenderingContext2D,
    d: DrawingObject,
    xStart: number,
    xEnd: number,
    yLine: number
  ) => void;
  getOnLineTextCutout?: (
    ctx: CanvasRenderingContext2D,
    d: DrawingObject,
    xStart: number,
    xEnd: number,
    yLine: number
  ) => { x: number; y: number; w: number; h: number } | null;
  prepareOnLineText?: (
    ctx: CanvasRenderingContext2D,
    d: DrawingObject,
    xStart: number,
    xEnd: number,
    yLine: number
  ) => { cutoutRect: { x: number; y: number; w: number; h: number } | null; render: () => void } | null;
}

function clipExcludingRect(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rect: { x: number; y: number; w: number; h: number } | null
): void {
  if (!rect) return;
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip('evenodd');
}

function drawSmoothFreehandPath(ctx: CanvasRenderingContext2D, coords: XY[]): void {
  ctx.beginPath();
  ctx.moveTo(coords[0].x, coords[0].y);
  if (coords.length === 2) {
    ctx.lineTo(coords[1].x, coords[1].y);
    return;
  }
  for (let i = 1; i < coords.length - 1; i++) {
    const midX = (coords[i].x + coords[i + 1].x) / 2;
    const midY = (coords[i].y + coords[i + 1].y) / 2;
    ctx.quadraticCurveTo(coords[i].x, coords[i].y, midX, midY);
  }
  const last = coords[coords.length - 1];
  ctx.lineTo(last.x, last.y);
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  from: XY,
  to: XY,
  headLen: number,
  spread: number,
  filled: boolean,
  color: string
): void {
  if (Math.hypot(to.x - from.x, to.y - from.y) < 3) return;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const lx = to.x - headLen * Math.cos(angle - spread);
  const ly = to.y - headLen * Math.sin(angle - spread);
  const rx = to.x - headLen * Math.cos(angle + spread);
  const ry = to.y - headLen * Math.sin(angle + spread);

  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(to.x, to.y);
  ctx.lineTo(rx, ry);
  if (filled) {
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.stroke();
  }
}

export function drawGeometricCanvas(params: GeometricCanvasDrawParams): void {
  const {
    ctx,
    d,
    coords,
    width,
    height,
    strokeOpacity,
    dash,
    isSelected,
    isDraft,
    accentColor,
    drawHandles,
    drawOnLineText,
    getOnLineTextCutout,
    prepareOnLineText,
  } = params;

  if (coords.length === 0) return;

  const bgAlpha = Math.max(0, Math.min(0.85, (d.bgOpacity ?? 16) / 100)) * strokeOpacity;
  const showBg = d.showBackground !== false;

  // 1-point mark arrows
  if (d.tool === 'arrow_mark_up' || d.tool === 'arrow_mark_down') {
    const p = coords[0];
    const dir = d.tool === 'arrow_mark_up' ? 1 : -1;
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.fillStyle = d.color;
    ctx.beginPath();
    // Tip at p.y, pointing toward p.y
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 9.5, p.y + dir * 11);
    ctx.lineTo(p.x + 4, p.y + dir * 11);
    ctx.lineTo(p.x + 4, p.y + dir * 24);
    ctx.lineTo(p.x - 4, p.y + dir * 24);
    ctx.lineTo(p.x - 4, p.y + dir * 11);
    ctx.lineTo(p.x - 9.5, p.y + dir * 11);
    ctx.closePath();
    ctx.fill();

    if (isSelected) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.stroke();
    }
    ctx.restore();

    drawOnLineText(ctx, d, p.x - 40, p.x + 40, dir === 1 ? p.y + 30 : p.y - 28);
    drawHandles();
    return;
  }

  if (coords.length < 2) return;

  if (d.tool === 'brush') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isSelected) {
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = d.lineWidth + 6;
      ctx.setLineDash([]);
      drawSmoothFreehandPath(ctx, coords);
      ctx.stroke();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    drawSmoothFreehandPath(ctx, coords);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (d.tool === 'highlighter') {
    const lw = Math.max(6, d.lineWidth);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isSelected) {
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = lw + 5;
      ctx.setLineDash([]);
      drawSmoothFreehandPath(ctx, coords);
      ctx.stroke();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lw;
    ctx.setLineDash([]);
    drawSmoothFreehandPath(ctx, coords);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const [p1, p2] = coords;

  if (d.tool === 'arrow') {
    const ext = extendLine(p1, p2, width, height, Boolean(d.extendLeft), Boolean(d.extendRight));
    const txStart = Math.min(p1.x, p2.x);
    const txEnd = Math.max(p1.x, p2.x);
    const tyLine = (p1.y + p2.y) / 2;
    const preparedText = prepareOnLineText?.(ctx, d, txStart, txEnd, tyLine) ?? null;
    const cutout = preparedText
      ? preparedText.cutoutRect
      : (getOnLineTextCutout?.(ctx, d, txStart, txEnd, tyLine) ?? null);
    ctx.save();
    ctx.save();
    clipExcludingRect(ctx, width, height, cutout);
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(ext.x1, ext.y1);
    ctx.lineTo(ext.x2, ext.y2);
    ctx.stroke();
    ctx.restore();

    ctx.globalAlpha = strokeOpacity;
    ctx.setLineDash([]);
    const headLen = Math.max(10, 7 + d.lineWidth * 2.2);
    drawArrowHead(ctx, p1, p2, headLen, Math.PI / 6.5, true, d.color);
    ctx.restore();

    if (preparedText) preparedText.render();
    else if (!prepareOnLineText) drawOnLineText(ctx, d, txStart, txEnd, tyLine);
    drawHandles();
    return;
  }

  if (d.tool === 'arrow_marker') {
    const lw = Math.max(2.5, d.lineWidth + 1.5);
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const headLen = Math.min(Math.max(14, lw * 4.2), Math.max(14, len * 0.65));
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const shaftEnd: XY =
      len > headLen * 0.7
        ? { x: p2.x - Math.cos(angle) * headLen * 0.65, y: p2.y - Math.sin(angle) * headLen * 0.65 }
        : p1;
    const txStart = Math.min(p1.x, p2.x);
    const txEnd = Math.max(p1.x, p2.x);
    const tyLine = (p1.y + p2.y) / 2;
    const preparedText = prepareOnLineText?.(ctx, d, txStart, txEnd, tyLine) ?? null;
    const cutout = preparedText
      ? preparedText.cutoutRect
      : (getOnLineTextCutout?.(ctx, d, txStart, txEnd, tyLine) ?? null);

    ctx.save();
    ctx.save();
    clipExcludingRect(ctx, width, height, cutout);
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(shaftEnd.x, shaftEnd.y);
    ctx.stroke();
    ctx.restore();

    ctx.globalAlpha = strokeOpacity;
    drawArrowHead(ctx, p1, p2, headLen, Math.PI / 5.2, true, d.color);
    ctx.restore();

    if (preparedText) preparedText.render();
    else if (!prepareOnLineText) drawOnLineText(ctx, d, txStart, txEnd, tyLine);
    drawHandles();
    return;
  }

  if (d.tool === 'rectangle') {
    const xLeft = Math.min(p1.x, p2.x);
    const xRight = Math.max(p1.x, p2.x);
    const yTop = Math.min(p1.y, p2.y);
    const yBottom = Math.max(p1.y, p2.y);
    const drawX1 = d.extendLeft ? 0 : xLeft;
    const drawX2 = d.extendRight ? width : xRight;
    const rw = Math.max(2, drawX2 - drawX1);
    const rh = Math.max(2, yBottom - yTop);
    const snap = (v: number) => (d.lineWidth <= 1.5 ? Math.floor(v) + 0.5 : v);
    const tyLine = (yTop + yBottom) / 2;
    const preparedText = prepareOnLineText?.(ctx, d, drawX1, drawX2, tyLine) ?? null;

    ctx.save();
    const fillColor = d.bgColor ?? d.color;
    const fillAlpha = Math.max(0, Math.min(1, (d.bgOpacity ?? 16) / 100));
    if (showBg && fillAlpha > 0) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = hexToRgba(fillColor, fillAlpha);
      ctx.fillRect(drawX1, yTop, rw, rh);
    }

    if (d.showMidline) {
      const midWidth = d.midlineWidth ?? 1;
      const midAlpha = Math.max(0, Math.min(1, (d.midlineOpacity ?? 100) / 100));
      if (midAlpha > 0 && midWidth > 0) {
        const midY = midWidth <= 1.5 ? Math.floor(tyLine) + 0.5 : tyLine;
        const cutout = preparedText
          ? preparedText.cutoutRect
          : (getOnLineTextCutout?.(ctx, d, drawX1, drawX2, tyLine) ?? null);
        ctx.save();
        clipExcludingRect(ctx, width, height, cutout);
        ctx.globalAlpha = midAlpha;
        ctx.strokeStyle = d.midlineColor ?? '#9C27B0';
        ctx.lineWidth = midWidth;
        ctx.setLineDash(getLineDash(d.midlineStyle ?? 'dashed'));
        ctx.beginPath();
        ctx.moveTo(drawX1, midY);
        ctx.lineTo(drawX2, midY);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (strokeOpacity > 0 && d.lineWidth > 0) {
      const bx1 = snap(drawX1);
      const bx2 = snap(drawX2);
      const by1 = snap(yTop);
      const by2 = snap(yBottom);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(bx1, by1);
      ctx.lineTo(bx2, by1);
      ctx.moveTo(bx1, by2);
      ctx.lineTo(bx2, by2);
      if (!d.extendLeft) {
        ctx.moveTo(bx1, by1);
        ctx.lineTo(bx1, by2);
      }
      if (!d.extendRight) {
        ctx.moveTo(bx2, by1);
        ctx.lineTo(bx2, by2);
      }
      ctx.stroke();
    }
    ctx.restore();

    if (preparedText) preparedText.render();
    else if (!prepareOnLineText) drawOnLineText(ctx, d, drawX1, drawX2, tyLine);
    drawHandles();
    return;
  }

  if (d.tool === 'rotated_rectangle') {
    ctx.save();
    if (coords.length < 3) {
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = Math.max(1.2, d.lineWidth);
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
      drawHandles();
      return;
    }
    const corners = getRotatedRectCorners(p1, p2, coords[2]);
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.closePath();
    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha);
      ctx.fill();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();

    const cx = (corners[0].x + corners[1].x + corners[2].x + corners[3].x) / 4;
    const cy = (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4;
    drawOnLineText(ctx, d, cx - 60, cx + 60, cy);
    drawHandles();
    return;
  }

  if (d.tool === 'path') {
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(coords[0].x, coords[0].y);
    for (let i = 1; i < coords.length; i++) {
      ctx.lineTo(coords[i].x, coords[i].y);
    }
    ctx.stroke();

    ctx.setLineDash([]);
    const prev = coords[coords.length - 2];
    const last = coords[coords.length - 1];
    drawArrowHead(ctx, prev, last, Math.max(9, 6 + d.lineWidth * 2), Math.PI / 6, false, d.color);
    ctx.restore();

    drawHandles();
    return;
  }

  if (d.tool === 'polyline') {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(coords[0].x, coords[0].y);
    for (let i = 1; i < coords.length; i++) {
      ctx.lineTo(coords[i].x, coords[i].y);
    }
    if (d.closed && coords.length >= 3) {
      ctx.closePath();
      if (showBg) {
        ctx.fillStyle = hexToRgba(d.color, bgAlpha);
        ctx.fill();
      }
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();

    drawHandles();
    return;
  }

  if (d.tool === 'circle') {
    const r = Math.max(2, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    ctx.save();
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, r, 0, Math.PI * 2);
    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha);
      ctx.fill();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();

    drawOnLineText(ctx, d, p1.x - r, p1.x + r, p1.y);
    drawHandles();
    return;
  }

  if (d.tool === 'ellipse') {
    const { cx, cy, rx, ry, angle } = getEllipseParams(p1, p2, coords[2]);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), angle, 0, Math.PI * 2);
    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha);
      ctx.fill();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();

    drawOnLineText(ctx, d, cx - rx, cx + rx, cy);
    drawHandles();
    return;
  }

  if (d.tool === 'triangle') {
    ctx.save();
    if (coords.length < 3) {
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
      drawHandles();
      return;
    }
    const p3 = coords[2];
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha);
      ctx.fill();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();

    const cx = (p1.x + p2.x + p3.x) / 3;
    const cy = (p1.y + p2.y + p3.y) / 3;
    drawOnLineText(ctx, d, cx - 50, cx + 50, cy);
    drawHandles();
    return;
  }

  if (d.tool === 'arc') {
    ctx.save();
    if (coords.length < 3) {
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = d.lineWidth;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
      drawHandles();
      return;
    }
    const cp = getQuadControlThroughMid(p1, p2, coords[2]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y);
    ctx.closePath();
    if (showBg) {
      ctx.fillStyle = hexToRgba(d.color, bgAlpha);
      ctx.fill();
    }
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();

    drawHandles();
    return;
  }

  if (d.tool === 'curve') {
    ctx.save();
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    if (coords.length < 3) {
      ctx.lineTo(p2.x, p2.y);
    } else {
      const cp = getQuadControlThroughMid(p1, p2, coords[2]);
      ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y);
    }
    ctx.stroke();
    ctx.restore();

    drawHandles();
    return;
  }

  if (d.tool === 'double_curve') {
    let cp1: XY;
    let cp2: XY;
    if (coords.length >= 4) {
      cp1 = coords[2];
      cp2 = coords[3];
    } else {
      [cp1, cp2] = getDefaultDoubleCurveControlXY(p1, p2);
    }

    ctx.save();
    if (isSelected || isDraft) {
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(cp1.x, cp1.y);
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(cp2.x, cp2.y);
      ctx.stroke();
    }

    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, p2.x, p2.y);
    ctx.stroke();
    ctx.restore();

    drawHandles();
    return;
  }
}
