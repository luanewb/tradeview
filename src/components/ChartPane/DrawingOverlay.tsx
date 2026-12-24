import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import { getRequiredPointCount, isFibGannTool } from '../../constants/drawingTools';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  Candle,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  Interval,
  ThemeMode,
} from '../../types/trading';
import {
  hitTestDrawings,
  isVisibleOnInterval,
  pointToXY,
  xyToPoint,
} from './drawingGeometry';
import { DrawingsPrimitive } from './DrawingsPrimitive';
import { DrawingStyleToolbar } from './DrawingStyleToolbar';

interface DrawingOverlayProps {
  chart: IChartApi | null;
  mainSeries: ISeriesApi<SeriesType> | null;
  chartContainerRef: React.RefObject<HTMLDivElement | null>;
  candlesRef: React.MutableRefObject<Candle[]>;
  symbol: string;
  interval: Interval;
  theme: ThemeMode;
  width: number;
  height: number;
  onActivatePane: () => void;
}

function buildDraftObject(
  activeTool: DrawingTool,
  symbol: string,
  draftPoints: DrawingPoint[],
  hoverPoint: DrawingPoint | null
): DrawingObject | null {
  if (
    draftPoints.length === 0 ||
    !hoverPoint ||
    activeTool === 'cursor' ||
    activeTool === 'hline' ||
    activeTool === 'hray' ||
    activeTool === 'vline' ||
    activeTool === 'crossline' ||
    activeTool === 'text'
  ) {
    return null;
  }
  return {
    id: 'draft',
    symbol,
    tool: activeTool,
    points: [...draftPoints, hoverPoint],
    color: '#2962FF',
    opacity: 100,
    lineWidth: isFibGannTool(activeTool) ? 1 : 1.5,
    lineStyle: 'solid',
    showBackground: true,
    bgOpacity: 12,
    showLabels: true,
    visible: true,
    locked: false,
  };
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  chart,
  mainSeries,
  chartContainerRef,
  candlesRef,
  symbol,
  interval,
  theme,
  width,
  height,
  onActivatePane,
}) => {
  const {
    activeTool,
    magnetMode,
    lockDrawings,
    hideDrawings,
    drawings,
    selectedDrawingId,
    setSelectedDrawingId,
    setEditingDrawingId,
    addDrawing,
    updateDrawing,
  } = useTradeStore(
    useShallow((s) => ({
      activeTool: s.activeTool,
      magnetMode: s.magnetMode,
      lockDrawings: s.lockDrawings,
      hideDrawings: s.hideDrawings,
      drawings: s.drawings,
      selectedDrawingId: s.selectedDrawingId,
      setSelectedDrawingId: s.setSelectedDrawingId,
      setEditingDrawingId: s.setEditingDrawingId,
      addDrawing: s.addDrawing,
      updateDrawing: s.updateDrawing,
    }))
  );

  const primitiveRef = useRef<DrawingsPrimitive | null>(null);
  const drawLayerRef = useRef<HTMLDivElement>(null);
  const draftPointsRef = useRef<DrawingPoint[]>([]);
  const hoverPointRef = useRef<DrawingPoint | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const stepSec = INTERVAL_SECONDS[interval];
  const symbolDrawings = useMemo(
    () =>
      drawings.filter(
        (d) => d.symbol === symbol && d.visible && isVisibleOnInterval(d, interval)
      ),
    [drawings, symbol, interval]
  );

  // Keep latest values in refs so capture listeners stay stable without rebinding
  const latestRef = useRef({
    symbolDrawings,
    selectedDrawingId,
    hideDrawings,
    activeTool,
    magnetMode,
    lockDrawings,
    stepSec,
    symbol,
    interval,
    theme,
    onActivatePane,
  });
  latestRef.current = {
    symbolDrawings,
    selectedDrawingId,
    hideDrawings,
    activeTool,
    magnetMode,
    lockDrawings,
    stepSec,
    symbol,
    interval,
    theme,
    onActivatePane,
  };

  // Attach/detach native Canvas2D primitive when mainSeries changes
  useEffect(() => {
    if (!mainSeries) return;
    const primitive = new DrawingsPrimitive();
    mainSeries.attachPrimitive(primitive);
    primitiveRef.current = primitive;
    const cur = latestRef.current;
    primitive.setState({
      drawings: cur.symbolDrawings,
      draft: buildDraftObject(
        cur.activeTool,
        cur.symbol,
        draftPointsRef.current,
        hoverPointRef.current
      ),
      selectedDrawingId: cur.selectedDrawingId,
      hideDrawings: cur.hideDrawings,
      activeTool: cur.activeTool,
      interval: cur.interval,
      theme: cur.theme,
      getCandles: () => candlesRef.current,
    });

    return () => {
      try {
        mainSeries.detachPrimitive(primitive);
      } catch {
        // series or chart may already be removed
      }
      if (primitiveRef.current === primitive) {
        primitiveRef.current = null;
      }
    };
  }, [mainSeries, candlesRef]);

  // Sync React state -> primitive when drawings, selection, visibility, tool, interval, or theme change
  useEffect(() => {
    primitiveRef.current?.setState({
      drawings: symbolDrawings,
      draft: buildDraftObject(
        activeTool,
        symbol,
        draftPointsRef.current,
        hoverPointRef.current
      ),
      selectedDrawingId,
      hideDrawings,
      activeTool,
      interval,
      theme,
      getCandles: () => candlesRef.current,
    });
  }, [symbolDrawings, selectedDrawingId, hideDrawings, activeTool, interval, theme, symbol, candlesRef]);

  // Reset in-progress draft when tool or symbol changes
  useEffect(() => {
    draftPointsRef.current = [];
    hoverPointRef.current = null;
    primitiveRef.current?.setDraft(null);
  }, [activeTool, symbol]);

  // Escape cancels draft or inline text editor
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        draftPointsRef.current = [];
        hoverPointRef.current = null;
        primitiveRef.current?.setDraft(null);
        setEditingTextId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Cleanup any active drag window listeners on unmount
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  // Cursor-mode capture listeners directly on the Lightweight Charts container
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container || !chart || !mainSeries) return;

    const getPane0Bounds = () => {
      try {
        return chart.paneSize(0);
      } catch {
        return { width: 0, height: 0 };
      }
    };

    const getLocalXY = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onMouseDownCapture = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (e.button !== 0 || cur.activeTool !== 'cursor' || cur.hideDrawings) return;
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) return;

      const { x, y } = getLocalXY(e);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) return;

      const hit = hitTestDrawings(x, y, {
        drawings: cur.symbolDrawings,
        selectedDrawingId: cur.selectedDrawingId,
        chart,
        series: mainSeries,
        candles: candlesRef.current,
        stepSec: cur.stepSec,
        width: paneSize.width,
        height: paneSize.height,
      });
      if (!hit) return;

      e.stopPropagation();
      e.preventDefault();
      cur.onActivatePane();
      setSelectedDrawingId(hit.drawing.id);

      if (cur.lockDrawings || hit.drawing.locked) return;

      const startPoint = xyToPoint(x, y, chart, mainSeries, candlesRef.current, cur.stepSec, false);
      if (!startPoint) return;

      const originalPoints = hit.drawing.points.map((p) => ({ ...p }));
      const drawingId = hit.drawing.id;
      const handleIdx = hit.handleIdx;

      // Record undo history snapshot once before dragging
      updateDrawing(drawingId, {}, true);

      dragCleanupRef.current?.();

      const onWindowMove = (ev: MouseEvent) => {
        const latest = latestRef.current;
        const mxy = getLocalXY(ev);
        const pt = xyToPoint(
          mxy.x,
          mxy.y,
          chart,
          mainSeries,
          candlesRef.current,
          latest.stepSec,
          latest.magnetMode && handleIdx !== 'body'
        );
        if (!pt) return;
        if (handleIdx === 'body') {
          const dt = pt.time - startPoint.time;
          const dp = pt.price - startPoint.price;
          updateDrawing(
            drawingId,
            {
              points: originalPoints.map((p) => ({
                time: p.time + dt,
                price: p.price + dp,
              })),
            },
            false
          );
        } else {
          const nextPts = originalPoints.map((p) => ({ ...p }));
          nextPts[handleIdx] = pt;
          updateDrawing(drawingId, { points: nextPts }, false);
        }
      };

      const onWindowUp = () => {
        window.removeEventListener('mousemove', onWindowMove);
        window.removeEventListener('mouseup', onWindowUp);
        dragCleanupRef.current = null;
      };

      window.addEventListener('mousemove', onWindowMove);
      window.addEventListener('mouseup', onWindowUp);
      dragCleanupRef.current = onWindowUp;
    };

    const onDblClickCapture = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (cur.activeTool !== 'cursor' || cur.hideDrawings) return;
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) return;

      const { x, y } = getLocalXY(e);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) return;

      const hit = hitTestDrawings(x, y, {
        drawings: cur.symbolDrawings,
        selectedDrawingId: cur.selectedDrawingId,
        chart,
        series: mainSeries,
        candles: candlesRef.current,
        stepSec: cur.stepSec,
        width: paneSize.width,
        height: paneSize.height,
      });
      if (!hit) return;

      e.stopPropagation();
      e.preventDefault();
      cur.onActivatePane();
      setSelectedDrawingId(hit.drawing.id);

      if (hit.drawing.tool === 'text') {
        setEditingTextId(hit.drawing.id);
      } else {
        setEditingDrawingId(hit.drawing.id);
      }
    };

    container.addEventListener('mousedown', onMouseDownCapture, { capture: true });
    container.addEventListener('dblclick', onDblClickCapture, { capture: true });

    return () => {
      container.removeEventListener('mousedown', onMouseDownCapture, { capture: true });
      container.removeEventListener('dblclick', onDblClickCapture, { capture: true });
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [
    chartContainerRef,
    chart,
    mainSeries,
    candlesRef,
    setSelectedDrawingId,
    setEditingDrawingId,
    updateDrawing,
  ]);

  const getDrawLayerXY = useCallback((e: React.MouseEvent) => {
    const rect = drawLayerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handleDrawClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!chart || !mainSeries || width <= 0 || height <= 0 || activeTool === 'cursor') return;
    const xy = getDrawLayerXY(e);
    if (!xy) return;

    const pt = xyToPoint(xy.x, xy.y, chart, mainSeries, candlesRef.current, stepSec, magnetMode);
    if (!pt) return;

    const required = getRequiredPointCount(activeTool);

    if (
      activeTool === 'hline' ||
      activeTool === 'hray' ||
      activeTool === 'vline' ||
      activeTool === 'crossline'
    ) {
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: [pt],
        color: '#2962FF',
        opacity: 100,
        lineWidth: 1.5,
        lineStyle: 'solid',
        showPriceLabel: true,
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
        opacity: 100,
        lineWidth: 1,
        lineStyle: 'solid',
        text: 'Note',
        showText: true,
        visible: true,
        locked: false,
      });
      setEditingTextId(id);
      return;
    }

    if (draftPointsRef.current.length + 1 < required) {
      const nextDraftPts = [...draftPointsRef.current, pt];
      draftPointsRef.current = nextDraftPts;
      hoverPointRef.current = pt;
      primitiveRef.current?.setDraft(buildDraftObject(activeTool, symbol, nextDraftPts, pt));
    } else {
      const finalPts = [...draftPointsRef.current, pt];
      const fibGann = isFibGannTool(activeTool);
      draftPointsRef.current = [];
      hoverPointRef.current = null;
      primitiveRef.current?.setDraft(null);
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: finalPts,
        color: '#2962FF',
        opacity: 100,
        lineWidth: fibGann ? 1 : 2,
        lineStyle: 'solid',
        showPriceLabel: true,
        ...(fibGann ? { showBackground: true, bgOpacity: 12, showLabels: true } : {}),
        visible: true,
        locked: false,
      });
    }
  };

  const handleDrawMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!chart || !mainSeries || activeTool === 'cursor' || draftPointsRef.current.length === 0) {
      return;
    }
    const xy = getDrawLayerXY(e);
    if (!xy) return;
    const pt = xyToPoint(xy.x, xy.y, chart, mainSeries, candlesRef.current, stepSec, magnetMode);
    hoverPointRef.current = pt;
    primitiveRef.current?.setDraft(
      buildDraftObject(activeTool, symbol, draftPointsRef.current, pt)
    );
  };

  if (!chart || !mainSeries || width <= 0 || height <= 0) return null;

  const selectedDrawing = symbolDrawings.find((d) => d.id === selectedDrawingId);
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
      {activeTool !== 'cursor' && (
        <div
          ref={drawLayerRef}
          className="pointer-events-auto absolute left-0 top-0 cursor-crosshair"
          style={{ width, height }}
          onClick={handleDrawClick}
          onMouseMove={handleDrawMouseMove}
        />
      )}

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
            updateDrawing(
              editingTextDrawing.id,
              { text: e.target.value || 'Note', showText: true },
              true
            );
            setEditingTextId(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              updateDrawing(
                editingTextDrawing.id,
                { text: e.currentTarget.value || 'Note', showText: true },
                true
              );
              setEditingTextId(null);
            } else if (e.key === 'Escape') {
              setEditingTextId(null);
            }
          }}
        />
      )}

      {/* TradingView-style Floating Drawing Style Toolbar */}
      {selectedDrawing && !hideDrawings && (
        <DrawingStyleToolbar drawing={selectedDrawing} />
      )}
    </div>
  );
};
