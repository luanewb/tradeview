import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Coins } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  isFibGannTool,
  isGeometricGroupTool,
  isPatternGroupTool,
  isProjectionGroupTool,
} from '../../constants/drawingTools';
import { getSymbolInfo } from '../../constants/markets';
import { extractCryptoBaseAsset, fetchMonitoringList } from '../../services/marketIntel';
import { useTradeStore } from '../../store/useTradeStore';
import type { DrawingTool, FavoriteDrawingTool } from '../../types/trading';
import { CoinIntelPopover } from './CoinIntelPopover';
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
  TvChevronRightSmallIcon,
  VerticalLineIcon,
  VolumeProfileIcon,
  XabcdPatternIcon,
} from '../icons/TvIcons';

interface FlyoutToolItem {
  tool: FavoriteDrawingTool;
  label: string;
  shortcut?: string;
  renderIcon: (size: number) => React.ReactNode;
}

const LINE_TOOLS: FlyoutToolItem[] = [
  { tool: 'trendline', label: 'Trendline', shortcut: 'Alt + T', renderIcon: (s) => <TrendLineIcon size={s} /> },
  { tool: 'ray', label: 'Ray', renderIcon: (s) => <RayIcon size={s} /> },
  { tool: 'infoline', label: 'Info line', renderIcon: (s) => <InfoLineIcon size={s} /> },
  { tool: 'extended', label: 'Extended line', renderIcon: (s) => <ExtendedLineIcon size={s} /> },
  { tool: 'trendangle', label: 'Trend angle', renderIcon: (s) => <TrendAngleIcon size={s} /> },
  { tool: 'hline', label: 'Horizontal line', shortcut: 'Alt + H', renderIcon: (s) => <HorizontalLineIcon size={s} /> },
  { tool: 'hray', label: 'Horizontal ray', shortcut: 'Alt + J', renderIcon: (s) => <HorizontalRayIcon size={s} /> },
  { tool: 'vline', label: 'Vertical line', shortcut: 'Alt + V', renderIcon: (s) => <VerticalLineIcon size={s} /> },
  { tool: 'crossline', label: 'Crossline', shortcut: 'Alt + C', renderIcon: (s) => <CrossLineIcon size={s} /> },
];

const FIB_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'fibonacci', label: 'Fib retracement', shortcut: 'Alt + F', renderIcon: (s) => <FibRetracementIcon size={s} /> },
  { tool: 'fib_extension', label: 'Trend-based fib extension', renderIcon: (s) => <FibExtensionIcon size={s} /> },
  { tool: 'fib_channel', label: 'Fib channel', renderIcon: (s) => <FibChannelIcon size={s} /> },
  { tool: 'fib_timezone', label: 'Fib time zone', renderIcon: (s) => <FibTimeZoneIcon size={s} /> },
  { tool: 'fib_speed_fan', label: 'Fib speed resistance fan', renderIcon: (s) => <FibSpeedFanIcon size={s} /> },
  { tool: 'fib_trend_time', label: 'Trend-based fib time', renderIcon: (s) => <FibTrendTimeIcon size={s} /> },
  { tool: 'fib_circles', label: 'Fib circles', renderIcon: (s) => <FibCirclesIcon size={s} /> },
  { tool: 'fib_spiral', label: 'Fib spiral', renderIcon: (s) => <FibSpiralIcon size={s} /> },
  { tool: 'fib_arcs', label: 'Fib speed resistance arcs', renderIcon: (s) => <FibArcsIcon size={s} /> },
  { tool: 'fib_wedge', label: 'Fib wedge', renderIcon: (s) => <FibWedgeIcon size={s} /> },
  { tool: 'pitchfan', label: 'Pitchfan', renderIcon: (s) => <PitchfanIcon size={s} /> },
];

const GANN_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'gann_box', label: 'Gann box', renderIcon: (s) => <GannBoxIcon size={s} /> },
  { tool: 'gann_square_fixed', label: 'Gann square fixed', renderIcon: (s) => <GannSquareFixedIcon size={s} /> },
  { tool: 'gann_square', label: 'Gann square', renderIcon: (s) => <GannSquareIcon size={s} /> },
  { tool: 'gann_fan', label: 'Gann fan', renderIcon: (s) => <GannFanIcon size={s} /> },
];

