import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DRAWING_COLORS, INDICATOR_CATALOG } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';

export const IndicatorSettingsModal: React.FC = () => {
  const { editingIndicator, setEditingIndicator, panes, updateIndicator } = useTradeStore();
  const [params, setParams] = useState<Record<string, number>>({});
  const [color, setColor] = useState('#2962FF');

  const pane = editingIndicator
    ? panes.find((p) => p.id === editingIndicator.paneId)
    : undefined;
  const indicator = pane?.indicators.find(
    (i) => i.id === editingIndicator?.indicatorId
  );

  useEffect(() => {
    if (indicator) {
      setParams({ ...indicator.params });
      setColor(indicator.color);
    }
  }, [indicator]);

  if (!editingIndicator || !pane || !indicator) return null;
  const meta = INDICATOR_CATALOG.find((m) => m.type === indicator.type);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateIndicator(pane.id, indicator.id, { params, color });
    setEditingIndicator(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setEditingIndicator(null)}
    >
      <form
        onSubmit={handleSave}
        className="tv-modal-enter w-[92vw] max-w-[340px] overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <span className="text-[14px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            {meta?.name ?? indicator.type}
          </span>
          <button
            type="button"
            className="tv-btn h-6 w-6"
            onClick={() => setEditingIndicator(null)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-4 text-[12.5px]">
          {Object.entries(params).map(([key, val]) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <label className="capitalize" style={{ color: 'var(--tv-text-secondary)' }}>
                {key}
              </label>
              <input
                type="number"
                step="any"
                min="1"
                value={val}
                onChange={(e) =>
                  setParams((prev) => ({
                    ...prev,
                    [key]: Number(e.target.value) || 1,
                  }))
                }
                className="h-[30px] w-[110px] rounded px-2 text-right tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />
            </div>
          ))}

          <div>
            <label className="mb-1.5 block" style={{ color: 'var(--tv-text-secondary)' }}>
              Color
            </label>
            <div className="flex flex-wrap gap-2">
              {DRAWING_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="h-6 w-6 rounded"
                  style={{
                    backgroundColor: c,
                    outline: color === c ? '2px solid #FFFFFF' : 'none',
                    outlineOffset: '2px',
                  }}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </div>
        </div>

        <div
          className="flex justify-end gap-2 px-4 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            className="rounded px-3 py-1 text-[12px] hover:bg-[var(--tv-bg-hover)]"
            style={{ border: '1px solid var(--tv-border-strong)' }}
            onClick={() => setEditingIndicator(null)}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded px-4 py-1 text-[12px] font-semibold text-white"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            Ok
          </button>
        </div>
      </form>
    </div>
  );
};
