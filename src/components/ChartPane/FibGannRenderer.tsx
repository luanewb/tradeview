import React from 'react';
import {
  formatGannRatio,
  getDefaultLevelsForTool,
  getRequiredPointCount,
} from '../../constants/drawingTools';
import type { DrawingObject, FibLevelConfig } from '../../types/trading';
import { formatPrice } from '../../utils/indicators';

export interface FibGannRenderParams {
  d: DrawingObject;
  coords: Array<{ x: number; y: number }>;
  width: number;
  height: number;
  priceToY: (price: number) => number | null;
  timeToX: (time: number) => number | null;
  isDraft: boolean;
  interactiveClass: string;
  strokeOpacity: number;
  dash: string | undefined;
  renderHandle: (x: number, y: number, idx: number, cursor?: string) => React.ReactNode;
  startHandleDrag: (e: React.MouseEvent, d: DrawingObject, handleIdx: number | 'body') => void;
  openSettings: (e: React.MouseEvent, d: DrawingObject) => void;
}

const PHI = 1.61803398875;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(41, 98, 255, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getActiveLevels(d: DrawingObject): FibLevelConfig[] {
  const list = d.customLevels ?? getDefaultLevelsForTool(d.tool);
  return list.filter((l) => l.enabled);
}

function extendRayFromOrigin(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  width: number,
  height: number
): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return { x: ox, y: oy };
  const scale = (Math.max(width, height) * 3.5) / len;
  return { x: ox + dx * scale, y: oy + dy * scale };
}

