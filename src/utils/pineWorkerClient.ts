import type { Candle } from '../types/trading';
import { executePineScript, type PineExecutionResult } from './pineEngine';
import type {
  PineDeltaResult,
  PineEvalResult,
  PineWorkerRequest,
  PineWorkerResponse,
  PineWorkerResponseMode,
  PineWorkerScriptTask,
} from './pineWorker';

export type { PineDeltaResult, PineEvalResult, PineWorkerResponseMode, PineWorkerScriptTask };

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
  durationMs: number;
}

interface PaneSentMeta {
  symbol: string;
  interval: string;
  len: number;
  firstTime: number;
  lastTime: number;
}

interface PendingJob {
  jobId: number;
  params: RunPineWorkerParams;
  resolve: (out: RunPineWorkerOutput | null) => void;
  resentFull?: boolean;
}

let workerInstance: Worker | null = null;
let workerDisabled = false;
let nextJobId = 1;

const lastSentMetaByPane = new Map<string, PaneSentMeta>();
const lastSentMtfSigByPane = new Map<string, string>();
const snapDirtyByPane = new Set<string>();
const inFlightByPane = new Map<string, PendingJob>();
const queuedByPane = new Map<string, PendingJob>();
const latestJobIdByPane = new Map<string, number>();

const isFullMode = (m?: PineWorkerResponseMode): boolean => (m ?? 'full') === 'full';

function buildMtfSig(mtfCandles?: Record<string, Candle[]>): string {
  if (!mtfCandles) return '';
  const keys = Object.keys(mtfCandles).sort();
  if (keys.length === 0) return '';
  let sig = '';
  for (let i = 0; i < keys.length; i += 1) {
    const tf = keys[i];
    const arr = mtfCandles[tf];
    const len = arr?.length ?? 0;
    const first = len > 0 ? arr[0] : undefined;
    const last = len > 0 ? arr[len - 1] : undefined;
    sig += `${tf}:${len}:${first?.time ?? 0}:${last?.time ?? 0}:${last?.close ?? 0}:${last?.volume ?? 0};`;
  }
  return sig;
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
    } else {
      results.set(task.indicatorId, result);
    }
  }
  return { results, deltas, evals, durationMs: performance.now() - t0 };
}

function buildMeta(params: RunPineWorkerParams): PaneSentMeta {
  const c = params.candles;
  return {
    symbol: params.symbol,
    interval: params.interval,
    len: c.length,
    firstTime: c.length > 0 ? c[0].time : 0,
    lastTime: c.length > 0 ? c[c.length - 1].time : 0,
  };
}

function dispatchJob(worker: Worker, job: PendingJob, forceFull = false): void {
  const { params, jobId } = job;
  const c = params.candles;
  const prev = lastSentMetaByPane.get(params.paneId);
  const canDelta =
    !forceFull &&
    prev !== undefined &&
    prev.symbol === params.symbol &&
    prev.interval === params.interval &&
    c.length > 0 &&
    prev.firstTime === c[0].time &&
    (c.length === prev.len || c.length === prev.len + 1) &&
    (c.length === prev.len
      ? c[c.length - 1].time === prev.lastTime
      : c[c.length - 2].time === prev.lastTime);

  const hasMtf = params.mtfCandles && Object.keys(params.mtfCandles).length > 0;
  let mtfMode: 'full' | 'cached' | 'none';
  let sendMtfCandles: Record<string, Candle[]> | undefined;
  if (!hasMtf) {
    mtfMode = 'none';
    sendMtfCandles = undefined;
    lastSentMtfSigByPane.delete(params.paneId);
  } else {
    const curMtfSig = buildMtfSig(params.mtfCandles);
    if (!forceFull && lastSentMtfSigByPane.get(params.paneId) === curMtfSig) {
      mtfMode = 'cached';
      sendMtfCandles = undefined;
    } else {
      mtfMode = 'full';
      sendMtfCandles = params.mtfCandles;
      lastSentMtfSigByPane.set(params.paneId, curMtfSig);
    }
  }
  const invalidateSnap = snapDirtyByPane.delete(params.paneId);
  let req: PineWorkerRequest;
  if (canDelta) {
    const append = c.length === prev.len + 1;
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
      mtfMode,
      mtfCandles: sendMtfCandles,
      scripts: params.scripts,
      candlesMode: 'delta',
      expectedLen: c.length,
      firstTime: c[0].time,
      lastCandle: c[c.length - 1],
      prevLastCandle: append ? c[c.length - 2] : undefined,
      append,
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
      mtfMode,
      mtfCandles: sendMtfCandles,
      scripts: params.scripts,
      candlesMode: 'full',
      candles: c,
    };
  }

  lastSentMetaByPane.set(params.paneId, buildMeta(params));
  inFlightByPane.set(params.paneId, job);
  worker.postMessage(req);
}

