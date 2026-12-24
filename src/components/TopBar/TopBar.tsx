import React, { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Camera,
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  Moon,
  Redo2,
  RotateCcw,
  Search,
  Sun,
  Undo2,
} from 'lucide-react';
import {
  ALL_INTERVAL_GROUPS,
  CHART_STYLES,
  FAVORITE_INTERVALS,
  INTERVAL_FULL_LABELS,
  INTERVAL_LABELS,
} from '../../constants/defaults';
import { APP_VERSION } from '../../constants/version';
import { useTradeStore } from '../../store/useTradeStore';
import type { ChartStyle, LayoutMode } from '../../types/trading';
import {
  AlertClockIcon,
  AreaChartIcon,
  BarsIcon,
  CandlesIcon,
  HollowCandlesIcon,
  IndicatorsIcon,
  Layout1Icon,
  Layout2HIcon,
  Layout2VIcon,
  Layout2x2Icon,
  LineChartIcon,
  TvLogoIcon,
} from '../icons/TvIcons';

function getStyleIcon(style: ChartStyle) {
  switch (style) {
    case 'bars':
      return <BarsIcon size={24} />;
    case 'candles':
      return <CandlesIcon size={24} />;
    case 'hollow':
      return <HollowCandlesIcon size={24} />;
    case 'line':
      return <LineChartIcon size={24} />;
    case 'area':
      return <AreaChartIcon size={24} />;
    case 'heikinAshi':
      return <CandlesIcon size={24} />;
  }
}

function getLayoutIcon(layout: LayoutMode) {
  switch (layout) {
    case '1':
      return <Layout1Icon size={22} />;
    case '2v':
      return <Layout2VIcon size={22} />;
    case '2h':
      return <Layout2HIcon size={22} />;
    case '2x2':
      return <Layout2x2Icon size={22} />;
  }
}

