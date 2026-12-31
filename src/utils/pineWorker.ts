import type { Candle } from '../types/trading';
import {
  executePineScript,
  type PineAlertCallOutput,
  type PineBgColorOutput,
  type PineBoxOutput,
  type PineExecutionResult,
  type PineFillOutput,
  type PineLabelOutput,
  type PineLineFillOutput,
  type PineLineOutput,
  type PineMarkerOutput,
  type PinePlotOutput,
  type PineShapeSeriesOutput,
  type PineStrategyEvent,
  type PineTableOutput,
  type PineTradeMarker,
} from './pineEngine';
import type { StrategyBacktestOptions } from './strategyAnalytics';

export interface PineWorkerScriptTask {
  indicatorId: string;
  code: string;
  inputOverrides?: Record<string, number | boolean | string>;
  strategyOverrides?: StrategyBacktestOptions;
  skipStrategyReport?: boolean;
}

export type PineWorkerResponseMode = 'full' | 'delta' | 'eval' | 'report';

export interface PineReportResult {
  ok: boolean;
  error?: string;
  errorLine?: number;
  strategySummary?: PineExecutionResult['strategySummary'];
  strategyReport?: PineExecutionResult['strategyReport'];
}

export interface PineMtfDeltaItem {
  tf: string;
  expectedLen: number;
  firstTime: number;
  lastCandle: Candle;
  prevLastCandle?: Candle;
  append: boolean;
  shiftedFirst?: boolean;
}

export type PinePlotDelta =
  | { unchanged: true }
  | {
      unchanged: false;
      mode: 'tail';
      totalLen: number;
      tail: PinePlotOutput['data'];
      removedLast?: boolean;
      color?: string;
    }
  | { unchanged: false; mode: 'full'; plot: PinePlotOutput };

export interface PineDeltaResult {
  mode: 'delta';
  ok: true;
  overlay: boolean;
  isStrategy: boolean;
  hlinesCount: number;
  hasSubMarkers: boolean;
  format?: 'price' | 'volume' | 'percent';
  precision?: number;
  plots: PinePlotDelta[];
  tradeMarkers?: PineTradeMarker[];
  shapes?: PineShapeSeriesOutput[];
  markers?: PineMarkerOutput[];
  fills?: PineFillOutput[];
  bgcolors?: PineBgColorOutput[];
  tables?: PineTableOutput[];
  lines?: PineLineOutput[];
  labels?: PineLabelOutput[];
  boxes?: PineBoxOutput[];
  linefills?: PineLineFillOutput[];
  hasOverlay: boolean;
  hasDrawings: boolean;
}

export interface PineEvalResult {
  ok: boolean;
  error?: string;
  plots: { title: string; tail: { time: number; value: number }[] }[];
  strategyEvents: PineStrategyEvent[];
  alertConditions: { index: number; title: string; message: string; triggeredTimes: number[] }[];
  alertCalls: PineAlertCallOutput[];
}

export type PineWorkerResultItem =
  | { indicatorId: string; mode: 'full'; result: PineExecutionResult }
  | { indicatorId: string; mode: 'delta'; delta: PineDeltaResult }
  | { indicatorId: string; mode: 'eval'; evalResult: PineEvalResult }
  | { indicatorId: string; mode: 'report'; reportResult: PineReportResult };

export type PineWorkerRunRequest = {
  type: 'run';
  jobId: number;
  paneId: string;
  symbol: string;
  interval: string;
  theme: 'dark' | 'light';
  lastBarConfirmed: boolean;
  responseMode?: PineWorkerResponseMode;
  invalidateSnap?: boolean;
  mtfMode?: 'full' | 'delta' | 'cached' | 'none';
  mtfCandles?: Record<string, Candle[]>;
  mtfDeltas?: PineMtfDeltaItem[];
  mtfRemovedTfs?: string[];
  scripts: PineWorkerScriptTask[];
} & (
  | {
      candlesMode: 'full';
      candles: Candle[];
    }
  | {
      candlesMode: 'delta';
      expectedLen: number;
      firstTime: number;
      lastCandle: Candle;
      prevLastCandle?: Candle;
      append: boolean;
      shiftedFirst?: boolean;
    }
);

