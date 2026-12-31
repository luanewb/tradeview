import type {
  PineAlertCallOutput,
  PineExecutionResult,
  PineShapeSeriesOutput,
  PineStrategyEvent,
} from './pineEngine';
import type { PineDeltaResult } from './pineWorker';

export interface PineUiPlotMeta {
  key: string;
  title: string;
  color: string;
  lineWidth: number;
  style: string;
  lastValue?: number;
}

export interface PineUiShapeMeta {
  key: string;
  title: string;
  text: string;
  color: string;
  location: PineShapeSeriesOutput['location'];
  style: string;
}

export interface PineUiFillMeta {
  key: string;
  title: string;
  color: string;
}

export interface PineUiBgColorMeta {
  key: string;
  title: string;
  color: string;
}

export interface PineUiMetadata {
  code: string;
  inputsSig: string;
  symbol: string;
  interval: string;
  lastBarTime: number;
  title: string;
  overlay: boolean;
  isStrategy: boolean;
  plots: PineUiPlotMeta[];
  shapes: PineUiShapeMeta[];
  fills: PineUiFillMeta[];
  bgcolors: PineUiBgColorMeta[];
  alertConditions: {
    index: number;
    title: string;
    message: string;
    triggeredTimes: number[];
  }[];
  hasAlertCalls: boolean;
  hasTables: boolean;
  tailStrategyEvents: PineStrategyEvent[];
  tailAlertCalls: PineAlertCallOutput[];
}

const MAX_REGISTRY_ENTRIES = 64;
const byPaneIndicator = new Map<string, PineUiMetadata>();
const byScriptContext = new Map<string, PineUiMetadata>();

function serializeInputs(inputs?: Record<string, number | boolean | string>): string {
  if (!inputs) return '';
  const keys = Object.keys(inputs).sort();
  if (keys.length === 0) return '';
  let out = '';
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    out += `${k}=${String(inputs[k])};`;
  }
  return out;
}

