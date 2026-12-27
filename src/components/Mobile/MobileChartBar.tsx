import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  FolderOpen,
  LayoutGrid,
  Maximize2,
  MoreHorizontal,
  Pencil,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  ALL_INTERVAL_GROUPS,
  CHART_STYLES,
  INTERVAL_FULL_LABELS,
  INTERVAL_LABELS,
  INTERVAL_TV_SUBTITLE_LABELS,
} from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import {
  AlertClockIcon,
  IndicatorsIcon,
  StarIcon,
  TvUndoIcon,
} from '../icons/TvIcons';

interface MobileChartBarProps {
  onOpenDrawingSheet: () => void;
  onEnterImmersive: () => void;
  onScreenshot: () => void;
}

export const MobileChartBar: React.FC<MobileChartBarProps> = ({
  onOpenDrawingSheet,
  onEnterImmersive,
  onScreenshot,
}) => {
  const {
    activePane,
    activeTool,
    undoCount,
    undoDrawing,
    setSymbolSearchOpen,
    setActiveInterval,
    setActiveChartStyle,
    setIndicatorsModalOpen,
    openAlertModal,
    updatePane,
    showFavoritesToolbar,
    toggleShowFavoritesToolbar,
    showBuySellButtons,
    setShowBuySellButtons,
    magnetMode,
    toggleMagnetMode,
    lockDrawings,
    toggleLockDrawings,
    hideDrawings,
    toggleHideDrawings,
    savedLayouts,
    activeLayoutId,
    selectSavedLayout,
    toggleStarSavedLayout,
    setLayoutManagerOpen,
  } = useTradeStore(
    useShallow((s) => ({
      activePane: s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0],
      activeTool: s.activeTool,
      undoCount: s.undoStack.length,
      undoDrawing: s.undoDrawing,
      setSymbolSearchOpen: s.setSymbolSearchOpen,
      setActiveInterval: s.setActiveInterval,
      setActiveChartStyle: s.setActiveChartStyle,
      setIndicatorsModalOpen: s.setIndicatorsModalOpen,
      openAlertModal: s.openAlertModal,
      updatePane: s.updatePane,
      showFavoritesToolbar: s.showFavoritesToolbar,
      toggleShowFavoritesToolbar: s.toggleShowFavoritesToolbar,
      showBuySellButtons: s.showBuySellButtons,
      setShowBuySellButtons: s.setShowBuySellButtons,
      magnetMode: s.magnetMode,
      toggleMagnetMode: s.toggleMagnetMode,
      lockDrawings: s.lockDrawings,
      toggleLockDrawings: s.toggleLockDrawings,
      hideDrawings: s.hideDrawings,
      toggleHideDrawings: s.toggleHideDrawings,
      savedLayouts: s.savedLayouts,
      activeLayoutId: s.activeLayoutId,
      selectSavedLayout: s.selectSavedLayout,
      toggleStarSavedLayout: s.toggleStarSavedLayout,
      setLayoutManagerOpen: s.setLayoutManagerOpen,
    }))
  );

  const [tfSheetOpen, setTfSheetOpen] = useState(false);
  const [layoutSheetOpen, setLayoutSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  const activeLayout = savedLayouts.find((l) => l.id === activeLayoutId) ?? savedLayouts[0];
  const sortedLayouts = useMemo(
    () =>
      [...savedLayouts].sort((a, b) => {
        if (a.starred !== b.starred) return a.starred ? -1 : 1;
        return b.lastUsedAt - a.lastUsedAt;
      }),
    [savedLayouts]
  );

  const dismissSelectedDrawing = () => {
    const st = useTradeStore.getState();
    if (st.activeTool === 'cursor' && st.selectedDrawingId !== null) {
      st.setSelectedDrawingId(null);
    }
  };

  const isDrawingActive = activeTool !== 'cursor';

  return (
    <>
      <div
        className="relative z-30 flex h-[44px] w-full shrink-0 items-center justify-between px-2.5"
        style={{
          backgroundColor: 'var(--tv-bg-panel)',
          borderTop: '1px solid var(--tv-border-subtle)',
        }}
        onTouchStart={dismissSelectedDrawing}
        onMouseDown={dismissSelectedDrawing}
        data-testid="mobile-chart-bar"
      >
        {/* Left: Symbol + Timeframe + Layout */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 pr-1">
          <button
            type="button"
            onClick={() => setSymbolSearchOpen(true, 'chart')}
            className="min-w-0 max-w-[116px] truncate rounded px-1 py-1 text-[14.5px] font-semibold tracking-tight active:opacity-70"
            style={{ color: 'var(--tv-text-white)' }}
            data-testid="mobile-symbol-btn"
          >
            {activePane.symbol}
          </button>

          <button
            type="button"
            onClick={() => setTfSheetOpen(true)}
            className="shrink-0 rounded px-1.5 py-1 text-[14.5px] font-semibold uppercase active:opacity-70"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="mobile-tf-btn"
          >
            {INTERVAL_LABELS[activePane.interval]}
          </button>

          <button
            type="button"
            onClick={() => setLayoutSheetOpen(true)}
            className="flex min-w-0 max-w-[88px] items-center gap-1 rounded-[6px] px-2 py-1 text-[12.5px] font-medium active:opacity-70"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-subtle)',
              color: 'var(--tv-text-bright)',
            }}
            aria-label="Chọn layout"
            data-testid="mobile-layout-btn"
          >
            <LayoutGrid size={13} className="shrink-0" style={{ color: 'var(--tv-text-secondary)' }} />
            <span className="truncate">{activeLayout?.name || 'Layout'}</span>
          </button>
        </div>

        {/* Right: Draw, Indicators, More, Undo, Fullscreen */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onOpenDrawingSheet}
            className={`tv-btn h-[34px] w-[34px] rounded-[8px] ${isDrawingActive ? 'tv-btn-active' : ''}`}
            style={isDrawingActive ? { color: 'var(--tv-accent)' } : undefined}
            aria-label="Drawing tools"
            data-testid="mobile-draw-btn"
          >
            <Pencil size={19} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => setIndicatorsModalOpen(true)}
            className="tv-btn h-[34px] w-[34px] rounded-[8px]"
            aria-label="Indicators"
            data-testid="mobile-indicators-btn"
          >
            <IndicatorsIcon size={23} />
          </button>

          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            className="tv-btn h-[34px] w-[34px] rounded-[8px]"
            aria-label="Chart options"
            data-testid="mobile-more-btn"
          >
            <MoreHorizontal size={20} />
          </button>

          <button
            type="button"
            onClick={undoDrawing}
            disabled={undoCount === 0}
            className="tv-btn h-[34px] w-[34px] rounded-[8px] disabled:opacity-35"
            aria-label="Undo"
          >
            <TvUndoIcon size={20} />
          </button>

          <button
            type="button"
            onClick={onEnterImmersive}
            className="tv-btn h-[34px] w-[34px] rounded-[8px]"
            aria-label="Fullscreen chart"
            data-testid="mobile-fullscreen-btn"
          >
            <Maximize2 size={17} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Layout Bottom Sheet */}
      {layoutSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/60" onClick={() => setLayoutSheetOpen(false)} />
          <div
            className="relative flex max-h-[75dvh] flex-col overflow-hidden rounded-t-[16px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              borderTop: '1px solid var(--tv-border-strong)',
              paddingBottom: 'var(--sab)',
            }}
            data-testid="mobile-layout-sheet"
          >
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
                Chọn Layout
              </span>
              <button
                type="button"
                className="tv-btn h-8 w-8 rounded-full"
                onClick={() => setLayoutSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="overflow-y-auto px-3 pb-3">
              <div
                className="overflow-hidden rounded-[10px]"
                style={{ backgroundColor: 'var(--tv-bg-panel)' }}
              >
                {sortedLayouts.map((entry, idx) => {
                  const active = entry.id === activeLayoutId;
                  const primary =
                    entry.panes.find((p) => p.id === entry.activePaneId) ?? entry.panes[0];
                  const gridLabel =
                    entry.layout === '1'
                      ? '1 chart'
                      : entry.layout === '2x2'
                      ? '4 charts'
                      : '2 charts';
                  const subtitle = primary
                    ? `${primary.symbol}, ${INTERVAL_TV_SUBTITLE_LABELS[primary.interval]} · ${gridLabel} · ${entry.drawings.length} nét vẽ`
                    : `${gridLabel} · ${entry.drawings.length} nét vẽ`;
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center gap-2 px-2 py-2.5 active:bg-[var(--tv-bg-hover)]"
                      style={{
                        borderBottom:
                          idx < sortedLayouts.length - 1
                            ? '1px solid var(--tv-border-subtle)'
                            : 'none',
                      }}
                    >
                      <button
                        type="button"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full active:bg-[var(--tv-bg-hover)]"
                        style={{
                          color: entry.starred ? '#F2B705' : 'var(--tv-text-muted)',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStarSavedLayout(entry.id);
                        }}
                        aria-label={entry.starred ? 'Bỏ gắn sao' : 'Gắn sao'}
                      >
                        <StarIcon size={16} filled={entry.starred} />
                      </button>
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 pr-2 text-left"
                        onClick={() => {
                          selectSavedLayout(entry.id);
                          setLayoutSheetOpen(false);
                        }}
                        data-testid={`mobile-layout-item-${entry.id}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[14px] font-medium"
                            style={{
                              color: active ? 'var(--tv-accent)' : 'var(--tv-text-white)',
                            }}
                          >
                            {entry.name}
                          </div>
                          <div
                            className="mt-0.5 truncate text-[11.5px]"
                            style={{ color: 'var(--tv-text-secondary)' }}
                          >
                            {subtitle}
                          </div>
                        </div>
                        {active && (
                          <Check size={16} className="shrink-0" style={{ color: 'var(--tv-accent)' }} />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setLayoutSheetOpen(false);
                  setLayoutManagerOpen(true);
                }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-[10px] py-3 text-[13.5px] font-medium active:opacity-80"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-subtle)',
                }}
                data-testid="mobile-manage-layouts-btn"
              >
                <FolderOpen size={16} />
                <span>Quản lý / Tạo layout mới...</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Timeframe Bottom Sheet */}
      {tfSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/60" onClick={() => setTfSheetOpen(false)} />
          <div
            className="relative flex max-h-[75dvh] flex-col overflow-hidden rounded-t-[16px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              borderTop: '1px solid var(--tv-border-strong)',
              paddingBottom: 'var(--sab)',
            }}
          >
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
                Khung thời gian
              </span>
              <button
                type="button"
                className="tv-btn h-8 w-8 rounded-full"
                onClick={() => setTfSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="overflow-y-auto px-4 pb-4">
              {ALL_INTERVAL_GROUPS.map((group) => (
                <div key={group.label} className="mb-3 last:mb-0">
                  <div
                    className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {group.label}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {group.items.map((tf) => {
                      const active = activePane.interval === tf;
                      return (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => {
                            setActiveInterval(tf);
                            setTfSheetOpen(false);
                          }}
                          className="rounded-[8px] py-2.5 text-[13.5px] font-medium"
                          style={{
                            backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                            color: active ? '#ffffff' : 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-subtle)',
                          }}
                          title={INTERVAL_FULL_LABELS[tf]}
                        >
                          {INTERVAL_LABELS[tf]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* More Options Bottom Sheet */}
      {moreSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMoreSheetOpen(false)} />
          <div
            className="relative flex max-h-[82dvh] flex-col overflow-hidden rounded-t-[16px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              borderTop: '1px solid var(--tv-border-strong)',
              paddingBottom: 'var(--sab)',
            }}
          >
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
                Tùy chọn biểu đồ
              </span>
              <button
                type="button"
                className="tv-btn h-8 w-8 rounded-full"
                onClick={() => setMoreSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4 overflow-y-auto px-4 pb-5">
              {/* Quick actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    openAlertModal(
                      useTradeStore.getState().tickers[activePane.symbol]?.price ?? null,
                      {
                        symbol: activePane.symbol,
                        interval: activePane.interval,
                        sourcePaneId: activePane.id,
                      }
                    );
                  }}
                  className="flex items-center justify-center gap-2 rounded-[10px] py-2.5 text-[13px] font-medium"
                  style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-text-bright)' }}
                >
                  <AlertClockIcon size={20} />
                  <span>Tạo cảnh báo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onScreenshot();
                  }}
                  className="flex items-center justify-center gap-2 rounded-[10px] py-2.5 text-[13px] font-medium"
                  style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-text-bright)' }}
                >
                  <Camera size={18} />
                  <span>Chụp ảnh</span>
                </button>
              </div>

              {/* Chart Style */}
              <div>
                <div
                  className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Kiểu biểu đồ
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CHART_STYLES.map((cs) => {
                    const active = activePane.style === cs.id;
                    return (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => {
                          setActiveChartStyle(cs.id);
                          setMoreSheetOpen(false);
                        }}
                        className="rounded-[8px] px-2 py-2 text-[12.5px] font-medium"
                        style={{
                          backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                          color: active ? '#ffffff' : 'var(--tv-text-primary)',
                        }}
                      >
                        {cs.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Price Scale */}
              <div>
                <div
                  className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Thang giá
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    {
                      label: 'Auto',
                      active: activePane.autoScale,
                      onClick: () => updatePane(activePane.id, { autoScale: !activePane.autoScale }),
                    },
                    {
                      label: 'Log',
                      active: activePane.logScale,
                      onClick: () =>
                        updatePane(activePane.id, {
                          logScale: !activePane.logScale,
                          percentScale: !activePane.logScale ? false : activePane.percentScale,
                        }),
                    },
                    {
                      label: '%',
                      active: activePane.percentScale,
                      onClick: () =>
                        updatePane(activePane.id, {
                          percentScale: !activePane.percentScale,
                          logScale: !activePane.percentScale ? false : activePane.logScale,
                        }),
                    },
                    {
                      label: 'Invert',
                      active: activePane.invertScale,
                      onClick: () => updatePane(activePane.id, { invertScale: !activePane.invertScale }),
                    },
                  ].map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={s.onClick}
                      className="rounded-[8px] py-2 text-[12.5px] font-medium"
                      style={{
                        backgroundColor: s.active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                        color: s.active ? '#ffffff' : 'var(--tv-text-primary)',
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div
                className="overflow-hidden rounded-[10px]"
                style={{ backgroundColor: 'var(--tv-bg-panel)' }}
              >
                {[
                  {
                    label: 'Thanh vẽ yêu thích (nổi dọc)',
                    active: showFavoritesToolbar,
                    onClick: toggleShowFavoritesToolbar,
                  },
                  {
                    label: 'Nút Mua/Bán nhanh trên biểu đồ',
                    active: showBuySellButtons,
                    onClick: () => setShowBuySellButtons(!showBuySellButtons),
                  },
                  {
                    label: 'Chế độ Nam châm (Magnet)',
                    active: magnetMode,
                    onClick: toggleMagnetMode,
                  },
                  {
                    label: 'Khóa tất cả nét vẽ',
                    active: lockDrawings,
                    onClick: toggleLockDrawings,
                  },
                  {
                    label: 'Ẩn tất cả nét vẽ',
                    active: hideDrawings,
                    onClick: toggleHideDrawings,
                  },
                ].map((row, idx, arr) => (
                  <button
                    key={row.label}
                    type="button"
                    onClick={row.onClick}
                    className="flex w-full items-center justify-between px-3.5 py-3 text-left text-[13.5px]"
                    style={{
                      color: 'var(--tv-text-bright)',
                      borderBottom: idx < arr.length - 1 ? '1px solid var(--tv-border-subtle)' : 'none',
                    }}
                  >
                    <span>{row.label}</span>
                    {row.active && <Check size={16} style={{ color: 'var(--tv-accent)' }} />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