export type PineWorkerRequest =
  | PineWorkerRunRequest
  | {
      type: 'clear';
      paneId: string;
    };

export type PineWorkerResponse =
  | {
      type: 'result';
      jobId: number;
      paneId: string;
      durationMs: number;
      results: PineWorkerResultItem[];
    }
  | {
      type: 'need_full';
      jobId: number;
      paneId: string;
    };

interface CachedPaneCandles {
  symbol: string;
  interval: string;
  candles: Candle[];
}

interface CachedPlotMeta {
  title: string;
  style: PinePlotOutput['style'];
  lineWidth: number;
  lineBreak: boolean;
  statusLineOnly: boolean;
  color: string;
  len: number;
  lastTime: number;
  lastVal: number;
  lastColor: string | undefined;
  prevTime: number;
  prevVal: number;
  prevColor: string | undefined;
}

interface CachedSentSnap {
  taskSig: string;
  overlay: boolean;
  hlinesCount: number;
  plots: CachedPlotMeta[];
  tradeMarkersSig: string;
  shapesSig: string;
  markersSig: string;
  fillsSig: string;
  bgcolorsSig: string;
  tablesSig: string;
  linesSig: string;
  labelsSig: string;
  boxesSig: string;
  linefillsSig: string;
}

const paneCandlesCache = new Map<string, CachedPaneCandles>();
const paneMtfCandlesCache = new Map<string, Record<string, Candle[]>>();
const lastSentChartSnapByPane = new Map<string, Map<string, CachedSentSnap>>();

function stableSerializeObj(obj: Record<string, unknown> | undefined): string {
  if (!obj) return '';
  const keys = Object.keys(obj).sort();
  let out = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = obj[k];
    if (v === undefined) continue;
    out += `${k}=${String(v)};`;
  }
  return out;
}

function buildTaskSig(task: PineWorkerScriptTask, theme: 'dark' | 'light'): string {
  return `${task.code}\0${stableSerializeObj(task.inputOverrides)}\0${stableSerializeObj(task.strategyOverrides as Record<string, unknown> | undefined)}\0${theme}`;
}

