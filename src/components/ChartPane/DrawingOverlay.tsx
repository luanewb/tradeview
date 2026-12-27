import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import { Copy, Send, Settings, Trash2, Zap } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import {
  getRequiredPointCount,
  isAngleSnapLineTool,
  isFreehandTool,
  isMultiPointTool,
  isPositionTool,
  resolveDrawingStyle,
} from '../../constants/drawingTools';
import {
  executePositionDrawingOrder,
  setBinancePositionTpSl,
} from '../../services/binanceTrade';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  Candle,
  ChartStyle,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  DrawingToolStyleDefaults,
  FavoriteDrawingTool,
  Interval,
  ThemeMode,
} from '../../types/trading';
import { isIndicatorOrStrategyAlert } from '../../utils/alerts';
import { calculateHeikinAshi, getPricePrecision } from '../../utils/indicators';
import {
  computeDrawingAlertBadges,
  getDefaultDoubleCurveControlXY,
  hitTestAlertBadges,
  hitTestDrawings,
  isVisibleOnInterval,
  pointToXY,
  snapPointToAngle45,
  xyToPoint,
  xyToPointWithSnap,
} from './drawingGeometry';
import { DrawingsPrimitive } from './DrawingsPrimitive';
import { DrawingStyleToolbar } from './DrawingStyleToolbar';

interface DrawingOverlayProps {
  chart: IChartApi | null;
  chartRef: React.RefObject<IChartApi | null>;
  mainSeries: ISeriesApi<SeriesType> | null;
  chartContainerRef: React.RefObject<HTMLDivElement | null>;
  candlesRef: React.MutableRefObject<Candle[]>;
  symbol: string;
  interval: Interval;
  chartStyle: ChartStyle;
  theme: ThemeMode;
  effectiveTimezone: string;
  width: number;
  height: number;
  onActivatePane: () => void;
}

