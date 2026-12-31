import type { Candle } from '../types/trading';
import { executePineScript, type PineExecutionResult } from './pineEngine';
import type {
  PineDeltaResult,
  PineEvalResult,
  PineMtfDeltaItem,
  PineReportResult,
  PineWorkerRequest,
  PineWorkerResponse,
  PineWorkerResponseMode,
  PineWorkerScriptTask,
} from './pineWorker';

export type {
  PineDeltaResult,
  PineEvalResult,
  PineReportResult,
  PineWorkerResponseMode,
  PineWorkerScriptTask,
};

export interface RunPineWorkerParams {
  paneId: string;
  symbol: string;
  interval: string;
  theme: 'dark' | 'light';
  lastBarConfirmed: boolean;
  responseMode?: PineWorkerResponseMode;
  candles: Candle[];
  mtfCandles?: Record<string, Candle[]>;
  scripts: PineWorkerScriptTask[];
}

export interface RunPineWorkerOutput {
  results: Map<string, PineExecutionResult>;
  deltas: Map<string, PineDeltaResult>;
  evals: Map<string, PineEvalResult>;
  reports: Map<string, PineReportResult>;
  durationMs: number;
}

interface PaneSentMeta {
  symbol: string;
  interval: string;
  len: number;
  firstTime: number;
  secondTime: number;
  lastTime: number;
  lastOpen: number;
  lastHigh: number;
  lastLow: number;
  lastClose: number;
  lastVolume: number;
}

interface PendingJob {
  jobId: number;
  params: RunPineWorkerParams;
  resolve: (out: RunPineWorkerOutput | null) => void;
  resentFull?: boolean;
}

type WorkerSlotKey = 'chart' | 'bg';

interface WorkerSlotState {
  key: WorkerSlotKey;
  worker: Worker | null;
  disabled: boolean;
  restarts: number;
  lastSentMetaByPane: Map<string, PaneSentMeta>;
  lastSentMtfMetaByPane: Map<string, Map<string, PaneSentMeta>>;
  snapDirtyByPane: Set<string>;
  inFlightByPane: Map<string, PendingJob>;
  queuedByPane: Map<string, PendingJob>;
  latestJobIdByPane: Map<string, number>;
}

const MAX_WORKER_RESTARTS = 3;
let nextJobId = 1;

function createSlotState(key: WorkerSlotKey): WorkerSlotState {
  return {
    key,
    worker: null,
    disabled: false,
    restarts: 0,
    lastSentMetaByPane: new Map(),
    lastSentMtfMetaByPane: new Map(),
    snapDirtyByPane: new Set(),
    inFlightByPane: new Map(),
    queuedByPane: new Map(),
    latestJobIdByPane: new Map(),
  };
}

const workerSlots: Record<WorkerSlotKey, WorkerSlotState> = {
  chart: createSlotState('chart'),
  bg: createSlotState('bg'),
};

function selectWorkerSlot(paneId: string): WorkerSlotState {
  if (paneId === '__strategy_tester__' || paneId.startsWith('eval:')) {
    return workerSlots.bg;
  }
  return workerSlots.chart;
}

const isFullMode = (m?: PineWorkerResponseMode): boolean =>
  (m ?? 'full') === 'full' || m === 'report';

function buildArrayMeta(symbol: string, interval: string, c: Candle[]): PaneSentMeta {
  const len = c.length;
  const last = len > 0 ? c[len - 1] : undefined;
  return {
    symbol,
    interval,
    len,
    firstTime: len > 0 ? c[0].time : 0,
    secondTime: len >= 2 ? c[1].time : 0,
    lastTime: last ? last.time : 0,
    lastOpen: last ? last.open : 0,
    lastHigh: last ? last.high : 0,
    lastLow: last ? last.low : 0,
    lastClose: last ? last.close : 0,
    lastVolume: last ? last.volume : 0,
  };
}

function isArrayMetaUnchanged(prev: PaneSentMeta, cur: PaneSentMeta): boolean {
  return (
    prev.len === cur.len &&
    prev.firstTime === cur.firstTime &&
    prev.lastTime === cur.lastTime &&
    prev.lastOpen === cur.lastOpen &&
    prev.lastHigh === cur.lastHigh &&
    prev.lastLow === cur.lastLow &&
    prev.lastClose === cur.lastClose &&
    prev.lastVolume === cur.lastVolume
  );
}