function buildTradeMarkersSig(arr: PineTradeMarker[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  const last = arr[n - 1];
  const prev = n >= 2 ? arr[n - 2] : undefined;
  return `${n}|${last.time}:${last.kind}:${last.price}:${last.qty}:${last.text}|${prev ? `${prev.time}:${prev.kind}:${prev.price}` : ''}`;
}

function buildShapesSig(arr: PineShapeSeriesOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  let s = `${n}|`;
  for (let i = 0; i < n; i++) {
    const sh = arr[i];
    const pn = sh.points.length;
    const lp = pn > 0 ? sh.points[pn - 1] : undefined;
    s += `${sh.title}:${sh.style}:${sh.location}:${sh.color}:${pn}:${lp ? `${lp.time}:${lp.color ?? ''}` : ''};`;
  }
  return s;
}

function buildMarkersSig(arr: PineMarkerOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  const last = arr[n - 1];
  const prev = n >= 2 ? arr[n - 2] : undefined;
  return `${n}|${last.time}:${last.position}:${last.shape}:${last.color}:${last.text ?? ''}|${prev ? `${prev.time}:${prev.shape}` : ''}`;
}

function buildFillsSig(arr: PineFillOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  let s = `${n}|`;
  for (let i = 0; i < n; i++) {
    const f = arr[i];
    if (f.kind === 'hline') {
      s += `h:${f.price1}:${f.price2}:${f.color};`;
    } else {
      const l1 = f.data1.length;
      const l2 = f.data2.length;
      const p1 = l1 > 0 ? f.data1[l1 - 1] : undefined;
      const p2 = l2 > 0 ? f.data2[l2 - 1] : undefined;
      const col = f.kind === 'plot' ? f.color : `${f.topColor}:${f.bottomColor}`;
      s += `${f.kind}:${col}:${l1}:${p1 ? `${p1.time}:${p1.value}` : ''}:${l2}:${p2 ? `${p2.time}:${p2.value}` : ''};`;
    }
  }
  return s;
}

function buildBgColorsSig(arr: PineBgColorOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  let s = `${n}|`;
  for (let i = 0; i < n; i++) {
    const b = arr[i];
    const bn = b.bars.length;
    const fb = bn > 0 ? b.bars[0] : undefined;
    const lb = bn > 0 ? b.bars[bn - 1] : undefined;
    let h = 2166136261;
    for (let k = 0; k < bn; k++) {
      const bar = b.bars[k];
      h ^= bar.time | 0;
      h = Math.imul(h, 16777619);
      const col = bar.color;
      for (let j = 0; j < col.length; j++) {
        h ^= col.charCodeAt(j);
        h = Math.imul(h, 16777619);
      }
    }
    s += `${b.title}:${bn}:${fb ? `${fb.time}:${fb.color}` : ''}:${lb ? `${lb.time}:${lb.color}` : ''}:${(h >>> 0).toString(16)};`;
  }
  return s;
}

function buildTablesSig(arr: PineTableOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  let s = `${n}|`;
  for (let ti = 0; ti < n; ti++) {
    const tbl = arr[ti];
    s += `${tbl.id}|${tbl.position}|${tbl.rows}x${tbl.columns};`;
    for (let ci = 0; ci < tbl.cells.length; ci++) {
      const c = tbl.cells[ci];
      s += `${c.row}:${c.col}=${c.text}|${c.textColor ?? ''}|${c.bgcolor ?? ''},`;
    }
  }
  return s;
}

function buildLinesSig(arr: PineLineOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  const f = arr[0];
  const l = arr[n - 1];
  return `${n}|${f.id}:${f.x1}:${f.y1}:${f.x2}:${f.y2}|${l.id}:${l.x1}:${l.y1}:${l.x2}:${l.y2}:${l.color}:${l.style}`;
}

function buildLabelsSig(arr: PineLabelOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  const f = arr[0];
  const l = arr[n - 1];
  return `${n}|${f.id}:${f.x}:${f.y}:${f.text}|${l.id}:${l.x}:${l.y}:${l.text}:${l.color}`;
}

function buildBoxesSig(arr: PineBoxOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  const f = arr[0];
  const l = arr[n - 1];
  return `${n}|${f.id}:${f.left}:${f.top}:${f.right}:${f.bottom}|${l.id}:${l.left}:${l.top}:${l.right}:${l.bottom}:${l.bgcolor}`;
}

function buildLinefillsSig(arr: PineLineFillOutput[]): string {
  const n = arr.length;
  if (n === 0) return '0';
  const l = arr[n - 1];
  return `${n}|${l.id}:${l.line1}:${l.line2}:${l.color}`;
}

function buildPlotMeta(pl: PinePlotOutput): CachedPlotMeta {
  const len = pl.data.length;
  const last = len > 0 ? pl.data[len - 1] : undefined;
  const prev = len >= 2 ? pl.data[len - 2] : undefined;
  return {
    title: pl.title,
    style: pl.style,
    lineWidth: pl.lineWidth,
    lineBreak: Boolean(pl.lineBreak),
    statusLineOnly: Boolean(pl.statusLineOnly),
    color: pl.color,
    len,
    lastTime: last ? last.time : 0,
    lastVal: last ? last.value : NaN,
    lastColor: last ? last.color : undefined,
    prevTime: prev ? prev.time : 0,
    prevVal: prev ? prev.value : NaN,
    prevColor: prev ? prev.color : undefined,
  };
}

function buildSentSnap(res: PineExecutionResult, taskSig: string): CachedSentSnap {
  return {
    taskSig,
    overlay: res.overlay,
    hlinesCount: res.hlines.length,
    plots: res.plots.map(buildPlotMeta),
    tradeMarkersSig: buildTradeMarkersSig(res.tradeMarkers),
    shapesSig: buildShapesSig(res.shapes),
    markersSig: buildMarkersSig(res.markers),
    fillsSig: buildFillsSig(res.fills),
    bgcolorsSig: buildBgColorsSig(res.bgcolors),
    tablesSig: buildTablesSig(res.tables),
    linesSig: buildLinesSig(res.lines),
    labelsSig: buildLabelsSig(res.labels),
    boxesSig: buildBoxesSig(res.boxes),
    linefillsSig: buildLinefillsSig(res.linefills),
  };
}

function sameVal(a: number, b: number): boolean {
  return a === b || (Number.isNaN(a) && Number.isNaN(b));
}

function buildDeltaResult(
  prev: CachedSentSnap,
  res: PineExecutionResult,
  taskSig: string
): { delta: PineDeltaResult; nextSnap: CachedSentSnap } | null {
  if (!res.ok) return null;
  if (prev.taskSig !== taskSig) return null;
  if (prev.overlay !== res.overlay) return null;
  if (prev.hlinesCount !== res.hlines.length) return null;
  if (prev.plots.length !== res.plots.length) return null;

  const plotDeltas: PinePlotDelta[] = [];
  for (let i = 0; i < res.plots.length; i++) {
    const pm = prev.plots[i];
    const pl = res.plots[i];
    if (
      pm.title !== pl.title ||
      pm.style !== pl.style ||
      pm.lineWidth !== pl.lineWidth ||
      pm.lineBreak !== Boolean(pl.lineBreak) ||
      pm.statusLineOnly !== Boolean(pl.statusLineOnly)
    ) {
      return null;
    }
    const newLen = pl.data.length;
    const newLast = newLen > 0 ? pl.data[newLen - 1] : undefined;
    const newPrev = newLen >= 2 ? pl.data[newLen - 2] : undefined;

    if (newLen === pm.len) {
      if (newLen === 0) {
        plotDeltas.push({ unchanged: true });
      } else if (
        newLast &&
        newLast.time === pm.lastTime &&
        sameVal(newLast.value, pm.lastVal) &&
        newLast.color === pm.lastColor &&
        pm.color === pl.color
      ) {
        plotDeltas.push({ unchanged: true });
      } else if (
        newLen === 1 ||
        (newPrev &&
          newPrev.time === pm.prevTime &&
          sameVal(newPrev.value, pm.prevVal) &&
          newPrev.color === pm.prevColor)
      ) {
        plotDeltas.push({
          unchanged: false,
          mode: 'tail',
          totalLen: newLen,
          tail: [pl.data[newLen - 1]],
          color: pl.color,
        });
      } else {
        plotDeltas.push({ unchanged: false, mode: 'full', plot: pl });
      }
    } else if (
      newLen === pm.len + 1 &&
      pm.len >= 1 &&
      newPrev &&
      newPrev.time === pm.lastTime
    ) {
      plotDeltas.push({
        unchanged: false,
        mode: 'tail',
        totalLen: newLen,
        tail: pl.data.slice(-2),
        color: pl.color,
      });
    } else if (newLen === pm.len + 1 && pm.len === 0) {
      plotDeltas.push({
        unchanged: false,
        mode: 'tail',
        totalLen: newLen,
        tail: pl.data.slice(-1),
        color: pl.color,
      });
    } else if (
      pm.lineBreak &&
      newLen === pm.len - 1 &&
      pm.len >= 2 &&
      newLast &&
      newLast.time === pm.prevTime &&
      sameVal(newLast.value, pm.prevVal) &&
      newLast.color === pm.prevColor
    ) {
      plotDeltas.push({
        unchanged: false,
        mode: 'tail',
        totalLen: newLen,
        tail: [pl.data[newLen - 1]],
        removedLast: true,
        color: pl.color,
      });
    } else {
      plotDeltas.push({ unchanged: false, mode: 'full', plot: pl });
    }
  }

  const nextSnap = buildSentSnap(res, taskSig);
  const delta: PineDeltaResult = {
    mode: 'delta',
    ok: true,
    overlay: res.overlay,
    isStrategy: res.isStrategy,
    hlinesCount: res.hlines.length,
    hasSubMarkers: !res.overlay && res.markers.length > 0,
    format: res.format,
    precision: res.precision,
    plots: plotDeltas,
    hasOverlay: res.overlay && (res.shapes.length > 0 || res.tradeMarkers.length > 0),
    hasDrawings:
      res.overlay &&
      (res.lines.length > 0 ||
        res.labels.length > 0 ||
        res.boxes.length > 0 ||
        res.linefills.length > 0),
  };

  if (nextSnap.tradeMarkersSig !== prev.tradeMarkersSig) delta.tradeMarkers = res.tradeMarkers;
  if (nextSnap.shapesSig !== prev.shapesSig) delta.shapes = res.shapes;
  if (nextSnap.markersSig !== prev.markersSig) delta.markers = res.markers;
  if (nextSnap.fillsSig !== prev.fillsSig) delta.fills = res.fills;
  if (nextSnap.bgcolorsSig !== prev.bgcolorsSig) delta.bgcolors = res.bgcolors;
  if (nextSnap.tablesSig !== prev.tablesSig) delta.tables = res.tables;
  if (nextSnap.linesSig !== prev.linesSig) delta.lines = res.lines;
  if (nextSnap.labelsSig !== prev.labelsSig) delta.labels = res.labels;
  if (nextSnap.boxesSig !== prev.boxesSig) delta.boxes = res.boxes;
  if (nextSnap.linefillsSig !== prev.linefillsSig) delta.linefills = res.linefills;

  return { delta, nextSnap };
}

function buildEvalResult(res: PineExecutionResult, candles: Candle[]): PineEvalResult {
  if (!res.ok) {
    return {
      ok: false,
      error: res.error,
      plots: [],
      strategyEvents: [],
      alertConditions: [],
      alertCalls: [],
    };
  }
  const cutoffIdx = Math.max(0, candles.length - 4);
  const cutoffTime = candles.length > 0 ? candles[cutoffIdx].time : 0;

  return {
    ok: true,
    plots: res.plots.map((pl) => ({
      title: pl.title,
      tail: pl.data.slice(-4).map((p) => ({ time: p.time, value: p.value })),
    })),
    strategyEvents: res.strategyEvents.filter((ev) => ev.time >= cutoffTime),
    alertConditions: res.alertConditions.map((ac) => ({
      index: ac.index,
      title: ac.title,
      message: ac.message,
      triggeredTimes: ac.triggeredTimes.filter((t) => t >= cutoffTime),
    })),
    alertCalls: res.alertCalls.filter((ac) => ac.time >= cutoffTime),
  };
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<PineWorkerRequest>) => void) | null;
  postMessage: (msg: PineWorkerResponse) => void;
};

