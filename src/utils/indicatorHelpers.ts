import { BUILTIN_24H_VOLUME_PINE_CODE } from '../constants/pineTemplates';
import type {
  Candle,
  IndicatorConfig,
  IndicatorPlotStyleType,
  IndicatorSmoothingConfig,
  IndicatorSource,
  IndicatorType,
  IndicatorVisibility,
  Interval,
} from '../types/trading';
import { emaValues, smaValues, stdevValues, wmaValues, type LinePoint } from './indicators';

export function getDefaultIndicatorVisibility(): IndicatorVisibility {
  return {
    seconds: { enabled: true, min: 1, max: 59 },
    minutes: { enabled: true, min: 1, max: 59 },
    hours: { enabled: true, min: 1, max: 24 },
    days: { enabled: true, min: 1, max: 366 },
    weeks: { enabled: true, min: 1, max: 52 },
    months: { enabled: true, min: 1, max: 12 },
  };
}

export function isIndicatorVisibleOnInterval(
  ind: IndicatorConfig,
  interval: Interval
): boolean {
  const vis = ind.visibility;
  if (!vis) return true;
  if (interval.endsWith('m')) {
    const n = Number(interval.slice(0, -1)) || 1;
    return vis.minutes.enabled && n >= vis.minutes.min && n <= vis.minutes.max;
  }
  if (interval.endsWith('h')) {
    const n = Number(interval.slice(0, -1)) || 1;
    return vis.hours.enabled && n >= vis.hours.min && n <= vis.hours.max;
  }
  if (interval.endsWith('d')) {
    const n = Number(interval.slice(0, -1)) || 1;
    return vis.days.enabled && n >= vis.days.min && n <= vis.days.max;
  }
  if (interval.endsWith('w')) {
    const n = Number(interval.slice(0, -1)) || 1;
    return vis.weeks.enabled && n >= vis.weeks.min && n <= vis.weeks.max;
  }
  if (interval.endsWith('M')) {
    const n = Number(interval.slice(0, -1)) || 1;
    return vis.months.enabled && n >= vis.months.min && n <= vis.months.max;
  }
  return true;
}

export function applyIndicatorSource(
  candles: Candle[],
  source?: IndicatorSource
): Candle[] {
  if (!source || source === 'close') return candles;
  return candles.map((c) => {
    let val = c.close;
    switch (source) {
      case 'open':
        val = c.open;
        break;
      case 'high':
        val = c.high;
        break;
      case 'low':
        val = c.low;
        break;
      case 'hl2':
        val = (c.high + c.low) / 2;
        break;
      case 'hlc3':
        val = (c.high + c.low + c.close) / 3;
        break;
      case 'ohlc4':
        val = (c.open + c.high + c.low + c.close) / 4;
        break;
    }
    return { ...c, close: val };
  });
}

