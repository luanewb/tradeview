import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import type { DrawingTool, FavoriteDrawingTool } from '../../types/trading';
import {
  CrossLineIcon,
  CrosshairIcon,
  ExtendedLineIcon,
  EyeIcon,
  FibRetracementIcon,
  HorizontalLineIcon,
  HorizontalRayIcon,
  InfoLineIcon,
  LockIcon,
  MagnetIcon,
  MeasureIcon,
  RayIcon,
  RectangleIcon,
  StarIcon,
  StayInDrawingIcon,
  TextToolIcon,
  TrashIcon,
  TrendAngleIcon,
  TrendLineIcon,
  VerticalLineIcon,
} from '../icons/TvIcons';

const LINE_TOOLS: {
  tool: FavoriteDrawingTool;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
}[] = [
  { tool: 'trendline', label: 'Trendline', shortcut: 'Alt + T', icon: <TrendLineIcon size={20} /> },
  { tool: 'ray', label: 'Ray', icon: <RayIcon size={20} /> },
  { tool: 'infoline', label: 'Info line', icon: <InfoLineIcon size={20} /> },
  { tool: 'extended', label: 'Extended line', icon: <ExtendedLineIcon size={20} /> },
  { tool: 'trendangle', label: 'Trend angle', icon: <TrendAngleIcon size={20} /> },
  { tool: 'hline', label: 'Horizontal line', shortcut: 'Alt + H', icon: <HorizontalLineIcon size={20} /> },
  { tool: 'hray', label: 'Horizontal ray', shortcut: 'Alt + J', icon: <HorizontalRayIcon size={20} /> },
  { tool: 'vline', label: 'Vertical line', shortcut: 'Alt + V', icon: <VerticalLineIcon size={20} /> },
  { tool: 'crossline', label: 'Crossline', shortcut: 'Alt + C', icon: <CrossLineIcon size={20} /> },
];

