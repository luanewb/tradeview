import React from 'react';
import { X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import type { FavoriteDrawingTool } from '../../types/trading';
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
  CrosshairIcon,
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
  EyeIcon,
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
  LockIcon,
  LongPositionIcon,
  MagnetIcon,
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
  StarIcon,
  StayInDrawingIcon,
  TextToolIcon,
  ThreeDrivesPatternIcon,
  TimeCyclesIcon,
  TrashIcon,
  TrendAngleIcon,
  TrendLineIcon,
  TriangleIcon,
  TrianglePatternIcon,
  VerticalLineIcon,
  VolumeProfileIcon,
  XabcdPatternIcon,
} from '../icons/TvIcons';

interface ToolItem {
  tool: FavoriteDrawingTool;
  label: string;
  renderIcon: () => React.ReactNode;
}

const TOOL_GROUPS: { title: string; items: ToolItem[] }[] = [
  {
    title: 'Lines',
    items: [
      { tool: 'trendline', label: 'Trendline', renderIcon: () => <TrendLineIcon size={24} /> },
      { tool: 'ray', label: 'Ray', renderIcon: () => <RayIcon size={24} /> },
      { tool: 'infoline', label: 'Info line', renderIcon: () => <InfoLineIcon size={24} /> },
      { tool: 'extended', label: 'Extended', renderIcon: () => <ExtendedLineIcon size={24} /> },
      { tool: 'trendangle', label: 'Trend angle', renderIcon: () => <TrendAngleIcon size={24} /> },
      { tool: 'hline', label: 'H-Line', renderIcon: () => <HorizontalLineIcon size={24} /> },
      { tool: 'hray', label: 'H-Ray', renderIcon: () => <HorizontalRayIcon size={24} /> },
      { tool: 'vline', label: 'V-Line', renderIcon: () => <VerticalLineIcon size={24} /> },
      { tool: 'crossline', label: 'Crossline', renderIcon: () => <CrossLineIcon size={24} /> },
    ],
  },
  {
    title: 'Fibonacci & Gann',
    items: [
      { tool: 'fibonacci', label: 'Fib retracement', renderIcon: () => <FibRetracementIcon size={24} /> },
      { tool: 'fib_extension', label: 'Fib extension', renderIcon: () => <FibExtensionIcon size={24} /> },
      { tool: 'fib_channel', label: 'Fib channel', renderIcon: () => <FibChannelIcon size={24} /> },
      { tool: 'fib_timezone', label: 'Fib time zone', renderIcon: () => <FibTimeZoneIcon size={24} /> },
      { tool: 'fib_speed_fan', label: 'Fib speed fan', renderIcon: () => <FibSpeedFanIcon size={24} /> },
      { tool: 'fib_trend_time', label: 'Fib trend time', renderIcon: () => <FibTrendTimeIcon size={24} /> },
      { tool: 'fib_circles', label: 'Fib circles', renderIcon: () => <FibCirclesIcon size={24} /> },
      { tool: 'fib_spiral', label: 'Fib spiral', renderIcon: () => <FibSpiralIcon size={24} /> },
      { tool: 'fib_arcs', label: 'Fib arcs', renderIcon: () => <FibArcsIcon size={24} /> },
      { tool: 'fib_wedge', label: 'Fib wedge', renderIcon: () => <FibWedgeIcon size={24} /> },
      { tool: 'pitchfan', label: 'Pitchfan', renderIcon: () => <PitchfanIcon size={24} /> },
      { tool: 'gann_box', label: 'Gann box', renderIcon: () => <GannBoxIcon size={24} /> },
      { tool: 'gann_square_fixed', label: 'Gann sq. fixed', renderIcon: () => <GannSquareFixedIcon size={24} /> },
      { tool: 'gann_square', label: 'Gann square', renderIcon: () => <GannSquareIcon size={24} /> },
      { tool: 'gann_fan', label: 'Gann fan', renderIcon: () => <GannFanIcon size={24} /> },
    ],
  },
  {
    title: 'Patterns, Elliott & Cycles',
    items: [
      { tool: 'xabcd_pattern', label: 'XABCD', renderIcon: () => <XabcdPatternIcon size={24} /> },
      { tool: 'cypher_pattern', label: 'Cypher', renderIcon: () => <CypherPatternIcon size={24} /> },
      { tool: 'head_and_shoulders', label: 'H & S', renderIcon: () => <HeadAndShouldersIcon size={24} /> },
      { tool: 'abcd_pattern', label: 'ABCD', renderIcon: () => <AbcdPatternIcon size={24} /> },
      { tool: 'triangle_pattern', label: 'Triangle pat.', renderIcon: () => <TrianglePatternIcon size={24} /> },
      { tool: 'three_drives_pattern', label: 'Three drives', renderIcon: () => <ThreeDrivesPatternIcon size={24} /> },
      { tool: 'elliott_impulse', label: 'Impulse 1-5', renderIcon: () => <ElliottImpulseIcon size={24} /> },
      { tool: 'elliott_correction', label: 'Correct A-C', renderIcon: () => <ElliottCorrectionIcon size={24} /> },
      { tool: 'elliott_triangle', label: 'Triangle A-E', renderIcon: () => <ElliottTriangleIcon size={24} /> },
      { tool: 'elliott_double_combo', label: 'Double W-Y', renderIcon: () => <ElliottDoubleComboIcon size={24} /> },
      { tool: 'elliott_triple_combo', label: 'Triple W-Z', renderIcon: () => <ElliottTripleComboIcon size={24} /> },
      { tool: 'cyclic_lines', label: 'Cyclic lines', renderIcon: () => <CyclicLinesIcon size={24} /> },
      { tool: 'time_cycles', label: 'Time cycles', renderIcon: () => <TimeCyclesIcon size={24} /> },
      { tool: 'sine_line', label: 'Sine line', renderIcon: () => <SineLineIcon size={24} /> },
    ],
  },
  {
    title: 'Projection & Measure',
    items: [
      { tool: 'long_position', label: 'Long position', renderIcon: () => <LongPositionIcon size={24} /> },
      { tool: 'short_position', label: 'Short position', renderIcon: () => <ShortPositionIcon size={24} /> },
      { tool: 'price_range', label: 'Price range', renderIcon: () => <PriceRangeIcon size={24} /> },
      { tool: 'date_range', label: 'Date range', renderIcon: () => <DateRangeIcon size={24} /> },
      { tool: 'volume_profile', label: 'Volume profile', renderIcon: () => <VolumeProfileIcon size={24} /> },
      { tool: 'measure', label: 'Measure', renderIcon: () => <MeasureIcon size={24} /> },
    ],
  },
  {
    title: 'Brushes, Arrows & Shapes',
    items: [
      { tool: 'brush', label: 'Brush', renderIcon: () => <BrushIcon size={24} /> },
      { tool: 'highlighter', label: 'Highlighter', renderIcon: () => <HighlighterIcon size={24} /> },
      { tool: 'arrow_marker', label: 'Arrow marker', renderIcon: () => <ArrowMarkerIcon size={24} /> },
      { tool: 'arrow', label: 'Arrow', renderIcon: () => <ArrowToolIcon size={24} /> },
      { tool: 'arrow_mark_up', label: 'Arrow up', renderIcon: () => <ArrowMarkUpIcon size={24} /> },
      { tool: 'arrow_mark_down', label: 'Arrow down', renderIcon: () => <ArrowMarkDownIcon size={24} /> },
      { tool: 'rectangle', label: 'Rectangle', renderIcon: () => <RectangleIcon size={24} /> },
      { tool: 'rotated_rectangle', label: 'Rotated rect', renderIcon: () => <RotatedRectangleIcon size={24} /> },
      { tool: 'path', label: 'Path', renderIcon: () => <PathIcon size={24} /> },
      { tool: 'circle', label: 'Circle', renderIcon: () => <CircleIcon size={24} /> },
      { tool: 'ellipse', label: 'Ellipse', renderIcon: () => <EllipseIcon size={24} /> },
      { tool: 'polyline', label: 'Polyline', renderIcon: () => <PolylineIcon size={24} /> },
      { tool: 'triangle', label: 'Triangle', renderIcon: () => <TriangleIcon size={24} /> },
      { tool: 'arc', label: 'Arc', renderIcon: () => <ArcIcon size={24} /> },
      { tool: 'curve', label: 'Curve', renderIcon: () => <CurveIcon size={24} /> },
      { tool: 'double_curve', label: 'Double curve', renderIcon: () => <DoubleCurveIcon size={24} /> },
    ],
  },
  {
    title: 'Annotation',
    items: [
      { tool: 'text', label: 'Text', renderIcon: () => <TextToolIcon size={24} /> },
    ],
  },
];