function setBounded<T>(map: Map<string, T>, key: string, value: T): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > MAX_REGISTRY_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function makeScriptKey(code: string, inputsSig: string, symbol: string, interval: string): string {
  // Fast content fingerprint: length + head + tail avoids hashing huge strings repeatedly
  const len = code.length;
  let h = 2166136261 >>> 0;
  const step = Math.max(1, Math.floor(len / 64));
  for (let i = 0; i < len; i += step) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${symbol.toUpperCase()}|${interval}|${len}:${h.toString(16)}|${inputsSig}`;
}

export function recordPineUiMetadata(
  paneId: string,
  indicatorId: string,
  code: string,
  inputs: Record<string, number | boolean | string> | undefined,
  symbol: string,
  interval: string,
  lastBarTime: number,
  res: PineExecutionResult
): void {
  if (!res.ok) return;
  const inputsSig = serializeInputs(inputs);
  const symUpper = symbol.toUpperCase();
  const minTailTime = lastBarTime > 0 ? lastBarTime - 86400 * 7 : 0;

  // Keep only the last 2 distinct bar times of events/alert calls
  const collectTailTimes = (times: number[]): number => {
    if (times.length === 0) return 0;
    let max1 = -Infinity;
    let max2 = -Infinity;
    for (let i = 0; i < times.length; i += 1) {
      const t = times[i];
      if (t > max1) {
        max2 = max1;
        max1 = t;
      } else if (t < max1 && t > max2) {
        max2 = t;
      }
    }
    return Number.isFinite(max2) ? max2 : Number.isFinite(max1) ? max1 : minTailTime;
  };

  const stratCutoff = collectTailTimes(res.strategyEvents.map((e) => e.time));
  const alertCutoff = collectTailTimes(res.alertCalls.map((a) => a.time));

  const meta: PineUiMetadata = {
    code,
    inputsSig,
    symbol: symUpper,
    interval,
    lastBarTime,
    title: res.title,
    overlay: res.overlay,
    isStrategy: res.isStrategy,
    plots: res.plots.map((pl, idx) => {
      const last = pl.data.length > 0 ? pl.data[pl.data.length - 1] : undefined;
      return {
        key: `plot_${idx}`,
        title: pl.title || `Plot ${idx + 1}`,
        color: pl.color || '#2962FF',
        lineWidth: pl.lineWidth || 1,
        style: pl.style,
        lastValue: last && Number.isFinite(last.value) ? last.value : undefined,
      };
    }),
    shapes: res.shapes.map((sh, idx) => ({
      key: `shape_${idx}`,
      title: sh.title || sh.text || `Shape ${idx + 1}`,
      text: sh.text || '',
      color: sh.color || '#2962FF',
      location: sh.location,
      style: sh.style,
    })),
    fills: res.fills.map((f, idx) => ({
      key: `fill_${idx}`,
      title: f.title || `Fill ${idx + 1}`,
      color: f.kind === 'gradient' ? f.topColor : f.color,
    })),
    bgcolors: res.bgcolors.map((bg, idx) => ({
      key: `bgcolor_${idx}`,
      title: bg.title || `Background ${idx + 1}`,
      color: bg.bars[0]?.color || 'rgba(41, 98, 255, 0.15)',
    })),
    alertConditions: res.alertConditions.map((ac) => ({
      index: ac.index,
      title: ac.title,
      message: ac.message,
      triggeredTimes: ac.triggeredTimes.slice(-8),
    })),
    hasAlertCalls: res.alertCalls.length > 0,
    hasTables: res.tables.length > 0,
    tailStrategyEvents:
      res.strategyEvents.length > 0
        ? res.strategyEvents.filter((e) => e.time >= stratCutoff).slice(-60)
        : [],
    tailAlertCalls:
      res.alertCalls.length > 0
        ? res.alertCalls.filter((a) => a.time >= alertCutoff).slice(-60)
        : [],
  };

  if (paneId && indicatorId) {
    setBounded(byPaneIndicator, `${paneId}:${indicatorId}`, meta);
  }
  setBounded(byScriptContext, makeScriptKey(code, inputsSig, symUpper, interval), meta);
}

export function updatePineUiMetadataTail(
  paneId: string,
  indicatorId: string,
  lastBarTime: number,
  delta: PineDeltaResult
): void {
  const existing = byPaneIndicator.get(`${paneId}:${indicatorId}`);
  if (!existing) return;
  existing.lastBarTime = lastBarTime;
  if (delta.plots.length === existing.plots.length) {
    for (let i = 0; i < delta.plots.length; i += 1) {
      const pd = delta.plots[i];
      if (pd.unchanged) continue;
      if (pd.mode === 'tail') {
        const last = pd.tail.length > 0 ? pd.tail[pd.tail.length - 1] : undefined;
        existing.plots[i].lastValue =
          last && Number.isFinite(last.value) ? last.value : undefined;
        if (pd.color) existing.plots[i].color = pd.color;
      } else {
        const data = pd.plot.data;
        const last = data.length > 0 ? data[data.length - 1] : undefined;
        existing.plots[i].lastValue =
          last && Number.isFinite(last.value) ? last.value : undefined;
        if (pd.plot.color) existing.plots[i].color = pd.plot.color;
      }
    }
  }
  if (delta.fills) {
    existing.fills = delta.fills.map((f, idx) => ({
      key: `fill_${idx}`,
      title: f.title || `Fill ${idx + 1}`,
      color: f.kind === 'gradient' ? f.topColor : f.color,
    }));
  }
  if (delta.bgcolors) {
    existing.bgcolors = delta.bgcolors.map((bg, idx) => ({
      key: `bgcolor_${idx}`,
      title: bg.title || `Background ${idx + 1}`,
      color: bg.bars[0]?.color || 'rgba(41, 98, 255, 0.15)',
    }));
  }
  if (delta.shapes) {
    existing.shapes = delta.shapes.map((sh, idx) => ({
      key: `shape_${idx}`,
      title: sh.title || sh.text || `Shape ${idx + 1}`,
      text: sh.text || '',
      color: sh.color || '#2962FF',
      location: sh.location,
      style: sh.style,
    }));
  }
  if (delta.tables) {
    existing.hasTables = delta.tables.length > 0;
  }
}

export function getPineUiMetadata(opts: {
  paneId?: string;
  indicatorId?: string;
  code: string;
  inputs?: Record<string, number | boolean | string>;
  symbol?: string;
  interval?: string;
}): PineUiMetadata | null {
  const inputsSig = serializeInputs(opts.inputs);
  const symUpper = opts.symbol?.toUpperCase() ?? '';
  const interval = opts.interval ?? '';

  if (opts.paneId && opts.indicatorId) {
    const exact = byPaneIndicator.get(`${opts.paneId}:${opts.indicatorId}`);
    if (
      exact &&
      exact.code === opts.code &&
      exact.inputsSig === inputsSig &&
      (!symUpper || exact.symbol === symUpper) &&
      (!interval || exact.interval === interval)
    ) {
      return exact;
    }
  }
  if (symUpper && interval) {
    const byCtx = byScriptContext.get(makeScriptKey(opts.code, inputsSig, symUpper, interval));
    if (byCtx && byCtx.code === opts.code && byCtx.inputsSig === inputsSig) {
      return byCtx;
    }
  }
  return null;
}

export function clearPineUiMetadataForPane(paneId: string): void {
  const prefix = `${paneId}:`;
  for (const key of Array.from(byPaneIndicator.keys())) {
    if (key.startsWith(prefix)) {
      byPaneIndicator.delete(key);
    }
  }
}