workerScope.onmessage = (ev: MessageEvent<PineWorkerRequest>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'clear') {
    paneCandlesCache.delete(msg.paneId);
    paneMtfCandlesCache.delete(msg.paneId);
    lastSentChartSnapByPane.delete(msg.paneId);
    return;
  }

  let effectiveMtfCandles: Record<string, Candle[]> | undefined;
  if (msg.mtfMode === 'none') {
    paneMtfCandlesCache.delete(msg.paneId);
    effectiveMtfCandles = undefined;
  } else if (msg.mtfMode === 'cached') {
    const cachedMtf = paneMtfCandlesCache.get(msg.paneId);
    if (!cachedMtf) {
      workerScope.postMessage({
        type: 'need_full',
        jobId: msg.jobId,
        paneId: msg.paneId,
      });
      return;
    }
    effectiveMtfCandles = cachedMtf;
  } else if (msg.mtfMode === 'delta') {
    const cachedMtf = paneMtfCandlesCache.get(msg.paneId);
    if (!cachedMtf) {
      workerScope.postMessage({
        type: 'need_full',
        jobId: msg.jobId,
        paneId: msg.paneId,
      });
      return;
    }
    if (msg.mtfRemovedTfs) {
      for (let i = 0; i < msg.mtfRemovedTfs.length; i += 1) {
        delete cachedMtf[msg.mtfRemovedTfs[i]];
      }
    }
    if (msg.mtfDeltas) {
      for (let i = 0; i < msg.mtfDeltas.length; i += 1) {
        const d = msg.mtfDeltas[i];
        const arr = cachedMtf[d.tf];
        if (!arr || arr.length === 0) {
          workerScope.postMessage({
            type: 'need_full',
            jobId: msg.jobId,
            paneId: msg.paneId,
          });
          return;
        }
        if (d.shiftedFirst) {
          if (arr.length < 2 || arr[1].time !== d.firstTime || arr.length !== d.expectedLen) {
            workerScope.postMessage({
              type: 'need_full',
              jobId: msg.jobId,
              paneId: msg.paneId,
            });
            return;
          }
          arr.shift();
          if (d.prevLastCandle) {
            arr[arr.length - 1] = d.prevLastCandle;
          }
          arr.push(d.lastCandle);
        } else {
          if (arr[0].time !== d.firstTime) {
            workerScope.postMessage({
              type: 'need_full',
              jobId: msg.jobId,
              paneId: msg.paneId,
            });
            return;
          }
          if (d.append) {
            if (arr.length !== d.expectedLen - 1) {
              workerScope.postMessage({
                type: 'need_full',
                jobId: msg.jobId,
                paneId: msg.paneId,
              });
              return;
            }
            if (d.prevLastCandle) {
              arr[arr.length - 1] = d.prevLastCandle;
            }
            arr.push(d.lastCandle);
          } else {
            if (arr.length !== d.expectedLen) {
              workerScope.postMessage({
                type: 'need_full',
                jobId: msg.jobId,
                paneId: msg.paneId,
              });
              return;
            }
            arr[arr.length - 1] = d.lastCandle;
          }
        }
      }
    }
    effectiveMtfCandles = cachedMtf;
  } else {
    if (msg.mtfCandles && Object.keys(msg.mtfCandles).length > 0) {
      paneMtfCandlesCache.set(msg.paneId, msg.mtfCandles);
      effectiveMtfCandles = msg.mtfCandles;
    } else {
      paneMtfCandlesCache.delete(msg.paneId);
      effectiveMtfCandles = undefined;
    }
  }

  let candles: Candle[];
  if (msg.candlesMode === 'full') {
    lastSentChartSnapByPane.delete(msg.paneId);
    candles = msg.candles;
    paneCandlesCache.set(msg.paneId, {
      symbol: msg.symbol,
      interval: msg.interval,
      candles,
    });
  } else {
    if (msg.invalidateSnap) {
      lastSentChartSnapByPane.delete(msg.paneId);
    }
    const entry = paneCandlesCache.get(msg.paneId);
    if (
      !entry ||
      entry.symbol !== msg.symbol ||
      entry.interval !== msg.interval ||
      entry.candles.length === 0 ||
      (!msg.shiftedFirst && entry.candles[0].time !== msg.firstTime)
    ) {
      workerScope.postMessage({
        type: 'need_full',
        jobId: msg.jobId,
        paneId: msg.paneId,
      });
      return;
    }
    if (msg.shiftedFirst) {
      if (
        entry.candles.length < 2 ||
        entry.candles[1].time !== msg.firstTime ||
        entry.candles.length !== msg.expectedLen
      ) {
        workerScope.postMessage({
          type: 'need_full',
          jobId: msg.jobId,
          paneId: msg.paneId,
        });
        return;
      }
      entry.candles.shift();
      if (msg.prevLastCandle) {
        entry.candles[entry.candles.length - 1] = msg.prevLastCandle;
      }
      entry.candles.push(msg.lastCandle);
    } else if (msg.append) {
      if (entry.candles.length !== msg.expectedLen - 1) {
        workerScope.postMessage({
          type: 'need_full',
          jobId: msg.jobId,
          paneId: msg.paneId,
        });
        return;
      }
      if (msg.prevLastCandle) {
        entry.candles[entry.candles.length - 1] = msg.prevLastCandle;
      }
      entry.candles.push(msg.lastCandle);
    } else {
      if (entry.candles.length !== msg.expectedLen) {
        workerScope.postMessage({
          type: 'need_full',
          jobId: msg.jobId,
          paneId: msg.paneId,
        });
        return;
      }
      entry.candles[entry.candles.length - 1] = msg.lastCandle;
    }
    candles = entry.candles;
  }

  const responseMode: PineWorkerResponseMode = msg.responseMode ?? 'full';
  const t0 = performance.now();
  const hasMtf = effectiveMtfCandles && Object.keys(effectiveMtfCandles).length > 0;
  let snapMap = lastSentChartSnapByPane.get(msg.paneId);
  if (!snapMap && responseMode !== 'eval' && responseMode !== 'report') {
    snapMap = new Map<string, CachedSentSnap>();
    lastSentChartSnapByPane.set(msg.paneId, snapMap);
  }

  const results: PineWorkerResultItem[] = [];
  for (let i = 0; i < msg.scripts.length; i += 1) {
    const task = msg.scripts[i];
    const taskSig =
      responseMode !== 'eval' && responseMode !== 'report' ? buildTaskSig(task, msg.theme) : '';
    const result = executePineScript(
      task.code,
      candles,
      task.inputOverrides,
      task.strategyOverrides,
      {
        symbol: msg.symbol,
        interval: msg.interval,
        mtfCandles: hasMtf ? effectiveMtfCandles : undefined,
        theme: msg.theme,
        lastBarConfirmed: msg.lastBarConfirmed,
        skipStrategyReport: task.skipStrategyReport,
      }
    );

    if (responseMode === 'eval') {
      results.push({
        indicatorId: task.indicatorId,
        mode: 'eval',
        evalResult: buildEvalResult(result, candles),
      });
      continue;
    }

    if (responseMode === 'report') {
      results.push({
        indicatorId: task.indicatorId,
        mode: 'report',
        reportResult: {
          ok: result.ok,
          error: result.ok ? undefined : result.error,
          errorLine: result.ok ? undefined : result.errorLine,
          strategySummary: result.ok ? result.strategySummary : undefined,
          strategyReport: result.ok ? result.strategyReport : undefined,
        },
      });
      continue;
    }

    if (responseMode === 'delta' && msg.candlesMode === 'delta' && snapMap) {
      const prevSnap = snapMap.get(task.indicatorId);
      if (prevSnap && result.ok) {
        const deltaOut = buildDeltaResult(prevSnap, result, taskSig);
        if (deltaOut) {
          snapMap.set(task.indicatorId, deltaOut.nextSnap);
          results.push({ indicatorId: task.indicatorId, mode: 'delta', delta: deltaOut.delta });
          continue;
        }
      }
    }

    if (snapMap) {
      if (result.ok) snapMap.set(task.indicatorId, buildSentSnap(result, taskSig));
      else snapMap.delete(task.indicatorId);
    }
    results.push({ indicatorId: task.indicatorId, mode: 'full', result });
  }
  const durationMs = performance.now() - t0;

  workerScope.postMessage({
    type: 'result',
    jobId: msg.jobId,
    paneId: msg.paneId,
    durationMs,
    results,
  });
};
