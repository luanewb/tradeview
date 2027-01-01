import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClockPlus,
  Copy,
  EyeOff,
  GripVertical,
  LayoutGrid,
  Loader2,
  Lock,
  MoreHorizontal,
  PaintBucket,
  Pencil,
  Save,
  Send,
  Settings,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  computePositionTargetForRR,
  getPositionRR,
  getResetToDefaultPatch,
  isPatternGroupTool,
  isPositionTool,
  toolSupportsBackground,
} from '../../constants/drawingTools';
import { executePositionDrawingOrder } from '../../services/binanceTrade';
import {
  resolveEffectiveBrokerForSymbol,
  resolveOrderSettingsForBroker,
} from '../../services/mt5Trade';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type { DrawingObject } from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';
import { TvColorPicker } from '../Common/TvColorPicker';

interface DrawingStyleToolbarProps {
  drawing: DrawingObject;
}

type PopoverType =
  | 'template'
  | 'lineColor'
  | 'bgColor'
  | 'textColor'
  | 'profitColor'
  | 'stopColor'
  | 'width'
  | 'style'
  | 'more'
  | null;

export const DrawingStyleToolbar: React.FC<DrawingStyleToolbarProps> = ({ drawing }) => {
  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const {
    drawingToolbarPos,
    setDrawingToolbarPos,
    drawingTemplates,
    saveDrawingTemplate,
    deleteDrawingTemplate,
    applyDrawingTemplate,
    saveDrawingToolDefaults,
    resetDrawingToolDefaults,
    updateDrawing,
    deleteDrawing,
    cloneDrawing,
    setEditingDrawingId,
    openAlertModal,
    hasActiveAlert,
    positionOrderSettings,
    binanceConfig,
    mt5TradingEnabled,
    mt5Account,
  } = useTradeStore(
    useShallow((s) => ({
      drawingToolbarPos: s.drawingToolbarPos,
      setDrawingToolbarPos: s.setDrawingToolbarPos,
      drawingTemplates: s.drawingTemplates,
      saveDrawingTemplate: s.saveDrawingTemplate,
      deleteDrawingTemplate: s.deleteDrawingTemplate,
      applyDrawingTemplate: s.applyDrawingTemplate,
      saveDrawingToolDefaults: s.saveDrawingToolDefaults,
      resetDrawingToolDefaults: s.resetDrawingToolDefaults,
      updateDrawing: s.updateDrawing,
      deleteDrawing: s.deleteDrawing,
      cloneDrawing: s.cloneDrawing,
      setEditingDrawingId: s.setEditingDrawingId,
      openAlertModal: s.openAlertModal,
      hasActiveAlert: s.alerts.some((a) => a.active && a.sourceDrawingId === drawing.id),
      positionOrderSettings: s.positionOrderSettings,
      binanceConfig: s.binanceConfig,
      mt5TradingEnabled: s.mt5TradingEnabled,
      mt5Account: s.mt5Account,
    }))
  );

  const updateDrawingStyle = (patch: Partial<DrawingObject>, recordUndo: boolean) => {
    updateDrawing(drawing.id, patch, recordUndo);
    saveDrawingToolDefaults(drawing.tool, patch);
  };

  const [openPop, setOpenPop] = useState<PopoverType>(null);
  const [tplName, setTplName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const rrFocusedRef = useRef(false);
  const isPos = isPositionTool(drawing.tool);
  const currentRR = isPos ? getPositionRR(drawing) : null;
  const [rrInput, setRrInput] = useState<string>(() =>
    currentRR !== null ? String(Number(currentRR.toFixed(2))) : ''
  );

  useEffect(() => {
    if (!isPos || rrFocusedRef.current) return;
    setRrInput(currentRR !== null ? String(Number(currentRR.toFixed(2))) : '');
  }, [isPos, currentRR]);

  const applyRR = (raw: string, recordUndo: boolean) => {
    const val = Number(raw);
    if (!Number.isFinite(val) || val <= 0 || drawing.points.length < 3) return;
    const nextTp = computePositionTargetForRR(drawing, val);
    if (nextTp === null || !Number.isFinite(nextTp)) return;
    updateDrawing(
      drawing.id,
      {
        points: [
          drawing.points[0],
          { ...drawing.points[1], price: nextTp },
          drawing.points[2],
        ],
      },
      recordUndo
    );
  };

  useEffect(() => {
    const onDocDown = (e: PointerEvent | MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenPop(null);
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, []);

  const togglePop = (p: Exclude<PopoverType, null>) => {
    setOpenPop((cur) => (cur === p ? null : p));
  };

  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
    const rect = barRef.current?.getBoundingClientRect();
    const originX = rect?.left ?? 260;
    const originY = rect?.top ?? 120;
    const startX = e.clientX;
    const startY = e.clientY;
    const w = rect?.width ?? 360;
    const h = rect?.height ?? 38;
    const pid = e.pointerId;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      const nextX = Math.max(8, Math.min(window.innerWidth - w - 8, originX + (ev.clientX - startX)));
      const nextY = Math.max(8, Math.min(window.innerHeight - h - 8, originY + (ev.clientY - startY)));
      setDrawingToolbarPos({ x: nextX, y: nextY });
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const lineOpacity = drawing.opacity ?? 100;
  const textColor = drawing.textColor ?? '#2962FF';
  const textOpacity = drawing.textOpacity ?? 100;

  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
  const clampedPos = drawingToolbarPos
    ? {
        x: Math.max(8, Math.min(Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 400) - 240), drawingToolbarPos.x)),
        y: Math.max(8, Math.min(Math.max(8, (typeof window !== 'undefined' ? window.innerHeight : 700) - 140), drawingToolbarPos.y)),
      }
    : null;

  const posStyle: React.CSSProperties = isNarrow
    ? clampedPos
      ? { left: `${clampedPos.x}px`, top: `${clampedPos.y}px` }
      : { left: '50%', top: 'calc(var(--sat) + 56px)', transform: 'translateX(-50%)' }
    : drawingToolbarPos
    ? { left: `${drawingToolbarPos.x}px`, top: `${drawingToolbarPos.y}px` }
    : { left: '50%', top: '78px', transform: 'translateX(-50%)' };

  const btnCls = (active = false) =>
    `tv-btn relative h-[32px] w-[32px] rounded ${active ? 'tv-btn-active' : ''}`;

  return (
    <div
      ref={barRef}
      className="pointer-events-auto fixed z-40 flex max-w-[calc(100vw-16px)] flex-wrap items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 md:max-w-none md:flex-nowrap md:justify-start"
      style={{
        ...posStyle,
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border-strong)',
        boxShadow: 'var(--tv-shadow)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      data-testid="drawing-style-toolbar"
    >
      {/* Drag grip */}
      <button
        type="button"
        onPointerDown={startDrag}
        className={`flex h-[30px] w-[18px] items-center justify-center rounded ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ color: 'var(--tv-text-muted)', touchAction: 'none' }}
        title="Drag toolbar"
      >
        <GripVertical size={17} />
      </button>

      {/* Templates */}
      <div className="relative">
        <button
          type="button"
          className={btnCls(openPop === 'template')}
          onClick={() => togglePop('template')}
          title="Templates"
        >
          <LayoutGrid size={18} />
        </button>
        {openPop === 'template' && (
          <div
            className="tv-modal-enter absolute left-0 top-[36px] z-50 w-[210px] rounded-md p-2 text-[12px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!tplName.trim()) return;
                saveDrawingTemplate(tplName, drawing);
                setTplName('');
              }}
              className="mb-2 flex gap-1"
            >
              <input
                type="text"
                placeholder="Template name..."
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
                type="submit"
                className="rounded px-2 text-[11px] font-medium text-white"
                style={{ backgroundColor: 'var(--tv-accent)' }}
              >
                {drawingTemplates.some(
                  (t) => t.name.trim().toLowerCase() === tplName.trim().toLowerCase()
                )
                  ? 'Update'
                  : 'Save'}
              </button>
            </form>
            <button
              type="button"
              className="flex w-full items-center rounded px-2 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                updateDrawing(drawing.id, getResetToDefaultPatch(drawing.tool), true);
                resetDrawingToolDefaults(drawing.tool);
                setOpenPop(null);
              }}
            >
              Apply Default
            </button>
            {drawingTemplates.length > 0 && (
              <>
                <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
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
                        setOpenPop(null);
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
                        setOpenPop(null);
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
              </>
            )}
          </div>
        )}
      </div>

      {/* Inline RR input, 1-click Order button & quick TP/SL colors for Long/Short Position */}
      {isPos && (
        <>
          {(() => {
            const isLongPos = drawing.tool === 'long_position';
            const effectiveBroker = resolveEffectiveBrokerForSymbol({
              symbol: drawing.symbol,
              preferredBroker: positionOrderSettings.broker,
              isAdmin,
              mt5TradingEnabled,
            });
            const effSettings = resolveOrderSettingsForBroker(
              positionOrderSettings,
              effectiveBroker
            );
            const brokerTag =
              effectiveBroker === 'paper'
                ? 'Paper'
                : effectiveBroker === 'mt5'
                ? mt5Account?.tradeMode === 'real'
                  ? 'MT5 LIVE'
                  : 'MT5 DEMO'
                : binanceConfig?.mode === 'mainnet'
                ? 'Binance LIVE'
                : 'Binance Testnet';
            const sizingDesc =
              effSettings.sizingMode === 'risk_usd'
                ? `Risk $${effSettings.riskUsd}`
                : effSettings.sizingMode === 'risk_pct'
                ? `Risk ${effSettings.riskPct}%`
                : effSettings.sizingMode === 'margin_usd'
                ? `Margin $${effSettings.marginUsd}`
                : effectiveBroker === 'mt5'
                ? `${effSettings.quantity} lot`
                : `Qty ${effSettings.quantity}`;
            const tpSlDesc = [
              effSettings.attachTp ? 'TP' : null,
              effSettings.attachSl ? 'SL' : null,
            ]
              .filter(Boolean)
              .join('/');
            return (
              <button
                type="button"
                disabled={submittingOrder}
                onClick={() => {
                  setSubmittingOrder(true);
                  void executePositionDrawingOrder(drawing).finally(() =>
                    setSubmittingOrder(false)
                  );
                }}
                className="mx-0.5 inline-flex h-[28px] shrink-0 items-center gap-1 rounded px-2.5 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{
                  backgroundColor: isLongPos ? '#089981' : '#F23645',
                }}
                title={`1-click ${brokerTag} ${effSettings.orderType.toUpperCase()} ${
                  isLongPos ? 'LONG' : 'SHORT'
                } • ${sizingDesc}${
                  effectiveBroker === 'binance' &&
                  effSettings.marketType === 'futures'
                    ? ` • ${effSettings.leverage}x`
                    : ''
                }${tpSlDesc ? ` • ${tpSlDesc}` : ''} (configure in Settings → Order)`}
                data-testid="dst-order-btn"
              >
                {submittingOrder ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Send size={12} />
                )}
                <span>Order</span>
                <span className="rounded bg-black/20 px-1 py-[1px] text-[9.5px] font-bold uppercase tracking-wide">
                  {effSettings.orderType === 'market' ? 'MKT' : 'LMT'}
                </span>
              </button>
            );
          })()}

          <div
            className="mx-0.5 flex h-[28px] items-center gap-1 rounded px-1.5"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              border: '1px solid var(--tv-border-strong)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            title="Risk/Reward ratio (auto-adjusts Take Profit)"
          >
            <span
              className="text-[10.5px] font-semibold tracking-wide"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              RR
            </span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={rrInput}
              onFocus={() => {
                rrFocusedRef.current = true;
              }}
              onChange={(e) => {
                const next = e.target.value;
                setRrInput(next);
                applyRR(next, false);
              }}
              onBlur={(e) => {
                rrFocusedRef.current = false;
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val > 0) {
                  applyRR(e.target.value, true);
                  setRrInput(String(Number(val.toFixed(2))));
                } else if (currentRR !== null) {
                  setRrInput(String(Number(currentRR.toFixed(2))));
                }
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  applyRR(e.currentTarget.value, true);
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  rrFocusedRef.current = false;
                  if (currentRR !== null) {
                    setRrInput(String(Number(currentRR.toFixed(2))));
                  }
                  e.currentTarget.blur();
                }
              }}
              className="h-[22px] w-[54px] bg-transparent text-right text-[12px] font-medium tabular-nums outline-none"
              style={{ color: 'var(--tv-text-bright)' }}
              data-testid="dst-rr-input"
            />
          </div>

          <div className="relative">
            <button
              type="button"
              className={btnCls(openPop === 'profitColor')}
              onClick={() => togglePop('profitColor')}
              title="Profit color"
              data-testid="dst-profit-color-btn"
            >
              <span
                className="h-4 w-4 rounded-sm border"
                style={{
                  backgroundColor: drawing.profitColor ?? '#089981',
                  borderColor: 'var(--tv-border-strong)',
                }}
              />
            </button>
            {openPop === 'profitColor' && (
              <div className="absolute left-0 top-[36px] z-50">
                <TvColorPicker
                  color={drawing.profitColor ?? '#089981'}
                  opacity={drawing.bgOpacity ?? 20}
                  onChangeColor={(hex) => updateDrawingStyle({ profitColor: hex }, true)}
                  onChangeOpacity={(op) =>
                    updateDrawingStyle({ bgOpacity: Math.min(60, op) }, false)
                  }
                  testId="profit-color-picker"
                />
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              className={btnCls(openPop === 'stopColor')}
              onClick={() => togglePop('stopColor')}
              title="Stop color"
              data-testid="dst-stop-color-btn"
            >
              <span
                className="h-4 w-4 rounded-sm border"
                style={{
                  backgroundColor: drawing.stopColor ?? '#F23645',
                  borderColor: 'var(--tv-border-strong)',
                }}
              />
            </button>
            {openPop === 'stopColor' && (
              <div className="absolute left-0 top-[36px] z-50">
                <TvColorPicker
                  color={drawing.stopColor ?? '#F23645'}
                  opacity={drawing.bgOpacity ?? 20}
                  onChangeColor={(hex) => updateDrawingStyle({ stopColor: hex }, true)}
                  onChangeOpacity={(op) =>
                    updateDrawingStyle({ bgOpacity: Math.min(60, op) }, false)
                  }
                  testId="stop-color-picker"
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* Background Color (Rectangle & Pattern/Cycle tools with fill) */}
      {(drawing.tool === 'rectangle' ||
        (isPatternGroupTool(drawing.tool) && toolSupportsBackground(drawing.tool))) && (() => {
        const bgColor = drawing.bgColor ?? drawing.color;
        const bgOpacity = drawing.bgOpacity ?? 16;
        return (
          <div className="relative">
            <button
              type="button"
              className={btnCls(openPop === 'bgColor')}
              onClick={() => togglePop('bgColor')}
              title="Background color"
              data-testid="dst-bg-color-btn"
            >
              <div className="flex flex-col items-center justify-center">
                <PaintBucket size={16} />
                <span
                  className="mt-[1px] h-[3px] w-[18px] rounded-full"
                  style={{
                    backgroundColor: bgColor,
                    opacity: drawing.showBackground === false ? 0.2 : Math.max(0.25, bgOpacity / 100),
                  }}
                />
              </div>
            </button>
            {openPop === 'bgColor' && (
              <div className="absolute left-0 top-[36px] z-50">
                <TvColorPicker
                  color={bgColor}
                  opacity={bgOpacity}
                  onChangeColor={(hex) =>
                    updateDrawingStyle({ bgColor: hex, showBackground: true }, true)
                  }
                  onChangeOpacity={(op) =>
                    updateDrawingStyle({ bgOpacity: op, showBackground: true }, false)
                  }
                  testId="bg-color-picker"
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* Line Color */}
      <div className="relative">
        <button
          type="button"
          className={btnCls(openPop === 'lineColor')}
          onClick={() => togglePop('lineColor')}
          title="Line color"
          data-testid="dst-line-color-btn"
        >
          <div className="flex flex-col items-center justify-center">
            <Pencil size={17} />
            <span
              className="mt-[1px] h-[3px] w-[18px] rounded-full"
              style={{ backgroundColor: drawing.color, opacity: Math.max(0.25, lineOpacity / 100) }}
            />
          </div>
        </button>
        {openPop === 'lineColor' && (
          <div className="absolute left-0 top-[36px] z-50">
            <TvColorPicker
              color={drawing.color}
              opacity={lineOpacity}
              onChangeColor={(hex) => updateDrawingStyle({ color: hex }, true)}
              onChangeOpacity={(op) => updateDrawingStyle({ opacity: op }, false)}
              testId="line-color-picker"
            />
          </div>
        )}
      </div>

      {/* Text Color */}
      <div className="relative">
        <button
          type="button"
          className={btnCls(openPop === 'textColor')}
          onClick={() => togglePop('textColor')}
          title="Text color"
          data-testid="dst-text-color-btn"
        >
          <div className="flex flex-col items-center justify-center leading-none">
            <span className="font-serif text-[14px] font-semibold">T</span>
            <span
              className="mt-[1px] h-[3px] w-[16px] rounded-full"
              style={{ backgroundColor: textColor, opacity: Math.max(0.25, textOpacity / 100) }}
            />
          </div>
        </button>
        {openPop === 'textColor' && (
          <div className="absolute left-0 top-[36px] z-50">
            <TvColorPicker
              color={textColor}
              opacity={textOpacity}
              onChangeColor={(hex) =>
                updateDrawingStyle({ textColor: hex, showText: true }, true)
              }
              onChangeOpacity={(op) =>
                updateDrawingStyle({ textOpacity: op, showText: true }, false)
              }
              testId="text-color-picker"
            />
          </div>
        )}
      </div>

      {/* Line Width */}
      <div className="relative">
        <button
          type="button"
          className="tv-btn h-[32px] gap-1 rounded px-2 text-[12px] tabular-nums"
          style={{
            backgroundColor: openPop === 'width' ? 'var(--tv-bg-hover)' : undefined,
          }}
          onClick={() => togglePop('width')}
          title="Line thickness"
        >
          <span
            className="inline-block w-[12px] rounded-full"
            style={{
              height: `${Math.max(1, Math.min(8, Math.round(drawing.lineWidth)))}px`,
              backgroundColor: 'var(--tv-text-primary)',
            }}
          />
          <span>{Math.round(drawing.lineWidth)}px</span>
        </button>
        {openPop === 'width' && (
          <div
            className="tv-modal-enter absolute left-0 top-[36px] z-50 w-[108px] rounded-md py-1"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            {(drawing.tool === 'highlighter' ? [8, 12, 16, 24] : [1, 2, 3, 4]).map((w) => (
              <button
                key={w}
                type="button"
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-[12px] hover:bg-[var(--tv-bg-hover)]"
                style={{
                  color:
                    Math.round(drawing.lineWidth) === w
                      ? 'var(--tv-accent)'
                      : 'var(--tv-text-primary)',
                }}
                onClick={() => {
                  updateDrawingStyle({ lineWidth: w }, true);
                  setOpenPop(null);
                }}
              >
                <span
                  className="inline-block w-[32px] rounded-full"
                  style={{ height: `${Math.min(8, w)}px`, backgroundColor: 'currentColor' }}
                />
                <span className="tabular-nums">{w}px</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Line Style */}
      <div className="relative">
        <button
          type="button"
          className={btnCls(openPop === 'style')}
          onClick={() => togglePop('style')}
          title="Line style"
        >
          <svg width="18" height="10" viewBox="0 0 18 10">
            <line
              x1="1"
              y1="5"
              x2="17"
              y2="5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray={
                drawing.lineStyle === 'dashed'
                  ? '4 2.5'
                  : drawing.lineStyle === 'dotted'
                  ? '1.5 2.5'
                  : undefined
              }
            />
          </svg>
        </button>
        {openPop === 'style' && (
          <div
            className="tv-modal-enter absolute left-0 top-[36px] z-50 w-[132px] rounded-md py-1"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            {(
              [
                { id: 'solid', label: 'Line', dash: undefined },
                { id: 'dashed', label: 'Dashed line', dash: '5 3' },
                { id: 'dotted', label: 'Dotted line', dash: '1.5 3' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] hover:bg-[var(--tv-bg-hover)]"
                style={{
                  color:
                    drawing.lineStyle === s.id
                      ? 'var(--tv-accent)'
                      : 'var(--tv-text-primary)',
                }}
                onClick={() => {
                  updateDrawingStyle({ lineStyle: s.id }, true);
                  setOpenPop(null);
                }}
              >
                <svg width="24" height="10" viewBox="0 0 24 10">
                  <line
                    x1="1"
                    y1="5"
                    x2="23"
                    y2="5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray={s.dash}
                  />
                </svg>
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Settings (opens 4-tab modal) */}
      <button
        type="button"
        className={btnCls(false)}
        onClick={() => {
          setOpenPop(null);
          setEditingDrawingId(drawing.id);
        }}
        title="Settings"
        data-testid="dst-settings-btn"
      >
        <Settings size={18} />
      </button>

      {/* Add alert on line */}
      <button
        type="button"
        className={btnCls(hasActiveAlert)}
        onClick={() => {
          setOpenPop(null);
          const state = useTradeStore.getState();
          const activePane =
            state.panes.find((p) => p.id === state.activePaneId) ?? state.panes[0];
          openAlertModal(drawing.points[0]?.price ?? null, {
            symbol: drawing.symbol,
            interval: activePane?.interval,
            sourceDrawingId: drawing.id,
            sourceDrawingTool: drawing.tool,
          });
        }}
        title={hasActiveAlert ? 'Add alert on this line (alert active)' : 'Add alert on this line'}
      >
        <AlarmClockPlus size={18} />
      </button>

      {/* Lock */}
      <button
        type="button"
        className={btnCls(drawing.locked)}
        onClick={() => updateDrawing(drawing.id, { locked: !drawing.locked }, true)}
        title={drawing.locked ? 'Unlock' : 'Lock'}
      >
        {drawing.locked ? <Lock size={17} /> : <Unlock size={17} />}
      </button>

      {/* Delete */}
      <button
        type="button"
        className={btnCls(false)}
        style={{ color: 'var(--tv-text-primary)' }}
        onClick={() => deleteDrawing(drawing.id)}
        title="Remove ( Del )"
      >
        <Trash2 size={17} />
      </button>

      {/* More (...) */}
      <div className="relative">
        <button
          type="button"
          className={btnCls(openPop === 'more')}
          onClick={() => togglePop('more')}
          title="More"
        >
          <MoreHorizontal size={18} />
        </button>
        {openPop === 'more' && (
          <div
            className="tv-modal-enter absolute right-0 top-[36px] z-50 w-[140px] rounded-md py-1 text-[12.5px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                cloneDrawing(drawing.id);
                setOpenPop(null);
              }}
            >
              <Copy size={14} />
              <span>Clone</span>
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                updateDrawing(drawing.id, { visible: false }, true);
                setOpenPop(null);
              }}
            >
              <EyeOff size={14} />
              <span>Hide</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