function buildDraftObject(
  activeTool: DrawingTool,
  symbol: string,
  draftPoints: DrawingPoint[],
  hoverPoint: DrawingPoint | null,
  toolDefaults: Partial<Record<FavoriteDrawingTool, DrawingToolStyleDefaults>>
): DrawingObject | null {
  if (
    draftPoints.length === 0 ||
    activeTool === 'cursor' ||
    activeTool === 'hline' ||
    activeTool === 'hray' ||
    activeTool === 'vline' ||
    activeTool === 'crossline' ||
    activeTool === 'arrow_mark_up' ||
    activeTool === 'arrow_mark_down' ||
    activeTool === 'text' ||
    activeTool === 'long_position' ||
    activeTool === 'short_position'
  ) {
    return null;
  }
  const style = resolveDrawingStyle(activeTool, toolDefaults[activeTool]);
  if (isFreehandTool(activeTool)) {
    if (draftPoints.length < 2) return null;
    return {
      id: 'draft',
      symbol,
      tool: activeTool,
      points: [...draftPoints],
      ...style,
      visible: true,
      locked: false,
    };
  }
  if (!hoverPoint) return null;
  return {
    id: 'draft',
    symbol,
    tool: activeTool,
    points: [...draftPoints, hoverPoint],
    ...style,
    visible: true,
    locked: false,
  };
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  chart,
  chartRef,
  mainSeries,
  chartContainerRef,
  candlesRef,
  symbol,
  interval,
  chartStyle,
  theme,
  effectiveTimezone,
  width,
  height,
  onActivatePane,
}) => {
  const {
    activeTool,
    magnetMode,
    magnetStrength,
    lockDrawings,
    hideDrawings,
    drawingToolDefaults,
    drawings,
    alerts,
    selectedDrawingId,
    setActiveTool,
    setSelectedDrawingId,
    setEditingDrawingId,
    openEditAlertModal,
    addDrawing,
    updateDrawing,
    deleteDrawing,
    cloneDrawing,
  } = useTradeStore(
    useShallow((s) => ({
      activeTool: s.activeTool,
      magnetMode: s.magnetMode,
      magnetStrength: s.magnetStrength,
      lockDrawings: s.lockDrawings,
      hideDrawings: s.hideDrawings,
      drawingToolDefaults: s.drawingToolDefaults,
      drawings: s.drawings,
      alerts: s.alerts,
      selectedDrawingId: s.selectedDrawingId,
      setActiveTool: s.setActiveTool,
      setSelectedDrawingId: s.setSelectedDrawingId,
      setEditingDrawingId: s.setEditingDrawingId,
      openEditAlertModal: s.openEditAlertModal,
      addDrawing: s.addDrawing,
      updateDrawing: s.updateDrawing,
      deleteDrawing: s.deleteDrawing,
      cloneDrawing: s.cloneDrawing,
    }))
  );

  const primitiveRef = useRef<DrawingsPrimitive | null>(null);
  const drawLayerRef = useRef<HTMLDivElement>(null);
  const draftPointsRef = useRef<DrawingPoint[]>([]);
  const hoverPointRef = useRef<DrawingPoint | null>(null);
  const magnetSnapPointRef = useRef<DrawingPoint | null>(null);
  const drawingCursorPointRef = useRef<DrawingPoint | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const shiftPressedRef = useRef(false);
  const lastDrawXYRef = useRef<{ x: number; y: number } | null>(null);
  const refreshDragRef = useRef<((shiftKey: boolean) => void) | null>(null);
  const freehandCleanupRef = useRef<(() => void) | null>(null);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [posContextMenu, setPosContextMenu] = useState<{
    drawingId: string;
    x: number;
    y: number;
  } | null>(null);

  const setSnapIndicator = useCallback((pt: DrawingPoint | null) => {
    magnetSnapPointRef.current = pt;
    primitiveRef.current?.setMagnetSnapPoint(pt);
  }, []);

  const setDrawingCursor = useCallback((pt: DrawingPoint | null) => {
    drawingCursorPointRef.current = pt;
    primitiveRef.current?.setDrawingCursorPoint(pt);
  }, []);

  const commitMultiPointDraft = useCallback(
    (closed = false) => {
      const cur = latestRef.current;
      if (!isMultiPointTool(cur.activeTool)) return false;
      const pts = draftPointsRef.current;
      if (pts.length < 2) return false;
      const resolvedStyle = resolveDrawingStyle(cur.activeTool, cur.drawingToolDefaults[cur.activeTool]);
      draftPointsRef.current = [];
      hoverPointRef.current = null;
      lastDrawXYRef.current = null;
      setSnapIndicator(null);
      primitiveRef.current?.setDraft(null);
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: cur.symbol,
        tool: cur.activeTool,
        points: pts,
        ...resolvedStyle,
        closed: cur.activeTool === 'polyline' ? closed : undefined,
        visible: true,
        locked: false,
      });
      return true;
    },
    [addDrawing, setSnapIndicator]
  );

  const cancelDrawingTool = useCallback(() => {
    freehandCleanupRef.current?.();
    freehandCleanupRef.current = null;
    draftPointsRef.current = [];
    hoverPointRef.current = null;
    lastDrawXYRef.current = null;
    setSnapIndicator(null);
    setDrawingCursor(null);
    primitiveRef.current?.setDraft(null);
    setActiveTool('cursor');
  }, [setSnapIndicator, setDrawingCursor, setActiveTool]);

  const stepSec = INTERVAL_SECONDS[interval];
  const symbolDrawings = useMemo(
    () =>
      drawings.filter(
        (d) => d.symbol === symbol && d.visible && isVisibleOnInterval(d, interval)
      ),
    [drawings, symbol, interval]
  );

  const symbolDrawingAlerts = useMemo(
    () =>
      alerts.filter(
        (a) =>
          a.active &&
          a.symbol === symbol &&
          !isIndicatorOrStrategyAlert(a) &&
          Boolean(a.sourceDrawingId)
      ),
    [alerts, symbol]
  );

  // Keep latest values in refs so capture listeners stay stable without rebinding
  const latestRef = useRef({
    symbolDrawings,
    symbolDrawingAlerts,
    selectedDrawingId,
    hideDrawings,
    activeTool,
    magnetMode,
    magnetStrength,
    lockDrawings,
    drawingToolDefaults,
    chartStyle,
    stepSec,
    symbol,
    interval,
    theme,
    effectiveTimezone,
    onActivatePane,
  });
  latestRef.current = {
    symbolDrawings,
    symbolDrawingAlerts,
    selectedDrawingId,
    hideDrawings,
    activeTool,
    magnetMode,
    magnetStrength,
    lockDrawings,
    drawingToolDefaults,
    chartStyle,
    stepSec,
    symbol,
    interval,
    theme,
    effectiveTimezone,
    onActivatePane,
  };

  const getSnapCandles = useCallback(() => {
    const raw = candlesRef.current;
    return latestRef.current.chartStyle === 'heikinAshi' ? calculateHeikinAshi(raw) : raw;
  }, [candlesRef]);

  const resolveDrawPoint = useCallback(
    (x: number, y: number, shiftKey: boolean) => {
      if (!chart || !mainSeries) return null;
      const cur = latestRef.current;
      if (shiftKey && draftPointsRef.current.length > 0 && isAngleSnapLineTool(cur.activeTool)) {
        const snapped = snapPointToAngle45(
          draftPointsRef.current[0],
          x,
          y,
          chart,
          mainSeries,
          candlesRef.current,
          cur.stepSec
        );
        if (snapped) {
          return { point: snapped, snapped: false };
        }
      }
      return xyToPointWithSnap(
        x,
        y,
        chart,
        mainSeries,
        getSnapCandles(),
        cur.stepSec,
        cur.magnetMode,
        cur.magnetStrength,
        { snapToBar: !isFreehandTool(cur.activeTool) }
      );
    },
    [chart, mainSeries, candlesRef, getSnapCandles]
  );

  const updateDrawHover = useCallback(
    (x: number, y: number, shiftKey: boolean) => {
      const res = resolveDrawPoint(x, y, shiftKey);
      if (!res) {
        setDrawingCursor(null);
        setSnapIndicator(null);
        return;
      }
      setDrawingCursor(res.point);
      setSnapIndicator(res.snapped ? res.point : null);
      if (draftPointsRef.current.length > 0) {
        const cur = latestRef.current;
        hoverPointRef.current = res.point;
        primitiveRef.current?.setDraft(
          buildDraftObject(
            cur.activeTool,
            cur.symbol,
            draftPointsRef.current,
            res.point,
            cur.drawingToolDefaults
          )
        );
      }
    },
    [resolveDrawPoint, setDrawingCursor, setSnapIndicator]
  );

  // Attach/detach native Canvas2D primitive when mainSeries changes
  useEffect(() => {
    if (!chart || !mainSeries) return;
    const primitive = new DrawingsPrimitive();
    mainSeries.attachPrimitive(primitive);
    primitiveRef.current = primitive;
    const cur = latestRef.current;
    primitive.setState({
      drawings: cur.symbolDrawings,
      alerts: cur.symbolDrawingAlerts,
      draft: buildDraftObject(
        cur.activeTool,
        cur.symbol,
        draftPointsRef.current,
        hoverPointRef.current,
        cur.drawingToolDefaults
      ),
      magnetSnapPoint: magnetSnapPointRef.current,
      drawingCursorPoint: drawingCursorPointRef.current,
      selectedDrawingId: cur.selectedDrawingId,
      hideDrawings: cur.hideDrawings,
      activeTool: cur.activeTool,
      interval: cur.interval,
      theme: cur.theme,
      effectiveTimezone: cur.effectiveTimezone,
      getCandles: () => candlesRef.current,
    });

    return () => {
      if (chartRef.current === chart) {
        try {
          mainSeries.detachPrimitive(primitive);
        } catch {
          // series or chart may already be removed
        }
      } else {
        primitive.detached();
      }
      if (primitiveRef.current === primitive) {
        primitiveRef.current = null;
      }
    };
  }, [chart, chartRef, mainSeries, candlesRef]);

  // Sync React state -> primitive when drawings, alerts, selection, visibility, tool, interval, or theme change
  useEffect(() => {
    primitiveRef.current?.setState({
      drawings: symbolDrawings,
      alerts: symbolDrawingAlerts,
      draft: buildDraftObject(
        activeTool,
        symbol,
        draftPointsRef.current,
        hoverPointRef.current,
        drawingToolDefaults
      ),
      magnetSnapPoint: magnetSnapPointRef.current,
      drawingCursorPoint: drawingCursorPointRef.current,
      selectedDrawingId,
      hideDrawings,
      activeTool,
      interval,
      theme,
      effectiveTimezone,
      getCandles: () => candlesRef.current,
    });
  }, [
    symbolDrawings,
    symbolDrawingAlerts,
    selectedDrawingId,
    hideDrawings,
    activeTool,
    interval,
    theme,
    effectiveTimezone,
    symbol,
    drawingToolDefaults,
    candlesRef,
  ]);

  // Reset in-progress draft when tool or symbol changes
  useEffect(() => {
    freehandCleanupRef.current?.();
    freehandCleanupRef.current = null;
    draftPointsRef.current = [];
    hoverPointRef.current = null;
    lastDrawXYRef.current = null;
    setSnapIndicator(null);
    setDrawingCursor(null);
    primitiveRef.current?.setDraft(null);
    if (activeTool !== 'cursor') {
      try {
        chart?.clearCrosshairPosition();
      } catch {
        // chart may already be disposed
      }
    }
  }, [activeTool, symbol, setSnapIndicator, setDrawingCursor, chart]);

  // Close position context menu on outside click or Escape
  useEffect(() => {
    if (!posContextMenu) return;
    const onDown = () => setPosContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPosContextMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [posContextMenu]);

  // Escape cancels draft or inline text editor; Enter finishes multi-point draft; Shift toggles 45° line snap immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        freehandCleanupRef.current?.();
        freehandCleanupRef.current = null;
        draftPointsRef.current = [];
        hoverPointRef.current = null;
        lastDrawXYRef.current = null;
        setSnapIndicator(null);
        setDrawingCursor(null);
        primitiveRef.current?.setDraft(null);
        setEditingTextId(null);
      } else if (
        e.key === 'Enter' &&
        isMultiPointTool(latestRef.current.activeTool) &&
        draftPointsRef.current.length >= 2
      ) {
        e.preventDefault();
        commitMultiPointDraft(false);
      } else if (e.key === 'Shift' && !shiftPressedRef.current) {
        shiftPressedRef.current = true;
        if (refreshDragRef.current) {
          refreshDragRef.current(true);
        } else if (
          lastDrawXYRef.current &&
          draftPointsRef.current.length > 0 &&
          isAngleSnapLineTool(latestRef.current.activeTool)
        ) {
          updateDrawHover(lastDrawXYRef.current.x, lastDrawXYRef.current.y, true);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift' && shiftPressedRef.current) {
        shiftPressedRef.current = false;
        if (refreshDragRef.current) {
          refreshDragRef.current(false);
        } else if (
          lastDrawXYRef.current &&
          draftPointsRef.current.length > 0 &&
          isAngleSnapLineTool(latestRef.current.activeTool)
        ) {
          updateDrawHover(lastDrawXYRef.current.x, lastDrawXYRef.current.y, false);
        }
      }
    };
    const onBlur = () => {
      shiftPressedRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [setSnapIndicator, setDrawingCursor, updateDrawHover, commitMultiPointDraft]);

  // Cleanup any active drag/freehand window listeners on unmount
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      freehandCleanupRef.current?.();
      freehandCleanupRef.current = null;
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

    const hitAlertBadgeAt = (x: number, y: number, paneSize: { width: number; height: number }) => {
      const cur = latestRef.current;
      if (cur.symbolDrawingAlerts.length === 0) return null;
      const badges = computeDrawingAlertBadges({
        drawings: cur.symbolDrawings,
        alerts: cur.symbolDrawingAlerts,
        chart,
        series: mainSeries,
        candles: candlesRef.current,
        stepSec: cur.stepSec,
        width: paneSize.width,
        height: paneSize.height,
      });
      return hitTestAlertBadges(x, y, badges);
    };

    const updateHoverFromMouse = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (cur.activeTool !== 'cursor' || cur.hideDrawings) {
        primitiveRef.current?.setHoveredAlertId(null);
        primitiveRef.current?.setHoveredDrawingId(null);
        return;
      }
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) {
        primitiveRef.current?.setHoveredAlertId(null);
        primitiveRef.current?.setHoveredDrawingId(null);
        return;
      }
      const { x, y } = getLocalXY(e);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) {
        primitiveRef.current?.setHoveredAlertId(null);
        primitiveRef.current?.setHoveredDrawingId(null);
        return;
      }
      const hitBadge = hitAlertBadgeAt(x, y, paneSize);
      if (hitBadge) {
        primitiveRef.current?.setHoveredAlertId(hitBadge.alert.id);
        primitiveRef.current?.setHoveredDrawingId(null);
        return;
      }
      primitiveRef.current?.setHoveredAlertId(null);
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
      primitiveRef.current?.setHoveredDrawingId(hit?.drawing.id ?? null);
    };

    const onMouseMove = (e: MouseEvent) => {
      updateHoverFromMouse(e);
    };

    const onMouseLeave = () => {
      primitiveRef.current?.setHoveredAlertId(null);
      primitiveRef.current?.setHoveredDrawingId(null);
    };

    const onMouseDownCapture = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (e.button !== 0 || cur.activeTool !== 'cursor' || cur.hideDrawings) return;
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) return;

      const { x, y } = getLocalXY(e);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) return;

      const hitBadge = hitAlertBadgeAt(x, y, paneSize);
      if (hitBadge) {
        e.stopPropagation();
        e.preventDefault();
        cur.onActivatePane();
        openEditAlertModal(hitBadge.alert.id);
        return;
      }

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
      if (hit.drawing.linkedPositionId && (hit.handleIdx === 'body' || hit.handleIdx === 0)) {
        return;
      }

      const startPoint = xyToPoint(x, y, chart, mainSeries, candlesRef.current, cur.stepSec, false, 'weak', {
        snapToBar: !isFreehandTool(hit.drawing.tool),
      });
      if (!startPoint) return;

      const originalPoints = hit.drawing.points.map((p) => ({ ...p }));
      const drawingId = hit.drawing.id;
      const drawingTool = hit.drawing.tool;
      const linkedPositionId = hit.drawing.linkedPositionId;
      const handleIdx = hit.handleIdx;

      // Record undo history snapshot once before dragging
      updateDrawing(drawingId, {}, true);
      primitiveRef.current?.setDraggingDrawingId(drawingId);

      dragCleanupRef.current?.();

      let lastDragXY: { x: number; y: number } | null = null;
      let lastLinkedTpSlPrice: number | null = null;

      const applyHandleDrag = (mxy: { x: number; y: number }, shiftKey: boolean) => {
        const latest = latestRef.current;
        if (
          shiftKey &&
          isAngleSnapLineTool(drawingTool) &&
          originalPoints.length >= 2 &&
          (handleIdx === 0 || handleIdx === 1)
        ) {
          const anchor = originalPoints[handleIdx === 0 ? 1 : 0];
          const snapped = snapPointToAngle45(
            anchor,
            mxy.x,
            mxy.y,
            chart,
            mainSeries,
            candlesRef.current,
            latest.stepSec
          );
          if (snapped) {
            setSnapIndicator(null);
            const nextPts = originalPoints.map((p) => ({ ...p }));
            nextPts[handleIdx] = snapped;
            updateDrawing(drawingId, { points: nextPts }, false);
            return;
          }
        }

        const snapCandles = getSnapCandles();
        const res = xyToPointWithSnap(
          mxy.x,
          mxy.y,
          chart,
          mainSeries,
          snapCandles,
          latest.stepSec,
          latest.magnetMode,
          latest.magnetStrength
        );
        if (!res) return;
        const pt = res.point;
        setSnapIndicator(res.snapped ? pt : null);

        if (isPositionTool(drawingTool) && originalPoints.length >= 3) {
          const nextPts = originalPoints.map((p) => ({ ...p }));
          const isLong = drawingTool === 'long_position';
          const minGap = Math.max(Math.abs(originalPoints[0].price) * 1e-5, 1e-8);
          if (handleIdx === 0) {
            if (linkedPositionId) return;
            const nextTime = Math.min(pt.time, originalPoints[1].time - latest.stepSec);
            const lo = isLong
              ? originalPoints[2].price + minGap
              : originalPoints[1].price + minGap;
            const hi = isLong
              ? originalPoints[1].price - minGap
              : originalPoints[2].price - minGap;
            nextPts[0] = { time: nextTime, price: Math.max(lo, Math.min(hi, pt.price)) };
            nextPts[2] = { ...nextPts[2], time: nextTime };
          } else if (handleIdx === 1) {
            const rawTp = isLong
              ? Math.max(originalPoints[0].price + minGap, pt.price)
              : Math.min(originalPoints[0].price - minGap, pt.price);
            if (linkedPositionId) {
              const prec = getPricePrecision(rawTp, latest.symbol);
              const rounded = Number(rawTp.toFixed(prec));
              const nextTp = isLong
                ? Math.max(originalPoints[0].price + minGap, rounded)
                : Math.min(originalPoints[0].price - minGap, rounded);
              nextPts[0] = { ...originalPoints[0] };
              nextPts[1] = { time: originalPoints[1].time, price: nextTp };
              nextPts[2] = { time: originalPoints[0].time, price: originalPoints[2].price };
              lastLinkedTpSlPrice = nextTp;
            } else {
              nextPts[1] = {
                ...nextPts[1],
                price: rawTp,
              };
            }
          } else if (handleIdx === 2) {
            const rawSl = isLong
              ? Math.min(originalPoints[0].price - minGap, pt.price)
              : Math.max(originalPoints[0].price + minGap, pt.price);
            if (linkedPositionId) {
              const prec = getPricePrecision(rawSl, latest.symbol);
              const rounded = Number(rawSl.toFixed(prec));
              const nextSl = isLong
                ? Math.min(originalPoints[0].price - minGap, rounded)
                : Math.max(originalPoints[0].price + minGap, rounded);
              nextPts[0] = { ...originalPoints[0] };
              nextPts[1] = { time: originalPoints[1].time, price: originalPoints[1].price };
              nextPts[2] = { time: originalPoints[0].time, price: nextSl };
              lastLinkedTpSlPrice = nextSl;
            } else {
              nextPts[2] = {
                ...nextPts[2],
                price: rawSl,
              };
            }
          } else if (handleIdx === 3) {
            nextPts[1] = {
              ...nextPts[1],
              time: Math.max(pt.time, originalPoints[0].time + latest.stepSec),
            };
          }
          updateDrawing(drawingId, { points: nextPts }, false);
        } else if (typeof handleIdx === 'number') {
          const nextPts = originalPoints.map((p) => ({ ...p }));
          nextPts[handleIdx] = pt;
          updateDrawing(drawingId, { points: nextPts }, false);
        }
      };

      const onWindowMove = (ev: MouseEvent) => {
        shiftPressedRef.current = ev.shiftKey;
        const latest = latestRef.current;
        const mxy = getLocalXY(ev);
        const snapCandles = getSnapCandles();

        if (handleIdx === 'body') {
          if (drawingTool === 'hline' || drawingTool === 'hray' || drawingTool === 'crossline') {
            const res = xyToPointWithSnap(
              mxy.x,
              mxy.y,
              chart,
              mainSeries,
              snapCandles,
              latest.stepSec,
              latest.magnetMode,
              latest.magnetStrength,
              { fallbackTime: drawingTool === 'hray' ? originalPoints[0].time : undefined }
            );
            if (!res) return;
            setSnapIndicator(res.snapped ? res.point : null);
            if (res.snapped) {
              if (drawingTool === 'crossline') {
                updateDrawing(drawingId, { points: [res.point] }, false);
              } else {
                const dt = res.point.time - startPoint.time;
                updateDrawing(
                  drawingId,
                  {
                    points: [{ time: originalPoints[0].time + dt, price: res.point.price }],
                  },
                  false
                );
              }
            } else {
              const dt = res.point.time - startPoint.time;
              const dp = res.point.price - startPoint.price;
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
            }
            return;
          }

          setSnapIndicator(null);
          if (linkedPositionId) return;
          const pt = xyToPoint(
            mxy.x,
            mxy.y,
            chart,
            mainSeries,
            candlesRef.current,
            latest.stepSec,
            false,
            'weak',
            { snapToBar: !isFreehandTool(drawingTool) }
          );
          if (!pt) return;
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
          return;
        }

        lastDragXY = mxy;
        applyHandleDrag(mxy, ev.shiftKey);
      };

      if (handleIdx !== 'body') {
        refreshDragRef.current = (shiftKey) => {
          if (lastDragXY) applyHandleDrag(lastDragXY, shiftKey);
        };
      }

      const onWindowUp = (ev?: MouseEvent) => {
        refreshDragRef.current = null;
        setSnapIndicator(null);
        primitiveRef.current?.setDraggingDrawingId(null);
        if (ev) updateHoverFromMouse(ev);
        window.removeEventListener('mousemove', onWindowMove);
        window.removeEventListener('mouseup', onWindowUp);
        dragCleanupRef.current = null;

        // Sync TP/SL back to linked real/paper position after dragging handle 1 (TP) or 2 (SL)
        if (
          linkedPositionId &&
          isPositionTool(drawingTool) &&
          (handleIdx === 1 || handleIdx === 2) &&
          lastLinkedTpSlPrice !== null &&
          Number.isFinite(lastLinkedTpSlPrice) &&
          lastLinkedTpSlPrice > 0
        ) {
          const committedPrice = lastLinkedTpSlPrice;
          const kind: 'tp' | 'sl' = handleIdx === 1 ? 'tp' : 'sl';
          const st = useTradeStore.getState();
          if (!linkedPositionId.startsWith('binance:')) {
            st.updatePositionTpSl(
              linkedPositionId,
              kind === 'tp' ? { takeProfit: committedPrice } : { stopLoss: committedPrice }
            );
          } else if (st.isAdminSession) {
            const parts = linkedPositionId.split(':');
            const bnSymbol = parts[1];
            const bnPosSide = parts[2] || 'BOTH';
            const bnPos = st.binanceAccount?.positions.find(
              (p) =>
                p.symbol.toUpperCase() === bnSymbol.toUpperCase() &&
                (p.positionSide || 'BOTH') === bnPosSide
            );
            if (bnPos) {
              void setBinancePositionTpSl({
                symbol: bnPos.symbol,
                side: bnPos.side,
                positionSide: bnPos.positionSide,
                quantity: bnPos.qty,
                kind,
                price: committedPrice,
                workingType: st.positionOrderSettings.workingType,
              })
                .then(() => {
                  st.pushNotification(
                    `Binance ${kind.toUpperCase()} updated · ${bnPos.symbol}`,
                    `${committedPrice}`,
                    'order'
                  );
                  void st.refreshBinanceAccount(bnPos.symbol, { force: true });
                })
                .catch((err) => {
                  st.pushNotification(
                    `Failed to update ${kind.toUpperCase()}`,
                    err instanceof Error ? err.message : 'Request failed',
                    'info'
                  );
                  updateDrawing(drawingId, { points: originalPoints }, false);
                });
            }
          }
        }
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

      const hitBadge = hitAlertBadgeAt(x, y, paneSize);
      if (hitBadge) {
        e.stopPropagation();
        e.preventDefault();
        cur.onActivatePane();
        openEditAlertModal(hitBadge.alert.id);
        return;
      }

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

    const onContextMenuCapture = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (cur.activeTool === 'cursor') {
        if (cur.hideDrawings) return;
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
        if (hit && isPositionTool(hit.drawing.tool)) {
          e.preventDefault();
          e.stopPropagation();
          cur.onActivatePane();
          setSelectedDrawingId(hit.drawing.id);
          setPosContextMenu({
            drawingId: hit.drawing.id,
            x: Math.min(window.innerWidth - 224, e.clientX),
            y: Math.min(window.innerHeight - 210, e.clientY),
          });
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (isMultiPointTool(cur.activeTool) && draftPointsRef.current.length >= 2) {
        commitMultiPointDraft(false);
        return;
      }
      cancelDrawingTool();
    };

    container.addEventListener('mousedown', onMouseDownCapture, { capture: true });
    container.addEventListener('dblclick', onDblClickCapture, { capture: true });
    container.addEventListener('contextmenu', onContextMenuCapture, { capture: true });
    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('mouseleave', onMouseLeave);

    return () => {
      container.removeEventListener('mousedown', onMouseDownCapture, { capture: true });
      container.removeEventListener('dblclick', onDblClickCapture, { capture: true });
      container.removeEventListener('contextmenu', onContextMenuCapture, { capture: true });
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mouseleave', onMouseLeave);
      primitiveRef.current?.setHoveredAlertId(null);
      primitiveRef.current?.setHoveredDrawingId(null);
      primitiveRef.current?.setDraggingDrawingId(null);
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
    openEditAlertModal,
    updateDrawing,
    getSnapCandles,
    setSnapIndicator,
    cancelDrawingTool,
    commitMultiPointDraft,
  ]);

  const getDrawLayerXY = useCallback((e: React.MouseEvent) => {
    const rect = drawLayerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handleDrawMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (!chart || !mainSeries || width <= 0 || height <= 0 || !isFreehandTool(activeTool)) return;
    const rect = drawLayerRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault();
    e.stopPropagation();

    const startXY = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const startPt = xyToPoint(
      startXY.x,
      startXY.y,
      chart,
      mainSeries,
      candlesRef.current,
      stepSec,
      false,
      'weak',
      { snapToBar: false }
    );
    if (!startPt) return;

    const tool = activeTool;
    let lastRecXY = startXY;
    draftPointsRef.current = [startPt];
    hoverPointRef.current = null;
    setSnapIndicator(null);

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      freehandCleanupRef.current = null;
    };

    const onMove = (ev: MouseEvent) => {
      const curRect = drawLayerRef.current?.getBoundingClientRect() ?? rect;
      const mx = ev.clientX - curRect.left;
      const my = ev.clientY - curRect.top;
      if (Math.hypot(mx - lastRecXY.x, my - lastRecXY.y) < 3) return;
      const pt = xyToPoint(
        mx,
        my,
        chart,
        mainSeries,
        candlesRef.current,
        latestRef.current.stepSec,
        false,
        'weak',
        { snapToBar: false }
      );
      if (!pt) return;
      lastRecXY = { x: mx, y: my };
      draftPointsRef.current = [...draftPointsRef.current, pt];
      const cur = latestRef.current;
      primitiveRef.current?.setDraft(
        buildDraftObject(tool, cur.symbol, draftPointsRef.current, null, cur.drawingToolDefaults)
      );
    };

    const onUp = () => {
      const pts = draftPointsRef.current;
      const cur = latestRef.current;
      draftPointsRef.current = [];
      primitiveRef.current?.setDraft(null);
      cleanup();
      if (pts.length >= 2) {
        const resolvedStyle = resolveDrawingStyle(tool, cur.drawingToolDefaults[tool]);
        addDrawing({
          id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbol: cur.symbol,
          tool,
          points: pts,
          ...resolvedStyle,
          visible: true,
          locked: false,
        });
      }
    };

    freehandCleanupRef.current?.();
    freehandCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleDrawClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (!chart || !mainSeries || width <= 0 || height <= 0 || activeTool === 'cursor') return;
    if (isFreehandTool(activeTool)) return;
    const xy = getDrawLayerXY(e);
    if (!xy) return;

    shiftPressedRef.current = e.shiftKey;
    const snapRes = resolveDrawPoint(xy.x, xy.y, e.shiftKey);
    if (!snapRes) return;
    const pt = snapRes.point;

    if (isMultiPointTool(activeTool)) {
      const curPts = draftPointsRef.current;
      if (activeTool === 'polyline' && curPts.length >= 3) {
        const firstXY = pointToXY(curPts[0], chart, mainSeries, candlesRef.current, stepSec);
        if (firstXY && Math.hypot(xy.x - firstXY.x, xy.y - firstXY.y) <= 10) {
          commitMultiPointDraft(true);
          return;
        }
      }
      if (curPts.length > 0) {
        const prevXY = pointToXY(curPts[curPts.length - 1], chart, mainSeries, candlesRef.current, stepSec);
        if (prevXY && Math.hypot(xy.x - prevXY.x, xy.y - prevXY.y) < 2) {
          return;
        }
      }
      const nextDraftPts = [...curPts, pt];
      draftPointsRef.current = nextDraftPts;
      hoverPointRef.current = pt;
      primitiveRef.current?.setDraft(
        buildDraftObject(activeTool, symbol, nextDraftPts, pt, drawingToolDefaults)
      );
      return;
    }

    const required = getRequiredPointCount(activeTool);
    const resolvedStyle = resolveDrawingStyle(activeTool, drawingToolDefaults[activeTool]);

    if (
      activeTool === 'hline' ||
      activeTool === 'hray' ||
      activeTool === 'vline' ||
      activeTool === 'crossline' ||
      activeTool === 'arrow_mark_up' ||
      activeTool === 'arrow_mark_down'
    ) {
      setSnapIndicator(null);
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: [pt],
        ...resolvedStyle,
        visible: true,
        locked: false,
      });
      return;
    }

    if (activeTool === 'long_position' || activeTool === 'short_position') {
      const pAbove = mainSeries.coordinateToPrice(Math.max(4, xy.y - 45));
      const pBelow = mainSeries.coordinateToPrice(Math.min(height - 4, xy.y + 45));
      const pxRisk =
        pAbove !== null && pBelow !== null ? Math.abs(Number(pAbove) - Number(pBelow)) / 2 : 0;
      const risk =
        pxRisk > 0 && Number.isFinite(pxRisk)
          ? pxRisk
          : Math.max(Math.abs(pt.price) * 0.01, 1e-6);
      const reward = risk * 2;
      const tpPrice =
        activeTool === 'long_position' ? pt.price + reward : Math.max(1e-8, pt.price - reward);
      const slPrice =
        activeTool === 'long_position' ? Math.max(1e-8, pt.price - risk) : pt.price + risk;
      const endTime = pt.time + 20 * stepSec;

      setSnapIndicator(null);
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: [pt, { time: endTime, price: tpPrice }, { time: pt.time, price: slPrice }],
        ...resolvedStyle,
        visible: true,
        locked: false,
      });
      return;
    }

    if (activeTool === 'text') {
      const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setSnapIndicator(null);
      addDrawing({
        id,
        symbol,
        tool: 'text',
        points: [pt],
        ...resolvedStyle,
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
      primitiveRef.current?.setDraft(
        buildDraftObject(activeTool, symbol, nextDraftPts, pt, drawingToolDefaults)
      );
    } else {
      let finalPts = [...draftPointsRef.current, pt];
      if (activeTool === 'double_curve' && finalPts.length === 2) {
        const p1XY = pointToXY(finalPts[0], chart, mainSeries, candlesRef.current, stepSec);
        const p2XY = pointToXY(finalPts[1], chart, mainSeries, candlesRef.current, stepSec);
        if (p1XY && p2XY) {
          const [cp1XY, cp2XY] = getDefaultDoubleCurveControlXY(p1XY, p2XY);
          const cp1 = xyToPoint(cp1XY.x, cp1XY.y, chart, mainSeries, candlesRef.current, stepSec, false);
          const cp2 = xyToPoint(cp2XY.x, cp2XY.y, chart, mainSeries, candlesRef.current, stepSec, false);
          if (cp1 && cp2) {
            finalPts = [finalPts[0], finalPts[1], cp1, cp2];
          }
        }
      }
      draftPointsRef.current = [];
      hoverPointRef.current = null;
      setSnapIndicator(null);
      primitiveRef.current?.setDraft(null);
      addDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        tool: activeTool,
        points: finalPts,
        ...resolvedStyle,
        visible: true,
        locked: false,
      });
    }
  };

  const handleDrawMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!chart || !mainSeries || activeTool === 'cursor') return;
    const xy = getDrawLayerXY(e);
    if (!xy) return;
    lastDrawXYRef.current = xy;
    shiftPressedRef.current = e.shiftKey;
    updateDrawHover(xy.x, xy.y, e.shiftKey);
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
          onMouseDown={handleDrawMouseDown}
          onClick={handleDrawClick}
          onDoubleClick={(e) => {
            if (isMultiPointTool(activeTool) && draftPointsRef.current.length >= 2) {
              e.preventDefault();
              e.stopPropagation();
              commitMultiPointDraft(false);
            }
          }}
          onMouseMove={handleDrawMouseMove}
          onMouseLeave={() => {
            lastDrawXYRef.current = null;
            setSnapIndicator(null);
            setDrawingCursor(null);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (isMultiPointTool(activeTool) && draftPointsRef.current.length >= 2) {
              commitMultiPointDraft(false);
              return;
            }
            cancelDrawingTool();
          }}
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

      {/* Right-click Context Menu for Long / Short Position */}
      {posContextMenu && (() => {
        const ctxDrawing = symbolDrawings.find((d) => d.id === posContextMenu.drawingId);
        if (!ctxDrawing || !isPositionTool(ctxDrawing.tool)) return null;
        const isLongPos = ctxDrawing.tool === 'long_position';
        const sideLabel = isLongPos ? 'LONG' : 'SHORT';
        const sideColor = isLongPos ? 'var(--tv-up)' : 'var(--tv-down)';
        return (
          <div
            className="pointer-events-auto fixed z-50 w-[216px] rounded-lg py-1 text-[12.5px]"
            style={{
              left: `${posContextMenu.x}px`,
              top: `${posContextMenu.y}px`,
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
              color: 'var(--tv-text-primary)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            data-testid="position-context-menu"
          >
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-medium hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setPosContextMenu(null);
                void executePositionDrawingOrder(ctxDrawing, 'limit');
              }}
            >
              <Send size={13} style={{ color: sideColor }} />
              <span>
                Send Limit <strong style={{ color: sideColor }}>{sideLabel}</strong>
              </span>
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-medium hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setPosContextMenu(null);
                void executePositionDrawingOrder(ctxDrawing, 'market');
              }}
            >
              <Zap size={13} style={{ color: sideColor }} />
              <span>
                Send Market <strong style={{ color: sideColor }}>{sideLabel}</strong>
              </span>
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setPosContextMenu(null);
                setEditingDrawingId(ctxDrawing.id, 'order');
              }}
            >
              <Settings size={13} />
              <span>Order Settings...</span>
            </button>
            <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setPosContextMenu(null);
                cloneDrawing(ctxDrawing.id);
              }}
            >
              <Copy size={13} />
              <span>Clone</span>
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-down-bg)]"
              style={{ color: 'var(--tv-down)' }}
              onClick={() => {
                setPosContextMenu(null);
                deleteDrawing(ctxDrawing.id);
              }}
            >
              <Trash2 size={13} />
              <span>Remove</span>
            </button>
          </div>
        );
      })()}
    </div>
  );
};