const ALL_FIB_GANN_ITEMS: FlyoutToolItem[] = [...FIB_MENU_ITEMS, ...GANN_MENU_ITEMS];

const CHART_PATTERN_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'xabcd_pattern', label: 'XABCD pattern', renderIcon: (s) => <XabcdPatternIcon size={s} /> },
  { tool: 'cypher_pattern', label: 'Cypher pattern', renderIcon: (s) => <CypherPatternIcon size={s} /> },
  { tool: 'head_and_shoulders', label: 'Head and shoulders', renderIcon: (s) => <HeadAndShouldersIcon size={s} /> },
  { tool: 'abcd_pattern', label: 'ABCD pattern', renderIcon: (s) => <AbcdPatternIcon size={s} /> },
  { tool: 'triangle_pattern', label: 'Triangle pattern', renderIcon: (s) => <TrianglePatternIcon size={s} /> },
  { tool: 'three_drives_pattern', label: 'Three drives pattern', renderIcon: (s) => <ThreeDrivesPatternIcon size={s} /> },
];

const ELLIOTT_WAVE_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'elliott_impulse', label: 'Elliott impulse wave (1·2·3·4·5)', renderIcon: (s) => <ElliottImpulseIcon size={s} /> },
  { tool: 'elliott_correction', label: 'Elliott correction wave (A·B·C)', renderIcon: (s) => <ElliottCorrectionIcon size={s} /> },
  { tool: 'elliott_triangle', label: 'Elliott triangle wave (A·B·C·D·E)', renderIcon: (s) => <ElliottTriangleIcon size={s} /> },
  { tool: 'elliott_double_combo', label: 'Elliott double combo wave (W·X·Y)', renderIcon: (s) => <ElliottDoubleComboIcon size={s} /> },
  { tool: 'elliott_triple_combo', label: 'Elliott triple combo wave (W·X·Y·X·Z)', renderIcon: (s) => <ElliottTripleComboIcon size={s} /> },
];

const CYCLE_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'cyclic_lines', label: 'Cyclic lines', renderIcon: (s) => <CyclicLinesIcon size={s} /> },
  { tool: 'time_cycles', label: 'Time cycles', renderIcon: (s) => <TimeCyclesIcon size={s} /> },
  { tool: 'sine_line', label: 'Sine line', renderIcon: (s) => <SineLineIcon size={s} /> },
];

const ALL_PATTERN_ITEMS: FlyoutToolItem[] = [
  ...CHART_PATTERN_MENU_ITEMS,
  ...ELLIOTT_WAVE_MENU_ITEMS,
  ...CYCLE_MENU_ITEMS,
];

const FORECASTING_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'long_position', label: 'Long position', renderIcon: (s) => <LongPositionIcon size={s} /> },
  { tool: 'short_position', label: 'Short position', renderIcon: (s) => <ShortPositionIcon size={s} /> },
];

const MEASURERS_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'price_range', label: 'Price range', renderIcon: (s) => <PriceRangeIcon size={s} /> },
  { tool: 'date_range', label: 'Date range', renderIcon: (s) => <DateRangeIcon size={s} /> },
];

const VOLUME_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'volume_profile', label: 'Fixed range volume profile', renderIcon: (s) => <VolumeProfileIcon size={s} /> },
];

const ALL_PROJECTION_ITEMS: FlyoutToolItem[] = [
  ...FORECASTING_MENU_ITEMS,
  ...MEASURERS_MENU_ITEMS,
  ...VOLUME_MENU_ITEMS,
];

const BRUSH_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'brush', label: 'Brush', renderIcon: (s) => <BrushIcon size={s} /> },
  { tool: 'highlighter', label: 'Highlighter', renderIcon: (s) => <HighlighterIcon size={s} /> },
];

