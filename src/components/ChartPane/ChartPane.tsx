import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  PriceScaleMode,
  TickMarkType,
  createChart,
  createSeriesMarkers,
  type AutoscaleInfo,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type MouseEventParams,
  type SeriesMarker,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  ChevronsRight,
  Code2,
  Copy,
  Eye,
  EyeOff,
  MoreHorizontal,
  RotateCcw,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  INDICATOR_CATALOG,
  INTERVAL_LABELS,
  INTERVAL_SECONDS,
  RANGE_SHORTCUTS,
  isOscillatorIndicator,
} from '../../constants/defaults';
import { getSymbolInfo } from '../../constants/markets';
import { evaluateAndExecuteAutoTradeBots } from '../../services/autoTradeEngine';
import { placeBinanceOrder, resolveBinanceTradingSymbol } from '../../services/binanceTrade';
import {
  placeMt5Order,
  resolveEffectiveBrokerForSymbol,
  resolveMt5TradingSymbol,
} from '../../services/mt5Trade';
import { playChime } from '../../utils/sound';
import { SymbolLogo } from '../Common/SymbolLogo';
import { BUILTIN_24H_VOLUME_PINE_CODE } from '../../constants/pineTemplates';
import {
  fetchKlines,
  getCachedKlines,
  getMt5BridgeStatus,
  klineWS,
  mergeHistoricalKlinesToCache,
  readDiskCachedKlines,
  syncKlinesDelta,
} from '../../services/binance';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import { isAdminUser } from '../../utils/adminAuth';
import type {
  Candle,
  ChartPaneConfig,
  ChartViewportState,
  DrawingPoint,
  IndicatorConfig,
  Interval,
} from '../../types/trading';
import { emitCrosshair, subscribeCrosshair } from '../../utils/crosshairBus';
import { getSymbolCandles, setSymbolCandles, subscribeCandles } from '../../utils/activeCandlesRegistry';
import {
  composeTradingViewSnapshot,
  type SnapshotIndicatorItem,
  type SnapshotMeta,
  type SnapshotSubPaneLegend,
} from '../../utils/chartSnapshot';
import {
  isViewportMatchingPane,
  registerPaneViewportCapturer,
  type LivePaneViewportSnapshot,
} from '../../utils/paneViewportRegistry';
import { isIndicatorOrStrategyAlert } from '../../utils/alerts';
import { isStrategyIndicator } from '../../utils/indicatorAlerts';
import { AlertClockIcon } from '../icons/TvIcons';
import {
  calculateADL,
  calculateADX,
  calculateALMA,
  calculateATR,
  calculateAwesomeOscillator,
  calculateBollingerBands,
  calculateBollingerPctB,
  calculateBollingerWidth,
  calculateCCI,
  calculateCMF,
  calculateDEMA,
  calculateDonchianChannels,
  calculateEMA,
  calculateEnvelopes,
  calculateHMA,
  calculateHeikinAshi,
  calculateIchimoku,
  calculateKeltnerChannels,
  calculateLinearRegression,
  calculateMACD,
  calculateMFI,
  calculateMomentum,
  calculateOBV,
  calculateParabolicSAR,
  calculatePivotPoints,
  calculateROC,
  calculateRSI,
  calculateRollingHighLow,
  calculateSMA,
  calculateStochRSI,
  calculateStochastic,
  calculateStrategyBB,
  calculateStrategyMACross,
  calculateStrategyRSI,
  calculateStrategySuperTrend,
  calculateSuperTrend,
  calculateTEMA,
  calculateTSI,
  calculateVWAP,
  calculateVWMA,
  calculateVisibleVolumeProfileLevels,
  calculateWMA,
  calculateWilliamsR,
  detectCandlestickPatterns,
  formatCountdown,
  formatPrice,
  formatVolume,
  getPricePrecision,
  type LinePoint,
} from '../../utils/indicators';
import {
  executePineScript,
  extractRequestedTimeframes,
  parsePineHeader,
  primePineExecCache,
  type PineBgColorOutput,
  type PineBoxOutput,
  type PineExecutionResult,
  type PineFillOutput,
  type PineLabelOutput,
  type PineLineFillOutput,
  type PineLineOutput,
  type PineTableOutput,
} from '../../utils/pineEngine';
import {
  recordPineUiMetadata,
  updatePineUiMetadataTail,
} from '../../utils/pineResultRegistry';
import {
  clearPineWorkerPane,
  runPineScriptsInWorker,
  type PineDeltaResult,
  type PineWorkerScriptTask,
} from '../../utils/pineWorkerClient';
import { precomputePineEvalsForAlerts } from '../../utils/indicatorAlerts';
import {
  applyHexOpacity,
  applyIndicatorSource,
  applyLineOffset,
  calculateSmoothingOnPoints,
  getBuiltinIndicatorPinePreview,
  isIndicatorVisibleOnInterval,
  supportsIndicatorSmoothing,
  supportsIndicatorSource,
} from '../../utils/indicatorHelpers';
import { resolveStrategyTestingBounds } from '../../utils/strategyAnalytics';
import {
  formatChartCrosshairTime,
  formatChartTickMark,
  resolveEffectiveTimezone,
} from '../../utils/timezones';
import {
  fetchFtmoRestrictedEvents,
  getFtmoCurrenciesForSymbol,
  type FtmoEventItem,
} from '../../services/marketIntel';
import { ChartTradingOverlay } from './ChartTradingOverlay';
import { DrawingOverlay } from './DrawingOverlay';
import {
  CurrencyFlagIcon,
  FtmoCalendarOverlay,
  formatClockInTz,
  formatCountdownVi,
  formatEventTimeInTz,
} from './FtmoCalendarOverlay';
import {
  IndicatorFillsPrimitive,
  type IndicatorPrimitiveFill,
} from './IndicatorFillsPrimitive';
import { LineBreakPrimitive } from './LineBreakPrimitive';
import { PineDrawingsPrimitive } from './PineDrawingsPrimitive';
import {
  StrategyOverlaysPrimitive,
  type OverlayShapeSeries,
  type OverlayTradeGroup,
} from './StrategyOverlaysPrimitive';
import { TimezoneMenu } from './TimezoneMenu';

export interface ChartPaneHandle {
  takeScreenshot: (options?: { author?: string }) => {
    canvas: HTMLCanvasElement;
    meta: SnapshotMeta;
  } | null;
  scrollToRecent: () => void;
  shiftPointsVertically: (points: DrawingPoint[], deltaY: number) => DrawingPoint[] | null;
}

interface ChartPaneProps {
  pane: ChartPaneConfig;
  isActive: boolean;
  showActiveBorder: boolean;
}

function isIntradayInterval(interval: Interval): boolean {
  return interval !== '1d' && interval !== '3d' && interval !== '1w' && interval !== '1M';
}

function getIndicatorLegendParts(ind: IndicatorConfig): { title: string; inputs: string } {
  if (ind.type === 'PINE') {
    const hdr = ind.pineCode ? parsePineHeader(ind.pineCode) : null;
    const title = hdr?.shortTitle || ind.pineName || hdr?.title || 'Pine Script';
    if (ind.showStatusLineInputs === false || !hdr) return { title, inputs: '' };
    const vals: string[] = [];
    for (const inp of hdr.inputs.slice(0, 3)) {
      const v = ind.pineInputs && ind.pineInputs[inp.id] !== undefined ? ind.pineInputs[inp.id] : inp.defaultValue;
      if (typeof v === 'boolean' || typeof v === 'string') {
        if (inp.type === 'source') vals.push(String(v));
      } else if (typeof v === 'number') {
        vals.push(String(v));
      }
    }
    return { title, inputs: vals.join(' ') };
  }
  const meta = INDICATOR_CATALOG.find((c) => c.type === ind.type);
  const title = meta?.shortName ?? ind.type;
  if (ind.showStatusLineInputs === false) return { title, inputs: '' };
  if (ind.type === 'VOL_24H') {
    const src = String(ind.pineInputs?.price ?? 'close');
    return { title, inputs: src };
  }
  const parts = Object.values(ind.params).map(String);
  if (supportsIndicatorSource(ind.type)) parts.push(ind.source ?? 'close');
  return { title, inputs: parts.join(' ') };
}

function toLwcLineStyle(s?: 'solid' | 'dashed' | 'dotted'): LineStyle {
  if (s === 'dashed') return LineStyle.Dashed;
  if (s === 'dotted') return LineStyle.Dotted;
  return LineStyle.Solid;
}

interface IndicatorValueTrack {
  domKey: string;
  color: string;
  byTime: Map<number, number>;
  lastValue: number;
  precision: number;
  isVolumeFormat?: boolean;
  sparse?: boolean;
  hasValueAtLastBar?: boolean;
}

interface LiveSeriesSlot {
  series: ISeriesApi<SeriesType>;
  pIdx: number;
  plotType: 'line' | 'stepline' | 'area' | 'columns' | 'histogram' | 'circles';
  lineBreak: boolean;
  lineBreakPrimitive?: LineBreakPrimitive;
  lastTime: number;
  lastLen: number;
  hasValueAtLastBar: boolean;
  lvv: boolean;
  color: string;
  baseColor?: string;
  baseWidth?: 1 | 2 | 3 | 4;
  baseStyle?: 'solid' | 'dashed' | 'dotted';
  prec: number;
  isVolumeFormat?: boolean;
}

interface LiveIndicatorEntry {
  indType: IndicatorConfig['type'];
  slots: Map<string, LiveSeriesSlot>;
  fillPrimitive: IndicatorFillsPrimitive | null;
  hlinesCount: number;
  paneIndex: number;
  vrvpLines?: { poc: IPriceLine; vah: IPriceLine; val: IPriceLine };
  subFirstSeries?: ISeriesApi<SeriesType>;
}

const EMPTY_PINE_MAP = new Map<string, PineExecutionResult>();

function buildCandlesSig(candles: Candle[]): string {
  const len = candles.length;
  if (len === 0) return '0';
  const f = candles[0];
  const l = candles[len - 1];
  const p = len >= 2 ? candles[len - 2].close : 0;
  return `${len}:${f.time}:${p}:${l.time}:${l.open}:${l.high}:${l.low}:${l.close}:${l.volume}`;
}

function buildMtfCandlesSig(mtfCandles: Record<string, Candle[]>): string {
  const keys = Object.keys(mtfCandles).sort();
  if (keys.length === 0) return '';
  let out = '';
  for (let i = 0; i < keys.length; i += 1) {
    const tf = keys[i];
    const arr = mtfCandles[tf] ?? [];
    const len = arr.length;
    const f = len > 0 ? arr[0].time : 0;
    const l = len > 0 ? arr[len - 1] : undefined;
    out += `${tf}:${len}:${f}:${l?.time ?? 0}:${l?.high ?? 0}:${l?.low ?? 0}:${l?.close ?? 0};`;
  }
  return out;
}

function buildPineTaskCacheSig(task: PineWorkerScriptTask, theme: 'dark' | 'light'): string {
  const inputs = task.inputOverrides
    ? Object.keys(task.inputOverrides)
        .sort()
        .map((k) => `${k}=${String(task.inputOverrides![k])}`)
        .join(';')
    : '';
  const strat = task.strategyOverrides
    ? JSON.stringify(task.strategyOverrides)
    : '';
  return `${task.code.length}:${task.code}\0${inputs}\0${strat}\0${theme}`;
}

function buildIndicatorsStructSig(indicators: IndicatorConfig[], interval: Interval): string {
  let out = `${interval}|`;
  for (let i = 0; i < indicators.length; i += 1) {
    const ind = indicators[i];
    const visIv = isIndicatorVisibleOnInterval(ind, interval) ? '1' : '0';
    let psStruct = '';
    if (ind.plotStyles) {
      const keys = Object.keys(ind.plotStyles).sort();
      for (let ki = 0; ki < keys.length; ki += 1) {
        const k = keys[ki];
        const sc = ind.plotStyles[k];
        if (!sc) continue;
        psStruct += `${k}:${sc.visible === false ? 0 : 1}:${sc.plotType ?? ''}:${sc.location ?? ''},`;
      }
    }
    const inputs = ind.pineInputs
      ? Object.keys(ind.pineInputs)
          .sort()
          .map((k) => `${k}=${String(ind.pineInputs![k])}`)
          .join(',')
      : '';
    const params = ind.params
      ? Object.keys(ind.params)
          .sort()
          .map((k) => `${k}=${String(ind.params[k])}`)
          .join(',')
      : '';
    const sm = ind.smoothing
      ? `${ind.smoothing.type}:${ind.smoothing.length}:${ind.smoothing.bbMult ?? ''}`
      : '';
    const go = ind.graphicObjects ? JSON.stringify(ind.graphicObjects) : '';
    const codeTag = ind.pineCode ? `${ind.pineCode.length}:${ind.pineCode}` : '';
    out += `[${ind.id}|${ind.type}|${ind.visible ? 1 : 0}|${visIv}|${params}|${ind.source ?? ''}|${ind.offset ?? 0}|${sm}|${ind.precision ?? ''}|${ind.showPriceScaleLabels ?? ''}|${inputs}|${psStruct}|${go}|${codeTag}]`;
  }
  return out;
}

function buildLineBreakSegments(
  clean: { time: Time; value: number; color?: string }[],
  candleIndexByTime: Map<number, number>
): { time: number; value: number; color?: string }[][] {
  const segments: { time: number; value: number; color?: string }[][] = [];
  let curSeg: { time: number; value: number; color?: string }[] = [];
  let prevIdx: number | null = null;
  for (const pt of clean) {
    const ptTime = Number(pt.time);
    const idx = candleIndexByTime.get(ptTime);
    if (idx !== undefined && prevIdx !== null && idx - prevIdx > 1) {
      if (curSeg.length > 0) segments.push(curSeg);
      curSeg = [];
    }
    curSeg.push({ time: ptTime, value: pt.value, color: pt.color });
    prevIdx = idx ?? null;
  }
  if (curSeg.length > 0) segments.push(curSeg);
  return segments;
}

