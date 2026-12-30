import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, GripVertical } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import type { FavoriteDrawingTool } from '../../types/trading';
import { useIsMobile } from '../../utils/useIsMobile';
import {
  AbcdPatternIcon,
  ArcIcon,
  ArrowMarkDownIcon,
  ArrowMarkerIcon,
  ArrowMarkUpIcon,
  ArrowToolIcon,
  BrushIcon,
  CircleIcon,
  CrossLineIcon,
  CurveIcon,
  CyclicLinesIcon,
  CypherPatternIcon,
  DateRangeIcon,
  DoubleCurveIcon,
  ElliottCorrectionIcon,
  ElliottDoubleComboIcon,
  ElliottImpulseIcon,
  ElliottTriangleIcon,
  ElliottTripleComboIcon,
  EllipseIcon,
  ExtendedLineIcon,
  FibArcsIcon,
  FibChannelIcon,
  FibCirclesIcon,
  FibExtensionIcon,
  FibRetracementIcon,
  FibSpeedFanIcon,
  FibSpiralIcon,
  FibTimeZoneIcon,
  FibTrendTimeIcon,
  FibWedgeIcon,
  GannBoxIcon,
  GannFanIcon,
  GannSquareFixedIcon,
  GannSquareIcon,
  HeadAndShouldersIcon,
  HighlighterIcon,
  HorizontalLineIcon,
  HorizontalRayIcon,
  InfoLineIcon,
  LongPositionIcon,
  MeasureIcon,
  PathIcon,
  PitchfanIcon,
  PolylineIcon,
  PriceRangeIcon,
  RayIcon,
  RectangleIcon,
  RotatedRectangleIcon,
  ShortPositionIcon,
  SineLineIcon,
  TextToolIcon,
  ThreeDrivesPatternIcon,
  TimeCyclesIcon,
  TrendAngleIcon,
  TrendLineIcon,
  TriangleIcon,
  TrianglePatternIcon,
  VerticalLineIcon,
  VolumeProfileIcon,
  XabcdPatternIcon,
} from '../icons/TvIcons';

