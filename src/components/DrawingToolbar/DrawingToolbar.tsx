import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTradeStore } from '../../store/useTradeStore';
import type { DrawingTool } from '../../types/trading';
import {
  CrosshairIcon,
  ExtendedLineIcon,
  EyeIcon,
  FibRetracementIcon,
  HorizontalLineIcon,
  LockIcon,
  MagnetIcon,
  MeasureIcon,
  RayIcon,
  RectangleIcon,
  StayInDrawingIcon,
  TextToolIcon,
  TrashIcon,
  TrendLineIcon,
  VerticalLineIcon,
} from '../icons/TvIcons';

const LINE_TOOLS: { tool: DrawingTool; label: string; shortcut?: string; icon: React.ReactNode }[] = [
  { tool: 'trendline', label: 'Trend Line', shortcut: 'Alt+T', icon: <TrendLineIcon size={20} /> },
  { tool: 'ray', label: 'Ray', icon: <RayIcon size={20} /> },
  { tool: 'extended', label: 'Extended Line', icon: <ExtendedLineIcon size={20} /> },
  { tool: 'hline', label: 'Horizontal Line', shortcut: 'Alt+H', icon: <HorizontalLineIcon size={20} /> },
  { tool: 'vline', label: 'Vertical Line', icon: <VerticalLineIcon size={20} /> },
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
    clearDrawingsForSymbol,
    clearPaneIndicators,
    activePaneId,
    panes,
  } = useTradeStore();

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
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

  return (
    <aside
      ref={toolbarRef}
      className="relative z-30 flex w-[50px] shrink-0 flex-col items-center gap-0.5 py-1.5"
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

      {/* Trend Line Group */}
      <div className="group relative flex items-center">
        <button
          className={btnCls(isLineActive)}
          onClick={() => setActiveTool(lastLineTool)}
          title={LINE_TOOLS.find((l) => l.tool === lastLineTool)?.label ?? 'Trend Line'}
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
          title="More line tools"
          data-testid="tool-line-flyout-btn"
        >
          <ChevronRight size={10} />
        </button>
        {openFlyout === 'lines' && (
          <div
            className="tv-modal-enter absolute left-[48px] top-0 z-50 w-[205px] rounded-md py-1"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            {LINE_TOOLS.map((item) => (
              <button
                key={item.tool}
                className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)] ${
                  activeTool === item.tool ? 'font-medium' : ''
                }`}
                style={{
                  color:
                    activeTool === item.tool
                      ? 'var(--tv-accent)'
                      : 'var(--tv-text-primary)',
                }}
                onClick={() => {
                  setLastLineTool(item.tool);
                  setActiveTool(item.tool);
                  setOpenFlyout(null);
                }}
              >
                {item.icon}
                <span className="flex-1">{item.label}</span>
                {item.shortcut && (
                  <span className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                    {item.shortcut}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Fib Retracement */}
      <button
        className={btnCls(activeTool === 'fibonacci')}
        onClick={() => setActiveTool('fibonacci')}
        title="Fib Retracement ( Alt+F )"
        data-testid="tool-fibonacci"
      >
        <FibRetracementIcon size={22} />
      </button>

      {/* Rectangle */}
      <button
        className={btnCls(activeTool === 'rectangle')}
        onClick={() => setActiveTool('rectangle')}
        title="Rectangle"
        data-testid="tool-rectangle"
      >
        <RectangleIcon size={22} />
      </button>

      {/* Text */}
      <button
        className={btnCls(activeTool === 'text')}
        onClick={() => setActiveTool('text')}
        title="Text"
        data-testid="tool-text"
      >
        <TextToolIcon size={22} />
      </button>

      <div className="my-1.5 h-px w-[24px]" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Measure */}
      <button
        className={btnCls(activeTool === 'measure')}
        onClick={() => setActiveTool('measure')}
        title="Measure"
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
                clearDrawingsForSymbol(activePane.symbol);
                setOpenFlyout(null);
              }}
            >
              Remove drawings
            </button>
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                clearPaneIndicators(activePane.id);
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
                clearDrawingsForSymbol(activePane.symbol);
                clearPaneIndicators(activePane.id);
                setOpenFlyout(null);
              }}
            >
              Remove all
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