export const DrawingToolbar: React.FC = () => {
  const {
    activeTool,
    setActiveTool,
    magnetMode,
    toggleMagnetMode,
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
        activePaneId: s.activePaneId,
        activeSymbol: pane.symbol,
      };
    })
  );

  const [lastLineTool, setLastLineTool] = useState<DrawingTool>('trendline');
  const [openFlyout, setOpenFlyout] = useState<'lines' | 'trash' | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (LINE_TOOLS.some((l) => l.tool === activeTool)) {
      setLastLineTool(activeTool);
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

  const lineIcon =
    LINE_TOOLS.find((l) => l.tool === lastLineTool)?.icon ?? <TrendLineIcon size={22} />;
  const isLineActive = LINE_TOOLS.some((l) => l.tool === activeTool);

  const btnCls = (active: boolean) =>
    `tv-btn relative h-[34px] w-[36px] ${active ? 'tv-btn-active' : ''}`;

  const handleStarContext = (e: React.MouseEvent, tool: FavoriteDrawingTool) => {
    e.preventDefault();
    toggleFavoriteTool(tool);
  };

  return (
    <aside
      ref={toolbarRef}
      className="relative z-40 flex w-[50px] shrink-0 flex-col items-center gap-0.5 py-1.5"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      {/* Crosshair */}
      <button
        className={btnCls(activeTool === 'cursor')}
        onClick={() => setActiveTool('cursor')}
        title="Crosshair ( Esc )"
        data-testid="tool-cursor"
      >
        <CrosshairIcon size={22} />
      </button>

      {/* Trend Line Group (All 9 TradingView LINES) */}
      <div className="group relative flex items-center">
        <button
          className={btnCls(isLineActive)}
          onClick={() => setActiveTool(lastLineTool)}
          title={LINE_TOOLS.find((l) => l.tool === lastLineTool)?.label ?? 'Trendline'}
          data-testid="tool-line-group"
        >
          {lineIcon}
        </button>
        <button
          className="absolute -right-[6px] flex h-[28px] w-[10px] items-center justify-center rounded-sm opacity-0 transition-opacity group-hover:opacity-100"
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
          <ChevronRight size={10} />
        </button>

        {openFlyout === 'lines' && (
          <div
            className="tv-modal-enter absolute left-[48px] top-0 z-50 w-[258px] rounded-md py-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="lines-flyout-menu"
          >
            <div
              className="px-3 pb-1 pt-0.5 text-[10px] font-semibold tracking-wider"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              LINES
            </div>
            {LINE_TOOLS.map((item) => {
              const isFav = favoriteTools.includes(item.tool);
              const isCur = activeTool === item.tool;
              return (
                <div
                  key={item.tool}
                  className="group/row flex cursor-pointer items-center gap-2.5 px-3 py-[6px] text-[13px] transition-colors hover:bg-[var(--tv-bg-hover)]"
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
                  <span className="shrink-0">{item.icon}</span>
                  <span className="flex-1 truncate font-medium">{item.label}</span>
                  {item.shortcut && (
                    <span
                      className="shrink-0 text-[11px]"
                      style={{ color: 'var(--tv-text-muted)' }}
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
                    <StarIcon size={15} filled={isFav} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fib Retracement */}
      <button
        className={btnCls(activeTool === 'fibonacci')}
        onClick={() => setActiveTool('fibonacci')}
        onContextMenu={(e) => handleStarContext(e, 'fibonacci')}
        title="Fib Retracement ( Alt+F ) · Right-click to ★ Favorite"
        data-testid="tool-fibonacci"
      >
        <FibRetracementIcon size={22} />
      </button>

      {/* Rectangle */}
      <button
        className={btnCls(activeTool === 'rectangle')}
        onClick={() => setActiveTool('rectangle')}
        onContextMenu={(e) => handleStarContext(e, 'rectangle')}
        title="Rectangle · Right-click to ★ Favorite"
        data-testid="tool-rectangle"
      >
        <RectangleIcon size={22} />
      </button>

      {/* Text */}
      <button
        className={btnCls(activeTool === 'text')}
        onClick={() => setActiveTool('text')}
        onContextMenu={(e) => handleStarContext(e, 'text')}
        title="Text · Right-click to ★ Favorite"
        data-testid="tool-text"
      >
        <TextToolIcon size={22} />
      </button>

      <div className="my-1.5 h-px w-[24px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Measure */}
      <button
        className={btnCls(activeTool === 'measure')}
        onClick={() => setActiveTool('measure')}
        onContextMenu={(e) => handleStarContext(e, 'measure')}
        title="Measure · Right-click to ★ Favorite"
        data-testid="tool-measure"
      >
        <MeasureIcon size={22} />
      </button>

      <div className="my-1.5 h-px w-[24px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Magnet */}
      <button
        className={btnCls(magnetMode)}
        onClick={toggleMagnetMode}
        title="Weak Magnet Mode"
      >
        <MagnetIcon size={22} />
      </button>

      {/* Stay in Drawing Mode */}
      <button
        className={btnCls(stayInDrawingMode)}
        onClick={toggleStayInDrawingMode}
        title="Stay in Drawing Mode"
      >
        <StayInDrawingIcon size={22} />
      </button>

      {/* Lock all drawings */}
      <button
        className={btnCls(lockDrawings)}
        onClick={toggleLockDrawings}
        title="Lock All Drawing Tools"
      >
        <LockIcon size={22} locked={lockDrawings} />
      </button>

      {/* Hide all drawings */}
      <button
        className={btnCls(hideDrawings)}
        onClick={toggleHideDrawings}
        title="Hide All Drawings"
      >
        <EyeIcon size={22} hidden={hideDrawings} />
      </button>

      <div className="my-1.5 h-px w-[24px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Remove / Trash */}
      <div className="relative">
        <button
          className="tv-btn h-[34px] w-[36px]"
          onClick={() => setOpenFlyout(openFlyout === 'trash' ? null : 'trash')}
          title="Remove objects"
        >
          <TrashIcon size={22} />
        </button>
        {openFlyout === 'trash' && (
          <div
            className="tv-modal-enter absolute bottom-0 left-[48px] z-50 w-[190px] rounded-md py-1"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                clearDrawingsForSymbol(activeSymbol);
                setOpenFlyout(null);
              }}
            >
              Remove drawings
            </button>
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                clearPaneIndicators(activePaneId);
                setOpenFlyout(null);
              }}
            >
              Remove indicators
            </button>
            <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)]"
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

      {/* Bottom Favorites toolbar toggle */}
      <button
        className={`tv-btn mt-auto h-[34px] w-[36px] ${showFavoritesToolbar ? 'tv-btn-active' : ''}`}
        onClick={toggleShowFavoritesToolbar}
        title={showFavoritesToolbar ? 'Hide Favorite Drawing Tools Toolbar' : 'Show Favorite Drawing Tools Toolbar'}
        data-testid="toggle-favorites-toolbar"
      >
        <StarIcon size={19} filled={showFavoritesToolbar} />
      </button>
    </aside>
  );
};
