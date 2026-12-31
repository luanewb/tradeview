import React, { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import { ChartPane, type ChartPaneHandle } from '../ChartPane/ChartPane';

interface MultiChartGridProps {
  paneRefs: React.MutableRefObject<Record<string, ChartPaneHandle | null>>;
}

export const MultiChartGrid: React.FC<MultiChartGridProps> = ({ paneRefs }) => {
  const { layout, panes, activePaneId } = useTradeStore(
    useShallow((s) => ({
      layout: s.layout,
      panes: s.panes,
      activePaneId: s.activePaneId,
    }))
  );
  const refCallbacksRef = useRef<Map<string, (instance: ChartPaneHandle | null) => void>>(new Map());

  const getPaneRefCallback = (paneId: string) => {
    let cb = refCallbacksRef.current.get(paneId);
    if (!cb) {
      cb = (instance) => {
        paneRefs.current[paneId] = instance;
      };
      refCallbacksRef.current.set(paneId, cb);
    }
    return cb;
  };

  const visibleCount = layout === '1' ? 1 : layout === '2x2' ? 4 : 2;
  const visiblePanes = panes.slice(0, visibleCount);

  const gridClass =
    layout === '1'
      ? 'grid-cols-1 grid-rows-1'
      : layout === '2v'
      ? 'grid-cols-2 grid-rows-1'
      : layout === '2h'
      ? 'grid-cols-1 grid-rows-2'
      : 'grid-cols-2 grid-rows-2';

  return (
    <div
      className={`grid h-full min-h-0 w-full min-w-0 flex-1 gap-[4px] ${gridClass}`}
      style={{ backgroundColor: 'var(--tv-gutter)' }}
    >
      {visiblePanes.map((pane) => (
        <ChartPane
          key={pane.id}
          ref={getPaneRefCallback(pane.id)}
          pane={pane}
          isActive={pane.id === activePaneId}
          showActiveBorder={visibleCount > 1}
        />
      ))}
    </div>
  );
};
