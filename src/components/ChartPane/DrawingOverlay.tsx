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
  getSlWorkingType,
  getTpWorkingType,
  setBinancePositionTpSl,
} from '../../services/binanceTrade';
import { resolveEffectiveBrokerForSymbol, setMt5PositionTpSl } from '../../services/mt5Trade';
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
  onTouchDrawingSelect?: () => void;
}

const TOOL_LABELS: Partial<Record<DrawingTool, string>> = {
  trendline: 'Trendline',
  ray: 'Ray',
  infoline: 'Info line',
  extended: 'Extended line',
  trendangle: 'Trend angle',
  hline: 'Horizontal line',
  hray: 'Horizontal ray',
  vline: 'Vertical line',
  crossline: 'Crossline',
  brush: 'Brush',
  highlighter: 'Highlighter',
  arrow_marker: 'Arrow marker',
  arrow: 'Arrow',
  arrow_mark_up: 'Arrow mark up',
  arrow_mark_down: 'Arrow mark down',
  rectangle: 'Rectangle',
  rotated_rectangle: 'Rotated rect',
  path: 'Path',
  circle: 'Circle',
  ellipse: 'Ellipse',
  polyline: 'Polyline',
  triangle: 'Triangle',
  arc: 'Arc',
  curve: 'Curve',
  double_curve: 'Double curve',
  xabcd_pattern: 'XABCD pattern',
  cypher_pattern: 'Cypher pattern',
  head_and_shoulders: 'Head and shoulders',
  abcd_pattern: 'ABCD pattern',
  triangle_pattern: 'Triangle pattern',
  three_drives_pattern: 'Three drives',
  elliott_impulse: 'Elliott 1-2-3-4-5',
  elliott_correction: 'Elliott A-B-C',
  elliott_triangle: 'Elliott A-B-C-D-E',
  elliott_double_combo: 'Elliott W-X-Y',
  elliott_triple_combo: 'Elliott W-X-Y-X-Z',
  cyclic_lines: 'Cyclic lines',
  time_cycles: 'Time cycles',
  sine_line: 'Sine line',
  fibonacci: 'Fib retracement',
  fib_extension: 'Fib extension',
  fib_channel: 'Fib channel',
  fib_timezone: 'Fib time zone',
  fib_speed_fan: 'Fib fan',
  fib_trend_time: 'Fib trend time',
  fib_circles: 'Fib circles',
  fib_spiral: 'Fib spiral',
  fib_arcs: 'Fib arcs',
  fib_wedge: 'Fib wedge',
  pitchfan: 'Pitchfan',
  gann_box: 'Gann box',
  gann_square_fixed: 'Gann sq. fixed',
  gann_square: 'Gann square',
  gann_fan: 'Gann fan',
  long_position: 'Long position',
  short_position: 'Short position',
  price_range: 'Price range',
  date_range: 'Date range',
  volume_profile: 'Volume profile',
  text: 'Text',
  measure: 'Measure',
};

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

