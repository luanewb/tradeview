import React, { useState } from 'react';
import {
  Camera,
  Check,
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
} from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import {
  AlertClockIcon,
  IndicatorsIcon,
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
    }))
  );

  const [tfSheetOpen, setTfSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  const isDrawingActive = activeTool !== 'cursor';

  return (
    <>
      <div
        className="relative z-30 flex h-[44px] w-full shrink-0 items-center justify-between px-3"
        style={{
          backgroundColor: 'var(--tv-bg-panel)',
          borderTop: '1px solid var(--tv-border-subtle)',
        }}
        data-testid="mobile-chart-bar"
      >
        {/* Left: Symbol + Timeframe */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setSymbolSearchOpen(true, 'chart')}
            className="max-w-[132px] truncate rounded px-1 py-1 text-[15px] font-semibold tracking-tight active:opacity-70"
            style={{ color: 'var(--tv-text-white)' }}
            data-testid="mobile-symbol-btn"
          >
            {activePane.symbol}
          </button>

          <button
            type="button"
            onClick={() => setTfSheetOpen(true)}
            className="rounded px-1.5 py-1 text-[15px] font-semibold uppercase active:opacity-70"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="mobile-tf-btn"
          >
            {INTERVAL_LABELS[activePane.interval]}
          </button>
        </div>

        {/* Right: Draw, Indicators, More, Undo, Fullscreen */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenDrawingSheet}
            className={`tv-btn h-[36px] w-[36px] rounded-[8px] ${isDrawingActive ? 'tv-btn-active' : ''}`}
            style={isDrawingActive ? { color: 'var(--tv-accent)' } : undefined}
            aria-label="Drawing tools"
            data-testid="mobile-draw-btn"
          >
            <Pencil size={20} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => setIndicatorsModalOpen(true)}
            className="tv-btn h-[36px] w-[36px] rounded-[8px]"
            aria-label="Indicators"
            data-testid="mobile-indicators-btn"
          >
            <IndicatorsIcon size={24} />
          </button>

          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            className="tv-btn h-[36px] w-[36px] rounded-[8px]"
            aria-label="Chart options"
            data-testid="mobile-more-btn"
          >
            <MoreHorizontal size={21} />
          </button>

          <button
            type="button"
            onClick={undoDrawing}
            disabled={undoCount === 0}
            className="tv-btn h-[36px] w-[36px] rounded-[8px] disabled:opacity-35"
            aria-label="Undo"
          >
            <TvUndoIcon size={21} />
          </button>

          <button
            type="button"
            onClick={onEnterImmersive}
            className="tv-btn h-[36px] w-[36px] rounded-[8px]"
            aria-label="Fullscreen chart"
            data-testid="mobile-fullscreen-btn"
          >
            <Maximize2 size={18} strokeWidth={1.8} />
          </button>
        </div>
      </div>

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
