import React, { useEffect, useState } from 'react';
import { ChevronDown, Save, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import {
  DRAWING_TOOL_NAMES,
  ELLIOTT_DEGREE_OPTIONS,
  computePositionTargetForRR,
  extractDrawingStyleDefaults,
  formatGannRatio,
  getDefaultLevelsForTool,
  getPatternPointLabels,
  getPositionRR,
  getResetToDefaultPatch,
  isChartPatternTool,
  isElliottWaveTool,
  isFibGannTool,
  isPatternGroupTool,
  isPositionTool,
  toolSupportsBackground,
  toolSupportsExtend,
  toolSupportsLevels,
  toolSupportsReverse,
} from '../../constants/drawingTools';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  DrawingObject,
  DrawingSettingsTabId,
  DrawingVisibility,
  ElliottWaveDegree,
  FibLevelConfig,
} from '../../types/trading';
import { getSymbolCandles } from '../../utils/activeCandlesRegistry';
import { getPricePrecision } from '../../utils/indicators';
import { hexToRgba } from '../ChartPane/drawingGeometry';
import { TvColorPicker } from '../Common/TvColorPicker';
import { PositionOrderSettingsTab } from './PositionOrderSettingsTab';

const CHECKERBOARD_BG: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, #434651 25%, transparent 25%), linear-gradient(-45deg, #434651 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #434651 75%), linear-gradient(-45deg, transparent 75%, #434651 75%)',
  backgroundSize: '8px 8px',
  backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
};