function extendSegment(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  width: number,
  height: number,
  extendLeft: boolean,
  extendRight: boolean
): { x1: number; y1: number; x2: number; y2: number } {
  if (!extendLeft && !extendRight) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const scale = (Math.max(width, height) * 3.5) / len;
  return {
    x1: extendLeft ? p1.x - dx * scale : p1.x,
    y1: extendLeft ? p1.y - dy * scale : p1.y,
    x2: extendRight ? p1.x + dx * scale : p2.x,
    y2: extendRight ? p1.y + dy * scale : p2.y,
  };
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clampLabelPos(
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  width: number,
  height: number
): { x: number; y: number } {
  const dx = tx - ox;
  const dy = ty - oy;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { x: ox, y: oy };
  const pad = 28;
  let tMax = 1;
  if (dx > 0.001) tMax = Math.min(tMax, (width - pad - ox) / dx);
  if (dx < -0.001) tMax = Math.min(tMax, (pad - ox) / dx);
  if (dy > 0.001) tMax = Math.min(tMax, (height - pad - oy) / dy);
  if (dy < -0.001) tMax = Math.min(tMax, (pad - oy) / dy);
  tMax = Math.max(0.08, Math.min(0.88, tMax));
  return { x: ox + dx * tMax, y: oy + dy * tMax };
}

function fmtLevel(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
}

export function renderFibGannShape(params: FibGannRenderParams): React.ReactNode {
  const {
    d,
    coords,
    width,
    height,
    priceToY,
    timeToX,
    interactiveClass,
    strokeOpacity,
    dash,
    renderHandle,
    startHandleDrag,
    openSettings,
  } = params;

  const required = getRequiredPointCount(d.tool);
  if (coords.length < 2) return null;

  // Intermediate preview for 3-point tools when only 2 points have been picked
  if (required === 3 && coords.length === 2) {
    const [p1, p2] = coords;
    return (
      <g key={d.id}>
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke={d.color}
          strokeOpacity={strokeOpacity}
          strokeWidth={Math.max(1, d.lineWidth)}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
  }

  const showBg = d.showBackground !== false;
  const bgAlpha = Math.max(0, Math.min(0.6, (d.bgOpacity ?? 12) / 100));
  const showLabels = d.showLabels !== false;
  const levels = getActiveLevels(d);
  const baseLineW = Math.max(1, d.lineWidth || 1);

  const hitHandlers = {
    className: interactiveClass,
    onMouseDown: (e: React.MouseEvent) => startHandleDrag(e, d, 'body'),
    onDoubleClick: (e: React.MouseEvent) => openSettings(e, d),
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
  };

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

    return (
      <g key={d.id}>
        <rect
          x={xStart}
          y={Math.min(p1.y, p2.y)}
          width={w}
          height={Math.max(12, Math.abs(p2.y - p1.y))}
          fill="transparent"
          {...hitHandlers}
        />
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="transparent"
          strokeWidth={12}
          {...hitHandlers}
        />
        {sorted.map((fib, idx) => {
          const levelPrice = startPrice - priceDiff * fib.level;
          const y = priceToY(levelPrice);
          if (y === null || !Number.isFinite(y)) return null;
          const nextFib = sorted[idx + 1];
          const nextPrice = nextFib ? startPrice - priceDiff * nextFib.level : null;
          const nextY = nextPrice !== null ? priceToY(nextPrice) : null;
          return (
            <g key={fib.level} className="pointer-events-none">
              {showBg && nextFib && nextY !== null && Number.isFinite(nextY) && (
                <rect
                  x={xStart}
                  y={Math.min(y, nextY)}
                  width={w}
                  height={Math.abs(nextY - y)}
                  fill={hexToRgba(nextFib.color, bgAlpha)}
                />
              )}
              <line
                x1={xStart}
                y1={y}
                x2={xEnd}
                y2={y}
                stroke={fib.color}
                strokeOpacity={strokeOpacity}
                strokeWidth={baseLineW}
                strokeDasharray={dash}
              />
              {showLabels && (
                <text
                  x={xStart + 4}
                  y={y - 3}
                  fontSize={10.5}
                  fontWeight={500}
                  fill={fib.color}
                  fillOpacity={strokeOpacity}
                  className="tabular-nums"
                >
                  {fmtLevel(fib.level)} ({formatPrice(levelPrice)})
                </text>
              )}
            </g>
          );
        })}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.8}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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

    return (
      <g key={d.id}>
        <polyline
          points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
          fill="none"
          stroke="transparent"
          strokeWidth={12}
          {...hitHandlers}
        />
        {sorted.map((fib, idx) => {
          const levelPrice = basePrice + priceDiff * fib.level;
          const y = priceToY(levelPrice);
          if (y === null || !Number.isFinite(y)) return null;
          const nextFib = sorted[idx + 1];
          const nextPrice = nextFib ? basePrice + priceDiff * nextFib.level : null;
          const nextY = nextPrice !== null ? priceToY(nextPrice) : null;
          return (
            <g key={fib.level} className="pointer-events-none">
              {showBg && nextFib && nextY !== null && Number.isFinite(nextY) && (
                <rect
                  x={xStart}
                  y={Math.min(y, nextY)}
                  width={w}
                  height={Math.abs(nextY - y)}
                  fill={hexToRgba(nextFib.color, bgAlpha)}
                />
              )}
              <line
                x1={xStart}
                y1={y}
                x2={xEnd}
                y2={y}
                stroke={fib.color}
                strokeOpacity={strokeOpacity}
                strokeWidth={baseLineW}
                strokeDasharray={dash}
              />
              {showLabels && (
                <text
                  x={xStart + 4}
                  y={y - 3}
                  fontSize={10.5}
                  fontWeight={500}
                  fill={fib.color}
                  fillOpacity={strokeOpacity}
                  className="tabular-nums"
                >
                  {fmtLevel(fib.level)} ({formatPrice(levelPrice)})
                </text>
              )}
            </g>
          );
        })}
        <polyline
          points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
          fill="none"
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.8}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
        {renderHandle(p3.x, p3.y, 2)}
      </g>
    );
  }

  // 3. FIB CHANNEL (3 points)
  if (d.tool === 'fib_channel') {
    const [p1, p2, p3] = coords;
    const vx = p2.x - p1.x;
    const vy = p2.y - p1.y;
    const vLenSq = vx * vx + vy * vy;
    if (vLenSq < 0.25) {
      return (
        <g key={d.id}>
          {renderHandle(p1.x, p1.y, 0)}
          {renderHandle(p2.x, p2.y, 1)}
          {renderHandle(p3.x, p3.y, 2)}
        </g>
      );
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

    return (
      <g key={d.id}>
        {sorted.map((fib, idx) => {
          const cur = getLinePts(fib.level);
          const nextFib = sorted[idx + 1];
          const next = nextFib ? getLinePts(nextFib.level) : null;
          const lblX = p1.x + (d.reverse ? 1 - fib.level : fib.level) * perpX;
          const lblY = p1.y + (d.reverse ? 1 - fib.level : fib.level) * perpY;
          return (
            <g key={fib.level}>
              {showBg && nextFib && next && (
                <polygon
                  points={`${cur.x1},${cur.y1} ${cur.x2},${cur.y2} ${next.x2},${next.y2} ${next.x1},${next.y1}`}
                  fill={hexToRgba(nextFib.color, bgAlpha)}
                  className="pointer-events-none"
                />
              )}
              <line
                x1={cur.x1}
                y1={cur.y1}
                x2={cur.x2}
                y2={cur.y2}
                stroke="transparent"
                strokeWidth={10}
                {...hitHandlers}
              />
              <line
                x1={cur.x1}
                y1={cur.y1}
                x2={cur.x2}
                y2={cur.y2}
                stroke={fib.color}
                strokeOpacity={strokeOpacity}
                strokeWidth={baseLineW}
                strokeDasharray={dash}
                className="pointer-events-none"
              />
              {showLabels && (
                <text
                  x={lblX + 4}
                  y={lblY - 4}
                  fontSize={10.5}
                  fontWeight={500}
                  fill={fib.color}
                  fillOpacity={strokeOpacity}
                  className="pointer-events-none tabular-nums"
                >
                  {fmtLevel(fib.level)}
                </text>
              )}
            </g>
          );
        })}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p3.x}
          y2={p3.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.65}
          strokeWidth={1}
          strokeDasharray="3 3"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
        {renderHandle(p3.x, p3.y, 2)}
      </g>
    );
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

    return (
      <g key={d.id}>
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="transparent"
          strokeWidth={14}
          {...hitHandlers}
        />
        {items.map(({ fib, x }, idx) => {
          const next = items[idx + 1];
          const onScreen = x >= -50 && x <= width + 50;
          return (
            <g key={fib.level}>
              {showBg && next && idx % 2 === 0 && (
                <rect
                  x={Math.max(-50, Math.min(x, next.x))}
                  y={0}
                  width={Math.min(width + 100, Math.abs(next.x - x))}
                  height={height}
                  fill={hexToRgba(fib.color, bgAlpha * 0.65)}
                  className="pointer-events-none"
                />
              )}
              {onScreen && (
                <>
                  <line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={height}
                    stroke="transparent"
                    strokeWidth={8}
                    {...hitHandlers}
                  />
                  <line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={height}
                    stroke={fib.color}
                    strokeOpacity={strokeOpacity}
                    strokeWidth={baseLineW}
                    strokeDasharray={dash}
                    className="pointer-events-none"
                  />
                  {showLabels && (
                    <text
                      x={x + 4}
                      y={18}
                      fontSize={10.5}
                      fontWeight={600}
                      fill={fib.color}
                      fillOpacity={strokeOpacity}
                      className="pointer-events-none tabular-nums"
                    >
                      {fmtLevel(fib.level)}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.8}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
  }

  // 5. FIB SPEED RESISTANCE FAN (2 points)
  if (d.tool === 'fib_speed_fan') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const hasSize = Math.hypot(dx, dy) >= 1;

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

    return (
      <g key={d.id}>
        <rect
          x={Math.min(p1.x, p2.x)}
          y={Math.min(p1.y, p2.y)}
          width={Math.max(4, Math.abs(dx))}
          height={Math.max(4, Math.abs(dy))}
          fill={showBg ? hexToRgba(d.color, bgAlpha * 0.5) : 'transparent'}
          stroke={d.color}
          strokeOpacity={strokeOpacity * 0.45}
          strokeWidth={1}
          {...hitHandlers}
        />
        {hasSize && (
          <g className="pointer-events-none">
            {showBg &&
              priceRays.map((r, i) => {
                const next = priceRays[i + 1];
                if (!next) return null;
                return (
                  <polygon
                    key={`fp-${r.fib.level}`}
                    points={`${p1.x},${p1.y} ${r.far.x},${r.far.y} ${next.far.x},${next.far.y}`}
                    fill={hexToRgba(r.fib.color, bgAlpha * 0.6)}
                  />
                );
              })}
            {showBg &&
              timeRays.map((r, i) => {
                const next = timeRays[i + 1];
                if (!next) return null;
                return (
                  <polygon
                    key={`ft-${r.fib.level}`}
                    points={`${p1.x},${p1.y} ${r.far.x},${r.far.y} ${next.far.x},${next.far.y}`}
                    fill={hexToRgba(r.fib.color, bgAlpha * 0.6)}
                  />
                );
              })}
            {/* Grid guide lines */}
            {sorted.map((fib) => (
              <React.Fragment key={`grid-${fib.level}`}>
                <line
                  x1={p1.x}
                  y1={p1.y + fib.level * dy}
                  x2={p2.x}
                  y2={p1.y + fib.level * dy}
                  stroke={fib.color}
                  strokeOpacity={strokeOpacity * 0.25}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <line
                  x1={p1.x + fib.level * dx}
                  y1={p1.y}
                  x2={p1.x + fib.level * dx}
                  y2={p2.y}
                  stroke={fib.color}
                  strokeOpacity={strokeOpacity * 0.25}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              </React.Fragment>
            ))}
            {/* Fan rays */}
            {[...priceRays, ...timeRays].map((r, idx) => (
              <g key={`ray-${idx}`}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={r.far.x}
                  y2={r.far.y}
                  stroke={r.fib.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={r.fib.level === 1 ? baseLineW + 0.5 : baseLineW}
                  strokeDasharray={dash}
                />
                {showLabels && (
                  <text
                    x={r.target.x + (dx >= 0 ? 4 : -26)}
                    y={r.target.y + 4}
                    fontSize={10}
                    fontWeight={600}
                    fill={r.fib.color}
                    fillOpacity={strokeOpacity}
                    className="tabular-nums"
                  >
                    {fmtLevel(r.fib.level)}
                  </text>
                )}
              </g>
            ))}
          </g>
        )}
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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

    return (
      <g key={d.id}>
        <polyline
          points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
          fill="none"
          stroke="transparent"
          strokeWidth={12}
          {...hitHandlers}
        />
        {items.map(({ fib, x }, idx) => {
          const next = items[idx + 1];
          const onScreen = x >= -50 && x <= width + 50;
          return (
            <g key={fib.level}>
              {showBg && next && idx % 2 === 0 && (
                <rect
                  x={Math.max(-50, Math.min(x, next.x))}
                  y={0}
                  width={Math.min(width + 100, Math.abs(next.x - x))}
                  height={height}
                  fill={hexToRgba(fib.color, bgAlpha * 0.65)}
                  className="pointer-events-none"
                />
              )}
              {onScreen && (
                <>
                  <line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={height}
                    stroke="transparent"
                    strokeWidth={8}
                    {...hitHandlers}
                  />
                  <line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={height}
                    stroke={fib.color}
                    strokeOpacity={strokeOpacity}
                    strokeWidth={baseLineW}
                    strokeDasharray={dash}
                    className="pointer-events-none"
                  />
                  {showLabels && (
                    <text
                      x={x + 4}
                      y={18}
                      fontSize={10.5}
                      fontWeight={600}
                      fill={fib.color}
                      fillOpacity={strokeOpacity}
                      className="pointer-events-none tabular-nums"
                    >
                      {fmtLevel(fib.level)}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}
        <polyline
          points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
          fill="none"
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.8}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
        {renderHandle(p3.x, p3.y, 2)}
      </g>
    );
  }

  // 7. FIB CIRCLES (2 points)
  if (d.tool === 'fib_circles') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const baseR = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    const sorted = [...levels].sort((a, b) => b.level - a.level);

    return (
      <g key={d.id}>
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="transparent"
          strokeWidth={14}
          {...hitHandlers}
        />
        {baseR >= 1 &&
          sorted.map((fib) => {
            const r = fib.level * baseR;
            if (r > Math.max(width, height) * 3) return null;
            const lx = p1.x + r * Math.cos(theta);
            const ly = p1.y + r * Math.sin(theta);
            return (
              <g key={fib.level}>
                <circle
                  cx={p1.x}
                  cy={p1.y}
                  r={r}
                  fill={showBg ? hexToRgba(fib.color, bgAlpha * 0.35) : 'none'}
                  stroke={fib.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={baseLineW}
                  strokeDasharray={dash}
                  className="pointer-events-none"
                />
                {showLabels && lx > 4 && lx < width - 28 && ly > 12 && ly < height - 6 && (
                  <text
                    x={lx + 4}
                    y={ly - 4}
                    fontSize={10}
                    fontWeight={600}
                    fill={fib.color}
                    fillOpacity={strokeOpacity}
                    className="pointer-events-none tabular-nums"
                  >
                    {fmtLevel(fib.level)}
                  </text>
                )}
              </g>
            );
          })}
        <circle
          cx={p1.x}
          cy={p1.y}
          r={Math.max(4, Math.min(baseR, 300))}
          fill="none"
          stroke="transparent"
          strokeWidth={10}
          {...hitHandlers}
        />
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.75}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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
    let pathD = '';
    let first = true;
    for (let t = -2.5 * Math.PI; t <= 3.5 * Math.PI; t += 0.06) {
      const r = r0 * Math.pow(PHI, (2 * t) / Math.PI);
      if (!Number.isFinite(r) || r > maxR) break;
      const angle = theta0 + dir * t;
      const x = p1.x + r * Math.cos(angle);
      const y = p1.y + r * Math.sin(angle);
      pathD += `${first ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
      first = false;
    }

    return (
      <g key={d.id}>
        {pathD && (
          <>
            <path d={pathD} fill="none" stroke="transparent" strokeWidth={12} {...hitHandlers} />
            <path
              d={pathD}
              fill="none"
              stroke={d.color}
              strokeOpacity={strokeOpacity}
              strokeWidth={Math.max(1.5, baseLineW)}
              strokeDasharray={dash}
              className="pointer-events-none"
            />
          </>
        )}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.75}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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

    const buildArcPath = (r: number) => {
      const startA = theta - Math.PI / 2;
      const endA = theta + Math.PI / 2;
      const sx = center.x + r * Math.cos(startA);
      const sy = center.y + r * Math.sin(startA);
      const ex = center.x + r * Math.cos(endA);
      const ey = center.y + r * Math.sin(endA);
      return `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    };

    return (
      <g key={d.id}>
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="transparent"
          strokeWidth={14}
          {...hitHandlers}
        />
        {baseR >= 1 &&
          sorted.map((fib) => {
            const r = fib.level * baseR;
            if (r > Math.max(width, height) * 3) return null;
            const arcD = buildArcPath(r);
            const lx = center.x + r * Math.cos(theta);
            const ly = center.y + r * Math.sin(theta);
            return (
              <g key={fib.level} className="pointer-events-none">
                <path
                  d={arcD}
                  fill={showBg ? hexToRgba(fib.color, bgAlpha * 0.4) : 'none'}
                  stroke={fib.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={baseLineW}
                  strokeDasharray={dash}
                />
                {showLabels && lx > 4 && lx < width - 28 && ly > 12 && ly < height - 6 && (
                  <text
                    x={lx + 3}
                    y={ly - 3}
                    fontSize={10}
                    fontWeight={600}
                    fill={fib.color}
                    fillOpacity={strokeOpacity}
                    className="tabular-nums"
                  >
                    {fmtLevel(fib.level)}
                  </text>
                )}
              </g>
            );
          })}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.75}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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

    const sampleArcPoints = (lvl: number): Array<{ x: number; y: number }> => {
      const steps = 28;
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const ang = a2 + u * delta;
        const r = lvl * (r2 * (1 - u) + r3 * u);
        pts.push({ x: p1.x + r * Math.cos(ang), y: p1.y + r * Math.sin(ang) });
      }
      return pts;
    };

    const ptsToPath = (pts: Array<{ x: number; y: number }>) =>
      pts
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ');

    return (
      <g key={d.id}>
        <polygon
          points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
          fill="transparent"
          {...hitHandlers}
        />
        {r2 >= 1 && r3 >= 1 && (
          <g className="pointer-events-none">
            {sorted.map((fib, idx) => {
              const pts = sampleArcPoints(fib.level);
              const dPath = ptsToPath(pts);
              const prevPts = idx > 0 ? sampleArcPoints(sorted[idx - 1].level) : [{ x: p1.x, y: p1.y }];
              const fillPath = `${dPath} ${prevPts
                .slice()
                .reverse()
                .map((pt) => `L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                .join(' ')} Z`;
              const midPt = pts[Math.floor(pts.length / 2)];
              return (
                <g key={fib.level}>
                  {showBg && (
                    <path d={fillPath} fill={hexToRgba(fib.color, bgAlpha * 0.65)} />
                  )}
                  <path
                    d={dPath}
                    fill="none"
                    stroke={fib.color}
                    strokeOpacity={strokeOpacity}
                    strokeWidth={baseLineW}
                    strokeDasharray={dash}
                  />
                  {showLabels && midPt && (
                    <text
                      x={midPt.x + 3}
                      y={midPt.y - 3}
                      fontSize={10}
                      fontWeight={600}
                      fill={fib.color}
                      fillOpacity={strokeOpacity}
                      className="tabular-nums"
                    >
                      {fmtLevel(fib.level)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke={d.color}
          strokeOpacity={strokeOpacity}
          strokeWidth={Math.max(1.2, baseLineW)}
          className="pointer-events-none"
        />
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p3.x}
          y2={p3.y}
          stroke={d.color}
          strokeOpacity={strokeOpacity}
          strokeWidth={Math.max(1.2, baseLineW)}
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
        {renderHandle(p3.x, p3.y, 2)}
      </g>
    );
  }

  // 11. PITCHFAN (3 points)
  if (d.tool === 'pitchfan') {
    const [p1, p2, p3] = coords;
    const mid = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
    const sorted = [...levels].sort((a, b) => a.level - b.level);

    const rays: Array<{ label: string; color: string; far: { x: number; y: number }; level: number; side: number }> = [];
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

    const negRays = rays.filter((r) => r.side <= 0).sort((a, b) => a.level - b.level);
    const posRays = rays.filter((r) => r.side >= 0).sort((a, b) => a.level - b.level);

    return (
      <g key={d.id}>
        <polygon
          points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
          fill="transparent"
          {...hitHandlers}
        />
        <g className="pointer-events-none">
          {showBg &&
            [negRays, posRays].map((branch, bi) =>
              branch.map((r, i) => {
                const next = branch[i + 1];
                if (!next) return null;
                return (
                  <polygon
                    key={`pf-bg-${bi}-${i}`}
                    points={`${p1.x},${p1.y} ${r.far.x},${r.far.y} ${next.far.x},${next.far.y}`}
                    fill={hexToRgba(next.color, bgAlpha * 0.6)}
                  />
                );
              })
            )}
          {rays.map((r, idx) => {
            const lp = clampLabelPos(p1.x, p1.y, r.far.x, r.far.y, width, height);
            return (
              <g key={`pf-ray-${idx}`}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={r.far.x}
                  y2={r.far.y}
                  stroke={r.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={r.level === 0 || r.level === 1 ? baseLineW + 0.5 : baseLineW}
                  strokeDasharray={dash}
                />
                {showLabels && (
                  <text
                    x={lp.x + 3}
                    y={lp.y - 3}
                    fontSize={10}
                    fontWeight={600}
                    fill={r.color}
                    fillOpacity={strokeOpacity}
                    className="tabular-nums"
                  >
                    {r.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
        <line
          x1={p2.x}
          y1={p2.y}
          x2={p3.x}
          y2={p3.y}
          stroke="#787B86"
          strokeOpacity={strokeOpacity * 0.75}
          strokeWidth={1}
          strokeDasharray="4 4"
          className="pointer-events-none"
        />
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
        {renderHandle(p3.x, p3.y, 2)}
      </g>
    );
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

    return (
      <g key={d.id}>
        <rect
          x={left}
          y={top}
          width={w}
          height={h}
          fill={showBg ? hexToRgba(d.color, bgAlpha * 0.5) : 'transparent'}
          stroke={d.color}
          strokeOpacity={strokeOpacity}
          strokeWidth={baseLineW}
          {...hitHandlers}
        />
        <g className="pointer-events-none">
          {sorted.map((lvl, idx) => {
            const x = left + lvl.level * w;
            const y = top + lvl.level * h;
            const next = sorted[idx + 1];
            return (
              <React.Fragment key={lvl.level}>
                {showBg && next && idx % 2 === 0 && (
                  <rect
                    x={left}
                    y={y}
                    width={w}
                    height={(next.level - lvl.level) * h}
                    fill={hexToRgba(lvl.color, bgAlpha * 0.45)}
                  />
                )}
                <line
                  x1={left}
                  y1={y}
                  x2={right}
                  y2={y}
                  stroke={lvl.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={lvl.level === 0 || lvl.level === 1 ? baseLineW : 1}
                  strokeDasharray={dash}
                />
                <line
                  x1={x}
                  y1={top}
                  x2={x}
                  y2={bottom}
                  stroke={lvl.color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={lvl.level === 0 || lvl.level === 1 ? baseLineW : 1}
                  strokeDasharray={dash}
                />
                {showLabels && (
                  <>
                    <text
                      x={right + 4}
                      y={y + 3}
                      fontSize={9.5}
                      fill={lvl.color}
                      fillOpacity={strokeOpacity}
                      className="tabular-nums"
                    >
                      {fmtLevel(lvl.level)}
                    </text>
                    <text
                      x={x}
                      y={bottom + 12}
                      textAnchor="middle"
                      fontSize={9.5}
                      fill={lvl.color}
                      fillOpacity={strokeOpacity}
                      className="tabular-nums"
                    >
                      {fmtLevel(lvl.level)}
                    </text>
                  </>
                )}
              </React.Fragment>
            );
          })}
          {/* Key Gann corner diagonals */}
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={d.color} strokeOpacity={strokeOpacity * 0.7} strokeWidth={1} />
          <line x1={p1.x} y1={p2.y} x2={p2.x} y2={p1.y} stroke={d.color} strokeOpacity={strokeOpacity * 0.45} strokeWidth={1} strokeDasharray="3 3" />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={(p1.y + p2.y) / 2} stroke={d.color} strokeOpacity={strokeOpacity * 0.45} strokeWidth={1} />
          <line x1={p1.x} y1={p1.y} x2={(p1.x + p2.x) / 2} y2={p2.y} stroke={d.color} strokeOpacity={strokeOpacity * 0.45} strokeWidth={1} />
        </g>
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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
    const clipId = `gann-sq-fixed-${d.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return (
      <g key={d.id}>
        <defs>
          <clipPath id={clipId}>
            <rect x={left} y={top} width={side} height={side} />
          </clipPath>
        </defs>
        <rect
          x={left}
          y={top}
          width={side}
          height={side}
          fill={showBg ? hexToRgba(d.color, bgAlpha * 0.5) : 'transparent'}
          stroke={d.color}
          strokeOpacity={strokeOpacity}
          strokeWidth={baseLineW}
          {...hitHandlers}
        />
        <g clipPath={`url(#${clipId})`} className="pointer-events-none">
          {sorted.map((lvl) => {
            const x = left + lvl.level * side;
            const y = top + lvl.level * side;
            return (
              <React.Fragment key={lvl.level}>
                <line x1={left} y1={y} x2={left + side} y2={y} stroke={lvl.color} strokeOpacity={strokeOpacity * 0.65} strokeWidth={1} />
                <line x1={x} y1={top} x2={x} y2={top + side} stroke={lvl.color} strokeOpacity={strokeOpacity * 0.65} strokeWidth={1} />
                {lvl.level > 0 && (
                  <circle
                    cx={p1.x}
                    cy={p1.y}
                    r={lvl.level * side}
                    fill="none"
                    stroke={lvl.color}
                    strokeOpacity={strokeOpacity * 0.65}
                    strokeWidth={1}
                    strokeDasharray={dash}
                  />
                )}
              </React.Fragment>
            );
          })}
          {/* Both main diagonals */}
          <line x1={left} y1={top} x2={left + side} y2={top + side} stroke={d.color} strokeOpacity={strokeOpacity * 0.85} strokeWidth={1.1} />
          <line x1={left} y1={top + side} x2={left + side} y2={top} stroke={d.color} strokeOpacity={strokeOpacity * 0.85} strokeWidth={1.1} />
          {/* Inner diamond connecting 4 midpoints */}
          <polygon
            points={`${midX},${top} ${left + side},${midY} ${midX},${top + side} ${left},${midY}`}
            fill="none"
            stroke={d.color}
            strokeOpacity={strokeOpacity * 0.7}
            strokeWidth={1}
          />
        </g>
        {showLabels &&
          sorted.map((lvl) => (
            <text
              key={`lbl-${lvl.level}`}
              x={left + side + 4}
              y={top + lvl.level * side + 3}
              fontSize={9.5}
              fill={lvl.color}
              fillOpacity={strokeOpacity}
              className="pointer-events-none tabular-nums"
            >
              {fmtLevel(lvl.level)}
            </text>
          ))}
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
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
    const clipId = `gann-sq-${d.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return (
      <g key={d.id}>
        <defs>
          <clipPath id={clipId}>
            <rect x={left} y={top} width={w} height={h} />
          </clipPath>
        </defs>
        <rect
          x={left}
          y={top}
          width={w}
          height={h}
          fill={showBg ? hexToRgba(d.color, bgAlpha * 0.5) : 'transparent'}
          stroke={d.color}
          strokeOpacity={strokeOpacity}
          strokeWidth={baseLineW}
          {...hitHandlers}
        />
        <g clipPath={`url(#${clipId})`} className="pointer-events-none">
          {sorted.map((lvl) => {
            const x = left + lvl.level * w;
            const y = top + lvl.level * h;
            return (
              <React.Fragment key={lvl.level}>
                <line x1={left} y1={y} x2={left + w} y2={y} stroke={lvl.color} strokeOpacity={strokeOpacity * 0.6} strokeWidth={1} />
                <line x1={x} y1={top} x2={x} y2={top + h} stroke={lvl.color} strokeOpacity={strokeOpacity * 0.6} strokeWidth={1} />
                {lvl.level > 0 && (
                  <ellipse
                    cx={p1.x}
                    cy={p1.y}
                    rx={lvl.level * w}
                    ry={lvl.level * h}
                    fill="none"
                    stroke={lvl.color}
                    strokeOpacity={strokeOpacity * 0.65}
                    strokeWidth={1}
                    strokeDasharray={dash}
                  />
                )}
              </React.Fragment>
            );
          })}
          {/* Internal Gann fan lines from P1 */}
          {fanRatios.map((r) => (
            <React.Fragment key={r}>
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p1.y + r * dy}
                stroke={d.color}
                strokeOpacity={strokeOpacity * (r === 1 ? 0.9 : 0.6)}
                strokeWidth={r === 1 ? 1.2 : 1}
              />
              {r < 1 && (
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p1.x + r * dx}
                  y2={p2.y}
                  stroke={d.color}
                  strokeOpacity={strokeOpacity * 0.6}
                  strokeWidth={1}
                />
              )}
            </React.Fragment>
          ))}
        </g>
        {showLabels &&
          sorted.map((lvl) => (
            <React.Fragment key={`lbl-${lvl.level}`}>
              <text
                x={left + w + 4}
                y={top + lvl.level * h + 3}
                fontSize={9.5}
                fill={lvl.color}
                fillOpacity={strokeOpacity}
                className="pointer-events-none tabular-nums"
              >
                {fmtLevel(lvl.level)}
              </text>
              <text
                x={left + lvl.level * w}
                y={top + h + 12}
                textAnchor="middle"
                fontSize={9.5}
                fill={lvl.color}
                fillOpacity={strokeOpacity}
                className="pointer-events-none tabular-nums"
              >
                {fmtLevel(lvl.level)}
              </text>
            </React.Fragment>
          ))}
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
  }

  // 15. GANN FAN (2 points)
  if (d.tool === 'gann_fan') {
    const [p1, p2] = coords;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const sorted = [...levels].sort((a, b) => a.level - b.level);
    const hasSize = Math.hypot(dx, dy) >= 1;

    const rays = sorted.map((fib) => {
      const dirX = dx;
      const dirY = dy * fib.level;
      const far = extendRayFromOrigin(p1.x, p1.y, dirX, dirY, width, height);
      return { fib, far };
    });

    return (
      <g key={d.id}>
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="transparent"
          strokeWidth={14}
          {...hitHandlers}
        />
        {hasSize && (
          <g className="pointer-events-none">
            {showBg &&
              rays.map((r, i) => {
                const next = rays[i + 1];
                if (!next) return null;
                return (
                  <polygon
                    key={`gf-bg-${r.fib.level}`}
                    points={`${p1.x},${p1.y} ${r.far.x},${r.far.y} ${next.far.x},${next.far.y}`}
                    fill={hexToRgba(r.fib.color, bgAlpha * 0.7)}
                  />
                );
              })}
            {rays.map((r) => {
              const isOneToOne = Math.abs(r.fib.level - 1) < 0.01;
              const lp = clampLabelPos(p1.x, p1.y, r.far.x, r.far.y, width, height);
              return (
                <g key={r.fib.level}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={r.far.x}
                    y2={r.far.y}
                    stroke={r.fib.color}
                    strokeOpacity={strokeOpacity}
                    strokeWidth={isOneToOne ? baseLineW + 0.8 : baseLineW}
                    strokeDasharray={dash}
                  />
                  {showLabels && (
                    <text
                      x={lp.x + 3}
                      y={lp.y - 3}
                      fontSize={10}
                      fontWeight={isOneToOne ? 700 : 600}
                      fill={r.fib.color}
                      fillOpacity={strokeOpacity}
                      className="tabular-nums"
                    >
                      {formatGannRatio(r.fib.level)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
        {renderHandle(p1.x, p1.y, 0)}
        {renderHandle(p2.x, p2.y, 1)}
      </g>
    );
  }

  return null;
}