function flushQueue(paneId: string): void {
  if (!workerInstance || inFlightByPane.has(paneId)) return;
  const queued = queuedByPane.get(paneId);
  if (!queued) return;
  queuedByPane.delete(paneId);
  latestJobIdByPane.set(paneId, queued.jobId);
  try {
    dispatchJob(workerInstance, queued);
  } catch {
    disableWorkerAndFallback();
    queued.resolve(runSyncFallback(queued.params));
  }
}

function disableWorkerAndFallback(): void {
  workerDisabled = true;
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
  const pending: PendingJob[] = [];
  inFlightByPane.forEach((j) => pending.push(j));
  inFlightByPane.clear();
  queuedByPane.forEach((j) => pending.push(j));
  queuedByPane.clear();
  lastSentMetaByPane.clear();
  lastSentMtfSigByPane.clear();
  snapDirtyByPane.clear();
  for (const j of pending) {
    if (latestJobIdByPane.get(j.params.paneId) === j.jobId) {
      j.resolve(runSyncFallback(j.params));
    } else {
      j.resolve(null);
    }
  }
}

function ensureWorker(): Worker | null {
  if (workerDisabled) return null;
  if (workerInstance) return workerInstance;
  if (typeof Worker === 'undefined') {
    workerDisabled = true;
    return null;
  }
  try {
    const worker = new Worker(new URL('./pineWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<PineWorkerResponse>) => {
      const msg = ev.data;
      if (!msg) return;
      const inFlight = inFlightByPane.get(msg.paneId);
      if (!inFlight || inFlight.jobId !== msg.jobId) {
        return;
      }

      if (msg.type === 'need_full') {
        if (!inFlight.resentFull) {
          inFlight.resentFull = true;
          try {
            dispatchJob(worker, inFlight, true);
            return;
          } catch {
            disableWorkerAndFallback();
            return;
          }
        }
        inFlightByPane.delete(msg.paneId);
        inFlight.resolve(runSyncFallback(inFlight.params));
        flushQueue(msg.paneId);
        return;
      }

      inFlightByPane.delete(msg.paneId);
      const isLatest = latestJobIdByPane.get(msg.paneId) === msg.jobId;
      if (isLatest) {
        const results = new Map<string, PineExecutionResult>();
        const deltas = new Map<string, PineDeltaResult>();
        const evals = new Map<string, PineEvalResult>();
        for (let i = 0; i < msg.results.length; i += 1) {
          const item = msg.results[i];
          if (item.mode === 'delta') {
            deltas.set(item.indicatorId, item.delta);
          } else if (item.mode === 'eval') {
            evals.set(item.indicatorId, item.evalResult);
          } else {
            results.set(item.indicatorId, item.result);
          }
        }
        inFlight.resolve({ results, deltas, evals, durationMs: msg.durationMs });
      } else {
        if (inFlight.params.responseMode !== 'eval') {
          snapDirtyByPane.add(msg.paneId);
        }
        inFlight.resolve(null);
      }
      flushQueue(msg.paneId);
    };
    worker.onerror = () => {
      disableWorkerAndFallback();
    };
    workerInstance = worker;
    return worker;
  } catch {
    workerDisabled = true;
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
      durationMs: 0,
    });
  }
  const worker = ensureWorker();
  if (!worker) {
    return Promise.resolve(runSyncFallback(params));
  }

  return new Promise<RunPineWorkerOutput | null>((resolve) => {
    const jobId = nextJobId++;
    const job: PendingJob = { jobId, params, resolve };
    const inFlight = inFlightByPane.get(params.paneId);

    if (inFlight) {
      const prevQueued = queuedByPane.get(params.paneId);
      // Never let a delta (live tick) evict a queued full sync
      if (prevQueued && isFullMode(prevQueued.params.responseMode) && params.responseMode === 'delta') {
        resolve(null);
        return;
      }
      if (prevQueued) {
        prevQueued.resolve(null);
      }
      queuedByPane.set(params.paneId, job);
      // If a full sync is currently in-flight and a delta arrives, keep latestJobId on the full sync
      // so it delivers its full result before flushQueue promotes & dispatches the queued delta.
      if (!isFullMode(inFlight.params.responseMode) || isFullMode(params.responseMode)) {
        latestJobIdByPane.set(params.paneId, jobId);
      }
      return;
    }

    latestJobIdByPane.set(params.paneId, jobId);
    try {
      dispatchJob(worker, job);
    } catch {
      disableWorkerAndFallback();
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
  lastSentMetaByPane.delete(paneId);
  lastSentMtfSigByPane.delete(paneId);
  snapDirtyByPane.delete(paneId);
  const latest = latestJobIdByPane.get(paneId) ?? 0;
  latestJobIdByPane.set(paneId, latest + 1);
  const queued = queuedByPane.get(paneId);
  if (queued) {
    queuedByPane.delete(paneId);
    queued.resolve(null);
  }
  const inFlight = inFlightByPane.get(paneId);
  if (inFlight) {
    inFlightByPane.delete(paneId);
    inFlight.resolve(null);
  }
  if (workerInstance) {
    try {
      workerInstance.postMessage({ type: 'clear', paneId } satisfies PineWorkerRequest);
    } catch {
      // ignore
    }
  }
}