const ARROW_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'arrow_marker', label: 'Arrow marker', renderIcon: (s) => <ArrowMarkerIcon size={s} /> },
  { tool: 'arrow', label: 'Arrow', renderIcon: (s) => <ArrowToolIcon size={s} /> },
  { tool: 'arrow_mark_up', label: 'Arrow mark up', renderIcon: (s) => <ArrowMarkUpIcon size={s} /> },
  { tool: 'arrow_mark_down', label: 'Arrow mark down', renderIcon: (s) => <ArrowMarkDownIcon size={s} /> },
];

const SHAPE_MENU_ITEMS: FlyoutToolItem[] = [
  { tool: 'rectangle', label: 'Rectangle', shortcut: 'Alt + Shift + R', renderIcon: (s) => <RectangleIcon size={s} /> },
  { tool: 'rotated_rectangle', label: 'Rotated rectangle', renderIcon: (s) => <RotatedRectangleIcon size={s} /> },
  { tool: 'path', label: 'Path', renderIcon: (s) => <PathIcon size={s} /> },
  { tool: 'circle', label: 'Circle', renderIcon: (s) => <CircleIcon size={s} /> },
  { tool: 'ellipse', label: 'Ellipse', renderIcon: (s) => <EllipseIcon size={s} /> },
  { tool: 'polyline', label: 'Polyline', renderIcon: (s) => <PolylineIcon size={s} /> },
  { tool: 'triangle', label: 'Triangle', renderIcon: (s) => <TriangleIcon size={s} /> },
  { tool: 'arc', label: 'Arc', renderIcon: (s) => <ArcIcon size={s} /> },
  { tool: 'curve', label: 'Curve', renderIcon: (s) => <CurveIcon size={s} /> },
  { tool: 'double_curve', label: 'Double curve', renderIcon: (s) => <DoubleCurveIcon size={s} /> },
];

const ALL_GEOMETRIC_ITEMS: FlyoutToolItem[] = [
  ...BRUSH_MENU_ITEMS,
  ...ARROW_MENU_ITEMS,
  ...SHAPE_MENU_ITEMS,
];

