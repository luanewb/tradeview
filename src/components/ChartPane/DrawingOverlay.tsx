import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import { Trash2 } from 'lucide-react';
import { DRAWING_COLORS, FIB_LEVELS, INTERVAL_SECONDS } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import type { Candle, DrawingObject, DrawingPoint, Interval } from '../../types/trading';
import { formatPrice } from '../../utils/indicators';

interface DrawingOverlayProps {
  chart: IChartApi | null;
  mainSeries: ISeriesApi<SeriesType> | null;
  candlesRef: React.MutableRefObject<Candle[]>;
  symbol: string;
  interval: Interval;
  width: number;
  height: number;
  versionTick: number;
}

function formatDuration(sec: number): string {
  const abs = Math.abs(sec);
  const d = Math.floor(abs / 86400);
  const h = Math.floor((abs % 86400) / 3600);
  const m = Math.floor((abs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

function pointToXY(
  pt: DrawingPoint,
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number
): { x: number; y: number } | null {
  const y = series.priceToCoordinate(pt.price);
  if (y === null || candles.length === 0) return null;

  const first = candles[0].time;
  const lastIdx = candles.length - 1;
  const last = candles[lastIdx].time;

  let logical: number;
  if (pt.time <= first) {
    logical = (pt.time - first) / stepSec;
  } else if (pt.time >= last) {
    logical = lastIdx + (pt.time - last) / stepSec;
  } else {
    // Binary search nearest candle
    let lo = 0;
    let hi = lastIdx;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time <= pt.time) lo = mid;
      else hi = mid;
    }
    const span = candles[hi].time - candles[lo].time || stepSec;
    logical = lo + (pt.time - candles[lo].time) / span;
  }

  const x = chart.timeScale().logicalToCoordinate(logical as unknown as Parameters<ReturnType<IChartApi['timeScale']>['logicalToCoordinate']>[0]);
  if (x === null) return null;
  return { x, y };
}

function xyToPoint(
  x: number,
  y: number,
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  candles: Candle[],
  stepSec: number,
  magnet: boolean
): DrawingPoint | null {
  const priceRaw = series.coordinateToPrice(y);
  const logicalRaw = chart.timeScale().coordinateToLogical(x);
  if (priceRaw === null || logicalRaw === null || candles.length === 0) return null;

  const logical = Number(logicalRaw);
  const lastIdx = candles.length - 1;
  let time: number;
  if (logical <= 0) {
    time = Math.round(candles[0].time + logical * stepSec);
  } else if (logical >= lastIdx) {
    time = Math.round(candles[lastIdx].time + (logical - lastIdx) * stepSec);
  } else {
    const idx = Math.floor(logical);
    const frac = logical - idx;
    const t0 = candles[idx].time;
    const t1 = candles[idx + 1]?.time ?? t0 + stepSec;
    time = Math.round(t0 + frac * (t1 - t0));
  }

  let price = Number(priceRaw);
  if (magnet) {
    const snapIdx = Math.max(0, Math.min(lastIdx, Math.round(logical)));
    const c = candles[snapIdx];
    const candidates = [c.open, c.high, c.low, c.close];
    let best = price;
    let minDiff = Infinity;
    for (const v of candidates) {
      const cy = series.priceToCoordinate(v);
      if (cy !== null && Math.abs(cy - y) < 28 && Math.abs(v - price) < minDiff) {
        minDiff = Math.abs(v - price);
        best = v;
      }
    }
    price = best;
  }

  return { time, price };
}

function extendLine(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  width: number,
  height: number,
  mode: 'segment' | 'ray' | 'extended'
): { x1: number; y1: number; x2: number; y2: number } {
  if (mode === 'segment') {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  const scale = Math.max(width, height) * 4 / Math.hypot(dx, dy);
  const x2 = p1.x + dx * scale;
  const y2 = p1.y + dy * scale;
  const x1 = mode === 'extended' ? p1.x - dx * scale : p1.x;
  const y1 = mode === 'extended' ? p1.y - dy * scale : p1.y;
  return { x1, y1, x2, y2 };
}

function getStrokeDash(style: DrawingObject['lineStyle']): string | undefined {
  if (style === 'dashed') return '6 4';
  if (style === 'dotted') return '2 3';
  return undefined;
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  chart,
  mainSeries,
  candlesRef,
  symbol,
  interval,
  width,
  height,
  versionTick,
}) => {
  const {
    activeTool,
    magnetMode,
    lockDrawings,
    hideDrawings,
    drawings,
    selectedDrawingId,
    setSelectedDrawingId,
    addDrawing,
    updateDrawing,
    deleteDrawing,
  } = useTradeStore(
    useShallow((s) => ({
      activeTool: s.activeTool,
      magnetMode: s.magnetMode,
      lockDrawings: s.lockDrawings,
      hideDrawings: s.hideDrawings,
      drawings: s.drawings,
      selectedDrawingId: s.selectedDrawingId,
      setSelectedDrawingId: s.setSelectedDrawingId,
      addDrawing: s.addDrawing,
      updateDrawing: s.updateDrawing,
      deleteDrawing: s.deleteDrawing,
    }))
  );

  const svgRef = useRef<SVGSVGElement>(null);
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [hoverPoint, setHoverPoint] = useState<DrawingPoint | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    id: string;
    handleIdx: number | 'body';
    startPoint: DrawingPoint;
    originalPoints: DrawingPoint[];
  } | null>(null);
  const [, forceTick] = useState(0);

  const stepSec = INTERVAL_SECONDS[interval];
  const symbolDrawings = drawings.filter((d) => d.symbol === symbol && d.visible);

  // Cancel draft on tool change or Esc
  useEffect(() => {
    setDraftPoints([]);
    setHoverPoint(null);
  }, [activeTool, symbol]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraftPoints([]);
        setHoverPoint(null);
        setEditingTextId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const getLocalXY = useCallback((e: React.MouseEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chart || !mainSeries || width <= 0 || height <= 0) return;
    if (dragState) return;
    const xy = getLocalXY(e);
    if (!xy) return;

    if (activeTool === 'cursor') {
      // Only deselect if clicking blank canvas
      if (e.target === svgRef.current) {
        setSelectedDrawingId(null);
      }
      return;
    }

    const pt = xyToPoint(xy.x, xy.y, chart, mainSeries, candlesRef.current, stepSec, magnetMode);
    if (!pt) return;

    if (activeTool === 'hline' || activeTool === 'hray' || activeTool === 'vline' || activeTool === 'crossline') {
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: [pt],
        color: '#2962FF',
        lineWidth: 1.5,
        lineStyle: 'solid',
        visible: true,
        locked: false,
      });
      return;
    }

    if (activeTool === 'text') {
      const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      addDrawing({
        id,
        symbol,
        tool: 'text',
        points: [pt],
        color: '#D1D4DC',
        lineWidth: 1,
        lineStyle: 'solid',
        text: 'Note',
        visible: true,
        locked: false,
      });
      setEditingTextId(id);
      return;
    }

    // Two-point tools
    if (draftPoints.length === 0) {
      setDraftPoints([pt]);
      setHoverPoint(pt);
    } else {
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: [draftPoints[0], pt],
        color: activeTool === 'measure' ? '#2962FF' : '#2962FF',
        lineWidth: activeTool === 'fibonacci' ? 1 : 2,
        lineStyle: 'solid',
        visible: true,
        locked: false,
      });
      setDraftPoints([]);
      setHoverPoint(null);
    }
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chart || !mainSeries) return;
    const xy = getLocalXY(e);
    if (!xy) return;

    if (dragState) {
      const pt = xyToPoint(xy.x, xy.y, chart, mainSeries, candlesRef.current, stepSec, magnetMode && dragState.handleIdx !== 'body');
      if (!pt) return;
      if (dragState.handleIdx === 'body') {
        const dt = pt.time - dragState.startPoint.time;
        const dp = pt.price - dragState.startPoint.price;
        updateDrawing(dragState.id, {
          points: dragState.originalPoints.map((p) => ({
            time: p.time + dt,
            price: p.price + dp,
          })),
        });
      } else {
        const nextPts = [...dragState.originalPoints];
        nextPts[dragState.handleIdx] = pt;
        updateDrawing(dragState.id, { points: nextPts });
      }
      forceTick((t) => t + 1);
      return;
    }

    if (activeTool !== 'cursor' && draftPoints.length === 1) {
      const pt = xyToPoint(xy.x, xy.y, chart, mainSeries, candlesRef.current, stepSec, magnetMode);
      setHoverPoint(pt);
    }
  };

  const handleSvgMouseUp = () => {
    if (dragState) {
      setDragState(null);
    }
  };

  const startHandleDrag = (
    e: React.MouseEvent,
    d: DrawingObject,
    handleIdx: number | 'body'
  ) => {
    if (lockDrawings || d.locked || activeTool !== 'cursor') return;
    e.stopPropagation();
    if (!chart || !mainSeries) return;
    const xy = getLocalXY(e);
    if (!xy) return;
    const pt = xyToPoint(xy.x, xy.y, chart, mainSeries, candlesRef.current, stepSec, false);
    if (!pt) return;
    setSelectedDrawingId(d.id);
    updateDrawing(d.id, {}, true); // push undo snapshot before drag
    setDragState({
      id: d.id,
      handleIdx,
      startPoint: pt,
      originalPoints: d.points.map((p) => ({ ...p })),
    });
  };

  // Keep versionTick dependency active so zoom/pan re-renders cleanly
  void versionTick;

  if (!chart || !mainSeries || width <= 0 || height <= 0) return null;

  const renderShape = (d: DrawingObject, isDraft = false) => {
    const isSelected = !isDraft && selectedDrawingId === d.id;
    const dash = getStrokeDash(d.lineStyle);
    const candles = candlesRef.current;

    const coords = d.points
      .map((pt) => pointToXY(pt, chart, mainSeries, candles, stepSec))
      .filter((c): c is { x: number; y: number } => c !== null);

    if (coords.length === 0) return null;

    const interactiveClass = isDraft || activeTool !== 'cursor' ? 'pointer-events-none' : 'pointer-events-auto cursor-move';

    if (d.tool === 'hline') {
      const p = coords[0];
      return (
        <g key={d.id}>
          <line
            x1={0}
            y1={p.y}
            x2={width}
            y2={p.y}
            stroke="transparent"
            strokeWidth={10}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line
            x1={0}
            y1={p.y}
            x2={width}
            y2={p.y}
            stroke={d.color}
            strokeWidth={d.lineWidth}
            strokeDasharray={dash}
            className="pointer-events-none"
          />
          <rect x={width - 76} y={p.y - 9} width={74} height={18} rx={3} fill={d.color} className="pointer-events-none" />
          <text
            x={width - 39}
            y={p.y + 4}
            textAnchor="middle"
            fontSize={10}
            fontWeight={600}
            fill="#FFFFFF"
            className="pointer-events-none tabular-nums"
          >
            {formatPrice(d.points[0].price)}
          </text>
          {isSelected && (
            <circle
              cx={Math.max(20, Math.min(width - 90, p.x))}
              cy={p.y}
              r={5}
              fill="var(--tv-bg-panel)"
              stroke={d.color}
              strokeWidth={2}
              className="pointer-events-auto cursor-ns-resize"
              onMouseDown={(e) => startHandleDrag(e, d, 0)}
            />
          )}
        </g>
      );
    }

    if (d.tool === 'hray') {
      const p = coords[0];
      return (
        <g key={d.id}>
          <line
            x1={p.x}
            y1={p.y}
            x2={width}
            y2={p.y}
            stroke="transparent"
            strokeWidth={10}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line
            x1={p.x}
            y1={p.y}
            x2={width}
            y2={p.y}
            stroke={d.color}
            strokeWidth={d.lineWidth}
            strokeDasharray={dash}
            className="pointer-events-none"
          />
          <rect x={width - 76} y={p.y - 9} width={74} height={18} rx={3} fill={d.color} className="pointer-events-none" />
          <text
            x={width - 39}
            y={p.y + 4}
            textAnchor="middle"
            fontSize={10}
            fontWeight={600}
            fill="#FFFFFF"
            className="pointer-events-none tabular-nums"
          >
            {formatPrice(d.points[0].price)}
          </text>
          <circle
            cx={p.x}
            cy={p.y}
            r={isSelected ? 5 : 3.5}
            fill="var(--tv-bg-panel)"
            stroke={d.color}
            strokeWidth={2}
            className="pointer-events-auto cursor-move"
            onMouseDown={(e) => startHandleDrag(e, d, 0)}
          />
        </g>
      );
    }

    if (d.tool === 'crossline') {
      const p = coords[0];
      return (
        <g key={d.id}>
          <line
            x1={0}
            y1={p.y}
            x2={width}
            y2={p.y}
            stroke="transparent"
            strokeWidth={10}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line
            x1={p.x}
            y1={0}
            x2={p.x}
            y2={height}
            stroke="transparent"
            strokeWidth={10}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line x1={0} y1={p.y} x2={width} y2={p.y} stroke={d.color} strokeWidth={d.lineWidth} strokeDasharray={dash} className="pointer-events-none" />
          <line x1={p.x} y1={0} x2={p.x} y2={height} stroke={d.color} strokeWidth={d.lineWidth} strokeDasharray={dash} className="pointer-events-none" />
          <rect x={width - 76} y={p.y - 9} width={74} height={18} rx={3} fill={d.color} className="pointer-events-none" />
          <text
            x={width - 39}
            y={p.y + 4}
            textAnchor="middle"
            fontSize={10}
            fontWeight={600}
            fill="#FFFFFF"
            className="pointer-events-none tabular-nums"
          >
            {formatPrice(d.points[0].price)}
          </text>
          {isSelected && (
            <circle
              cx={p.x}
              cy={p.y}
              r={5}
              fill="var(--tv-bg-panel)"
              stroke={d.color}
              strokeWidth={2}
              className="pointer-events-auto cursor-move"
              onMouseDown={(e) => startHandleDrag(e, d, 0)}
            />
          )}
        </g>
      );
    }

    if (d.tool === 'vline') {
      const p = coords[0];
      return (
        <g key={d.id}>
          <line
            x1={p.x}
            y1={0}
            x2={p.x}
            y2={height}
            stroke="transparent"
            strokeWidth={10}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line
            x1={p.x}
            y1={0}
            x2={p.x}
            y2={height}
            stroke={d.color}
            strokeWidth={d.lineWidth}
            strokeDasharray={dash}
            className="pointer-events-none"
          />
          {isSelected && (
            <circle
              cx={p.x}
              cy={height / 2}
              r={5}
              fill="var(--tv-bg-panel)"
              stroke={d.color}
              strokeWidth={2}
              className="pointer-events-auto cursor-ew-resize"
              onMouseDown={(e) => startHandleDrag(e, d, 0)}
            />
          )}
        </g>
      );
    }

    if (d.tool === 'text') {
      const p = coords[0];
      return (
        <g
          key={d.id}
          className={interactiveClass}
          onMouseDown={(e) => startHandleDrag(e, d, 'body')}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setEditingTextId(d.id);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (activeTool === 'cursor') setSelectedDrawingId(d.id);
          }}
        >
          <rect
            x={p.x - 4}
            y={p.y - 16}
            width={Math.max(44, (d.text?.length ?? 4) * 7.6 + 14)}
            height={22}
            rx={3}
            fill="var(--tv-bg-elevated)"
            fillOpacity={0.85}
            stroke={isSelected ? 'var(--tv-accent)' : 'var(--tv-border-strong)'}
            strokeWidth={isSelected ? 1.5 : 1}
          />
          <text
            x={p.x + 3}
            y={p.y - 1}
            fontSize={12}
            fontWeight={500}
            fill={d.color}
          >
            {d.text || 'Text'}
          </text>
        </g>
      );
    }

    if (coords.length < 2) return null;
    const [p1, p2] = coords;

    if (d.tool === 'infoline') {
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

      return (
        <g key={d.id}>
          <line
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="transparent"
            strokeWidth={12}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={d.color} strokeWidth={d.lineWidth} strokeDasharray={dash} className="pointer-events-none" />
          <rect
            x={boxX}
            y={boxY}
            width={boxW}
            height={boxH}
            rx={4}
            fill="var(--tv-bg-elevated)"
            stroke={d.color}
            strokeWidth={1}
            className="pointer-events-none"
          />
          <text x={boxX + 8} y={boxY + 15} fontSize={10.5} fontWeight={600} fill={isUp ? '#089981' : '#F23645'} className="pointer-events-none tabular-nums">
            {`${isUp ? '+' : ''}${formatPrice(priceDelta)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`}
          </text>
          <text x={boxX + 8} y={boxY + 30} fontSize={10} fill="var(--tv-text-secondary)" className="pointer-events-none tabular-nums">
            {`${barCount} bars · ${dur}`}
          </text>
          <text x={boxX + 8} y={boxY + 43} fontSize={10} fill="var(--tv-text-secondary)" className="pointer-events-none tabular-nums">
            {`Angle: ${angleDeg}°`}
          </text>
          <circle cx={p1.x} cy={p1.y} r={isSelected || isDraft ? 5 : 3.5} fill="var(--tv-bg-panel)" stroke={d.color} strokeWidth={2} className="pointer-events-auto cursor-grab" onMouseDown={(e) => startHandleDrag(e, d, 0)} />
          <circle cx={p2.x} cy={p2.y} r={isSelected || isDraft ? 5 : 3.5} fill="var(--tv-bg-panel)" stroke={d.color} strokeWidth={2} className="pointer-events-auto cursor-grab" onMouseDown={(e) => startHandleDrag(e, d, 1)} />
        </g>
      );
    }

    if (d.tool === 'trendangle') {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const rad = Math.atan2(-dy, dx);
      const deg = Math.round((rad * 180) / Math.PI);
      const r = 34;
      const endX = p1.x + r * Math.cos(rad);
      const endY = p1.y - r * Math.sin(rad);
      const sweep = dy <= 0 ? 0 : 1;
      const arcPath = `M ${p1.x + r} ${p1.y} A ${r} ${r} 0 0 ${sweep} ${endX} ${endY}`;

      return (
        <g key={d.id}>
          <line
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="transparent"
            strokeWidth={12}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line x1={p1.x} y1={p1.y} x2={p1.x + 74} y2={p1.y} stroke={d.color} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="3 3" className="pointer-events-none" />
          <path d={arcPath} fill="none" stroke={d.color} strokeWidth={1.2} className="pointer-events-none" />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={d.color} strokeWidth={d.lineWidth} strokeDasharray={dash} className="pointer-events-none" />
          <text
            x={p1.x + r + 10}
            y={p1.y + (dy <= 0 ? -8 : 16)}
            fontSize={11}
            fontWeight={600}
            fill={d.color}
            className="pointer-events-none tabular-nums"
          >
            {`${deg}°`}
          </text>
          <circle cx={p1.x} cy={p1.y} r={isSelected || isDraft ? 5 : 3.5} fill="var(--tv-bg-panel)" stroke={d.color} strokeWidth={2} className="pointer-events-auto cursor-grab" onMouseDown={(e) => startHandleDrag(e, d, 0)} />
          <circle cx={p2.x} cy={p2.y} r={isSelected || isDraft ? 5 : 3.5} fill="var(--tv-bg-panel)" stroke={d.color} strokeWidth={2} className="pointer-events-auto cursor-grab" onMouseDown={(e) => startHandleDrag(e, d, 1)} />
        </g>
      );
    }

    if (d.tool === 'trendline' || d.tool === 'ray' || d.tool === 'extended') {
      const mode = d.tool === 'trendline' ? 'segment' : d.tool;
      const ext = extendLine(p1, p2, width, height, mode);
      return (
        <g key={d.id}>
          <line
            x1={ext.x1}
            y1={ext.y1}
            x2={ext.x2}
            y2={ext.y2}
            stroke="transparent"
            strokeWidth={12}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line
            x1={ext.x1}
            y1={ext.y1}
            x2={ext.x2}
            y2={ext.y2}
            stroke={d.color}
            strokeWidth={d.lineWidth}
            strokeDasharray={dash}
            className="pointer-events-none"
          />
          {(isSelected || isDraft) && (
            <>
              <circle
                cx={p1.x}
                cy={p1.y}
                r={5}
                fill="var(--tv-bg-panel)"
                stroke={d.color}
                strokeWidth={2}
                className="pointer-events-auto cursor-grab"
                onMouseDown={(e) => startHandleDrag(e, d, 0)}
              />
              <circle
                cx={p2.x}
                cy={p2.y}
                r={5}
                fill="var(--tv-bg-panel)"
                stroke={d.color}
                strokeWidth={2}
                className="pointer-events-auto cursor-grab"
                onMouseDown={(e) => startHandleDrag(e, d, 1)}
              />
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'rectangle') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.max(2, Math.abs(p2.x - p1.x));
      const h = Math.max(2, Math.abs(p2.y - p1.y));
      return (
        <g key={d.id}>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            fill={d.color}
            fillOpacity={0.14}
            stroke={d.color}
            strokeWidth={d.lineWidth}
            strokeDasharray={dash}
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          {(isSelected || isDraft) && (
            <>
              <circle
                cx={p1.x}
                cy={p1.y}
                r={5}
                fill="var(--tv-bg-panel)"
                stroke={d.color}
                strokeWidth={2}
                className="pointer-events-auto cursor-nwse-resize"
                onMouseDown={(e) => startHandleDrag(e, d, 0)}
              />
              <circle
                cx={p2.x}
                cy={p2.y}
                r={5}
                fill="var(--tv-bg-panel)"
                stroke={d.color}
                strokeWidth={2}
                className="pointer-events-auto cursor-nwse-resize"
                onMouseDown={(e) => startHandleDrag(e, d, 1)}
              />
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'fibonacci') {
      const left = Math.min(p1.x, p2.x);
      const right = Math.max(p1.x, p2.x);
      const w = Math.max(80, right - left);
      const priceDiff = d.points[1].price - d.points[0].price;

      return (
        <g key={d.id}>
          {/* Hitbox */}
          <rect
            x={left}
            y={Math.min(p1.y, p2.y)}
            width={w}
            height={Math.max(10, Math.abs(p2.y - p1.y))}
            fill="transparent"
            className={interactiveClass}
            onMouseDown={(e) => startHandleDrag(e, d, 'body')}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          {FIB_LEVELS.map((fib, idx) => {
            const levelPrice = d.points[1].price - priceDiff * fib.level;
            const y = mainSeries.priceToCoordinate(levelPrice);
            if (y === null) return null;
            const nextFib = FIB_LEVELS[idx + 1];
            const nextPrice = nextFib ? d.points[1].price - priceDiff * nextFib.level : null;
            const nextY = nextPrice !== null ? mainSeries.priceToCoordinate(nextPrice) : null;
            return (
              <g key={fib.level} className="pointer-events-none">
                {nextY !== null && (
                  <rect
                    x={left}
                    y={Math.min(y, nextY)}
                    width={w}
                    height={Math.abs(nextY - y)}
                    fill={fib.bg}
                  />
                )}
                <line
                  x1={left}
                  y1={y}
                  x2={left + w}
                  y2={y}
                  stroke={fib.color}
                  strokeWidth={1}
                />
                <text
                  x={left + 4}
                  y={y - 3}
                  fontSize={10.5}
                  fontWeight={500}
                  fill={fib.color}
                  className="tabular-nums"
                >
                  {fib.level} ({formatPrice(levelPrice)})
                </text>
              </g>
            );
          })}
          <line
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="#787B86"
            strokeWidth={1}
            strokeDasharray="4 4"
            className="pointer-events-none"
          />
          {(isSelected || isDraft) && (
            <>
              <circle
                cx={p1.x}
                cy={p1.y}
                r={5}
                fill="var(--tv-bg-panel)"
                stroke="#2962FF"
                strokeWidth={2}
                className="pointer-events-auto cursor-grab"
                onMouseDown={(e) => startHandleDrag(e, d, 0)}
              />
              <circle
                cx={p2.x}
                cy={p2.y}
                r={5}
                fill="var(--tv-bg-panel)"
                stroke="#2962FF"
                strokeWidth={2}
                className="pointer-events-auto cursor-grab"
                onMouseDown={(e) => startHandleDrag(e, d, 1)}
              />
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'measure') {
      const priceDelta = d.points[1].price - d.points[0].price;
      const pct = d.points[0].price !== 0 ? (priceDelta / d.points[0].price) * 100 : 0;
      const isUp = priceDelta >= 0;
      const color = isUp ? '#089981' : '#F23645';
      const fill = isUp ? 'rgba(41, 98, 255, 0.14)' : 'rgba(242, 54, 69, 0.14)';
      const borderColor = isUp ? '#2962FF' : '#F23645';

      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.max(2, Math.abs(p2.x - p1.x));
      const h = Math.max(2, Math.abs(p2.y - p1.y));
      const midX = x + w / 2;
      const barCount = Math.round(Math.abs(d.points[1].time - d.points[0].time) / stepSec);
      const dur = formatDuration(d.points[1].time - d.points[0].time);
      const labelY = isUp ? Math.max(28, y - 8) : Math.min(height - 34, y + h + 8);
      const boxY = isUp ? labelY - 38 : labelY;

      return (
        <g key={d.id}>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            fill={fill}
            stroke={borderColor}
            strokeWidth={1}
            className={interactiveClass}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === 'cursor') setSelectedDrawingId(d.id);
            }}
          />
          <line x1={midX} y1={y} x2={midX} y2={y + h} stroke={borderColor} strokeWidth={1} strokeDasharray="3 3" className="pointer-events-none" />
          <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} stroke={borderColor} strokeWidth={1} strokeDasharray="3 3" className="pointer-events-none" />
          <rect
            x={Math.max(6, Math.min(width - 156, midX - 75))}
            y={Math.max(4, Math.min(height - 44, boxY))}
            width={150}
            height={38}
            rx={4}
            fill={isUp ? '#2962FF' : '#F23645'}
            className="pointer-events-none"
          />
          <text
            x={Math.max(81, Math.min(width - 81, midX))}
            y={Math.max(19, Math.min(height - 29, boxY + 15))}
            textAnchor="middle"
            fontSize={11}
            fontWeight={600}
            fill="#FFFFFF"
            className="pointer-events-none tabular-nums"
          >
            {`${isUp ? '+' : ''}${formatPrice(priceDelta)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`}
          </text>
          <text
            x={Math.max(81, Math.min(width - 81, midX))}
            y={Math.max(33, Math.min(height - 15, boxY + 30))}
            textAnchor="middle"
            fontSize={10}
            fill="rgba(255,255,255,0.88)"
            className="pointer-events-none tabular-nums"
          >
            {`${barCount} bars · ${dur}`}
          </text>
          {isSelected && (
            <circle cx={p2.x} cy={p2.y} r={4} fill="#FFFFFF" stroke={color} strokeWidth={2} className="pointer-events-none" />
          )}
        </g>
      );
    }

    return null;
  };

  const selectedDrawing = symbolDrawings.find((d) => d.id === selectedDrawingId);
  const draftObject: DrawingObject | null =
    draftPoints.length === 1 &&
    hoverPoint &&
    activeTool !== 'cursor' &&
    activeTool !== 'hline' &&
    activeTool !== 'hray' &&
    activeTool !== 'vline' &&
    activeTool !== 'crossline' &&
    activeTool !== 'text'
      ? {
          id: 'draft',
          symbol,
          tool: activeTool,
          points: [draftPoints[0], hoverPoint],
          color: '#2962FF',
          lineWidth: 1.5,
          lineStyle: 'solid',
          visible: true,
          locked: false,
        }
      : null;

  const editingTextDrawing = editingTextId
    ? symbolDrawings.find((d) => d.id === editingTextId)
    : null;
  const editingTextXY = editingTextDrawing
    ? pointToXY(editingTextDrawing.points[0], chart, mainSeries, candlesRef.current, stepSec)
    : null;

  return (
    <div
      className="pointer-events-none absolute left-0 top-0 z-10 overflow-hidden"
      style={{ width, height }}
    >
      <svg
        ref={svgRef}
        width={width}
        height={height}
        className={`absolute left-0 top-0 ${
          activeTool !== 'cursor' ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
        }`}
        onClick={handleSvgClick}
        onMouseMove={handleSvgMouseMove}
        onMouseUp={handleSvgMouseUp}
        onMouseLeave={handleSvgMouseUp}
      >
        {!hideDrawings && symbolDrawings.map((d) => renderShape(d, false))}
        {draftObject && renderShape(draftObject, true)}
      </svg>

      {/* Inline text editor */}
      {editingTextDrawing && editingTextXY && (
        <input
          autoFocus
          type="text"
          defaultValue={editingTextDrawing.text ?? ''}
          className="pointer-events-auto absolute z-30 rounded px-2 py-0.5 text-[12px] outline-none"
          style={{
            left: Math.max(8, Math.min(width - 180, editingTextXY.x - 4)),
            top: Math.max(8, Math.min(height - 32, editingTextXY.y - 18)),
            backgroundColor: 'var(--tv-bg-elevated)',
            color: 'var(--tv-text-bright)',
            border: '1px solid var(--tv-accent)',
          }}
          onBlur={(e) => {
            updateDrawing(editingTextDrawing.id, { text: e.target.value || 'Note' }, true);
            setEditingTextId(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              updateDrawing(editingTextDrawing.id, { text: e.currentTarget.value || 'Note' }, true);
              setEditingTextId(null);
            } else if (e.key === 'Escape') {
              setEditingTextId(null);
            }
          }}
        />
      )}

      {/* Floating style mini-toolbar when a drawing is selected */}
      {selectedDrawing && !hideDrawings && (
        <div
          className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-md px-2 py-1"
          style={{
            backgroundColor: 'var(--tv-bg-elevated)',
            border: '1px solid var(--tv-border-strong)',
            boxShadow: 'var(--tv-shadow)',
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1">
            {DRAWING_COLORS.slice(0, 6).map((c) => (
              <button
                key={c}
                className="h-4 w-4 rounded-sm transition-transform hover:scale-110"
                style={{
                  backgroundColor: c,
                  outline: selectedDrawing.color === c ? '2px solid #FFFFFF' : 'none',
                  outlineOffset: '1px',
                }}
                onClick={() => updateDrawing(selectedDrawing.id, { color: c }, true)}
                title={c}
              />
            ))}
          </div>
          <div className="mx-0.5 h-4 w-px" style={{ backgroundColor: 'var(--tv-border)' }} />
          {([1, 2, 3] as const).map((lw) => (
            <button
              key={lw}
              className={`tv-btn h-6 w-6 text-[11px] font-medium ${
                selectedDrawing.lineWidth === lw ? 'tv-btn-active' : ''
              }`}
              onClick={() => updateDrawing(selectedDrawing.id, { lineWidth: lw }, true)}
              title={`Width ${lw}px`}
            >
              {lw}
            </button>
          ))}
          <div className="mx-0.5 h-4 w-px" style={{ backgroundColor: 'var(--tv-border)' }} />
          <button
            className="tv-btn h-6 px-1.5 text-[11px]"
            onClick={() =>
              updateDrawing(
                selectedDrawing.id,
                {
                  lineStyle:
                    selectedDrawing.lineStyle === 'solid'
                      ? 'dashed'
                      : selectedDrawing.lineStyle === 'dashed'
                      ? 'dotted'
                      : 'solid',
                },
                true
              )
            }
            title="Toggle line style"
          >
            {selectedDrawing.lineStyle === 'solid' ? '—' : selectedDrawing.lineStyle === 'dashed' ? '- -' : '···'}
          </button>
          <div className="mx-0.5 h-4 w-px" style={{ backgroundColor: 'var(--tv-border)' }} />
          <button
            className="tv-btn h-6 w-6"
            style={{ color: 'var(--tv-down)' }}
            onClick={() => deleteDrawing(selectedDrawing.id)}
            title="Delete drawing ( Del )"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  );
};
