import type { Candle } from '../types/trading';
import { executePineScript, type PineExecutionResult } from './pineEngine';
import type { StrategyBacktestOptions } from './strategyAnalytics';

export interface PineWorkerScriptTask {
  indicatorId: string;
  code: string;
  inputOverrides?: Record<string, number | boolean | string>;
  strategyOverrides?: StrategyBacktestOptions;
}

export type PineWorkerRunRequest = {
  type: 'run';
  jobId: number;
  paneId: string;
  symbol: string;
  interval: string;
  theme: 'dark' | 'light';
  lastBarConfirmed: boolean;
  mtfCandles?: Record<string, Candle[]>;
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
      results: Array<{ indicatorId: string; result: PineExecutionResult }>;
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

const paneCandlesCache = new Map<string, CachedPaneCandles>();

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<PineWorkerRequest>) => void) | null;
  postMessage: (msg: PineWorkerResponse) => void;
};

workerScope.onmessage = (ev: MessageEvent<PineWorkerRequest>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'clear') {
    paneCandlesCache.delete(msg.paneId);
    return;
  }

  let candles: Candle[];
  if (msg.candlesMode === 'full') {
    candles = msg.candles;
    paneCandlesCache.set(msg.paneId, {
      symbol: msg.symbol,
      interval: msg.interval,
      candles,
    });
  } else {
    const entry = paneCandlesCache.get(msg.paneId);
    if (
      !entry ||
      entry.symbol !== msg.symbol ||
      entry.interval !== msg.interval ||
      entry.candles.length === 0 ||
      entry.candles[0].time !== msg.firstTime
    ) {
      workerScope.postMessage({
        type: 'need_full',
        jobId: msg.jobId,
        paneId: msg.paneId,
      });
      return;
    }
    if (msg.append) {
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

  const t0 = performance.now();
  const hasMtf = msg.mtfCandles && Object.keys(msg.mtfCandles).length > 0;
  const results: Array<{ indicatorId: string; result: PineExecutionResult }> = [];
  for (let i = 0; i < msg.scripts.length; i += 1) {
    const task = msg.scripts[i];
    const result = executePineScript(
      task.code,
      candles,
      task.inputOverrides,
      task.strategyOverrides,
      {
        symbol: msg.symbol,
        interval: msg.interval,
        mtfCandles: hasMtf ? msg.mtfCandles : undefined,
        theme: msg.theme,
        lastBarConfirmed: msg.lastBarConfirmed,
      }
    );
    results.push({ indicatorId: task.indicatorId, result });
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