const TOOL_META: Record<FavoriteDrawingTool, { label: string; icon: React.ReactNode }> = {
  trendline: { label: 'Trendline (Alt + T)', icon: <TrendLineIcon size={28} /> },
  ray: { label: 'Ray', icon: <RayIcon size={28} /> },
  infoline: { label: 'Info line', icon: <InfoLineIcon size={28} /> },
  extended: { label: 'Extended line', icon: <ExtendedLineIcon size={28} /> },
  trendangle: { label: 'Trend angle', icon: <TrendAngleIcon size={28} /> },
  hline: { label: 'Horizontal line (Alt + H)', icon: <HorizontalLineIcon size={28} /> },
  hray: { label: 'Horizontal ray (Alt + J)', icon: <HorizontalRayIcon size={28} /> },
  vline: { label: 'Vertical line (Alt + V)', icon: <VerticalLineIcon size={28} /> },
  crossline: { label: 'Crossline (Alt + C)', icon: <CrossLineIcon size={28} /> },
  brush: { label: 'Brush', icon: <BrushIcon size={28} /> },
  highlighter: { label: 'Highlighter', icon: <HighlighterIcon size={28} /> },
  arrow_marker: { label: 'Arrow marker', icon: <ArrowMarkerIcon size={28} /> },
  arrow: { label: 'Arrow', icon: <ArrowToolIcon size={28} /> },
  arrow_mark_up: { label: 'Arrow mark up', icon: <ArrowMarkUpIcon size={28} /> },
  arrow_mark_down: { label: 'Arrow mark down', icon: <ArrowMarkDownIcon size={28} /> },
  rectangle: { label: 'Rectangle (Alt + Shift + R)', icon: <RectangleIcon size={28} /> },
  rotated_rectangle: { label: 'Rotated rectangle', icon: <RotatedRectangleIcon size={28} /> },
  path: { label: 'Path', icon: <PathIcon size={28} /> },
  circle: { label: 'Circle', icon: <CircleIcon size={28} /> },
  ellipse: { label: 'Ellipse', icon: <EllipseIcon size={28} /> },
  polyline: { label: 'Polyline', icon: <PolylineIcon size={28} /> },
  triangle: { label: 'Triangle', icon: <TriangleIcon size={28} /> },
  arc: { label: 'Arc', icon: <ArcIcon size={28} /> },
  curve: { label: 'Curve', icon: <CurveIcon size={28} /> },
  double_curve: { label: 'Double curve', icon: <DoubleCurveIcon size={28} /> },
  xabcd_pattern: { label: 'XABCD pattern', icon: <XabcdPatternIcon size={28} /> },
  cypher_pattern: { label: 'Cypher pattern', icon: <CypherPatternIcon size={28} /> },
  head_and_shoulders: { label: 'Head and shoulders', icon: <HeadAndShouldersIcon size={28} /> },
  abcd_pattern: { label: 'ABCD pattern', icon: <AbcdPatternIcon size={28} /> },
  triangle_pattern: { label: 'Triangle pattern', icon: <TrianglePatternIcon size={28} /> },
  three_drives_pattern: { label: 'Three drives pattern', icon: <ThreeDrivesPatternIcon size={28} /> },
  elliott_impulse: { label: 'Elliott impulse wave (1·2·3·4·5)', icon: <ElliottImpulseIcon size={28} /> },
  elliott_correction: { label: 'Elliott correction wave (A·B·C)', icon: <ElliottCorrectionIcon size={28} /> },
  elliott_triangle: { label: 'Elliott triangle wave (A·B·C·D·E)', icon: <ElliottTriangleIcon size={28} /> },
  elliott_double_combo: { label: 'Elliott double combo wave (W·X·Y)', icon: <ElliottDoubleComboIcon size={28} /> },
  elliott_triple_combo: { label: 'Elliott triple combo wave (W·X·Y·X·Z)', icon: <ElliottTripleComboIcon size={28} /> },
  cyclic_lines: { label: 'Cyclic lines', icon: <CyclicLinesIcon size={28} /> },
  time_cycles: { label: 'Time cycles', icon: <TimeCyclesIcon size={28} /> },
  sine_line: { label: 'Sine line', icon: <SineLineIcon size={28} /> },
  fibonacci: { label: 'Fib retracement (Alt + F)', icon: <FibRetracementIcon size={28} /> },
  fib_extension: { label: 'Trend-based fib extension', icon: <FibExtensionIcon size={28} /> },
  fib_channel: { label: 'Fib channel', icon: <FibChannelIcon size={28} /> },
  fib_timezone: { label: 'Fib time zone', icon: <FibTimeZoneIcon size={28} /> },
  fib_speed_fan: { label: 'Fib speed resistance fan', icon: <FibSpeedFanIcon size={28} /> },
  fib_trend_time: { label: 'Trend-based fib time', icon: <FibTrendTimeIcon size={28} /> },
  fib_circles: { label: 'Fib circles', icon: <FibCirclesIcon size={28} /> },
  fib_spiral: { label: 'Fib spiral', icon: <FibSpiralIcon size={28} /> },
  fib_arcs: { label: 'Fib speed resistance arcs', icon: <FibArcsIcon size={28} /> },
  fib_wedge: { label: 'Fib wedge', icon: <FibWedgeIcon size={28} /> },
  pitchfan: { label: 'Pitchfan', icon: <PitchfanIcon size={28} /> },
  gann_box: { label: 'Gann box', icon: <GannBoxIcon size={28} /> },
  gann_square_fixed: { label: 'Gann square fixed', icon: <GannSquareFixedIcon size={28} /> },
  gann_square: { label: 'Gann square', icon: <GannSquareIcon size={28} /> },
  gann_fan: { label: 'Gann fan', icon: <GannFanIcon size={28} /> },
  long_position: { label: 'Long position', icon: <LongPositionIcon size={28} /> },
  short_position: { label: 'Short position', icon: <ShortPositionIcon size={28} /> },
  price_range: { label: 'Price range', icon: <PriceRangeIcon size={28} /> },
  date_range: { label: 'Date range', icon: <DateRangeIcon size={28} /> },
  volume_profile: { label: 'Fixed range volume profile', icon: <VolumeProfileIcon size={28} /> },
  text: { label: 'Text', icon: <TextToolIcon size={28} /> },
  measure: { label: 'Measure', icon: <MeasureIcon size={28} /> },
};

const MOBILE_FAV_POS_KEY = 'tradeview-mobile-fav-pos-v1';

interface FavoritesToolbarProps {
  hiddenOnMobile?: boolean;
}