interface DrawingToolbarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  mobileOpen = false,
  onCloseMobile,
}) => {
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
    clearPaneIndicators,
    updatePane,
    activePaneId,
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
        clearPaneIndicators: s.clearPaneIndicators,
        updatePane: s.updatePane,
        activePaneId: s.activePaneId,
        activeSymbol: pane.symbol,
      };
    })
  );

  const activeSymbolInfo = useMemo(() => getSymbolInfo(activeSymbol), [activeSymbol]);
  const isCryptoActive =
    activeSymbolInfo.category === 'spot' || activeSymbolInfo.category === 'futures';
  const [monitoringSet, setMonitoringSet] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    fetchMonitoringList()
      .then((res) => {
        if (cancelled) return;
        setMonitoringSet(new Set((res.coins || []).map((c) => c.baseAsset.toUpperCase())));
      })
      .catch(() => {
        // ignore background check error
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isActiveCoinMonitoring = useMemo(() => {
    if (!isCryptoActive || monitoringSet.size === 0) return false;
    const base = extractCryptoBaseAsset(activeSymbol);
    return monitoringSet.has(base);
  }, [isCryptoActive, activeSymbol, monitoringSet]);

  const [lastLineTool, setLastLineTool] = useState<DrawingTool>('trendline');
  const [lastFibGannTool, setLastFibGannTool] = useState<DrawingTool>('fibonacci');
  const [lastPatternTool, setLastPatternTool] = useState<DrawingTool>('xabcd_pattern');
  const [lastProjectionTool, setLastProjectionTool] = useState<DrawingTool>('long_position');
  const [lastGeometricTool, setLastGeometricTool] = useState<DrawingTool>('brush');
  const [openFlyout, setOpenFlyout] = useState<
    'lines' | 'fibgann' | 'patterns' | 'projection' | 'geometric' | 'magnet' | 'trash' | 'coin_intel' | null
  >(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (LINE_TOOLS.some((l) => l.tool === activeTool)) {
      setLastLineTool(activeTool);
    } else if (isFibGannTool(activeTool)) {
      setLastFibGannTool(activeTool);
    } else if (isPatternGroupTool(activeTool)) {
      setLastPatternTool(activeTool);
    } else if (isProjectionGroupTool(activeTool)) {
      setLastProjectionTool(activeTool);
    } else if (isGeometricGroupTool(activeTool)) {
      setLastGeometricTool(activeTool);
    }
  }, [activeTool]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenFlyout(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const lineMeta = LINE_TOOLS.find((l) => l.tool === lastLineTool);
  const lineIcon = lineMeta ? lineMeta.renderIcon(28) : <TrendLineIcon size={28} />;
  const isLineActive = LINE_TOOLS.some((l) => l.tool === activeTool);

  const fibGannMeta = ALL_FIB_GANN_ITEMS.find((l) => l.tool === lastFibGannTool);
  const fibGannIcon = fibGannMeta ? fibGannMeta.renderIcon(28) : <FibRetracementIcon size={28} />;
  const isFibGannActive = isFibGannTool(activeTool);

  const patternMeta = ALL_PATTERN_ITEMS.find((l) => l.tool === lastPatternTool);
  const patternIcon = patternMeta ? patternMeta.renderIcon(28) : <XabcdPatternIcon size={28} />;
  const isPatternActive = isPatternGroupTool(activeTool);

  const projectionMeta = ALL_PROJECTION_ITEMS.find((l) => l.tool === lastProjectionTool);
  const projectionIcon = projectionMeta ? projectionMeta.renderIcon(28) : <LongPositionIcon size={28} />;
  const isProjectionActive = isProjectionGroupTool(activeTool);

  const geometricMeta = ALL_GEOMETRIC_ITEMS.find((l) => l.tool === lastGeometricTool);
  const geometricIcon = geometricMeta ? geometricMeta.renderIcon(28) : <BrushIcon size={28} />;
  const isGeometricActive = isGeometricGroupTool(activeTool);

  const btnCls = (active: boolean) =>
    `tv-btn tv-tool-btn relative h-[36px] w-[36px] rounded-[6px] ${active ? 'tv-tool-active' : ''}`;

  const renderFlyoutRow = (item: FlyoutToolItem, onPick: () => void, testIdPrefix: string) => {
    const isFav = favoriteTools.includes(item.tool);
    const isCur = activeTool === item.tool;
    return (
      <div
        key={item.tool}
        className="group/row flex cursor-pointer items-center gap-3 px-3 py-[6px] text-[14px] font-normal transition-colors hover:bg-[var(--tv-bg-hover)]"
        style={{
          color: isCur ? 'var(--tv-accent)' : 'var(--tv-text-primary)',
        }}
        onClick={onPick}
        data-testid={`${testIdPrefix}-${item.tool}`}
      >
        <span className="shrink-0">{item.renderIcon(28)}</span>
        <span className="flex-1 truncate font-normal">{item.label}</span>
        {item.shortcut && (
          <span
            className="shrink-0 text-[12px]"
            style={{ color: 'var(--tv-text-secondary)' }}
          >
            {item.shortcut}
          </span>
        )}
        <button
          type="button"
          className={`ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded transition-opacity hover:bg-[var(--tv-bg-panel)] ${
            isFav ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100'
          }`}
          style={{
            color: isFav ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            toggleFavoriteTool(item.tool);
          }}
          title={isFav ? 'Remove from favorites' : 'Add to favorites'}
          data-testid={`star-tool-${item.tool}`}
        >
          <StarIcon size={16} filled={isFav} />
        </button>
      </div>
    );
  };

  const handleStarContext = (e: React.MouseEvent, tool: FavoriteDrawingTool) => {
    e.preventDefault();
    toggleFavoriteTool(tool);
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => onCloseMobile?.()}
          aria-hidden="true"
        />
      )}
      <aside
        ref={toolbarRef}
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } absolute bottom-0 left-0 top-0 z-40 w-[52px] shrink-0 flex-col items-center overflow-visible py-1.5 md:relative md:bottom-auto md:left-auto md:top-auto md:flex`}
        style={{
          backgroundColor: 'var(--tv-bg-panel)',
          borderRadius: '4px',
        }}
      >
      {/* Crosshair */}
      <div className="flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(activeTool === 'cursor')}
          onClick={() => setActiveTool('cursor')}
          title="Crosshair ( Esc )"
          data-testid="tool-cursor"
        >
          <CrosshairIcon size={28} />
        </button>
      </div>

      {/* Trend Line Group (All 9 TradingView LINES) */}
      <div className="group relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(isLineActive)}
          onClick={() => setActiveTool(lastLineTool)}
          title={lineMeta?.label ?? 'Trendline'}
          data-testid="tool-line-group"
        >
          {lineIcon}
        </button>
        <button
          className="absolute right-[1px] flex h-[34px] w-[11px] items-center justify-center rounded-sm opacity-0 transition-opacity hover:bg-[var(--tv-bg-hover)] group-hover:opacity-100"
          style={{
            color: 'var(--tv-text-secondary)',
            opacity: openFlyout === 'lines' ? 1 : undefined,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOpenFlyout(openFlyout === 'lines' ? null : 'lines');
          }}
          title="Lines menu"
          data-testid="tool-line-flyout-btn"
        >
          <TvChevronRightSmallIcon size={8} />
        </button>

        {openFlyout === 'lines' && (
          <div
            className="tv-modal-enter absolute left-[54px] top-0 z-50 w-[274px] rounded-[6px] py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="lines-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              LINES
            </div>
            {LINE_TOOLS.map((item) => {
              const isFav = favoriteTools.includes(item.tool);
              const isCur = activeTool === item.tool;
              return (
                <div
                  key={item.tool}
                  className="group/row flex cursor-pointer items-center gap-3 px-3 py-[6px] text-[14px] font-normal transition-colors hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: isCur ? 'var(--tv-accent)' : 'var(--tv-text-primary)',
                  }}
                  onClick={() => {
                    setLastLineTool(item.tool);
                    setActiveTool(item.tool);
                    setOpenFlyout(null);
                  }}
                  data-testid={`line-tool-${item.tool}`}
                >
                  <span className="shrink-0">{item.renderIcon(28)}</span>
                  <span className="flex-1 truncate font-normal">{item.label}</span>
                  {item.shortcut && (
                    <span
                      className="shrink-0 text-[12px]"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {item.shortcut}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded transition-opacity hover:bg-[var(--tv-bg-panel)] ${
                      isFav ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100'
                    }`}
                    style={{
                      color: isFav ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavoriteTool(item.tool);
                    }}
                    title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                    data-testid={`star-tool-${item.tool}`}
                  >
                    <StarIcon size={16} filled={isFav} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fib & Gann Group (11 FIBONACCI + 4 GANN) */}
      <div className="group relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(isFibGannActive)}
          onClick={() => setActiveTool(lastFibGannTool)}
          title={fibGannMeta?.label ?? 'Fib retracement (Alt + F)'}
          data-testid="tool-fibgann-group"
        >
          {fibGannIcon}
        </button>
        <button
          className="absolute right-[1px] flex h-[34px] w-[11px] items-center justify-center rounded-sm opacity-0 transition-opacity hover:bg-[var(--tv-bg-hover)] group-hover:opacity-100"
          style={{
            color: 'var(--tv-text-secondary)',
            opacity: openFlyout === 'fibgann' ? 1 : undefined,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOpenFlyout(openFlyout === 'fibgann' ? null : 'fibgann');
          }}
          title="Fib & Gann menu"
          data-testid="tool-fibgann-flyout-btn"
        >
          <TvChevronRightSmallIcon size={8} />
        </button>

        {openFlyout === 'fibgann' && (
          <div
            className="tv-modal-enter absolute left-[54px] top-0 z-50 max-h-[calc(100vh-80px)] w-[294px] overflow-y-auto rounded-[6px] py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="fibgann-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              FIBONACCI
            </div>
            {FIB_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastFibGannTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'fibgann-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              GANN
            </div>
            {GANN_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastFibGannTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'fibgann-tool'
              )
            )}
          </div>
        )}
      </div>

      {/* Patterns, Elliott Waves & Cycles Group (14 TradingView tools) */}
      <div className="group relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(isPatternActive)}
          onClick={() => setActiveTool(lastPatternTool)}
          title={patternMeta?.label ?? 'XABCD pattern'}
          data-testid="tool-patterns-group"
        >
          {patternIcon}
        </button>
        <button
          className="absolute right-[1px] flex h-[34px] w-[11px] items-center justify-center rounded-sm opacity-0 transition-opacity hover:bg-[var(--tv-bg-hover)] group-hover:opacity-100"
          style={{
            color: 'var(--tv-text-secondary)',
            opacity: openFlyout === 'patterns' ? 1 : undefined,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOpenFlyout(openFlyout === 'patterns' ? null : 'patterns');
          }}
          title="Patterns, Elliott Waves & Cycles menu"
          data-testid="tool-patterns-flyout-btn"
        >
          <TvChevronRightSmallIcon size={8} />
        </button>

        {openFlyout === 'patterns' && (
          <div
            className="tv-modal-enter absolute left-[54px] top-[-60px] z-50 max-h-[calc(100vh-80px)] w-[332px] overflow-y-auto rounded-[6px] py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="patterns-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              CHART PATTERNS
            </div>
            {CHART_PATTERN_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastPatternTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'pattern-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              ELLIOTT WAVES
            </div>
            {ELLIOTT_WAVE_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastPatternTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'pattern-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              CYCLES
            </div>
            {CYCLE_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastPatternTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'pattern-tool'
              )
            )}
          </div>
        )}
      </div>

      {/* Forecasting, Measurement & Volume Profile Group */}
      <div className="group relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(isProjectionActive)}
          onClick={() => setActiveTool(lastProjectionTool)}
          title={projectionMeta?.label ?? 'Long position'}
          data-testid="tool-projection-group"
        >
          {projectionIcon}
        </button>
        <button
          className="absolute right-[1px] flex h-[34px] w-[11px] items-center justify-center rounded-sm opacity-0 transition-opacity hover:bg-[var(--tv-bg-hover)] group-hover:opacity-100"
          style={{
            color: 'var(--tv-text-secondary)',
            opacity: openFlyout === 'projection' ? 1 : undefined,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOpenFlyout(openFlyout === 'projection' ? null : 'projection');
          }}
          title="Forecasting & Measurement menu"
          data-testid="tool-projection-flyout-btn"
        >
          <TvChevronRightSmallIcon size={8} />
        </button>

        {openFlyout === 'projection' && (
          <div
            className="tv-modal-enter absolute left-[54px] top-0 z-50 max-h-[calc(100vh-80px)] w-[294px] overflow-y-auto rounded-[6px] py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="projection-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              FORECASTING
            </div>
            {FORECASTING_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastProjectionTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'projection-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              MEASURERS
            </div>
            {MEASURERS_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastProjectionTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'projection-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              VOLUME-BASED
            </div>
            {VOLUME_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastProjectionTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'projection-tool'
              )
            )}
          </div>
        )}
      </div>

      {/* Brushes, Arrows & Geometric Shapes Group (16 TradingView tools) */}
      <div className="group relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(isGeometricActive)}
          onClick={() => setActiveTool(lastGeometricTool)}
          title={geometricMeta?.label ?? 'Brush'}
          data-testid="tool-geometric-group"
        >
          {geometricIcon}
        </button>
        <button
          className="absolute right-[1px] flex h-[36px] w-[11px] items-center justify-center rounded-sm opacity-0 transition-opacity hover:bg-[var(--tv-bg-hover)] group-hover:opacity-100"
          style={{
            color: 'var(--tv-text-secondary)',
            opacity: openFlyout === 'geometric' ? 1 : undefined,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOpenFlyout(openFlyout === 'geometric' ? null : 'geometric');
          }}
          title="Brushes, Arrows & Shapes menu"
          data-testid="tool-geometric-flyout-btn"
        >
          <TvChevronRightSmallIcon size={8} />
        </button>

        {openFlyout === 'geometric' && (
          <div
            className="tv-modal-enter absolute left-[54px] top-[-60px] z-50 max-h-[calc(100vh-80px)] w-[306px] overflow-y-auto rounded-[6px] py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="geometric-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              BRUSHES
            </div>
            {BRUSH_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastGeometricTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'geometric-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              ARROWS
            </div>
            {ARROW_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastGeometricTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'geometric-tool'
              )
            )}
            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              SHAPES
            </div>
            {SHAPE_MENU_ITEMS.map((item) =>
              renderFlyoutRow(
                item,
                () => {
                  setLastGeometricTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                },
                'geometric-tool'
              )
            )}
          </div>
        )}
      </div>

      {/* Text */}
      <div className="flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(activeTool === 'text')}
          onClick={() => setActiveTool('text')}
          onContextMenu={(e) => handleStarContext(e, 'text')}
          title="Text · Right-click to ★ Favorite"
          data-testid="tool-text"
        >
          <TextToolIcon size={28} />
        </button>
      </div>

      <div className="my-1.5 h-px w-[36px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Measure */}
      <div className="flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(activeTool === 'measure')}
          onClick={() => setActiveTool('measure')}
          onContextMenu={(e) => handleStarContext(e, 'measure')}
          title="Measure · Right-click to ★ Favorite"
          data-testid="tool-measure"
        >
          <MeasureIcon size={28} />
        </button>
      </div>

      <div className="my-1.5 h-px w-[36px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Magnet */}
      <div className="group relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={`tv-btn tv-tool-btn relative h-[36px] w-[36px] rounded-[6px] ${
            magnetMode ? 'tv-tool-magnet-active' : ''
          }`}
          onClick={toggleMagnetMode}
          title={magnetStrength === 'strong' ? 'Strong Magnet Mode' : 'Weak Magnet Mode'}
          data-testid="tool-magnet"
        >
          <MagnetIcon size={28} />
          {magnetStrength === 'strong' && (
            <span
              className="pointer-events-none absolute bottom-[2px] right-[2px] flex h-[11px] min-w-[11px] items-center justify-center rounded-sm px-[2px] text-[8px] font-bold leading-none"
              style={{
                backgroundColor: magnetMode ? 'var(--tv-accent)' : 'var(--tv-text-muted)',
                color: '#FFFFFF',
              }}
            >
              S
            </span>
          )}
        </button>
        <button
          className="absolute right-[1px] flex h-[34px] w-[11px] items-center justify-center rounded-sm opacity-0 transition-opacity hover:bg-[var(--tv-bg-hover)] group-hover:opacity-100"
          style={{
            color: 'var(--tv-text-secondary)',
            opacity: openFlyout === 'magnet' ? 1 : undefined,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOpenFlyout(openFlyout === 'magnet' ? null : 'magnet');
          }}
          title="Magnet mode options"
          data-testid="tool-magnet-flyout-btn"
        >
          <TvChevronRightSmallIcon size={8} />
        </button>

        {openFlyout === 'magnet' && (
          <div
            className="tv-modal-enter absolute bottom-0 left-[54px] z-50 w-[228px] rounded-[6px] py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="magnet-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[11px] font-normal uppercase tracking-wider"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              MAGNET MODE
            </div>
            {(
              [
                {
                  id: 'weak' as const,
                  label: 'Weak Magnet',
                  desc: 'Snaps to candle OHLC when near',
                },
                {
                  id: 'strong' as const,
                  label: 'Strong Magnet',
                  desc: 'Always snaps to nearest OHLC',
                },
              ] as const
            ).map((opt) => {
              const active = magnetMode && magnetStrength === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: active ? 'var(--tv-accent)' : 'var(--tv-text-primary)',
                  }}
                  onClick={() => {
                    setMagnetStrength(opt.id);
                    setOpenFlyout(null);
                  }}
                  data-testid={`magnet-strength-${opt.id}`}
                >
                  <span className="mt-0.5 shrink-0">
                    <MagnetIcon size={20} />
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-[13.5px] font-normal">{opt.label}</span>
                    <span
                      className="mt-0.5 text-[11.5px]"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {opt.desc}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Stay in Drawing Mode */}
      <div className="flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(stayInDrawingMode)}
          onClick={toggleStayInDrawingMode}
          title="Stay in Drawing Mode"
        >
          <StayInDrawingIcon size={28} />
        </button>
      </div>

      {/* Lock all drawings */}
      <div className="flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(lockDrawings)}
          onClick={toggleLockDrawings}
          title="Lock All Drawing Tools"
        >
          <LockIcon size={28} locked={lockDrawings} />
        </button>
      </div>

      {/* Hide all drawings */}
      <div className="flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={btnCls(hideDrawings)}
          onClick={toggleHideDrawings}
          title="Hide All Drawings"
        >
          <EyeIcon size={28} hidden={hideDrawings} />
        </button>
      </div>

      <div className="my-1.5 h-px w-[36px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Remove / Trash */}
      <div className="relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className="tv-btn tv-tool-btn h-[36px] w-[36px] rounded-[6px]"
          onClick={() => setOpenFlyout(openFlyout === 'trash' ? null : 'trash')}
          title="Remove objects"
        >
          <TrashIcon size={28} />
        </button>
        {openFlyout === 'trash' && (
          <div
            className="tv-modal-enter absolute bottom-0 left-[54px] z-50 w-[196px] rounded-[6px] py-1"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[14px] hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                clearDrawingsForSymbol(activeSymbol);
                setOpenFlyout(null);
              }}
            >
              Remove drawings
            </button>
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[14px] hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                clearPaneIndicators(activePaneId);
                setOpenFlyout(null);
              }}
            >
              Remove indicators
            </button>
            <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[14px] hover:bg-[var(--tv-bg-hover)]"
              style={{ color: 'var(--tv-down)' }}
              onClick={() => {
                clearDrawingsForSymbol(activeSymbol);
                clearPaneIndicators(activePaneId);
                setOpenFlyout(null);
              }}
            >
              Remove all
            </button>
          </div>
        )}
      </div>

      {/* Coin Intel (Market Cap, Vol 24h & Binance Monitoring) */}
      <div className="my-1.5 h-px w-[36px]" style={{ backgroundColor: 'var(--tv-border)' }} />
      <div className="relative flex h-[40px] w-[52px] items-center justify-center">
        <button
          className={`tv-btn tv-tool-btn relative h-[36px] w-[36px] rounded-[6px] ${
            openFlyout === 'coin_intel' ? 'tv-tool-active' : ''
          }`}
          onClick={() => setOpenFlyout(openFlyout === 'coin_intel' ? null : 'coin_intel')}
          title={
            isActiveCoinMonitoring
              ? `⚠ ${extractCryptoBaseAsset(activeSymbol)} nằm trong danh sách Monitoring Binance! Nhấn để xem chi tiết`
              : 'Kiểm tra Market Cap, Vol 24h & Binance Monitoring'
          }
          data-testid="tool-coin-intel"
        >
          <Coins size={20} strokeWidth={1.7} />
          {isActiveCoinMonitoring && (
            <span
              className="pointer-events-none absolute right-[4px] top-[4px] h-[8px] w-[8px] animate-pulse rounded-full bg-[#F23645]"
              style={{ boxShadow: '0 0 0 2px var(--tv-bg-panel)' }}
              aria-label="Monitoring warning"
            />
          )}
        </button>
        {openFlyout === 'coin_intel' && (
          <CoinIntelPopover
            activeSymbol={activeSymbol}
            isCryptoActive={isCryptoActive}
            onSelectChartSymbol={(sym) => updatePane(activePaneId, { symbol: sym })}
            onClose={() => setOpenFlyout(null)}
          />
        )}
      </div>

      {/* Bottom Favorites toolbar toggle */}
      <div className="mt-auto flex h-[38px] w-[52px] items-center justify-center">
        <button
          className={`tv-btn tv-tool-btn h-[34px] w-[34px] rounded-[6px] ${
            showFavoritesToolbar ? 'tv-tool-magnet-active' : ''
          }`}
          onClick={toggleShowFavoritesToolbar}
          title={showFavoritesToolbar ? 'Hide Favorite Drawing Tools Toolbar' : 'Show Favorite Drawing Tools Toolbar'}
          data-testid="toggle-favorites-toolbar"
        >
          <StarIcon size={19} filled={showFavoritesToolbar} />
        </button>
      </div>
    </aside>
    </>
  );
};
