import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import { INDICATOR_CATALOG } from '../../constants/defaults';
import { DRAWING_TOOL_NAMES, getPositionRR, isPositionTool } from '../../constants/drawingTools';
import { useTradeStore } from '../../store/useTradeStore';
import { AlertClockIcon } from '../icons/TvIcons';

export const ObjectTreePanel: React.FC = () => {
  const {
    activePaneId,
    panes,
    drawings,
    toggleIndicatorVisibility,
    removeIndicator,
    openAlertModal,
    updateDrawing,
    deleteDrawing,
    setSelectedDrawingId,
    selectedDrawingId,
  } = useTradeStore(
    useShallow((s) => ({
      activePaneId: s.activePaneId,
      panes: s.panes,
      drawings: s.drawings,
      toggleIndicatorVisibility: s.toggleIndicatorVisibility,
      removeIndicator: s.removeIndicator,
      openAlertModal: s.openAlertModal,
      updateDrawing: s.updateDrawing,
      deleteDrawing: s.deleteDrawing,
      setSelectedDrawingId: s.setSelectedDrawingId,
      selectedDrawingId: s.selectedDrawingId,
    }))
  );

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const paneDrawings = drawings.filter((d) => d.symbol === activePane.symbol);

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex h-[38px] shrink-0 items-center justify-between px-3"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <span className="text-[13px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
          Object Tree
        </span>
        <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
          {activePane.symbol}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2 text-[12px]">
        <div
          className="mb-1 px-1.5 text-[10px] font-semibold tracking-wider"
          style={{ color: 'var(--tv-text-muted)' }}
        >
          INDICATORS ({activePane.indicators.length})
        </div>
        {activePane.indicators.length === 0 ? (
          <div className="mb-3 px-1.5 py-1 text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
            No indicators added
          </div>
        ) : (
          <div className="mb-3 flex flex-col gap-0.5">
            {activePane.indicators.map((ind) => {
              const meta = INDICATOR_CATALOG.find((m) => m.type === ind.type);
              return (
                <div
                  key={ind.id}
                  className="flex items-center justify-between rounded px-2 py-1.5 hover:bg-[var(--tv-bg-hover)]"
                >
                  <span className="truncate font-medium">
                    {ind.type === 'PINE'
                      ? ind.pineName || 'Pine Script'
                      : `${meta?.shortName ?? ind.type} ${Object.values(ind.params).join(' ')}`.trim()}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      className="tv-btn h-5 w-5"
                      title="Add alert"
                      onClick={() =>
                        openAlertModal(useTradeStore.getState().tickers[activePane.symbol]?.price ?? null, {
                          symbol: activePane.symbol,
                          interval: activePane.interval,
                          sourcePaneId: activePane.id,
                          sourceIndicatorId: ind.id,
                        })
                      }
                    >
                      <AlertClockIcon size={14} />
                    </button>
                    <button
                      className="tv-btn h-5 w-5"
                      onClick={() => toggleIndicatorVisibility(activePane.id, ind.id)}
                    >
                      {ind.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                    <button
                      className="tv-btn h-5 w-5"
                      style={{ color: 'var(--tv-down)' }}
                      onClick={() => removeIndicator(activePane.id, ind.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          className="mb-1 px-1.5 text-[10px] font-semibold tracking-wider"
          style={{ color: 'var(--tv-text-muted)' }}
        >
          DRAWINGS ({paneDrawings.length})
        </div>
        {paneDrawings.length === 0 ? (
          <div className="px-1.5 py-1 text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
            No drawings on {activePane.symbol}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {paneDrawings.map((d) => (
              <div
                key={d.id}
                className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 hover:bg-[var(--tv-bg-hover)]"
                style={{
                  backgroundColor:
                    selectedDrawingId === d.id ? 'var(--tv-bg-active)' : undefined,
                }}
                onClick={() => setSelectedDrawingId(d.id)}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{
                      backgroundColor:
                        d.tool === 'long_position'
                          ? (d.profitColor ?? '#089981')
                          : d.tool === 'short_position'
                          ? (d.stopColor ?? '#F23645')
                          : d.color,
                    }}
                  />
                  <span className="truncate">
                    {DRAWING_TOOL_NAMES[d.tool] ?? d.tool}
                    {isPositionTool(d.tool) && getPositionRR(d) !== null
                      ? ` (${getPositionRR(d)!.toFixed(1)}R)`
                      : ''}
                  </span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    className="tv-btn h-5 w-5"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateDrawing(d.id, { visible: !d.visible });
                    }}
                  >
                    {d.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button
                    className="tv-btn h-5 w-5"
                    style={{ color: 'var(--tv-down)' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteDrawing(d.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