export const FavoritesToolbar: React.FC<FavoritesToolbarProps> = ({ hiddenOnMobile = false }) => {
  const isMobile = useIsMobile();
  const {
    favoriteTools,
    showFavoritesToolbar,
    favoritesToolbarPos,
    setFavoritesToolbarPos,
    activeTool,
    setActiveTool,
  } = useTradeStore(
    useShallow((s) => ({
      favoriteTools: s.favoriteTools,
      showFavoritesToolbar: s.showFavoritesToolbar,
      favoritesToolbarPos: s.favoritesToolbarPos,
      setFavoritesToolbarPos: s.setFavoritesToolbarPos,
      activeTool: s.activeTool,
      setActiveTool: s.setActiveTool,
    }))
  );

  const [dragging, setDragging] = useState(false);
  const [mobilePos, setMobilePos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem(MOBILE_FAV_POS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore
    }
    return { x: 8, y: 120 };
  });
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMobile) return;
    try {
      localStorage.setItem(MOBILE_FAV_POS_KEY, JSON.stringify(mobilePos));
    } catch {
      // ignore
    }
  }, [isMobile, mobilePos]);

  if (!showFavoritesToolbar || favoriteTools.length === 0) return null;
  if (isMobile && hiddenOnMobile) return null;

  const startDrag = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = isMobile ? mobilePos.x : favoritesToolbarPos.x;
    const originY = isMobile ? mobilePos.y : favoritesToolbarPos.y;
    const rect = barRef.current?.getBoundingClientRect();
    const w = rect?.width ?? (isMobile ? 38 : 160);
    const h = rect?.height ?? (isMobile ? 160 : 38);
    const pid = e.pointerId;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      const maxX = Math.max(4, window.innerWidth - w - 4);
      const maxY = Math.max(8, window.innerHeight - h - (isMobile ? 104 : 8));
      const nextX = Math.max(4, Math.min(maxX, originX + (ev.clientX - startX)));
      const nextY = Math.max(8, Math.min(maxY, originY + (ev.clientY - startY)));
      if (isMobile) {
        setMobilePos({ x: nextX, y: nextY });
      } else {
        setFavoritesToolbarPos({ x: nextX, y: nextY });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  if (isMobile) {
    const clampedX = Math.max(
      4,
      Math.min(typeof window !== 'undefined' ? window.innerWidth - 44 : 320, mobilePos.x)
    );
    const clampedY = Math.max(
      56,
      Math.min(typeof window !== 'undefined' ? window.innerHeight - 160 : 500, mobilePos.y)
    );

    return (
      <div
        ref={barRef}
        className="fixed z-20 flex w-[38px] max-h-[calc(100dvh-210px)] flex-col items-center gap-0.5 rounded-[8px] py-1"
        style={{
          left: `${clampedX}px`,
          top: `${clampedY}px`,
          backgroundColor: 'rgba(22, 24, 30, 0.92)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)',
          backdropFilter: 'blur(8px)',
        }}
        data-testid="favorites-toolbar"
      >
        <button
          type="button"
          onPointerDown={startDrag}
          className={`flex h-[20px] w-[32px] shrink-0 items-center justify-center rounded ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{ color: 'var(--tv-text-muted)', touchAction: 'none' }}
          title="Drag Favorites toolbar"
        >
          <GripHorizontal size={14} />
        </button>

        <div className="no-scrollbar flex w-full flex-col items-center gap-0.5 overflow-y-auto">
          {favoriteTools.map((tool) => {
            const meta = TOOL_META[tool];
            if (!meta) return null;
            const active = activeTool === tool;
            return (
              <button
                key={tool}
                type="button"
                className={`tv-btn h-[32px] w-[32px] shrink-0 rounded-[6px] ${active ? 'tv-tool-active' : ''}`}
                onClick={() => setActiveTool(active ? 'cursor' : tool)}
                title={meta.label}
                data-testid={`fav-tool-${tool}`}
              >
                <span className="scale-[0.86] flex items-center justify-center">{meta.icon}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={barRef}
      className="fixed z-20 flex h-[40px] items-center gap-0.5 rounded-[6px] px-1"
      style={{
        left: `${favoritesToolbarPos.x}px`,
        top: `${favoritesToolbarPos.y}px`,
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border)',
        boxShadow: 'var(--tv-shadow)',
      }}
      data-testid="favorites-toolbar"
    >
      <button
        type="button"
        onPointerDown={startDrag}
        className={`flex h-[32px] w-[18px] items-center justify-center rounded ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ color: 'var(--tv-text-muted)', touchAction: 'none' }}
        title="Drag Favorites toolbar"
      >
        <GripVertical size={15} />
      </button>

      {favoriteTools.map((tool) => {
        const meta = TOOL_META[tool];
        if (!meta) return null;
        const active = activeTool === tool;
        return (
          <button
            key={tool}
            type="button"
            className={`tv-btn h-[34px] w-[34px] rounded-[6px] ${active ? 'tv-tool-active' : ''}`}
            onClick={() => setActiveTool(active ? 'cursor' : tool)}
            title={meta.label}
            data-testid={`fav-tool-${tool}`}
          >
            {meta.icon}
          </button>
        );
      })}
    </div>
  );
};