function estimateStep(candles: Candle[]): number {
  if (candles.length < 2) return 60;
  const diffs: number[] = [];
  for (let i = Math.max(1, candles.length - 30); i < candles.length; i++) {
    const d = candles[i].time - candles[i - 1].time;
    if (d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return 60;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

export function applyLineOffset(
  points: LinePoint[],
  offset: number | undefined,
  candles: Candle[]
): LinePoint[] {
  const off = Math.round(offset ?? 0);
  if (!off || points.length === 0 || candles.length === 0) return points;
  const timeToIdx = new Map<number, number>();
  for (let i = 0; i < candles.length; i++) timeToIdx.set(candles[i].time, i);
  const step = estimateStep(candles);
  const n = candles.length;
  const out: LinePoint[] = [];

  for (const p of points) {
    const idx = timeToIdx.get(p.time);
    if (idx === undefined) {
      out.push(p);
      continue;
    }
    const targetIdx = idx + off;
    if (targetIdx < 0) continue;
    const t =
      targetIdx < n ? candles[targetIdx].time : candles[n - 1].time + (targetIdx - (n - 1)) * step;
    out.push({ ...p, time: t });
  }
  return out;
}

export function applyHexOpacity(color: string, opacity?: number): string {
  if (opacity === undefined || opacity >= 100) return color;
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

const SOURCE_SUPPORTED_TYPES = new Set<IndicatorType>([
  'SMA',
  'EMA',
  'WMA',
  'HMA',
  'ALMA',
  'DEMA',
  'TEMA',
  'VWMA',
  'BB',
  'KC',
  'ENV',
  'LINREG',
  'RSI',
  'MACD',
  'ROC',
  'MOM',
  'TSI',
  'BB_PCT_B',
  'BBW',
]);

const SMOOTHING_SUPPORTED_TYPES = new Set<IndicatorType>([
  'SMA',
  'EMA',
  'WMA',
  'HMA',
  'DEMA',
  'TEMA',
  'ALMA',
  'RSI',
]);

export function supportsIndicatorSource(type: IndicatorType): boolean {
  return SOURCE_SUPPORTED_TYPES.has(type);
}

export function supportsIndicatorSmoothing(type: IndicatorType): boolean {
  return SMOOTHING_SUPPORTED_TYPES.has(type);
}

export function calculateSmoothingOnPoints(
  points: LinePoint[],
  smoothing: IndicatorSmoothingConfig
): { ma: LinePoint[]; bbUpper?: LinePoint[]; bbLower?: LinePoint[] } {
  if (!smoothing || smoothing.type === 'None' || points.length === 0) {
    return { ma: [] };
  }
  const vals = points.map((p) => p.value);
  const len = Math.max(1, Math.round(smoothing.length || 14));
  let maVals: number[];
  if (smoothing.type === 'EMA') maVals = emaValues(vals, len);
  else if (smoothing.type === 'WMA') maVals = wmaValues(vals, len);
  else maVals = smaValues(vals, len);

  const ma: LinePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (Number.isFinite(maVals[i])) ma.push({ time: points[i].time, value: maVals[i] });
  }

  if (smoothing.type === 'SMA + Bollinger Bands') {
    const dev = stdevValues(vals, len);
    const mult = Number.isFinite(smoothing.bbMult) ? smoothing.bbMult : 2;
    const bbUpper: LinePoint[] = [];
    const bbLower: LinePoint[] = [];
    for (let i = 0; i < points.length; i++) {
      if (Number.isFinite(maVals[i]) && Number.isFinite(dev[i])) {
        bbUpper.push({ time: points[i].time, value: maVals[i] + mult * dev[i] });
        bbLower.push({ time: points[i].time, value: maVals[i] - mult * dev[i] });
      }
    }
    return { ma, bbUpper, bbLower };
  }

  return { ma };
}

export interface BuiltinPlotSlot {
  key: string;
  label: string;
  defaultColor: string;
  defaultWidth?: number;
  defaultStyle?: 'solid' | 'dashed' | 'dotted';
  defaultPlotType?: IndicatorPlotStyleType;
}

export function getBuiltinPlotSlots(ind: IndicatorConfig): BuiltinPlotSlot[] {
  const slots: BuiltinPlotSlot[] = [];
  switch (ind.type) {
    case 'BB':
    case 'KC':
    case 'DC':
    case 'ENV':
    case 'LINREG':
      slots.push(
        { key: 'upper', label: 'Upper', defaultColor: ind.color, defaultWidth: 1 },
        { key: 'middle', label: 'Basis', defaultColor: ind.secondaryColor ?? '#FF6D00', defaultWidth: 1, defaultStyle: 'dashed' },
        { key: 'lower', label: 'Lower', defaultColor: ind.tertiaryColor ?? ind.color, defaultWidth: 1 }
      );
      break;
    case 'ICHIMOKU':
      slots.push(
        { key: 'tenkan', label: 'Conversion Line', defaultColor: '#2962FF', defaultWidth: 1 },
        { key: 'kijun', label: 'Base Line', defaultColor: '#F23645', defaultWidth: 1 },
        { key: 'spanA', label: 'Leading Span A', defaultColor: '#089981', defaultWidth: 1 },
        { key: 'spanB', label: 'Leading Span B', defaultColor: '#F23645', defaultWidth: 1 },
        { key: 'chikou', label: 'Lagging Span', defaultColor: '#9C27B0', defaultWidth: 1 }
      );
      break;
    case 'MACD':
      slots.push(
        { key: 'histogram', label: 'Histogram', defaultColor: '#26A69A', defaultPlotType: 'histogram' },
        { key: 'macd', label: 'MACD', defaultColor: ind.color, defaultWidth: 1 },
        { key: 'signal', label: 'Signal', defaultColor: ind.secondaryColor ?? '#FF6D00', defaultWidth: 1 }
      );
      break;
    case 'STOCH':
    case 'STOCH_RSI':
      slots.push(
        { key: 'k', label: '%K', defaultColor: ind.color, defaultWidth: 1 },
        { key: 'd', label: '%D', defaultColor: ind.secondaryColor ?? '#FF6D00', defaultWidth: 1 }
      );
      break;
    case 'ADX':
      slots.push(
        { key: 'adx', label: 'ADX', defaultColor: ind.color, defaultWidth: 1 },
        { key: 'plusDI', label: '+DI', defaultColor: ind.secondaryColor ?? '#089981', defaultWidth: 1 },
        { key: 'minusDI', label: '-DI', defaultColor: ind.tertiaryColor ?? '#FF9800', defaultWidth: 1 }
      );
      break;
    case 'TSI':
      slots.push(
        { key: 'tsi', label: 'TSI', defaultColor: ind.color, defaultWidth: 1 },
        { key: 'signal', label: 'Signal', defaultColor: ind.secondaryColor ?? '#FF6D00', defaultWidth: 1 }
      );
      break;
    case 'PIVOTS':
      slots.push(
        { key: 'p', label: 'P', defaultColor: '#FF9800', defaultWidth: 1, defaultPlotType: 'stepline' },
        { key: 'r1', label: 'R1', defaultColor: '#F23645', defaultWidth: 1, defaultStyle: 'dashed', defaultPlotType: 'stepline' },
        { key: 'r2', label: 'R2', defaultColor: '#EF5350', defaultWidth: 1, defaultStyle: 'dotted', defaultPlotType: 'stepline' },
        { key: 's1', label: 'S1', defaultColor: '#089981', defaultWidth: 1, defaultStyle: 'dashed', defaultPlotType: 'stepline' },
        { key: 's2', label: 'S2', defaultColor: '#26A69A', defaultWidth: 1, defaultStyle: 'dotted', defaultPlotType: 'stepline' }
      );
      break;
    case 'ATH_ATL':
      slots.push(
        { key: 'high', label: 'Rolling High', defaultColor: ind.color, defaultWidth: 1, defaultPlotType: 'stepline' },
        { key: 'mid', label: 'Mid', defaultColor: ind.tertiaryColor ?? '#787B86', defaultWidth: 1, defaultStyle: 'dotted' },
        { key: 'low', label: 'Rolling Low', defaultColor: ind.secondaryColor ?? '#F23645', defaultWidth: 1, defaultPlotType: 'stepline' }
      );
      break;
    case 'VOL_24H':
      slots.push({
        key: 'plot_0',
        label: '24H Volume',
        defaultColor: ind.color || '#2962FF',
        defaultPlotType: 'columns',
      });
      break;
    case 'VOLUME':
    case 'CMF':
    case 'AO':
      slots.push({
        key: 'main',
        label: ind.type,
        defaultColor: ind.color,
        defaultPlotType: 'histogram',
      });
      break;
    case 'PSAR':
      slots.push({
        key: 'main',
        label: 'Parabolic SAR',
        defaultColor: ind.color,
        defaultPlotType: 'circles',
      });
      break;
    default:
      slots.push({
        key: 'main',
        label: ind.type === 'RSI' ? 'RSI' : ind.type,
        defaultColor: ind.color,
        defaultWidth: 1,
      });
      break;
  }

  if (supportsIndicatorSmoothing(ind.type) && ind.smoothing && ind.smoothing.type !== 'None') {
    slots.push({
      key: 'smoothingMA',
      label: 'Smoothing MA',
      defaultColor: '#FDD835',
      defaultWidth: 1,
    });
    if (ind.smoothing.type === 'SMA + Bollinger Bands') {
      slots.push(
        { key: 'smoothBBUpper', label: 'Upper BB', defaultColor: '#089981', defaultWidth: 1 },
        { key: 'smoothBBLower', label: 'Lower BB', defaultColor: '#089981', defaultWidth: 1 }
      );
    }
  }
  return slots;
}

export function getBuiltinIndicatorPinePreview(ind: IndicatorConfig): string {
  const src = ind.source ?? 'close';
  const p = ind.params;
  switch (ind.type) {
    case 'EMA':
      return `//@version=5\nindicator("Moving Average Exponential", shorttitle="EMA", overlay=true)\nlen = input.int(${p.period ?? 21}, minval=1, title="Length")\nsrc = input.source(${src}, title="Source")\nout = ta.ema(src, len)\nplot(out, title="EMA", color=${ind.color})\n`;
    case 'SMA':
      return `//@version=5\nindicator("Moving Average Simple", shorttitle="SMA", overlay=true)\nlen = input.int(${p.period ?? 20}, minval=1, title="Length")\nsrc = input.source(${src}, title="Source")\nout = ta.sma(src, len)\nplot(out, title="SMA", color=${ind.color})\n`;
    case 'WMA':
      return `//@version=5\nindicator("Moving Average Weighted", shorttitle="WMA", overlay=true)\nlen = input.int(${p.period ?? 20}, minval=1, title="Length")\nsrc = input.source(${src}, title="Source")\nout = ta.wma(src, len)\nplot(out, title="WMA", color=${ind.color})\n`;
    case 'HMA':
      return `//@version=5\nindicator("Hull Moving Average", shorttitle="HMA", overlay=true)\nlen = input.int(${p.period ?? 16}, minval=2, title="Length")\nsrc = input.source(${src}, title="Source")\nout = ta.hma(src, len)\nplot(out, title="HMA", color=${ind.color})\n`;
    case 'VWMA':
      return `//@version=5\nindicator("VWMA", overlay=true)\nlen = input.int(${p.period ?? 20}, minval=1, title="Length")\nplot(ta.vwma(${src}, len), title="VWMA", color=${ind.color})\n`;
    case 'VWAP':
      return `//@version=5\nindicator("VWAP", overlay=true)\nplot(ta.vwap(${src}), title="VWAP", color=${ind.color})\n`;
    case 'BB':
      return `//@version=5\nindicator("Bollinger Bands", shorttitle="BB", overlay=true)\nlength = input.int(${p.period ?? 20}, minval=1, title="Length")\nmult = input.float(${p.stdDev ?? 2}, title="StdDev", step=0.1)\n[basis, upper, lower] = ta.bb(${src}, length, mult)\nplot(basis, "Basis", color=#FF6D00)\np1 = plot(upper, "Upper", color=#2962FF)\np2 = plot(lower, "Lower", color=#2962FF)\nfill(p1, p2, title="Background", color=color.rgb(33, 150, 243, 92))\n`;
    case 'KC':
      return `//@version=5\nindicator("Keltner Channels", shorttitle="KC", overlay=true)\nlength = input.int(${p.period ?? 20}, title="Length")\nmult = input.float(${p.mult ?? 2}, title="Multiplier")\n[basis, upper, lower] = ta.kc(${src}, length, mult)\nplot(basis, "Basis", color=#00BCD4)\np1 = plot(upper, "Upper", color=#2196F3)\np2 = plot(lower, "Lower", color=#2196F3)\nfill(p1, p2, color=color.rgb(33, 150, 243, 92))\n`;
    case 'SUPERTREND':
      return `//@version=5\nindicator("SuperTrend", overlay=true)\nfactor = input.float(${p.mult ?? 3}, title="Factor", step=0.1)\natrPeriod = input.int(${p.atrPeriod ?? 10}, title="ATR Length")\n[st, dir] = ta.supertrend(factor, atrPeriod)\nplot(st, title="SuperTrend", color=dir < 0 ? color.green : color.red)\n`;
    case 'RSI':
      return `//@version=5\nindicator("Relative strength index", shorttitle="RSI", precision=2)\nrsiLen = input.int(${p.period ?? 14}, minval=1, title="RSI length", group="RSI settings")\nsrc = input.source(${src}, title="Source", group="RSI settings")\nrsi = ta.rsi(src, rsiLen)\nrsiPlot = plot(rsi, "RSI", color=#7E57C2)\nmaPlot = plot(ta.sma(rsi, 14), "RSI-based MA", color=color.yellow)\nupper = hline(70, "RSI upper band", color=#787B86)\nmid = hline(50, "RSI middle band", color=color.new(#787B86, 50))\nlower = hline(30, "RSI lower band", color=#787B86)\nfill(upper, lower, color=color.rgb(126, 87, 194, 90), title="RSI background fill")\nmidLinePlot = plot(50, color=na, display=display.none)\nfill(rsiPlot, midLinePlot, 100, 70, top_color=color.new(color.green, 0), bottom_color=color.new(color.green, 100))\nfill(rsiPlot, midLinePlot, 30, 0, top_color=color.new(color.red, 100), bottom_color=color.new(color.red, 0))\n`;
    case 'MACD':
      return `//@version=5\nindicator("MACD", precision=2)\nfast = input.int(${p.fast ?? 12}, title="Fast Length")\nslow = input.int(${p.slow ?? 26}, title="Slow Length")\nsig = input.int(${p.signal ?? 9}, title="Signal Length")\n[macdLine, signalLine, hist] = ta.macd(${src}, fast, slow, sig)\nplot(hist, "Histogram", style=plot.style_histogram, color=hist >= 0 ? color.teal : color.red)\nplot(macdLine, "MACD", color=#2962FF)\nplot(signalLine, "Signal", color=#FF6D00)\nhline(0, "Zero", color=#787B86)\n`;
    case 'ATR':
      return `//@version=5\nindicator("Average True Range", shorttitle="ATR")\nlen = input.int(${p.period ?? 14}, title="Length")\nplot(ta.atr(len), "ATR", color=${ind.color})\n`;
    case 'CCI':
      return `//@version=5\nindicator("CCI")\nlen = input.int(${p.period ?? 20}, title="Length")\nplot(ta.cci(hlc3, len), "CCI", color=${ind.color})\nu = hline(100, color=#787B86)\nl = hline(-100, color=#787B86)\nfill(u, l, color=color.rgb(41, 98, 255, 92))\n`;
    case 'MFI':
      return `//@version=5\nindicator("Money Flow Index", shorttitle="MFI", precision=2)\nlen = input.int(${p.period ?? 14}, title="Length")\nplot(ta.mfi(hlc3, len), "MFI", color=${ind.color})\nu = hline(80, color=#787B86)\nl = hline(20, color=#787B86)\nfill(u, l, color=color.rgb(126, 87, 194, 90))\n`;
    case 'VOL_24H':
      return BUILTIN_24H_VOLUME_PINE_CODE;
    default:
      return `//@version=5\nindicator("${ind.type}", overlay=true)\nplot(ta.ema(close, ${p.period ?? 20}), "${ind.type}", color=${ind.color})\n`;
  }
}