type TabId = DrawingSettingsTabId;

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
    editingDrawingInitialTab,
    setEditingDrawingId,
    drawings,
    updateDrawing,
    drawingTemplates,
    saveDrawingTemplate,
    deleteDrawingTemplate,
    applyDrawingTemplate,
    saveDrawingToolDefaults,
    resetDrawingToolDefaults,
    theme,
  } = useTradeStore(
    useShallow((s) => ({
      editingDrawingId: s.editingDrawingId,
      editingDrawingInitialTab: s.editingDrawingInitialTab,
      setEditingDrawingId: s.setEditingDrawingId,
      drawings: s.drawings,
      updateDrawing: s.updateDrawing,
      drawingTemplates: s.drawingTemplates,
      saveDrawingTemplate: s.saveDrawingTemplate,
      deleteDrawingTemplate: s.deleteDrawingTemplate,
      applyDrawingTemplate: s.applyDrawingTemplate,
      saveDrawingToolDefaults: s.saveDrawingToolDefaults,
      resetDrawingToolDefaults: s.resetDrawingToolDefaults,
      theme: s.theme,
    }))
  );

  const drawing = editingDrawingId ? drawings.find((d) => d.id === editingDrawingId) : undefined;
  const [snapshot, setSnapshot] = useState<DrawingObject | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('coordinates');
  const [showLinePicker, setShowLinePicker] = useState(false);
  const [showTextPicker, setShowTextPicker] = useState(false);
  const [rectPopover, setRectPopover] = useState<'border' | 'midline' | 'bg' | null>(null);
  const [showTplMenu, setShowTplMenu] = useState(false);
  const [tplName, setTplName] = useState('');
  const [appliedFactoryDefault, setAppliedFactoryDefault] = useState(false);
  const [defaultStyleSig, setDefaultStyleSig] = useState<string | null>(null);

  useEffect(() => {
    if (editingDrawingId && drawing) {
      setSnapshot(JSON.parse(JSON.stringify(drawing)) as DrawingObject);
      if (editingDrawingInitialTab && (editingDrawingInitialTab !== 'order' || isPositionTool(drawing.tool))) {
        setActiveTab(editingDrawingInitialTab);
      } else if (drawing.tool === 'rectangle') {
        setActiveTab('style');
      } else if (activeTab === 'order' && !isPositionTool(drawing.tool)) {
        setActiveTab('coordinates');
      }
      setShowLinePicker(false);
      setShowTextPicker(false);
      setRectPopover(null);
      setShowTplMenu(false);
      setAppliedFactoryDefault(false);
      setDefaultStyleSig(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingDrawingId, editingDrawingInitialTab]);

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
    const curStyle = extractDrawingStyleDefaults(drawing);
    if (appliedFactoryDefault && defaultStyleSig === JSON.stringify(curStyle)) {
      resetDrawingToolDefaults(drawing.tool);
    } else {
      saveDrawingToolDefaults(drawing.tool, curStyle);
    }
    setEditingDrawingId(null);
  };

  const vis = drawing.visibility ?? DEFAULT_VIS;
  const isRect = drawing.tool === 'rectangle';
  const isPos = isPositionTool(drawing.tool);
  const isRangeTool = drawing.tool === 'price_range' || drawing.tool === 'date_range';
  const isVp = drawing.tool === 'volume_profile';
  const supportsBg = toolSupportsBackground(drawing.tool);
  const supportsPriceLabel =
    drawing.tool === 'hline' ||
    drawing.tool === 'hray' ||
    drawing.tool === 'crossline' ||
    isPos ||
    isVp;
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
    ...(isPos ? [{ id: 'order' as const, label: 'Order' }] : []),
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
        className={`tv-modal-enter w-[92vw] ${isPos ? 'max-w-[448px]' : 'max-w-[400px]'} overflow-visible rounded-xl`}
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          if (rectPopover !== null) setRectPopover(null);
        }}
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
                  setRectPopover(null);
                }}
                data-testid={`drawing-settings-tab-${t.id}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab body */}
        <div
          className={`max-h-[60vh] min-h-[190px] px-5 py-4 text-[13px] ${
            showLinePicker || showTextPicker || rectPopover !== null
              ? 'overflow-visible'
              : 'overflow-y-auto'
          }`}
        >
          {activeTab === 'style' && isRect && (() => {
            const extendValue =
              drawing.extendLeft && drawing.extendRight
                ? 'both'
                : drawing.extendLeft
                ? 'left'
                : drawing.extendRight
                ? 'right'
                : 'none';
            const borderOpacity = drawing.opacity ?? 100;
            const borderWidth = Math.max(1, Math.min(4, Math.round(drawing.lineWidth || 1)));
            const borderDash =
              drawing.lineStyle === 'dashed'
                ? '5 3'
                : drawing.lineStyle === 'dotted'
                ? '1.5 2.5'
                : undefined;
            const midlineColor = drawing.midlineColor ?? '#9C27B0';
            const midlineOpacity = drawing.midlineOpacity ?? 100;
            const midlineWidth = Math.max(1, Math.min(4, Math.round(drawing.midlineWidth ?? 1)));
            const midlineStyle = drawing.midlineStyle ?? 'dashed';
            const midlineDash =
              midlineStyle === 'dashed'
                ? '5 3'
                : midlineStyle === 'dotted'
                ? '1.5 2.5'
                : undefined;
            const bgColor = drawing.bgColor ?? drawing.color;
            const bgOpacity = drawing.bgOpacity ?? 16;

            return (
              <div className="flex flex-col gap-3.5" onMouseDown={(e) => e.stopPropagation()}>
                {/* Extend */}
                <div className="grid grid-cols-[120px_1fr] items-center gap-3">
                  <span style={{ color: 'var(--tv-text-primary)' }}>Extend</span>
                  <select
                    value={extendValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDrawing(
                        drawing.id,
                        {
                          extendLeft: val === 'left' || val === 'both',
                          extendRight: val === 'right' || val === 'both',
                        },
                        false
                      );
                    }}
                    className="h-[34px] w-full rounded-md px-2.5 text-[13px] outline-none focus:border-[#2962FF]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    data-testid="rect-extend-select"
                  >
                    <option value="none">Don&apos;t extend</option>
                    <option value="left">Extend left</option>
                    <option value="right">Extend right</option>
                    <option value="both">Extend both</option>
                  </select>
                </div>

                {/* Border */}
                <div className="relative grid grid-cols-[120px_1fr] items-center gap-3">
                  <span style={{ color: 'var(--tv-text-primary)' }}>Border</span>
                  <button
                    type="button"
                    onClick={() =>
                      setRectPopover((cur) => (cur === 'border' ? null : 'border'))
                    }
                    className="inline-flex h-[34px] w-fit items-center gap-2 rounded-md px-1.5 hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      border:
                        rectPopover === 'border'
                          ? '1px solid var(--tv-accent)'
                          : '1px solid var(--tv-border-strong)',
                    }}
                    title="Border color, thickness & style"
                    data-testid="rect-border-btn"
                  >
                    <span
                      className="relative h-[22px] w-[22px] overflow-hidden rounded-[4px] border"
                      style={{ ...CHECKERBOARD_BG, borderColor: 'var(--tv-border-strong)' }}
                    >
                      <span
                        className="absolute inset-0"
                        style={{ backgroundColor: hexToRgba(drawing.color, borderOpacity / 100) }}
                      />
                    </span>
                    <svg width="34" height="12" viewBox="0 0 34 12" className="shrink-0">
                      <line
                        x1="2"
                        y1="6"
                        x2="32"
                        y2="6"
                        stroke={drawing.color}
                        strokeOpacity={Math.max(0.25, borderOpacity / 100)}
                        strokeWidth={Math.min(3.5, borderWidth)}
                        strokeDasharray={borderDash}
                      />
                    </svg>
                  </button>
                  {rectPopover === 'border' && (
                    <div
                      className="tv-modal-enter absolute left-[120px] top-[38px] z-50 flex flex-col gap-2 rounded-lg p-2"
                      style={{
                        backgroundColor: 'var(--tv-bg-elevated)',
                        border: '1px solid var(--tv-border-strong)',
                        boxShadow: 'var(--tv-shadow)',
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <TvColorPicker
                        color={drawing.color}
                        opacity={borderOpacity}
                        onChangeColor={(hex) => updateDrawing(drawing.id, { color: hex }, false)}
                        onChangeOpacity={(op) =>
                          updateDrawing(drawing.id, { opacity: op }, false)
                        }
                        testId="rect-border-picker"
                      />
                      <div
                        className="flex flex-col gap-2 px-1 pb-1 pt-2"
                        style={{ borderTop: '1px solid var(--tv-border)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                            Thickness
                          </span>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4].map((w) => {
                              const active = borderWidth === w;
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  className="flex h-[26px] w-[36px] items-center justify-center rounded text-[11px] tabular-nums"
                                  style={{
                                    backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                                    color: active ? '#FFFFFF' : 'var(--tv-text-primary)',
                                    border: `1px solid ${active ? 'var(--tv-accent)' : 'var(--tv-border-strong)'}`,
                                  }}
                                  onClick={() =>
                                    updateDrawing(drawing.id, { lineWidth: w }, false)
                                  }
                                >
                                  {w}px
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                            Style
                          </span>
                          <div className="flex gap-1">
                            {(
                              [
                                { id: 'solid', label: 'Solid', dash: undefined },
                                { id: 'dashed', label: 'Dashed', dash: '5 3' },
                                { id: 'dotted', label: 'Dotted', dash: '1.5 2.5' },
                              ] as const
                            ).map((st) => {
                              const active = drawing.lineStyle === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  className="flex h-[26px] items-center justify-center gap-1 rounded px-2 text-[11px]"
                                  style={{
                                    backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                                    color: active ? '#FFFFFF' : 'var(--tv-text-primary)',
                                    border: `1px solid ${active ? 'var(--tv-accent)' : 'var(--tv-border-strong)'}`,
                                  }}
                                  onClick={() =>
                                    updateDrawing(drawing.id, { lineStyle: st.id }, false)
                                  }
                                  title={st.label}
                                >
                                  <svg width="20" height="8" viewBox="0 0 20 8">
                                    <line
                                      x1="1"
                                      y1="4"
                                      x2="19"
                                      y2="4"
                                      stroke="currentColor"
                                      strokeWidth="1.6"
                                      strokeDasharray={st.dash}
                                    />
                                  </svg>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Middle line */}
                <div className="relative grid grid-cols-[120px_1fr] items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(drawing.showMidline)}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { showMidline: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                      data-testid="rect-midline-checkbox"
                    />
                    <span style={{ color: 'var(--tv-text-primary)' }}>Middle line</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setRectPopover((cur) => (cur === 'midline' ? null : 'midline'))
                    }
                    className="inline-flex h-[34px] w-fit items-center gap-2 rounded-md px-1.5 hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      border:
                        rectPopover === 'midline'
                          ? '1px solid var(--tv-accent)'
                          : '1px solid var(--tv-border-strong)',
                    }}
                    title="Middle line color, thickness & style"
                    data-testid="rect-midline-btn"
                  >
                    <span
                      className="relative h-[22px] w-[22px] overflow-hidden rounded-[4px] border"
                      style={{ ...CHECKERBOARD_BG, borderColor: 'var(--tv-border-strong)' }}
                    >
                      <span
                        className="absolute inset-0"
                        style={{
                          backgroundColor: hexToRgba(midlineColor, midlineOpacity / 100),
                        }}
                      />
                    </span>
                    <svg width="34" height="12" viewBox="0 0 34 12" className="shrink-0">
                      <line
                        x1="2"
                        y1="6"
                        x2="32"
                        y2="6"
                        stroke={midlineColor}
                        strokeOpacity={Math.max(0.25, midlineOpacity / 100)}
                        strokeWidth={Math.min(3.5, midlineWidth)}
                        strokeDasharray={midlineDash}
                      />
                    </svg>
                  </button>
                  {rectPopover === 'midline' && (
                    <div
                      className="tv-modal-enter absolute left-[120px] top-[38px] z-50 flex flex-col gap-2 rounded-lg p-2"
                      style={{
                        backgroundColor: 'var(--tv-bg-elevated)',
                        border: '1px solid var(--tv-border-strong)',
                        boxShadow: 'var(--tv-shadow)',
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <TvColorPicker
                        color={midlineColor}
                        opacity={midlineOpacity}
                        onChangeColor={(hex) =>
                          updateDrawing(
                            drawing.id,
                            { midlineColor: hex, showMidline: true },
                            false
                          )
                        }
                        onChangeOpacity={(op) =>
                          updateDrawing(
                            drawing.id,
                            { midlineOpacity: op, showMidline: true },
                            false
                          )
                        }
                        testId="rect-midline-picker"
                      />
                      <div
                        className="flex flex-col gap-2 px-1 pb-1 pt-2"
                        style={{ borderTop: '1px solid var(--tv-border)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                            Thickness
                          </span>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4].map((w) => {
                              const active = midlineWidth === w;
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  className="flex h-[26px] w-[36px] items-center justify-center rounded text-[11px] tabular-nums"
                                  style={{
                                    backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                                    color: active ? '#FFFFFF' : 'var(--tv-text-primary)',
                                    border: `1px solid ${active ? 'var(--tv-accent)' : 'var(--tv-border-strong)'}`,
                                  }}
                                  onClick={() =>
                                    updateDrawing(
                                      drawing.id,
                                      { midlineWidth: w, showMidline: true },
                                      false
                                    )
                                  }
                                >
                                  {w}px
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                            Style
                          </span>
                          <div className="flex gap-1">
                            {(
                              [
                                { id: 'solid', label: 'Solid', dash: undefined },
                                { id: 'dashed', label: 'Dashed', dash: '5 3' },
                                { id: 'dotted', label: 'Dotted', dash: '1.5 2.5' },
                              ] as const
                            ).map((st) => {
                              const active = midlineStyle === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  className="flex h-[26px] items-center justify-center gap-1 rounded px-2 text-[11px]"
                                  style={{
                                    backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                                    color: active ? '#FFFFFF' : 'var(--tv-text-primary)',
                                    border: `1px solid ${active ? 'var(--tv-accent)' : 'var(--tv-border-strong)'}`,
                                  }}
                                  onClick={() =>
                                    updateDrawing(
                                      drawing.id,
                                      { midlineStyle: st.id, showMidline: true },
                                      false
                                    )
                                  }
                                  title={st.label}
                                >
                                  <svg width="20" height="8" viewBox="0 0 20 8">
                                    <line
                                      x1="1"
                                      y1="4"
                                      x2="19"
                                      y2="4"
                                      stroke="currentColor"
                                      strokeWidth="1.6"
                                      strokeDasharray={st.dash}
                                    />
                                  </svg>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Background */}
                <div className="relative grid grid-cols-[120px_1fr] items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={drawing.showBackground !== false}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { showBackground: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                      data-testid="rect-bg-checkbox"
                    />
                    <span style={{ color: 'var(--tv-text-primary)' }}>Background</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setRectPopover((cur) => (cur === 'bg' ? null : 'bg'))}
                    className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md hover:bg-[var(--tv-bg-hover)]"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      border:
                        rectPopover === 'bg'
                          ? '1px solid var(--tv-accent)'
                          : '1px solid var(--tv-border-strong)',
                    }}
                    title="Background color & opacity"
                    data-testid="rect-bg-btn"
                  >
                    <span
                      className="relative h-[22px] w-[22px] overflow-hidden rounded-[4px] border"
                      style={{ ...CHECKERBOARD_BG, borderColor: 'var(--tv-border-strong)' }}
                    >
                      <span
                        className="absolute inset-0"
                        style={{
                          backgroundColor: hexToRgba(bgColor, bgOpacity / 100),
                        }}
                      />
                    </span>
                  </button>
                  {rectPopover === 'bg' && (
                    <div
                      className="absolute left-[120px] top-[38px] z-50"
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <TvColorPicker
                        color={bgColor}
                        opacity={bgOpacity}
                        onChangeColor={(hex) =>
                          updateDrawing(
                            drawing.id,
                            { bgColor: hex, showBackground: true },
                            false
                          )
                        }
                        onChangeOpacity={(op) =>
                          updateDrawing(
                            drawing.id,
                            { bgOpacity: op, showBackground: true },
                            false
                          )
                        }
                        testId="rect-bg-picker"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {activeTab === 'style' && !isRect && (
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
                    {(drawing.tool === 'highlighter' ? [8, 12, 16, 24] : [1, 2, 3, 4]).map((w) => (
                      <option key={w} value={w}>
                        {w}px
                      </option>
                    ))}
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

              {supportsBg && (
                <div className="flex items-center justify-between gap-3 pt-1">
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
                    {isPatternGroupTool(drawing.tool) && (
                      <input
                        type="color"
                        value={drawing.bgColor ?? drawing.color}
                        disabled={drawing.showBackground === false}
                        onChange={(e) =>
                          updateDrawing(
                            drawing.id,
                            { bgColor: e.target.value, showBackground: true },
                            false
                          )
                        }
                        className="h-[24px] w-[30px] cursor-pointer rounded border bg-transparent p-0 disabled:opacity-40"
                        style={{ borderColor: 'var(--tv-border-strong)' }}
                        title="Background color"
                      />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={60}
                      step={1}
                      disabled={drawing.showBackground === false}
                      value={drawing.bgOpacity ?? 16}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { bgOpacity: Number(e.target.value) }, false)
                      }
                      className="w-[110px] accent-[#2962FF]"
                    />
                    <span
                      className="w-[34px] text-right text-[11.5px] tabular-nums"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {drawing.bgOpacity ?? 16}%
                    </span>
                  </div>
                </div>
              )}

              {(isChartPatternTool(drawing.tool) || isElliottWaveTool(drawing.tool)) && (
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={drawing.showLabels !== false}
                    onChange={(e) =>
                      updateDrawing(drawing.id, { showLabels: e.target.checked }, false)
                    }
                    className="h-4 w-4 accent-[#2962FF]"
                  />
                  <span>Show labels</span>
                </label>
              )}

              {isElliottWaveTool(drawing.tool) && (
                <div className="flex items-center justify-between gap-3">
                  <span style={{ color: 'var(--tv-text-primary)' }}>Degree</span>
                  <select
                    value={drawing.elliottDegree ?? 'intermediate'}
                    onChange={(e) =>
                      updateDrawing(
                        drawing.id,
                        { elliottDegree: e.target.value as ElliottWaveDegree },
                        false
                      )
                    }
                    className="h-[30px] rounded px-2 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    data-testid="elliott-degree-select"
                  >
                    {ELLIOTT_DEGREE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
                  {!isVp && (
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
                  )}
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(drawing.extendRight)}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { extendRight: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                    />
                    <span>{isVp ? 'Extend POC right' : 'Extend right line'}</span>
                  </label>
                </div>
              )}

              {isPos && (
                <div className="flex flex-col gap-3 pt-1">
                  <div className="flex items-center justify-between">
                    <span>Profit color</span>
                    <input
                      type="color"
                      value={drawing.profitColor ?? '#089981'}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { profitColor: e.target.value }, false)
                      }
                      className="h-[26px] w-[42px] cursor-pointer rounded border bg-transparent p-0"
                      style={{ borderColor: 'var(--tv-border-strong)' }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Stop color</span>
                    <input
                      type="color"
                      value={drawing.stopColor ?? '#F23645'}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { stopColor: e.target.value }, false)
                      }
                      className="h-[26px] w-[42px] cursor-pointer rounded border bg-transparent p-0"
                      style={{ borderColor: 'var(--tv-border-strong)' }}
                    />
                  </div>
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
                        max={100}
                        step={1}
                        disabled={drawing.showBackground === false}
                        value={drawing.bgOpacity ?? 20}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { bgOpacity: Number(e.target.value) }, false)
                        }
                        className="w-[110px] accent-[#2962FF]"
                      />
                      <span
                        className="w-[34px] text-right text-[11.5px] tabular-nums"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {drawing.bgOpacity ?? 20}%
                      </span>
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={drawing.showLabels !== false}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { showLabels: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                    />
                    <span>Show labels</span>
                    <span className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                      (hover to view when off)
                    </span>
                  </label>
                </div>
              )}

              {isRangeTool && (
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
                        max={50}
                        step={1}
                        disabled={drawing.showBackground === false}
                        value={drawing.bgOpacity ?? 16}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { bgOpacity: Number(e.target.value) }, false)
                        }
                        className="w-[110px] accent-[#2962FF]"
                      />
                      <span
                        className="w-[34px] text-right text-[11.5px] tabular-nums"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {drawing.bgOpacity ?? 16}%
                      </span>
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={drawing.showLabels !== false}
                      onChange={(e) =>
                        updateDrawing(drawing.id, { showLabels: e.target.checked }, false)
                      }
                      className="h-4 w-4 accent-[#2962FF]"
                    />
                    <span>Show labels</span>
                  </label>
                </div>
              )}

              {isVp && (
                <div className="flex flex-col gap-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span>Rows</span>
                    <input
                      type="number"
                      min={6}
                      max={100}
                      step={1}
                      value={drawing.vpRows ?? 24}
                      onChange={(e) => {
                        const v = Math.max(6, Math.min(100, Number(e.target.value) || 24));
                        updateDrawing(drawing.id, { vpRows: v }, false);
                      }}
                      className="h-[28px] w-[78px] rounded px-2 text-right text-[12px] tabular-nums outline-none"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Value Area %</span>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      step={1}
                      value={drawing.vpValueAreaPct ?? 70}
                      onChange={(e) => {
                        const v = Math.max(10, Math.min(100, Number(e.target.value) || 70));
                        updateDrawing(drawing.id, { vpValueAreaPct: v }, false);
                      }}
                      className="h-[28px] w-[78px] rounded px-2 text-right text-[12px] tabular-nums outline-none"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Width %</span>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      step={5}
                      value={drawing.vpWidthPct ?? 30}
                      onChange={(e) => {
                        const v = Math.max(10, Math.min(100, Number(e.target.value) || 30));
                        updateDrawing(drawing.id, { vpWidthPct: v }, false);
                      }}
                      className="h-[28px] w-[78px] rounded px-2 text-right text-[12px] tabular-nums outline-none"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Placement</span>
                    <select
                      value={drawing.vpPlacement ?? 'left'}
                      onChange={(e) =>
                        updateDrawing(
                          drawing.id,
                          { vpPlacement: e.target.value as 'left' | 'right' },
                          false
                        )
                      }
                      className="h-[28px] w-[78px] rounded px-2 text-[12px] outline-none"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                    >
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <label className="flex flex-col items-center gap-1 text-[11px]">
                      <span style={{ color: 'var(--tv-text-secondary)' }}>Up vol</span>
                      <input
                        type="color"
                        value={drawing.vpUpColor ?? '#2962FF'}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { vpUpColor: e.target.value }, false)
                        }
                        className="h-[24px] w-full cursor-pointer rounded border bg-transparent p-0"
                        style={{ borderColor: 'var(--tv-border-strong)' }}
                      />
                    </label>
                    <label className="flex flex-col items-center gap-1 text-[11px]">
                      <span style={{ color: 'var(--tv-text-secondary)' }}>Down vol</span>
                      <input
                        type="color"
                        value={drawing.vpDownColor ?? '#F2A900'}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { vpDownColor: e.target.value }, false)
                        }
                        className="h-[24px] w-full cursor-pointer rounded border bg-transparent p-0"
                        style={{ borderColor: 'var(--tv-border-strong)' }}
                      />
                    </label>
                    <label className="flex flex-col items-center gap-1 text-[11px]">
                      <span style={{ color: 'var(--tv-text-secondary)' }}>POC</span>
                      <input
                        type="color"
                        value={drawing.vpPocColor ?? '#F23645'}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { vpPocColor: e.target.value }, false)
                        }
                        className="h-[24px] w-full cursor-pointer rounded border bg-transparent p-0"
                        style={{ borderColor: 'var(--tv-border-strong)' }}
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={drawing.vpShowPoc !== false}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { vpShowPoc: e.target.checked }, false)
                        }
                        className="h-4 w-4 accent-[#2962FF]"
                      />
                      <span>Show POC</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={drawing.vpShowVa !== false}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { vpShowVa: e.target.checked }, false)
                        }
                        className="h-4 w-4 accent-[#2962FF]"
                      />
                      <span>Show VAH/VAL</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={drawing.showLabels !== false}
                        onChange={(e) =>
                          updateDrawing(drawing.id, { showLabels: e.target.checked }, false)
                        }
                        className="h-4 w-4 accent-[#2962FF]"
                      />
                      <span>Show labels</span>
                    </label>
                  </div>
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

          {activeTab === 'coordinates' &&
            (isPos && drawing.points.length >= 3 ? (
              (() => {
                const entry = drawing.points[0];
                const tp = drawing.points[1];
                const sl = drawing.points[2];
                const prec = getPricePrecision(entry.price);
                const step = Number((1 / Math.pow(10, prec)).toFixed(prec));
                const rr = getPositionRR(drawing);
                const tpDelta = tp.price - entry.price;
                const tpPct = entry.price ? (tpDelta / entry.price) * 100 : 0;
                const slDelta = sl.price - entry.price;
                const slPct = entry.price ? (slDelta / entry.price) * 100 : 0;
                const entryBar = timeToBarIndex(drawing.symbol, entry.time);
                const endBar = timeToBarIndex(drawing.symbol, tp.time);
                const isLinked = Boolean(drawing.linkedPositionId);

                return (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className="font-medium"
                        style={{ color: 'var(--tv-text-bright)' }}
                      >
                        Risk/Reward (RR)
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={rr !== null ? Number(rr.toFixed(2)) : ''}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val) || val <= 0) return;
                          const nextTp = computePositionTargetForRR(drawing, val);
                          if (nextTp === null) return;
                          updateDrawing(
                            drawing.id,
                            { points: [entry, { ...tp, price: nextTp }, sl] },
                            false
                          );
                        }}
                        className="h-[34px] w-[124px] rounded-md px-2.5 text-right text-[13px] font-semibold tabular-nums outline-none focus:border-[#2962FF]"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                        data-testid="pos-rr-input"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span style={{ color: 'var(--tv-text-secondary)' }}>Entry price</span>
                      <input
                        type="number"
                        step={step}
                        disabled={isLinked}
                        value={Number(entry.price.toFixed(prec))}
                        onChange={(e) => {
                          if (isLinked) return;
                          updatePointPrice(0, e.target.value);
                        }}
                        className="h-[34px] w-[124px] rounded-md px-2.5 text-right text-[13px] tabular-nums outline-none focus:border-[#2962FF] disabled:cursor-not-allowed disabled:opacity-60"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                        data-testid="pos-entry-price"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-col">
                        <span style={{ color: '#089981' }}>Profit level (TP)</span>
                        <span className="text-[10.5px] tabular-nums" style={{ color: '#089981' }}>
                          {tpDelta >= 0 ? '+' : ''}
                          {tpDelta.toFixed(prec)} ({tpPct >= 0 ? '+' : ''}
                          {tpPct.toFixed(2)}%)
                        </span>
                      </div>
                      <input
                        type="number"
                        step={step}
                        value={Number(tp.price.toFixed(prec))}
                        onChange={(e) => updatePointPrice(1, e.target.value)}
                        className="h-[34px] w-[124px] rounded-md px-2.5 text-right text-[13px] tabular-nums outline-none focus:border-[#2962FF]"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                        data-testid="pos-tp-price"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-col">
                        <span style={{ color: '#F23645' }}>Stop level (SL)</span>
                        <span className="text-[10.5px] tabular-nums" style={{ color: '#F23645' }}>
                          {slDelta >= 0 ? '+' : ''}
                          {slDelta.toFixed(prec)} ({slPct >= 0 ? '+' : ''}
                          {slPct.toFixed(2)}%)
                        </span>
                      </div>
                      <input
                        type="number"
                        step={step}
                        value={Number(sl.price.toFixed(prec))}
                        onChange={(e) => updatePointPrice(2, e.target.value)}
                        className="h-[34px] w-[124px] rounded-md px-2.5 text-right text-[13px] tabular-nums outline-none focus:border-[#2962FF]"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-border-strong)',
                        }}
                        data-testid="pos-sl-price"
                      />
                    </div>

                    <div
                      className="flex items-center justify-between gap-3 pt-2"
                      style={{ borderTop: '1px solid var(--tv-border)' }}
                    >
                      <span style={{ color: 'var(--tv-text-secondary)' }}>Entry / End bar</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step={1}
                          disabled={isLinked}
                          value={entryBar}
                          onChange={(e) => {
                            if (isLinked) return;
                            const bar = Number(e.target.value);
                            if (!Number.isFinite(bar)) return;
                            const nextTime = barIndexToTime(drawing.symbol, bar, entry.time);
                            updateDrawing(
                              drawing.id,
                              {
                                points: [
                                  { ...entry, time: nextTime },
                                  tp,
                                  { ...sl, time: nextTime },
                                ],
                              },
                              false
                            );
                          }}
                          className="h-[32px] w-[76px] rounded-md px-2 text-right text-[12.5px] tabular-nums outline-none focus:border-[#2962FF] disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            backgroundColor: 'var(--tv-bg-panel)',
                            color: 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                        />
                        <input
                          type="number"
                          step={1}
                          value={endBar}
                          onChange={(e) => {
                            const bar = Number(e.target.value);
                            if (!Number.isFinite(bar)) return;
                            const clampedBar = isLinked ? Math.max(entryBar + 1, bar) : bar;
                            updatePointBar(1, String(clampedBar));
                          }}
                          className="h-[32px] w-[76px] rounded-md px-2 text-right text-[12.5px] tabular-nums outline-none focus:border-[#2962FF]"
                          style={{
                            backgroundColor: 'var(--tv-bg-panel)',
                            color: 'var(--tv-text-bright)',
                            border: '1px solid var(--tv-border-strong)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="flex flex-col gap-3">
                {(() => {
                  const ptLabels = getPatternPointLabels(drawing.tool);
                  return drawing.points.map((pt, idx) => {
                    const prec = getPricePrecision(pt.price);
                    const step = Number((1 / Math.pow(10, prec)).toFixed(prec));
                    const barVal = timeToBarIndex(drawing.symbol, pt.time);
                    const labelText = ptLabels?.[idx] ?? `#${idx + 1}`;
                    return (
                      <div key={idx} className="flex items-center justify-between gap-3">
                        <span className="shrink-0" style={{ color: 'var(--tv-text-secondary)' }}>
                          {labelText} (price, bar)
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
                  });
                })()}
              </div>
            ))}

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

          {activeTab === 'order' && isPos && <PositionOrderSettingsTab drawing={drawing} />}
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
                    {drawingTemplates.some(
                      (t) => t.name.trim().toLowerCase() === tplName.trim().toLowerCase()
                    )
                      ? 'Update'
                      : 'Save'}
                  </button>
                </div>
                <button
                  type="button"
                  className="w-full rounded px-2 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    const resetPatch = getResetToDefaultPatch(drawing.tool);
                    updateDrawing(drawing.id, resetPatch, false);
                    setAppliedFactoryDefault(true);
                    setDefaultStyleSig(
                      JSON.stringify(extractDrawingStyleDefaults({ ...drawing, ...resetPatch }))
                    );
                    setShowTplMenu(false);
                  }}
                >
                  Apply Default
                </button>
                {drawingTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-1 rounded px-2 py-1 hover:bg-[var(--tv-bg-hover)]"
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      onClick={() => {
                        applyDrawingTemplate(drawing.id, tpl);
                        setShowTplMenu(false);
                      }}
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: tpl.color }}
                      />
                      <span className="truncate">{tpl.name}</span>
                    </button>
                    <button
                      type="button"
                      className="p-0.5 hover:text-[#2962FF]"
                      onClick={() => {
                        saveDrawingTemplate(tpl.name, drawing);
                        setShowTplMenu(false);
                      }}
                      title="Update template with current drawing"
                    >
                      <Save size={12} />
                    </button>
                    <button
                      type="button"
                      className="p-0.5 hover:text-[#F23645]"
                      onClick={() => deleteDrawingTemplate(tpl.id)}
                      title="Delete template"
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
