import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { DRAWING_COLORS, INDICATOR_CATALOG } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import { parsePineHeader } from '../../utils/pineEngine';

const SOURCE_OPTIONS = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'];

export const IndicatorSettingsModal: React.FC = () => {
  const { editingIndicator, setEditingIndicator, panes, updateIndicator } = useTradeStore();
  const [params, setParams] = useState<Record<string, number>>({});
  const [pineInputs, setPineInputs] = useState<Record<string, number | boolean | string>>({});
  const [color, setColor] = useState('#2962FF');
  const [secondaryColor, setSecondaryColor] = useState<string | undefined>(undefined);

  const pane = editingIndicator
    ? panes.find((p) => p.id === editingIndicator.paneId)
    : undefined;
  const indicator = pane?.indicators.find(
    (i) => i.id === editingIndicator?.indicatorId
  );

  const pineMeta = useMemo(() => {
    if (indicator?.type !== 'PINE' || !indicator.pineCode) return null;
    return parsePineHeader(indicator.pineCode);
  }, [indicator?.type, indicator?.pineCode]);

  useEffect(() => {
    if (indicator) {
      setParams({ ...indicator.params });
      setColor(indicator.color);
      setSecondaryColor(indicator.secondaryColor);
      if (indicator.type === 'PINE' && indicator.pineCode) {
        const meta = parsePineHeader(indicator.pineCode);
        const initial: Record<string, number | boolean | string> = {};
        for (const inp of meta.inputs) {
          initial[inp.id] =
            indicator.pineInputs && indicator.pineInputs[inp.id] !== undefined
              ? indicator.pineInputs[inp.id]
              : inp.defaultValue;
        }
        setPineInputs(initial);
      } else {
        setPineInputs({});
      }
    }
  }, [indicator]);

  if (!editingIndicator || !pane || !indicator) return null;
  const isPine = indicator.type === 'PINE';
  const meta = !isPine ? INDICATOR_CATALOG.find((m) => m.type === indicator.type) : undefined;
  const title = isPine
    ? indicator.pineName || pineMeta?.title || 'Pine Script'
    : meta?.name ?? indicator.type;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPine) {
      updateIndicator(pane.id, indicator.id, { pineInputs });
    } else {
      updateIndicator(pane.id, indicator.id, { params, color, secondaryColor });
    }
    setEditingIndicator(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setEditingIndicator(null)}
    >
      <form
        onSubmit={handleSave}
        className="tv-modal-enter max-h-[80vh] w-[92vw] max-w-[380px] overflow-hidden rounded-lg"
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
          <span
            className="truncate pr-2 text-[14px] font-semibold"
            style={{ color: 'var(--tv-text-bright)' }}
          >
            {title}
          </span>
          <button
            type="button"
            className="tv-btn h-6 w-6 shrink-0"
            onClick={() => setEditingIndicator(null)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto p-4 text-[12.5px]">
          {isPine ? (
            pineMeta && pineMeta.inputs.length > 0 ? (
              pineMeta.inputs.map((inp) => {
                const val = pineInputs[inp.id] ?? inp.defaultValue;
                if (inp.type === 'bool') {
                  return (
                    <label
                      key={inp.id}
                      className="flex cursor-pointer items-center justify-between gap-4"
                    >
                      <span style={{ color: 'var(--tv-text-secondary)' }}>{inp.title}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(val)}
                        onChange={(e) =>
                          setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.checked }))
                        }
                        className="h-4 w-4 accent-[#2962FF]"
                      />
                    </label>
                  );
                }
                if (inp.type === 'source') {
                  return (
                    <div key={inp.id} className="flex items-center justify-between gap-4">
                      <label style={{ color: 'var(--tv-text-secondary)' }}>{inp.title}</label>
                      <select
                        value={String(val)}
                        onChange={(e) =>
                          setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))
                        }
                        className="h-[30px] w-[120px] rounded px-2 outline-none"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                      >
                        {SOURCE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }
                if (inp.type === 'color') {
                  return (
                    <div key={inp.id} className="flex items-center justify-between gap-4">
                      <label style={{ color: 'var(--tv-text-secondary)' }}>{inp.title}</label>
                      <input
                        type="color"
                        value={typeof val === 'string' && val.startsWith('#') ? val.slice(0, 7) : '#2962FF'}
                        onChange={(e) =>
                          setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))
                        }
                        className="h-[28px] w-[60px] cursor-pointer rounded border-0 bg-transparent"
                      />
                    </div>
                  );
                }
                if (inp.type === 'string') {
                  return (
                    <div key={inp.id} className="flex items-center justify-between gap-4">
                      <label style={{ color: 'var(--tv-text-secondary)' }}>{inp.title}</label>
                      {inp.options && inp.options.length > 0 ? (
                        <select
                          value={String(val)}
                          onChange={(e) =>
                            setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))
                          }
                          className="h-[30px] w-[130px] rounded px-2 outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-panel)',
                            color: 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                        >
                          {inp.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={String(val)}
                          onChange={(e) =>
                            setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))
                          }
                          className="h-[30px] w-[130px] rounded px-2 outline-none"
                          style={{
                            backgroundColor: 'var(--tv-bg-panel)',
                            color: 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                        />
                      )}
                    </div>
                  );
                }
                return (
                  <div key={inp.id} className="flex items-center justify-between gap-4">
                    <label style={{ color: 'var(--tv-text-secondary)' }}>{inp.title}</label>
                    <input
                      type="number"
                      step={inp.step ?? (inp.type === 'int' ? 1 : 'any')}
                      min={inp.minval}
                      max={inp.maxval}
                      value={Number(val)}
                      onChange={(e) =>
                        setPineInputs((prev) => ({
                          ...prev,
                          [inp.id]:
                            inp.type === 'int'
                              ? Math.round(Number(e.target.value))
                              : Number(e.target.value),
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
                );
              })
            ) : (
              <div className="py-2 text-center text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>
                This Pine script does not declare any input.* parameters.
              </div>
            )
          ) : (
            <>
              {Object.entries(params).map(([key, val]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <label className="capitalize" style={{ color: 'var(--tv-text-secondary)' }}>
                    {key}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={val}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setParams((prev) => ({
                        ...prev,
                        [key]: Number.isFinite(next) ? next : val,
                      }));
                    }}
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
                  Primary Color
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

              {indicator.secondaryColor !== undefined && (
                <div>
                  <label className="mb-1.5 block" style={{ color: 'var(--tv-text-secondary)' }}>
                    Secondary Color
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {DRAWING_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="h-6 w-6 rounded"
                        style={{
                          backgroundColor: c,
                          outline: secondaryColor === c ? '2px solid #FFFFFF' : 'none',
                          outlineOffset: '2px',
                        }}
                        onClick={() => setSecondaryColor(c)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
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
