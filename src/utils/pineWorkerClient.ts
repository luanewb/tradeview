import type { Candle } from '../types/trading';
import { executePineScript, type PineExecutionResult } from './pineEngine';
import type {
  PineWorkerRequest,
  PineWorkerResponse,
  PineWorkerScriptTask,
} from './pineWorker';

export type { PineWorkerScriptTask };

export interface RunPineWorkerParams {
  paneId: string;
  symbol: string;
  interval: string;
  theme: 'dark' | 'light';
  lastBarConfirmed: boolean;
  candles: Candle[];
  mtfCandles?: Record<string, Candle[]>;
  scripts: PineWorkerScriptTask[];
}

export interface RunPineWorkerOutput {
  results: Map<string, PineExecutionResult>;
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
const inFlightByPane = new Map<string, PendingJob>();
const queuedByPane = new Map<string, PendingJob>();
const latestJobIdByPane = new Map<string, number>();

function runSyncFallback(params: RunPineWorkerParams): RunPineWorkerOutput {
  const t0 = performance.now();
  const hasMtf = params.mtfCandles && Object.keys(params.mtfCandles).length > 0;
  const results = new Map<string, PineExecutionResult>();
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
      }
    );
    results.set(task.indicatorId, result);
  }
  return { results, durationMs: performance.now() - t0 };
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
      mtfCandles: hasMtf ? params.mtfCandles : undefined,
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
      mtfCandles: hasMtf ? params.mtfCandles : undefined,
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
        for (let i = 0; i < msg.results.length; i += 1) {
          const item = msg.results[i];
          results.set(item.indicatorId, item.result);
        }
        inFlight.resolve({ results, durationMs: msg.durationMs });
      } else {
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
    return Promise.resolve({ results: new Map(), durationMs: 0 });
  }
  const worker = ensureWorker();
  if (!worker) {
    return Promise.resolve(runSyncFallback(params));
  }

  return new Promise<RunPineWorkerOutput | null>((resolve) => {
    const jobId = nextJobId++;
    latestJobIdByPane.set(params.paneId, jobId);
    const job: PendingJob = { jobId, params, resolve };

    if (inFlightByPane.has(params.paneId)) {
      const prevQueued = queuedByPane.get(params.paneId);
      if (prevQueued) {
        prevQueued.resolve(null);
      }
      queuedByPane.set(params.paneId, job);
      return;
    }

    try {
      dispatchJob(worker, job);
    } catch {
      disableWorkerAndFallback();
      resolve(runSyncFallback(params));
    }
  });
}

export function clearPineWorkerPane(paneId: string): void {
  lastSentMetaByPane.delete(paneId);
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