export const DrawingOverlay = React.memo<DrawingOverlayProps>(({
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
  onTouchDrawingSelect,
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
  const PrimitiveCtor = DrawingsPrimitive;
  const hitTestDrawingsFn = hitTestDrawings;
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
  const activePointerIdRef = useRef<number | null>(null);
  const touchStartXYRef = useRef<{ x: number; y: number } | null>(null);
  const touchDraggedRef = useRef(false);
  const touchPlacedOnDownRef = useRef(false);
  const lastTouchTapRef = useRef<{ ts: number; x: number; y: number; drawingId: string } | null>(null);

  const [draftCount, setDraftCount] = useState(0);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [posContextMenu, setPosContextMenu] = useState<{
    drawingId: string;
    x: number;
    y: number;
  } | null>(null);

  const setDraftPoints = useCallback((pts: DrawingPoint[]) => {
    draftPointsRef.current = pts;
    setDraftCount(pts.length);
  }, []);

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
      setDraftPoints([]);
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
    [addDrawing, setSnapIndicator, setDraftPoints]
  );

  const cancelDrawingTool = useCallback(() => {
    freehandCleanupRef.current?.();
    freehandCleanupRef.current = null;
    activePointerIdRef.current = null;
    touchStartXYRef.current = null;
    touchDraggedRef.current = false;
    touchPlacedOnDownRef.current = false;
    setDraftPoints([]);
    hoverPointRef.current = null;
    lastDrawXYRef.current = null;
    setSnapIndicator(null);
    setDrawingCursor(null);
    primitiveRef.current?.setDraft(null);
    setActiveTool('cursor');
  }, [setSnapIndicator, setDrawingCursor, setActiveTool, setDraftPoints]);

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
    onTouchDrawingSelect,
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
    onTouchDrawingSelect,
  };

  const haSnapCacheRef = useRef<{
    raw: Candle[];
    len: number;
    lastTime: number;
    lastOpen: number;
    lastHigh: number;
    lastLow: number;
    lastClose: number;
    ha: Candle[];
  } | null>(null);

  const getSnapCandles = useCallback(() => {
    const raw = candlesRef.current;
    if (latestRef.current.chartStyle !== 'heikinAshi') return raw;
    const len = raw.length;
    if (len === 0) return raw;
    const last = raw[len - 1];
    const cached = haSnapCacheRef.current;
    if (
      cached &&
      cached.raw === raw &&
      cached.len === len &&
      cached.lastTime === last.time &&
      cached.lastOpen === last.open &&
      cached.lastHigh === last.high &&
      cached.lastLow === last.low &&
      cached.lastClose === last.close
    ) {
      return cached.ha;
    }
    const ha = calculateHeikinAshi(raw);
    haSnapCacheRef.current = {
      raw,
      len,
      lastTime: last.time,
      lastOpen: last.open,
      lastHigh: last.high,
      lastLow: last.low,
      lastClose: last.close,
      ha,
    };
    return ha;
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
        drawingCursorPointRef.current = null;
        magnetSnapPointRef.current = null;
        primitiveRef.current?.setDrawHoverState(null, null);
        return;
      }
      const snapPt = res.snapped ? res.point : null;
      drawingCursorPointRef.current = res.point;
      magnetSnapPointRef.current = snapPt;
      let nextDraft: DrawingObject | null | undefined;
      if (draftPointsRef.current.length > 0) {
        const cur = latestRef.current;
        hoverPointRef.current = res.point;
        nextDraft = buildDraftObject(
          cur.activeTool,
          cur.symbol,
          draftPointsRef.current,
          res.point,
          cur.drawingToolDefaults
        );
      }
      primitiveRef.current?.setDrawHoverState(res.point, snapPt, nextDraft);
    },
    [resolveDrawPoint]
  );

  // Attach/detach native Canvas2D primitive when mainSeries or PrimitiveCtor changes (ensures Vite HMR updates render immediately)
  useEffect(() => {
    if (!chart || !mainSeries) return;
    const primitive = new PrimitiveCtor();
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
  }, [chart, chartRef, mainSeries, candlesRef, PrimitiveCtor]);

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
    activePointerIdRef.current = null;
    touchStartXYRef.current = null;
    touchDraggedRef.current = false;
    touchPlacedOnDownRef.current = false;
    setDraftPoints([]);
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
  }, [activeTool, symbol, setSnapIndicator, setDrawingCursor, setDraftPoints, chart]);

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
        activePointerIdRef.current = null;
        setDraftPoints([]);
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
  }, [setSnapIndicator, setDrawingCursor, setDraftPoints, updateDrawHover, commitMultiPointDraft]);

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

    const getLocalXYFromClient = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const getLocalXY = (e: MouseEvent) => getLocalXYFromClient(e.clientX, e.clientY);

    const hitAlertBadgeAt = (
      x: number,
      y: number,
      paneSize: { width: number; height: number },
      extraRadius = 4
    ) => {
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
      return hitTestAlertBadges(x, y, badges, extraRadius);
    };

    const updateHoverAtClientXY = (clientX: number, clientY: number) => {
      const cur = latestRef.current;
      if (
        cur.activeTool !== 'cursor' ||
        cur.hideDrawings ||
        (cur.symbolDrawings.length === 0 && cur.symbolDrawingAlerts.length === 0)
      ) {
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
      const { x, y } = getLocalXYFromClient(clientX, clientY);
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

    const updateHoverFromMouse = (e: MouseEvent) => {
      updateHoverAtClientXY(e.clientX, e.clientY);
    };

    let hoverRafId: number | null = null;
    let pendingHoverClient: { x: number; y: number } | null = null;

    const onMouseMove = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (
        cur.activeTool !== 'cursor' ||
        cur.hideDrawings ||
        (cur.symbolDrawings.length === 0 && cur.symbolDrawingAlerts.length === 0)
      ) {
        if (hoverRafId !== null) {
          window.cancelAnimationFrame(hoverRafId);
          hoverRafId = null;
          pendingHoverClient = null;
        }
        primitiveRef.current?.setHoveredAlertId(null);
        primitiveRef.current?.setHoveredDrawingId(null);
        return;
      }
      pendingHoverClient = { x: e.clientX, y: e.clientY };
      if (hoverRafId !== null) return;
      hoverRafId = window.requestAnimationFrame(() => {
        hoverRafId = null;
        const pt = pendingHoverClient;
        pendingHoverClient = null;
        if (pt) updateHoverAtClientXY(pt.x, pt.y);
      });
    };

    const onMouseLeave = () => {
      if (hoverRafId !== null) {
        window.cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
        pendingHoverClient = null;
      }
      primitiveRef.current?.setHoveredAlertId(null);
      primitiveRef.current?.setHoveredDrawingId(null);
    };

    const beginDrawingDrag = (
      hit: NonNullable<ReturnType<typeof hitTestDrawings>>,
      x: number,
      y: number,
      mode: 'mouse' | 'touch',
      touchId?: number
    ) => {
      const cur = latestRef.current;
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

      let rectLeftIdx = 0;
      let rectRightIdx = 1;
      let rectTopIdx = 0;
      let rectBottomIdx = 1;
      if (drawingTool === 'rectangle' && originalPoints.length >= 2) {
        const c0 = pointToXY(originalPoints[0], chart, mainSeries, candlesRef.current, cur.stepSec);
        const c1 = pointToXY(originalPoints[1], chart, mainSeries, candlesRef.current, cur.stepSec);
        rectLeftIdx =
          c0 && c1
            ? c0.x <= c1.x
              ? 0
              : 1
            : originalPoints[0].time <= originalPoints[1].time
            ? 0
            : 1;
        rectRightIdx = rectLeftIdx === 0 ? 1 : 0;
        rectTopIdx =
          c0 && c1
            ? c0.y <= c1.y
              ? 0
              : 1
            : originalPoints[0].price >= originalPoints[1].price
            ? 0
            : 1;
        rectBottomIdx = rectTopIdx === 0 ? 1 : 0;
      }

      // Record undo history snapshot once before dragging
      updateDrawing(drawingId, {}, true);
      primitiveRef.current?.setDraggingDrawingId(drawingId);

      dragCleanupRef.current?.();

      let lastDragXY: { x: number; y: number } | null = null;
      let lastLinkedTpSlPrice: number | null = null;
      let pendingDragPoints: DrawingPoint[] | null = null;
      let dragRafId: number | null = null;

      const previewDragPoints = (nextPts: DrawingPoint[]) => {
        pendingDragPoints = nextPts;
        if (dragRafId !== null) return;
        dragRafId = window.requestAnimationFrame(() => {
          dragRafId = null;
          if (pendingDragPoints) {
            primitiveRef.current?.setDragPreview(drawingId, pendingDragPoints);
          }
        });
      };

      const commitPendingDrag = () => {
        if (dragRafId !== null) {
          window.cancelAnimationFrame(dragRafId);
          dragRafId = null;
        }
        primitiveRef.current?.setDragPreview(null, null);
        if (pendingDragPoints) {
          const finalPts = pendingDragPoints;
          pendingDragPoints = null;
          updateDrawing(drawingId, { points: finalPts }, false);
        }
      };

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
            previewDragPoints(nextPts);
            return;
          }
        }

        const snapCandles = getSnapCandles();
        const isRectTimeEdge =
          drawingTool === 'rectangle' && (handleIdx === 5 || handleIdx === 7);
        const res = xyToPointWithSnap(
          mxy.x,
          mxy.y,
          chart,
          mainSeries,
          snapCandles,
          latest.stepSec,
          isRectTimeEdge ? false : latest.magnetMode,
          latest.magnetStrength
        );
        if (!res) return;
        const pt = res.point;
        setSnapIndicator(res.snapped ? pt : null);

        if (
          drawingTool === 'rectangle' &&
          typeof handleIdx === 'number' &&
          originalPoints.length >= 2
        ) {
          const nextPts = originalPoints.map((p) => ({ ...p }));
          if (handleIdx === 0) {
            nextPts[rectLeftIdx].time = pt.time;
            nextPts[rectTopIdx].price = pt.price;
          } else if (handleIdx === 1) {
            nextPts[rectRightIdx].time = pt.time;
            nextPts[rectTopIdx].price = pt.price;
          } else if (handleIdx === 2) {
            nextPts[rectRightIdx].time = pt.time;
            nextPts[rectBottomIdx].price = pt.price;
          } else if (handleIdx === 3) {
            nextPts[rectLeftIdx].time = pt.time;
            nextPts[rectBottomIdx].price = pt.price;
          } else if (handleIdx === 4) {
            nextPts[rectTopIdx].price = pt.price;
          } else if (handleIdx === 5) {
            nextPts[rectRightIdx].time = pt.time;
          } else if (handleIdx === 6) {
            nextPts[rectBottomIdx].price = pt.price;
          } else if (handleIdx === 7) {
            nextPts[rectLeftIdx].time = pt.time;
          }
          previewDragPoints(nextPts);
          return;
        }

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
            if (linkedPositionId) {
              const liveP =
                useTradeStore.getState().tickers[latest.symbol]?.price ||
                candlesRef.current[candlesRef.current.length - 1]?.close ||
                originalPoints[0].price;
              const slRefPrice = liveP > 0 ? liveP : originalPoints[0].price;
              const rawSl = isLong
                ? Math.min(slRefPrice - minGap, pt.price)
                : Math.max(slRefPrice + minGap, pt.price);
              const prec = getPricePrecision(rawSl, latest.symbol);
              const rounded = Number(rawSl.toFixed(prec));
              const nextSl = isLong
                ? Math.min(slRefPrice - minGap, rounded)
                : Math.max(slRefPrice + minGap, rounded);
              nextPts[0] = { ...originalPoints[0] };
              nextPts[1] = { time: originalPoints[1].time, price: originalPoints[1].price };
              nextPts[2] = { time: originalPoints[0].time, price: nextSl };
              lastLinkedTpSlPrice = nextSl;
            } else {
              const rawSl = isLong
                ? Math.min(originalPoints[0].price - minGap, pt.price)
                : Math.max(originalPoints[0].price + minGap, pt.price);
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
          previewDragPoints(nextPts);
        } else if (typeof handleIdx === 'number') {
          const nextPts = originalPoints.map((p) => ({ ...p }));
          nextPts[handleIdx] = pt;
          previewDragPoints(nextPts);
        }
      };

      const applyMoveAt = (mxy: { x: number; y: number }, shiftKey: boolean) => {
        shiftPressedRef.current = shiftKey;
        const latest = latestRef.current;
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
                previewDragPoints([res.point]);
              } else {
                const dt = res.point.time - startPoint.time;
                previewDragPoints([{ time: originalPoints[0].time + dt, price: res.point.price }]);
              }
            } else {
              const dt = res.point.time - startPoint.time;
              const dp = res.point.price - startPoint.price;
              previewDragPoints(
                originalPoints.map((p) => ({
                  time: p.time + dt,
                  price: p.price + dp,
                }))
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
          previewDragPoints(
            originalPoints.map((p) => ({
              time: p.time + dt,
              price: p.price + dp,
            }))
          );
          return;
        }

        lastDragXY = mxy;
        applyHandleDrag(mxy, shiftKey);
      };

      const commitLinkedTpSl = () => {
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
          if (!linkedPositionId.startsWith('binance:') && !linkedPositionId.startsWith('mt5:')) {
            st.updatePositionTpSl(
              linkedPositionId,
              kind === 'tp'
                ? { takeProfit: committedPrice }
                : { stopLoss: committedPrice, breakevenOnSl: st.positionOrderSettings.breakevenOnSl }
            );
          } else if (linkedPositionId.startsWith('mt5:') && st.isAdminSession) {
            const ticket = Number(linkedPositionId.slice(4));
            if (Number.isFinite(ticket) && ticket > 0) {
              const mt5Pos = st.mt5Account?.positions.find((p) => p.ticket === ticket);
              void setMt5PositionTpSl({
                ticket,
                kind,
                price: committedPrice,
              })
                .then(() => {
                  st.pushNotification(
                    `MT5 ${kind.toUpperCase()} updated · ${mt5Pos?.symbol ?? `#${ticket}`}`,
                    `${committedPrice}`,
                    'order'
                  );
                  void st.refreshMt5Account({ force: true });
                })
                .catch((err) => {
                  st.pushNotification(
                    `Failed to update MT5 ${kind.toUpperCase()}`,
                    err instanceof Error ? err.message : 'Request failed',
                    'info'
                  );
                });
            }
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
                entryPrice: kind === 'sl' ? bnPos.entryPrice : undefined,
                breakevenOnSl: kind === 'sl' ? st.positionOrderSettings.breakevenOnSl : undefined,
                workingType:
                  kind === 'tp'
                    ? getTpWorkingType(st.positionOrderSettings)
                    : getSlWorkingType(st.positionOrderSettings),
              })
                .then((res) => {
                  const detail =
                    res?.orderMode === 'breakeven_stop_limit' && res.breakevenPrice
                      ? `${committedPrice} → BE ${res.breakevenPrice}`
                      : `${committedPrice}`;
                  st.pushNotification(
                    `Binance ${res?.orderMode === 'breakeven_stop_limit' ? 'SL→BE' : kind.toUpperCase()} updated · ${bnPos.symbol}`,
                    detail,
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

      if (handleIdx !== 'body') {
        refreshDragRef.current = (shiftKey) => {
          if (lastDragXY) applyHandleDrag(lastDragXY, shiftKey);
        };
      }

      if (mode === 'mouse') {
        const onWindowMove = (ev: MouseEvent) => {
          applyMoveAt(getLocalXY(ev), ev.shiftKey);
        };
        const onWindowUp = (ev?: MouseEvent) => {
          refreshDragRef.current = null;
          setSnapIndicator(null);
          primitiveRef.current?.setDraggingDrawingId(null);
          commitPendingDrag();
          if (ev) updateHoverFromMouse(ev);
          window.removeEventListener('mousemove', onWindowMove);
          window.removeEventListener('mouseup', onWindowUp);
          dragCleanupRef.current = null;
          commitLinkedTpSl();
        };
        window.addEventListener('mousemove', onWindowMove);
        window.addEventListener('mouseup', onWindowUp);
        dragCleanupRef.current = onWindowUp;
      } else {
        const onTouchMove = (ev: TouchEvent) => {
          const touch = Array.from(ev.touches).find((t) => t.identifier === touchId) ?? ev.touches[0];
          if (!touch) return;
          ev.preventDefault();
          applyMoveAt(getLocalXYFromClient(touch.clientX, touch.clientY), false);
        };
        const onTouchEnd = () => {
          refreshDragRef.current = null;
          setSnapIndicator(null);
          primitiveRef.current?.setDraggingDrawingId(null);
          commitPendingDrag();
          window.removeEventListener('touchmove', onTouchMove);
          window.removeEventListener('touchend', onTouchEnd);
          window.removeEventListener('touchcancel', onTouchEnd);
          dragCleanupRef.current = null;
          commitLinkedTpSl();
        };
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        window.addEventListener('touchcancel', onTouchEnd);
        dragCleanupRef.current = onTouchEnd;
      }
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
      beginDrawingDrag(hit, x, y, 'mouse');
    };

    const onTouchStartCapture = (e: TouchEvent) => {
      const cur = latestRef.current;
      if (e.touches.length !== 1 || cur.activeTool !== 'cursor' || cur.hideDrawings) return;
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) return;

      const touch = e.touches[0];
      const { x, y } = getLocalXYFromClient(touch.clientX, touch.clientY);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) return;

      const hitBadge = hitAlertBadgeAt(x, y, paneSize, 12);
      if (hitBadge) {
        e.stopPropagation();
        e.preventDefault();
        cur.onTouchDrawingSelect?.();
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
        hitRadius: 18,
        handleRadius: 22,
      });
      if (!hit) return;

      e.stopPropagation();
      e.preventDefault();
      cur.onTouchDrawingSelect?.();
      cur.onActivatePane();
      setSelectedDrawingId(hit.drawing.id);

      // Detect double-tap to open inline text editor or drawing settings modal
      const now = Date.now();
      const prevTap = lastTouchTapRef.current;
      if (
        prevTap &&
        prevTap.drawingId === hit.drawing.id &&
        now - prevTap.ts < 320 &&
        Math.hypot(x - prevTap.x, y - prevTap.y) < 26
      ) {
        lastTouchTapRef.current = null;
        if (hit.drawing.tool === 'text') {
          setEditingTextId(hit.drawing.id);
        } else {
          setEditingDrawingId(hit.drawing.id);
        }
        return;
      }
      lastTouchTapRef.current = { ts: now, x, y, drawingId: hit.drawing.id };

      beginDrawingDrag(hit, x, y, 'touch', touch.identifier);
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
    container.addEventListener('touchstart', onTouchStartCapture, { capture: true, passive: false });
    container.addEventListener('dblclick', onDblClickCapture, { capture: true });
    container.addEventListener('contextmenu', onContextMenuCapture, { capture: true });
    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('mouseleave', onMouseLeave);

    return () => {
      if (hoverRafId !== null) {
        window.cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
        pendingHoverClient = null;
      }
      container.removeEventListener('mousedown', onMouseDownCapture, { capture: true });
      container.removeEventListener('touchstart', onTouchStartCapture, { capture: true });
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
    hitTestDrawingsFn,
    setSelectedDrawingId,
    setEditingDrawingId,
    openEditAlertModal,
    updateDrawing,
    getSnapCandles,
    setSnapIndicator,
    cancelDrawingTool,
    commitMultiPointDraft,
  ]);

  const getDrawLayerXY = useCallback((clientX: number, clientY: number) => {
    const rect = drawLayerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: clientX - rect.left, y: clientY - rect.top };
  }, []);

  const placePointAt = useCallback(
    (xy: { x: number; y: number }, shiftKey: boolean) => {
      if (!chart || !mainSeries || width <= 0 || height <= 0 || activeTool === 'cursor') return;
      if (isFreehandTool(activeTool)) return;

      shiftPressedRef.current = shiftKey;
      const snapRes = resolveDrawPoint(xy.x, xy.y, shiftKey);
      if (!snapRes) return;
      const pt = snapRes.point;

      if (isMultiPointTool(activeTool)) {
        const curPts = draftPointsRef.current;
        if (activeTool === 'polyline' && curPts.length >= 3) {
          const firstXY = pointToXY(curPts[0], chart, mainSeries, candlesRef.current, stepSec);
          if (firstXY && Math.hypot(xy.x - firstXY.x, xy.y - firstXY.y) <= 14) {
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
        setDraftPoints(nextDraftPts);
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
        setDraftPoints(nextDraftPts);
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
        setDraftPoints([]);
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
    },
    [
      chart,
      mainSeries,
      width,
      height,
      activeTool,
      resolveDrawPoint,
      candlesRef,
      stepSec,
      commitMultiPointDraft,
      symbol,
      drawingToolDefaults,
      setDraftPoints,
      setSnapIndicator,
      addDrawing,
    ]
  );

  const handleDrawPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!chart || !mainSeries || width <= 0 || height <= 0 || activeTool === 'cursor') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Ignore secondary touches during multi-touch gestures
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      return;
    }

    const rect = drawLayerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xy = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (isFreehandTool(activeTool)) {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const startPt = xyToPoint(
        xy.x,
        xy.y,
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
      let lastRecXY = xy;
      activePointerIdRef.current = e.pointerId;
      setDraftPoints([startPt]);
      hoverPointRef.current = null;
      setSnapIndicator(null);

      let freehandDraftRafId: number | null = null;
      const cleanup = () => {
        if (freehandDraftRafId !== null) {
          window.cancelAnimationFrame(freehandDraftRafId);
          freehandDraftRafId = null;
        }
        activePointerIdRef.current = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        freehandCleanupRef.current = null;
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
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
        draftPointsRef.current.push(pt);
        if (freehandDraftRafId !== null) return;
        freehandDraftRafId = window.requestAnimationFrame(() => {
          freehandDraftRafId = null;
          const cur = latestRef.current;
          primitiveRef.current?.setDraft(
            buildDraftObject(tool, cur.symbol, draftPointsRef.current, null, cur.drawingToolDefaults)
          );
        });
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        const pts = draftPointsRef.current.slice();
        const cur = latestRef.current;
        setDraftPoints([]);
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
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      return;
    }

    // Touch / Pen drawing: support BOTH tap-to-place and press-drag-release
    if (e.pointerType !== 'mouse') {
      e.preventDefault();
      e.stopPropagation();
      activePointerIdRef.current = e.pointerId;
      touchStartXYRef.current = xy;
      touchDraggedRef.current = false;
      touchPlacedOnDownRef.current = false;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      lastDrawXYRef.current = xy;
      updateDrawHover(xy.x, xy.y, false);

      // Single-point tools & multi-point tools place on tap; for 2/3-point tools, anchor first point on down so drag works immediately
      const isSinglePoint =
        activeTool === 'hline' ||
        activeTool === 'hray' ||
        activeTool === 'vline' ||
        activeTool === 'crossline' ||
        activeTool === 'arrow_mark_up' ||
        activeTool === 'arrow_mark_down' ||
        activeTool === 'long_position' ||
        activeTool === 'short_position' ||
        activeTool === 'text';

      if (
        !isSinglePoint &&
        !isMultiPointTool(activeTool) &&
        getRequiredPointCount(activeTool) <= 3 &&
        draftPointsRef.current.length === 0
      ) {
        placePointAt(xy, false);
        touchPlacedOnDownRef.current = true;
      }
    }
  };

  const handleDrawPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!chart || !mainSeries || activeTool === 'cursor') return;
    const xy = getDrawLayerXY(e.clientX, e.clientY);
    if (!xy) return;
    if (e.pointerType !== 'mouse') {
      if (activePointerIdRef.current !== e.pointerId) return;
      if (touchStartXYRef.current && Math.hypot(xy.x - touchStartXYRef.current.x, xy.y - touchStartXYRef.current.y) > 12) {
        touchDraggedRef.current = true;
      }
    }
    lastDrawXYRef.current = xy;
    shiftPressedRef.current = e.shiftKey;
    updateDrawHover(xy.x, xy.y, e.shiftKey);
  };

  const handleDrawPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || isFreehandTool(activeTool)) return;
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const xy = getDrawLayerXY(e.clientX, e.clientY);
    const wasDrag = touchDraggedRef.current;
    const placedFirst = touchPlacedOnDownRef.current;
    touchStartXYRef.current = null;
    touchDraggedRef.current = false;
    touchPlacedOnDownRef.current = false;
    if (!xy) return;

    if (wasDrag) {
      // Commits 2nd (or next) point when dragging from the first anchor
      placePointAt(xy, false);
    } else if (!placedFirst) {
      // Clean tap: place single-point, multi-point, or subsequent point
      placePointAt(xy, false);
    }
  };

  const handleDrawPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current === e.pointerId) {
      activePointerIdRef.current = null;
      touchStartXYRef.current = null;
      touchDraggedRef.current = false;
      touchPlacedOnDownRef.current = false;
    }
  };

  const handleDrawClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Skip synthetic click events from touch interactions (already handled by pointer events)
    const nativePointerType = (e.nativeEvent as PointerEvent)?.pointerType;
    if (nativePointerType && nativePointerType !== 'mouse') return;
    const isTouchOnly =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches &&
      !nativePointerType;
    if (isTouchOnly) return;
    const xy = getDrawLayerXY(e.clientX, e.clientY);
    if (!xy) return;
    placePointAt(xy, e.shiftKey);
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
          style={{ width, height, touchAction: 'none' }}
          onPointerDown={handleDrawPointerDown}
          onPointerMove={handleDrawPointerMove}
          onPointerUp={handleDrawPointerUp}
          onPointerCancel={handleDrawPointerCancel}
          onClick={handleDrawClick}
          onDoubleClick={(e) => {
            if (isMultiPointTool(activeTool) && draftPointsRef.current.length >= 2) {
              e.preventDefault();
              e.stopPropagation();
              commitMultiPointDraft(false);
            }
          }}
          onPointerLeave={() => {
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

      {/* Mobile Drawing Mode HUD Banner */}
      {activeTool !== 'cursor' && (() => {
        const label = TOOL_LABELS[activeTool] ?? activeTool;
        const isMulti = isMultiPointTool(activeTool);
        const isFree = isFreehandTool(activeTool);
        const req = getRequiredPointCount(activeTool);
        const hint = isFree
          ? 'Kéo tay để vẽ'
          : isMulti
          ? draftCount > 0
            ? `${draftCount} điểm · Chạm tiếp`
            : 'Chạm từng điểm'
          : req <= 1
          ? 'Chạm để đặt'
          : draftCount === 0
          ? `Chạm điểm 1/${req}`
          : `Chạm điểm ${Math.min(draftCount + 1, req)}/${req}`;

        return (
          <div
            className="pointer-events-auto absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1.5 text-[12px] md:hidden"
            style={{
              backgroundColor: 'rgba(20, 24, 33, 0.92)',
              border: '1px solid var(--tv-accent)',
              boxShadow: '0 4px 16px rgba(0,0,0,0.45)',
              color: '#ffffff',
              maxWidth: 'calc(100% - 20px)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            data-testid="mobile-drawing-hud"
          >
            <span className="truncate font-semibold">{label}</span>
            <span className="shrink-0 text-[11px] text-white/75">{hint}</span>
            {isMulti && draftCount >= 2 && (
              <button
                type="button"
                className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
                style={{ backgroundColor: 'var(--tv-up)' }}
                onClick={() => commitMultiPointDraft(false)}
              >
                Xong
              </button>
            )}
            <button
              type="button"
              className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: 'rgba(255,255,255,0.16)', color: '#ffffff' }}
              onClick={cancelDrawingTool}
            >
              Hủy
            </button>
          </div>
        );
      })()}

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
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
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
        const stSnap = useTradeStore.getState();
        const effBroker = resolveEffectiveBrokerForSymbol({
          symbol: ctxDrawing.symbol,
          preferredBroker: stSnap.positionOrderSettings.broker,
          isAdmin: stSnap.isAdminSession,
          mt5TradingEnabled: stSnap.mt5TradingEnabled,
        });
        const brokerBadge =
          effBroker === 'mt5'
            ? stSnap.mt5Account?.tradeMode === 'real'
              ? 'MT5 LIVE'
              : 'MT5 DEMO'
            : effBroker === 'binance'
            ? 'Binance'
            : 'Paper';
        return (
          <div
            className="pointer-events-auto fixed z-50 w-[236px] rounded-lg py-1 text-[12.5px]"
            style={{
              left: `${posContextMenu.x}px`,
              top: `${posContextMenu.y}px`,
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
              color: 'var(--tv-text-primary)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            data-testid="position-context-menu"
          >
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left font-medium hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setPosContextMenu(null);
                void executePositionDrawingOrder(ctxDrawing, 'limit');
              }}
            >
              <span className="flex items-center gap-2">
                <Send size={13} style={{ color: sideColor }} />
                <span>
                  Send Limit <strong style={{ color: sideColor }}>{sideLabel}</strong>
                </span>
              </span>
              <span
                className="rounded px-1.5 py-[1px] text-[9px] font-semibold uppercase"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-secondary)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                {brokerBadge}
              </span>
            </button>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left font-medium hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setPosContextMenu(null);
                void executePositionDrawingOrder(ctxDrawing, 'market');
              }}
            >
              <span className="flex items-center gap-2">
                <Zap size={13} style={{ color: sideColor }} />
                <span>
                  Send Market <strong style={{ color: sideColor }}>{sideLabel}</strong>
                </span>
              </span>
              <span
                className="rounded px-1.5 py-[1px] text-[9px] font-semibold uppercase"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-secondary)',
                  border: '1px solid var(--tv-border)',
                }}
              >
                {brokerBadge}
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
});
