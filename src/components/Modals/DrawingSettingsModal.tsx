import React, { useEffect, useState } from 'react';
import { ChevronDown, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import {
  DRAWING_TOOL_NAMES,
  formatGannRatio,
  getDefaultLevelsForTool,
  isFibGannTool,
  toolSupportsExtend,
  toolSupportsLevels,
  toolSupportsReverse,
} from '../../constants/drawingTools';
import { useTradeStore } from '../../store/useTradeStore';
import type { DrawingObject, DrawingVisibility, FibLevelConfig } from '../../types/trading';
import { getSymbolCandles } from '../../utils/activeCandlesRegistry';
import { getPricePrecision } from '../../utils/indicators';
import { TvColorPicker } from '../Common/TvColorPicker';

type TabId = 'style' | 'text' | 'coordinates' | 'visibility';

const DEFAULT_VIS: DrawingVisibility = {
  minutes: true,
  hours: true,
  days: true,
  weeks: true,
  months: true,
};

function timeToBarIndex(symbol: string, time: number): number {
  const entry = getSymbolCandles(symbol);
  if (!entry || entry.candles.length === 0) return 0;
  const { candles, interval } = entry;
  const step = INTERVAL_SECONDS[interval];
  if (time <= candles[0].time) {
    return Math.round((time - candles[0].time) / step);
  }
  const lastIdx = candles.length - 1;
  if (time >= candles[lastIdx].time) {
    return lastIdx + Math.round((time - candles[lastIdx].time) / step);
  }
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < candles.length; i++) {
    const diff = Math.abs(candles[i].time - time);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function barIndexToTime(symbol: string, barIdx: number, fallback: number): number {
  const entry = getSymbolCandles(symbol);
  if (!entry || entry.candles.length === 0) return fallback;
  const { candles, interval } = entry;
  const step = INTERVAL_SECONDS[interval];
  const lastIdx = candles.length - 1;
  if (barIdx <= 0) return candles[0].time + barIdx * step;
  if (barIdx >= lastIdx) return candles[lastIdx].time + (barIdx - lastIdx) * step;
  return candles[Math.round(barIdx)]?.time ?? fallback;
}

export const DrawingSettingsModal: React.FC = () => {
  const {
    editingDrawingId,
    setEditingDrawingId,
    drawings,
    updateDrawing,
    drawingTemplates,
    saveDrawingTemplate,
    deleteDrawingTemplate,
    applyDrawingTemplate,
    theme,
  } = useTradeStore(
    useShallow((s) => ({
      editingDrawingId: s.editingDrawingId,
      setEditingDrawingId: s.setEditingDrawingId,
      drawings: s.drawings,
      updateDrawing: s.updateDrawing,
      drawingTemplates: s.drawingTemplates,
      saveDrawingTemplate: s.saveDrawingTemplate,
      deleteDrawingTemplate: s.deleteDrawingTemplate,
      applyDrawingTemplate: s.applyDrawingTemplate,
      theme: s.theme,
    }))
  );

  const drawing = editingDrawingId ? drawings.find((d) => d.id === editingDrawingId) : undefined;
  const [snapshot, setSnapshot] = useState<DrawingObject | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('coordinates');
  const [showLinePicker, setShowLinePicker] = useState(false);
  const [showTextPicker, setShowTextPicker] = useState(false);
  const [showTplMenu, setShowTplMenu] = useState(false);
  const [tplName, setTplName] = useState('');

  useEffect(() => {
    if (editingDrawingId && drawing) {
      setSnapshot(JSON.parse(JSON.stringify(drawing)) as DrawingObject);
      setShowLinePicker(false);
      setShowTextPicker(false);
      setShowTplMenu(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingDrawingId]);

  useEffect(() => {
    if (!editingDrawingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (snapshot && drawing) {
          updateDrawing(drawing.id, snapshot, false);
        }
        setEditingDrawingId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingDrawingId, snapshot]);

  if (!editingDrawingId || !drawing) return null;

  const cancel = () => {
    if (snapshot) {
      updateDrawing(drawing.id, snapshot, false);
    }
    setEditingDrawingId(null);
  };

  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    setEditingDrawingId(null);
  };

  const vis = drawing.visibility ?? DEFAULT_VIS;
  const supportsPriceLabel =
    drawing.tool === 'hline' || drawing.tool === 'hray' || drawing.tool === 'crossline';
  const supportsExtend = toolSupportsExtend(drawing.tool);
  const fibGann = isFibGannTool(drawing.tool);
  const supportsReverse = toolSupportsReverse(drawing.tool);
  const supportsLevels = toolSupportsLevels(drawing.tool);
  const levelItems: FibLevelConfig[] = supportsLevels
    ? (drawing.customLevels ?? getDefaultLevelsForTool(drawing.tool))
    : [];

  const updateLevelItem = (idx: number, patch: Partial<FibLevelConfig>) => {
    const next = levelItems.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    updateDrawing(drawing.id, { customLevels: next }, false);
  };

  const tabs: { id: TabId; label: string }[] = [
    { id: 'style', label: 'Style' },
    { id: 'text', label: 'Text' },
    { id: 'coordinates', label: 'Coordinates' },
    { id: 'visibility', label: 'Visibility' },
  ];

  const updatePointPrice = (idx: number, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const pts = drawing.points.map((p, i) => (i === idx ? { ...p, price: val } : p));
    updateDrawing(drawing.id, { points: pts }, false);
  };

  const updatePointBar = (idx: number, raw: string) => {
    const bar = Number(raw);
    if (!Number.isFinite(bar)) return;
    const cur = drawing.points[idx];
    const nextTime = barIndexToTime(drawing.symbol, bar, cur.time);
    const pts = drawing.points.map((p, i) => (i === idx ? { ...p, time: nextTime } : p));
    updateDrawing(drawing.id, { points: pts }, false);
  };

  const okBtnBg = theme === 'dark' ? '#F0F3FA' : '#131722';
  const okBtnFg = theme === 'dark' ? '#131722' : '#FFFFFF';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={cancel}
    >
      <form
        onSubmit={confirm}
        className="tv-modal-enter w-[92vw] max-w-[400px] overflow-visible rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="drawing-settings-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <span className="text-[18px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            {DRAWING_TOOL_NAMES[drawing.tool]}
          </span>
          <button type="button" className="tv-btn h-7 w-7" onClick={cancel} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* 4 Tabs */}
        <div
          className="flex gap-5 px-5 text-[13.5px] font-medium"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className="pb-2.5 pt-1 transition-colors"
                style={{
                  color: active ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                  borderBottom: active ? '2px solid var(--tv-text-bright)' : '2px solid transparent',
                }}
                onClick={() => {
                  setActiveTab(t.id);
                  setShowLinePicker(false);
                  setShowTextPicker(false);
                }}
                data-testid={`drawing-settings-tab-${t.id}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab body */}
        <div className="max-h-[60vh] min-h-[190px] overflow-y-auto px-5 py-4 text-[13px]">
          {activeTab === 'style' && (
            <div className="flex flex-col gap-3.5">
              {/* Line color + thickness + style */}
              <div className="relative flex items-center justify-between">
                <span style={{ color: 'var(--tv-text-primary)' }}>Line</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="h-[30px] w-[30px] rounded border"
                    style={{
                      backgroundColor: drawing.color,
                      opacity: Math.max(0.2, (drawing.opacity ?? 100) / 100),
                      borderColor: 'var(--tv-border-strong)',
                    }}
                    onClick={() => {
                      setShowLinePicker((v) => !v);
                      setShowTextPicker(false);
                    }}
                    title="Change line color"
                  />
                  <select
                    value={Math.round(drawing.lineWidth)}
                    onChange={(e) =>
                      updateDrawing(drawing.id, { lineWidth: Number(e.target.value) }, false)
                    }
                    className="h-[30px] rounded px-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    <option value={1}>1px</option>
                    <option value={2}>2px</option>
                    <option value={3}>3px</option>
                    <option value={4}>4px</option>
                  </select>
                  <select
                    value={drawing.lineStyle}
                    onChange={(e) =>
                      updateDrawing(
                        drawing.id,
                        { lineStyle: e.target.value as DrawingObject['lineStyle'] },
                        false
                      )
                    }
                    className="h-[30px] rounded px-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </div>
                {showLinePicker && (
                  <div className="absolute right-0 top-[36px] z-50">
                    <TvColorPicker
                      color={drawing.color}
                      opacity={drawing.opacity ?? 100}
                      onChangeColor={(hex) => updateDrawing(drawing.id, { color: hex }, false)}
                      onChangeOpacity={(op) => updateDrawing(drawing.id, { opacity: op }, false)}
                    />
                  </div>
                )}
              </div>

              {supportsPriceLabel && (
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={drawing.showPriceLabel !== false}
                    onChange={(e) =>
                      updateDrawing(drawing.id, { showPriceLabel: e.target.checked }, false)
                    }
                    className="h-4 w-4 accent-[#2962FF]"
                  />
                  <span>Price label</span>
                </label>
              )}

              {supportsExtend && (
                <div className="flex flex-col gap-2">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(drawing.extendLeft)}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { extendLeft: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                    />
                    <span>Extend left line</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(drawing.extendRight)}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { extendRight: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                    />
                    <span>Extend right line</span>
                  </label>
                </div>
              )}

              {fibGann && (
                <div className="flex flex-col gap-3 pt-1">
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={drawing.showBackground !== false}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { showBackground: e.target.checked }, false)
                        }
                        className="h-4 w-4 accent-[#2962FF]"
                      />
                      <span>Background</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={40}
                        step={1}
                        disabled={drawing.showBackground === false}
                        value={drawing.bgOpacity ?? 12}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { bgOpacity: Number(e.target.value) }, false)
                        }
                        className="w-[110px] accent-[#2962FF]"
                      />
                      <span
                        className="w-[34px] text-right text-[11.5px] tabular-nums"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {drawing.bgOpacity ?? 12}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-5">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={drawing.showLabels !== false}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { showLabels: e.target.checked }, false)
                        }
                        className="h-4 w-4 accent-[#2962FF]"
                      />
                      <span>Labels</span>
                    </label>
                    {supportsReverse && (
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(drawing.reverse)}
                          onChange={(e) =>
                            updateDrawing(drawing.id, { reverse: e.target.checked }, false)
                          }
                          className="h-4 w-4 accent-[#2962FF]"
                        />
                        <span>Reverse</span>
                      </label>
                    )}
                  </div>

                  {supportsLevels && levelItems.length > 0 && (
                    <div
                      className="flex flex-col gap-2 pt-2"
                      style={{ borderTop: '1px solid var(--tv-border)' }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="text-[11px] font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--tv-text-muted)' }}
                        >
                          Levels
                        </span>
                        <button
                          type="button"
                          className="text-[11.5px] font-medium hover:underline"
                          style={{ color: 'var(--tv-accent)' }}
                          onClick={() =>
                            updateDrawing(
                              drawing.id,
                              { customLevels: getDefaultLevelsForTool(drawing.tool) },
                              false
                            )
                          }
                        >
                          Reset levels
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                        {levelItems.map((it, idx) => (
                          <div key={it.level} className="flex items-center justify-between gap-2">
                            <label className="flex cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={it.enabled}
                                onChange={(e) =>
                                  updateLevelItem(idx, { enabled: e.target.checked })
                                }
                                className="h-3.5 w-3.5 accent-[#2962FF]"
                              />
                              <span className="text-[12px] tabular-nums">
                                {drawing.tool === 'gann_fan'
                                  ? formatGannRatio(it.level)
                                  : it.level}
                              </span>
                            </label>
                            <input
                              type="color"
                              value={it.color}
                              onChange={(e) => updateLevelItem(idx, { color: e.target.value })}
                              className="h-[22px] w-[28px] cursor-pointer rounded border bg-transparent p-0"
                              style={{ borderColor: 'var(--tv-border-strong)' }}
                              title={`Color for ${drawing.tool === 'gann_fan' ? formatGannRatio(it.level) : it.level}`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'text' && (
            <div className="flex flex-col gap-3">
              <div className="relative flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={drawing.showText ?? Boolean(drawing.text)}
                    onChange={(e) =>
                      updateDrawing(drawing.id, { showText: e.target.checked }, false)
                    }
                    className="h-4 w-4 accent-[#2962FF]"
                  />
                  <span>Text</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="h-[28px] w-[28px] rounded border"
                    style={{
                      backgroundColor: drawing.textColor ?? '#2962FF',
                      opacity: Math.max(0.2, (drawing.textOpacity ?? 100) / 100),
                      borderColor: 'var(--tv-border-strong)',
                    }}
                    onClick={() => {
                      setShowTextPicker((v) => !v);
                      setShowLinePicker(false);
                    }}
                    title="Text color"
                  />
                  <select
                    value={drawing.fontSize ?? 12}
                    onChange={(e) =>
                      updateDrawing(drawing.id, { fontSize: Number(e.target.value) }, false)
                    }
                    className="h-[28px] rounded px-1.5 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    {[10, 11, 12, 14, 16, 18, 20].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={`tv-btn h-[28px] w-[28px] border text-[12px] font-bold ${
                      drawing.fontBold ? 'tv-btn-active' : ''
                    }`}
                    style={{ borderColor: 'var(--tv-border-strong)' }}
                    onClick={() =>
                      updateDrawing(drawing.id, { fontBold: !drawing.fontBold }, false)
                    }
                  >
                    B
                  </button>
                  <button
                    type="button"
                    className={`tv-btn h-[28px] w-[28px] border text-[12px] italic ${
                      drawing.fontItalic ? 'tv-btn-active' : ''
                    }`}
                    style={{ borderColor: 'var(--tv-border-strong)' }}
                    onClick={() =>
                      updateDrawing(drawing.id, { fontItalic: !drawing.fontItalic }, false)
                    }
                  >
                    I
                  </button>
                </div>
                {showTextPicker && (
                  <div className="absolute right-0 top-[34px] z-50">
                    <TvColorPicker
                      color={drawing.textColor ?? '#2962FF'}
                      opacity={drawing.textOpacity ?? 100}
                      onChangeColor={(hex) =>
                        updateDrawing(drawing.id, { textColor: hex, showText: true }, false)
                      }
                      onChangeOpacity={(op) =>
                        updateDrawing(drawing.id, { textOpacity: op, showText: true }, false)
                      }
                    />
                  </div>
                )}
              </div>

              <textarea
                rows={2}
                placeholder="Add label text (e.g. OB H4, Support)..."
                value={drawing.text ?? ''}
                onChange={(e) =>
                  updateDrawing(
                    drawing.id,
                    { text: e.target.value, showText: e.target.value.length > 0 },
                    false
                  )
                }
                className="w-full resize-none rounded px-2.5 py-2 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              />

              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--tv-text-secondary)' }}>Text alignment</span>
                <div className="flex gap-1.5">
                  <select
                    value={drawing.textVAlign ?? 'top'}
                    onChange={(e) =>
                      updateDrawing(
                        drawing.id,
                        { textVAlign: e.target.value as 'top' | 'middle' | 'bottom' },
                        false
                      )
                    }
                    className="h-[28px] rounded px-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    <option value="top">Top</option>
                    <option value="middle">Middle</option>
                    <option value="bottom">Bottom</option>
                  </select>
                  <select
                    value={drawing.textHAlign ?? 'center'}
                    onChange={(e) =>
                      updateDrawing(
                        drawing.id,
                        { textHAlign: e.target.value as 'left' | 'center' | 'right' },
                        false
                      )
                    }
                    className="h-[28px] rounded px-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'coordinates' && (
            <div className="flex flex-col gap-3">
              {drawing.points.map((pt, idx) => {
                const prec = getPricePrecision(pt.price);
                const step = Number((1 / Math.pow(10, prec)).toFixed(prec));
                const barVal = timeToBarIndex(drawing.symbol, pt.time);
                return (
                  <div key={idx} className="flex items-center justify-between gap-3">
                    <span className="shrink-0" style={{ color: 'var(--tv-text-secondary)' }}>
                      #{idx + 1} (price, bar)
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step={step}
                        value={Number(pt.price.toFixed(prec))}
                        onChange={(e) => updatePointPrice(idx, e.target.value)}
                        className="h-[34px] w-[108px] rounded-md px-2.5 text-[13px] tabular-nums outline-none focus:border-[#2962FF]"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                        data-testid={`coord-price-${idx}`}
                      />
                      <input
                        type="number"
                        step={1}
                        value={barVal}
                        onChange={(e) => updatePointBar(idx, e.target.value)}
                        className="h-[34px] w-[96px] rounded-md px-2.5 text-[13px] tabular-nums outline-none focus:border-[#2962FF]"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                        data-testid={`coord-bar-${idx}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'visibility' && (
            <div className="flex flex-col gap-2.5">
              {(
                [
                  { key: 'minutes', label: 'Minutes' },
                  { key: 'hours', label: 'Hours' },
                  { key: 'days', label: 'Days' },
                  { key: 'weeks', label: 'Weeks' },
                  { key: 'months', label: 'Months' },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={vis[item.key]}
                    onChange={(e) =>
                      updateDrawing(
                        drawing.id,
                        { visibility: { ...vis, [item.key]: e.target.checked } },
                        false
                      )
                    }
                    className="h-4 w-4 accent-[#2962FF]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          {/* Template dropdown */}
          <div className="relative">
            <button
              type="button"
              className="inline-flex h-[32px] items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                color: 'var(--tv-text-primary)',
                border: '1px solid var(--tv-border-strong)',
              }}
              onClick={() => setShowTplMenu((v) => !v)}
            >
              <span>Template</span>
              <ChevronDown size={14} />
            </button>
            {showTplMenu && (
              <div
                className="tv-modal-enter absolute bottom-[38px] left-0 z-50 w-[210px] rounded-md p-2 text-[12px]"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border-strong)',
                  boxShadow: 'var(--tv-shadow)',
                }}
              >
                <div className="mb-2 flex gap-1">
                  <input
                    type="text"
                    placeholder="Save as..."
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    className="h-[26px] flex-1 rounded px-2 text-[11.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  />
                  <button
                    type="button"
                    className="rounded px-2 text-[11px] font-medium text-white"
                    style={{ backgroundColor: 'var(--tv-accent)' }}
                    onClick={() => {
                      if (!tplName.trim()) return;
                      saveDrawingTemplate(tplName, drawing);
                      setTplName('');
                    }}
                  >
                    Save
                  </button>
                </div>
                <button
                  type="button"
                  className="w-full rounded px-2 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    updateDrawing(
                      drawing.id,
                      { color: '#2962FF', opacity: 100, lineWidth: 1.5, lineStyle: 'solid', showPriceLabel: true },
                      false
                    );
                    setShowTplMenu(false);
                  }}
                >
                  Apply Default
                </button>
                {drawingTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between rounded px-2 py-1 hover:bg-[var(--tv-bg-hover)]"
                  >
                    <button
                      type="button"
                      className="flex flex-1 items-center gap-2 text-left"
                      onClick={() => {
                        applyDrawingTemplate(drawing.id, tpl);
                        setShowTplMenu(false);
                      }}
                    >
                      <span
                        className="h-3 w-3 rounded-sm"
                        style={{ backgroundColor: tpl.color }}
                      />
                      <span className="truncate">{tpl.name}</span>
                    </button>
                    <button
                      type="button"
                      className="p-0.5 hover:text-[#F23645]"
                      onClick={() => deleteDrawingTemplate(tpl.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="h-[32px] rounded-md px-4 text-[13px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-primary)',
              }}
              onClick={cancel}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-[32px] rounded-md px-4 text-[13px] font-semibold hover:opacity-90"
              style={{ backgroundColor: okBtnBg, color: okBtnFg }}
              data-testid="drawing-settings-ok"
            >
              Ok
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