function applyOpacityToCssColor(color: string, opacity: number): string {
  const alpha = Math.max(0, Math.min(1, opacity / 100));
  const c = color.trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
    }
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
    }
  }
  const rgba = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgba) {
    return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${alpha.toFixed(2)})`;
  }
  return color;
}

function buildStyledPineFills(
  fills: PineFillOutput[],
  bgcolors: PineBgColorOutput[],
  plotStyles: IndicatorConfig['plotStyles']
): IndicatorPrimitiveFill[] {
  const styledFills: IndicatorPrimitiveFill[] = [];
  fills.forEach((f, fi) => {
    const fc = plotStyles?.[`fill_${fi}`];
    if (fc?.visible === false) return;
    if (f.kind === 'hline' || f.kind === 'plot') {
      const col = fc?.color ? applyHexOpacity(fc.color, fc.opacity) : f.color;
      styledFills.push({ ...f, color: col });
    } else {
      const topCol = fc?.color ? applyHexOpacity(fc.color, fc.opacity) : f.topColor;
      const botCol = fc?.color ? applyHexOpacity(fc.color, 0) : f.bottomColor;
      styledFills.push({ ...f, topColor: topCol, bottomColor: botCol });
    }
  });
  bgcolors.forEach((bg, bi) => {
    const bc = plotStyles?.[`bgcolor_${bi}`];
    if (bc?.visible === false || bg.bars.length === 0) return;
    let bars: { time: number; color: string }[];
    if (bc?.color) {
      const overrideCol = applyOpacityToCssColor(bc.color, bc.opacity ?? 100);
      bars = bg.bars.map((b) => ({ time: b.time, color: overrideCol }));
    } else if (bc?.opacity !== undefined) {
      const opacity = bc.opacity;
      bars = bg.bars.map((b) => ({
        time: b.time,
        color: applyOpacityToCssColor(b.color, opacity),
      }));
    } else {
      bars = bg.bars;
    }
    styledFills.push({
      kind: 'bgcolor',
      bars,
      title: bg.title,
    });
  });
  return styledFills;
}

function computeMainMarkersSignature(markers: SeriesMarker<Time>[]): string {
  if (markers.length === 0) return '';
  let sig = `${markers.length}|`;
  for (let i = 0; i < markers.length; i += 1) {
    const m = markers[i];
    sig += `${String(m.time)}:${m.position}:${m.shape}:${m.color}:${m.text ?? ''},`;
  }
  return sig;
}

function sanitizeLineData(points: LinePoint[]): { time: Time; value: number; color?: string }[] {
  const out: { time: Time; value: number; color?: string }[] = [];
  let lastTime = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.time) || !Number.isFinite(p.value)) continue;
    if (p.time <= lastTime) continue;
    lastTime = p.time;
    out.push(
      p.color
        ? { time: p.time as Time, value: p.value, color: p.color }
        : { time: p.time as Time, value: p.value }
    );
  }
  return out;
}

function applyPriceScaleState(
  chart: IChartApi,
  opts: {
    logScale: boolean;
    percentScale: boolean;
    autoScale: boolean;
    invertScale: boolean;
    priceRange?: { from: number; to: number } | null;
  }
): boolean {
  const mode = opts.percentScale
    ? PriceScaleMode.Percentage
    : opts.logScale
    ? PriceScaleMode.Logarithmic
    : PriceScaleMode.Normal;
  const invertScale = Boolean(opts.invertScale);
  const priceScale = chart.priceScale('right');
  const pr = opts.priceRange;
  const hasValidRange =
    !opts.autoScale &&
    !opts.percentScale &&
    Boolean(pr) &&
    Number.isFinite(pr!.from) &&
    Number.isFinite(pr!.to) &&
    pr!.from < pr!.to;

  if (hasValidRange && pr) {
    if (mode === PriceScaleMode.Logarithmic) {
      // Ensure lightweight-charts computes _logFormula for the current series magnitude first.
      priceScale.applyOptions({
        mode: PriceScaleMode.Logarithmic,
        autoScale: true,
        invertScale,
      });
      priceScale.getVisibleRange();
      priceScale.applyOptions({
        mode: PriceScaleMode.Normal,
        autoScale: false,
        invertScale,
      });
      priceScale.setVisibleRange({ from: pr.from, to: pr.to });
      priceScale.applyOptions({
        mode: PriceScaleMode.Logarithmic,
        autoScale: false,
        invertScale,
      });
    } else {
      priceScale.applyOptions({
        mode: PriceScaleMode.Normal,
        autoScale: false,
        invertScale,
      });
      priceScale.setVisibleRange({ from: pr.from, to: pr.to });
      priceScale.applyOptions({
        autoScale: false,
        invertScale,
      });
    }
    return false;
  }

  priceScale.applyOptions({
    mode,
    autoScale: true,
    invertScale,
  });
  priceScale.setAutoScale(true);
  return true;
}

function computeRestoredLogicalRange(
  candles: Candle[],
  viewport: ChartViewportState
): { from: number; to: number } | null {
  if (candles.length === 0) return null;
  const barSpan = viewport.barSpan;
  if (typeof barSpan !== 'number' || !Number.isFinite(barSpan) || barSpan <= 1) {
    return null;
  }
  const lastIdx = candles.length - 1;
  const rightOffset = viewport.rightOffset;

  if (
    typeof rightOffset === 'number' &&
    Number.isFinite(rightOffset) &&
    rightOffset < -0.5 &&
    typeof viewport.anchorTime === 'number' &&
    Number.isFinite(viewport.anchorTime)
  ) {
    const targetTime = viewport.anchorTime;
    let lo = 0;
    let hi = lastIdx;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time <= targetTime) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best >= 0 && best < lastIdx) {
      const delta =
        typeof viewport.anchorDelta === 'number' && Number.isFinite(viewport.anchorDelta)
          ? viewport.anchorDelta
          : 0;
      const to = best + delta;
      return { from: to - barSpan, to };
    }
  }

  if (typeof rightOffset === 'number' && Number.isFinite(rightOffset)) {
    const to = lastIdx + rightOffset;
    return { from: to - barSpan, to };
  }

  return null;
}

interface PineTablesOverlayHandle {
  setTables: (tables: { indicatorId: string; table: PineTableOutput }[]) => void;
}

interface PineTablesOverlayProps {
  rightInset: number;
  bottomInset: number;
  collapsedKeys: Record<string, boolean>;
  onToggleCollapse: (key: string) => void;
}

const PineTablesOverlay = React.memo(
  React.forwardRef<PineTablesOverlayHandle, PineTablesOverlayProps>(
    ({ rightInset, bottomInset, collapsedKeys, onToggleCollapse }, ref) => {
      const [pineTables, setPineTables] = useState<
        { indicatorId: string; table: PineTableOutput }[]
      >([]);
      useImperativeHandle(ref, () => ({ setTables: setPineTables }), []);
      if (pineTables.length === 0) return null;
    const safeRight = (rightInset || 56) + 12;
    const safeBottom = (bottomInset || 26) + 12;

    const fontSizeFor = (sz?: string): string => {
      switch (sz) {
        case 'size.tiny':
          return '9.5px';
        case 'size.small':
          return '11px';
        case 'size.normal':
          return '12px';
        case 'size.large':
          return '14px';
        case 'size.huge':
          return '16px';
        default:
          return '11px';
      }
    };
    const alignFor = (al?: string): React.CSSProperties['textAlign'] => {
      if (al === 'text.align_center') return 'center';
      if (al === 'text.align_right') return 'right';
      return 'left';
    };

    return (
      <>
        {pineTables.map(({ indicatorId, table }, ti) => {
          const tableKey = `${indicatorId}:${table.id}`;
          const isCollapsed = Boolean(collapsedKeys[tableKey]);
          const pos = (table.position || 'position.top_right').replace('position.', '');
          const isTop = pos.startsWith('top_');
          const isMid = pos.startsWith('middle_');
          const isLeft = pos.endsWith('_left');
          const isCenter = pos.endsWith('_center');
          const posStyle: React.CSSProperties = {};
          if (isTop) posStyle.top = '8px';
          else if (isMid) posStyle.top = '50%';
          else posStyle.bottom = `${safeBottom}px`;

          if (isLeft) posStyle.left = '8px';
          else if (isCenter) posStyle.left = '50%';
          else posStyle.right = `${safeRight}px`;

          if (isMid && isCenter) posStyle.transform = 'translate(-50%, -50%)';
          else if (isMid) posStyle.transform = 'translateY(-50%)';
          else if (isCenter) posStyle.transform = 'translateX(-50%)';

          const cellMap = new Map(table.cells.map((c) => [`${c.row}:${c.col}`, c]));
          const borderCol = table.borderColor || 'rgba(120, 123, 134, 0.55)';
          const borderW =
            table.borderWidth !== undefined ? Math.max(0, Math.min(3, table.borderWidth)) : 1;

          if (isCollapsed) {
            const headerLabel = (
              cellMap.get('0:0')?.text ||
              table.cells.find((c) => c.text.trim())?.text ||
              'Stats'
            )
              .trim()
              .slice(0, 14);
            return (
              <button
                key={`pine-table-${indicatorId}-${table.id}-${ti}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCollapse(tableKey);
                }}
                className="pointer-events-auto absolute z-20 flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#E0E3EB] opacity-80 transition-opacity hover:opacity-100"
                style={{
                  ...posStyle,
                  backgroundColor: 'rgba(19, 23, 34, 0.88)',
                  border: `1px solid ${borderCol}`,
                }}
                title="Hiện bảng thống kê"
                aria-label="Hiện bảng thống kê"
                data-testid="pine-table-show-btn"
              >
                <Eye size={12} />
                <span>{headerLabel || 'Stats'}</span>
              </button>
            );
          }

          return (
            <div
              key={`pine-table-${indicatorId}-${table.id}-${ti}`}
              className="pointer-events-auto absolute z-10"
              style={posStyle}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCollapse(tableKey);
                }}
                className="absolute -right-1.5 -top-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-white/25 bg-[#131722]/90 text-white opacity-60 transition-opacity hover:bg-[#1E222D] hover:opacity-100"
                title="Ẩn bảng thống kê"
                aria-label="Ẩn bảng thống kê"
                data-testid="pine-table-hide-btn"
              >
                <EyeOff size={12} />
              </button>
              <div
                className="overflow-hidden rounded"
                style={{
                  backgroundColor: table.bgcolor || 'rgba(19, 23, 34, 0.85)',
                  border:
                    (table.frameWidth ?? borderW) > 0
                      ? `${table.frameWidth ?? borderW}px solid ${table.frameColor || borderCol}`
                      : undefined,
                }}
              >
                <table className="border-collapse">
                  <tbody>
                    {Array.from({ length: table.rows }, (_, r) => {
                      const hasRowCell = Array.from({ length: table.columns }, (_, c) =>
                        cellMap.has(`${r}:${c}`)
                      ).some(Boolean);
                      if (!hasRowCell) return null;
                      return (
                        <tr key={r}>
                          {Array.from({ length: table.columns }, (_, c) => {
                            const cell = cellMap.get(`${r}:${c}`);
                            return (
                              <td
                                key={c}
                                className="whitespace-nowrap px-2 py-0.5 leading-tight"
                                style={{
                                  backgroundColor: cell?.bgcolor,
                                  color: cell?.textColor || '#E0E3EB',
                                  fontSize: fontSizeFor(cell?.textSize),
                                  textAlign: alignFor(cell?.textHalign),
                                  border: borderW > 0 ? `${borderW}px solid ${borderCol}` : undefined,
                                }}
                              >
                                {cell?.text ?? ''}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </>
    );
  })
);
PineTablesOverlay.displayName = 'PineTablesOverlay';

export const ChartPane = React.memo(
  React.forwardRef<ChartPaneHandle, ChartPaneProps>(
    ({ pane, isActive, showActiveBorder }, ref) => {
    const isAdmin = useAuthStore((s) => isAdminUser(s.user));
    const {
      theme,
      timezone,
      setTimezone,
      activeLayoutId,
      layoutLoadVersion,
      setActivePaneId,
      updatePane,
      updatePaneViewport,
      toggleIndicatorVisibility,
      duplicateIndicator,
      resetIndicatorSettings,
      removeIndicator,
      setEditingIndicator,
      openPineEditor,
      openAlertModal,
      autoTradeBots,
      openAutoTradeModal,
      openEditAutoTradeBotModal,
      showBuySellButtons,
      placeOrder,
      tradingBroker,
      positionOrderSettings,
      binanceConfig,
      refreshBinanceAccount,
      mt5TradingEnabled,
      mt5Account,
      refreshMt5Account,
      setApiSettingsModalOpen,
      pushNotification,
      setDemoMode,
      showFtmoEvents,
      toggleShowFtmoEvents,
      strategyTestingPeriod,
    } = useTradeStore(
      useShallow((s) => ({
        theme: s.theme,
        timezone: s.timezone,
        setTimezone: s.setTimezone,
        activeLayoutId: s.activeLayoutId,
        layoutLoadVersion: s.layoutLoadVersion,
        setActivePaneId: s.setActivePaneId,
        updatePane: s.updatePane,
        updatePaneViewport: s.updatePaneViewport,
        toggleIndicatorVisibility: s.toggleIndicatorVisibility,
        duplicateIndicator: s.duplicateIndicator,
        resetIndicatorSettings: s.resetIndicatorSettings,
        removeIndicator: s.removeIndicator,
        setEditingIndicator: s.setEditingIndicator,
        openPineEditor: s.openPineEditor,
        openAlertModal: s.openAlertModal,
        autoTradeBots: s.autoTradeBots,
        openAutoTradeModal: s.openAutoTradeModal,
        openEditAutoTradeBotModal: s.openEditAutoTradeBotModal,
        showBuySellButtons: s.showBuySellButtons,
        placeOrder: s.placeOrder,
        tradingBroker: s.tradingBroker,
        positionOrderSettings: s.positionOrderSettings,
        binanceConfig: s.binanceConfig,
        refreshBinanceAccount: s.refreshBinanceAccount,
        mt5TradingEnabled: s.mt5TradingEnabled,
        mt5Account: s.mt5Account,
        refreshMt5Account: s.refreshMt5Account,
        setApiSettingsModalOpen: s.setApiSettingsModalOpen,
        pushNotification: s.pushNotification,
        setDemoMode: s.setDemoMode,
        showFtmoEvents: s.showFtmoEvents,
        toggleShowFtmoEvents: s.toggleShowFtmoEvents,
        strategyTestingPeriod: s.strategyTestingPeriod,
      }))
    );

    const symbolInfo = useMemo(() => getSymbolInfo(pane.symbol), [pane.symbol]);
    const ftmoCurrencies = useMemo(
      () => getFtmoCurrenciesForSymbol(pane.symbol, symbolInfo),
      [pane.symbol, symbolInfo]
    );
    const ftmoCurrenciesKey = ftmoCurrencies.join(',');
    const [ftmoEvents, setFtmoEvents] = useState<FtmoEventItem[]>([]);
    const [ftmoMenuOpen, setFtmoMenuOpen] = useState(false);
    const ftmoMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!ftmoCurrenciesKey) {
        setFtmoEvents([]);
        setFtmoMenuOpen(false);
        return;
      }
      let cancelled = false;
      const curList = ftmoCurrenciesKey.split(',');
      fetchFtmoRestrictedEvents(curList)
        .then((list) => {
          if (!cancelled) setFtmoEvents(list);
        })
        .catch(() => {
          if (!cancelled) setFtmoEvents([]);
        });
      return () => {
        cancelled = true;
      };
    }, [ftmoCurrenciesKey]);

    useEffect(() => {
      if (!ftmoMenuOpen) return;
      const onDocDown = (e: MouseEvent) => {
        if (ftmoMenuRef.current && !ftmoMenuRef.current.contains(e.target as Node)) {
          setFtmoMenuOpen(false);
        }
      };
      document.addEventListener('mousedown', onDocDown);
      return () => document.removeEventListener('mousedown', onDocDown);
    }, [ftmoMenuOpen]);

    const upcomingFtmoEvents = useMemo(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      return ftmoEvents.filter((e) => e.time >= nowSec - 120);
    }, [ftmoEvents]);
    const hasFtmoEventWithin24h = useMemo(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      return upcomingFtmoEvents.some((e) => e.time - nowSec <= 86400);
    }, [upcomingFtmoEvents]);
    const effectiveTimezone = useMemo(
      () => resolveEffectiveTimezone(timezone, symbolInfo),
      [timezone, symbolInfo]
    );
    const effectiveTimezoneRef = useRef(effectiveTimezone);
    effectiveTimezoneRef.current = effectiveTimezone;
    const symbolRef = useRef(pane.symbol);
    symbolRef.current = pane.symbol;

    const containerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
    const mainSeriesStyleRef = useRef<ChartPaneConfig['style'] | null>(null);
    const indicatorSeriesRef = useRef<Map<string, ISeriesApi<SeriesType>[]>>(new Map());
    const indicatorPriceLinesRef = useRef<IPriceLine[]>([]);
    const fillPrimitivesRef = useRef<{ series: ISeriesApi<SeriesType>; primitive: IndicatorFillsPrimitive }[]>([]);
    const mtfCandlesRef = useRef<Map<string, Candle[]>>(new Map());
    const mtfInflightRef = useRef<Set<string>>(new Set());
    const mtfFetchedAtRef = useRef<Map<string, number>>(new Map());
    const mtfTailUpdatedAtRef = useRef<number>(0);
    const lineBreakPrimitivesRef = useRef<{ series: ISeriesApi<SeriesType>; primitive: LineBreakPrimitive }[]>([]);
    const strategyOverlayRef = useRef<{ series: ISeriesApi<SeriesType>; primitive: StrategyOverlaysPrimitive } | null>(null);
    const pineDrawingsRef = useRef<{ series: ISeriesApi<SeriesType>; primitive: PineDrawingsPrimitive } | null>(null);
    const indicatorValuesRef = useRef<Map<string, IndicatorValueTrack[]>>(new Map());
    const legendValueDomRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
    const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
    const subMarkersPluginsRef = useRef<Map<string, ISeriesMarkersPluginApi<Time>>>(new Map());
    const candlesRef = useRef<Candle[]>([]);
    const isDemoRef = useRef(false);
    const lastAlertEvalRef = useRef<number>(0);
    const candleByTimeRef = useRef<Map<number, Candle>>(new Map());
    const candleIndexByTimeRef = useRef<Map<number, number>>(new Map());
    const lastOverlayByIndRef = useRef<
      Map<string, { shapes: OverlayShapeSeries[]; tradeGroups: OverlayTradeGroup[] }>
    >(new Map());
    const lastDrawingsByIndRef = useRef<
      Map<
        string,
        {
          lines: PineLineOutput[];
          labels: PineLabelOutput[];
          boxes: PineBoxOutput[];
          linefills: PineLineFillOutput[];
        }
      >
    >(new Map());
    const lastTablesByIndRef = useRef<Map<string, PineTableOutput[]>>(new Map());
    const lastFillsByIndRef = useRef<
      Map<string, { fills: PineFillOutput[]; bgcolors: PineBgColorOutput[] }>
    >(new Map());
    const lastCandleRef = useRef<Candle | null>(null);
    const hoverRafRef = useRef<number | null>(null);
    const pendingHoverCandleRef = useRef<Candle | null>(null);
    const isLoadingMoreRef = useRef(false);
    const hasMoreHistoryRef = useRef(true);
    const isSyncingCrosshairRef = useRef(false);
    const lastBarTimeRef = useRef<number>(0);
    const lastClosedBarTimeRef = useRef<number>(0);
    const liveUnconfirmedBarTimeRef = useRef<number>(0);
    const indicatorTrackSigRef = useRef<string>('');
    const pineTablesSigRef = useRef<string>('');
    const liveIndicatorStateRef = useRef<Map<string, LiveIndicatorEntry>>(new Map());
    const lastMainMarkersSigRef = useRef<string>('');
    const hoveredCandleTimeRef = useRef<number | null>(null);
    const liveSyncJobSeqRef = useRef<number>(0);
    const syncSeqRef = useRef<number>(0);
    const fullSyncInFlightRef = useRef<boolean>(false);
    const triggerDeferredLiveSyncRef = useRef<(() => void) | null>(null);
    const lastWheelZoomAtRef = useRef<number>(0);
    const lastWorkerDurMsRef = useRef<number>(0);
    const lastCandleReactStateTsRef = useRef<number>(0);
    const lastPineResultsByIndRef = useRef<
      Map<string, { taskSig: string; candlesSig: string; mtfSig: string; result: PineExecutionResult }>
    >(new Map());
    const lastSyncStructSigRef = useRef<string>('');
    const lastSyncCandlesSigRef = useRef<string>('');
    const lastSyncMtfSigRef = useRef<string>('');
    const paneIntervalRef = useRef<Interval>(pane.interval);
    paneIntervalRef.current = pane.interval;
    const paneLogScaleRef = useRef(pane.logScale);
    paneLogScaleRef.current = pane.logScale;
    const panePercentScaleRef = useRef(pane.percentScale);
    panePercentScaleRef.current = pane.percentScale;
    const paneAutoScaleRef = useRef(pane.autoScale);
    paneAutoScaleRef.current = pane.autoScale;
    const paneInvertScaleRef = useRef(Boolean(pane.invertScale));
    paneInvertScaleRef.current = Boolean(pane.invertScale);
    const showScrollToRecentRef = useRef(false);
    const isRestoringViewportRef = useRef(false);
    const restoreTokenRef = useRef(0);
    const viewportSaveTimerRef = useRef<number | null>(null);
    const isPointerDownInChartRef = useRef(false);
    const loadedSymbolIntervalRef = useRef<string>('');
    const lastLayoutKeyRef = useRef<string>(`${activeLayoutId}:${layoutLoadVersion}`);

    // Direct DOM refs for zero-lag OHLCV updates (no React re-renders on crosshair move)
    const oRef = useRef<HTMLSpanElement>(null);
    const hRef = useRef<HTMLSpanElement>(null);
    const lRef = useRef<HTMLSpanElement>(null);
    const cRef = useRef<HTMLSpanElement>(null);
    const chgRef = useRef<HTMLSpanElement>(null);
    const volRef = useRef<HTMLSpanElement>(null);

    const [loading, setLoading] = useState(false);
    const [paneIsDemo, setPaneIsDemo] = useState(false);
    const [demoReason, setDemoReason] = useState<string | null>(null);
    const [activeExchange, setActiveExchange] = useState<string>(symbolInfo.exchange);
    const [lastCandle, setLastCandle] = useState<Candle | null>(null);
    const liveTickerPrice = useTradeStore((s) =>
      lastCandle === null ? s.tickers[pane.symbol]?.price : undefined
    );
    const [prevClose, setPrevClose] = useState<number | null>(null);
    const countdownRef = useRef<string>('');
    const countdownDomRef = useRef<HTMLSpanElement>(null);
    const quickSellPriceRef = useRef<HTMLSpanElement>(null);
    const quickBuyPriceRef = useRef<HTMLSpanElement>(null);
    const mobileCloseRef = useRef<HTMLSpanElement>(null);
    const mobileChgRef = useRef<HTMLSpanElement>(null);
    const mobilePriceRowRef = useRef<HTMLDivElement>(null);
    const [pane0Size, setPane0Size] = useState<{ width: number; height: number }>({
      width: 0,
      height: 0,
    });
    const [chartInstance, setChartInstance] = useState<IChartApi | null>(null);
    const [seriesInstance, setSeriesInstance] = useState<ISeriesApi<SeriesType> | null>(null);
    const [quickQty, setQuickQty] = useState<string>('0.01');
    const [activeRange, setActiveRange] = useState<string | null>(null);
    const [showScrollToRecent, setShowScrollToRecent] = useState(false);
    const [chartInsets, setChartInsets] = useState<{ right: number; bottom: number }>({
      right: 60,
      bottom: 26,
    });
    const [paneTops, setPaneTops] = useState<number[]>([0]);
    const [subPaneInds, setSubPaneInds] = useState<{ indicatorId: string; paneIndex: number }[]>([]);
    const [isMainPaneMaximized, setIsMainPaneMaximized] = useState(() =>
      Boolean(pane.mainPaneMaximized)
    );
    const isMainPaneMaximizedRef = useRef(Boolean(pane.mainPaneMaximized));
    const pineTablesRef = useRef<{ indicatorId: string; table: PineTableOutput }[]>([]);
    const pineTablesOverlayRef = useRef<PineTablesOverlayHandle>(null);
    const [collapsedTableKeys, setCollapsedTableKeys] = useState<Record<string, boolean>>(() => {
      try {
        const raw = window.localStorage.getItem('tv_collapsed_pine_tables_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
        }
      } catch {
        // ignore storage errors
      }
      return {};
    });
    const togglePineTableCollapsed = useCallback((key: string) => {
      setCollapsedTableKeys((prev) => {
        const next = { ...prev, [key]: !prev[key] };
        if (!next[key]) delete next[key];
        try {
          window.localStorage.setItem('tv_collapsed_pine_tables_v1', JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    }, []);
    const [indicatorMetaVersion, setIndicatorMetaVersion] = useState(0);
    const [openMoreIndId, setOpenMoreIndId] = useState<string | null>(null);
    const [mobileLegendExpanded, setMobileLegendExpanded] = useState(false);
    const lastTouchDrawingSelectTsRef = useRef(0);
    const isActiveRef = useRef(isActive);
    isActiveRef.current = isActive;

    const handleActivatePane = useCallback(() => {
      if (!isActiveRef.current) setActivePaneId(pane.id);
    }, [pane.id, setActivePaneId]);

    const handleTouchDrawingSelect = useCallback(() => {
      lastTouchDrawingSelectTsRef.current = Date.now();
    }, []);

    const paintOhlcDom = useCallback((c: Candle | null) => {
      if (!c) return;
      const sym = symbolRef.current;
      const isUp = c.close >= c.open;
      const color = isUp ? 'var(--tv-up)' : 'var(--tv-down)';
      const delta = c.close - c.open;
      const pct = c.open > 0 ? (delta / c.open) * 100 : 0;
      if (oRef.current) {
        oRef.current.textContent = formatPrice(c.open, sym);
        oRef.current.style.color = color;
      }
      if (hRef.current) {
        hRef.current.textContent = formatPrice(c.high, sym);
        hRef.current.style.color = color;
      }
      if (lRef.current) {
        lRef.current.textContent = formatPrice(c.low, sym);
        lRef.current.style.color = color;
      }
      if (cRef.current) {
        cRef.current.textContent = formatPrice(c.close, sym);
        cRef.current.style.color = color;
      }
      if (chgRef.current) {
        chgRef.current.textContent = `${isUp ? '+' : ''}${formatPrice(delta, sym)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`;
        chgRef.current.style.color = color;
      }
      if (volRef.current) {
        volRef.current.textContent = formatVolume(c.volume);
        volRef.current.style.color = color;
      }
      const chgText = `${isUp ? '+' : ''}${formatPrice(delta, sym)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`;
      if (mobilePriceRowRef.current) {
        mobilePriceRowRef.current.style.color = color;
      }
      if (mobileCloseRef.current) {
        mobileCloseRef.current.textContent = formatPrice(c.close, sym);
      }
      if (mobileChgRef.current) {
        mobileChgRef.current.textContent = chgText;
      }
      if (hoveredCandleTimeRef.current === null || c === lastCandleRef.current) {
        const priceStr = formatPrice(c.close, sym);
        if (quickSellPriceRef.current) quickSellPriceRef.current.textContent = priceStr;
        if (quickBuyPriceRef.current) quickBuyPriceRef.current.textContent = priceStr;
      }
      // Update live indicator legend values via direct DOM refs (zero React re-renders)
      indicatorValuesRef.current.forEach((tracks) => {
        for (const tr of tracks) {
          const el = legendValueDomRefs.current.get(tr.domKey);
          if (!el) continue;
          const fmt = (v: number) => (tr.isVolumeFormat ? formatVolume(v) : v.toFixed(tr.precision));
          if (tr.sparse) {
            const v = tr.byTime.get(c.time);
            if (v !== undefined && Number.isFinite(v)) {
              el.textContent = fmt(v);
              el.style.color = tr.color;
            } else {
              el.textContent = '∅';
              el.style.color = tr.color;
            }
            continue;
          }
          const v = tr.byTime.get(c.time) ?? tr.lastValue;
          if (Number.isFinite(v)) {
            el.textContent = fmt(v);
            el.style.color = tr.color;
          }
        }
      });
    }, []);

    const scheduleOhlcPaint = useCallback(
      (c: Candle | null) => {
        pendingHoverCandleRef.current = c;
        if (hoverRafRef.current !== null) return;
        hoverRafRef.current = window.requestAnimationFrame(() => {
          hoverRafRef.current = null;
          paintOhlcDom(pendingHoverCandleRef.current);
        });
      },
      [paintOhlcDom]
    );

    const oscillatorKey = useMemo(
      () =>
        pane.indicators
          .filter((i) => i.visible && isOscillatorIndicator(i))
          .map((i) => `${i.id}:${i.type}:${i.pineOverlay ?? ''}`)
          .join('|'),
      [pane.indicators]
    );

    const measurePane0 = useCallback(() => {
      const chart = chartRef.current;
      if (!chart) return;
      try {
        const size = chart.paneSize(0);
        setPane0Size((prev) =>
          prev.width === size.width && prev.height === size.height
            ? prev
            : { width: size.width, height: size.height }
        );
        const rightWidth = Math.round(chart.priceScale('right').width());
        const bottomHeight = Math.round(chart.timeScale().height());
        setChartInsets((prev) =>
          prev.right === rightWidth && prev.bottom === bottomHeight
            ? prev
            : { right: rightWidth, bottom: bottomHeight }
        );
        const allPanes = chart.panes();
        const tops: number[] = [];
        let accY = 0;
        for (let i = 0; i < allPanes.length; i++) {
          const isVisible = allPanes[i]?.visible?.() ?? true;
          if (!isVisible) {
            tops.push(-1);
            continue;
          }
          tops.push(accY);
          const ph = allPanes[i]?.getHeight?.() ?? chart.paneSize(i).height;
          accY += ph + 1;
        }
        setPaneTops((prev) =>
          prev.length === tops.length && prev.every((v, idx) => Math.abs(v - tops[idx]) < 1)
            ? prev
            : tops
        );
      } catch {
        // chart might be disposed
      }
    }, []);

    const applyMainPaneMaximized = useCallback(
      (chart: IChartApi, maximized: boolean, persist = false) => {
        const panes = chart.panes();
        const effective = maximized && panes.length > 1;
        isMainPaneMaximizedRef.current = effective;
        setIsMainPaneMaximized(effective);
        for (let i = 1; i < panes.length; i++) {
          try {
            panes[i]?.setVisible(!effective);
          } catch {
            // ignore
          }
        }
        if (persist) {
          const cur = useTradeStore.getState().panes.find((p) => p.id === pane.id);
          if (cur && Boolean(cur.mainPaneMaximized) !== effective) {
            updatePane(pane.id, { mainPaneMaximized: effective });
          }
        }
        window.requestAnimationFrame(() => {
          measurePane0();
          window.requestAnimationFrame(measurePane0);
        });
      },
      [measurePane0, pane.id, updatePane]
    );

    const captureLiveViewport = useCallback((): LivePaneViewportSnapshot | null => {
      const chart = chartRef.current;
      const candles = candlesRef.current;
      if (
        !chart ||
        candles.length === 0 ||
        isRestoringViewportRef.current ||
        loadedSymbolIntervalRef.current !== `${symbolRef.current}:${paneIntervalRef.current}`
      ) {
        return null;
      }
      try {
        const logicalRange = chart.timeScale().getVisibleLogicalRange();
        if (
          !logicalRange ||
          !Number.isFinite(logicalRange.from) ||
          !Number.isFinite(logicalRange.to) ||
          logicalRange.to <= logicalRange.from
        ) {
          return null;
        }
        const lastIdx = candles.length - 1;
        const barSpan = Number((logicalRange.to - logicalRange.from).toFixed(4));
        const rightOffset = Number((logicalRange.to - lastIdx).toFixed(4));
        const priceScale = chart.priceScale('right');
        const lwcAuto = Boolean(priceScale.options().autoScale);
        const viewport: ChartViewportState = {
          symbol: symbolRef.current,
          interval: paneIntervalRef.current,
          rightOffset,
          barSpan,
          autoScale: lwcAuto,
          priceRange: null,
        };
        if (rightOffset < -0.5) {
          const anchorIdx = Math.max(0, Math.min(lastIdx, Math.floor(logicalRange.to)));
          viewport.anchorTime = candles[anchorIdx].time;
          viewport.anchorDelta = Number((logicalRange.to - anchorIdx).toFixed(4));
        }
        if (!lwcAuto && !panePercentScaleRef.current) {
          const pr = priceScale.getVisibleRange();
          if (
            pr &&
            Number.isFinite(pr.from) &&
            Number.isFinite(pr.to) &&
            pr.from < pr.to
          ) {
            viewport.priceRange = { from: pr.from, to: pr.to };
          }
        }
        return { autoScale: lwcAuto, viewport };
      } catch {
        return null;
      }
    }, []);

    const persistViewportNow = useCallback(() => {
      if (viewportSaveTimerRef.current !== null) {
        window.clearTimeout(viewportSaveTimerRef.current);
        viewportSaveTimerRef.current = null;
      }
      const snap = captureLiveViewport();
      if (!snap) return;
      paneAutoScaleRef.current = snap.autoScale;
      updatePaneViewport(pane.id, snap);
    }, [captureLiveViewport, pane.id, updatePaneViewport]);

    const scheduleViewportSave = useCallback(() => {
      if (
        isRestoringViewportRef.current ||
        candlesRef.current.length === 0 ||
        loadedSymbolIntervalRef.current !== `${symbolRef.current}:${paneIntervalRef.current}`
      ) {
        return;
      }
      if (viewportSaveTimerRef.current !== null) {
        window.clearTimeout(viewportSaveTimerRef.current);
      }
      viewportSaveTimerRef.current = window.setTimeout(() => {
        viewportSaveTimerRef.current = null;
        if (
          isRestoringViewportRef.current ||
          candlesRef.current.length === 0 ||
          loadedSymbolIntervalRef.current !== `${symbolRef.current}:${paneIntervalRef.current}`
        ) {
          return;
        }
        const snap = captureLiveViewport();
        if (!snap) return;
        paneAutoScaleRef.current = snap.autoScale;
        updatePaneViewport(pane.id, snap);
      }, 250);
    }, [captureLiveViewport, pane.id, updatePaneViewport]);

    const restoreViewportToChart = useCallback(
      (chart: IChartApi, candles: Candle[], targetPane: ChartPaneConfig) => {
        if (viewportSaveTimerRef.current !== null) {
          window.clearTimeout(viewportSaveTimerRef.current);
          viewportSaveTimerRef.current = null;
        }
        const token = ++restoreTokenRef.current;
        isRestoringViewportRef.current = true;

        const hasSaved = isViewportMatchingPane(
          targetPane.viewport,
          targetPane.symbol,
          targetPane.interval
        );
        const restoredLogical =
          hasSaved && targetPane.viewport
            ? computeRestoredLogicalRange(candles, targetPane.viewport)
            : null;

        if (restoredLogical) {
          chart.timeScale().setVisibleLogicalRange(restoredLogical);
        } else {
          chart.timeScale().fitContent();
          if (candles.length > 140) {
            chart.timeScale().setVisibleLogicalRange({
              from: candles.length - 140,
              to: candles.length + 8,
            });
          }
        }

        const effectiveAuto = applyPriceScaleState(chart, {
          logScale: targetPane.logScale,
          percentScale: targetPane.percentScale,
          autoScale: hasSaved ? targetPane.autoScale : true,
          invertScale: Boolean(targetPane.invertScale),
          priceRange: hasSaved ? targetPane.viewport?.priceRange : null,
        });
        paneAutoScaleRef.current = effectiveAuto;

        window.requestAnimationFrame(() => {
          if (restoreTokenRef.current !== token || chartRef.current !== chart) return;
          if (restoredLogical) {
            chart.timeScale().setVisibleLogicalRange(restoredLogical);
          }
          if (!effectiveAuto) {
            applyPriceScaleState(chart, {
              logScale: targetPane.logScale,
              percentScale: targetPane.percentScale,
              autoScale: false,
              invertScale: Boolean(targetPane.invertScale),
              priceRange: hasSaved ? targetPane.viewport?.priceRange : null,
            });
          }
          measurePane0();
          window.requestAnimationFrame(() => {
            if (restoreTokenRef.current !== token || chartRef.current !== chart) return;
            isRestoringViewportRef.current = false;
            try {
              const pos = chart.timeScale().scrollPosition();
              const shouldShow = candlesRef.current.length > 0 && pos < -0.5;
              showScrollToRecentRef.current = shouldShow;
              setShowScrollToRecent(shouldShow);
            } catch {
              // ignore
            }
            measurePane0();
          });
        });
      },
      [measurePane0]
    );

    useEffect(() => {
      const unregister = registerPaneViewportCapturer(pane.id, captureLiveViewport);
      return () => {
        unregister();
        if (viewportSaveTimerRef.current !== null) {
          window.clearTimeout(viewportSaveTimerRef.current);
          viewportSaveTimerRef.current = null;
        }
      };
    }, [captureLiveViewport, pane.id]);

    const syncAutoScaleFromChart = useCallback(() => {
      const chart = chartRef.current;
      if (
        !chart ||
        candlesRef.current.length === 0 ||
        isRestoringViewportRef.current ||
        loadedSymbolIntervalRef.current !== `${symbolRef.current}:${paneIntervalRef.current}`
      ) {
        return;
      }
      try {
        const lwcAuto = Boolean(chart.priceScale('right').options().autoScale);
        if (lwcAuto !== paneAutoScaleRef.current) {
          paneAutoScaleRef.current = lwcAuto;
          updatePane(pane.id, { autoScale: lwcAuto });
        }
        scheduleViewportSave();
      } catch {
        // chart might be disposed
      }
    }, [pane.id, scheduleViewportSave, updatePane]);

    useEffect(() => {
      const handleWindowPointerUp = () => {
        if (!isPointerDownInChartRef.current) return;
        isPointerDownInChartRef.current = false;
        window.requestAnimationFrame(() => {
          measurePane0();
          syncAutoScaleFromChart();
        });
      };
      window.addEventListener('pointerup', handleWindowPointerUp);
      return () => window.removeEventListener('pointerup', handleWindowPointerUp);
    }, [measurePane0, syncAutoScaleFromChart]);

    const scrollToRecent = useCallback(() => {
      chartRef.current?.timeScale().scrollToRealTime();
      scheduleViewportSave();
    }, [scheduleViewportSave]);

    const shiftPointsVertically = useCallback(
      (points: DrawingPoint[], deltaY: number): DrawingPoint[] | null => {
        if (points.length === 0 || deltaY === 0) return points;
        const chart = chartRef.current;
        const series = mainSeriesRef.current;
        if (!chart || !series) return null;
        try {
          const paneHeight = chart.paneSize(0).height;
          const yA = paneHeight > 40 ? paneHeight * 0.5 : 100;
          const yB = yA + deltaY;
          const pARaw = series.coordinateToPrice(yA);
          const pBRaw = series.coordinateToPrice(yB);
          if (pARaw === null || pBRaw === null) return null;
          const pA = Number(pARaw);
          const pB = Number(pBRaw);
          if (!Number.isFinite(pA) || !Number.isFinite(pB)) return null;

          const samplePrice = Math.abs(points[0].price) > 0 ? points[0].price : Math.abs(pA);
          const precision = getPricePrecision(samplePrice, symbolRef.current);
          const minMove = 1 / Math.pow(10, precision);

          if (paneLogScaleRef.current && pA > 0 && pB > 0) {
            const ratio = pB / pA;
            if (!Number.isFinite(ratio) || ratio <= 0) return null;
            return points.map((pt) => ({
              ...pt,
              price: Number(Math.max(minMove, pt.price * ratio).toFixed(precision)),
            }));
          }

          let dp = pB - pA;
          if (!Number.isFinite(dp)) return null;
          const fallbackDir = (deltaY < 0 ? 1 : -1) * (paneInvertScaleRef.current ? -1 : 1);
          if (Math.abs(dp) < minMove) {
            dp = fallbackDir * minMove;
          } else {
            dp = Math.round(dp / minMove) * minMove;
            if (dp === 0) {
              dp = fallbackDir * minMove;
            }
          }

          const minOrigPrice = Math.min(...points.map((p) => p.price));
          if (minOrigPrice > 0 && minOrigPrice + dp <= 0) {
            dp = minMove - minOrigPrice;
            if (dp >= 0) return points;
          }

          return points.map((pt) => ({
            ...pt,
            price: Number((pt.price + dp).toFixed(precision)),
          }));
        } catch {
          return null;
        }
      },
      []
    );

    const symbolInfoRef = useRef(symbolInfo);
    symbolInfoRef.current = symbolInfo;
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const activeExchangeRef = useRef(activeExchange);
    activeExchangeRef.current = activeExchange;
    const isAdminRef = useRef(isAdmin);
    isAdminRef.current = isAdmin;
    const paneIndicatorsRef = useRef(pane.indicators);
    paneIndicatorsRef.current = pane.indicators;
    const subPaneIndsRef = useRef(subPaneInds);
    subPaneIndsRef.current = subPaneInds;
    const paneTopsRef = useRef(paneTops);
    paneTopsRef.current = paneTops;
    const collapsedTableKeysRef = useRef(collapsedTableKeys);
    collapsedTableKeysRef.current = collapsedTableKeys;
    const chartInsetsRef = useRef(chartInsets);
    chartInsetsRef.current = chartInsets;
    const pane0SizeRef = useRef(pane0Size);
    pane0SizeRef.current = pane0Size;

    useImperativeHandle(
      ref,
      () => ({
        takeScreenshot: (options?: { author?: string }) => {
          try {
            const chart = chartRef.current;
            const rawCanvas = chart?.takeScreenshot(true, false) ?? null;
            if (!rawCanvas) return null;

            const sym = symbolRef.current;
            const interval = paneIntervalRef.current;
            const intervalLabel = INTERVAL_LABELS[interval] ?? interval;
            const info = symbolInfoRef.current;
            const exchange = activeExchangeRef.current || info.exchange || '';
            const currentTheme = themeRef.current;
            const author = options?.author?.trim() ?? '';
            const candle = lastCandleRef.current;

            const formattedOhlc = candle
              ? (() => {
                  const delta = candle.close - candle.open;
                  const pct = candle.open > 0 ? (delta / candle.open) * 100 : 0;
                  const isUp = delta >= 0;
                  return {
                    open: formatPrice(candle.open, sym),
                    high: formatPrice(candle.high, sym),
                    low: formatPrice(candle.low, sym),
                    close: formatPrice(candle.close, sym),
                    changeText: `${isUp ? '+' : ''}${formatPrice(delta, sym)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`,
                    isUp,
                  };
                })()
              : null;

            const buildIndicatorItem = (ind: IndicatorConfig): SnapshotIndicatorItem | null => {
              if (!ind.visible || !isIndicatorVisibleOnInterval(ind, interval)) return null;
              const parts = getIndicatorLegendParts(ind);
              const values: { text: string; color: string }[] = [];

              if (ind.showStatusLineValues !== false) {
                if (ind.type === 'VOLUME' && candle) {
                  values.push({
                    text: formatVolume(candle.volume),
                    color: candle.close >= candle.open ? '#089981' : '#F23645',
                  });
                } else {
                  const tracks = indicatorValuesRef.current.get(ind.id) ?? [];
                  for (const tr of tracks) {
                    const text =
                      tr.sparse && !tr.hasValueAtLastBar
                        ? '∅'
                        : Number.isFinite(tr.lastValue)
                        ? tr.isVolumeFormat
                          ? formatVolume(tr.lastValue)
                          : tr.lastValue.toFixed(tr.precision)
                        : '';
                    if (text) {
                      values.push({ text, color: tr.color });
                    }
                  }
                }
              }

              return {
                title: parts.title,
                inputs: parts.inputs,
                values,
              };
            };

            const allInds = paneIndicatorsRef.current;
            const currentSubPanes = subPaneIndsRef.current;
            const currentPaneTops = paneTopsRef.current;
            const subPaneIdSet = new Set(currentSubPanes.map((sp) => sp.indicatorId));

            const mainIndicators: SnapshotIndicatorItem[] = [];
            for (const ind of allInds) {
              if (subPaneIdSet.has(ind.id)) continue;
              const item = buildIndicatorItem(ind);
              if (item) mainIndicators.push(item);
            }

            const subPaneLegends: SnapshotSubPaneLegend[] = [];
            if (!isMainPaneMaximizedRef.current) {
              for (const sp of currentSubPanes) {
                const ind = allInds.find((i) => i.id === sp.indicatorId);
                if (!ind) continue;
                const top = currentPaneTops[sp.paneIndex];
                if (top === undefined || top <= 0) continue;
                const item = buildIndicatorItem(ind);
                if (item) {
                  subPaneLegends.push({ topCssPx: top, indicator: item });
                }
              }
            }

            const containerRect = containerRef.current?.getBoundingClientRect();
            const cssWidth = containerRect?.width || pane0SizeRef.current.width || rawCanvas.width;
            const cssHeight = containerRect?.height || pane0SizeRef.current.height || rawCanvas.height;
            const insets = chartInsetsRef.current;

            const composed = composeTradingViewSnapshot({
              chartCanvas: rawCanvas,
              cssWidth,
              cssHeight,
              theme: currentTheme,
              symbol: sym,
              description: info.description,
              quoteAsset: info.quoteAsset,
              interval,
              intervalLabel,
              exchange,
              author,
              effectiveTimezone: effectiveTimezoneRef.current,
              candle,
              formattedOhlc,
              countdown: countdownRef.current || undefined,
              mainIndicators,
              subPaneLegends,
              pineTables: pineTablesRef.current
                .filter((t) => !collapsedTableKeysRef.current[`${t.indicatorId}:${t.table.id}`])
                .map((t) => t.table),
              rightScaleWidthCss: insets.right || 60,
              bottomScaleHeightCss: insets.bottom || 26,
            });

            return {
              canvas: composed,
              meta: {
                symbol: sym,
                description: info.description ?? '',
                interval,
                intervalLabel,
                exchange,
                theme: currentTheme,
                author,
              },
            };
          } catch {
            return null;
          }
        },
        scrollToRecent,
        shiftPointsVertically,
      }),
      [scrollToRecent, shiftPointsVertically]
    );

    // Live countdown
    useEffect(() => {
      const step = INTERVAL_SECONDS[pane.interval];
      const intraday = isIntradayInterval(pane.interval);
      const tick = () => {
        const barTime = lastBarTimeRef.current;
        if (barTime > 0) {
          let nextBarCloseSec: number;
          if (pane.interval === '1M') {
            const dt = new Date(barTime * 1000);
            nextBarCloseSec = Math.floor(
              Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000
            );
          } else {
            nextBarCloseSec = barTime + step;
          }
          if (!intraday && activeExchange === 'MT5') {
            nextBarCloseSec -= getMt5BridgeStatus().utcOffsetSec;
          }
          const rem = nextBarCloseSec - Math.floor(Date.now() / 1000);
          const nextCd = formatCountdown(rem);
          if (nextCd !== countdownRef.current) {
            countdownRef.current = nextCd;
            if (countdownDomRef.current) {
              countdownDomRef.current.textContent = nextCd;
              countdownDomRef.current.style.display = nextCd ? '' : 'none';
            }
          }
        }
      };
      tick();
      const id = window.setInterval(tick, 1000);
      return () => window.clearInterval(id);
    }, [pane.interval, activeExchange]);

    // Theme options helper
    const getChartThemeOptions = useCallback((mode: 'dark' | 'light') => {
      const isDark = mode === 'dark';
      return {
        layout: {
          background: { type: ColorType.Solid, color: isDark ? '#131722' : '#FFFFFF' },
          textColor: isDark ? '#B2B5BE' : '#131722',
          fontSize: 12,
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif',
          panes: {
            separatorColor: isDark ? '#222222' : '#E0E3EB',
            separatorHoverColor: '#2962FF',
            enableResize: true,
          },
        },
        grid: {
          vertLines: { color: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(224, 227, 235, 0.7)' },
          horzLines: { color: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(224, 227, 235, 0.7)' },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: {
            color: isDark ? '#758696' : '#9598A1',
            width: 1 as const,
            style: LineStyle.Dashed,
            labelBackgroundColor: isDark ? '#303030' : '#1E222D',
          },
          horzLine: {
            color: isDark ? '#758696' : '#9598A1',
            width: 1 as const,
            style: LineStyle.Dashed,
            labelBackgroundColor: isDark ? '#303030' : '#1E222D',
          },
        },
        rightPriceScale: {
          borderColor: isDark ? '#2A2E39' : '#E0E3EB',
          scaleMargins: { top: 0.14, bottom: 0.18 },
        },
        timeScale: {
          borderColor: isDark ? '#2A2E39' : '#E0E3EB',
          timeVisible: isIntradayInterval(paneIntervalRef.current),
          secondsVisible: false,
          rightOffset: 8,
          barSpacing: 7,
          minBarSpacing: 1.5,
          tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
            formatChartTickMark(
              time,
              tickMarkType,
              isIntradayInterval(paneIntervalRef.current),
              effectiveTimezoneRef.current
            ),
        },
        localization: {
          timeFormatter: (time: Time) =>
            formatChartCrosshairTime(
              time,
              isIntradayInterval(paneIntervalRef.current),
              effectiveTimezoneRef.current
            ),
        },
      };
    }, []);

    // Helper: format candle for current chart style
    const mapCandlesForStyle = useCallback(
      (candles: Candle[], style: ChartPaneConfig['style']) => {
        const src = style === 'heikinAshi' ? calculateHeikinAshi(candles) : candles;
        if (style === 'line' || style === 'area') {
          return src.map((c) => ({ time: c.time as Time, value: c.close }));
        }
        return src.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));
      },
      []
    );

    // Helper: build priceFormat for main series
    const buildMainSeriesPriceFormat = useCallback((samplePrice: number, symbol: string) => {
      const precision = getPricePrecision(samplePrice, symbol);
      const minMove = Number((1 / Math.pow(10, precision)).toFixed(precision));
      return {
        type: 'custom' as const,
        minMove,
        formatter: (p: number) =>
          p.toLocaleString('en-US', {
            minimumFractionDigits: precision,
            maximumFractionDigits: precision,
          }),
      };
    }, []);

    // Helper: patch last candle with live watchlist ticker price for instant frame-0 accuracy
    const patchCandlesWithLiveTicker = useCallback(
      (candles: Candle[], symbol: string, interval: Interval): Candle[] => {
        if (candles.length === 0) return candles;
        const livePrice = useTradeStore.getState().tickers[symbol]?.price;
        if (typeof livePrice !== 'number' || !Number.isFinite(livePrice) || livePrice <= 0) {
          return candles;
        }
        const step = INTERVAL_SECONDS[interval];
        const currentBucket = Math.floor(Date.now() / 1000 / step) * step;
        const last = candles[candles.length - 1];
        if (last.time !== currentBucket) return candles;
        const next = candles.slice();
        next[next.length - 1] = {
          ...last,
          close: livePrice,
          high: Math.max(last.high, livePrice),
          low: Math.min(last.low, livePrice),
        };
        return next;
      },
      []
    );

    // Helper: create main series for chart style
    const createMainSeries = useCallback(
      (chart: IChartApi, style: ChartPaneConfig['style'], samplePrice: number) => {
        const priceFormat = buildMainSeriesPriceFormat(samplePrice, symbolRef.current);

        if (style === 'bars') {
          return chart.addSeries(
            BarSeries,
            {
              upColor: '#089981',
              downColor: '#F23645',
              priceFormat,
            },
            0
          );
        }
        if (style === 'hollow') {
          return chart.addSeries(
            CandlestickSeries,
            {
              upColor: 'transparent',
              downColor: '#F23645',
              borderVisible: true,
              borderUpColor: '#089981',
              borderDownColor: '#F23645',
              wickUpColor: '#089981',
              wickDownColor: '#F23645',
              priceFormat,
            },
            0
          );
        }
        if (style === 'line') {
          return chart.addSeries(
            LineSeries,
            {
              color: '#2962FF',
              lineWidth: 2,
              priceFormat,
            },
            0
          );
        }
        if (style === 'area') {
          return chart.addSeries(
            AreaSeries,
            {
              lineColor: '#2962FF',
              topColor: 'rgba(41, 98, 255, 0.28)',
              bottomColor: 'rgba(41, 98, 255, 0.01)',
              lineWidth: 2,
              priceFormat,
            },
            0
          );
        }
        return chart.addSeries(
          CandlestickSeries,
          {
            upColor: '#089981',
            downColor: '#F23645',
            borderVisible: false,
            wickUpColor: '#089981',
            wickDownColor: '#F23645',
            priceFormat,
          },
          0
        );
      },
      [buildMainSeriesPriceFormat]
    );

    const resolveLastBarConfirmed = useCallback(
      (candles: Candle[], interval: Interval, exchange: string): boolean => {
        if (candles.length === 0) return true;
        const lastBar = candles[candles.length - 1];
        if (lastClosedBarTimeRef.current === lastBar.time) return true;
        if (liveUnconfirmedBarTimeRef.current === lastBar.time) return false;
        let nextBarCloseSec: number;
        if (interval === '1M') {
          const dt = new Date(lastBar.time * 1000);
          nextBarCloseSec = Math.floor(
            Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000
          );
        } else {
          nextBarCloseSec = lastBar.time + INTERVAL_SECONDS[interval];
        }
        if (!isIntradayInterval(interval) && exchange === 'MT5') {
          nextBarCloseSec -= getMt5BridgeStatus().utcOffsetSec;
        }
        return Math.floor(Date.now() / 1000) >= nextBarCloseSec;
      },
      []
    );

    // Apply all indicators cleanly
    const syncIndicatorsToChart = useCallback(
      (
        chart: IChartApi,
        candles: Candle[],
        indicators: IndicatorConfig[],
        opts?: { preserveLayout?: boolean; precomputedPine?: Map<string, PineExecutionResult> }
      ) => {
        const preserveLayout = Boolean(opts?.preserveLayout);
        const precomputedPine = opts?.precomputedPine;
        let prevStretchFactors: number[] | null = null;
        let prevAuto = true;
        let prevPriceRange: { from: number; to: number } | null = null;
        if (preserveLayout) {
          try {
            prevStretchFactors = chart.panes().map((p) => {
              try {
                return p.getStretchFactor();
              } catch {
                return 0;
              }
            });
            prevAuto = Boolean(chart.priceScale('right').options().autoScale);
            prevPriceRange =
              !prevAuto && !panePercentScaleRef.current
                ? chart.priceScale('right').getVisibleRange()
                : null;
          } catch {
            prevStretchFactors = null;
            prevAuto = true;
            prevPriceRange = null;
          }
        }
        const lastBarConfirmed = resolveLastBarConfirmed(
          candles,
          paneIntervalRef.current,
          activeExchangeRef.current
        );
        const lastBarTime = candles[candles.length - 1]?.time;

        // Detach old fill, line-break & strategy overlay primitives first
        for (const fp of fillPrimitivesRef.current) {
          try {
            fp.series.detachPrimitive(fp.primitive);
          } catch {
            // ignore
          }
        }
        fillPrimitivesRef.current = [];
        for (const lbp of lineBreakPrimitivesRef.current) {
          try {
            lbp.series.detachPrimitive(lbp.primitive);
          } catch {
            // ignore
          }
        }
        lineBreakPrimitivesRef.current = [];
        if (strategyOverlayRef.current) {
          try {
            strategyOverlayRef.current.series.detachPrimitive(strategyOverlayRef.current.primitive);
          } catch {
            // ignore
          }
          strategyOverlayRef.current = null;
        }
        if (pineDrawingsRef.current) {
          try {
            pineDrawingsRef.current.series.detachPrimitive(pineDrawingsRef.current.primitive);
          } catch {
            // ignore
          }
          pineDrawingsRef.current = null;
        }
        indicatorValuesRef.current.clear();
        liveIndicatorStateRef.current.clear();
        lastOverlayByIndRef.current.clear();
        lastDrawingsByIndRef.current.clear();
        lastTablesByIndRef.current.clear();
        lastFillsByIndRef.current.clear();

        // Clear old indicator price lines on main series
        const mainSeries = mainSeriesRef.current;
        if (mainSeries) {
          for (const pl of indicatorPriceLinesRef.current) {
            try {
              mainSeries.removePriceLine(pl);
            } catch {
              // ignore
            }
          }
        }
        indicatorPriceLinesRef.current = [];

        // Clear sub-pane marker plugins
        subMarkersPluginsRef.current.forEach((mp) => {
          try {
            mp.detach();
          } catch {
            // ignore
          }
        });
        subMarkersPluginsRef.current.clear();

        // Clear old indicator series
        indicatorSeriesRef.current.forEach((list) => {
          list.forEach((s) => {
            try {
              chart.removeSeries(s);
            } catch {
              // ignore
            }
          });
        });
        indicatorSeriesRef.current.clear();

        // Remove extra panes beyond pane 0
        while (chart.panes().length > 1) {
          try {
            chart.removePane(chart.panes().length - 1);
          } catch {
            break;
          }
        }

        let nextOscPane = 1;
        const paneFactors: { idx: number; factor: number }[] = [];
        const mainMarkers: SeriesMarker<Time>[] = [];
        const overlayShapes: OverlayShapeSeries[] = [];
        const overlayTradeGroups: OverlayTradeGroup[] = [];
        const collectedPineLines: PineLineOutput[] = [];
        const collectedPineLabels: PineLabelOutput[] = [];
        const collectedPineBoxes: PineBoxOutput[] = [];
        const collectedPineLinefills: PineLineFillOutput[] = [];
        const candleIndexByTime = candleIndexByTimeRef.current;
        if (candleIndexByTime.size !== candles.length) {
          candleIndexByTime.clear();
          for (let ci = 0; ci < candles.length; ci++) candleIndexByTime.set(candles[ci].time, ci);
        }
        const subPaneMapping: { indicatorId: string; paneIndex: number }[] = [];
        const collectedTables: { indicatorId: string; table: PineTableOutput }[] = [];

        let curLiveEntry: LiveIndicatorEntry | null = null;

        const attachFills = (
          series: ISeriesApi<SeriesType> | null,
          fills: IndicatorPrimitiveFill[]
        ) => {
          if (!series || fills.length === 0) return;
          const prim = new IndicatorFillsPrimitive(fills);
          try {
            series.attachPrimitive(prim);
            fillPrimitivesRef.current.push({ series, primitive: prim });
            if (curLiveEntry) curLiveEntry.fillPrimitive = prim;
          } catch {
            // ignore
          }
        };

        const addHLine = (
          series: ISeriesApi<SeriesType>,
          price: number,
          color: string,
          lineStyle: LineStyle = LineStyle.Dashed,
          title = '',
          storeOnMain = false,
          axisLabelVisible = false
        ): IPriceLine => {
          const pl = series.createPriceLine({
            price,
            color,
            lineWidth: 1,
            lineStyle,
            axisLabelVisible,
            title,
          });
          if (storeOnMain) indicatorPriceLinesRef.current.push(pl);
          return pl;
        };

        const applyAutoscaleBounds = (
          series: ISeriesApi<SeriesType>,
          minBound: number,
          maxBound: number
        ) => {
          if (!Number.isFinite(minBound) || !Number.isFinite(maxBound)) return;
          const lo = Math.min(minBound, maxBound);
          const hi = Math.max(minBound, maxBound);
          series.applyOptions({
            autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
              const res = original();
              if (!res || !res.priceRange) {
                return { priceRange: { minValue: lo, maxValue: hi } };
              }
              return {
                ...res,
                priceRange: {
                  minValue: Math.min(res.priceRange.minValue, lo),
                  maxValue: Math.max(res.priceRange.maxValue, hi),
                },
              };
            },
          });
        };

        for (const ind of indicators) {
          if (!ind.visible || !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current) || candles.length === 0) {
            continue;
          }
          const created: ISeriesApi<SeriesType>[] = [];
          const valTracks: IndicatorValueTrack[] = [];
          curLiveEntry =
            ind.type !== 'VOLUME'
              ? {
                  indType: ind.type,
                  slots: new Map(),
                  fillPrimitive: null,
                  hlinesCount: 0,
                  paneIndex: 0,
                }
              : null;
          const samplePrice = candles[candles.length - 1]?.close ?? 100;
          const defaultPricePrec = getPricePrecision(samplePrice, symbolRef.current);
          const customPrec =
            ind.precision !== undefined && ind.precision !== 'default' ? ind.precision : undefined;
          const showScaleBadge = (pIdx: number) =>
            ind.showPriceScaleLabels !== undefined ? ind.showPriceScaleLabels : pIdx > 0;
          const srcCandles = applyIndicatorSource(candles, ind.source);

          const makePriceFormat = (prec: number) => ({
            type: 'price' as const,
            precision: prec,
            minMove: Number((1 / Math.pow(10, Math.min(8, prec))).toFixed(Math.min(8, prec))),
          });

          const trackValues = (
            slotKey: string,
            pts: { time: number; value: number }[],
            color: string,
            prec: number,
            opts?: { sparse?: boolean; hasValueAtLastBar?: boolean; isVolumeFormat?: boolean }
          ) => {
            if (pts.length === 0) return;
            const byTime = new Map<number, number>();
            for (const p of pts) {
              if (Number.isFinite(p.time) && Number.isFinite(p.value)) byTime.set(p.time, p.value);
            }
            const last = pts[pts.length - 1]?.value;
            if (!Number.isFinite(last)) return;
            valTracks.push({
              domKey: `${ind.id}:${slotKey}`,
              color,
              byTime,
              lastValue: last,
              precision: prec,
              isVolumeFormat: opts?.isVolumeFormat,
              sparse: opts?.sparse,
              hasValueAtLastBar: opts?.hasValueAtLastBar,
            });
          };

          const addStyledLine = (
            pIdx: number,
            slotKey: string,
            rawPts: LinePoint[],
            defaultColor: string,
            defaultWidth = 1,
            defaultStyle: 'solid' | 'dashed' | 'dotted' = 'solid',
            defaultPlotType: 'line' | 'stepline' | 'area' | 'columns' | 'histogram' | 'circles' = 'line',
            precOverride?: number,
            lineBreak?: boolean,
            isVolumeFormat?: boolean
          ): ISeriesApi<SeriesType> | null => {
            const sc = ind.plotStyles?.[slotKey];
            if (sc?.visible === false) return null;
            const pts = ind.offset ? applyLineOffset(rawPts, ind.offset, candles) : rawPts;
            if (pts.length === 0) return null;
            const color = applyHexOpacity(sc?.color ?? defaultColor, sc?.opacity);
            const lw = Math.max(1, Math.min(4, sc?.lineWidth ?? ind.lineWidth ?? defaultWidth)) as 1 | 2 | 3 | 4;
            const ls = toLwcLineStyle(sc?.lineStyle ?? ind.lineStyle ?? defaultStyle);
            const pType = sc?.plotType ?? defaultPlotType;
            const prec = customPrec ?? precOverride ?? (pIdx > 0 ? 2 : defaultPricePrec);
            const lvv = showScaleBadge(pIdx);
            const seriesPriceFormat = isVolumeFormat
              ? ({ type: 'volume' } as const)
              : makePriceFormat(prec);

            let s: ISeriesApi<SeriesType>;
            let lastTime = 0;
            let lastLen = 0;
            let hasValAtLast = true;
            if (pType === 'histogram' || pType === 'columns') {
              const hs = chart.addSeries(
                HistogramSeries,
                {
                  color,
                  priceLineVisible: false,
                  lastValueVisible: lvv,
                  priceFormat: seriesPriceFormat,
                },
                pIdx
              );
              const clean: { time: Time; value: number; color: string }[] = [];
              let lastT = -Infinity;
              for (const p of pts) {
                if (!Number.isFinite(p.time) || !Number.isFinite(p.value) || p.time <= lastT) continue;
                lastT = p.time;
                clean.push({ time: p.time as Time, value: p.value, color: p.color || color });
              }
              hs.setData(clean);
              lastLen = clean.length;
              lastTime = clean.length > 0 ? Number(clean[clean.length - 1].time) : 0;
              s = hs;
            } else if (pType === 'area') {
              const as = chart.addSeries(
                AreaSeries,
                {
                  lineColor: color,
                  topColor: applyHexOpacity(sc?.color ?? defaultColor, 26),
                  bottomColor: applyHexOpacity(sc?.color ?? defaultColor, 2),
                  lineWidth: lw,
                  priceLineVisible: false,
                  lastValueVisible: lvv,
                  priceFormat: seriesPriceFormat,
                },
                pIdx
              );
              const cleanArea = sanitizeLineData(pts).map(({ time, value }) => ({ time, value }));
              as.setData(cleanArea);
              lastLen = cleanArea.length;
              lastTime = cleanArea.length > 0 ? Number(cleanArea[cleanArea.length - 1].time) : 0;
              s = as;
            } else {
              const clean = sanitizeLineData(pts);
              lastLen = clean.length;
              lastTime = clean.length > 0 ? Number(clean[clean.length - 1].time) : 0;
              if (lineBreak && clean.length > 0 && (pType === 'line' || pType === 'stepline')) {
                const lastBarTime = candles[candles.length - 1]?.time;
                const hasValueAtLastBar =
                  lastBarTime !== undefined && Number(clean[clean.length - 1].time) === lastBarTime;
                hasValAtLast = hasValueAtLastBar;
                const lns = chart.addSeries(
                  LineSeries,
                  {
                    color,
                    lineWidth: lw,
                    lineStyle: ls,
                    lineType: pType === 'stepline' ? LineType.WithSteps : LineType.Simple,
                    lineVisible: false,
                    pointMarkersVisible: false,
                    priceLineVisible: false,
                    lastValueVisible: lvv && hasValueAtLastBar,
                    crosshairMarkerVisible: false,
                    priceFormat: seriesPriceFormat,
                  },
                  pIdx
                );
                lns.setData(clean);

                // Split into contiguous segments by candle index so `na` gaps never connect
                const segments = buildLineBreakSegments(clean, candleIndexByTime);

                const prim = new LineBreakPrimitive(
                  segments,
                  color,
                  lw,
                  sc?.lineStyle ?? ind.lineStyle ?? defaultStyle,
                  pType === 'stepline'
                );
                try {
                  lns.attachPrimitive(prim);
                  lineBreakPrimitivesRef.current.push({ series: lns, primitive: prim });
                } catch {
                  // ignore
                }
                if (curLiveEntry) {
                  curLiveEntry.paneIndex = pIdx;
                  curLiveEntry.slots.set(slotKey, {
                    series: lns,
                    pIdx,
                    plotType: pType,
                    lineBreak: true,
                    lineBreakPrimitive: prim,
                    lastTime,
                    lastLen,
                    hasValueAtLastBar,
                    lvv,
                    color,
                    baseColor: defaultColor,
                    baseWidth: Math.max(1, Math.min(4, ind.lineWidth ?? defaultWidth)) as 1 | 2 | 3 | 4,
                    baseStyle: ind.lineStyle ?? defaultStyle,
                    prec,
                    isVolumeFormat,
                  });
                }
                trackValues(slotKey, pts, color, prec, { sparse: true, hasValueAtLastBar, isVolumeFormat });
                return lns;
              }
              const dotsOnly = pType === 'circles';
              const lns = chart.addSeries(
                LineSeries,
                {
                  color,
                  lineWidth: lw,
                  lineStyle: ls,
                  lineType: pType === 'stepline' ? LineType.WithSteps : LineType.Simple,
                  lineVisible: !dotsOnly,
                  pointMarkersVisible: dotsOnly,
                  pointMarkersRadius: dotsOnly ? 2 : undefined,
                  priceLineVisible: false,
                  lastValueVisible: lvv,
                  crosshairMarkerVisible: !dotsOnly,
                  priceFormat: seriesPriceFormat,
                },
                pIdx
              );
              lns.setData(clean);
              s = lns;
            }
            if (curLiveEntry) {
              curLiveEntry.paneIndex = pIdx;
              curLiveEntry.slots.set(slotKey, {
                series: s,
                pIdx,
                plotType: pType,
                lineBreak: false,
                lastTime,
                lastLen,
                hasValueAtLastBar: hasValAtLast,
                lvv,
                color,
                baseColor: defaultColor,
                baseWidth: Math.max(1, Math.min(4, ind.lineWidth ?? defaultWidth)) as 1 | 2 | 3 | 4,
                baseStyle: ind.lineStyle ?? defaultStyle,
                prec,
                isVolumeFormat,
              });
            }
            trackValues(slotKey, pts, color, prec, { isVolumeFormat });
            return s;
          };

          const addStyledHist = (
            pIdx: number,
            slotKey: string,
            pts: { time: number; value: number; color: string }[],
            opts?: {
              priceScaleId?: string;
              priceFormat?: { type: 'volume' } | { type: 'price'; precision: number; minMove: number };
              lastValueVisible?: boolean;
              legendColor?: string;
              prec?: number;
            }
          ): ISeriesApi<SeriesType> | null => {
            const sc = ind.plotStyles?.[slotKey];
            if (sc?.visible === false) return null;
            const s = chart.addSeries(
              HistogramSeries,
              {
                priceLineVisible: false,
                lastValueVisible: opts?.lastValueVisible ?? showScaleBadge(pIdx),
                priceFormat: opts?.priceFormat,
                priceScaleId: opts?.priceScaleId,
              },
              pIdx
            );
            const overrideColor = sc?.color ? applyHexOpacity(sc.color, sc.opacity) : undefined;
            const clean: { time: Time; value: number; color: string }[] = [];
            let lastT = -Infinity;
            for (const p of pts) {
              if (!Number.isFinite(p.time) || !Number.isFinite(p.value) || p.time <= lastT) continue;
              lastT = p.time;
              clean.push({ time: p.time as Time, value: p.value, color: overrideColor ?? p.color });
            }
            s.setData(clean);
            if (curLiveEntry) {
              curLiveEntry.paneIndex = pIdx;
              curLiveEntry.slots.set(slotKey, {
                series: s,
                pIdx,
                plotType: 'histogram',
                lineBreak: false,
                lastTime: clean.length > 0 ? Number(clean[clean.length - 1].time) : 0,
                lastLen: clean.length,
                hasValueAtLastBar: true,
                lvv: opts?.lastValueVisible ?? showScaleBadge(pIdx),
                color: overrideColor ?? opts?.legendColor ?? '',
                prec: opts?.prec ?? 2,
                isVolumeFormat: opts?.priceFormat?.type === 'volume',
              });
            }
            if (opts?.legendColor && clean.length > 0) {
              trackValues(slotKey, clean.map((c) => ({ time: Number(c.time), value: c.value })), overrideColor ?? opts.legendColor, opts.prec ?? 2);
            }
            return s;
          };

          const maybeAddSmoothing = (pIdx: number, basePts: LinePoint[], prec: number, attachSeries: ISeriesApi<SeriesType> | null) => {
            if (!supportsIndicatorSmoothing(ind.type) || !ind.smoothing || ind.smoothing.type === 'None') return;
            const sm = calculateSmoothingOnPoints(basePts, ind.smoothing);
            const maS = addStyledLine(pIdx, 'smoothingMA', sm.ma, '#FDD835', 1, 'solid', 'line', prec);
            if (maS) created.push(maS);
            if (sm.bbUpper && sm.bbLower) {
              const uS = addStyledLine(pIdx, 'smoothBBUpper', sm.bbUpper, '#089981', 1, 'solid', 'line', prec);
              const lS = addStyledLine(pIdx, 'smoothBBLower', sm.bbLower, '#089981', 1, 'solid', 'line', prec);
              if (uS) created.push(uS);
              if (lS) created.push(lS);
              attachFills(uS ?? attachSeries, [
                {
                  kind: 'plot',
                  data1: sm.bbUpper,
                  data2: sm.bbLower,
                  color: 'rgba(8, 153, 129, 0.10)',
                },
              ]);
            }
          };

          // ---- Moving Averages & Overlays ----
          if (ind.type === 'SMA' || ind.type === 'EMA' || ind.type === 'WMA' || ind.type === 'HMA' || ind.type === 'ALMA' || ind.type === 'DEMA' || ind.type === 'TEMA' || ind.type === 'VWMA' || ind.type === 'VWAP') {
            const pts =
              ind.type === 'SMA'
                ? calculateSMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'EMA'
                ? calculateEMA(srcCandles, ind.params.period ?? 21)
                : ind.type === 'WMA'
                ? calculateWMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'HMA'
                ? calculateHMA(srcCandles, ind.params.period ?? 16)
                : ind.type === 'ALMA'
                ? calculateALMA(srcCandles, ind.params.period ?? 9, ind.params.offset ?? 0.85, ind.params.sigma ?? 6)
                : ind.type === 'DEMA'
                ? calculateDEMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'TEMA'
                ? calculateTEMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'VWMA'
                ? calculateVWMA(srcCandles, ind.params.period ?? 20)
                : calculateVWAP(srcCandles);
            const s = addStyledLine(0, 'main', pts, ind.color, 1);
            if (s) created.push(s);
            maybeAddSmoothing(0, pts, defaultPricePrec, s);
          } else if (ind.type === 'BB') {
            const bb = calculateBollingerBands(srcCandles, ind.params.period ?? 20, ind.params.stdDev ?? 2);
            const u = addStyledLine(0, 'upper', bb.upper, ind.color, 1);
            const m = addStyledLine(0, 'middle', bb.middle, ind.secondaryColor ?? '#FF6D00', 1, 'dashed');
            const l = addStyledLine(0, 'lower', bb.lower, ind.tertiaryColor ?? ind.color, 1);
            if (u) created.push(u);
            if (m) created.push(m);
            if (l) created.push(l);
            attachFills(u ?? m ?? l, [{ kind: 'plot', data1: bb.upper, data2: bb.lower, color: 'rgba(41, 98, 255, 0.08)' }]);
          } else if (ind.type === 'KC') {
            const kc = calculateKeltnerChannels(srcCandles, ind.params.period ?? 20, ind.params.mult ?? 2, ind.params.atrPeriod ?? 10);
            const u = addStyledLine(0, 'upper', kc.upper, ind.color, 1);
            const m = addStyledLine(0, 'middle', kc.middle, ind.secondaryColor ?? '#00BCD4', 1, 'dashed');
            const l = addStyledLine(0, 'lower', kc.lower, ind.tertiaryColor ?? ind.color, 1);
            if (u) created.push(u);
            if (m) created.push(m);
            if (l) created.push(l);
            attachFills(u ?? m ?? l, [{ kind: 'plot', data1: kc.upper, data2: kc.lower, color: 'rgba(33, 150, 243, 0.08)' }]);
          } else if (ind.type === 'DC') {
            const dc = calculateDonchianChannels(candles, ind.params.period ?? 20);
            const u = addStyledLine(0, 'upper', dc.upper, ind.color, 1);
            const m = addStyledLine(0, 'middle', dc.middle, ind.secondaryColor ?? '#787B86', 1, 'dashed');
            const l = addStyledLine(0, 'lower', dc.lower, ind.tertiaryColor ?? '#F23645', 1);
            if (u) created.push(u);
            if (m) created.push(m);
            if (l) created.push(l);
            attachFills(u ?? m ?? l, [{ kind: 'plot', data1: dc.upper, data2: dc.lower, color: 'rgba(8, 153, 129, 0.06)' }]);
          } else if (ind.type === 'ENV') {
            const env = calculateEnvelopes(srcCandles, ind.params.period ?? 20, ind.params.percent ?? 2.5);
            const u = addStyledLine(0, 'upper', env.upper, ind.color, 1);
            const m = addStyledLine(0, 'middle', env.middle, ind.secondaryColor ?? '#FF9800', 1, 'dashed');
            const l = addStyledLine(0, 'lower', env.lower, ind.tertiaryColor ?? ind.color, 1);
            if (u) created.push(u);
            if (m) created.push(m);
            if (l) created.push(l);
            attachFills(u ?? m ?? l, [{ kind: 'plot', data1: env.upper, data2: env.lower, color: 'rgba(41, 98, 255, 0.06)' }]);
          } else if (ind.type === 'ICHIMOKU') {
            const ich = calculateIchimoku(candles, ind.params.conv ?? 9, ind.params.base ?? 26, ind.params.spanB ?? 52, ind.params.displacement ?? 26);
            const s1 = addStyledLine(0, 'tenkan', ich.tenkan, '#2962FF', 1);
            const s2 = addStyledLine(0, 'kijun', ich.kijun, '#F23645', 1);
            const s3 = addStyledLine(0, 'spanA', ich.spanA, 'rgba(8, 153, 129, 0.85)', 1);
            const s4 = addStyledLine(0, 'spanB', ich.spanB, 'rgba(242, 54, 69, 0.85)', 1);
            const s5 = addStyledLine(0, 'chikou', ich.chikou, '#9C27B0', 1);
            for (const x of [s1, s2, s3, s4, s5]) if (x) created.push(x);
            attachFills(s3 ?? s4, [{ kind: 'plot', data1: ich.spanA, data2: ich.spanB, color: 'rgba(8, 153, 129, 0.10)' }]);
          } else if (ind.type === 'PSAR') {
            const s = addStyledLine(0, 'main', calculateParabolicSAR(candles, ind.params.start ?? 0.02, ind.params.increment ?? 0.02, ind.params.max ?? 0.2), ind.color, 1, 'solid', 'circles');
            if (s) created.push(s);
          } else if (ind.type === 'SUPERTREND') {
            const st = calculateSuperTrend(candles, ind.params.atrPeriod ?? 10, ind.params.mult ?? 3);
            const s = addStyledLine(0, 'main', st.line, ind.color, 2);
            if (s) created.push(s);
          } else if (ind.type === 'PIVOTS') {
            const pv = calculatePivotPoints(candles);
            for (const [k, d, c, st] of [
              ['p', pv.p, '#FF9800', 'solid'],
              ['r1', pv.r1, '#F23645', 'dashed'],
              ['r2', pv.r2, '#EF5350', 'dotted'],
              ['s1', pv.s1, '#089981', 'dashed'],
              ['s2', pv.s2, '#26A69A', 'dotted'],
            ] as const) {
              const s = addStyledLine(0, k, d, c, 1, st, 'stepline');
              if (s) created.push(s);
            }
          } else if (ind.type === 'ATH_ATL') {
            const hl = calculateRollingHighLow(candles, ind.params.period ?? 50);
            const s1 = addStyledLine(0, 'high', hl.high, ind.color, 1, 'solid', 'stepline');
            const s2 = addStyledLine(0, 'mid', hl.mid, ind.tertiaryColor ?? '#787B86', 1, 'dotted');
            const s3 = addStyledLine(0, 'low', hl.low, ind.secondaryColor ?? '#F23645', 1, 'solid', 'stepline');
            for (const x of [s1, s2, s3]) if (x) created.push(x);
          } else if (ind.type === 'LINREG') {
            const lr = calculateLinearRegression(srcCandles, ind.params.period ?? 50, ind.params.mult ?? 2);
            const s1 = addStyledLine(0, 'middle', lr.middle, ind.color, 1);
            const s2 = addStyledLine(0, 'upper', lr.upper, ind.secondaryColor ?? '#2962FF', 1, 'dashed');
            const s3 = addStyledLine(0, 'lower', lr.lower, ind.secondaryColor ?? '#2962FF', 1, 'dashed');
            for (const x of [s1, s2, s3]) if (x) created.push(x);
            attachFills(s2 ?? s1, [{ kind: 'plot', data1: lr.upper, data2: lr.lower, color: 'rgba(41, 98, 255, 0.06)' }]);
          } else if (ind.type === 'VOLUME') {
            const s = addStyledHist(
              0,
              'main',
              candles.map((c) => ({
                time: c.time,
                value: c.volume,
                color: c.close >= c.open ? 'rgba(8, 153, 129, 0.42)' : 'rgba(242, 54, 69, 0.42)',
              })),
              { priceScaleId: 'volume-scale', priceFormat: { type: 'volume' }, lastValueVisible: false }
            );
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, visible: false });
              created.push(s);
            }
          } else if (ind.type === 'VOL_24H') {
            const pIdx = nextOscPane++;
            const res =
              precomputedPine?.get(ind.id) ??
              executePineScript(
                BUILTIN_24H_VOLUME_PINE_CODE,
                candles,
                ind.pineInputs,
                undefined,
                {
                  symbol: symbolRef.current,
                  interval: paneIntervalRef.current,
                  lastBarConfirmed,
                  skipStrategyReport: true,
                }
              );
            if (res.ok) {
              let firstSeries: ISeriesApi<SeriesType> | null = null;
              res.plots.forEach((pl, pi) => {
                if (pl.data.length === 0) return;
                const slotKey = `plot_${pi}`;
                if (pl.statusLineOnly) {
                  const sc = ind.plotStyles?.[slotKey];
                  if (sc?.visible === false) return;
                  const pts = ind.offset ? applyLineOffset(pl.data, ind.offset, candles) : pl.data;
                  if (pts.length === 0) return;
                  const color = applyHexOpacity(sc?.color ?? (ind.color || pl.color), sc?.opacity);
                  const lastBarTime = candles[candles.length - 1]?.time;
                  const hasValueAtLastBar =
                    !pl.lineBreak ||
                    (lastBarTime !== undefined && pts[pts.length - 1].time === lastBarTime);
                  trackValues(slotKey, pts, color, 2, {
                    sparse: Boolean(pl.lineBreak),
                    hasValueAtLastBar,
                    isVolumeFormat: true,
                  });
                  return;
                }
                const s = addStyledLine(
                  pIdx,
                  slotKey,
                  pl.data,
                  ind.color || pl.color,
                  pl.lineWidth,
                  'solid',
                  'columns',
                  2,
                  pl.lineBreak,
                  true
                );
                if (s) {
                  if (!firstSeries) {
                    firstSeries = s;
                    s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0 } });
                  }
                  created.push(s);
                }
              });
              paneFactors.push({ idx: pIdx, factor: 0.24 });
              subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
            }
          } else if (ind.type === 'VRVP') {
            const lv = calculateVisibleVolumeProfileLevels(candles, ind.params.rows ?? 24);
            if (lv && mainSeries) {
              const poc = addHLine(mainSeries, lv.poc, ind.color || '#F23645', LineStyle.Solid, 'POC', true, true);
              const vah = addHLine(mainSeries, lv.vah, ind.secondaryColor ?? '#2962FF', LineStyle.Dashed, 'VAH', true, true);
              const val = addHLine(mainSeries, lv.val, ind.secondaryColor ?? '#2962FF', LineStyle.Dashed, 'VAL', true, true);
              if (curLiveEntry) curLiveEntry.vrvpLines = { poc, vah, val };
            }
          }

          // ---- Oscillators (Sub-panes with TradingView fills & clean right axis) ----
          else if (ind.type === 'RSI') {
            const pIdx = nextOscPane++;
            const pts = calculateRSI(srcCandles, ind.params.period ?? 14);
            const s = addStyledLine(pIdx, 'main', pts, ind.color, 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.10, bottom: 0.10 } });
              applyAutoscaleBounds(s, 30, 70);
              addHLine(s, 70, 'rgba(120, 123, 134, 0.55)', LineStyle.Dashed);
              addHLine(s, 50, 'rgba(120, 123, 134, 0.30)', LineStyle.Dotted);
              addHLine(s, 30, 'rgba(120, 123, 134, 0.55)', LineStyle.Dashed);
              const midPts = pts.map((p) => ({ time: p.time, value: 50 }));
              attachFills(s, [
                { kind: 'hline', price1: 70, price2: 30, color: 'rgba(126, 87, 194, 0.10)' },
                { kind: 'gradient', data1: pts, data2: midPts, topValue: 100, bottomValue: 70, topColor: 'rgba(8, 153, 129, 0.65)', bottomColor: 'rgba(8, 153, 129, 0.00)' },
                { kind: 'gradient', data1: pts, data2: midPts, topValue: 30, bottomValue: 0, topColor: 'rgba(242, 54, 69, 0.00)', bottomColor: 'rgba(242, 54, 69, 0.65)' },
              ]);
              created.push(s);
            }
            maybeAddSmoothing(pIdx, pts, 2, s);
            paneFactors.push({ idx: pIdx, factor: 0.26 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'MACD') {
            const pIdx = nextOscPane++;
            const macdData = calculateMACD(srcCandles, ind.params.fast ?? 12, ind.params.slow ?? 26, ind.params.signal ?? 9);
            const hist = addStyledHist(pIdx, 'histogram', macdData.histogram, { lastValueVisible: false, legendColor: '#26A69A', prec: 2 });
            const ml = addStyledLine(pIdx, 'macd', macdData.macd, ind.color, 1);
            const sl = addStyledLine(pIdx, 'signal', macdData.signal, ind.secondaryColor ?? '#FF6D00', 1);
            if (hist) {
              hist.priceScale().applyOptions({ scaleMargins: { top: 0.16, bottom: 0.14 } });
              created.push(hist);
            }
            if (ml) created.push(ml);
            if (sl) created.push(sl);
            paneFactors.push({ idx: pIdx, factor: 0.26 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'STOCH' || ind.type === 'STOCH_RSI') {
            const pIdx = nextOscPane++;
            const st =
              ind.type === 'STOCH'
                ? calculateStochastic(candles, ind.params.kPeriod ?? 14, ind.params.smoothK ?? 1, ind.params.dPeriod ?? 3)
                : calculateStochRSI(candles, ind.params.rsiPeriod ?? 14, ind.params.stochPeriod ?? 14, ind.params.kSmooth ?? 3, ind.params.dSmooth ?? 3);
            const kLine = addStyledLine(pIdx, 'k', st.k, ind.color, 1, 'solid', 'line', 2);
            const dLine = addStyledLine(pIdx, 'd', st.d, ind.secondaryColor ?? '#FF6D00', 1, 'solid', 'line', 2);
            if (kLine) {
              kLine.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              applyAutoscaleBounds(kLine, 20, 80);
              addHLine(kLine, 80, 'rgba(120, 123, 134, 0.55)');
              addHLine(kLine, 20, 'rgba(120, 123, 134, 0.55)');
              attachFills(kLine, [{ kind: 'hline', price1: 80, price2: 20, color: 'rgba(41, 98, 255, 0.08)' }]);
              created.push(kLine);
            }
            if (dLine) created.push(dLine);
            paneFactors.push({ idx: pIdx, factor: 0.25 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'ATR') {
            const pIdx = nextOscPane++;
            const s = addStyledLine(pIdx, 'main', calculateATR(candles, ind.params.period ?? 14), ind.color, 1, 'solid', 'line', defaultPricePrec);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.23 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'ADX') {
            const pIdx = nextOscPane++;
            const adx = calculateADX(candles, ind.params.period ?? 14);
            const s = addStyledLine(pIdx, 'adx', adx.adx, ind.color, 1, 'solid', 'line', 2);
            const pd = addStyledLine(pIdx, 'plusDI', adx.plusDI, ind.secondaryColor ?? '#089981', 1, 'solid', 'line', 2);
            const md = addStyledLine(pIdx, 'minusDI', adx.minusDI, ind.tertiaryColor ?? '#FF9800', 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              addHLine(s, 25, 'rgba(120, 123, 134, 0.45)');
              created.push(s);
            }
            if (pd) created.push(pd);
            if (md) created.push(md);
            paneFactors.push({ idx: pIdx, factor: 0.25 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'CCI') {
            const pIdx = nextOscPane++;
            const s = addStyledLine(pIdx, 'main', calculateCCI(candles, ind.params.period ?? 20), ind.color, 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              applyAutoscaleBounds(s, -100, 100);
              addHLine(s, 100, 'rgba(120, 123, 134, 0.55)');
              addHLine(s, -100, 'rgba(120, 123, 134, 0.55)');
              attachFills(s, [{ kind: 'hline', price1: 100, price2: -100, color: 'rgba(41, 98, 255, 0.08)' }]);
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.25 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'MFI') {
            const pIdx = nextOscPane++;
            const s = addStyledLine(pIdx, 'main', calculateMFI(candles, ind.params.period ?? 14), ind.color, 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              applyAutoscaleBounds(s, 20, 80);
              addHLine(s, 80, 'rgba(120, 123, 134, 0.55)');
              addHLine(s, 20, 'rgba(120, 123, 134, 0.55)');
              attachFills(s, [{ kind: 'hline', price1: 80, price2: 20, color: 'rgba(126, 87, 194, 0.09)' }]);
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.25 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'OBV' || ind.type === 'ADL') {
            const pIdx = nextOscPane++;
            const pts = ind.type === 'OBV' ? calculateOBV(candles) : calculateADL(candles);
            const s = addStyledLine(pIdx, 'main', pts, ind.color, 1, 'solid', 'line', 0);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.23 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'CMF' || ind.type === 'AO') {
            const pIdx = nextOscPane++;
            const pts = ind.type === 'CMF' ? calculateCMF(candles, ind.params.period ?? 20) : calculateAwesomeOscillator(candles);
            const s = addStyledHist(pIdx, 'main', pts, { legendColor: ind.color, prec: ind.type === 'CMF' ? 3 : 2 });
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.16, bottom: 0.14 } });
              addHLine(s, 0, 'rgba(120, 123, 134, 0.55)');
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.24 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'WILLR') {
            const pIdx = nextOscPane++;
            const s = addStyledLine(pIdx, 'main', calculateWilliamsR(candles, ind.params.period ?? 14), ind.color, 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              applyAutoscaleBounds(s, -80, -20);
              addHLine(s, -20, 'rgba(120, 123, 134, 0.55)');
              addHLine(s, -80, 'rgba(120, 123, 134, 0.55)');
              attachFills(s, [{ kind: 'hline', price1: -20, price2: -80, color: 'rgba(41, 98, 255, 0.08)' }]);
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.24 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'ROC' || ind.type === 'MOM') {
            const pIdx = nextOscPane++;
            const pts = ind.type === 'ROC' ? calculateROC(srcCandles, ind.params.period ?? 9) : calculateMomentum(srcCandles, ind.params.period ?? 10);
            const s = addStyledLine(pIdx, 'main', pts, ind.color, 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              addHLine(s, 0, 'rgba(120, 123, 134, 0.55)');
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.23 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'TSI') {
            const pIdx = nextOscPane++;
            const tsi = calculateTSI(srcCandles, ind.params.long ?? 25, ind.params.short ?? 13, ind.params.signal ?? 13);
            const s = addStyledLine(pIdx, 'tsi', tsi.tsi, ind.color, 1, 'solid', 'line', 2);
            const sig = addStyledLine(pIdx, 'signal', tsi.signal, ind.secondaryColor ?? '#FF6D00', 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              addHLine(s, 0, 'rgba(120, 123, 134, 0.55)');
              created.push(s);
            }
            if (sig) created.push(sig);
            paneFactors.push({ idx: pIdx, factor: 0.24 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          } else if (ind.type === 'BB_PCT_B' || ind.type === 'BBW') {
            const pIdx = nextOscPane++;
            const pts =
              ind.type === 'BB_PCT_B'
                ? calculateBollingerPctB(srcCandles, ind.params.period ?? 20, ind.params.stdDev ?? 2)
                : calculateBollingerWidth(srcCandles, ind.params.period ?? 20, ind.params.stdDev ?? 2);
            const s = addStyledLine(pIdx, 'main', pts, ind.color, 1, 'solid', 'line', 2);
            if (s) {
              s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
              if (ind.type === 'BB_PCT_B') {
                applyAutoscaleBounds(s, 0, 1);
                addHLine(s, 1, 'rgba(120, 123, 134, 0.55)');
                addHLine(s, 0, 'rgba(120, 123, 134, 0.55)');
              }
              created.push(s);
            }
            paneFactors.push({ idx: pIdx, factor: 0.24 });
            subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
          }

          // ---- Strategies ----
          else if (
            ind.type === 'STRAT_MA_CROSS' ||
            ind.type === 'STRAT_RSI' ||
            ind.type === 'STRAT_SUPERTREND' ||
            ind.type === 'STRAT_BB'
          ) {
            const out =
              ind.type === 'STRAT_MA_CROSS'
                ? calculateStrategyMACross(candles, ind.params.fast ?? 9, ind.params.slow ?? 21)
                : ind.type === 'STRAT_RSI'
                ? calculateStrategyRSI(candles, ind.params.period ?? 14, ind.params.oversold ?? 30, ind.params.overbought ?? 70)
                : ind.type === 'STRAT_SUPERTREND'
                ? calculateStrategySuperTrend(candles, ind.params.atrPeriod ?? 10, ind.params.mult ?? 3)
                : calculateStrategyBB(candles, ind.params.period ?? 20, ind.params.stdDev ?? 2);

            if (out.lines) {
              out.lines.forEach((ln, li) => {
                const s = addStyledLine(0, li === 0 ? 'main' : `line_${li}`, ln.data, ln.color, ind.type === 'STRAT_SUPERTREND' ? 2 : 1, ln.lineStyle ?? 'solid');
                if (s) created.push(s);
              });
            }
            if (ind.graphicObjects?.tradesOnChart !== false) {
              const showLabels = ind.graphicObjects?.signalLabels !== false;
              const testBounds = resolveStrategyTestingBounds(
                useTradeStore.getState().strategyTestingPeriod,
                candles
              );
              for (const m of out.markers) {
                if (testBounds.fromTime !== undefined && m.time < testBounds.fromTime) continue;
                if (testBounds.toTime !== undefined && m.time > testBounds.toTime) continue;
                if (!lastBarConfirmed && lastBarTime !== undefined && m.time === lastBarTime) continue;
                mainMarkers.push({
                  ...m,
                  text: showLabels ? m.text : undefined,
                  time: m.time as Time,
                });
              }
            }
          }

          // ---- Candlestick Patterns ----
          else if (
            ind.type === 'PAT_ALL' ||
            ind.type === 'PAT_ENGULFING' ||
            ind.type === 'PAT_DOJI' ||
            ind.type === 'PAT_HAMMER' ||
            ind.type === 'PAT_STAR'
          ) {
            const mode =
              ind.type === 'PAT_ENGULFING'
                ? 'engulfing'
                : ind.type === 'PAT_DOJI'
                ? 'doji'
                : ind.type === 'PAT_HAMMER'
                ? 'hammer'
                : ind.type === 'PAT_STAR'
                ? 'star'
                : 'all';
            for (const m of detectCandlestickPatterns(candles, mode)) {
              mainMarkers.push({ ...m, time: m.time as Time });
            }
          }

          // ---- Custom / Community Pine Script (with real fills & precision!) ----
          else if (ind.type === 'PINE' && ind.pineCode) {
            const symUpper = symbolRef.current.toUpperCase();
            const reqTfs = extractRequestedTimeframes(ind.pineCode, ind.pineInputs);
            const mtfCandles: Record<string, Candle[]> = {};
            for (const tf of reqTfs) {
              const cached =
                mtfCandlesRef.current.get(`${symUpper}:${tf}`) ??
                getSymbolCandles(symbolRef.current, tf as Interval)?.candles;
              if (cached && cached.length > 0) {
                mtfCandles[tf] = cached;
              }
            }
            const isPineStrat = parsePineHeader(ind.pineCode).isStrategy;
            const testBounds = isPineStrat
              ? resolveStrategyTestingBounds(
                  useTradeStore.getState().strategyTestingPeriod,
                  candles
                )
              : undefined;
            const hasTestBounds =
              testBounds !== undefined &&
              (testBounds.fromTime !== undefined || testBounds.toTime !== undefined);
            const res =
              precomputedPine?.get(ind.id) ??
              executePineScript(
                ind.pineCode,
                candles,
                ind.pineInputs,
                hasTestBounds ? testBounds : undefined,
                {
                  symbol: symbolRef.current,
                  interval: paneIntervalRef.current,
                  mtfCandles: Object.keys(mtfCandles).length > 0 ? mtfCandles : undefined,
                  theme: themeRef.current,
                  lastBarConfirmed,
                  skipStrategyReport: true,
                }
              );
            if (!res.ok) continue;
            const pIdx = res.overlay ? 0 : nextOscPane++;
            if (curLiveEntry) {
              curLiveEntry.paneIndex = pIdx;
              curLiveEntry.hlinesCount = res.hlines.length;
            }
            const pinePrec = customPrec ?? res.precision ?? (pIdx > 0 ? 2 : defaultPricePrec);
            const isVolFmt = res.format === 'volume';
            let firstSeries: ISeriesApi<SeriesType> | null = null;

            res.plots.forEach((pl, pi) => {
              if (pl.data.length === 0) return;
              const slotKey = `plot_${pi}`;
              if (pl.statusLineOnly) {
                const sc = ind.plotStyles?.[slotKey];
                if (sc?.visible === false) return;
                const pts = ind.offset ? applyLineOffset(pl.data, ind.offset, candles) : pl.data;
                if (pts.length === 0) return;
                const color = applyHexOpacity(sc?.color ?? pl.color, sc?.opacity);
                const lastBarTime = candles[candles.length - 1]?.time;
                const hasValueAtLastBar =
                  !pl.lineBreak ||
                  (lastBarTime !== undefined && pts[pts.length - 1].time === lastBarTime);
                trackValues(slotKey, pts, color, pinePrec, {
                  sparse: Boolean(pl.lineBreak),
                  hasValueAtLastBar,
                  isVolumeFormat: isVolFmt,
                });
                return;
              }
              const defType = (pl.style === 'cross' ? 'circles' : pl.style) as
                | 'line'
                | 'stepline'
                | 'area'
                | 'columns'
                | 'histogram'
                | 'circles';
              const s = addStyledLine(
                pIdx,
                slotKey,
                pl.data,
                pl.color,
                pl.lineWidth,
                'solid',
                defType,
                pinePrec,
                pl.lineBreak,
                isVolFmt
              );
              if (s) {
                if (!firstSeries) {
                  firstSeries = s;
                  if (pIdx > 0) {
                    s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
                  }
                }
                created.push(s);
              }
            });

            const hlineTarget = pIdx === 0 ? mainSeries : firstSeries;
            if (hlineTarget) {
              for (const hl of res.hlines) {
                const ls =
                  hl.lineStyle === 'solid'
                    ? LineStyle.Solid
                    : hl.lineStyle === 'dotted'
                    ? LineStyle.Dotted
                    : LineStyle.Dashed;
                addHLine(hlineTarget, hl.price, hl.color, ls, hl.title, pIdx === 0, false);
              }
              if (pIdx > 0 && res.hlines.length > 0) {
                const hlinePrices = res.hlines
                  .map((hl) => hl.price)
                  .filter((p): p is number => Number.isFinite(p));
                if (hlinePrices.length > 0) {
                  applyAutoscaleBounds(
                    hlineTarget,
                    Math.min(...hlinePrices),
                    Math.max(...hlinePrices)
                  );
                }
              }
              const styledFills = buildStyledPineFills(res.fills, res.bgcolors, ind.plotStyles);
              attachFills(hlineTarget, styledFills);
              lastFillsByIndRef.current.set(ind.id, {
                fills: res.fills,
                bgcolors: res.bgcolors,
              });
            }

            if (pIdx === 0) {
              const indShapes: OverlayShapeSeries[] = [];
              res.shapes.forEach((sh, si) => {
                const sc = ind.plotStyles?.[`shape_${si}`];
                if (sc?.visible === false) return;
                const overrideColor = sc?.color ? applyHexOpacity(sc.color, sc.opacity) : undefined;
                const item: OverlayShapeSeries = {
                  style: sh.style,
                  location: sc?.location ?? sh.location,
                  color: overrideColor ?? sh.color,
                  textColor: sh.textColor,
                  text: sh.text,
                  points: overrideColor
                    ? sh.points.map((pt) => ({ time: pt.time, color: overrideColor }))
                    : sh.points,
                };
                indShapes.push(item);
                overlayShapes.push(item);
              });
              const indTradeGroups: OverlayTradeGroup[] = [];
              if (
                res.isStrategy &&
                res.tradeMarkers.length > 0 &&
                ind.graphicObjects?.tradesOnChart !== false
              ) {
                const tg: OverlayTradeGroup = {
                  markers: res.tradeMarkers,
                  showSignalLabels: ind.graphicObjects?.signalLabels !== false,
                  showQuantity: ind.graphicObjects?.quantity === true,
                };
                indTradeGroups.push(tg);
                overlayTradeGroups.push(tg);
              }
              if (indShapes.length > 0 || indTradeGroups.length > 0) {
                lastOverlayByIndRef.current.set(ind.id, {
                  shapes: indShapes,
                  tradeGroups: indTradeGroups,
                });
              }
              if (
                res.lines.length > 0 ||
                res.labels.length > 0 ||
                res.boxes.length > 0 ||
                res.linefills.length > 0
              ) {
                lastDrawingsByIndRef.current.set(ind.id, {
                  lines: res.lines,
                  labels: res.labels,
                  boxes: res.boxes,
                  linefills: res.linefills,
                });
              }
              if (res.lines.length > 0) collectedPineLines.push(...res.lines);
              if (res.labels.length > 0) collectedPineLabels.push(...res.labels);
              if (res.boxes.length > 0) collectedPineBoxes.push(...res.boxes);
              if (res.linefills.length > 0) collectedPineLinefills.push(...res.linefills);
            } else {
              if (curLiveEntry && firstSeries) {
                curLiveEntry.subFirstSeries = firstSeries;
              }
              if (firstSeries && res.markers.length > 0) {
                const sorted = [...res.markers]
                  .sort((a, b) => a.time - b.time)
                  .map((m) => ({ ...m, time: m.time as Time }));
                subMarkersPluginsRef.current.set(ind.id, createSeriesMarkers(firstSeries, sorted));
              }
              paneFactors.push({ idx: pIdx, factor: 0.26 });
              subPaneMapping.push({ indicatorId: ind.id, paneIndex: pIdx });
            }

            if (ind.graphicObjects?.tables !== false && res.tables && res.tables.length > 0) {
              lastTablesByIndRef.current.set(ind.id, res.tables);
              for (const tbl of res.tables) {
                collectedTables.push({ indicatorId: ind.id, table: tbl });
              }
            }
          }

          if (valTracks.length > 0) indicatorValuesRef.current.set(ind.id, valTracks);
          indicatorSeriesRef.current.set(ind.id, created);
          if (curLiveEntry) liveIndicatorStateRef.current.set(ind.id, curLiveEntry);
        }

        // Apply collected overlay markers
        if (mainSeries) {
          mainMarkers.sort((a, b) => Number(a.time) - Number(b.time));
          lastMainMarkersSigRef.current = computeMainMarkersSignature(mainMarkers);
          if (mainMarkers.length > 0) {
            if (!markersPluginRef.current) {
              markersPluginRef.current = createSeriesMarkers(mainSeries, mainMarkers);
            } else {
              markersPluginRef.current.setMarkers(mainMarkers);
            }
          } else if (markersPluginRef.current) {
            markersPluginRef.current.setMarkers([]);
          }
        }

        // Attach TradingView-style shape & trade overlay primitive on pane 0
        if (mainSeries && (overlayShapes.length > 0 || overlayTradeGroups.length > 0)) {
          const overlayPrim = new StrategyOverlaysPrimitive({
            candlesByTime: candleByTimeRef.current,
            shapes: overlayShapes,
            tradeGroups: overlayTradeGroups,
            theme: useTradeStore.getState().theme,
          });
          try {
            mainSeries.attachPrimitive(overlayPrim);
            strategyOverlayRef.current = { series: mainSeries, primitive: overlayPrim };
          } catch {
            // ignore
          }
        }

        // Attach Pine Script drawings primitive (lines, labels, boxes, linefills) on pane 0
        if (
          mainSeries &&
          (collectedPineLines.length > 0 ||
            collectedPineLabels.length > 0 ||
            collectedPineBoxes.length > 0 ||
            collectedPineLinefills.length > 0)
        ) {
          const drawingsPrim = new PineDrawingsPrimitive({
            candles,
            lines: collectedPineLines,
            labels: collectedPineLabels,
            boxes: collectedPineBoxes,
            linefills: collectedPineLinefills,
          });
          try {
            mainSeries.attachPrimitive(drawingsPrim);
            pineDrawingsRef.current = { series: mainSeries, primitive: drawingsPrim };
          } catch {
            // ignore
          }
        }

        // Apply balanced TradingView-like pane proportions (or preserve user-resized ratios during live sync)
        const panes = chart.panes();
        if (panes.length > 1) {
          if (
            prevStretchFactors &&
            prevStretchFactors.length === panes.length &&
            prevStretchFactors.every((f) => Number.isFinite(f) && f > 0)
          ) {
            for (let i = 0; i < panes.length; i += 1) {
              try {
                panes[i].setStretchFactor(prevStretchFactors[i]);
              } catch {
                // ignore
              }
            }
          } else {
            const oscTotal = paneFactors.reduce((acc, f) => acc + f.factor, 0);
            panes[0].setStretchFactor(Math.max(0.4, 1 - Math.min(0.6, oscTotal * 0.55)));
            for (const pf of paneFactors) {
              panes[pf.idx]?.setStretchFactor(pf.factor);
            }
          }
        }
        const curPaneState = useTradeStore.getState().panes.find((p) => p.id === pane.id);
        const shouldMaximize = Boolean(curPaneState?.mainPaneMaximized) && panes.length > 1;
        isMainPaneMaximizedRef.current = shouldMaximize;
        setIsMainPaneMaximized(shouldMaximize);
        for (let i = 1; i < panes.length; i++) {
          try {
            panes[i]?.setVisible(!shouldMaximize);
          } catch {
            // ignore
          }
        }
        if (preserveLayout && !prevAuto && prevPriceRange) {
          try {
            applyPriceScaleState(chart, {
              logScale: paneLogScaleRef.current,
              percentScale: panePercentScaleRef.current,
              autoScale: false,
              invertScale: paneInvertScaleRef.current,
              priceRange: prevPriceRange,
            });
          } catch {
            // ignore
          }
        }
        setSubPaneInds((prev) =>
          prev.length === subPaneMapping.length &&
          prev.every(
            (item, idx) =>
              item.indicatorId === subPaneMapping[idx].indicatorId &&
              item.paneIndex === subPaneMapping[idx].paneIndex
          )
            ? prev
            : subPaneMapping
        );
        let nextTablesSig = '';
        for (let ti = 0; ti < collectedTables.length; ti += 1) {
          const entry = collectedTables[ti];
          const tbl = entry.table;
          nextTablesSig += `${entry.indicatorId}|${tbl.id}|${tbl.position}|${tbl.rows}x${tbl.columns};`;
          for (let ci = 0; ci < tbl.cells.length; ci += 1) {
            const cell = tbl.cells[ci];
            nextTablesSig += `${cell.row}:${cell.col}=${cell.text}|${cell.textColor ?? ''}|${cell.bgcolor ?? ''},`;
          }
        }
        if (pineTablesSigRef.current !== nextTablesSig) {
          pineTablesSigRef.current = nextTablesSig;
          pineTablesRef.current = collectedTables;
          pineTablesOverlayRef.current?.setTables(collectedTables);
        }
        let nextTrackSig = '';
        indicatorValuesRef.current.forEach((tracks, indId) => {
          nextTrackSig += `${indId}:`;
          for (let ti = 0; ti < tracks.length; ti += 1) {
            const tr = tracks[ti];
            nextTrackSig += `${tr.domKey}|${tr.sparse ? 1 : 0}|${tr.hasValueAtLastBar ? 1 : 0},`;
          }
          nextTrackSig += ';';
        });
        if (indicatorTrackSigRef.current !== nextTrackSig) {
          indicatorTrackSigRef.current = nextTrackSig;
          setIndicatorMetaVersion((v) => v + 1);
        }
        lastSyncStructSigRef.current = buildIndicatorsStructSig(indicators, paneIntervalRef.current);
        lastSyncCandlesSigRef.current = buildCandlesSig(candles);
        const curMtfForSig: Record<string, Candle[]> = {};
        const symUpperForSig = symbolRef.current.toUpperCase();
        for (const ind of indicators) {
          if (!ind.visible || ind.type !== 'PINE' || !ind.pineCode) continue;
          for (const tf of extractRequestedTimeframes(ind.pineCode, ind.pineInputs)) {
            if (curMtfForSig[tf]) continue;
            const cached = mtfCandlesRef.current.get(`${symUpperForSig}:${tf}`);
            if (cached && cached.length > 0) curMtfForSig[tf] = cached;
          }
        }
        lastSyncMtfSigRef.current = buildMtfCandlesSig(curMtfForSig);

        window.requestAnimationFrame(() => {
          measurePane0();
          if (hoveredCandleTimeRef.current === null || hoveredCandleTimeRef.current === lastBarTime) {
            paintOhlcDom(lastCandleRef.current);
          }
          if (shouldMaximize) {
            window.requestAnimationFrame(measurePane0);
          }
        });
      },
      [measurePane0, paintOhlcDom, pane.id, resolveLastBarConfirmed]
    );

    // Patch existing indicator series & primitives in-place (zero add/remove series, zero reflow)
    const patchIndicatorsLive = useCallback(
      (
        _chart: IChartApi,
        candles: Candle[],
        indicators: IndicatorConfig[],
        precomputedPine: Map<string, PineExecutionResult>,
        opts?: { skipPine?: boolean }
      ): boolean => {
        const skipPine = Boolean(opts?.skipPine);
        if (candles.length === 0 || !mainSeriesRef.current) return false;
        const lastBarConfirmed = resolveLastBarConfirmed(
          candles,
          paneIntervalRef.current,
          activeExchangeRef.current
        );
        const lastBarTime = candles[candles.length - 1]?.time;
        const candleIndexByTime = candleIndexByTimeRef.current;
        if (candleIndexByTime.size !== candles.length) {
          candleIndexByTime.clear();
          for (let ci = 0; ci < candles.length; ci += 1) {
            candleIndexByTime.set(candles[ci].time, ci);
          }
        }

        interface SlotPatchPlan {
          slot: LiveSeriesSlot;
          slotKey: string;
          rawPts: LinePoint[];
          indId: string;
          indOffset?: number;
          colorOverride?: string;
        }
        interface IndicatorPatchPlan {
          entry: LiveIndicatorEntry;
          slotPlans: SlotPatchPlan[];
          fills: IndicatorPrimitiveFill[];
          rawFills?: { indId: string; fills: PineFillOutput[]; bgcolors: PineBgColorOutput[] };
        }
        interface StatusTrackPatchPlan {
          indId: string;
          slotKey: string;
          rawPts: LinePoint[];
          sparse: boolean;
        }

        const plans: IndicatorPatchPlan[] = [];
        const statusTrackPlans: StatusTrackPatchPlan[] = [];
        const mainMarkers: SeriesMarker<Time>[] = [];
        const overlayShapes: OverlayShapeSeries[] = [];
        const overlayTradeGroups: OverlayTradeGroup[] = [];
        const collectedPineLines: PineLineOutput[] = [];
        const collectedPineLabels: PineLabelOutput[] = [];
        const collectedPineBoxes: PineBoxOutput[] = [];
        const collectedPineLinefills: PineLineFillOutput[] = [];
        const collectedTables: { indicatorId: string; table: PineTableOutput }[] = [];
        const subMarkerUpdates: {
          indId: string;
          series?: ISeriesApi<SeriesType>;
          markers: SeriesMarker<Time>[];
        }[] = [];
        let matchedIndCount = 0;
        let expectedIndCount = 0;
        liveIndicatorStateRef.current.forEach((e) => {
          if (skipPine && (e.indType === 'PINE' || e.indType === 'VOL_24H')) return;
          expectedIndCount += 1;
        });

        for (const ind of indicators) {
          if (
            !ind.visible ||
            ind.type === 'VOLUME' ||
            !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
          ) {
            continue;
          }
          if (skipPine && (ind.type === 'PINE' || ind.type === 'VOL_24H')) {
            continue;
          }
          const entry = liveIndicatorStateRef.current.get(ind.id);
          if (!entry || entry.indType !== ind.type) return false;
          matchedIndCount += 1;

          const srcCandles = applyIndicatorSource(candles, ind.source);
          const slotPlans: SlotPatchPlan[] = [];
          const fills: IndicatorPrimitiveFill[] = [];
          let rawFills: IndicatorPatchPlan['rawFills'];
          const expectedSlotKeys = new Set<string>();

          const queueSlot = (
            slotKey: string,
            rawPts: LinePoint[],
            colorOverride?: string
          ): boolean => {
            const sc = ind.plotStyles?.[slotKey];
            if (sc?.visible === false) return true;
            const pts = ind.offset ? applyLineOffset(rawPts, ind.offset, candles) : rawPts;
            if (pts.length === 0) return true;
            const slot = entry.slots.get(slotKey);
            if (!slot) return false;
            expectedSlotKeys.add(slotKey);
            slotPlans.push({
              slot,
              slotKey,
              rawPts: pts,
              indId: ind.id,
              indOffset: ind.offset,
              colorOverride,
            });
            return true;
          };

          const queueHistSlot = (
            slotKey: string,
            pts: { time: number; value: number; color: string }[]
          ): boolean => {
            const sc = ind.plotStyles?.[slotKey];
            if (sc?.visible === false) return true;
            const slot = entry.slots.get(slotKey);
            if (!slot) return false;
            const overrideColor = sc?.color ? applyHexOpacity(sc.color, sc.opacity) : undefined;
            expectedSlotKeys.add(slotKey);
            slotPlans.push({
              slot,
              slotKey,
              rawPts: pts,
              indId: ind.id,
              colorOverride: overrideColor,
            });
            return true;
          };

          const queueSmoothing = (basePts: LinePoint[]): boolean => {
            if (
              !supportsIndicatorSmoothing(ind.type) ||
              !ind.smoothing ||
              ind.smoothing.type === 'None'
            ) {
              return true;
            }
            const sm = calculateSmoothingOnPoints(basePts, ind.smoothing);
            if (!queueSlot('smoothingMA', sm.ma)) return false;
            if (sm.bbUpper && sm.bbLower) {
              if (!queueSlot('smoothBBUpper', sm.bbUpper)) return false;
              if (!queueSlot('smoothBBLower', sm.bbLower)) return false;
              fills.push({
                kind: 'plot',
                data1: sm.bbUpper,
                data2: sm.bbLower,
                color: 'rgba(8, 153, 129, 0.10)',
              });
            }
            return true;
          };

          if (
            ind.type === 'SMA' ||
            ind.type === 'EMA' ||
            ind.type === 'WMA' ||
            ind.type === 'HMA' ||
            ind.type === 'ALMA' ||
            ind.type === 'DEMA' ||
            ind.type === 'TEMA' ||
            ind.type === 'VWMA' ||
            ind.type === 'VWAP'
          ) {
            const pts =
              ind.type === 'SMA'
                ? calculateSMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'EMA'
                ? calculateEMA(srcCandles, ind.params.period ?? 21)
                : ind.type === 'WMA'
                ? calculateWMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'HMA'
                ? calculateHMA(srcCandles, ind.params.period ?? 16)
                : ind.type === 'ALMA'
                ? calculateALMA(
                    srcCandles,
                    ind.params.period ?? 9,
                    ind.params.offset ?? 0.85,
                    ind.params.sigma ?? 6
                  )
                : ind.type === 'DEMA'
                ? calculateDEMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'TEMA'
                ? calculateTEMA(srcCandles, ind.params.period ?? 20)
                : ind.type === 'VWMA'
                ? calculateVWMA(srcCandles, ind.params.period ?? 20)
                : calculateVWAP(srcCandles);
            if (!queueSlot('main', pts) || !queueSmoothing(pts)) return false;
          } else if (ind.type === 'BB') {
            const bb = calculateBollingerBands(
              srcCandles,
              ind.params.period ?? 20,
              ind.params.stdDev ?? 2
            );
            if (
              !queueSlot('upper', bb.upper) ||
              !queueSlot('middle', bb.middle) ||
              !queueSlot('lower', bb.lower)
            ) {
              return false;
            }
            if (entry.slots.size > 0) {
              fills.push({
                kind: 'plot',
                data1: bb.upper,
                data2: bb.lower,
                color: 'rgba(41, 98, 255, 0.08)',
              });
            }
          } else if (ind.type === 'KC') {
            const kc = calculateKeltnerChannels(
              srcCandles,
              ind.params.period ?? 20,
              ind.params.mult ?? 2,
              ind.params.atrPeriod ?? 10
            );
            if (
              !queueSlot('upper', kc.upper) ||
              !queueSlot('middle', kc.middle) ||
              !queueSlot('lower', kc.lower)
            ) {
              return false;
            }
            if (entry.slots.size > 0) {
              fills.push({
                kind: 'plot',
                data1: kc.upper,
                data2: kc.lower,
                color: 'rgba(33, 150, 243, 0.08)',
              });
            }
          } else if (ind.type === 'DC') {
            const dc = calculateDonchianChannels(candles, ind.params.period ?? 20);
            if (
              !queueSlot('upper', dc.upper) ||
              !queueSlot('middle', dc.middle) ||
              !queueSlot('lower', dc.lower)
            ) {
              return false;
            }
            if (entry.slots.size > 0) {
              fills.push({
                kind: 'plot',
                data1: dc.upper,
                data2: dc.lower,
                color: 'rgba(8, 153, 129, 0.06)',
              });
            }
          } else if (ind.type === 'ENV') {
            const env = calculateEnvelopes(
              srcCandles,
              ind.params.period ?? 20,
              ind.params.percent ?? 2.5
            );
            if (
              !queueSlot('upper', env.upper) ||
              !queueSlot('middle', env.middle) ||
              !queueSlot('lower', env.lower)
            ) {
              return false;
            }
            if (entry.slots.size > 0) {
              fills.push({
                kind: 'plot',
                data1: env.upper,
                data2: env.lower,
                color: 'rgba(41, 98, 255, 0.06)',
              });
            }
          } else if (ind.type === 'ICHIMOKU') {
            const ich = calculateIchimoku(
              candles,
              ind.params.conv ?? 9,
              ind.params.base ?? 26,
              ind.params.spanB ?? 52,
              ind.params.displacement ?? 26
            );
            if (
              !queueSlot('tenkan', ich.tenkan) ||
              !queueSlot('kijun', ich.kijun) ||
              !queueSlot('spanA', ich.spanA) ||
              !queueSlot('spanB', ich.spanB) ||
              !queueSlot('chikou', ich.chikou)
            ) {
              return false;
            }
            if (entry.fillPrimitive) {
              fills.push({
                kind: 'plot',
                data1: ich.spanA,
                data2: ich.spanB,
                color: 'rgba(8, 153, 129, 0.10)',
              });
            }
          } else if (ind.type === 'VRVP') {
            if (!entry.vrvpLines) return false;
            const lv = calculateVisibleVolumeProfileLevels(candles, ind.params.rows ?? 24);
            if (lv) {
              entry.vrvpLines.poc.applyOptions({ price: lv.poc });
              entry.vrvpLines.vah.applyOptions({ price: lv.vah });
              entry.vrvpLines.val.applyOptions({ price: lv.val });
            }
          } else if (ind.type === 'PSAR') {
            const pts = calculateParabolicSAR(
              candles,
              ind.params.start ?? 0.02,
              ind.params.increment ?? 0.02,
              ind.params.max ?? 0.2
            );
            if (!queueSlot('main', pts)) return false;
          } else if (ind.type === 'SUPERTREND') {
            const st = calculateSuperTrend(
              candles,
              ind.params.atrPeriod ?? 10,
              ind.params.mult ?? 3
            );
            if (!queueSlot('main', st.line)) return false;
          } else if (ind.type === 'PIVOTS') {
            const pv = calculatePivotPoints(candles);
            if (
              !queueSlot('p', pv.p) ||
              !queueSlot('r1', pv.r1) ||
              !queueSlot('r2', pv.r2) ||
              !queueSlot('s1', pv.s1) ||
              !queueSlot('s2', pv.s2)
            ) {
              return false;
            }
          } else if (ind.type === 'ATH_ATL') {
            const hl = calculateRollingHighLow(candles, ind.params.period ?? 50);
            if (
              !queueSlot('high', hl.high) ||
              !queueSlot('mid', hl.mid) ||
              !queueSlot('low', hl.low)
            ) {
              return false;
            }
          } else if (ind.type === 'LINREG') {
            const lr = calculateLinearRegression(
              srcCandles,
              ind.params.period ?? 50,
              ind.params.mult ?? 2
            );
            if (
              !queueSlot('middle', lr.middle) ||
              !queueSlot('upper', lr.upper) ||
              !queueSlot('lower', lr.lower)
            ) {
              return false;
            }
            if (entry.slots.size > 0) {
              fills.push({
                kind: 'plot',
                data1: lr.upper,
                data2: lr.lower,
                color: 'rgba(41, 98, 255, 0.06)',
              });
            }
          } else if (ind.type === 'VOL_24H') {
            const res = precomputedPine.get(ind.id);
            if (!res || !res.ok) return false;
            for (let pi = 0; pi < res.plots.length; pi += 1) {
              const pl = res.plots[pi];
              if (pl.data.length === 0) continue;
              const slotKey = `plot_${pi}`;
              if (pl.statusLineOnly) {
                const sc = ind.plotStyles?.[slotKey];
                if (sc?.visible === false) continue;
                const pts = ind.offset ? applyLineOffset(pl.data, ind.offset, candles) : pl.data;
                if (pts.length === 0) continue;
                const domKey = `${ind.id}:${slotKey}`;
                const hasTrack = Boolean(
                  indicatorValuesRef.current.get(ind.id)?.some((t) => t.domKey === domKey)
                );
                if (!hasTrack) return false;
                statusTrackPlans.push({
                  indId: ind.id,
                  slotKey,
                  rawPts: pts,
                  sparse: Boolean(pl.lineBreak),
                });
                continue;
              }
              if (!queueSlot(slotKey, pl.data)) return false;
            }
          } else if (ind.type === 'RSI') {
            const pts = calculateRSI(srcCandles, ind.params.period ?? 14);
            if (!queueSlot('main', pts) || !queueSmoothing(pts)) return false;
            if (entry.slots.has('main')) {
              const midPts = pts.map((p) => ({ time: p.time, value: 50 }));
              fills.push(
                { kind: 'hline', price1: 70, price2: 30, color: 'rgba(126, 87, 194, 0.10)' },
                {
                  kind: 'gradient',
                  data1: pts,
                  data2: midPts,
                  topValue: 100,
                  bottomValue: 70,
                  topColor: 'rgba(8, 153, 129, 0.65)',
                  bottomColor: 'rgba(8, 153, 129, 0.00)',
                },
                {
                  kind: 'gradient',
                  data1: pts,
                  data2: midPts,
                  topValue: 30,
                  bottomValue: 0,
                  topColor: 'rgba(242, 54, 69, 0.00)',
                  bottomColor: 'rgba(242, 54, 69, 0.65)',
                }
              );
            }
          } else if (ind.type === 'MACD') {
            const macdData = calculateMACD(
              srcCandles,
              ind.params.fast ?? 12,
              ind.params.slow ?? 26,
              ind.params.signal ?? 9
            );
            if (
              !queueHistSlot('histogram', macdData.histogram) ||
              !queueSlot('macd', macdData.macd) ||
              !queueSlot('signal', macdData.signal)
            ) {
              return false;
            }
          } else if (ind.type === 'STOCH' || ind.type === 'STOCH_RSI') {
            const st =
              ind.type === 'STOCH'
                ? calculateStochastic(
                    candles,
                    ind.params.kPeriod ?? 14,
                    ind.params.smoothK ?? 1,
                    ind.params.dPeriod ?? 3
                  )
                : calculateStochRSI(
                    candles,
                    ind.params.rsiPeriod ?? 14,
                    ind.params.stochPeriod ?? 14,
                    ind.params.kSmooth ?? 3,
                    ind.params.dSmooth ?? 3
                  );
            if (!queueSlot('k', st.k) || !queueSlot('d', st.d)) return false;
            if (entry.slots.has('k')) {
              fills.push({ kind: 'hline', price1: 80, price2: 20, color: 'rgba(41, 98, 255, 0.08)' });
            }
          } else if (ind.type === 'ATR') {
            if (!queueSlot('main', calculateATR(candles, ind.params.period ?? 14))) return false;
          } else if (ind.type === 'ADX') {
            const adx = calculateADX(candles, ind.params.period ?? 14);
            if (
              !queueSlot('adx', adx.adx) ||
              !queueSlot('plusDI', adx.plusDI) ||
              !queueSlot('minusDI', adx.minusDI)
            ) {
              return false;
            }
          } else if (ind.type === 'CCI') {
            if (!queueSlot('main', calculateCCI(candles, ind.params.period ?? 20))) return false;
            if (entry.slots.has('main')) {
              fills.push({ kind: 'hline', price1: 100, price2: -100, color: 'rgba(41, 98, 255, 0.08)' });
            }
          } else if (ind.type === 'MFI') {
            if (!queueSlot('main', calculateMFI(candles, ind.params.period ?? 14))) return false;
            if (entry.slots.has('main')) {
              fills.push({ kind: 'hline', price1: 80, price2: 20, color: 'rgba(126, 87, 194, 0.09)' });
            }
          } else if (ind.type === 'OBV' || ind.type === 'ADL') {
            const pts = ind.type === 'OBV' ? calculateOBV(candles) : calculateADL(candles);
            if (!queueSlot('main', pts)) return false;
          } else if (ind.type === 'CMF' || ind.type === 'AO') {
            const pts =
              ind.type === 'CMF'
                ? calculateCMF(candles, ind.params.period ?? 20)
                : calculateAwesomeOscillator(candles);
            if (!queueHistSlot('main', pts)) return false;
          } else if (ind.type === 'WILLR') {
            if (!queueSlot('main', calculateWilliamsR(candles, ind.params.period ?? 14))) {
              return false;
            }
            if (entry.slots.has('main')) {
              fills.push({ kind: 'hline', price1: -20, price2: -80, color: 'rgba(41, 98, 255, 0.08)' });
            }
          } else if (ind.type === 'ROC' || ind.type === 'MOM') {
            const pts =
              ind.type === 'ROC'
                ? calculateROC(srcCandles, ind.params.period ?? 9)
                : calculateMomentum(srcCandles, ind.params.period ?? 10);
            if (!queueSlot('main', pts)) return false;
          } else if (ind.type === 'TSI') {
            const tsi = calculateTSI(
              srcCandles,
              ind.params.long ?? 25,
              ind.params.short ?? 13,
              ind.params.signal ?? 13
            );
            if (!queueSlot('tsi', tsi.tsi) || !queueSlot('signal', tsi.signal)) return false;
          } else if (ind.type === 'BB_PCT_B' || ind.type === 'BBW') {
            const pts =
              ind.type === 'BB_PCT_B'
                ? calculateBollingerPctB(
                    srcCandles,
                    ind.params.period ?? 20,
                    ind.params.stdDev ?? 2
                  )
                : calculateBollingerWidth(
                    srcCandles,
                    ind.params.period ?? 20,
                    ind.params.stdDev ?? 2
                  );
            if (!queueSlot('main', pts)) return false;
          } else if (
            ind.type === 'STRAT_MA_CROSS' ||
            ind.type === 'STRAT_RSI' ||
            ind.type === 'STRAT_SUPERTREND' ||
            ind.type === 'STRAT_BB'
          ) {
            const out =
              ind.type === 'STRAT_MA_CROSS'
                ? calculateStrategyMACross(candles, ind.params.fast ?? 9, ind.params.slow ?? 21)
                : ind.type === 'STRAT_RSI'
                ? calculateStrategyRSI(
                    candles,
                    ind.params.period ?? 14,
                    ind.params.oversold ?? 30,
                    ind.params.overbought ?? 70
                  )
                : ind.type === 'STRAT_SUPERTREND'
                ? calculateStrategySuperTrend(
                    candles,
                    ind.params.atrPeriod ?? 10,
                    ind.params.mult ?? 3
                  )
                : calculateStrategyBB(candles, ind.params.period ?? 20, ind.params.stdDev ?? 2);
            if (out.lines) {
              for (let li = 0; li < out.lines.length; li += 1) {
                if (!queueSlot(li === 0 ? 'main' : `line_${li}`, out.lines[li].data)) return false;
              }
            }
            if (ind.graphicObjects?.tradesOnChart !== false) {
              const showLabels = ind.graphicObjects?.signalLabels !== false;
              const testBounds = resolveStrategyTestingBounds(
                useTradeStore.getState().strategyTestingPeriod,
                candles
              );
              for (const m of out.markers) {
                if (testBounds.fromTime !== undefined && m.time < testBounds.fromTime) continue;
                if (testBounds.toTime !== undefined && m.time > testBounds.toTime) continue;
                if (!lastBarConfirmed && lastBarTime !== undefined && m.time === lastBarTime) continue;
                mainMarkers.push({
                  ...m,
                  text: showLabels ? m.text : undefined,
                  time: m.time as Time,
                });
              }
            }
          } else if (
            ind.type === 'PAT_ALL' ||
            ind.type === 'PAT_ENGULFING' ||
            ind.type === 'PAT_DOJI' ||
            ind.type === 'PAT_HAMMER' ||
            ind.type === 'PAT_STAR'
          ) {
            const mode =
              ind.type === 'PAT_ENGULFING'
                ? 'engulfing'
                : ind.type === 'PAT_DOJI'
                ? 'doji'
                : ind.type === 'PAT_HAMMER'
                ? 'hammer'
                : ind.type === 'PAT_STAR'
                ? 'star'
                : 'all';
            for (const m of detectCandlestickPatterns(candles, mode)) {
              mainMarkers.push({ ...m, time: m.time as Time });
            }
          } else if (ind.type === 'PINE' && ind.pineCode) {
            const res = precomputedPine.get(ind.id);
            if (!res || !res.ok) return false;
            const expectedPaneZero = res.overlay;
            if ((entry.paneIndex === 0) !== expectedPaneZero) return false;
            if (res.hlines.length !== entry.hlinesCount) return false;
            if (!expectedPaneZero) {
              const sorted = res.markers.length > 0
                ? [...res.markers]
                    .sort((a, b) => a.time - b.time)
                    .map((m) => ({ ...m, time: m.time as Time }))
                : [];
              subMarkerUpdates.push({
                indId: ind.id,
                series: entry.subFirstSeries,
                markers: sorted,
              });
            }

            for (let pi = 0; pi < res.plots.length; pi += 1) {
              const pl = res.plots[pi];
              if (pl.data.length === 0) continue;
              const slotKey = `plot_${pi}`;
              if (pl.statusLineOnly) {
                const sc = ind.plotStyles?.[slotKey];
                if (sc?.visible === false) continue;
                const pts = ind.offset ? applyLineOffset(pl.data, ind.offset, candles) : pl.data;
                if (pts.length === 0) continue;
                const domKey = `${ind.id}:${slotKey}`;
                const hasTrack = Boolean(
                  indicatorValuesRef.current.get(ind.id)?.some((t) => t.domKey === domKey)
                );
                if (!hasTrack) return false;
                statusTrackPlans.push({
                  indId: ind.id,
                  slotKey,
                  rawPts: pts,
                  sparse: Boolean(pl.lineBreak),
                });
                continue;
              }
              if (!queueSlot(slotKey, pl.data)) return false;
            }

            const hasHlineTarget = expectedPaneZero ? Boolean(mainSeriesRef.current) : entry.slots.size > 0;
            if (hasHlineTarget) {
              fills.push(...buildStyledPineFills(res.fills, res.bgcolors, ind.plotStyles));
              rawFills = { indId: ind.id, fills: res.fills, bgcolors: res.bgcolors };
            }

            if (expectedPaneZero) {
              res.shapes.forEach((sh, si) => {
                const sc = ind.plotStyles?.[`shape_${si}`];
                if (sc?.visible === false) return;
                const overrideColor = sc?.color ? applyHexOpacity(sc.color, sc.opacity) : undefined;
                overlayShapes.push({
                  style: sh.style,
                  location: sc?.location ?? sh.location,
                  color: overrideColor ?? sh.color,
                  textColor: sh.textColor,
                  text: sh.text,
                  points: overrideColor
                    ? sh.points.map((pt) => ({ time: pt.time, color: overrideColor }))
                    : sh.points,
                });
              });
              if (
                res.isStrategy &&
                res.tradeMarkers.length > 0 &&
                ind.graphicObjects?.tradesOnChart !== false
              ) {
                overlayTradeGroups.push({
                  markers: res.tradeMarkers,
                  showSignalLabels: ind.graphicObjects?.signalLabels !== false,
                  showQuantity: ind.graphicObjects?.quantity === true,
                });
              }
              if (res.lines.length > 0) collectedPineLines.push(...res.lines);
              if (res.labels.length > 0) collectedPineLabels.push(...res.labels);
              if (res.boxes.length > 0) collectedPineBoxes.push(...res.boxes);
              if (res.linefills.length > 0) collectedPineLinefills.push(...res.linefills);
            }

            if (ind.graphicObjects?.tables !== false && res.tables && res.tables.length > 0) {
              for (const tbl of res.tables) {
                collectedTables.push({ indicatorId: ind.id, table: tbl });
              }
            }
          } else {
            return false;
          }

          if (expectedSlotKeys.size !== entry.slots.size) return false;
          for (const k of expectedSlotKeys) {
            if (!entry.slots.has(k)) return false;
          }
          if (fills.length > 0 && !entry.fillPrimitive) return false;

          plans.push({ entry, slotPlans, fills, rawFills });
        }

        if (matchedIndCount !== expectedIndCount) return false;
        const needOverlay = overlayShapes.length > 0 || overlayTradeGroups.length > 0;
        if (!skipPine && Boolean(strategyOverlayRef.current) !== needOverlay) return false;
        const needDrawings =
          collectedPineLines.length > 0 ||
          collectedPineLabels.length > 0 ||
          collectedPineBoxes.length > 0 ||
          collectedPineLinefills.length > 0;
        if (!skipPine && Boolean(pineDrawingsRef.current) !== needDrawings) return false;

        // Phase 2: All structural invariants verified — mutate in-place
        for (const plan of plans) {
          for (const sp of plan.slotPlans) {
            const { slot, slotKey, rawPts, indId, colorOverride } = sp;
            const domKey = `${indId}:${slotKey}`;
            const tracks = indicatorValuesRef.current.get(indId);
            const track = tracks?.find((t) => t.domKey === domKey);

            if (slot.plotType === 'histogram' || slot.plotType === 'columns') {
              const clean: { time: Time; value: number; color: string }[] = [];
              let lastT = -Infinity;
              for (const p of rawPts) {
                if (!Number.isFinite(p.time) || !Number.isFinite(p.value) || p.time <= lastT) continue;
                lastT = p.time;
                clean.push({
                  time: p.time as Time,
                  value: p.value,
                  color: colorOverride ?? p.color ?? slot.color,
                });
              }
              const len = clean.length;
              const newLastTime = len > 0 ? Number(clean[len - 1].time) : 0;
              try {
                if (len === slot.lastLen && len > 0 && newLastTime === slot.lastTime) {
                  slot.series.update(clean[len - 1] as never);
                } else if (
                  len === slot.lastLen + 1 &&
                  slot.lastLen > 0 &&
                  Number(clean[len - 2].time) === slot.lastTime
                ) {
                  slot.series.update(clean[len - 2] as never);
                  slot.series.update(clean[len - 1] as never);
                } else {
                  slot.series.setData(clean as never);
                }
              } catch {
                slot.series.setData(clean as never);
              }
              slot.lastLen = len;
              slot.lastTime = newLastTime;
              if (track && len > 0) {
                const start = Math.max(0, len - 2);
                for (let k = start; k < len; k += 1) {
                  track.byTime.set(Number(clean[k].time), clean[k].value);
                }
                track.lastValue = clean[len - 1].value;
              }
            } else if (slot.plotType === 'area') {
              const clean = sanitizeLineData(rawPts).map(({ time, value }) => ({ time, value }));
              const len = clean.length;
              const newLastTime = len > 0 ? Number(clean[len - 1].time) : 0;
              try {
                if (len === slot.lastLen && len > 0 && newLastTime === slot.lastTime) {
                  slot.series.update(clean[len - 1] as never);
                } else if (
                  len === slot.lastLen + 1 &&
                  slot.lastLen > 0 &&
                  Number(clean[len - 2].time) === slot.lastTime
                ) {
                  slot.series.update(clean[len - 2] as never);
                  slot.series.update(clean[len - 1] as never);
                } else {
                  slot.series.setData(clean as never);
                }
              } catch {
                slot.series.setData(clean as never);
              }
              slot.lastLen = len;
              slot.lastTime = newLastTime;
              if (track && len > 0) {
                const start = Math.max(0, len - 2);
                for (let k = start; k < len; k += 1) {
                  track.byTime.set(Number(clean[k].time), clean[k].value);
                }
                track.lastValue = clean[len - 1].value;
              }
            } else {
              const clean = sanitizeLineData(rawPts);
              const len = clean.length;
              const newLastTime = len > 0 ? Number(clean[len - 1].time) : 0;
              if (slot.lineBreak) {
                const hasValAtLast = lastBarTime !== undefined && len > 0 && newLastTime === lastBarTime;
                try {
                  if (len === slot.lastLen && len > 0 && newLastTime === slot.lastTime) {
                    slot.series.update(clean[len - 1] as never);
                  } else if (
                    len === slot.lastLen + 1 &&
                    slot.lastLen > 0 &&
                    Number(clean[len - 2].time) === slot.lastTime
                  ) {
                    slot.series.update(clean[len - 2] as never);
                    slot.series.update(clean[len - 1] as never);
                  } else {
                    slot.series.setData(clean as never);
                  }
                } catch {
                  slot.series.setData(clean as never);
                }
                if (hasValAtLast !== slot.hasValueAtLastBar) {
                  slot.hasValueAtLastBar = hasValAtLast;
                  try {
                    slot.series.applyOptions({ lastValueVisible: slot.lvv && hasValAtLast });
                  } catch {
                    // ignore
                  }
                }
                slot.lineBreakPrimitive?.updateSegments(
                  buildLineBreakSegments(clean, candleIndexByTime)
                );
                slot.lastLen = len;
                slot.lastTime = newLastTime;
                if (track) {
                  if (!hasValAtLast && lastBarTime !== undefined) {
                    track.byTime.delete(lastBarTime);
                  }
                  if (len > 0) {
                    const start = Math.max(0, len - 2);
                    for (let k = start; k < len; k += 1) {
                      track.byTime.set(Number(clean[k].time), clean[k].value);
                    }
                    track.lastValue = clean[len - 1].value;
                  }
                  track.hasValueAtLastBar = hasValAtLast;
                }
              } else {
                try {
                  if (len === slot.lastLen && len > 0 && newLastTime === slot.lastTime) {
                    slot.series.update(clean[len - 1] as never);
                  } else if (
                    len === slot.lastLen + 1 &&
                    slot.lastLen > 0 &&
                    Number(clean[len - 2].time) === slot.lastTime
                  ) {
                    slot.series.update(clean[len - 2] as never);
                    slot.series.update(clean[len - 1] as never);
                  } else {
                    slot.series.setData(clean as never);
                  }
                } catch {
                  slot.series.setData(clean as never);
                }
                slot.lastLen = len;
                slot.lastTime = newLastTime;
                if (track && len > 0) {
                  const start = Math.max(0, len - 2);
                  for (let k = start; k < len; k += 1) {
                    track.byTime.set(Number(clean[k].time), clean[k].value);
                  }
                  track.lastValue = clean[len - 1].value;
                }
              }
            }
          }
          if (plan.rawFills) {
            lastFillsByIndRef.current.set(plan.rawFills.indId, {
              fills: plan.rawFills.fills,
              bgcolors: plan.rawFills.bgcolors,
            });
          }
          if (plan.entry.fillPrimitive) {
            plan.entry.fillPrimitive.updateFills(plan.fills);
          }
        }

        for (const stp of statusTrackPlans) {
          const domKey = `${stp.indId}:${stp.slotKey}`;
          const track = indicatorValuesRef.current.get(stp.indId)?.find((t) => t.domKey === domKey);
          if (!track || stp.rawPts.length === 0) continue;
          const len = stp.rawPts.length;
          const newLastTime = stp.rawPts[len - 1].time;
          const hasValAtLast =
            !stp.sparse || (lastBarTime !== undefined && newLastTime === lastBarTime);
          if (stp.sparse && !hasValAtLast && lastBarTime !== undefined) {
            track.byTime.delete(lastBarTime);
          }
          const start = Math.max(0, len - 2);
          for (let k = start; k < len; k += 1) {
            const p = stp.rawPts[k];
            if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
              track.byTime.set(p.time, p.value);
            }
          }
          const lastVal = stp.rawPts[len - 1].value;
          if (Number.isFinite(lastVal)) track.lastValue = lastVal;
          track.hasValueAtLastBar = hasValAtLast;
        }

        if (!skipPine && needOverlay && strategyOverlayRef.current) {
          strategyOverlayRef.current.primitive.updateData({
            candlesByTime: candleByTimeRef.current,
            shapes: overlayShapes,
            tradeGroups: overlayTradeGroups,
            theme: useTradeStore.getState().theme,
          });
        }
        if (!skipPine && needDrawings && pineDrawingsRef.current) {
          pineDrawingsRef.current.primitive.updateData({
            candles,
            lines: collectedPineLines,
            labels: collectedPineLabels,
            boxes: collectedPineBoxes,
            linefills: collectedPineLinefills,
          });
        }

        if (!skipPine) {
          for (let smi = 0; smi < subMarkerUpdates.length; smi += 1) {
            const smu = subMarkerUpdates[smi];
            const existingMp = subMarkersPluginsRef.current.get(smu.indId);
            if (existingMp) {
              existingMp.setMarkers(smu.markers);
            } else if (smu.markers.length > 0 && smu.series) {
              subMarkersPluginsRef.current.set(
                smu.indId,
                createSeriesMarkers(smu.series, smu.markers)
              );
            }
          }
        }

        mainMarkers.sort((a, b) => Number(a.time) - Number(b.time));
        const nextMarkersSig = computeMainMarkersSignature(mainMarkers);
        if (nextMarkersSig !== lastMainMarkersSigRef.current) {
          lastMainMarkersSigRef.current = nextMarkersSig;
          if (mainMarkers.length > 0) {
            if (!markersPluginRef.current) {
              markersPluginRef.current = createSeriesMarkers(mainSeriesRef.current, mainMarkers);
            } else {
              markersPluginRef.current.setMarkers(mainMarkers);
            }
          } else if (markersPluginRef.current) {
            markersPluginRef.current.setMarkers([]);
          }
        }

        if (!skipPine) {
          let nextTablesSig = '';
          for (let ti = 0; ti < collectedTables.length; ti += 1) {
            const entry = collectedTables[ti];
            const tbl = entry.table;
            nextTablesSig += `${entry.indicatorId}|${tbl.id}|${tbl.position}|${tbl.rows}x${tbl.columns};`;
            for (let ci = 0; ci < tbl.cells.length; ci += 1) {
              const cell = tbl.cells[ci];
              nextTablesSig += `${cell.row}:${cell.col}=${cell.text}|${cell.textColor ?? ''}|${cell.bgcolor ?? ''},`;
            }
          }
          if (pineTablesSigRef.current !== nextTablesSig) {
            pineTablesSigRef.current = nextTablesSig;
            pineTablesRef.current = collectedTables;
            pineTablesOverlayRef.current?.setTables(collectedTables);
          }
        }

        let nextTrackSig = '';
        indicatorValuesRef.current.forEach((tracks, indId) => {
          nextTrackSig += `${indId}:`;
          for (let ti = 0; ti < tracks.length; ti += 1) {
            const tr = tracks[ti];
            nextTrackSig += `${tr.domKey}|${tr.sparse ? 1 : 0}|${tr.hasValueAtLastBar ? 1 : 0},`;
          }
          nextTrackSig += ';';
        });
        if (indicatorTrackSigRef.current !== nextTrackSig) {
          indicatorTrackSigRef.current = nextTrackSig;
          setIndicatorMetaVersion((v) => v + 1);
        }

        if (hoveredCandleTimeRef.current === null || hoveredCandleTimeRef.current === lastBarTime) {
          paintOhlcDom(lastCandleRef.current);
        }
        return true;
      },
      [paintOhlcDom, resolveLastBarConfirmed]
    );

    // O(1) delta patch path for live ticks on Pine-only panes (zero full-array rebuilds)
    const patchPineDeltasLive = useCallback(
      (
        candles: Candle[],
        indicators: IndicatorConfig[],
        deltas: Map<string, PineDeltaResult>
      ): boolean => {
        if (candles.length === 0 || !mainSeriesRef.current) return false;
        const lastBarTime = candles[candles.length - 1]?.time;
        const candleIndexByTime = candleIndexByTimeRef.current;
        if (candleIndexByTime.size !== candles.length) {
          candleIndexByTime.clear();
          for (let ci = 0; ci < candles.length; ci += 1) {
            candleIndexByTime.set(candles[ci].time, ci);
          }
        }

        // Phase 1: Validate structural invariants before mutating anything
        let matchedCount = 0;
        let overlayDirty = false;
        let drawingsDirty = false;
        let tablesDirty = false;
        const nextOverlayByInd = new Map<
          string,
          { shapes: OverlayShapeSeries[]; tradeGroups: OverlayTradeGroup[] }
        >();
        const nextDrawingsByInd = new Map<
          string,
          {
            lines: PineLineOutput[];
            labels: PineLabelOutput[];
            boxes: PineBoxOutput[];
            linefills: PineLineFillOutput[];
          }
        >();
        const nextTablesByInd = new Map<string, PineTableOutput[]>();
        const subMarkerUpdates: {
          indId: string;
          series?: ISeriesApi<SeriesType>;
          markers: SeriesMarker<Time>[];
        }[] = [];
        let expectedPineCount = 0;
        liveIndicatorStateRef.current.forEach((e) => {
          if (e.indType === 'PINE' || e.indType === 'VOL_24H') expectedPineCount += 1;
        });

        for (const ind of indicators) {
          if (
            !ind.visible ||
            ind.type === 'VOLUME' ||
            !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
          ) {
            continue;
          }
          if (ind.type !== 'PINE' && ind.type !== 'VOL_24H') continue;
          const entry = liveIndicatorStateRef.current.get(ind.id);
          const delta = deltas.get(ind.id);
          if (!entry || !delta) return false;
          if ((entry.paneIndex === 0) !== delta.overlay) return false;
          if (delta.hlinesCount !== entry.hlinesCount) return false;
          if (!delta.overlay && delta.markers !== undefined) {
            const sorted = delta.markers.length > 0
              ? [...delta.markers]
                  .sort((a, b) => a.time - b.time)
                  .map((m) => ({ ...m, time: m.time as Time }))
              : [];
            subMarkerUpdates.push({
              indId: ind.id,
              series: entry.subFirstSeries,
              markers: sorted,
            });
          }
          matchedCount += 1;

          for (let pi = 0; pi < delta.plots.length; pi += 1) {
            const pd = delta.plots[pi];
            if (pd.unchanged) continue;
            const slotKey = `plot_${pi}`;
            const sc = ind.plotStyles?.[slotKey];
            if (sc?.visible === false) continue;
            if (pd.mode === 'tail' && pd.removedLast) {
              const slot = entry.slots.get(slotKey);
              // Non-lineBreak series cannot shrink cleanly via series.update()
              if (slot && !slot.lineBreak) return false;
            }
          }

          if (delta.overlay) {
            const prevOv = lastOverlayByIndRef.current.get(ind.id);
            let indShapes = prevOv?.shapes ?? [];
            let indTradeGroups = prevOv?.tradeGroups ?? [];
            if (delta.shapes !== undefined) {
              overlayDirty = true;
              indShapes = [];
              delta.shapes.forEach((sh, si) => {
                const sc = ind.plotStyles?.[`shape_${si}`];
                if (sc?.visible === false) return;
                const overrideColor = sc?.color ? applyHexOpacity(sc.color, sc.opacity) : undefined;
                indShapes.push({
                  style: sh.style,
                  location: sc?.location ?? sh.location,
                  color: overrideColor ?? sh.color,
                  textColor: sh.textColor,
                  text: sh.text,
                  points: overrideColor
                    ? sh.points.map((pt) => ({ time: pt.time, color: overrideColor }))
                    : sh.points,
                });
              });
            }
            if (delta.tradeMarkers !== undefined) {
              overlayDirty = true;
              indTradeGroups =
                delta.isStrategy &&
                delta.tradeMarkers.length > 0 &&
                ind.graphicObjects?.tradesOnChart !== false
                  ? [
                      {
                        markers: delta.tradeMarkers,
                        showSignalLabels: ind.graphicObjects?.signalLabels !== false,
                        showQuantity: ind.graphicObjects?.quantity === true,
                      },
                    ]
                  : [];
            }
            if (indShapes.length > 0 || indTradeGroups.length > 0) {
              nextOverlayByInd.set(ind.id, { shapes: indShapes, tradeGroups: indTradeGroups });
            }

            const prevDr = lastDrawingsByIndRef.current.get(ind.id);
            const effLines = delta.lines ?? prevDr?.lines ?? [];
            const effLabels = delta.labels ?? prevDr?.labels ?? [];
            const effBoxes = delta.boxes ?? prevDr?.boxes ?? [];
            const effLinefills = delta.linefills ?? prevDr?.linefills ?? [];
            if (
              delta.lines !== undefined ||
              delta.labels !== undefined ||
              delta.boxes !== undefined ||
              delta.linefills !== undefined
            ) {
              drawingsDirty = true;
            }
            if (
              effLines.length > 0 ||
              effLabels.length > 0 ||
              effBoxes.length > 0 ||
              effLinefills.length > 0
            ) {
              nextDrawingsByInd.set(ind.id, {
                lines: effLines,
                labels: effLabels,
                boxes: effBoxes,
                linefills: effLinefills,
              });
            }
          }

          if (ind.graphicObjects?.tables !== false) {
            if (delta.tables !== undefined) {
              tablesDirty = true;
              if (delta.tables.length > 0) nextTablesByInd.set(ind.id, delta.tables);
            } else {
              const prevTbl = lastTablesByIndRef.current.get(ind.id);
              if (prevTbl && prevTbl.length > 0) nextTablesByInd.set(ind.id, prevTbl);
            }
          }
        }

        if (matchedCount !== expectedPineCount) return false;
        const needOverlay = nextOverlayByInd.size > 0;
        const needDrawings = nextDrawingsByInd.size > 0;

        // Phase 2: Apply O(1) plot patches
        let anyLegendChanged = false;
        for (const ind of indicators) {
          if (
            !ind.visible ||
            ind.type === 'VOLUME' ||
            (ind.type !== 'PINE' && ind.type !== 'VOL_24H') ||
            !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
          ) {
            continue;
          }
          const entry = liveIndicatorStateRef.current.get(ind.id);
          const delta = deltas.get(ind.id);
          if (!entry || !delta) return false;
          const tracks = indicatorValuesRef.current.get(ind.id);

          for (let pi = 0; pi < delta.plots.length; pi += 1) {
            const pd = delta.plots[pi];
            if (pd.unchanged) continue;
            const slotKey = `plot_${pi}`;
            const sc = ind.plotStyles?.[slotKey];
            if (sc?.visible === false) continue;
            const domKey = `${ind.id}:${slotKey}`;
            const slot = entry.slots.get(slotKey);
            const track = tracks?.find((t) => t.domKey === domKey);

            // statusLineOnly plot (no series attached)
            if (!slot) {
              if (!track) return false;
              const rawPts = pd.mode === 'tail' ? pd.tail : pd.plot.data;
              const pts = ind.offset ? applyLineOffset(rawPts, ind.offset, candles) : rawPts;
              if (pd.mode === 'tail') {
                const lastPt = pts.length > 0 ? pts[pts.length - 1] : undefined;
                if (pd.removedLast) {
                  if (track.sparse && lastBarTime !== undefined) {
                    track.byTime.delete(lastBarTime);
                  }
                  if (lastPt && Number.isFinite(lastPt.value)) track.lastValue = lastPt.value;
                  track.hasValueAtLastBar = Boolean(
                    !track.sparse || (lastBarTime !== undefined && lastPt?.time === lastBarTime)
                  );
                } else {
                  for (let k = 0; k < pts.length; k += 1) {
                    const p = pts[k];
                    if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
                      track.byTime.set(p.time, p.value);
                    }
                  }
                  if (lastPt && Number.isFinite(lastPt.value)) track.lastValue = lastPt.value;
                  const hasValAtLast =
                    !track.sparse || (lastBarTime !== undefined && lastPt?.time === lastBarTime);
                  if (track.sparse && !hasValAtLast && lastBarTime !== undefined) {
                    track.byTime.delete(lastBarTime);
                  }
                  track.hasValueAtLastBar = hasValAtLast;
                }
              } else {
                const lastPt = pts.length > 0 ? pts[pts.length - 1] : undefined;
                track.byTime.clear();
                for (let k = 0; k < pts.length; k += 1) {
                  const p = pts[k];
                  if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
                    track.byTime.set(p.time, p.value);
                  }
                }
                if (lastPt && Number.isFinite(lastPt.value)) track.lastValue = lastPt.value;
                track.hasValueAtLastBar = Boolean(
                  !track.sparse || (lastBarTime !== undefined && lastPt?.time === lastBarTime)
                );
              }
              anyLegendChanged = true;
              continue;
            }

            if (pd.mode === 'tail') {
              const pts = ind.offset ? applyLineOffset(pd.tail, ind.offset, candles) : pd.tail;
              const effectiveColor = pd.color || slot.color;
              if (pd.color && pd.color !== slot.color) slot.color = pd.color;

              if (slot.lineBreak && pd.removedLast) {
                slot.lineBreakPrimitive?.patchTail([], candleIndexByTime, { removedLast: true });
                const newLastPt = pts.length > 0 ? pts[pts.length - 1] : undefined;
                const hasValAtLast = Boolean(
                  lastBarTime !== undefined && newLastPt && newLastPt.time === lastBarTime
                );
                if (hasValAtLast !== slot.hasValueAtLastBar) {
                  slot.hasValueAtLastBar = hasValAtLast;
                  try {
                    slot.series.applyOptions({ lastValueVisible: slot.lvv && hasValAtLast });
                  } catch {
                    // ignore
                  }
                }
                slot.lastLen = pd.totalLen;
                slot.lastTime = newLastPt ? newLastPt.time : 0;
                if (track) {
                  if (!hasValAtLast && lastBarTime !== undefined) track.byTime.delete(lastBarTime);
                  if (newLastPt && Number.isFinite(newLastPt.value)) {
                    track.lastValue = newLastPt.value;
                  }
                  track.hasValueAtLastBar = hasValAtLast;
                }
                anyLegendChanged = true;
                continue;
              }

              if (slot.plotType === 'histogram' || slot.plotType === 'columns') {
                for (let k = 0; k < pts.length; k += 1) {
                  const p = pts[k];
                  if (!Number.isFinite(p.time) || !Number.isFinite(p.value)) continue;
                  try {
                    slot.series.update({
                      time: p.time as Time,
                      value: p.value,
                      color: p.color ?? effectiveColor,
                    } as never);
                  } catch {
                    return false;
                  }
                }
              } else if (slot.plotType === 'area') {
                for (let k = 0; k < pts.length; k += 1) {
                  const p = pts[k];
                  if (!Number.isFinite(p.time) || !Number.isFinite(p.value)) continue;
                  try {
                    slot.series.update({ time: p.time as Time, value: p.value } as never);
                  } catch {
                    return false;
                  }
                }
              } else {
                const segTail: { time: number; value: number; color?: string }[] = [];
                for (let k = 0; k < pts.length; k += 1) {
                  const p = pts[k];
                  if (!Number.isFinite(p.time) || !Number.isFinite(p.value)) continue;
                  const upd = p.color
                    ? { time: p.time as Time, value: p.value, color: p.color }
                    : { time: p.time as Time, value: p.value };
                  try {
                    slot.series.update(upd as never);
                  } catch {
                    return false;
                  }
                  if (slot.lineBreak) {
                    segTail.push(
                      p.color
                        ? { time: p.time, value: p.value, color: p.color }
                        : { time: p.time, value: p.value }
                    );
                  }
                }
                if (slot.lineBreak && slot.lineBreakPrimitive) {
                  const ok = slot.lineBreakPrimitive.patchTail(segTail, candleIndexByTime);
                  if (!ok) return false;
                }
              }

              const lastPt = pts.length > 0 ? pts[pts.length - 1] : undefined;
              const newLastTime = lastPt ? lastPt.time : 0;
              slot.lastLen = pd.totalLen;
              slot.lastTime = newLastTime;
              if (slot.lineBreak) {
                const hasValAtLast =
                  lastBarTime !== undefined && pts.length > 0 && newLastTime === lastBarTime;
                if (hasValAtLast !== slot.hasValueAtLastBar) {
                  slot.hasValueAtLastBar = hasValAtLast;
                  try {
                    slot.series.applyOptions({ lastValueVisible: slot.lvv && hasValAtLast });
                  } catch {
                    // ignore
                  }
                }
                if (track) {
                  if (!hasValAtLast && lastBarTime !== undefined) track.byTime.delete(lastBarTime);
                  track.hasValueAtLastBar = hasValAtLast;
                }
              }
              if (track) {
                for (let k = 0; k < pts.length; k += 1) {
                  const p = pts[k];
                  if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
                    track.byTime.set(p.time, p.value);
                  }
                }
                if (lastPt && Number.isFinite(lastPt.value)) track.lastValue = lastPt.value;
              }
              anyLegendChanged = true;
            } else {
              // Rare full plot replacement inside delta
              const rawPts = ind.offset
                ? applyLineOffset(pd.plot.data, ind.offset, candles)
                : pd.plot.data;
              const clean = sanitizeLineData(rawPts);
              try {
                slot.series.setData(
                  (slot.plotType === 'area'
                    ? clean.map(({ time, value }) => ({ time, value }))
                    : clean) as never
                );
              } catch {
                return false;
              }
              const len = clean.length;
              const newLastTime = len > 0 ? Number(clean[len - 1].time) : 0;
              slot.lastLen = len;
              slot.lastTime = newLastTime;
              if (slot.lineBreak) {
                const hasValAtLast =
                  lastBarTime !== undefined && len > 0 && newLastTime === lastBarTime;
                if (hasValAtLast !== slot.hasValueAtLastBar) {
                  slot.hasValueAtLastBar = hasValAtLast;
                  try {
                    slot.series.applyOptions({ lastValueVisible: slot.lvv && hasValAtLast });
                  } catch {
                    // ignore
                  }
                }
                slot.lineBreakPrimitive?.updateSegments(
                  buildLineBreakSegments(clean, candleIndexByTime)
                );
                if (track) track.hasValueAtLastBar = hasValAtLast;
              }
              if (track) {
                track.byTime.clear();
                for (let k = 0; k < clean.length; k += 1) {
                  track.byTime.set(Number(clean[k].time), clean[k].value);
                }
                if (len > 0) track.lastValue = clean[len - 1].value;
              }
              anyLegendChanged = true;
            }
          }

          if (delta.fills !== undefined || delta.bgcolors !== undefined) {
            const prevF = lastFillsByIndRef.current.get(ind.id);
            const effFills = delta.fills ?? prevF?.fills ?? [];
            const effBg = delta.bgcolors ?? prevF?.bgcolors ?? [];
            lastFillsByIndRef.current.set(ind.id, { fills: effFills, bgcolors: effBg });
            const styledFills = buildStyledPineFills(effFills, effBg, ind.plotStyles);
            if (entry.fillPrimitive) {
              entry.fillPrimitive.updateFills(styledFills);
            } else if (styledFills.length > 0) {
              const targetSeries =
                entry.paneIndex === 0
                  ? mainSeriesRef.current
                  : entry.subFirstSeries ?? Array.from(entry.slots.values())[0]?.series ?? null;
              if (targetSeries) {
                const prim = new IndicatorFillsPrimitive(styledFills);
                try {
                  targetSeries.attachPrimitive(prim);
                  fillPrimitivesRef.current.push({ series: targetSeries, primitive: prim });
                  entry.fillPrimitive = prim;
                } catch {
                  // ignore
                }
              }
            }
          }
          if (lastBarTime !== undefined) {
            updatePineUiMetadataTail(pane.id, ind.id, lastBarTime, delta);
          }
        }

        for (let smi = 0; smi < subMarkerUpdates.length; smi += 1) {
          const smu = subMarkerUpdates[smi];
          const existingMp = subMarkersPluginsRef.current.get(smu.indId);
          if (existingMp) {
            existingMp.setMarkers(smu.markers);
          } else if (smu.markers.length > 0 && smu.series) {
            subMarkersPluginsRef.current.set(
              smu.indId,
              createSeriesMarkers(smu.series, smu.markers)
            );
          }
        }

        if (overlayDirty) {
          lastOverlayByIndRef.current = nextOverlayByInd;
          const allShapes: OverlayShapeSeries[] = [];
          const allTradeGroups: OverlayTradeGroup[] = [];
          nextOverlayByInd.forEach((ov) => {
            allShapes.push(...ov.shapes);
            allTradeGroups.push(...ov.tradeGroups);
          });
          if (strategyOverlayRef.current) {
            strategyOverlayRef.current.primitive.updateData({
              candlesByTime: candleByTimeRef.current,
              shapes: allShapes,
              tradeGroups: allTradeGroups,
              theme: useTradeStore.getState().theme,
            });
          } else if (needOverlay && mainSeriesRef.current) {
            const overlayPrim = new StrategyOverlaysPrimitive({
              candlesByTime: candleByTimeRef.current,
              shapes: allShapes,
              tradeGroups: allTradeGroups,
              theme: useTradeStore.getState().theme,
            });
            try {
              mainSeriesRef.current.attachPrimitive(overlayPrim);
              strategyOverlayRef.current = { series: mainSeriesRef.current, primitive: overlayPrim };
            } catch {
              // ignore
            }
          }
        }

        if (drawingsDirty) {
          lastDrawingsByIndRef.current = nextDrawingsByInd;
          const allLines: PineLineOutput[] = [];
          const allLabels: PineLabelOutput[] = [];
          const allBoxes: PineBoxOutput[] = [];
          const allLinefills: PineLineFillOutput[] = [];
          nextDrawingsByInd.forEach((dr) => {
            allLines.push(...dr.lines);
            allLabels.push(...dr.labels);
            allBoxes.push(...dr.boxes);
            allLinefills.push(...dr.linefills);
          });
          if (pineDrawingsRef.current) {
            pineDrawingsRef.current.primitive.updateData({
              candles,
              lines: allLines,
              labels: allLabels,
              boxes: allBoxes,
              linefills: allLinefills,
            });
          } else if (needDrawings && mainSeriesRef.current) {
            const drawingsPrim = new PineDrawingsPrimitive({
              candles,
              lines: allLines,
              labels: allLabels,
              boxes: allBoxes,
              linefills: allLinefills,
            });
            try {
              mainSeriesRef.current.attachPrimitive(drawingsPrim);
              pineDrawingsRef.current = { series: mainSeriesRef.current, primitive: drawingsPrim };
            } catch {
              // ignore
            }
          }
        }

        if (tablesDirty) {
          lastTablesByIndRef.current = nextTablesByInd;
          const collectedTables: { indicatorId: string; table: PineTableOutput }[] = [];
          nextTablesByInd.forEach((tbls, indId) => {
            for (const tbl of tbls) collectedTables.push({ indicatorId: indId, table: tbl });
          });
          let nextTablesSig = '';
          for (let ti = 0; ti < collectedTables.length; ti += 1) {
            const entry = collectedTables[ti];
            const tbl = entry.table;
            nextTablesSig += `${entry.indicatorId}|${tbl.id}|${tbl.position}|${tbl.rows}x${tbl.columns};`;
            for (let ci = 0; ci < tbl.cells.length; ci += 1) {
              const cell = tbl.cells[ci];
              nextTablesSig += `${cell.row}:${cell.col}=${cell.text}|${cell.textColor ?? ''}|${cell.bgcolor ?? ''},`;
            }
          }
          if (pineTablesSigRef.current !== nextTablesSig) {
            pineTablesSigRef.current = nextTablesSig;
            pineTablesRef.current = collectedTables;
            pineTablesOverlayRef.current?.setTables(collectedTables);
          }
        }

        if (anyLegendChanged) {
          let nextTrackSig = '';
          indicatorValuesRef.current.forEach((tracks, indId) => {
            nextTrackSig += `${indId}:`;
            for (let ti = 0; ti < tracks.length; ti += 1) {
              const tr = tracks[ti];
              nextTrackSig += `${tr.domKey}|${tr.sparse ? 1 : 0}|${tr.hasValueAtLastBar ? 1 : 0},`;
            }
            nextTrackSig += ';';
          });
          if (indicatorTrackSigRef.current !== nextTrackSig) {
            indicatorTrackSigRef.current = nextTrackSig;
            setIndicatorMetaVersion((v) => v + 1);
          }
          if (hoveredCandleTimeRef.current === null || hoveredCandleTimeRef.current === lastBarTime) {
            paintOhlcDom(lastCandleRef.current);
          }
        }
        return true;
      },
      [paintOhlcDom]
    );

    // Run Pine indicators in Web Worker before syncing to chart so main thread never freezes
    const syncIndicatorsAsync = useCallback(
      (
        chart: IChartApi,
        candles: Candle[],
        indicators: IndicatorConfig[],
        opts?: { preserveLayout?: boolean }
      ) => {
        if (candles.length === 0) {
          fullSyncInFlightRef.current = false;
          syncIndicatorsToChart(chart, candles, indicators, opts);
          return;
        }
        const pineTasks: PineWorkerScriptTask[] = [];
        const mtfCandles: Record<string, Candle[]> = {};
        const symUpper = symbolRef.current.toUpperCase();
        const testingPeriod = useTradeStore.getState().strategyTestingPeriod;
        const activeIds = new Set<string>();
        for (const ind of indicators) {
          activeIds.add(ind.id);
          if (
            !ind.visible ||
            !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
          ) {
            continue;
          }
          if (ind.type === 'VOL_24H') {
            pineTasks.push({
              indicatorId: ind.id,
              code: BUILTIN_24H_VOLUME_PINE_CODE,
              inputOverrides: ind.pineInputs,
              skipStrategyReport: true,
            });
          } else if (ind.type === 'PINE' && ind.pineCode) {
            const reqTfs = extractRequestedTimeframes(ind.pineCode, ind.pineInputs);
            for (const tf of reqTfs) {
              if (mtfCandles[tf]) continue;
              const mtfKey = `${symUpper}:${tf}`;
              let cached = mtfCandlesRef.current.get(mtfKey);
              if (!cached || cached.length === 0) {
                const reg = getSymbolCandles(symbolRef.current, tf as Interval)?.candles;
                if (reg && reg.length >= 250) {
                  mtfCandlesRef.current.set(mtfKey, reg);
                  cached = reg;
                } else if (reg && reg.length > 0) {
                  cached = reg;
                }
              }
              if (cached && cached.length > 0) mtfCandles[tf] = cached;
            }
            const isPineStrat = parsePineHeader(ind.pineCode).isStrategy;
            const testBounds = isPineStrat
              ? resolveStrategyTestingBounds(testingPeriod, candles)
              : undefined;
            const hasTestBounds =
              testBounds !== undefined &&
              (testBounds.fromTime !== undefined || testBounds.toTime !== undefined);
            pineTasks.push({
              indicatorId: ind.id,
              code: ind.pineCode,
              inputOverrides: ind.pineInputs,
              strategyOverrides: hasTestBounds ? testBounds : undefined,
              skipStrategyReport: true,
            });
          }
        }
        lastPineResultsByIndRef.current.forEach((_v, id) => {
          if (!activeIds.has(id)) lastPineResultsByIndRef.current.delete(id);
        });

        const candlesSig = buildCandlesSig(candles);
        const mtfSig = buildMtfCandlesSig(mtfCandles);
        const structSig = buildIndicatorsStructSig(indicators, paneIntervalRef.current);

        // Style-only fast path: apply color / width / lineStyle in-place (zero Worker, zero teardown)
        if (
          !opts?.preserveLayout &&
          liveIndicatorStateRef.current.size > 0 &&
          structSig === lastSyncStructSigRef.current &&
          candlesSig === lastSyncCandlesSigRef.current &&
          mtfSig === lastSyncMtfSigRef.current
        ) {
          let patchedAllStyles = true;
          for (const ind of indicators) {
            if (
              !ind.visible ||
              ind.type === 'VOLUME' ||
              !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
            ) {
              continue;
            }
            const entry = liveIndicatorStateRef.current.get(ind.id);
            if (!entry) {
              patchedAllStyles = false;
              break;
            }
            if (ind.type === 'VRVP') {
              if (!entry.vrvpLines) {
                patchedAllStyles = false;
                break;
              }
              entry.vrvpLines.poc.applyOptions({ color: ind.color || '#F23645' });
              entry.vrvpLines.vah.applyOptions({ color: ind.secondaryColor ?? '#2962FF' });
              entry.vrvpLines.val.applyOptions({ color: ind.secondaryColor ?? '#2962FF' });
              continue;
            }
            const tracks = indicatorValuesRef.current.get(ind.id);
            entry.slots.forEach((slot, slotKey) => {
              const sc = ind.plotStyles?.[slotKey];
              const baseColor = slot.baseColor ?? slot.color;
              const nextColor = applyHexOpacity(sc?.color ?? baseColor, sc?.opacity);
              const nextLw = Math.max(
                1,
                Math.min(4, sc?.lineWidth ?? ind.lineWidth ?? slot.baseWidth ?? 1)
              ) as 1 | 2 | 3 | 4;
              const nextStyleName = sc?.lineStyle ?? ind.lineStyle ?? slot.baseStyle ?? 'solid';
              const nextLs = toLwcLineStyle(nextStyleName);
              try {
                if (slot.plotType === 'area') {
                  slot.series.applyOptions({
                    lineColor: nextColor,
                    topColor: applyHexOpacity(sc?.color ?? baseColor, 26),
                    bottomColor: applyHexOpacity(sc?.color ?? baseColor, 2),
                    lineWidth: nextLw,
                  } as never);
                } else if (slot.plotType === 'histogram' || slot.plotType === 'columns') {
                  slot.series.applyOptions({ color: nextColor } as never);
                } else if (slot.lineBreak) {
                  slot.lineBreakPrimitive?.updateStyle(nextColor, nextLw, nextStyleName);
                } else {
                  slot.series.applyOptions({
                    color: nextColor,
                    lineWidth: nextLw,
                    lineStyle: nextLs,
                  } as never);
                }
              } catch {
                patchedAllStyles = false;
              }
              slot.color = nextColor;
              const tr = tracks?.find((t) => t.domKey === `${ind.id}:${slotKey}`);
              if (tr) tr.color = nextColor;
            });
            if ((ind.type === 'PINE' || ind.type === 'VOL_24H') && entry.fillPrimitive) {
              const rawF = lastFillsByIndRef.current.get(ind.id);
              if (rawF) {
                entry.fillPrimitive.updateFills(
                  buildStyledPineFills(rawF.fills, rawF.bgcolors, ind.plotStyles)
                );
              }
            }
          }
          if (patchedAllStyles) {
            if (
              hoveredCandleTimeRef.current === null ||
              hoveredCandleTimeRef.current === candles[candles.length - 1]?.time
            ) {
              paintOhlcDom(lastCandleRef.current);
            }
            setIndicatorMetaVersion((v) => v + 1);
            return;
          }
        }

        const cachedResults = new Map<string, PineExecutionResult>();
        const dirtyTasks: PineWorkerScriptTask[] = [];
        const snapTheme = themeRef.current;
        for (const task of pineTasks) {
          const taskSig = buildPineTaskCacheSig(task, snapTheme);
          const cached = lastPineResultsByIndRef.current.get(task.indicatorId);
          if (
            cached &&
            cached.taskSig === taskSig &&
            cached.candlesSig === candlesSig &&
            cached.mtfSig === mtfSig
          ) {
            cachedResults.set(task.indicatorId, cached.result);
          } else {
            dirtyTasks.push(task);
          }
        }

        if (dirtyTasks.length === 0) {
          fullSyncInFlightRef.current = false;
          syncIndicatorsToChart(chart, candles, indicators, {
            ...opts,
            precomputedPine: cachedResults,
          });
          return;
        }
        const seq = ++syncSeqRef.current;
        fullSyncInFlightRef.current = true;
        liveSyncJobSeqRef.current += 1;
        const lastBarConfirmed = resolveLastBarConfirmed(
          candles,
          paneIntervalRef.current,
          activeExchangeRef.current
        );
        const snapSym = symbolRef.current;
        const snapIv = paneIntervalRef.current;
        const hasMtf = Object.keys(mtfCandles).length > 0;
        void runPineScriptsInWorker({
          paneId: pane.id,
          symbol: snapSym,
          interval: snapIv,
          theme: snapTheme,
          lastBarConfirmed,
          responseMode: 'full',
          candles,
          mtfCandles: hasMtf ? mtfCandles : undefined,
          scripts: dirtyTasks,
        })
          .then((workerOut) => {
            if (seq === syncSeqRef.current) {
              fullSyncInFlightRef.current = false;
            }
            if (
              !workerOut ||
              seq !== syncSeqRef.current ||
              chartRef.current !== chart ||
              candlesRef.current.length === 0
            ) {
              return;
            }
            lastWorkerDurMsRef.current = workerOut.durationMs;
            const mergedResults = new Map<string, PineExecutionResult>(cachedResults);
            const ctx = {
              symbol: snapSym,
              interval: snapIv,
              mtfCandles: hasMtf ? mtfCandles : undefined,
              theme: snapTheme,
              lastBarConfirmed,
            };
            const curArr = candlesRef.current;
            const curLast = curArr[curArr.length - 1];
            const snapLast = candles[candles.length - 1];
            const sameSnap =
              curArr.length === candles.length &&
              curArr[0]?.time === candles[0]?.time &&
              curLast?.time === snapLast?.time &&
              curLast?.close === snapLast?.close &&
              curLast?.volume === snapLast?.volume;
            const lastBarTime = curLast?.time ?? 0;
            for (const task of dirtyTasks) {
              const res = workerOut.results.get(task.indicatorId);
              if (res) {
                mergedResults.set(task.indicatorId, res);
              }
              if (res?.ok && sameSnap) {
                lastPineResultsByIndRef.current.set(task.indicatorId, {
                  taskSig: buildPineTaskCacheSig(task, snapTheme),
                  candlesSig,
                  mtfSig,
                  result: res,
                });
                primePineExecCache(
                  task.code,
                  curArr,
                  task.inputOverrides,
                  task.strategyOverrides,
                  ctx,
                  res
                );
                recordPineUiMetadata(
                  pane.id,
                  task.indicatorId,
                  task.code,
                  task.inputOverrides,
                  snapSym,
                  snapIv,
                  lastBarTime,
                  res
                );
              }
            }
            const latestPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
            if (!latestPane) return;
            const hasMissingPine = latestPane.indicators.some(
              (ind) =>
                ind.visible &&
                (ind.type === 'PINE' || ind.type === 'VOL_24H') &&
                isIndicatorVisibleOnInterval(ind, snapIv) &&
                !mergedResults.has(ind.id)
            );
            if (hasMissingPine) {
              syncIndicatorsAsync(chart, curArr, latestPane.indicators, opts);
              return;
            }
            syncIndicatorsToChart(chart, curArr, latestPane.indicators, {
              ...opts,
              precomputedPine: mergedResults,
            });
            triggerDeferredLiveSyncRef.current?.();
          })
          .catch(() => {
            if (seq === syncSeqRef.current) {
              fullSyncInFlightRef.current = false;
            }
          });
      },
      [pane.id, paintOhlcDom, resolveLastBarConfirmed, syncIndicatorsToChart]
    );

    const fetchSingleMtfNoSync = useCallback(
      async (sym: string, tf: Interval, isCancelled?: () => boolean): Promise<boolean> => {
        const key = `${sym.toUpperCase()}:${tf}`;
        if (mtfInflightRef.current.has(key)) return false;
        mtfInflightRef.current.add(key);
        try {
          const res = await fetchKlines(sym, tf, 500);
          if (!res.candles || res.candles.length === 0) return false;
          mtfFetchedAtRef.current.set(key, Date.now());
          const active = (!isCancelled || !isCancelled()) && symbolRef.current === sym;
          if (active) {
            mtfCandlesRef.current.set(key, res.candles);
          }
          setSymbolCandles(
            sym,
            res.candles,
            tf,
            resolveLastBarConfirmed(
              res.candles,
              tf,
              res.activeExchange ?? activeExchangeRef.current
            ),
            { background: true }
          );
          return active;
        } catch {
          return false;
        } finally {
          mtfInflightRef.current.delete(key);
        }
      },
      [resolveLastBarConfirmed]
    );

    const fetchAndStoreMtf = useCallback(
      (sym: string, tf: Interval, isCancelled?: () => boolean) => {
        void fetchSingleMtfNoSync(sym, tf, isCancelled).then((updated) => {
          const chart = chartRef.current;
          if (updated && chart && candlesRef.current.length > 0) {
            syncIndicatorsAsync(chart, candlesRef.current, paneIndicatorsRef.current);
          }
        });
      },
      [fetchSingleMtfNoSync, syncIndicatorsAsync]
    );

    // Initialize chart instance once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const chart = createChart(container, {
        ...getChartThemeOptions(useTradeStore.getState().theme),
        width: container.clientWidth,
        height: container.clientHeight,
      });
      chartRef.current = chart;
      setChartInstance(chart);

      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          const w = Math.floor(width);
          const h = Math.floor(height);
          if (w > 0 && h > 0) {
            chart.resize(w, h, true);
            measurePane0();
            window.requestAnimationFrame(measurePane0);
          }
        }
      });
      ro.observe(container);
      chart.timeScale().subscribeSizeChange(measurePane0);

      const handleChartDblClick = (param: MouseEventParams<Time>) => {
        if (param.paneIndex !== 0) return;
        if (useTradeStore.getState().activeTool !== 'cursor') return;
        const panes = chart.panes();
        if (panes.length <= 1) return;
        const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
        const currentMaximized = Boolean(curPane?.mainPaneMaximized ?? isMainPaneMaximizedRef.current);
        applyMainPaneMaximized(chart, !currentMaximized, true);
      };
      chart.subscribeDblClick(handleChartDblClick);

      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        const pos = chart.timeScale().scrollPosition();
        const shouldShow = candlesRef.current.length > 0 && pos < -0.5;
        if (shouldShow !== showScrollToRecentRef.current) {
          showScrollToRecentRef.current = shouldShow;
          setShowScrollToRecent(shouldShow);
        }
        if (!isRestoringViewportRef.current && candlesRef.current.length > 0) {
          scheduleViewportSave();
        }
        if (
          range &&
          range.from < 20 &&
          !isLoadingMoreRef.current &&
          hasMoreHistoryRef.current &&
          candlesRef.current.length >= 100
        ) {
          isLoadingMoreRef.current = true;
          const oldest = candlesRef.current[0];
          const curPane = useTradeStore
            .getState()
            .panes.find((p) => p.id === pane.id);
          if (!curPane) {
            isLoadingMoreRef.current = false;
            return;
          }
          const reqSymbol = curPane.symbol;
          const reqInterval = curPane.interval;
          fetchKlines(reqSymbol, reqInterval, 300, oldest.time * 1000 - 1)
            .then(({ candles: older }) => {
              const latestPane = useTradeStore
                .getState()
                .panes.find((p) => p.id === pane.id);
              if (
                !latestPane ||
                latestPane.symbol !== reqSymbol ||
                latestPane.interval !== reqInterval ||
                chartRef.current !== chart
              ) {
                return;
              }
              if (older.length < 10) {
                hasMoreHistoryRef.current = false;
                return;
              }
              const mergedMap = new Map<number, Candle>();
              for (const c of older) mergedMap.set(c.time, c);
              for (const c of candlesRef.current) mergedMap.set(c.time, c);
              const merged = Array.from(mergedMap.values()).sort((a, b) => a.time - b.time);
              const addedCount = merged.length - candlesRef.current.length;
              if (addedCount <= 0) {
                hasMoreHistoryRef.current = false;
                return;
              }
              candlesRef.current = merged;
              candleByTimeRef.current = new Map(merged.map((c) => [c.time, c]));
              candleIndexByTimeRef.current.clear();
              for (let ci = 0; ci < merged.length; ci += 1) {
                candleIndexByTimeRef.current.set(merged[ci].time, ci);
              }
              setSymbolCandles(
                latestPane.symbol,
                merged,
                latestPane.interval,
                resolveLastBarConfirmed(merged, latestPane.interval, activeExchangeRef.current)
              );
              mergeHistoricalKlinesToCache(
                latestPane.symbol,
                latestPane.interval,
                merged,
                activeExchangeRef.current
              );
              const prevRange = chart.timeScale().getVisibleLogicalRange();
              mainSeriesRef.current?.setData(mapCandlesForStyle(merged, latestPane.style) as never);
              syncIndicatorsAsync(chart, merged, latestPane.indicators);
              if (prevRange) {
                chart.timeScale().setVisibleLogicalRange({
                  from: prevRange.from + addedCount,
                  to: prevRange.to + addedCount,
                });
              }
            })
            .finally(() => {
              isLoadingMoreRef.current = false;
            });
        }
      });

      chart.subscribeCrosshairMove((param) => {
        if (isSyncingCrosshairRef.current) return;
        const t = param.time as number | undefined;
        if (!t || !param.point) {
          hoveredCandleTimeRef.current = null;
          scheduleOhlcPaint(lastCandleRef.current);
          const st = useTradeStore.getState();
          if (st.layout !== '1' && st.syncCrosshair) {
            emitCrosshair({ sourcePaneId: pane.id, time: null, price: null });
          }
          return;
        }
        hoveredCandleTimeRef.current = t;
        const match = candleByTimeRef.current.get(t);
        if (match) scheduleOhlcPaint(match);
        const st = useTradeStore.getState();
        if (st.layout !== '1' && st.syncCrosshair) {
          const p = mainSeriesRef.current?.coordinateToPrice(param.point.y) ?? null;
          emitCrosshair({ sourcePaneId: pane.id, time: t, price: p });
        }
      });

      const unsubCrosshair = subscribeCrosshair((payload) => {
        if (payload.sourcePaneId === pane.id) return;
        const st = useTradeStore.getState();
        if (st.layout === '1' || !st.syncCrosshair) return;
        const series = mainSeriesRef.current;
        if (!series) return;
        isSyncingCrosshairRef.current = true;
        try {
          if (payload.time === null) {
            chart.clearCrosshairPosition();
            scheduleOhlcPaint(lastCandleRef.current);
          } else {
            const match = candleByTimeRef.current.get(payload.time);
            const price = match?.close ?? payload.price ?? 0;
            chart.setCrosshairPosition(price, payload.time as Time, series);
            if (match) scheduleOhlcPaint(match);
          }
        } catch {
          // ignore if out of range
        } finally {
          isSyncingCrosshairRef.current = false;
        }
      });

      return () => {
        if (hoverRafRef.current !== null) {
          window.cancelAnimationFrame(hoverRafRef.current);
          hoverRafRef.current = null;
        }
        unsubCrosshair();
        chart.unsubscribeDblClick(handleChartDblClick);
        chart.timeScale().unsubscribeSizeChange(measurePane0);
        ro.disconnect();
        chart.remove();
        chartRef.current = null;
        mainSeriesRef.current = null;
        mainSeriesStyleRef.current = null;
        setChartInstance(null);
        setSeriesInstance(null);
        indicatorSeriesRef.current.clear();
        fillPrimitivesRef.current = [];
        lineBreakPrimitivesRef.current = [];
        strategyOverlayRef.current = null;
        pineDrawingsRef.current = null;
        indicatorValuesRef.current.clear();
        liveIndicatorStateRef.current.clear();
        lastOverlayByIndRef.current.clear();
        lastDrawingsByIndRef.current.clear();
        lastTablesByIndRef.current.clear();
        lastFillsByIndRef.current.clear();
        lastPineResultsByIndRef.current.clear();
        lastSyncStructSigRef.current = '';
        lastSyncCandlesSigRef.current = '';
        lastSyncMtfSigRef.current = '';
        mtfCandlesRef.current.clear();
        mtfFetchedAtRef.current.clear();
        lastMainMarkersSigRef.current = '';
        indicatorPriceLinesRef.current = [];
        markersPluginRef.current = null;
        subMarkersPluginsRef.current.clear();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Apply theme dynamically
    useEffect(() => {
      chartRef.current?.applyOptions(getChartThemeOptions(theme));
      strategyOverlayRef.current?.primitive.setTheme(theme);
    }, [theme, getChartThemeOptions]);

    // Update axis tick marks and crosshair time format when timeframe or timezone changes
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const intraday = isIntradayInterval(pane.interval);
      chart.applyOptions({
        timeScale: {
          timeVisible: intraday,
          secondsVisible: false,
          tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
            formatChartTickMark(time, tickMarkType, intraday, effectiveTimezone),
        },
        localization: {
          timeFormatter: (time: Time) =>
            formatChartCrosshairTime(time, intraday, effectiveTimezone),
        },
      });
    }, [pane.interval, effectiveTimezone]);

    // Apply price scale mode (log / percent / auto / invert)
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart || isRestoringViewportRef.current) return;
      if (loadedSymbolIntervalRef.current !== `${pane.symbol}:${pane.interval}`) return;
      const layoutKey = `${activeLayoutId}:${layoutLoadVersion}`;
      if (lastLayoutKeyRef.current !== layoutKey) return;
      const mode = pane.percentScale
        ? PriceScaleMode.Percentage
        : pane.logScale
        ? PriceScaleMode.Logarithmic
        : PriceScaleMode.Normal;
      chart.priceScale('right').applyOptions({
        mode,
        autoScale: candlesRef.current.length === 0 ? true : pane.autoScale,
        invertScale: Boolean(pane.invertScale),
      });
      window.requestAnimationFrame(measurePane0);
      if (candlesRef.current.length > 0) {
        scheduleViewportSave();
      }
    }, [
      activeLayoutId,
      layoutLoadVersion,
      pane.logScale,
      pane.percentScale,
      pane.autoScale,
      pane.invertScale,
      measurePane0,
      scheduleViewportSave,
    ]);

    // Re-apply saved viewport when switching layouts that share the same symbol & interval
    useEffect(() => {
      const layoutKey = `${activeLayoutId}:${layoutLoadVersion}`;
      if (lastLayoutKeyRef.current === layoutKey) return;
      lastLayoutKeyRef.current = layoutKey;
      const chart = chartRef.current;
      if (!chart || candlesRef.current.length === 0) return;
      if (loadedSymbolIntervalRef.current !== `${pane.symbol}:${pane.interval}`) return;
      const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id) ?? pane;
      restoreViewportToChart(chart, candlesRef.current, curPane);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeLayoutId, layoutLoadVersion]);

    // Apply persisted main-pane maximized state when changed externally (layout switch, account sync, indicator actions)
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const desired = Boolean(pane.mainPaneMaximized);
      if (chart.panes().length <= 1) {
        isMainPaneMaximizedRef.current = false;
        setIsMainPaneMaximized(false);
        return;
      }
      applyMainPaneMaximized(chart, desired, false);
    }, [pane.mainPaneMaximized, applyMainPaneMaximized]);

    // Fetch candles (cache-first RAM -> disk -> network) + debounced WebSocket when symbol/interval changes
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;

      let cancelled = false;
      let loadingTimer: number | null = null;
      let wsTimer: number | null = null;
      let unsubWs: (() => void) | null = null;

      if (viewportSaveTimerRef.current !== null) {
        window.clearTimeout(viewportSaveTimerRef.current);
        viewportSaveTimerRef.current = null;
      }
      loadedSymbolIntervalRef.current = '';
      lastClosedBarTimeRef.current = 0;
      liveUnconfirmedBarTimeRef.current = 0;
      setActiveExchange(symbolInfo.exchange);
      hasMoreHistoryRef.current = true;
      setActiveRange(null);
      showScrollToRecentRef.current = false;
      setShowScrollToRecent(false);

      const hasLiveNonVolumeIndicators = (indicators: IndicatorConfig[]): boolean =>
        indicators.some(
          (ind) =>
            ind.visible &&
            ind.type !== 'VOLUME' &&
            isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
        );

      let lastIndSyncAt = 0;
      let indSyncTimer: number | null = null;
      let pendingIndSync = false;
      const LIVE_IND_SYNC_MS = 500;
      const BAR_CLOSE_COALESCE_MS = 30;

      const runLiveIndicatorSync = () => {
        if (cancelled || !chartRef.current || candlesRef.current.length === 0 || isDemoRef.current) {
          return;
        }
        if (fullSyncInFlightRef.current) {
          pendingIndSync = true;
          return;
        }
        if (typeof document !== 'undefined' && document.hidden) {
          pendingIndSync = true;
          return;
        }
        if (isPointerDownInChartRef.current || Date.now() - lastWheelZoomAtRef.current < 220) {
          pendingIndSync = true;
          if (indSyncTimer === null) {
            indSyncTimer = window.setTimeout(() => {
              indSyncTimer = null;
              runLiveIndicatorSync();
            }, 250);
          }
          return;
        }
        const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
        if (!curPane || !hasLiveNonVolumeIndicators(curPane.indicators)) return;
        pendingIndSync = false;
        lastIndSyncAt = Date.now();

        const candlesSnap = candlesRef.current;
        const lastBarConfirmed = resolveLastBarConfirmed(
          candlesSnap,
          paneIntervalRef.current,
          activeExchangeRef.current
        );
        const symUpper = symbolRef.current.toUpperCase();
        const pineTasks: PineWorkerScriptTask[] = [];
        const mtfCandles: Record<string, Candle[]> = {};
        const testingPeriod = useTradeStore.getState().strategyTestingPeriod;
        let hasNonPineLive = false;

        for (const ind of curPane.indicators) {
          if (
            !ind.visible ||
            ind.type === 'VOLUME' ||
            !isIndicatorVisibleOnInterval(ind, paneIntervalRef.current)
          ) {
            continue;
          }
          if (ind.type === 'VOL_24H') {
            pineTasks.push({
              indicatorId: ind.id,
              code: BUILTIN_24H_VOLUME_PINE_CODE,
              inputOverrides: ind.pineInputs,
              skipStrategyReport: true,
            });
          } else if (ind.type === 'PINE' && ind.pineCode) {
            const reqTfs = extractRequestedTimeframes(ind.pineCode, ind.pineInputs);
            for (const tf of reqTfs) {
              if (mtfCandles[tf]) continue;
              const cached =
                mtfCandlesRef.current.get(`${symUpper}:${tf}`) ??
                getSymbolCandles(symbolRef.current, tf as Interval)?.candles;
              if (cached && cached.length > 0) mtfCandles[tf] = cached;
            }
            const isPineStrat = parsePineHeader(ind.pineCode).isStrategy;
            const testBounds = isPineStrat
              ? resolveStrategyTestingBounds(testingPeriod, candlesSnap)
              : undefined;
            const hasTestBounds =
              testBounds !== undefined &&
              (testBounds.fromTime !== undefined || testBounds.toTime !== undefined);
            pineTasks.push({
              indicatorId: ind.id,
              code: ind.pineCode,
              inputOverrides: ind.pineInputs,
              strategyOverrides: hasTestBounds ? testBounds : undefined,
              skipStrategyReport: true,
            });
          } else {
            hasNonPineLive = true;
          }
        }

        if (pineTasks.length === 0) {
          const patched = patchIndicatorsLive(
            chartRef.current,
            candlesSnap,
            curPane.indicators,
            new Map()
          );
          if (!patched) {
            syncIndicatorsToChart(chartRef.current, candlesSnap, curPane.indicators, {
              preserveLayout: true,
            });
          }
          return;
        }

        if (hasNonPineLive) {
          const patchedBuiltins = patchIndicatorsLive(
            chartRef.current,
            candlesSnap,
            curPane.indicators,
            EMPTY_PINE_MAP,
            { skipPine: true }
          );
          if (!patchedBuiltins) {
            syncIndicatorsAsync(chartRef.current, candlesSnap, curPane.indicators, {
              preserveLayout: true,
            });
            return;
          }
        }

        const jobSeq = ++liveSyncJobSeqRef.current;
        const snapLen = candlesSnap.length;
        const snapFirst = candlesSnap[0]?.time ?? 0;
        const snapLast = candlesSnap[snapLen - 1];
        const snapSym = symbolRef.current;
        const snapIv = paneIntervalRef.current;
        const snapTheme = themeRef.current;
        const hasMtf = Object.keys(mtfCandles).length > 0;
        const useDelta = liveIndicatorStateRef.current.size > 0;

        void runPineScriptsInWorker({
          paneId: pane.id,
          symbol: snapSym,
          interval: snapIv,
          theme: snapTheme,
          lastBarConfirmed,
          responseMode: useDelta ? 'delta' : 'full',
          candles: candlesSnap,
          mtfCandles: hasMtf ? mtfCandles : undefined,
          scripts: pineTasks,
        }).then((workerOut) => {
          if (
            cancelled ||
            !workerOut ||
            jobSeq !== liveSyncJobSeqRef.current ||
            !chartRef.current ||
            isDemoRef.current ||
            candlesRef.current.length === 0
          ) {
            return;
          }
          lastWorkerDurMsRef.current = workerOut.durationMs;

          const curArr = candlesRef.current;
          const latestPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
          if (!latestPane || !hasLiveNonVolumeIndicators(latestPane.indicators)) return;

          if (workerOut.deltas.size > 0 && workerOut.results.size === 0) {
            const patchedDelta = patchPineDeltasLive(
              curArr,
              latestPane.indicators,
              workerOut.deltas
            );
            if (!patchedDelta) {
              syncIndicatorsAsync(chartRef.current, curArr, latestPane.indicators, {
                preserveLayout: true,
              });
            }
            return;
          }
          if (workerOut.deltas.size > 0 && workerOut.results.size > 0) {
            // Mixed delta + full responses: fall back to full sync once so snapshots stay aligned
            syncIndicatorsAsync(chartRef.current, curArr, latestPane.indicators, {
              preserveLayout: true,
            });
            return;
          }

          const curLast = curArr[curArr.length - 1];
          const sameSnap =
            curArr.length === snapLen &&
            (curArr[0]?.time ?? 0) === snapFirst &&
            snapLast !== undefined &&
            curLast !== undefined &&
            curLast.time === snapLast.time &&
            curLast.open === snapLast.open &&
            curLast.high === snapLast.high &&
            curLast.low === snapLast.low &&
            curLast.close === snapLast.close &&
            curLast.volume === snapLast.volume;

          if (sameSnap) {
            const ctx = {
              symbol: snapSym,
              interval: snapIv,
              mtfCandles: hasMtf ? mtfCandles : undefined,
              theme: snapTheme,
              lastBarConfirmed,
            };
            const lastBarTime = curLast?.time ?? 0;
            for (const task of pineTasks) {
              const res = workerOut.results.get(task.indicatorId);
              if (res?.ok) {
                primePineExecCache(
                  task.code,
                  curArr,
                  task.inputOverrides,
                  task.strategyOverrides,
                  ctx,
                  res
                );
                recordPineUiMetadata(
                  pane.id,
                  task.indicatorId,
                  task.code,
                  task.inputOverrides,
                  snapSym,
                  snapIv,
                  lastBarTime,
                  res
                );
              }
            }
          }

          const hasMissingPine = latestPane.indicators.some(
            (ind) =>
              ind.visible &&
              (ind.type === 'PINE' || ind.type === 'VOL_24H') &&
              isIndicatorVisibleOnInterval(ind, snapIv) &&
              !workerOut.results.has(ind.id)
          );
          if (hasMissingPine) {
            syncIndicatorsAsync(chartRef.current, curArr, latestPane.indicators, {
              preserveLayout: true,
            });
            return;
          }

          const patched = patchIndicatorsLive(
            chartRef.current,
            curArr,
            latestPane.indicators,
            workerOut.results
          );
          if (!patched) {
            syncIndicatorsToChart(chartRef.current, curArr, latestPane.indicators, {
              preserveLayout: true,
              precomputedPine: workerOut.results,
            });
          }
        });
      };

      const scheduleLiveIndicatorSync = (immediate: boolean) => {
        const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
        if (!curPane || !hasLiveNonVolumeIndicators(curPane.indicators)) return;
        if (immediate) {
          if (indSyncTimer !== null) {
            window.clearTimeout(indSyncTimer);
            indSyncTimer = null;
          }
          indSyncTimer = window.setTimeout(() => {
            indSyncTimer = null;
            runLiveIndicatorSync();
          }, BAR_CLOSE_COALESCE_MS);
          return;
        }
        const liveSyncMs = Math.max(
          LIVE_IND_SYNC_MS,
          Math.min(2000, Math.round(lastWorkerDurMsRef.current * 2))
        );
        const elapsed = Date.now() - lastIndSyncAt;
        if (elapsed >= liveSyncMs && indSyncTimer === null) {
          runLiveIndicatorSync();
        } else if (indSyncTimer === null) {
          indSyncTimer = window.setTimeout(() => {
            indSyncTimer = null;
            runLiveIndicatorSync();
          }, Math.max(50, liveSyncMs - elapsed));
        }
      };

      triggerDeferredLiveSyncRef.current = () => {
        if (!cancelled && pendingIndSync && indSyncTimer === null) {
          indSyncTimer = window.setTimeout(() => {
            indSyncTimer = null;
            runLiveIndicatorSync();
          }, 50);
        }
      };

      let triggerResumeDeltaSync: (() => void) | null = null;
      let lastLiveGapSyncAt = 0;

      const handleVisibilityChange = () => {
        if (typeof document !== 'undefined' && !document.hidden) {
          if (pendingIndSync) {
            runLiveIndicatorSync();
          }
          triggerResumeDeltaSync?.();
        }
      };
      const handleOnline = () => {
        triggerResumeDeltaSync?.();
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', handleOnline);
      }

      // Update default quick qty proportional to coin price
      const knownPrice = useTradeStore.getState().tickers[pane.symbol]?.price;
      if (knownPrice && knownPrice > 0) {
        if (knownPrice >= 10000) setQuickQty('0.01');
        else if (knownPrice >= 1000) setQuickQty('0.1');
        else if (knownPrice >= 50) setQuickQty('1');
        else if (knownPrice >= 1) setQuickQty('10');
        else setQuickQty('1000');
      }

      const mapSingleBarForStyle = (
        arr: Candle[],
        bar: Candle,
        style: ChartPaneConfig['style']
      ) => {
        if (style === 'heikinAshi') {
          const ha = calculateHeikinAshi(arr.slice(-3));
          const hLast = ha[ha.length - 1];
          return {
            time: hLast.time as Time,
            open: hLast.open,
            high: hLast.high,
            low: hLast.low,
            close: hLast.close,
          };
        }
        if (style === 'line' || style === 'area') {
          return { time: bar.time as Time, value: bar.close };
        }
        return {
          time: bar.time as Time,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        };
      };

      const renderLoadedCandles = (
        candles: Candle[],
        meta: { isDemo: boolean; activeExchange?: string; demoReason?: string },
        opts?: { preserveCurrentViewport?: boolean }
      ) => {
        if (cancelled || !chartRef.current || candles.length === 0) return;
        const activeChart = chartRef.current;
        const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id) ?? pane;
        const curStyle = curPane.style;
        const prevCandles = candlesRef.current;
        const prevLen = prevCandles.length;

        if (opts?.preserveCurrentViewport && mainSeriesRef.current && prevLen > 0) {
          const prevRange = activeChart.timeScale().getVisibleLogicalRange();
          const prevAuto = Boolean(activeChart.priceScale('right').options().autoScale);
          const prevPriceRange =
            !prevAuto && !panePercentScaleRef.current
              ? activeChart.priceScale('right').getVisibleRange()
              : null;

          isDemoRef.current = meta.isDemo;
          setPaneIsDemo(meta.isDemo);
          setDemoReason(meta.demoReason ?? null);
          setDemoMode(meta.isDemo);
          if (meta.activeExchange) {
            setActiveExchange(meta.activeExchange);
          }

          const sameHead = candles[0]?.time === prevCandles[0]?.time;
          const prevLast = prevCandles[prevLen - 1];
          const prevLastTime = prevLast?.time;
          const canFastUpdate =
            sameHead &&
            (candles.length === prevLen || candles.length === prevLen + 1) &&
            candles[prevLen - 1]?.time === prevLastTime;

          candlesRef.current = candles;
          if (!canFastUpdate || candleByTimeRef.current.size !== prevLen) {
            candleByTimeRef.current = new Map(candles.map((c) => [c.time, c]));
          } else {
            for (let ci = Math.max(0, prevLen - 1); ci < candles.length; ci += 1) {
              candleByTimeRef.current.set(candles[ci].time, candles[ci]);
            }
          }
          if (!canFastUpdate || candleIndexByTimeRef.current.size !== prevLen) {
            candleIndexByTimeRef.current.clear();
            for (let ci = 0; ci < candles.length; ci += 1) {
              candleIndexByTimeRef.current.set(candles[ci].time, ci);
            }
          } else if (candles.length > prevLen) {
            for (let ci = prevLen; ci < candles.length; ci += 1) {
              candleIndexByTimeRef.current.set(candles[ci].time, ci);
            }
          }
          const last = candles[candles.length - 1] ?? null;
          const prev = candles[candles.length - 2] ?? null;
          const lastConfirmed = resolveLastBarConfirmed(
            candles,
            pane.interval,
            meta.activeExchange ?? activeExchangeRef.current
          );
          setSymbolCandles(pane.symbol, candles, pane.interval, lastConfirmed);
          lastCandleRef.current = last;
          setLastCandle(last);
          setPrevClose(prev?.close ?? null);
          paintOhlcDom(last);
          if (last) lastBarTimeRef.current = last.time;

          if (canFastUpdate) {
            try {
              const tailStart = prevLen - 1;
              for (let i = tailStart; i < candles.length; i += 1) {
                const bar = candles[i];
                mainSeriesRef.current.update(
                  mapSingleBarForStyle(
                    curStyle === 'heikinAshi'
                      ? candles.slice(Math.max(0, i - 2), i + 1)
                      : candles,
                    bar,
                    curStyle
                  ) as never
                );
                const volInd = curPane.indicators.find((ind) => ind.type === 'VOLUME' && ind.visible);
                if (volInd) {
                  const volSeries = indicatorSeriesRef.current.get(volInd.id)?.[0];
                  volSeries?.update({
                    time: bar.time as Time,
                    value: bar.volume,
                    color:
                      bar.close >= bar.open
                        ? 'rgba(8, 153, 129, 0.42)'
                        : 'rgba(242, 54, 69, 0.42)',
                  } as never);
                }
              }
            } catch {
              mainSeriesRef.current.setData(mapCandlesForStyle(candles, curStyle) as never);
            }
            const lastBarChanged =
              !prevLast ||
              !last ||
              prevLast.time !== last.time ||
              prevLast.open !== last.open ||
              prevLast.high !== last.high ||
              prevLast.low !== last.low ||
              prevLast.close !== last.close ||
              prevLast.volume !== last.volume;
            if (
              candles.length > prevLen ||
              (lastBarChanged && hasLiveNonVolumeIndicators(curPane.indicators))
            ) {
              scheduleLiveIndicatorSync(candles.length > prevLen);
            }
            return;
          }

          mainSeriesRef.current.setData(mapCandlesForStyle(candles, curStyle) as never);
          syncIndicatorsAsync(activeChart, candles, curPane.indicators);

          if (prevRange) {
            let shift = 0;
            if (!sameHead) {
              const oldFirstTime = prevCandles[0].time;
              const newIdx = candles.findIndex((c) => c.time === oldFirstTime);
              if (newIdx > 0) shift = newIdx;
            }
            activeChart.timeScale().setVisibleLogicalRange({
              from: prevRange.from + shift,
              to: prevRange.to + shift,
            });
          }
          if (!prevAuto && prevPriceRange) {
            applyPriceScaleState(activeChart, {
              logScale: paneLogScaleRef.current,
              percentScale: panePercentScaleRef.current,
              autoScale: false,
              invertScale: paneInvertScaleRef.current,
              priceRange: prevPriceRange,
            });
          }
          return;
        }

        isDemoRef.current = meta.isDemo;
        setPaneIsDemo(meta.isDemo);
        setDemoReason(meta.demoReason ?? null);
        setDemoMode(meta.isDemo);
        setActiveExchange(meta.activeExchange ?? symbolInfo.exchange);
        candlesRef.current = candles;
        candleByTimeRef.current = new Map(candles.map((c) => [c.time, c]));
        candleIndexByTimeRef.current.clear();
        for (let ci = 0; ci < candles.length; ci += 1) {
          candleIndexByTimeRef.current.set(candles[ci].time, ci);
        }
        setSymbolCandles(
          pane.symbol,
          candles,
          pane.interval,
          resolveLastBarConfirmed(
            candles,
            pane.interval,
            meta.activeExchange ?? symbolInfo.exchange
          )
        );
        const sample = candles[candles.length - 1]?.close ?? 100;

        if (mainSeriesRef.current && mainSeriesStyleRef.current === curStyle) {
          for (const pl of indicatorPriceLinesRef.current) {
            try {
              mainSeriesRef.current.removePriceLine(pl);
            } catch {
              // ignore
            }
          }
          indicatorPriceLinesRef.current = [];
          try {
            markersPluginRef.current?.setMarkers([]);
          } catch {
            // ignore
          }
          mainSeriesRef.current.applyOptions({
            priceFormat: buildMainSeriesPriceFormat(sample, pane.symbol),
          });
          mainSeriesRef.current.setData(mapCandlesForStyle(candles, curStyle) as never);
        } else {
          if (mainSeriesRef.current) {
            const oldSeries = mainSeriesRef.current;
            try {
              markersPluginRef.current?.detach();
            } catch {
              // ignore
            }
            markersPluginRef.current = null;
            for (const fp of fillPrimitivesRef.current) {
              if (fp.series === oldSeries) {
                try {
                  oldSeries.detachPrimitive(fp.primitive);
                } catch {
                  // ignore
                }
              }
            }
            fillPrimitivesRef.current = fillPrimitivesRef.current.filter((fp) => fp.series !== oldSeries);
            for (const lbp of lineBreakPrimitivesRef.current) {
              if (lbp.series === oldSeries) {
                try {
                  oldSeries.detachPrimitive(lbp.primitive);
                } catch {
                  // ignore
                }
              }
            }
            lineBreakPrimitivesRef.current = lineBreakPrimitivesRef.current.filter((lbp) => lbp.series !== oldSeries);
            if (strategyOverlayRef.current?.series === oldSeries) {
              try {
                oldSeries.detachPrimitive(strategyOverlayRef.current.primitive);
              } catch {
                // ignore
              }
              strategyOverlayRef.current = null;
            }
            if (pineDrawingsRef.current?.series === oldSeries) {
              try {
                oldSeries.detachPrimitive(pineDrawingsRef.current.primitive);
              } catch {
                // ignore
              }
              pineDrawingsRef.current = null;
            }
            for (const pl of indicatorPriceLinesRef.current) {
              try {
                oldSeries.removePriceLine(pl);
              } catch {
                // ignore
              }
            }
            indicatorPriceLinesRef.current = [];
            try {
              activeChart.removeSeries(oldSeries);
            } catch {
              // ignore
            }
          }
          const series = createMainSeries(activeChart, curStyle, sample);
          mainSeriesRef.current = series;
          mainSeriesStyleRef.current = curStyle;
          series.setData(mapCandlesForStyle(candles, curStyle) as never);
          setSeriesInstance(series);
        }

        const last = candles[candles.length - 1] ?? null;
        const prev = candles[candles.length - 2] ?? null;
        lastCandleRef.current = last;
        setLastCandle(last);
        setPrevClose(prev?.close ?? null);
        paintOhlcDom(last);
        if (last) lastBarTimeRef.current = last.time;

        syncIndicatorsAsync(activeChart, candles, curPane.indicators);
        loadedSymbolIntervalRef.current = `${pane.symbol}:${pane.interval}`;
        lastLayoutKeyRef.current = `${useTradeStore.getState().activeLayoutId}:${useTradeStore.getState().layoutLoadVersion}`;
        const curPaneAfterLoad = useTradeStore.getState().panes.find((p) => p.id === pane.id) ?? curPane;
        restoreViewportToChart(activeChart, candles, curPaneAfterLoad);
        setLoading(false);
        window.requestAnimationFrame(measurePane0);
      };

      const startBackgroundDeltaSync = (
        cachedEntry: {
          symbol: string;
          interval: Interval;
          candles: Candle[];
          fetchedAt: number;
          activeExchange?: string;
        },
        syncOptions?: { force?: boolean; minTailLimit?: number }
      ) => {
        void syncKlinesDelta(pane.symbol, pane.interval, cachedEntry, syncOptions).then((updated) => {
          if (cancelled || !updated || updated.candles.length === 0) return;
          renderLoadedCandles(
            updated.candles,
            {
              isDemo: false,
              activeExchange: updated.activeExchange,
            },
            { preserveCurrentViewport: true }
          );
        });
      };

      triggerResumeDeltaSync = () => {
        if (cancelled || isDemoRef.current) return;
        const cached = getCachedKlines(pane.symbol, pane.interval);
        if (!cached || cached.candles.length === 0) return;
        startBackgroundDeltaSync(cached);
      };

      // Path A: L1 RAM HIT — instant 0ms render, no loading overlay
      const ramHit = getCachedKlines(pane.symbol, pane.interval);
      if (ramHit && ramHit.candles.length > 0) {
        setLoading(false);
        const patched = patchCandlesWithLiveTicker(ramHit.candles, pane.symbol, pane.interval);
        renderLoadedCandles(patched, {
          isDemo: false,
          activeExchange: ramHit.activeExchange,
        });
        startBackgroundDeltaSync(ramHit);
      } else {
        // Path B: L1 RAM MISS — delay spinner 120ms so L2 disk hits never flash Loading...
        loadingTimer = window.setTimeout(() => {
          if (!cancelled) setLoading(true);
        }, 120);

        void (async () => {
          const diskHit = await readDiskCachedKlines(pane.symbol, pane.interval);
          if (cancelled) return;
          if (diskHit && diskHit.candles.length > 0) {
            if (loadingTimer !== null) {
              window.clearTimeout(loadingTimer);
              loadingTimer = null;
            }
            const patched = patchCandlesWithLiveTicker(diskHit.candles, pane.symbol, pane.interval);
            renderLoadedCandles(patched, {
              isDemo: false,
              activeExchange: diskHit.activeExchange,
            });
            startBackgroundDeltaSync(diskHit);
            return;
          }

          const netRes = await fetchKlines(pane.symbol, pane.interval, 500);
          if (cancelled) return;
          if (loadingTimer !== null) {
            window.clearTimeout(loadingTimer);
            loadingTimer = null;
          }
          renderLoadedCandles(netRes.candles, {
            isDemo: netRes.isDemo,
            activeExchange: netRes.activeExchange,
            demoReason: netRes.demoReason,
          });
        })();
      }

      // Debounce WS subscription slightly so rapid arrow-key browsing doesn't thrash sockets
      wsTimer = window.setTimeout(() => {
        if (cancelled) return;
        unsubWs = klineWS.subscribe(pane.symbol, pane.interval, (liveCandle, isClosed, isDemoTick) => {
          if (cancelled || !mainSeriesRef.current || candlesRef.current.length === 0 || isDemoRef.current || isDemoTick) return;
          const arr = candlesRef.current;
          const last = arr[arr.length - 1];
          if (liveCandle.time < last.time) return;

          const isBarClose = liveCandle.time > last.time;
          const isSameBar = liveCandle.time === last.time;
          const prevBarHigh = isSameBar ? last.high : undefined;
          const prevBarLow = isSameBar ? last.low : undefined;
          const candleChanged =
            isBarClose ||
            Boolean(isClosed) ||
            liveCandle.open !== last.open ||
            liveCandle.high !== last.high ||
            liveCandle.low !== last.low ||
            liveCandle.close !== last.close ||
            liveCandle.volume !== last.volume;
          if (isClosed) {
            lastClosedBarTimeRef.current = liveCandle.time;
            if (liveUnconfirmedBarTimeRef.current === liveCandle.time) {
              liveUnconfirmedBarTimeRef.current = 0;
            }
          } else {
            liveUnconfirmedBarTimeRef.current = liveCandle.time;
          }
          if (liveCandle.time === last.time) {
            arr[arr.length - 1] = liveCandle;
          } else {
            const step = INTERVAL_SECONDS[pane.interval];
            const timeDelta = liveCandle.time - last.time;
            arr.push(liveCandle);
            candleIndexByTimeRef.current.set(liveCandle.time, arr.length - 1);
            setPrevClose(last.close);
            if (
              pane.interval !== '1M' &&
              timeDelta > step &&
              Date.now() - lastLiveGapSyncAt >= 15_000
            ) {
              lastLiveGapSyncAt = Date.now();
              const gapBars = Math.floor(timeDelta / step);
              const cached = getCachedKlines(pane.symbol, pane.interval);
              if (cached && cached.candles.length > 0) {
                startBackgroundDeltaSync(
                  cached,
                  gapBars <= 240 ? { force: true, minTailLimit: gapBars + 10 } : undefined
                );
              }
            }
          }
          candleByTimeRef.current.set(liveCandle.time, liveCandle);
          const hadLastCandle = lastCandleRef.current !== null;
          lastCandleRef.current = liveCandle;
          lastBarTimeRef.current = liveCandle.time;
          setSymbolCandles(
            pane.symbol,
            arr,
            pane.interval,
            resolveLastBarConfirmed(arr, pane.interval, activeExchangeRef.current)
          );
          if (hoveredCandleTimeRef.current === null || hoveredCandleTimeRef.current === liveCandle.time) {
            paintOhlcDom(liveCandle);
          }

          const stNow = useTradeStore.getState();
          const curPane = stNow.panes.find((p) => p.id === pane.id);
          const nowTs = Date.now();
          const hasOpenPaperPos =
            !(isAdminRef.current && stNow.tradingBroker === 'binance') &&
            stNow.positions.some((p) => p.symbol === pane.symbol);
          if (
            isBarClose ||
            !hadLastCandle ||
            (hasOpenPaperPos && nowTs - lastCandleReactStateTsRef.current >= 250)
          ) {
            lastCandleReactStateTsRef.current = nowTs;
            setLastCandle(liveCandle);
          }

          const curStyle = curPane?.style ?? pane.style;
          const mapped = mapSingleBarForStyle(arr, liveCandle, curStyle);
          try {
            mainSeriesRef.current.update(mapped as never);
          } catch {
            // ignore
          }

          // Update volume bar live
          const volInd = curPane?.indicators.find((i) => i.type === 'VOLUME' && i.visible);
          if (volInd) {
            const volSeries = indicatorSeriesRef.current.get(volInd.id)?.[0];
            volSeries?.update({
              time: liveCandle.time as Time,
              value: liveCandle.volume,
              color:
                liveCandle.close >= liveCandle.open
                  ? 'rgba(8, 153, 129, 0.42)'
                  : 'rgba(242, 54, 69, 0.42)',
            } as never);
          }

          if (
            candleChanged &&
            curPane &&
            (isBarClose || Boolean(isClosed) || nowTs - mtfTailUpdatedAtRef.current >= 2000)
          ) {
            const neededMtf = new Set<string>();
            for (const ind of curPane.indicators) {
              if (!ind.visible || ind.type !== 'PINE' || !ind.pineCode) continue;
              for (const tf of extractRequestedTimeframes(ind.pineCode, ind.pineInputs)) {
                if (tf !== pane.interval) neededMtf.add(tf);
              }
            }
            if (neededMtf.size > 0) {
              mtfTailUpdatedAtRef.current = nowTs;
              const paneStep = INTERVAL_SECONDS[pane.interval];
              const symUpper = pane.symbol.toUpperCase();
              for (const tf of neededMtf) {
                const mtfKey = `${symUpper}:${tf}`;
                const htfArr = mtfCandlesRef.current.get(mtfKey);
                const tfStep = INTERVAL_SECONDS[tf as Interval];
                if (!htfArr || htfArr.length === 0 || !tfStep) continue;
                const htfLast = htfArr[htfArr.length - 1];
                if (tfStep > paneStep && tf !== '1M') {
                  if (liveCandle.time >= htfLast.time && liveCandle.time < htfLast.time + tfStep) {
                    const nextHigh = Math.max(htfLast.high, liveCandle.high);
                    const nextLow = Math.min(htfLast.low, liveCandle.low);
                    const nextClose = liveCandle.close;
                    if (
                      nextHigh !== htfLast.high ||
                      nextLow !== htfLast.low ||
                      nextClose !== htfLast.close
                    ) {
                      const nextHtf = htfArr.slice();
                      nextHtf[nextHtf.length - 1] = {
                        ...htfLast,
                        high: nextHigh,
                        low: nextLow,
                        close: nextClose,
                      };
                      mtfCandlesRef.current.set(mtfKey, nextHtf);
                    }
                  } else if (
                    liveCandle.time >= htfLast.time + tfStep &&
                    !mtfInflightRef.current.has(mtfKey) &&
                    nowTs - (mtfFetchedAtRef.current.get(mtfKey) ?? 0) >= 15_000
                  ) {
                    fetchAndStoreMtf(pane.symbol, tf as Interval, () => cancelled);
                  }
                } else if (
                  tfStep < paneStep &&
                  !mtfInflightRef.current.has(mtfKey) &&
                  nowTs - (mtfFetchedAtRef.current.get(mtfKey) ?? 0) >=
                    Math.max(30_000, Math.min(tfStep * 1000, 60_000))
                ) {
                  fetchAndStoreMtf(pane.symbol, tf as Interval, () => cancelled);
                }
              }
            }
          }

          if (candleChanged) {
            scheduleLiveIndicatorSync(isBarClose || Boolean(isClosed));
          }

          // Feed live tick to alerts/paper trading
          const st = useTradeStore.getState();
          const timeOffsetSec =
            activeExchangeRef.current === 'MT5' ? getMt5BridgeStatus().utcOffsetSec : 0;
          st.processPriceTick(pane.symbol, liveCandle.close, {
            time: liveCandle.time,
            open: liveCandle.open,
            high: liveCandle.high,
            low: liveCandle.low,
            close: liveCandle.close,
            prevHigh: prevBarHigh,
            prevLow: prevBarLow,
            timeOffsetSec,
          });
          const nowEval = Date.now();
          if (isBarClose || Boolean(isClosed) || nowEval - lastAlertEvalRef.current >= 1500) {
            lastAlertEvalRef.current = nowEval;
            const hasIndAlert = st.alerts.some(
              (a) =>
                a.active &&
                a.symbol === pane.symbol &&
                isIndicatorOrStrategyAlert(a) &&
                (a.interval === undefined || a.interval === pane.interval)
            );
            if (hasIndAlert) {
              void precomputePineEvalsForAlerts(
                st.alerts,
                pane.symbol,
                pane.interval,
                arr,
                isBarClose
              ).then((precomputed) => {
                if (precomputed === null) return;
                useTradeStore
                  .getState()
                  .evaluateIndicatorAlertsForCandles(
                    pane.symbol,
                    pane.interval,
                    arr,
                    isBarClose,
                    precomputed
                  );
              });
            }
            const hasAutoBot = st.autoTradeBots.some(
              (b) => b.enabled && b.symbol === pane.symbol && b.interval === pane.interval
            );
            if (hasAutoBot) {
              void evaluateAndExecuteAutoTradeBots(pane.symbol, pane.interval, arr, isBarClose);
            }
          }
        });
      }, 100);

      return () => {
        cancelled = true;
        liveSyncJobSeqRef.current += 1;
        syncSeqRef.current += 1;
        fullSyncInFlightRef.current = false;
        triggerDeferredLiveSyncRef.current = null;
        clearPineWorkerPane(pane.id);
        if (loadingTimer !== null) window.clearTimeout(loadingTimer);
        if (wsTimer !== null) window.clearTimeout(wsTimer);
        if (indSyncTimer !== null) window.clearTimeout(indSyncTimer);
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', handleOnline);
        }
        unsubWs?.();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pane.symbol, pane.interval]);

    // Recreate main series when chart style changes
    useEffect(() => {
      const chart = chartRef.current;
      const candles = candlesRef.current;
      if (!chart || candles.length === 0) return;
      const prevRange = chart.timeScale().getVisibleLogicalRange();
      const prevAutoScale = Boolean(chart.priceScale('right').options().autoScale);
      const prevPriceRange =
        !prevAutoScale && !panePercentScaleRef.current
          ? chart.priceScale('right').getVisibleRange()
          : null;
      if (mainSeriesRef.current) {
        const oldSeries = mainSeriesRef.current;
        try {
          markersPluginRef.current?.detach();
        } catch {
          // ignore
        }
        markersPluginRef.current = null;
        for (const fp of fillPrimitivesRef.current) {
          if (fp.series === oldSeries) {
            try {
              oldSeries.detachPrimitive(fp.primitive);
            } catch {
              // ignore
            }
          }
        }
        fillPrimitivesRef.current = fillPrimitivesRef.current.filter((fp) => fp.series !== oldSeries);
        for (const lbp of lineBreakPrimitivesRef.current) {
          if (lbp.series === oldSeries) {
            try {
              oldSeries.detachPrimitive(lbp.primitive);
            } catch {
              // ignore
            }
          }
        }
        lineBreakPrimitivesRef.current = lineBreakPrimitivesRef.current.filter((lbp) => lbp.series !== oldSeries);
        if (strategyOverlayRef.current?.series === oldSeries) {
          try {
            oldSeries.detachPrimitive(strategyOverlayRef.current.primitive);
          } catch {
            // ignore
          }
          strategyOverlayRef.current = null;
        }
        if (pineDrawingsRef.current?.series === oldSeries) {
          try {
            oldSeries.detachPrimitive(pineDrawingsRef.current.primitive);
          } catch {
            // ignore
          }
          pineDrawingsRef.current = null;
        }
        for (const pl of indicatorPriceLinesRef.current) {
          try {
            oldSeries.removePriceLine(pl);
          } catch {
            // ignore
          }
        }
        indicatorPriceLinesRef.current = [];
        try {
          chart.removeSeries(oldSeries);
        } catch {
          // ignore
        }
      }
      const series = createMainSeries(chart, pane.style, candles[candles.length - 1].close);
      mainSeriesRef.current = series;
      mainSeriesStyleRef.current = pane.style;
      series.setData(mapCandlesForStyle(candles, pane.style) as never);
      setSeriesInstance(series);
      syncIndicatorsAsync(chart, candles, pane.indicators);
      if (prevRange) chart.timeScale().setVisibleLogicalRange(prevRange);
      if (!prevAutoScale && prevPriceRange) {
        applyPriceScaleState(chart, {
          logScale: paneLogScaleRef.current,
          percentScale: panePercentScaleRef.current,
          autoScale: false,
          invertScale: paneInvertScaleRef.current,
          priceRange: prevPriceRange,
        });
      }
      window.requestAnimationFrame(measurePane0);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pane.style]);

    // Re-sync indicators when indicators array changes
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart || candlesRef.current.length === 0) return;
      syncIndicatorsAsync(chart, candlesRef.current, pane.indicators);
    }, [pane.indicators, oscillatorKey, syncIndicatorsAsync]);

    // Re-sync strategy overlays when Strategy Tester testing period changes
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart || candlesRef.current.length === 0) return;
      const hasStrategy = paneIndicatorsRef.current.some(
        (ind) =>
          ind.type === 'STRAT_MA_CROSS' ||
          ind.type === 'STRAT_RSI' ||
          ind.type === 'STRAT_SUPERTREND' ||
          ind.type === 'STRAT_BB' ||
          (ind.type === 'PINE' && Boolean(ind.pineCode && parsePineHeader(ind.pineCode).isStrategy))
      );
      if (!hasStrategy) return;
      syncIndicatorsAsync(chart, candlesRef.current, paneIndicatorsRef.current);
    }, [strategyTestingPeriod, syncIndicatorsAsync]);

    // Prefetch multi-timeframe candles requested by active Pine indicators (request.security)
    useEffect(() => {
      let cancelled = false;
      const sym = pane.symbol;
      const symUpper = sym.toUpperCase();
      const neededTfs = new Set<string>();
      for (const ind of pane.indicators) {
        if (!ind.visible || ind.type !== 'PINE' || !ind.pineCode) continue;
        for (const tf of extractRequestedTimeframes(ind.pineCode, ind.pineInputs)) {
          if (tf !== pane.interval) neededTfs.add(tf);
        }
      }
      // Prune stale MTF entries no longer requested by any active Pine indicator on this symbol
      const activeMtfKeys = new Set<string>();
      neededTfs.forEach((tf) => activeMtfKeys.add(`${symUpper}:${tf}`));
      mtfCandlesRef.current.forEach((_v, k) => {
        if (!activeMtfKeys.has(k)) mtfCandlesRef.current.delete(k);
      });
      mtfFetchedAtRef.current.forEach((_v, k) => {
        if (!activeMtfKeys.has(k)) mtfFetchedAtRef.current.delete(k);
      });
      if (neededTfs.size === 0) return;

      const nowSec = Math.floor(Date.now() / 1000);
      const nowMs = Date.now();
      const toFetch: Interval[] = [];
      for (const tf of neededTfs) {
        const key = `${symUpper}:${tf}`;
        const existing = getSymbolCandles(sym, tf as Interval)?.candles;
        const tfStep = INTERVAL_SECONDS[tf as Interval] ?? 3600;
        const lastExistingTime = existing?.[existing.length - 1]?.time ?? 0;
        const isStale =
          existing &&
          existing.length > 0 &&
          nowSec >= lastExistingTime + tfStep &&
          nowMs - (mtfFetchedAtRef.current.get(key) ?? 0) >= 15_000;
        if (existing && existing.length >= 250) {
          if (mtfCandlesRef.current.get(key) !== existing) {
            mtfCandlesRef.current.set(key, existing);
          }
          if (!isStale) continue;
        }
        toFetch.push(tf as Interval);
      }
      if (toFetch.length > 0) {
        void Promise.allSettled(
          toFetch.map((tf) => fetchSingleMtfNoSync(sym, tf, () => cancelled))
        ).then((outcomes) => {
          if (cancelled) return;
          if (outcomes.some((o) => o.status === 'fulfilled' && o.value)) {
            const chart = chartRef.current;
            if (chart && candlesRef.current.length > 0) {
              syncIndicatorsAsync(chart, candlesRef.current, paneIndicatorsRef.current);
            }
          }
        });
      }
      return () => {
        cancelled = true;
      };
    }, [pane.symbol, pane.interval, pane.indicators, fetchSingleMtfNoSync, syncIndicatorsAsync]);

    // Sync extended historical candles (e.g., from Strategy Tester "Load history") into this pane
    useEffect(() => {
      const symUpper = pane.symbol.toUpperCase();
      return subscribeCandles((sym, tf) => {
        if (sym !== symUpper) return;
        const regCandles = getSymbolCandles(pane.symbol, tf)?.candles;
        if (!regCandles || regCandles.length === 0) return;

        if (tf === pane.interval) {
          const cur = candlesRef.current;
          if (cur.length === 0 || regCandles === cur) return;
          const curFirstTime = cur[0].time;
          if (regCandles[0].time >= curFirstTime) return;

          const mergedMap = new Map<number, Candle>();
          for (const c of regCandles) mergedMap.set(c.time, c);
          for (const c of cur) mergedMap.set(c.time, c);
          const merged = Array.from(mergedMap.values()).sort((a, b) => a.time - b.time);
          const shift = merged.findIndex((c) => c.time === curFirstTime);
          if (shift <= 0) return;

          candlesRef.current = merged;
          candleByTimeRef.current = new Map(merged.map((c) => [c.time, c]));
          candleIndexByTimeRef.current.clear();
          for (let ci = 0; ci < merged.length; ci += 1) {
            candleIndexByTimeRef.current.set(merged[ci].time, ci);
          }

          const activeChart = chartRef.current;
          const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
          if (activeChart && curPane && mainSeriesRef.current) {
            const prevRange = activeChart.timeScale().getVisibleLogicalRange();
            mainSeriesRef.current.setData(mapCandlesForStyle(merged, curPane.style) as never);
            syncIndicatorsAsync(activeChart, merged, curPane.indicators);
            if (prevRange) {
              activeChart.timeScale().setVisibleLogicalRange({
                from: prevRange.from + shift,
                to: prevRange.to + shift,
              });
            }
          }
          return;
        }

        const mtfKey = `${symUpper}:${tf}`;
        const prevMtf = mtfCandlesRef.current.get(mtfKey);
        let isRelevant = false;
        for (const ind of paneIndicatorsRef.current) {
          if (!ind.visible || ind.type !== 'PINE' || !ind.pineCode) continue;
          if (extractRequestedTimeframes(ind.pineCode, ind.pineInputs).includes(tf)) {
            isRelevant = true;
            break;
          }
        }
        const changed =
          !prevMtf ||
          regCandles.length !== prevMtf.length ||
          regCandles[0]?.time !== prevMtf[0]?.time ||
          regCandles[regCandles.length - 1]?.time !== prevMtf[prevMtf.length - 1]?.time ||
          regCandles[regCandles.length - 1]?.close !== prevMtf[prevMtf.length - 1]?.close;
        if (isRelevant && prevMtf !== regCandles && changed) {
          mtfCandlesRef.current.set(mtfKey, regCandles);
          const activeChart = chartRef.current;
          if (activeChart && candlesRef.current.length > 0) {
            const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
            if (curPane) {
              syncIndicatorsAsync(activeChart, candlesRef.current, curPane.indicators);
            }
          }
        }
      });
    }, [pane.id, pane.symbol, pane.interval, syncIndicatorsAsync]);

    const applyRangeShortcut = (label: string, seconds: number | 'all') => {
      setActiveRange(label);
      const chart = chartRef.current;
      const arr = candlesRef.current;
      if (!chart || arr.length === 0) return;
      if (seconds === 'all') {
        chart.timeScale().fitContent();
        scheduleViewportSave();
        return;
      }
      const last = arr[arr.length - 1].time;
      const targetStart = last - seconds;
      const fromIdx = arr.findIndex((c) => c.time >= targetStart);
      if (fromIdx <= 0) {
        chart.timeScale().fitContent();
      } else {
        chart.timeScale().setVisibleLogicalRange({
          from: fromIdx,
          to: arr.length + 6,
        });
      }
      scheduleViewportSave();
    };

    const shown = lastCandle;
    const changeVal = shown ? shown.close - shown.open : 0;
    const changePct = shown && shown.open > 0 ? (changeVal / shown.open) * 100 : 0;
    const isUp = changeVal >= 0;
    const changeText = `${isUp ? '+' : ''}${formatPrice(changeVal, pane.symbol)} (${isUp ? '+' : ''}${changePct.toFixed(2)}%)`;
    const livePrice = lastCandle?.close ?? liveTickerPrice ?? 0;

    const subPaneIdSet = new Set(subPaneInds.map((sp) => sp.indicatorId));
    const mainLegendIndicators = pane.indicators.filter((ind) => !subPaneIdSet.has(ind.id));

    const renderIndicatorChip = (ind: IndicatorConfig) => {
      void indicatorMetaVersion;
      const parts = getIndicatorLegendParts(ind);
      const tracks = indicatorValuesRef.current.get(ind.id) ?? [];
      const isMoreOpen = openMoreIndId === ind.id;
      const isHiddenTf = !isIndicatorVisibleOnInterval(ind, pane.interval);
      const isStrat = isStrategyIndicator(ind);
      const matchedAutoBot = isStrat
        ? autoTradeBots.find(
            (b) =>
              b.indicatorId === ind.id &&
              b.symbol === pane.symbol &&
              b.interval === pane.interval
          )
        : undefined;
      const dim = !ind.visible || isHiddenTf;
      const actionBtnCls =
        'flex h-[24px] w-[24px] items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--tv-bg-hover)]';

      return (
        <div
          key={ind.id}
          className={`group/ind relative flex min-h-[24px] w-fit items-center gap-2 rounded-[6px] px-1.5 py-0.5 text-[13px] font-normal leading-[16px] transition-colors ${
            isMoreOpen
              ? 'border border-[var(--tv-border)] bg-[var(--tv-bg-elevated)]'
              : 'border border-transparent hover:border-[var(--tv-border)] hover:bg-[var(--tv-bg-elevated)]'
          }`}
          style={{
            backgroundColor: isMoreOpen
              ? theme === 'dark'
                ? 'rgba(19, 19, 19, 0.96)'
                : 'rgba(255, 255, 255, 0.96)'
              : theme === 'dark'
              ? 'rgba(19, 23, 34, 0.6)'
              : 'rgba(255, 255, 255, 0.72)',
          }}
          data-testid={`indicator-chip-${ind.type}`}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="font-normal"
              style={{
                color: dim ? 'var(--tv-text-muted)' : 'var(--tv-text-bright)',
              }}
            >
              {parts.title}
            </span>
            {parts.inputs && (
              <span
                className="text-[13px] font-normal"
                style={{
                  color: dim ? 'var(--tv-text-muted)' : 'var(--tv-text-secondary)',
                }}
              >
                {parts.inputs}
              </span>
            )}
            {matchedAutoBot && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditAutoTradeBotModal(matchedAutoBot.id);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: matchedAutoBot.enabled
                    ? 'rgba(8, 153, 129, 0.2)'
                    : 'rgba(120, 123, 134, 0.22)',
                  color: matchedAutoBot.enabled ? '#089981' : 'var(--tv-text-secondary)',
                }}
                title={`Auto-Trade ${matchedAutoBot.enabled ? 'RUNNING' : 'PAUSED'} — click to configure`}
                data-testid={`indicator-auto-badge-${ind.id}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${matchedAutoBot.enabled ? 'animate-pulse' : ''}`}
                  style={{
                    backgroundColor: matchedAutoBot.enabled ? '#089981' : '#787B86',
                  }}
                />
                {matchedAutoBot.enabled ? 'AUTO' : 'AUTO OFF'}
              </button>
            )}
          </div>

          {ind.type === 'VOLUME' && shown && !dim && ind.showStatusLineValues !== false && (
            <span
              ref={volRef}
              className="tabular-nums text-[13px] font-normal"
              style={{
                color: shown.close >= shown.open ? 'var(--tv-up)' : 'var(--tv-down)',
              }}
            >
              {formatVolume(shown.volume)}
            </span>
          )}

          {ind.type !== 'VOLUME' &&
            !dim &&
            ind.showStatusLineValues !== false &&
            tracks.length > 0 && (
              <div className="flex items-center gap-2 tabular-nums text-[13px] font-normal">
                {tracks.map((tr) => (
                  <span
                    key={tr.domKey}
                    ref={(el) => {
                      if (el) legendValueDomRefs.current.set(tr.domKey, el);
                      else legendValueDomRefs.current.delete(tr.domKey);
                    }}
                    style={{ color: tr.color }}
                  >
                    {tr.sparse && !tr.hasValueAtLastBar
                      ? '∅'
                      : Number.isFinite(tr.lastValue)
                      ? tr.isVolumeFormat
                        ? formatVolume(tr.lastValue)
                        : tr.lastValue.toFixed(tr.precision)
                      : ''}
                  </span>
                ))}
              </div>
            )}

          {isHiddenTf && (
            <span
              className="rounded px-1 text-[10px]"
              style={{
                backgroundColor: 'var(--tv-bg-hover)',
                color: 'var(--tv-text-muted)',
              }}
              title="Hidden on this timeframe by Visibility settings"
            >
              TF hidden
            </span>
          )}

          {/* Large TradingView-style action icons on hover */}
          <div
            className={`items-center gap-0.5 pl-1 ${
              isMoreOpen ? 'flex' : 'hidden group-hover/ind:flex'
            }`}
            style={{ color: 'var(--tv-text-bright)' }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={actionBtnCls}
              onClick={() => toggleIndicatorVisibility(pane.id, ind.id)}
              title={ind.visible ? 'Hide' : 'Show'}
            >
              {ind.visible ? <Eye size={15} strokeWidth={1.4} /> : <EyeOff size={15} strokeWidth={1.4} />}
            </button>
            <button
              type="button"
              className={actionBtnCls}
              onClick={() => setEditingIndicator({ paneId: pane.id, indicatorId: ind.id })}
              title="Settings"
              data-testid={`indicator-settings-btn-${ind.type}`}
            >
              <Settings size={15} strokeWidth={1.4} />
            </button>
            <button
              type="button"
              className={actionBtnCls}
              onClick={() => {
                if (ind.type === 'PINE' && ind.pineCode) {
                  openPineEditor({
                    scriptId: ind.pineScriptId?.startsWith('community:')
                      ? null
                      : (ind.pineScriptId ?? null),
                    name: ind.pineName || 'Pine Script',
                    code: ind.pineCode,
                  });
                } else {
                  openPineEditor({
                    scriptId: null,
                    name: `${parts.title} (Copy)`,
                    code: getBuiltinIndicatorPinePreview(ind),
                  });
                }
              }}
              title="Source code (Pine Editor)"
            >
              <Code2 size={15} strokeWidth={1.4} />
            </button>
            <button
              type="button"
              className={actionBtnCls}
              onClick={() => removeIndicator(pane.id, ind.id)}
              title="Remove"
            >
              <Trash2 size={15} strokeWidth={1.4} />
            </button>
            <div className="relative">
              <button
                type="button"
                className={actionBtnCls}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMoreIndId(isMoreOpen ? null : ind.id);
                }}
                title="More"
              >
                <MoreHorizontal size={15} strokeWidth={1.4} />
              </button>
              {isMoreOpen && (
                <div
                  className="tv-modal-enter absolute left-0 top-[30px] z-50 w-[290px] rounded-lg py-1 text-[12.5px]"
                  style={{
                    backgroundColor: 'var(--tv-bg-elevated)',
                    border: '1px solid var(--tv-border-strong)',
                    boxShadow: 'var(--tv-shadow)',
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                    onClick={() => {
                      openAlertModal(
                        lastCandleRef.current?.close ??
                          useTradeStore.getState().tickers[pane.symbol]?.price ??
                          null,
                        {
                        symbol: pane.symbol,
                        interval: pane.interval,
                        sourcePaneId: pane.id,
                        sourceIndicatorId: ind.id,
                      });
                      setOpenMoreIndId(null);
                    }}
                    data-testid={`indicator-add-alert-${ind.id}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <AlertClockIcon size={16} className="shrink-0" />
                      <span className="truncate">
                        Add alert on {parts.title}
                        {parts.inputs ? ` (${parts.inputs})` : ''}...
                      </span>
                    </span>
                    <span
                      className="shrink-0 text-[11px]"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      Alt + A
                    </span>
                  </button>
                  {isStrat && (
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                      onClick={() => {
                        if (matchedAutoBot) {
                          openEditAutoTradeBotModal(matchedAutoBot.id);
                        } else {
                          openAutoTradeModal({
                            symbol: pane.symbol,
                            interval: pane.interval,
                            sourcePaneId: pane.id,
                            sourceIndicatorId: ind.id,
                          });
                        }
                        setOpenMoreIndId(null);
                      }}
                      data-testid={`indicator-auto-trade-${ind.id}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Bot size={15} className="shrink-0" style={{ color: '#089981' }} />
                        <span className="truncate">
                          {matchedAutoBot
                            ? `Auto-Trade settings (${matchedAutoBot.enabled ? 'ON' : 'OFF'})...`
                            : `Auto-Trade on ${parts.title}...`}
                        </span>
                      </span>
                      {matchedAutoBot && (
                        <span
                          className="shrink-0 rounded px-1 py-0.5 text-[9.5px] font-bold uppercase"
                          style={{
                            backgroundColor: matchedAutoBot.enabled
                              ? 'rgba(8, 153, 129, 0.2)'
                              : 'rgba(120, 123, 134, 0.2)',
                            color: matchedAutoBot.enabled ? '#089981' : 'var(--tv-text-secondary)',
                          }}
                        >
                          {matchedAutoBot.enabled ? 'ON' : 'OFF'}
                        </span>
                      )}
                    </button>
                  )}
                  <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                    onClick={() => {
                      duplicateIndicator(pane.id, ind.id);
                      setOpenMoreIndId(null);
                    }}
                  >
                    <Copy size={14} />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                    onClick={() => {
                      resetIndicatorSettings(pane.id, ind.id);
                      setOpenMoreIndId(null);
                    }}
                  >
                    <RotateCcw size={14} />
                    Reset settings
                  </button>
                  <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-down-bg)]"
                    style={{ color: 'var(--tv-down)' }}
                    onClick={() => {
                      removeIndicator(pane.id, ind.id);
                      setOpenMoreIndId(null);
                    }}
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    };

    return (
      <div
        className="relative flex h-full w-full flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--tv-bg-canvas)',
          borderRadius: '4px',
          outline:
            showActiveBorder && isActive
              ? '1px solid var(--tv-accent)'
              : '1px solid transparent',
          outlineOffset: '-1px',
        }}
        onMouseDown={() => {
          if (!isActive) setActivePaneId(pane.id);
          if (openMoreIndId !== null) setOpenMoreIndId(null);
          if (Date.now() - lastTouchDrawingSelectTsRef.current < 450) return;
          const st = useTradeStore.getState();
          if (st.activeTool === 'cursor' && st.selectedDrawingId !== null) {
            st.setSelectedDrawingId(null);
          }
        }}
        onTouchStart={() => {
          if (!isActive) setActivePaneId(pane.id);
          if (openMoreIndId !== null) setOpenMoreIndId(null);
          const st = useTradeStore.getState();
          if (st.activeTool === 'cursor' && st.selectedDrawingId !== null) {
            st.setSelectedDrawingId(null);
          }
        }}
        data-testid={`chart-pane-${pane.id}`}
      >
        {/* Main Chart Container */}
        <div
          className="relative min-h-0 flex-1 overflow-hidden"
          onMouseLeave={() => {
            hoveredCandleTimeRef.current = null;
            scheduleOhlcPaint(lastCandleRef.current);
          }}
          onPointerDown={() => {
            isPointerDownInChartRef.current = true;
          }}
          onDoubleClick={() => window.requestAnimationFrame(syncAutoScaleFromChart)}
          onWheel={() => {
            lastWheelZoomAtRef.current = Date.now();
            window.requestAnimationFrame(syncAutoScaleFromChart);
          }}
        >
          <div ref={containerRef} className="h-full w-full" />

          {/* Interactive MT5-style Trading Lines & Right-Click Limit Order Overlay */}
          <ChartTradingOverlay
            chart={chartInstance}
            chartRef={chartRef}
            mainSeries={seriesInstance}
            chartContainerRef={containerRef}
            candlesRef={candlesRef}
            symbol={pane.symbol}
            interval={pane.interval}
            chartStyle={pane.style}
            theme={theme}
            livePrice={livePrice}
            onActivatePane={handleActivatePane}
          />

          {/* Canvas2D Drawing Interaction Controller (rendering runs inside Lightweight Charts primitive) */}
          <DrawingOverlay
            chart={chartInstance}
            chartRef={chartRef}
            mainSeries={seriesInstance}
            chartContainerRef={containerRef}
            candlesRef={candlesRef}
            symbol={pane.symbol}
            interval={pane.interval}
            chartStyle={pane.style}
            theme={theme}
            effectiveTimezone={effectiveTimezone}
            width={pane0Size.width}
            height={pane0Size.height}
            onActivatePane={handleActivatePane}
            onTouchDrawingSelect={handleTouchDrawingSelect}
          />

          {/* FTMO Restricted Economic Events Overlay (Forex & Gold/XAU only) */}
          {ftmoCurrencies.length > 0 && (
            <FtmoCalendarOverlay
              chart={chartInstance}
              candlesRef={candlesRef}
              events={ftmoEvents}
              interval={pane.interval}
              theme={theme}
              effectiveTimezone={effectiveTimezone}
              chartInsets={chartInsets}
              paneWidth={pane0Size.width}
              enabled={showFtmoEvents}
            />
          )}

          {/* Top-Left TradingView Legend */}
          <div className="pointer-events-none absolute left-2 top-1.5 z-20 flex max-w-[calc(100%-78px)] flex-col gap-1 md:left-2.5 md:top-2 md:max-w-[calc(100%-90px)]">
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded px-1 py-0.5"
              style={{
                backgroundColor:
                  theme === 'dark' ? 'rgba(19, 23, 34, 0.62)' : 'rgba(255, 255, 255, 0.78)',
              }}
            >
              <div className="flex items-center gap-1.5 text-[14px] font-normal leading-[18px] md:text-[16px] md:leading-[20px]">
                <SymbolLogo info={symbolInfo} size={18} ringColor="var(--tv-bg-panel)" />
                <span className="font-semibold md:font-normal" style={{ color: 'var(--tv-text-bright)' }}>
                  {pane.symbol}
                </span>
                <span className="hidden md:inline" style={{ color: 'var(--tv-text-secondary)' }}>·</span>
                <span className="hidden md:inline" style={{ color: 'var(--tv-text-bright)' }}>
                  {INTERVAL_LABELS[pane.interval]}
                </span>
                <span className="hidden md:inline" style={{ color: 'var(--tv-text-secondary)' }}>·</span>
                <span className="hidden md:inline" style={{ color: 'var(--tv-text-bright)' }}>
                  {activeExchange}
                </span>
                <span
                  className="inline-flex h-[16px] w-[16px] items-center justify-center rounded-full md:h-[18px] md:w-[18px]"
                  style={{
                    backgroundColor: paneIsDemo
                      ? 'rgba(255, 152, 0, 0.2)'
                      : 'rgba(34, 171, 148, 0.2)',
                  }}
                  title={paneIsDemo ? (demoReason ?? 'Simulated fallback data') : `Live ${activeExchange} feed`}
                >
                  <span
                    className="h-[6px] w-[6px] rounded-full md:h-[7px] md:w-[7px]"
                    style={{ backgroundColor: paneIsDemo ? '#FF9800' : '#089981' }}
                  />
                </span>
              </div>

              {shown && (
                <div className={`${mobileLegendExpanded ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-x-2 text-[12px] font-normal leading-[16px] tabular-nums md:text-[13px]`}>
                  <span className="inline-flex items-center gap-0.5">
                    <span style={{ color: 'var(--tv-text-secondary)' }}>O</span>
                    <span ref={oRef} style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}>
                      {formatPrice(shown.open, pane.symbol)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <span style={{ color: 'var(--tv-text-secondary)' }}>H</span>
                    <span ref={hRef} style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}>
                      {formatPrice(shown.high, pane.symbol)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <span style={{ color: 'var(--tv-text-secondary)' }}>L</span>
                    <span ref={lRef} style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}>
                      {formatPrice(shown.low, pane.symbol)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <span style={{ color: 'var(--tv-text-secondary)' }}>C</span>
                    <span ref={cRef} style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}>
                      {formatPrice(shown.close, pane.symbol)}
                    </span>
                  </span>
                  <span ref={chgRef} style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}>
                    {changeText}
                  </span>
                  <span
                    ref={countdownDomRef}
                    className="rounded px-1 text-[11px]"
                    style={{
                      display: countdownRef.current ? undefined : 'none',
                      backgroundColor: 'var(--tv-bg-active)',
                      color: 'var(--tv-text-primary)',
                    }}
                  >
                    {countdownRef.current}
                  </span>
                </div>
              )}

              {/* Compact price + change on mobile when legend is collapsed */}
              {shown && !mobileLegendExpanded && (
                <div
                  ref={mobilePriceRowRef}
                  className="flex w-full items-center gap-1.5 text-[12px] font-medium leading-[15px] tabular-nums md:hidden"
                  style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
                >
                  <span ref={mobileCloseRef}>{formatPrice(shown.close, pane.symbol)}</span>
                  <span ref={mobileChgRef}>{changeText}</span>
                </div>
              )}
            </div>

            {/* Instant Buy/Sell Buttons (TradingView outlined style) */}
            {showBuySellButtons && livePrice > 0 && (() => {
              const effBroker = resolveEffectiveBrokerForSymbol({
                symbol: pane.symbol,
                preferredBroker: tradingBroker,
                isAdmin,
                mt5TradingEnabled,
              });
              const isBinanceBroker = effBroker === 'binance';
              const isMt5Broker = effBroker === 'mt5';
              const runQuickMarket = (side: 'buy' | 'sell') => {
                const qty = Number(quickQty) || 0.01;
                if (isMt5Broker) {
                  const mt5Res = resolveMt5TradingSymbol(pane.symbol);
                  if (!mt5Res.supported) {
                    pushNotification('Symbol not supported on MT5', mt5Res.reason, 'info');
                    return;
                  }
                  void placeMt5Order({
                    symbol: pane.symbol,
                    side,
                    type: 'market',
                    volume: qty,
                    comment: 'TV-Quick',
                  })
                    .then((res) => {
                      playChime('order');
                      const modeTag = mt5Account?.tradeMode === 'real' ? 'LIVE' : 'DEMO';
                      pushNotification(
                        `MT5 ${modeTag} ${side.toUpperCase()} · ${res.mt5Symbol}`,
                        `${res.volume} lot @ ${formatPrice(res.price, pane.symbol)}`,
                        'order'
                      );
                      void refreshMt5Account({ force: true });
                    })
                    .catch((err) => {
                      pushNotification(
                        'MT5 order failed',
                        err instanceof Error ? err.message : 'Request failed',
                        'info'
                      );
                    });
                  return;
                }
                if (!isBinanceBroker) {
                  placeOrder({
                    symbol: pane.symbol,
                    side,
                    type: 'market',
                    qty,
                    price: lastCandleRef.current?.close ?? livePrice,
                    openBottomPanel: false,
                  });
                  return;
                }
                if (!binanceConfig?.configured) {
                  pushNotification('Binance API not connected', 'Connect API key in API Settings.', 'info');
                  setApiSettingsModalOpen(true);
                  return;
                }
                const resolved = resolveBinanceTradingSymbol(pane.symbol);
                if (!resolved.supported) {
                  pushNotification('Symbol not supported', resolved.reason, 'info');
                  return;
                }
                void placeBinanceOrder({
                  symbol: resolved.binanceSymbol,
                  market: positionOrderSettings.marketType,
                  side: side === 'buy' ? 'BUY' : 'SELL',
                  type: 'MARKET',
                  quantity: qty,
                  leverage:
                    positionOrderSettings.marketType === 'futures'
                      ? positionOrderSettings.leverage
                      : undefined,
                  marginType:
                    positionOrderSettings.marketType === 'futures'
                      ? positionOrderSettings.marginType
                      : undefined,
                })
                  .then((res) => {
                    playChime('order');
                    pushNotification(
                      `Binance ${res.mode === 'mainnet' ? 'LIVE' : 'TESTNET'} ${res.side} · ${res.symbol}`,
                      `${res.quantity} @ ${formatPrice(res.price)}`,
                      'order'
                    );
                    void refreshBinanceAccount(resolved.binanceSymbol);
                  })
                  .catch((err) => {
                    pushNotification(
                      'Binance order failed',
                      err instanceof Error ? err.message : 'Request failed',
                      'info'
                    );
                  });
              };
              return (
              <div className="pointer-events-auto flex w-fit items-center gap-1.5 pt-0.5">
                <button
                  className="flex h-[34px] min-w-[73px] cursor-pointer flex-col items-center justify-center rounded-[6px] px-2.5 leading-tight transition-colors hover:bg-[#f23645]/15"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid #f23645',
                    color: '#f23645',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    runQuickMarket('sell');
                  }}
                  title={
                    isMt5Broker
                      ? 'Quick MT5 Market Sell (lot)'
                      : isBinanceBroker
                      ? 'Quick Binance Market Sell'
                      : 'Quick Market Sell'
                  }
                  data-testid="quick-sell-btn"
                >
                  <span
                    ref={quickSellPriceRef}
                    className="text-[13px] font-normal tabular-nums leading-[14px]"
                  >
                    {formatPrice(livePrice, pane.symbol)}
                  </span>
                  <span className="text-[10px] font-medium uppercase leading-[12px] opacity-90">
                    SELL
                  </span>
                </button>
                <input
                  id={`quick-qty-${pane.id}`}
                  name={`quick-qty-${pane.id}`}
                  aria-label="Quick order quantity"
                  type="number"
                  step="any"
                  min="0"
                  value={quickQty}
                  onChange={(e) => setQuickQty(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  className="h-[28px] w-[48px] rounded-[4px] px-1 text-center text-[12px] tabular-nums outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-primary)',
                    border: '1px solid var(--tv-border)',
                  }}
                  title="Quick order quantity"
                />
                <button
                  className="flex h-[34px] min-w-[73px] cursor-pointer flex-col items-center justify-center rounded-[6px] px-2.5 leading-tight transition-colors hover:bg-[#2962ff]/15"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    border: '1px solid #2962ff',
                    color: '#2962ff',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    runQuickMarket('buy');
                  }}
                  title={
                    isMt5Broker
                      ? 'Quick MT5 Market Buy (lot)'
                      : isBinanceBroker
                      ? 'Quick Binance Market Buy'
                      : 'Quick Market Buy'
                  }
                  data-testid="quick-buy-btn"
                >
                  <span
                    ref={quickBuyPriceRef}
                    className="text-[13px] font-normal tabular-nums leading-[14px]"
                  >
                    {formatPrice(livePrice, pane.symbol)}
                  </span>
                  <span className="text-[10px] font-medium uppercase leading-[12px] opacity-90">
                    BUY
                  </span>
                </button>
              </div>
              );
            })()}

            {/* Overlay Indicator chips (Pane 0) + any hidden oscillators */}
            {mainLegendIndicators.length > 0 && (
              <div className={`${mobileLegendExpanded ? 'flex' : 'hidden md:flex'} pointer-events-auto flex-col gap-0.5 pt-0.5`}>
                {mainLegendIndicators.map(renderIndicatorChip)}
              </div>
            )}

            {/* Mobile legend expand/collapse pill matching TradingView app screenshot 1 */}
            {(shown || mainLegendIndicators.length > 0) && (
              <button
                type="button"
                className="pointer-events-auto mt-0.5 inline-flex h-[20px] w-[28px] items-center justify-center rounded-[4px] md:hidden"
                style={{
                  backgroundColor:
                    theme === 'dark' ? 'rgba(30, 34, 45, 0.82)' : 'rgba(240, 243, 250, 0.9)',
                  border: '1px solid var(--tv-border)',
                  color: 'var(--tv-text-bright)',
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setMobileLegendExpanded((v) => !v);
                }}
                aria-label="Toggle indicator legend"
              >
                {mobileLegendExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            )}
          </div>

          {/* Sub-Pane Floating Indicator Legends (positioned inside each oscillator pane!) */}
          {!isMainPaneMaximized && subPaneInds.map((sp) => {
            const ind = pane.indicators.find((i) => i.id === sp.indicatorId);
            if (!ind) return null;
            const top = paneTops[sp.paneIndex];
            if (top === undefined || top <= 0) return null;
            return (
              <div
                key={`sub-legend-${ind.id}`}
                className="pointer-events-auto absolute left-2.5 z-20"
                style={{ top: `${top + 6}px` }}
              >
                {renderIndicatorChip(ind)}
              </div>
            );
          })}

          <PineTablesOverlay
            ref={pineTablesOverlayRef}
            rightInset={chartInsets.right}
            bottomInset={chartInsets.bottom}
            collapsedKeys={collapsedTableKeys}
            onToggleCollapse={togglePineTableCollapsed}
          />

          {prevClose !== null && paneIsDemo && (
            <div
              className="pointer-events-none absolute right-[86px] top-2 z-20 rounded px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: 'rgba(255, 152, 0, 0.16)',
                color: '#FF9800',
              }}
              title={demoReason ?? 'Simulated fallback data'}
            >
              {demoReason ? `Demo Feed · ${demoReason}` : 'Demo Feed'}
            </div>
          )}

          <div
            className={`group absolute z-30 transition-all duration-150 ${
              showScrollToRecent && !loading
                ? 'pointer-events-auto scale-100 opacity-100'
                : 'pointer-events-none scale-95 opacity-0'
            }`}
            style={{
              right: `${(chartInsets.right || 56) + 12}px`,
              bottom: `${(chartInsets.bottom || 26) + 12}px`,
            }}
          >
            <div
              className="pointer-events-none absolute bottom-[calc(100%+8px)] right-0 hidden items-center gap-2 whitespace-nowrap rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium text-[#F0F3FA] shadow-lg group-hover:flex"
              style={{
                backgroundColor: theme === 'dark' ? '#2A2E39' : '#1E222D',
              }}
            >
              <span>Scroll to the most recent bar</span>
              <span
                className="h-3.5 w-px"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.18)' }}
              />
              <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#D1D4DC]">
                <kbd
                  className="rounded px-1.5 py-0.5 font-sans text-[11px] leading-none"
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.14)' }}
                >
                  Alt
                </kbd>
                <span>+</span>
                <kbd
                  className="rounded px-1.5 py-0.5 font-sans text-[11px] leading-none"
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.14)' }}
                >
                  Shift
                </kbd>
                <span>+</span>
                <kbd
                  className="rounded px-1.5 py-0.5 font-sans text-[11px] leading-none"
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.14)' }}
                >
                  →
                </kbd>
              </span>
              <span
                className="absolute -bottom-[4px] right-[10px] h-2 w-2 rotate-45"
                style={{
                  backgroundColor: theme === 'dark' ? '#2A2E39' : '#1E222D',
                }}
              />
            </div>
            <button
              type="button"
              className="tv-scroll-recent-btn flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[6px]"
              aria-label="Scroll to the most recent bar"
              data-testid="scroll-to-recent-btn"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                scrollToRecent();
              }}
            >
              <ChevronsRight size={16} strokeWidth={2} />
            </button>
          </div>

          {loading && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <div
                className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border)',
                  color: 'var(--tv-text-secondary)',
                }}
              >
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#2962FF] border-t-transparent" />
                Loading {pane.symbol}...
              </div>
            </div>
          )}
        </div>

        {/* Chart Bottom Bar (Range + Clock + %/log/auto) — hidden on mobile where MobileChartBar replaces it */}
        <div
          className="hidden h-[38px] shrink-0 items-center justify-between px-2 text-[14px] font-normal leading-[18px] md:flex"
          style={{
            backgroundColor: 'var(--tv-bg-panel)',
            borderTop: '1px solid var(--tv-border-subtle)',
          }}
        >
          <div className="flex items-center gap-[2px]">
            {RANGE_SHORTCUTS.map((r) => (
              <button
                key={r.label}
                className={`tv-btn h-[34px] rounded-[6px] px-[7px] text-[14px] font-normal leading-[18px] ${
                  activeRange === r.label ? 'tv-btn-active' : ''
                }`}
                style={{
                  color:
                    activeRange === r.label
                      ? 'var(--tv-text-white)'
                      : 'var(--tv-text-primary)',
                }}
                onClick={() => applyRangeShortcut(r.label, r.seconds)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-[2px]">
            {ftmoCurrencies.length > 0 && (
              <div ref={ftmoMenuRef} className="relative flex items-center">
                <button
                  type="button"
                  className={`tv-btn relative flex h-[34px] items-center gap-1 rounded-[6px] px-2 text-[12px] font-semibold tracking-wide ${
                    showFtmoEvents ? 'tv-btn-active' : ''
                  }`}
                  onClick={() => setFtmoMenuOpen((v) => !v)}
                  title={`Lịch tin FTMO Restricted Events (${ftmoCurrencies.join(', ')})`}
                  data-testid="ftmo-toggle-btn"
                >
                  <span
                    className="h-[7px] w-[7px] rounded-full"
                    style={{
                      backgroundColor: showFtmoEvents ? '#F23645' : 'var(--tv-text-muted)',
                    }}
                  />
                  <span>FTMO</span>
                  {hasFtmoEventWithin24h && (
                    <span
                      className="rounded px-1 text-[9.5px] font-bold leading-[14px] text-white"
                      style={{ backgroundColor: '#F23645' }}
                    >
                      !
                    </span>
                  )}
                </button>
                {ftmoMenuOpen && (
                  <div
                    className="tv-modal-enter absolute bottom-[40px] right-0 z-50 w-[318px] overflow-hidden rounded-[8px]"
                    style={{
                      backgroundColor: 'var(--tv-bg-elevated)',
                      border: '1px solid var(--tv-border)',
                      boxShadow: 'var(--tv-shadow)',
                      color: 'var(--tv-text-primary)',
                    }}
                    data-testid="ftmo-menu-popover"
                  >
                    <div
                      className="flex items-center justify-between px-3 py-2"
                      style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12.5px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                          FTMO Restricted Events
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            backgroundColor: 'rgba(242, 54, 69, 0.16)',
                            color: '#F23645',
                          }}
                        >
                          {ftmoCurrencies.join(' / ')}
                        </span>
                      </div>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={showFtmoEvents}
                          onChange={toggleShowFtmoEvents}
                          className="accent-[#F23645]"
                        />
                        <span>Hiện trên chart</span>
                      </label>
                    </div>
                    <div className="max-h-[260px] divide-y overflow-y-auto" style={{ borderColor: 'var(--tv-border-subtle)' }}>
                      {upcomingFtmoEvents.length === 0 ? (
                        <div
                          className="px-3 py-5 text-center text-[12px]"
                          style={{ color: 'var(--tv-text-secondary)' }}
                        >
                          Không có tin FTMO Restricted sắp tới trong 35 ngày.
                        </div>
                      ) : (
                        upcomingFtmoEvents.slice(0, 12).map((ev) => {
                          const nowSec = Math.floor(Date.now() / 1000);
                          const cd = formatCountdownVi(ev.time, nowSec);
                          return (
                            <div key={ev.id} className="flex flex-col gap-0.5 px-3 py-2 text-[11.5px]">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <CurrencyFlagIcon currency={ev.currency} size={14} />
                                  <span
                                    className="truncate font-medium"
                                    style={{ color: 'var(--tv-text-bright)' }}
                                  >
                                    {ev.title}
                                  </span>
                                </div>
                                <span
                                  className="shrink-0 text-[10.5px] font-semibold tabular-nums"
                                  style={{ color: cd.isBlackout ? '#F23645' : '#FF9800' }}
                                >
                                  {cd.text}
                                </span>
                              </div>
                              <div
                                className="flex items-center justify-between text-[10.5px] tabular-nums"
                                style={{ color: 'var(--tv-text-secondary)' }}
                              >
                                <span>{formatEventTimeInTz(ev.time, effectiveTimezone)}</span>
                                <span className="text-[#F23645]">
                                  Cấm: {formatClockInTz(ev.time - 120, effectiveTimezone)}–{formatClockInTz(ev.time + 120, effectiveTimezone)}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            <TimezoneMenu
              effectiveTimezone={effectiveTimezone}
              selectedTimezone={timezone}
              onSelect={setTimezone}
              theme={theme}
            />
            <span
              className="mx-1 h-[22px] w-px shrink-0"
              style={{ backgroundColor: 'var(--tv-border-strong)' }}
            />
            <button
              className={`tv-btn h-[34px] rounded-[6px] px-2 text-[14px] font-normal leading-[18px] ${
                pane.percentScale ? 'tv-btn-active' : ''
              }`}
              onClick={() =>
                updatePane(pane.id, {
                  percentScale: !pane.percentScale,
                  logScale: !pane.percentScale ? false : pane.logScale,
                })
              }
              title="Toggle Percentage Scale"
            >
              %
            </button>
            <button
              className={`tv-btn h-[34px] rounded-[6px] px-2 text-[14px] font-normal leading-[18px] ${
                pane.logScale ? 'tv-btn-active' : ''
              }`}
              onClick={() =>
                updatePane(pane.id, {
                  logScale: !pane.logScale,
                  percentScale: !pane.logScale ? false : pane.percentScale,
                })
              }
              title="Toggle Logarithmic Scale"
            >
              log
            </button>
            <button
              className={`tv-btn h-[34px] rounded-[6px] px-2 text-[14px] font-normal leading-[18px] ${
                pane.autoScale ? 'tv-btn-active' : ''
              }`}
              onClick={() => {
                const nextAuto = !pane.autoScale;
                paneAutoScaleRef.current = nextAuto;
                chartRef.current?.priceScale('right').applyOptions({ autoScale: nextAuto });
                updatePane(pane.id, { autoScale: nextAuto });
                window.requestAnimationFrame(() => persistViewportNow());
              }}
              title="Toggle Auto Scale"
            >
              auto
            </button>
            <button
              className={`tv-btn h-[34px] rounded-[6px] px-2 text-[14px] font-normal leading-[18px] ${
                pane.invertScale ? 'tv-btn-active' : ''
              }`}
              onClick={() => updatePane(pane.id, { invertScale: !pane.invertScale })}
              title="Invert Scale (Alt+I)"
              data-testid="invert-scale-btn"
            >
              inv
            </button>
          </div>
        </div>
      </div>
    );
  })
);

ChartPane.displayName = 'ChartPane';