interface TopBarProps {
  onScreenshot: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onScreenshot }) => {
  const {
    theme,
    toggleTheme,
    layout,
    setLayout,
    syncCrosshair,
    setSyncCrosshair,
    activePaneId,
    panes,
    setActiveInterval,
    setActiveChartStyle,
    setSymbolSearchOpen,
    setIndicatorsModalOpen,
    openAlertModal,
    undoDrawing,
    redoDrawing,
    undoCount,
    redoCount,
    showBuySellButtons,
    setShowBuySellButtons,
    resetPaperAccount,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      toggleTheme: s.toggleTheme,
      layout: s.layout,
      setLayout: s.setLayout,
      syncCrosshair: s.syncCrosshair,
      setSyncCrosshair: s.setSyncCrosshair,
      activePaneId: s.activePaneId,
      panes: s.panes,
      setActiveInterval: s.setActiveInterval,
      setActiveChartStyle: s.setActiveChartStyle,
      setSymbolSearchOpen: s.setSymbolSearchOpen,
      setIndicatorsModalOpen: s.setIndicatorsModalOpen,
      openAlertModal: s.openAlertModal,
      undoDrawing: s.undoDrawing,
      redoDrawing: s.redoDrawing,
      undoCount: s.undoStack.length,
      redoCount: s.redoStack.length,
      showBuySellButtons: s.showBuySellButtons,
      setShowBuySellButtons: s.setShowBuySellButtons,
      resetPaperAccount: s.resetPaperAccount,
    }))
  );

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const [openMenu, setOpenMenu] = useState<'app' | 'tf' | 'style' | 'layout' | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  const divider = (
    <div
      className="mx-1 h-[22px] w-px shrink-0"
      style={{ backgroundColor: 'var(--tv-border)' }}
    />
  );

  const isCustomTf = !FAVORITE_INTERVALS.includes(activePane.interval);

  return (
    <header
      ref={menuRef}
      className="relative z-40 flex h-[42px] w-full shrink-0 items-center justify-between px-1.5"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      {/* Left group */}
      <div className="flex min-w-0 items-center gap-0.5">
        {/* App / Profile Menu */}
        <div className="relative">
          <button
            className="tv-btn h-[34px] w-[40px] px-1"
            onClick={() => setOpenMenu(openMenu === 'app' ? null : 'app')}
            title="TradeView Menu"
            aria-label="TradeView Menu"
          >
            <TvLogoIcon size={26} />
          </button>
          {openMenu === 'app' && (
            <div
              className="tv-modal-enter absolute left-0 top-[40px] z-50 w-[230px] rounded-md py-1.5 text-[13px]"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border-strong)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              <div
                className="flex items-center justify-between px-3 py-1.5 text-xs"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                  TradeView Supercharts
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{ backgroundColor: 'var(--tv-bg-active)', color: 'var(--tv-accent)' }}
                >
                  v{APP_VERSION}
                </span>
              </div>
              <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <button
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  toggleTheme();
                  setOpenMenu(null);
                }}
              >
                <span className="flex items-center gap-2">
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                  {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                </span>
              </button>
              <button
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                onClick={() => setShowBuySellButtons(!showBuySellButtons)}
              >
                <span>Buy/Sell buttons</span>
                {showBuySellButtons && <Check size={14} style={{ color: 'var(--tv-accent)' }} />}
              </button>
              <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-down)' }}
                onClick={() => {
                  resetPaperAccount();
                  setOpenMenu(null);
                }}
              >
                <RotateCcw size={14} />
                Reset Paper Account
              </button>
            </div>
          )}
        </div>

        {/* Symbol Search */}
        <button
          className="tv-btn h-[34px] gap-1.5 px-2 text-[14px] font-semibold tracking-tight"
          onClick={() => setSymbolSearchOpen(true)}
          title="Symbol Search ( / )"
          data-testid="topbar-symbol-btn"
        >
          <Search size={17} style={{ color: 'var(--tv-text-secondary)' }} />
          <span style={{ color: 'var(--tv-text-bright)' }}>{activePane.symbol}</span>
        </button>

        {divider}

        {/* Timeframe buttons */}
        <div className="flex items-center gap-0.5">
          {FAVORITE_INTERVALS.map((tf) => {
            const active = activePane.interval === tf;
            return (
              <button
                key={tf}
                className={`tv-btn h-[32px] px-1.5 text-[13px] font-medium ${active ? 'tv-btn-active' : ''}`}
                onClick={() => setActiveInterval(tf)}
                title={INTERVAL_FULL_LABELS[tf]}
              >
                {INTERVAL_LABELS[tf]}
              </button>
            );
          })}
          <div className="relative">
            <button
              className={`tv-btn h-[32px] px-1 text-[12px] ${isCustomTf ? 'tv-btn-active' : ''}`}
              onClick={() => setOpenMenu(openMenu === 'tf' ? null : 'tf')}
              title="More intervals"
            >
              {isCustomTf && <span className="mr-0.5 font-medium">{INTERVAL_LABELS[activePane.interval]}</span>}
              <ChevronDown size={13} />
            </button>
            {openMenu === 'tf' && (
              <div
                className="tv-modal-enter absolute left-0 top-[40px] z-50 w-[180px] rounded-md py-1.5"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border-strong)',
                  boxShadow: 'var(--tv-shadow)',
                }}
              >
                {ALL_INTERVAL_GROUPS.map((group) => (
                  <div key={group.label} className="mb-1 last:mb-0">
                    <div
                      className="px-3 py-1 text-[10px] font-semibold tracking-wider"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      {group.label}
                    </div>
                    {group.items.map((tf) => (
                      <button
                        key={tf}
                        className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)] ${
                          activePane.interval === tf ? 'font-semibold' : ''
                        }`}
                        style={{
                          color:
                            activePane.interval === tf
                              ? 'var(--tv-accent)'
                              : 'var(--tv-text-primary)',
                        }}
                        onClick={() => {
                          setActiveInterval(tf);
                          setOpenMenu(null);
                        }}
                      >
                        <span>{INTERVAL_FULL_LABELS[tf]}</span>
                        {activePane.interval === tf && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {divider}

        {/* Chart Style */}
        <div className="relative">
          <button
            className="tv-btn h-[34px] gap-0.5 px-1.5"
            onClick={() => setOpenMenu(openMenu === 'style' ? null : 'style')}
            title="Chart style"
          >
            {getStyleIcon(activePane.style)}
            <ChevronDown size={12} style={{ color: 'var(--tv-text-secondary)' }} />
          </button>
          {openMenu === 'style' && (
            <div
              className="tv-modal-enter absolute left-0 top-[40px] z-50 w-[180px] rounded-md py-1"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border-strong)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              {CHART_STYLES.map((cs) => (
                <button
                  key={cs.id}
                  className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color:
                      activePane.style === cs.id
                        ? 'var(--tv-accent)'
                        : 'var(--tv-text-primary)',
                  }}
                  onClick={() => {
                    setActiveChartStyle(cs.id);
                    setOpenMenu(null);
                  }}
                >
                  {getStyleIcon(cs.id)}
                  <span className="flex-1">{cs.label}</span>
                  {activePane.style === cs.id && <Check size={13} />}
                </button>
              ))}
            </div>
          )}
        </div>

        {divider}

        {/* Indicators */}
        <button
          className="tv-btn h-[34px] gap-1.5 px-2 text-[13px] font-medium"
          onClick={() => setIndicatorsModalOpen(true)}
          title="Indicators, Metrics & Strategies"
          data-testid="topbar-indicators-btn"
        >
          <IndicatorsIcon size={24} />
          <span className="hidden sm:inline">Indicators</span>
        </button>

        {/* Alert */}
        <button
          className="tv-btn h-[34px] gap-1.5 px-2 text-[13px] font-medium"
          onClick={() =>
            openAlertModal(useTradeStore.getState().tickers[activePane.symbol]?.price ?? null)
          }
          title="Create Alert ( Alt+A )"
          data-testid="topbar-alert-btn"
        >
          <AlertClockIcon size={24} />
          <span className="hidden md:inline">Alert</span>
        </button>

        {divider}

        {/* Undo / Redo */}
        <button
          className="tv-btn h-[32px] w-[32px] disabled:opacity-35"
          disabled={undoCount === 0}
          onClick={undoDrawing}
          title="Undo drawing ( Ctrl+Z )"
        >
          <Undo2 size={18} />
        </button>
        <button
          className="tv-btn h-[32px] w-[32px] disabled:opacity-35"
          disabled={redoCount === 0}
          onClick={redoDrawing}
          title="Redo drawing ( Ctrl+Y )"
        >
          <Redo2 size={18} />
        </button>
      </div>

      {/* Right group */}
      <div className="flex shrink-0 items-center gap-0.5">
        {/* Multi-chart Layout */}
        <div className="relative">
          <button
            className="tv-btn h-[34px] gap-0.5 px-1.5"
            onClick={() => setOpenMenu(openMenu === 'layout' ? null : 'layout')}
            title="Select layout"
            data-testid="topbar-layout-btn"
          >
            {getLayoutIcon(layout)}
            <ChevronDown size={12} style={{ color: 'var(--tv-text-secondary)' }} />
          </button>
          {openMenu === 'layout' && (
            <div
              className="tv-modal-enter absolute right-0 top-[40px] z-50 w-[190px] rounded-md p-2"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border-strong)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              <div
                className="mb-1.5 px-1 text-[10px] font-semibold tracking-wider"
                style={{ color: 'var(--tv-text-muted)' }}
              >
                LAYOUT
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['1', '2v', '2h', '2x2'] as LayoutMode[]).map((mode) => (
                  <button
                    key={mode}
                    className={`tv-btn h-[34px] flex-col ${layout === mode ? 'tv-btn-active' : ''}`}
                    style={{
                      border: `1px solid ${layout === mode ? 'var(--tv-accent)' : 'var(--tv-border)'}`,
                    }}
                    onClick={() => {
                      setLayout(mode);
                      setOpenMenu(null);
                    }}
                    title={`Layout ${mode}`}
                    data-testid={`layout-option-${mode}`}
                  >
                    {getLayoutIcon(mode)}
                  </button>
                ))}
              </div>
              <div className="my-2 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <label className="flex cursor-pointer items-center justify-between px-1 py-1 text-[12px]">
                <span>Sync crosshair</span>
                <input
                  type="checkbox"
                  checked={syncCrosshair}
                  onChange={(e) => setSyncCrosshair(e.target.checked)}
                  className="accent-[#2962FF]"
                />
              </label>
            </div>
          )}
        </div>

        {/* Theme toggle */}
        <button
          className="tv-btn h-[34px] w-[34px]"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          data-testid="topbar-theme-btn"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        {/* Fullscreen */}
        <button
          className="tv-btn h-[34px] w-[34px]"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}
        >
          {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>

        {/* Screenshot */}
        <button
          className="tv-btn h-[34px] w-[34px]"
          onClick={onScreenshot}
          title="Take a snapshot"
        >
          <Camera size={18} />
        </button>

        {/* Version badge */}
        <span
          className="ml-1 hidden rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums lg:inline-block"
          style={{
            color: 'var(--tv-text-secondary)',
            border: '1px solid var(--tv-border)',
          }}
        >
          v{APP_VERSION}
        </span>
      </div>
    </header>
  );
};