const ALL_TOOLS_MAP = new Map<FavoriteDrawingTool, ToolItem>(
  TOOL_GROUPS.flatMap((g) => g.items.map((it) => [it.tool, it]))
);

interface MobileDrawingSheetProps {
  open: boolean;
  onClose: () => void;
}

export const MobileDrawingSheet: React.FC<MobileDrawingSheetProps> = ({ open, onClose }) => {
  const {
    activeTool,
    setActiveTool,
    magnetMode,
    toggleMagnetMode,
    magnetStrength,
    setMagnetStrength,
    stayInDrawingMode,
    toggleStayInDrawingMode,
    lockDrawings,
    toggleLockDrawings,
    hideDrawings,
    toggleHideDrawings,
    favoriteTools,
    toggleFavoriteTool,
    showFavoritesToolbar,
    toggleShowFavoritesToolbar,
    clearDrawingsForSymbol,
    activeSymbol,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        activeTool: s.activeTool,
        setActiveTool: s.setActiveTool,
        magnetMode: s.magnetMode,
        toggleMagnetMode: s.toggleMagnetMode,
        magnetStrength: s.magnetStrength,
        setMagnetStrength: s.setMagnetStrength,
        stayInDrawingMode: s.stayInDrawingMode,
        toggleStayInDrawingMode: s.toggleStayInDrawingMode,
        lockDrawings: s.lockDrawings,
        toggleLockDrawings: s.toggleLockDrawings,
        hideDrawings: s.hideDrawings,
        toggleHideDrawings: s.toggleHideDrawings,
        favoriteTools: s.favoriteTools,
        toggleFavoriteTool: s.toggleFavoriteTool,
        showFavoritesToolbar: s.showFavoritesToolbar,
        toggleShowFavoritesToolbar: s.toggleShowFavoritesToolbar,
        clearDrawingsForSymbol: s.clearDrawingsForSymbol,
        activeSymbol: pane.symbol,
      };
    })
  );

  if (!open) return null;

  const pickTool = (tool: FavoriteDrawingTool | 'cursor') => {
    setActiveTool(tool);
    onClose();
  };

  const cycleMagnet = () => {
    if (!magnetMode) {
      setMagnetStrength('weak');
      toggleMagnetMode();
    } else if (magnetStrength === 'weak') {
      setMagnetStrength('strong');
    } else {
      toggleMagnetMode();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" data-testid="mobile-drawing-sheet">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        className="relative flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-[16px]"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          borderTop: '1px solid var(--tv-border-strong)',
          paddingBottom: 'var(--sab)',
        }}
      >
        {/* Drag handle + Header */}
        <div className="flex shrink-0 flex-col items-center px-4 pb-2 pt-2">
          <div className="mb-2 h-1 w-10 rounded-full" style={{ backgroundColor: 'var(--tv-border-strong)' }} />
          <div className="flex w-full items-center justify-between">
            <h3 className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
              Công cụ vẽ
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="tv-btn h-8 w-8 rounded-full"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Quick Mode Controls */}
        <div
          className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto border-b px-4 pb-3"
          style={{ borderColor: 'var(--tv-border)' }}
        >
          <button
            type="button"
            onClick={() => pickTool('cursor')}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px] ${
              activeTool === 'cursor' ? 'tv-tool-active' : ''
            }`}
            style={{ backgroundColor: activeTool === 'cursor' ? undefined : 'var(--tv-bg-panel)' }}
          >
            <CrosshairIcon size={20} />
            <span>Con trỏ</span>
          </button>

          <button
            type="button"
            onClick={cycleMagnet}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px] ${
              magnetMode ? 'tv-tool-magnet-active' : ''
            }`}
            style={{ backgroundColor: magnetMode ? undefined : 'var(--tv-bg-panel)' }}
          >
            <MagnetIcon size={20} />
            <span>{!magnetMode ? 'Nam châm' : magnetStrength === 'strong' ? 'Mạnh' : 'Yếu'}</span>
          </button>

          <button
            type="button"
            onClick={toggleStayInDrawingMode}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px] ${
              stayInDrawingMode ? 'tv-tool-active' : ''
            }`}
            style={{ backgroundColor: stayInDrawingMode ? undefined : 'var(--tv-bg-panel)' }}
          >
            <StayInDrawingIcon size={20} />
            <span>Giữ vẽ</span>
          </button>

          <button
            type="button"
            onClick={toggleShowFavoritesToolbar}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px] ${
              showFavoritesToolbar ? 'tv-tool-active' : ''
            }`}
            style={{ backgroundColor: showFavoritesToolbar ? undefined : 'var(--tv-bg-panel)' }}
          >
            <StarIcon size={20} filled={showFavoritesToolbar} />
            <span>Thanh ★</span>
          </button>

          <button
            type="button"
            onClick={toggleLockDrawings}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px] ${
              lockDrawings ? 'tv-tool-active' : ''
            }`}
            style={{ backgroundColor: lockDrawings ? undefined : 'var(--tv-bg-panel)' }}
          >
            <LockIcon size={20} />
            <span>Khóa</span>
          </button>

          <button
            type="button"
            onClick={toggleHideDrawings}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px] ${
              hideDrawings ? 'tv-tool-active' : ''
            }`}
            style={{ backgroundColor: hideDrawings ? undefined : 'var(--tv-bg-panel)' }}
          >
            <EyeIcon size={20} />
            <span>{hideDrawings ? 'Đang ẩn' : 'Ẩn vẽ'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              clearDrawingsForSymbol(activeSymbol);
              onClose();
            }}
            className="flex shrink-0 flex-col items-center gap-1 rounded-[10px] px-3 py-1.5 text-[11px]"
            style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-down)' }}
          >
            <TrashIcon size={20} />
            <span>Xóa hết</span>
          </button>
        </div>

        {/* Scrollable Tool Catalog */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {favoriteTools.length > 0 && (
            <div className="mb-4">
              <div
                className="mb-2 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                Yêu thích ({favoriteTools.length})
              </div>
              <div className="grid grid-cols-3 gap-2">
                {favoriteTools.map((tool) => {
                  const it = ALL_TOOLS_MAP.get(tool);
                  if (!it) return null;
                  const active = activeTool === tool;
                  return (
                    <button
                      key={`fav-${tool}`}
                      type="button"
                      onClick={() => pickTool(tool)}
                      className="flex flex-col items-center gap-1 rounded-[10px] px-2 py-2.5 text-center transition-colors active:opacity-80"
                      style={{
                        backgroundColor: active ? 'var(--tv-bg-active-blue)' : 'var(--tv-bg-panel)',
                        border: active ? '1px solid var(--tv-accent)' : '1px solid var(--tv-border-subtle)',
                        color: active ? 'var(--tv-text-white)' : 'var(--tv-text-primary)',
                      }}
                    >
                      {it.renderIcon()}
                      <span className="line-clamp-1 text-[11px]">{it.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {TOOL_GROUPS.map((group) => (
            <div key={group.title} className="mb-4 last:mb-2">
              <div
                className="mb-2 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                {group.title}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {group.items.map((item) => {
                  const active = activeTool === item.tool;
                  const isFav = favoriteTools.includes(item.tool);
                  return (
                    <div
                      key={item.tool}
                      className="flex items-center gap-1.5 rounded-[10px] px-2.5 py-2"
                      style={{
                        backgroundColor: active ? 'var(--tv-bg-active-blue)' : 'var(--tv-bg-panel)',
                        border: active ? '1px solid var(--tv-accent)' : '1px solid var(--tv-border-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => pickTool(item.tool)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        style={{ color: active ? 'var(--tv-text-white)' : 'var(--tv-text-primary)' }}
                      >
                        <span className="shrink-0">{item.renderIcon()}</span>
                        <span className="truncate text-[12.5px]">{item.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavoriteTool(item.tool)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        style={{ color: isFav ? '#F59E0B' : 'var(--tv-text-muted)' }}
                        aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                      >
                        <StarIcon size={15} filled={isFav} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