function buildEvalFallback(res: PineExecutionResult, candles: Candle[]): PineEvalResult {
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

function runSyncFallback(params: RunPineWorkerParams): RunPineWorkerOutput {
  const t0 = performance.now();
  const hasMtf = params.mtfCandles && Object.keys(params.mtfCandles).length > 0;
  const results = new Map<string, PineExecutionResult>();
  const deltas = new Map<string, PineDeltaResult>();
  const evals = new Map<string, PineEvalResult>();
  const reports = new Map<string, PineReportResult>();
  for (let i = 0; i < params.scripts.length; i += 1) {
    const task = params.scripts[i];
    const result = executePineScript(
      task.code,
      params.candles,
      task.inputOverrides,
      task.strategyOverrides,
      {
        symbol: params.symbol,
        interval: params.interval,
        mtfCandles: hasMtf ? params.mtfCandles : undefined,
        theme: params.theme,
        lastBarConfirmed: params.lastBarConfirmed,
        skipStrategyReport: task.skipStrategyReport,
      }
    );
    if (params.responseMode === 'eval') {
      evals.set(task.indicatorId, buildEvalFallback(result, params.candles));
    } else if (params.responseMode === 'report') {
      reports.set(task.indicatorId, {
        ok: result.ok,
        error: result.ok ? undefined : result.error,
        errorLine: result.ok ? undefined : result.errorLine,
        strategySummary: result.ok ? result.strategySummary : undefined,
        strategyReport: result.ok ? result.strategyReport : undefined,
      });
    } else {
      results.set(task.indicatorId, result);
    }
  }
  return { results, deltas, evals, reports, durationMs: performance.now() - t0 };
}

function computeMtfPayload(
  slot: WorkerSlotState,
  paneId: string,
  symbol: string,
  mtfCandles: Record<string, Candle[]> | undefined,
  forceFull: boolean
): {
  mtfMode: 'full' | 'delta' | 'cached' | 'none';
  sendMtfCandles?: Record<string, Candle[]>;
  mtfDeltas?: PineMtfDeltaItem[];
  mtfRemovedTfs?: string[];
} {
  const keys = mtfCandles ? Object.keys(mtfCandles).sort() : [];
  if (keys.length === 0 || !mtfCandles) {
    slot.lastSentMtfMetaByPane.delete(paneId);
    return { mtfMode: 'none' };
  }

  const nextMetaMap = new Map<string, PaneSentMeta>();
  for (let i = 0; i < keys.length; i += 1) {
    const tf = keys[i];
    nextMetaMap.set(tf, buildArrayMeta(symbol, tf, mtfCandles[tf] ?? []));
  }

  const prevMetaMap = slot.lastSentMtfMetaByPane.get(paneId);
  if (forceFull || !prevMetaMap || prevMetaMap.size === 0) {
    slot.lastSentMtfMetaByPane.set(paneId, nextMetaMap);
    return { mtfMode: 'full', sendMtfCandles: mtfCandles };
  }

  const removedTfs: string[] = [];
  prevMetaMap.forEach((_m, tf) => {
    if (!nextMetaMap.has(tf)) removedTfs.push(tf);
  });

  const deltas: PineMtfDeltaItem[] = [];
  let canDeltaAll = true;
  for (let i = 0; i < keys.length; i += 1) {
    const tf = keys[i];
    const arr = mtfCandles[tf] ?? [];
    const curMeta = nextMetaMap.get(tf)!;
    const prevMeta = prevMetaMap.get(tf);
    if (!prevMeta || arr.length === 0 || prevMeta.symbol !== symbol) {
      canDeltaAll = false;
      break;
    }
    if (isArrayMetaUnchanged(prevMeta, curMeta)) {
      continue;
    }
    const sameFirst = prevMeta.firstTime === curMeta.firstTime;
    const isSameLen = sameFirst && curMeta.len === prevMeta.len && curMeta.lastTime === prevMeta.lastTime;
    const isAppend =
      sameFirst &&
      curMeta.len === prevMeta.len + 1 &&
      arr.length >= 2 &&
      arr[arr.length - 2].time === prevMeta.lastTime;
    const isShifted =
      !sameFirst &&
      prevMeta.len >= 2 &&
      curMeta.len === prevMeta.len &&
      curMeta.firstTime === prevMeta.secondTime &&
      arr.length >= 2 &&
      arr[arr.length - 2].time === prevMeta.lastTime;

    if (isSameLen) {
      deltas.push({
        tf,
        expectedLen: curMeta.len,
        firstTime: curMeta.firstTime,
        lastCandle: arr[arr.length - 1],
        append: false,
      });
    } else if (isAppend) {
      deltas.push({
        tf,
        expectedLen: curMeta.len,
        firstTime: curMeta.firstTime,
        lastCandle: arr[arr.length - 1],
        prevLastCandle: arr[arr.length - 2],
        append: true,
      });
    } else if (isShifted) {
      deltas.push({
        tf,
        expectedLen: curMeta.len,
        firstTime: curMeta.firstTime,
        lastCandle: arr[arr.length - 1],
        prevLastCandle: arr[arr.length - 2],
        append: true,
        shiftedFirst: true,
      });
    } else {
      canDeltaAll = false;
      break;
    }
  }

  slot.lastSentMtfMetaByPane.set(paneId, nextMetaMap);
  if (!canDeltaAll) {
    return { mtfMode: 'full', sendMtfCandles: mtfCandles };
  }
  if (deltas.length === 0 && removedTfs.length === 0) {
    return { mtfMode: 'cached' };
  }
  return {
    mtfMode: 'delta',
    mtfDeltas: deltas.length > 0 ? deltas : undefined,
    mtfRemovedTfs: removedTfs.length > 0 ? removedTfs : undefined,
  };
}

function dispatchJob(
  slot: WorkerSlotState,
  worker: Worker,
  job: PendingJob,
  forceFull = false
): void {
  const { params, jobId } = job;
  const c = params.candles;
  const prev = slot.lastSentMetaByPane.get(params.paneId);
  const sameCtx =
    !forceFull &&
    prev !== undefined &&
    prev.symbol === params.symbol &&
    prev.interval === params.interval &&
    c.length > 0;
  const canSameLen =
    sameCtx &&
    prev.firstTime === c[0].time &&
    c.length === prev.len &&
    c[c.length - 1].time === prev.lastTime;
  const canAppend =
    sameCtx &&
    prev.firstTime === c[0].time &&
    c.length === prev.len + 1 &&
    c.length >= 2 &&
    c[c.length - 2].time === prev.lastTime;
  const canShifted =
    sameCtx &&
    prev.firstTime !== c[0].time &&
    prev.len >= 2 &&
    c.length === prev.len &&
    c[0].time === prev.secondTime &&
    c.length >= 2 &&
    c[c.length - 2].time === prev.lastTime;
  const canDelta = canSameLen || canAppend || canShifted;

  const mtfPayload = computeMtfPayload(
    slot,
    params.paneId,
    params.symbol,
    params.mtfCandles,
    forceFull
  );
  const invalidateSnap = slot.snapDirtyByPane.delete(params.paneId);
  let req: PineWorkerRequest;
  if (canDelta) {
    const append = canAppend || canShifted;
    req = {
      type: 'run',
      jobId,
      paneId: params.paneId,
      symbol: params.symbol,
      interval: params.interval,
      theme: params.theme,
      lastBarConfirmed: params.lastBarConfirmed,
      responseMode: params.responseMode ?? 'full',
      invalidateSnap: invalidateSnap || undefined,
      mtfMode: mtfPayload.mtfMode,
      mtfCandles: mtfPayload.sendMtfCandles,
      mtfDeltas: mtfPayload.mtfDeltas,
      mtfRemovedTfs: mtfPayload.mtfRemovedTfs,
      scripts: params.scripts,
      candlesMode: 'delta',
      expectedLen: c.length,
      firstTime: c[0].time,
      lastCandle: c[c.length - 1],
      prevLastCandle: append ? c[c.length - 2] : undefined,
      append,
      shiftedFirst: canShifted || undefined,
    };
  } else {
    req = {
      type: 'run',
      jobId,
      paneId: params.paneId,
      symbol: params.symbol,
      interval: params.interval,
      theme: params.theme,
      lastBarConfirmed: params.lastBarConfirmed,
      responseMode: params.responseMode ?? 'full',
      invalidateSnap: invalidateSnap || undefined,
      mtfMode: mtfPayload.mtfMode,
      mtfCandles: mtfPayload.sendMtfCandles,
      mtfDeltas: mtfPayload.mtfDeltas,
      mtfRemovedTfs: mtfPayload.mtfRemovedTfs,
      scripts: params.scripts,
      candlesMode: 'full',
      candles: c,
    };
  }

  slot.lastSentMetaByPane.set(params.paneId, buildArrayMeta(params.symbol, params.interval, c));
  slot.inFlightByPane.set(params.paneId, job);
  worker.postMessage(req);
}

function flushQueue(slot: WorkerSlotState, paneId: string): void {
  if (!slot.worker || slot.inFlightByPane.has(paneId)) return;
  const queued = slot.queuedByPane.get(paneId);
  if (!queued) return;
  slot.queuedByPane.delete(paneId);
  slot.latestJobIdByPane.set(paneId, queued.jobId);
  try {
    dispatchJob(slot, slot.worker, queued);
  } catch {
    handleWorkerError(slot);
    queued.resolve(runSyncFallback(queued.params));
  }
}

function handleWorkerError(slot: WorkerSlotState): void {
  slot.restarts += 1;
  if (slot.restarts >= MAX_WORKER_RESTARTS) {
    slot.disabled = true;
  }
  if (slot.worker) {
    try {
      slot.worker.terminate();
    } catch {
      // ignore
    }
    slot.worker = null;
  }
  const pending: PendingJob[] = [];
  slot.inFlightByPane.forEach((j) => pending.push(j));
  slot.inFlightByPane.clear();
  slot.queuedByPane.forEach((j) => pending.push(j));
  slot.queuedByPane.clear();
  slot.lastSentMetaByPane.clear();
  slot.lastSentMtfMetaByPane.clear();
  slot.snapDirtyByPane.clear();
  for (const j of pending) {
    if (slot.latestJobIdByPane.get(j.params.paneId) === j.jobId) {
      j.resolve(runSyncFallback(j.params));
    } else {
      j.resolve(null);
    }
  }
}

function ensureWorker(slot: WorkerSlotState): Worker | null {
  if (slot.disabled) return null;
  if (slot.worker) return slot.worker;
  if (typeof Worker === 'undefined') {
    slot.disabled = true;
    return null;
  }
  try {
    const worker = new Worker(new URL('./pineWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<PineWorkerResponse>) => {
      const msg = ev.data;
      if (!msg) return;
      const inFlight = slot.inFlightByPane.get(msg.paneId);
      if (!inFlight || inFlight.jobId !== msg.jobId) {
        return;
      }

      if (msg.type === 'need_full') {
        if (!inFlight.resentFull) {
          inFlight.resentFull = true;
          try {
            dispatchJob(slot, worker, inFlight, true);
            return;
          } catch {
            handleWorkerError(slot);
            return;
          }
        }
        slot.inFlightByPane.delete(msg.paneId);
        inFlight.resolve(runSyncFallback(inFlight.params));
        flushQueue(slot, msg.paneId);
        return;
      }

      slot.inFlightByPane.delete(msg.paneId);
      const isLatest = slot.latestJobIdByPane.get(msg.paneId) === msg.jobId;
      if (isLatest) {
        const results = new Map<string, PineExecutionResult>();
        const deltas = new Map<string, PineDeltaResult>();
        const evals = new Map<string, PineEvalResult>();
        const reports = new Map<string, PineReportResult>();
        for (let i = 0; i < msg.results.length; i += 1) {
          const item = msg.results[i];
          if (item.mode === 'delta') {
            deltas.set(item.indicatorId, item.delta);
          } else if (item.mode === 'eval') {
            evals.set(item.indicatorId, item.evalResult);
          } else if (item.mode === 'report') {
            reports.set(item.indicatorId, item.reportResult);
          } else {
            results.set(item.indicatorId, item.result);
          }
        }
        inFlight.resolve({ results, deltas, evals, reports, durationMs: msg.durationMs });
      } else {
        if (
          inFlight.params.responseMode !== 'eval' &&
          inFlight.params.responseMode !== 'report'
        ) {
          slot.snapDirtyByPane.add(msg.paneId);
        }
        inFlight.resolve(null);
      }
      flushQueue(slot, msg.paneId);
    };
    worker.onerror = () => {
      handleWorkerError(slot);
    };
    slot.worker = worker;
    return worker;
  } catch {
    slot.disabled = true;
    return null;
  }
}

export function runPineScriptsInWorker(
  params: RunPineWorkerParams
): Promise<RunPineWorkerOutput | null> {
  if (params.scripts.length === 0 || params.candles.length === 0) {
    return Promise.resolve({
      results: new Map(),
      deltas: new Map(),
      evals: new Map(),
      reports: new Map(),
      durationMs: 0,
    });
  }
  const slot = selectWorkerSlot(params.paneId);
  const worker = ensureWorker(slot);
  if (!worker) {
    return Promise.resolve(runSyncFallback(params));
  }

  return new Promise<RunPineWorkerOutput | null>((resolve) => {
    const jobId = nextJobId++;
    const job: PendingJob = { jobId, params, resolve };
    const inFlight = slot.inFlightByPane.get(params.paneId);

    if (inFlight) {
      const prevQueued = slot.queuedByPane.get(params.paneId);
      // Never let a delta (live tick) evict a queued full/report sync
      if (prevQueued && isFullMode(prevQueued.params.responseMode) && params.responseMode === 'delta') {
        resolve(null);
        return;
      }
      if (prevQueued) {
        prevQueued.resolve(null);
      }
      slot.queuedByPane.set(params.paneId, job);
      if (!isFullMode(inFlight.params.responseMode) || isFullMode(params.responseMode)) {
        slot.latestJobIdByPane.set(params.paneId, jobId);
      }
      return;
    }

    slot.latestJobIdByPane.set(params.paneId, jobId);
    try {
      dispatchJob(slot, worker, job);
    } catch {
      handleWorkerError(slot);
      resolve(runSyncFallback(params));
    }
  });
}

export function runPineEvalInWorker(params: {
  scope: string;
  symbol: string;
  interval: string;
  lastBarConfirmed: boolean;
  candles: Candle[];
  mtfCandles?: Record<string, Candle[]>;
  scripts: PineWorkerScriptTask[];
}): Promise<Map<string, PineEvalResult> | null> {
  const paneId = `eval:${params.scope}:${params.symbol.toUpperCase()}:${params.interval}`;
  return runPineScriptsInWorker({
    paneId,
    symbol: params.symbol,
    interval: params.interval,
    theme: 'dark',
    lastBarConfirmed: params.lastBarConfirmed,
    responseMode: 'eval',
    candles: params.candles,
    mtfCandles: params.mtfCandles,
    scripts: params.scripts.map((s) => ({ ...s, skipStrategyReport: true })),
  }).then((out) => (out ? out.evals : null));
}

export function clearPineWorkerPane(paneId: string): void {
  const slot = selectWorkerSlot(paneId);
  slot.lastSentMetaByPane.delete(paneId);
  slot.lastSentMtfMetaByPane.delete(paneId);
  slot.snapDirtyByPane.delete(paneId);
  const latest = slot.latestJobIdByPane.get(paneId) ?? 0;
  slot.latestJobIdByPane.set(paneId, latest + 1);
  const queued = slot.queuedByPane.get(paneId);
  if (queued) {
    slot.queuedByPane.delete(paneId);
    queued.resolve(null);
  }
  const inFlight = slot.inFlightByPane.get(paneId);
  if (inFlight) {
    slot.inFlightByPane.delete(paneId);
    inFlight.resolve(null);
  }
  if (slot.worker) {
    try {
      slot.worker.postMessage({ type: 'clear', paneId } satisfies PineWorkerRequest);
    } catch {
      // ignore
    }
  }
}
