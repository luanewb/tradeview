import { INDICATOR_CATALOG, isOscillatorIndicator } from '../constants/defaults';
import { getSymbolInfo } from '../constants/markets';
import { BUILTIN_24H_VOLUME_PINE_CODE } from '../constants/pineTemplates';
import type {
  AlertCondition,
  Candle,
  IndicatorConfig,
  Interval,
  PriceAlert,
} from '../types/trading';
import { formatAlertInterval, getAlertConditionMeta } from './alerts';
import { estimateLastBarConfirmed, getSymbolCandles } from './activeCandlesRegistry';
import {
  applyIndicatorSource,
  calculateSmoothingOnPoints,
  getBuiltinPlotSlots,
  supportsIndicatorSmoothing,
} from './indicatorHelpers';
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
  calculateWilliamsR,
  calculateWMA,
  detectCandlestickPatterns,
  formatPrice,
  type LinePoint,
} from './indicators';
import {
  executePineScript,
  extractRequestedTimeframes,
  parsePineHeader,
  type PineAlertCallOutput,
  type PineAlertConditionMeta,
  type PineAlertConditionOutput,
  type PineStrategyEvent,
} from './pineEngine';
import { getPineUiMetadata } from './pineResultRegistry';
import { runPineEvalInWorker, type PineEvalResult } from './pineWorkerClient';

const BUILTIN_STRATEGY_TYPES = new Set([
  'STRAT_MA_CROSS',
  'STRAT_RSI',
  'STRAT_SUPERTREND',
  'STRAT_BB',
]);

const PATTERN_TYPES = new Set([
  'PAT_ALL',
  'PAT_ENGULFING',
  'PAT_DOJI',
  'PAT_HAMMER',
  'PAT_STAR',
]);

export function cloneIndicatorSnapshot(ind: IndicatorConfig): IndicatorConfig {
  return {
    ...ind,
    params: { ...ind.params },
    smoothing: ind.smoothing ? { ...ind.smoothing } : undefined,
    plotStyles: ind.plotStyles
      ? Object.fromEntries(Object.entries(ind.plotStyles).map(([k, v]) => [k, { ...v }]))
      : undefined,
    graphicObjects: ind.graphicObjects ? { ...ind.graphicObjects } : undefined,
    pineInputs: ind.pineInputs ? { ...ind.pineInputs } : undefined,
  };
}

export function isStrategyIndicator(ind: IndicatorConfig): boolean {
  if (BUILTIN_STRATEGY_TYPES.has(ind.type)) return true;
  if (ind.type === 'PINE' && ind.pineCode) {
    return parsePineHeader(ind.pineCode).isStrategy;
  }
  return false;
}

export function isPatternIndicator(ind: IndicatorConfig): boolean {
  return PATTERN_TYPES.has(ind.type);
}

export function isOverlayIndicator(ind: IndicatorConfig): boolean {
  if (ind.type === 'PINE') {
    if (typeof ind.pineOverlay === 'boolean') return ind.pineOverlay;
    if (ind.pineCode) return parsePineHeader(ind.pineCode).overlay;
    return true;
  }
  return !isOscillatorIndicator(ind);
}

export function getIndicatorDisplayTitle(ind: IndicatorConfig): string {
  if (ind.type === 'PINE') {
    const hdr = ind.pineCode ? parsePineHeader(ind.pineCode) : null;
    const base = hdr?.shortTitle || ind.pineName || hdr?.title || 'Pine Script';
    return base;
  }
  const meta = INDICATOR_CATALOG.find((c) => c.type === ind.type);
  const name = meta?.shortName ?? ind.type;
  const paramVals = Object.values(ind.params);
  if (paramVals.length > 0) {
    return `${name} (${paramVals.join(', ')})`;
  }
  return name;
}

export interface AlertPlotOption {
  key: string;
  label: string;
  lastValue?: number;
}

export interface IndicatorAlertOptions {
  isStrategy: boolean;
  isPattern: boolean;
  isOverlay: boolean;
  isPine: boolean;
  plots: AlertPlotOption[];
  alertConditions: PineAlertConditionMeta[];
  hasAlertCalls: boolean;
}

interface IndicatorEvaluation {
  plots: AlertPlotOption[];
  plotMaps: Map<string, Map<number, number>>;
  strategyEvents: PineStrategyEvent[];
  alertConditions: PineAlertConditionOutput[];
  alertCalls: PineAlertCallOutput[];
  patternEvents: { time: number; text: string }[];
}

function pointsToMap(pts: LinePoint[] | { time: number; value: number }[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const p of pts) {
    if (Number.isFinite(p.time) && Number.isFinite(p.value)) {
      m.set(p.time, p.value);
    }
  }
  return m;
}

function lastFinite(pts: LinePoint[] | { time: number; value: number }[]): number | undefined {
  for (let i = pts.length - 1; i >= 0; i--) {
    if (Number.isFinite(pts[i].value)) return pts[i].value;
  }
  return undefined;
}

function buildBuiltinStrategyEvents(
  _ind: IndicatorConfig,
  markers: { time: number; text?: string; shape: string }[],
  candles: Candle[]
): PineStrategyEvent[] {
  const closeByTime = new Map(candles.map((c) => [c.time, c.close]));
  const idxByTime = new Map(candles.map((c, i) => [c.time, i]));
  const events: PineStrategyEvent[] = [];
  const barEventCounts = new Map<number, number>();
  const nextKey = (barTime: number, suffix: string) => {
    const seq = barEventCounts.get(barTime) ?? 0;
    barEventCounts.set(barTime, seq + 1);
    return `${barTime}:${seq}:${suffix}`;
  };
  let posDir: 1 | -1 | 0 = 0;
  let posEntryPrice = 0;

  for (let k = 0; k < markers.length; k++) {
    const m = markers[k];
    const isLong = m.shape === 'arrowUp' || (m.text || '').toLowerCase().includes('long');
    const dir: 1 | -1 = isLong ? 1 : -1;
    const price = closeByTime.get(m.time) ?? 0;
    const barIndex = idxByTime.get(m.time) ?? k;
    const id = isLong ? 'Long' : 'Short';
    if (posDir !== 0 && posDir !== dir) {
      const prevId = posDir === 1 ? 'Long' : 'Short';
      const prevKind = posDir === 1 ? 'close_long' : 'close_short';
      events.push({
        time: m.time,
        barIndex,
        eventKey: nextKey(m.time, `${prevKind}:${prevId}:reverse`),
        kind: prevKind,
        action: posDir === 1 ? 'sell' : 'buy',
        id: prevId,
        comment: 'Close position order',
        price,
        qty: 1,
        marketPosition: 'flat',
        marketPositionSize: 0,
        exitReason: 'reverse',
        entryPrice: posEntryPrice > 0 ? posEntryPrice : undefined,
        pnl: posEntryPrice > 0 ? (price - posEntryPrice) * posDir : undefined,
      });
    }
    posDir = dir;
    posEntryPrice = price;
    const entryKind = dir === 1 ? 'entry_long' : 'entry_short';
    events.push({
      time: m.time,
      barIndex,
      eventKey: nextKey(m.time, `${entryKind}:${id}`),
      kind: entryKind,
      action: dir === 1 ? 'buy' : 'sell',
      id,
      comment: m.text || id,
      price,
      qty: 1,
      marketPosition: dir === 1 ? 'long' : 'short',
      marketPositionSize: dir,
      entryPrice: price,
    });
  }
  return events;
}

export function computeIndicatorEvaluation(
  ind: IndicatorConfig,
  candles: Candle[],
  context?: {
    symbol?: string;
    interval?: string;
    mtfCandles?: Record<string, Candle[]>;
    lastBarConfirmed?: boolean;
    precomputedEval?: PineEvalResult;
  }
): IndicatorEvaluation {
  const plots: AlertPlotOption[] = [];
  const plotMaps = new Map<string, Map<number, number>>();
  const strategyEvents: PineStrategyEvent[] = [];
  let alertConditions: PineAlertConditionOutput[] = [];
  let alertCalls: PineAlertCallOutput[] = [];
  const patternEvents: { time: number; text: string }[] = [];

  if (candles.length === 0) {
    return { plots, plotMaps, strategyEvents, alertConditions, alertCalls, patternEvents };
  }

  let effectiveContext = context;
  if (context?.lastBarConfirmed === undefined) {
    const confirmed =
      context?.symbol && context?.interval
        ? getSymbolCandles(context.symbol, context.interval as Interval)?.lastBarConfirmed
        : undefined;
    if (confirmed !== undefined) {
      effectiveContext = { ...context, lastBarConfirmed: confirmed };
    } else if (context?.interval) {
      effectiveContext = {
        ...context,
        lastBarConfirmed: estimateLastBarConfirmed(candles, context.interval as Interval),
      };
    }
  }

  const pushPlot = (
    key: string,
    label: string,
    pts: LinePoint[] | { time: number; value: number }[]
  ) => {
    plots.push({ key, label, lastValue: lastFinite(pts) });
    plotMaps.set(key, pointsToMap(pts));
  };

  if (ind.type === 'PINE' && ind.pineCode) {
    if (context?.precomputedEval) {
      const ev = context.precomputedEval;
      if (ev.ok) {
        ev.plots.forEach((pl, idx) => {
          pushPlot(`plot_${idx}`, pl.title || `Plot ${idx + 1}`, pl.tail);
        });
        strategyEvents.push(...ev.strategyEvents);
        alertConditions = ev.alertConditions;
        alertCalls = ev.alertCalls;
      }
      return { plots, plotMaps, strategyEvents, alertConditions, alertCalls, patternEvents };
    }
    let execContext: {
      symbol?: string;
      interval?: string;
      mtfCandles?: Record<string, Candle[]>;
      lastBarConfirmed?: boolean;
      skipStrategyReport?: boolean;
    } = {
      symbol: effectiveContext?.symbol,
      interval: effectiveContext?.interval,
      mtfCandles: effectiveContext?.mtfCandles,
      lastBarConfirmed: effectiveContext?.lastBarConfirmed,
      skipStrategyReport: true,
    };
    if (execContext.symbol && !execContext.mtfCandles) {
      const reqTfs = extractRequestedTimeframes(ind.pineCode, ind.pineInputs);
      const mtfCandles: Record<string, Candle[]> = {};
      for (const tf of reqTfs) {
        const cached = getSymbolCandles(execContext.symbol, tf as Interval)?.candles;
        if (cached && cached.length > 0) mtfCandles[tf] = cached;
      }
      if (Object.keys(mtfCandles).length > 0) {
        execContext = { ...execContext, mtfCandles };
      }
    }
    const res = executePineScript(ind.pineCode, candles, ind.pineInputs, undefined, execContext);
    if (res.ok) {
      res.plots.forEach((pl, idx) => {
        pushPlot(`plot_${idx}`, pl.title || `Plot ${idx + 1}`, pl.data);
      });
      strategyEvents.push(...res.strategyEvents);
      alertConditions = res.alertConditions;
      alertCalls = res.alertCalls;
    }
    return { plots, plotMaps, strategyEvents, alertConditions, alertCalls, patternEvents };
  }

  if (isPatternIndicator(ind)) {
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
    const markers = detectCandlestickPatterns(candles, mode);
    for (const m of markers) {
      patternEvents.push({ time: m.time, text: m.text || ind.type });
    }
    return { plots, plotMaps, strategyEvents, alertConditions, alertCalls, patternEvents };
  }

  if (BUILTIN_STRATEGY_TYPES.has(ind.type)) {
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
        ? calculateStrategySuperTrend(candles, ind.params.atrPeriod ?? 10, ind.params.mult ?? 3)
        : calculateStrategyBB(candles, ind.params.period ?? 20, ind.params.stdDev ?? 2);

    if (out.lines) {
      out.lines.forEach((ln, idx) => {
        const label =
          ind.type === 'STRAT_MA_CROSS'
            ? idx === 0
              ? `Fast EMA (${ind.params.fast ?? 9})`
              : `Slow EMA (${ind.params.slow ?? 21})`
            : ind.type === 'STRAT_SUPERTREND'
            ? 'SuperTrend'
            : ind.type === 'STRAT_BB'
            ? idx === 0
              ? 'Upper'
              : idx === 1
              ? 'Basis'
              : 'Lower'
            : `Line ${idx + 1}`;
        pushPlot(idx === 0 ? 'main' : `line_${idx}`, label, ln.data);
      });
    }
    strategyEvents.push(...buildBuiltinStrategyEvents(ind, out.markers, candles));
    return { plots, plotMaps, strategyEvents, alertConditions, alertCalls, patternEvents };
  }

  const srcCandles = applyIndicatorSource(candles, ind.source);
  const p = ind.params;
  let smoothingBase: LinePoint[] | null = null;

  switch (ind.type) {
    case 'SMA': {
      const data = calculateSMA(srcCandles, p.period ?? 20);
      pushPlot('main', `SMA`, data);
      smoothingBase = data;
      break;
    }
    case 'EMA': {
      const data = calculateEMA(srcCandles, p.period ?? 21);
      pushPlot('main', `EMA`, data);
      smoothingBase = data;
      break;
    }
    case 'WMA': {
      const data = calculateWMA(srcCandles, p.period ?? 20);
      pushPlot('main', `WMA`, data);
      smoothingBase = data;
      break;
    }
    case 'HMA': {
      const data = calculateHMA(srcCandles, p.period ?? 16);
      pushPlot('main', `HMA`, data);
      smoothingBase = data;
      break;
    }
    case 'ALMA': {
      const data = calculateALMA(
        srcCandles,
        p.period ?? 9,
        p.offset ?? 0.85,
        p.sigma ?? 6
      );
      pushPlot('main', `ALMA`, data);
      smoothingBase = data;
      break;
    }
    case 'DEMA': {
      const data = calculateDEMA(srcCandles, p.period ?? 20);
      pushPlot('main', `DEMA`, data);
      smoothingBase = data;
      break;
    }
    case 'TEMA': {
      const data = calculateTEMA(srcCandles, p.period ?? 20);
      pushPlot('main', `TEMA`, data);
      smoothingBase = data;
      break;
    }
    case 'VWMA': {
      pushPlot('main', 'VWMA', calculateVWMA(srcCandles, p.period ?? 20));
      break;
    }
    case 'BB': {
      const bb = calculateBollingerBands(srcCandles, p.period ?? 20, p.stdDev ?? 2);
      pushPlot('upper', 'Upper', bb.upper);
      pushPlot('middle', 'Basis', bb.middle);
      pushPlot('lower', 'Lower', bb.lower);
      break;
    }
    case 'KC': {
      const kc = calculateKeltnerChannels(srcCandles, p.period ?? 20, p.mult ?? 2);
      pushPlot('upper', 'Upper', kc.upper);
      pushPlot('middle', 'Basis', kc.middle);
      pushPlot('lower', 'Lower', kc.lower);
      break;
    }
    case 'DC': {
      const dc = calculateDonchianChannels(candles, p.period ?? 20);
      pushPlot('upper', 'Upper', dc.upper);
      pushPlot('middle', 'Basis', dc.middle);
      pushPlot('lower', 'Lower', dc.lower);
      break;
    }
    case 'ENV': {
      const env = calculateEnvelopes(srcCandles, p.period ?? 20, p.percent ?? 2.5);
      pushPlot('upper', 'Upper', env.upper);
      pushPlot('middle', 'Basis', env.middle);
      pushPlot('lower', 'Lower', env.lower);
      break;
    }
    case 'ICHIMOKU': {
      const ich = calculateIchimoku(
        candles,
        p.tenkan ?? 9,
        p.kijun ?? 26,
        p.senkou ?? 52
      );
      pushPlot('tenkan', 'Conversion Line', ich.tenkan);
      pushPlot('kijun', 'Base Line', ich.kijun);
      pushPlot('spanA', 'Leading Span A', ich.spanA);
      pushPlot('spanB', 'Leading Span B', ich.spanB);
      pushPlot('chikou', 'Lagging Span', ich.chikou);
      break;
    }
    case 'PSAR': {
      pushPlot(
        'main',
        'Parabolic SAR',
        calculateParabolicSAR(candles, p.step ?? 0.02, p.maxStep ?? 0.2)
      );
      break;
    }
    case 'SUPERTREND': {
      const st = calculateSuperTrend(candles, p.atrPeriod ?? 10, p.mult ?? 3);
      pushPlot('main', 'SuperTrend', st.line);
      break;
    }
    case 'VWAP': {
      pushPlot('main', 'VWAP', calculateVWAP(candles));
      break;
    }
    case 'PIVOTS': {
      const pv = calculatePivotPoints(candles);
      pushPlot('p', 'P', pv.p);
      pushPlot('r1', 'R1', pv.r1);
      pushPlot('r2', 'R2', pv.r2);
      pushPlot('s1', 'S1', pv.s1);
      pushPlot('s2', 'S2', pv.s2);
      break;
    }
    case 'ATH_ATL': {
      const hl = calculateRollingHighLow(candles, p.period ?? 50);
      pushPlot('high', 'Rolling High', hl.high);
      pushPlot('mid', 'Mid', hl.mid);
      pushPlot('low', 'Rolling Low', hl.low);
      break;
    }
    case 'LINREG': {
      const lr = calculateLinearRegression(srcCandles, p.period ?? 100, p.mult ?? 2);
      pushPlot('upper', 'Upper', lr.upper);
      pushPlot('middle', 'Basis', lr.middle);
      pushPlot('lower', 'Lower', lr.lower);
      break;
    }
    case 'VOLUME': {
      pushPlot(
        'main',
        'Volume',
        candles.map((c) => ({ time: c.time, value: c.volume }))
      );
      break;
    }
    case 'VOL_24H': {
      if (context?.precomputedEval) {
        if (context.precomputedEval.ok) {
          context.precomputedEval.plots.forEach((pl, idx) => {
            pushPlot(`plot_${idx}`, pl.title || '24H Volume', pl.tail);
          });
        }
        break;
      }
      const res = executePineScript(
        BUILTIN_24H_VOLUME_PINE_CODE,
        candles,
        ind.pineInputs,
        undefined,
        {
          symbol: effectiveContext?.symbol,
          interval: effectiveContext?.interval,
          mtfCandles: effectiveContext?.mtfCandles,
          lastBarConfirmed: effectiveContext?.lastBarConfirmed,
          skipStrategyReport: true,
        }
      );
      if (res.ok) {
        res.plots.forEach((pl, idx) => {
          pushPlot(`plot_${idx}`, pl.title || '24H Volume', pl.data);
        });
      }
      break;
    }
    case 'RSI': {
      const data = calculateRSI(srcCandles, p.period ?? 14);
      pushPlot('main', 'RSI', data);
      smoothingBase = data;
      break;
    }
    case 'MACD': {
      const m = calculateMACD(srcCandles, p.fast ?? 12, p.slow ?? 26, p.signal ?? 9);
      pushPlot('histogram', 'Histogram', m.histogram);
      pushPlot('macd', 'MACD', m.macd);
      pushPlot('signal', 'Signal', m.signal);
      break;
    }
    case 'STOCH': {
      const st = calculateStochastic(candles, p.k ?? 14, p.smooth ?? 3, p.d ?? 3);
      pushPlot('k', '%K', st.k);
      pushPlot('d', '%D', st.d);
      break;
    }
    case 'STOCH_RSI': {
      const sr = calculateStochRSI(
        candles,
        p.rsiPeriod ?? 14,
        p.stochPeriod ?? 14,
        p.k ?? 3,
        p.d ?? 3
      );
      pushPlot('k', '%K', sr.k);
      pushPlot('d', '%D', sr.d);
      break;
    }
    case 'ATR': {
      pushPlot('main', 'ATR', calculateATR(candles, p.period ?? 14));
      break;
    }
    case 'ADX': {
      const ax = calculateADX(candles, p.period ?? 14);
      pushPlot('adx', 'ADX', ax.adx);
      pushPlot('plusDI', '+DI', ax.plusDI);
      pushPlot('minusDI', '-DI', ax.minusDI);
      break;
    }
    case 'CCI': {
      pushPlot('main', 'CCI', calculateCCI(candles, p.period ?? 20));
      break;
    }
    case 'MFI': {
      pushPlot('main', 'MFI', calculateMFI(candles, p.period ?? 14));
      break;
    }
    case 'OBV': {
      pushPlot('main', 'OBV', calculateOBV(candles));
      break;
    }
    case 'ADL': {
      pushPlot('main', 'ADL', calculateADL(candles));
      break;
    }
    case 'CMF': {
      pushPlot('main', 'CMF', calculateCMF(candles, p.period ?? 20));
      break;
    }
    case 'WILLR': {
      pushPlot('main', 'Williams %R', calculateWilliamsR(candles, p.period ?? 14));
      break;
    }
    case 'ROC': {
      pushPlot('main', 'ROC', calculateROC(srcCandles, p.period ?? 9));
      break;
    }
    case 'MOM': {
      pushPlot('main', 'Momentum', calculateMomentum(srcCandles, p.period ?? 10));
      break;
    }
    case 'AO': {
      pushPlot('main', 'Awesome Oscillator', calculateAwesomeOscillator(candles));
      break;
    }
    case 'TSI': {
      const t = calculateTSI(srcCandles, p.long ?? 25, p.short ?? 13, p.signal ?? 13);
      pushPlot('tsi', 'TSI', t.tsi);
      pushPlot('signal', 'Signal', t.signal);
      break;
    }
    case 'BB_PCT_B': {
      pushPlot('main', 'BB %B', calculateBollingerPctB(srcCandles, p.period ?? 20, p.stdDev ?? 2));
      break;
    }
    case 'BBW': {
      pushPlot('main', 'BBW', calculateBollingerWidth(srcCandles, p.period ?? 20, p.stdDev ?? 2));
      break;
    }
    default:
      break;
  }

  if (
    smoothingBase &&
    supportsIndicatorSmoothing(ind.type) &&
    ind.smoothing &&
    ind.smoothing.type !== 'None'
  ) {
    const sm = calculateSmoothingOnPoints(smoothingBase, ind.smoothing);
    if (sm.ma.length > 0) pushPlot('smoothingMA', 'Smoothing MA', sm.ma);
    if (sm.bbUpper && sm.bbUpper.length > 0) pushPlot('smoothBBUpper', 'Upper BB', sm.bbUpper);
    if (sm.bbLower && sm.bbLower.length > 0) pushPlot('smoothBBLower', 'Lower BB', sm.bbLower);
  }

  return { plots, plotMaps, strategyEvents, alertConditions, alertCalls, patternEvents };
}

export function getIndicatorAlertOptions(
  ind: IndicatorConfig,
  candles?: Candle[],
  context?: { paneId?: string; symbol?: string; interval?: string }
): IndicatorAlertOptions {
  const isStrat = isStrategyIndicator(ind);
  const isPat = isPatternIndicator(ind);
  const isOv = isOverlayIndicator(ind);
  const isPine = ind.type === 'PINE';

  if (isPine && ind.pineCode) {
    const hdr = parsePineHeader(ind.pineCode);
    const meta = getPineUiMetadata({
      paneId: context?.paneId,
      indicatorId: ind.id,
      code: ind.pineCode,
      inputs: ind.pineInputs,
      symbol: context?.symbol,
      interval: context?.interval,
    });
    const plots: AlertPlotOption[] =
      meta && meta.plots.length > 0
        ? meta.plots.map((p) => ({
            key: p.key,
            label: p.title,
            lastValue: p.lastValue,
          }))
        : hdr.plotTitles.map((t, i) => ({ key: `plot_${i}`, label: t }));
    const alertConditions: PineAlertConditionMeta[] =
      meta && meta.alertConditions.length > 0
        ? meta.alertConditions.map(({ index, title, message }) => ({
            index,
            title,
            message,
          }))
        : hdr.alertConditions;
    const hasAlertCalls = hdr.hasAlertCalls || Boolean(meta?.hasAlertCalls);
    return {
      isStrategy: isStrat,
      isPattern: false,
      isOverlay: meta ? meta.overlay : hdr.overlay,
      isPine: true,
      plots,
      alertConditions,
      hasAlertCalls,
    };
  }

  if (candles && candles.length > 0) {
    const evalRes = computeIndicatorEvaluation(ind, candles);
    return {
      isStrategy: isStrat,
      isPattern: isPat,
      isOverlay: isOv,
      isPine: false,
      plots: evalRes.plots,
      alertConditions: [],
      hasAlertCalls: false,
    };
  }

  const slots = getBuiltinPlotSlots(ind);
  return {
    isStrategy: isStrat,
    isPattern: isPat,
    isOverlay: isOv,
    isPine: false,
    plots: slots.map((s) => ({ key: s.key, label: s.label })),
    alertConditions: [],
    hasAlertCalls: false,
  };
}

export interface AlertPlaceholderContext {
  symbol: string;
  interval?: Interval;
  candle: Candle;
  plotValues?: number[];
  plotByTitle?: Record<string, number>;
  strategyEvent?: PineStrategyEvent;
}

const LEGACY_DEFAULT_STRATEGY_MSG =
  '{{strategy.order.action}} {{strategy.order.contracts}} @ {{strategy.order.price}} — {{strategy.order.comment}} ({{ticker}}, {{interval}})';

export function describeStrategyEvent(ev: PineStrategyEvent): {
  side: 'LONG' | 'SHORT';
  conditionSummary: string;
  reasonText: string;
} {
  const side: 'LONG' | 'SHORT' =
    ev.kind === 'entry_long' || ev.kind === 'close_long' ? 'LONG' : 'SHORT';
  if (ev.kind === 'entry_long' || ev.kind === 'entry_short') {
    return {
      side,
      conditionSummary: `ENTRY · ${side}`,
      reasonText: 'Entry',
    };
  }
  switch (ev.exitReason) {
    case 'tp':
      return { side, conditionSummary: `TP · ${side}`, reasonText: 'Take Profit (TP)' };
    case 'sl':
      return { side, conditionSummary: `SL · ${side}`, reasonText: 'Stop Loss (SL)' };
    case 'be':
      return { side, conditionSummary: `BE · ${side}`, reasonText: 'Breakeven (BE)' };
    case 'reverse':
      return { side, conditionSummary: `REVERSE · ${side}`, reasonText: 'Reverse' };
    default:
      return { side, conditionSummary: `CLOSE · ${side}`, reasonText: 'Close' };
  }
}

function buildDefaultStrategyMessage(
  ev: PineStrategyEvent,
  symbol: string,
  interval?: Interval,
  fallbackPrice = 0
): string {
  const { side } = describeStrategyEvent(ev);
  const tf = formatAlertInterval(interval);
  const ctxTag = tf ? `(${symbol}, ${tf})` : `(${symbol})`;
  const price = ev.price > 0 ? ev.price : fallbackPrice;
  const priceStr = formatPrice(price, symbol);

  if (ev.kind === 'entry_long' || ev.kind === 'entry_short') {
    const parts = [`Vào lệnh ${side} @ ${priceStr}`];
    if (ev.stopLoss !== undefined && Number.isFinite(ev.stopLoss)) {
      parts.push(`SL: ${formatPrice(ev.stopLoss, symbol)}`);
    }
    if (ev.takeProfit !== undefined && Number.isFinite(ev.takeProfit)) {
      parts.push(`TP: ${formatPrice(ev.takeProfit, symbol)}`);
    }
    return `${parts.join(' | ')} ${ctxTag}`;
  }

  let label = `Đóng lệnh ${side}`;
  if (ev.exitReason === 'tp') label = `Chốt lời (TP) ${side}`;
  else if (ev.exitReason === 'sl') label = `Dừng lỗ (SL) ${side}`;
  else if (ev.exitReason === 'be') label = `Hòa vốn (BE) ${side}`;
  else if (ev.exitReason === 'reverse') label = `Đảo chiều đóng ${side}`;

  const entryPart =
    ev.entryPrice !== undefined && Number.isFinite(ev.entryPrice) && ev.entryPrice > 0
      ? ` (Entry: ${formatPrice(ev.entryPrice, symbol)})`
      : '';
  return `${label} @ ${priceStr}${entryPart} ${ctxTag}`;
}

function matchesLegacyEventKey(lastEventKey: string | undefined, ev: PineStrategyEvent): boolean {
  if (!lastEventKey) return false;
  const parts = lastEventKey.split(':');
  if (parts.length < 4) return false;
  const barTime = Number(parts[0]);
  if (!Number.isFinite(barTime) || barTime !== ev.time) return false;
  return parts[2] === ev.kind && parts[3] === ev.id;
}

export function resolveAlertPlaceholders(
  template: string,
  ctx: AlertPlaceholderContext
): string {
  if (!template) return '';
  const symInfo = getSymbolInfo(ctx.symbol);
  const tf = formatAlertInterval(ctx.interval);
  const barIso = new Date(ctx.candle.time * 1000).toISOString();
  const nowIso = new Date().toISOString();

  let out = template
    .replace(/\{\{ticker\}\}/g, ctx.symbol)
    .replace(/\{\{exchange\}\}/g, symInfo.exchange)
    .replace(/\{\{interval\}\}/g, tf || '')
    .replace(/\{\{time\}\}/g, barIso)
    .replace(/\{\{timenow\}\}/g, nowIso)
    .replace(/\{\{open\}\}/g, formatPrice(ctx.candle.open, ctx.symbol))
    .replace(/\{\{high\}\}/g, formatPrice(ctx.candle.high, ctx.symbol))
    .replace(/\{\{low\}\}/g, formatPrice(ctx.candle.low, ctx.symbol))
    .replace(/\{\{close\}\}/g, formatPrice(ctx.candle.close, ctx.symbol))
    .replace(/\{\{volume\}\}/g, String(Math.round(ctx.candle.volume * 100) / 100));

  if (ctx.strategyEvent) {
    const ev = ctx.strategyEvent;
    const desc = describeStrategyEvent(ev);
    out = out
      .replace(/\{\{strategy\.order\.action\}\}/g, ev.action)
      .replace(/\{\{strategy\.order\.contracts\}\}/g, String(Number(ev.qty.toFixed(6))))
      .replace(/\{\{strategy\.order\.price\}\}/g, formatPrice(ev.price, ctx.symbol))
      .replace(/\{\{strategy\.order\.id\}\}/g, ev.id)
      .replace(/\{\{strategy\.order\.comment\}\}/g, ev.comment)
      .replace(/\{\{strategy\.order\.signal\}\}/g, desc.conditionSummary)
      .replace(/\{\{strategy\.order\.reason\}\}/g, desc.reasonText)
      .replace(/\{\{strategy\.market_position\}\}/g, ev.marketPosition)
      .replace(
        /\{\{strategy\.market_position_size\}\}/g,
        String(Number(ev.marketPositionSize.toFixed(6)))
      );
  }

  if (ctx.plotValues && ctx.plotValues.length > 0) {
    out = out.replace(/\{\{plot_(\d+)\}\}/g, (_m, idxStr) => {
      const idx = Number(idxStr);
      const val = ctx.plotValues?.[idx];
      return val !== undefined && Number.isFinite(val) ? formatPrice(val, ctx.symbol) : 'na';
    });
  }

  if (ctx.plotByTitle) {
    out = out.replace(/\{\{plot\(["']([^"']+)["']\)\}\}/g, (_m, title) => {
      const val = ctx.plotByTitle?.[title];
      return val !== undefined && Number.isFinite(val) ? formatPrice(val, ctx.symbol) : 'na';
    });
  }

  return out;
}

export interface EvaluatedAlertTrigger {
  barTime: number;
  eventKey: string;
  triggerPrice: number;
  resolvedMessage: string;
  conditionSummary: string;
  strategyAction?: 'buy' | 'sell';
  strategyEventKind?: PineStrategyEvent['kind'];
  strategyExitReason?: PineStrategyEvent['exitReason'];
  strategyEntryPrice?: number;
  strategyStopLoss?: number;
  strategyTakeProfit?: number;
  strategyPnl?: number;
}

function checkNumericCondition(
  condition: AlertCondition,
  prevL: number | undefined,
  curL: number | undefined,
  prevR: number | undefined,
  curR: number | undefined
): boolean {
  if (curL === undefined || curR === undefined || !Number.isFinite(curL) || !Number.isFinite(curR)) {
    return false;
  }
  switch (condition) {
    case 'crossing':
      return (
        prevL !== undefined &&
        prevR !== undefined &&
        ((prevL < prevR && curL >= curR) || (prevL > prevR && curL <= curR))
      );
    case 'crossing_up':
      return prevL !== undefined && prevR !== undefined && prevL < prevR && curL >= curR;
    case 'crossing_down':
      return prevL !== undefined && prevR !== undefined && prevL > prevR && curL <= curR;
    case 'greater_than':
      return curL > curR;
    case 'less_than':
      return curL < curR;
  }
}

export function seedPineAutoTradeBotStateFast(
  ind: IndicatorConfig,
  candles: Candle[],
  symbol: string,
  interval: string,
  paneId?: string
): {
  exact: boolean;
  seed: {
    lastProcessedBarTime?: number;
    lastProcessedEventKey?: string;
    processedEventKeys: string[];
  };
} {
  if (candles.length === 0) {
    return { exact: true, seed: { processedEventKeys: [] } };
  }
  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : lastCandle;
  if (ind.type === 'PINE' && ind.pineCode) {
    const meta = getPineUiMetadata({
      paneId,
      indicatorId: ind.id,
      code: ind.pineCode,
      inputs: ind.pineInputs,
      symbol,
      interval,
    });
    if (meta && meta.lastBarTime === lastCandle.time) {
      const lastBarEvents = meta.tailStrategyEvents.filter((e) => e.time === lastCandle.time);
      const prevBarEvents =
        prevCandle.time !== lastCandle.time
          ? meta.tailStrategyEvents.filter((e) => e.time === prevCandle.time)
          : [];
      const combined = [...prevBarEvents, ...lastBarEvents];
      const lastEv = lastBarEvents[lastBarEvents.length - 1];
      return {
        exact: true,
        seed: {
          lastProcessedBarTime: prevCandle.time,
          lastProcessedEventKey: lastEv?.eventKey,
          processedEventKeys: combined.map((e) => e.eventKey).slice(-30),
        },
      };
    }
    return {
      exact: false,
      seed: {
        lastProcessedBarTime: prevCandle.time,
        processedEventKeys: [],
      },
    };
  }
  return { exact: true, seed: seedAutoTradeBotState(ind, candles) };
}

export function seedPineAlertStateFast(
  alert: Pick<
    PriceAlert,
    | 'sourceKind'
    | 'indicatorSnapshot'
    | 'indicatorMode'
    | 'alertConditionIndex'
    | 'compareTarget'
    | 'plotKey'
    | 'comparePlotKey'
  > &
    Partial<Pick<PriceAlert, 'symbol' | 'interval'>>,
  candles: Candle[],
  paneId?: string
): {
  exact: boolean;
  seed: { lastTriggeredBarTime?: number; lastEventKey?: string; lastTriggeredEventKeys?: string[] };
} {
  const snap = alert.indicatorSnapshot;
  if (!snap || candles.length === 0) return { exact: true, seed: {} };
  if (snap.type !== 'PINE' || !snap.pineCode) {
    return { exact: true, seed: seedIndicatorAlertState(alert, candles) };
  }
  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : lastCandle;
  const meta = getPineUiMetadata({
    paneId,
    indicatorId: snap.id,
    code: snap.pineCode,
    inputs: snap.pineInputs,
    symbol: alert.symbol,
    interval: alert.interval,
  });
  if (!meta || meta.lastBarTime !== lastCandle.time) {
    return {
      exact: false,
      seed: {
        lastTriggeredBarTime: lastCandle.time,
      },
    };
  }
  const mode = alert.indicatorMode ?? 'plot_condition';
  if (mode === 'strategy_order_fills' || mode === 'strategy_all') {
    const prevEvents =
      prevCandle.time !== lastCandle.time
        ? meta.tailStrategyEvents.filter((e) => e.time === prevCandle.time)
        : [];
    const stratAtLast = meta.tailStrategyEvents.filter((e) => e.time === lastCandle.time);
    const seededKeys = [...prevEvents, ...stratAtLast].map((e) => e.eventKey).slice(-30);
    const lastStrat = stratAtLast[stratAtLast.length - 1];
    if (lastStrat) {
      return {
        exact: true,
        seed: {
          lastTriggeredBarTime: lastCandle.time,
          lastEventKey: lastStrat.eventKey,
          lastTriggeredEventKeys: seededKeys,
        },
      };
    }
    if (mode === 'strategy_all') {
      const callsAtLast = meta.tailAlertCalls.filter((c) => c.time === lastCandle.time);
      if (callsAtLast.length > 0) {
        const acKey = `alertcall:${lastCandle.time}:${callsAtLast.length - 1}`;
        return {
          exact: true,
          seed: {
            lastTriggeredBarTime: lastCandle.time,
            lastEventKey: acKey,
            lastTriggeredEventKeys: [...seededKeys, acKey].slice(-30),
          },
        };
      }
    }
    return {
      exact: true,
      seed: {
        lastTriggeredBarTime: prevCandle.time,
        lastEventKey: undefined,
        lastTriggeredEventKeys: seededKeys,
      },
    };
  }
  if (mode === 'pine_alert_calls') {
    const callsAtLast = meta.tailAlertCalls.filter((c) => c.time === lastCandle.time);
    if (callsAtLast.length > 0) {
      return {
        exact: true,
        seed: {
          lastTriggeredBarTime: lastCandle.time,
          lastEventKey: `alertcall:${lastCandle.time}:${callsAtLast.length - 1}`,
        },
      };
    }
    return { exact: true, seed: { lastTriggeredBarTime: prevCandle.time } };
  }
  if (mode === 'pine_alertcondition') {
    const ac = meta.alertConditions[alert.alertConditionIndex ?? 0];
    if (ac && ac.triggeredTimes.includes(lastCandle.time)) {
      return {
        exact: true,
        seed: {
          lastTriggeredBarTime: lastCandle.time,
          lastEventKey: `ac:${ac.index}:${lastCandle.time}`,
        },
      };
    }
    return { exact: true, seed: { lastTriggeredBarTime: prevCandle.time } };
  }
  return { exact: true, seed: { lastTriggeredBarTime: prevCandle.time } };
}

export function seedAutoTradeBotState(
  ind: IndicatorConfig,
  candles: Candle[]
): {
  lastProcessedBarTime?: number;
  lastProcessedEventKey?: string;
  processedEventKeys: string[];
} {
  if (candles.length === 0) {
    return { processedEventKeys: [] };
  }
  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : lastCandle;
  const evalRes = computeIndicatorEvaluation(ind, candles);
  const lastBarEvents = evalRes.strategyEvents.filter((e) => e.time === lastCandle.time);
  const prevBarEvents =
    prevCandle.time !== lastCandle.time
      ? evalRes.strategyEvents.filter((e) => e.time === prevCandle.time)
      : [];
  const combined = [...prevBarEvents, ...lastBarEvents];
  const lastEv = lastBarEvents[lastBarEvents.length - 1];
  return {
    lastProcessedBarTime: prevCandle.time,
    lastProcessedEventKey: lastEv?.eventKey,
    processedEventKeys: combined.map((e) => e.eventKey).slice(-30),
  };
}

export function seedIndicatorAlertState(
  alert: Pick<
    PriceAlert,
    | 'sourceKind'
    | 'indicatorSnapshot'
    | 'indicatorMode'
    | 'alertConditionIndex'
    | 'compareTarget'
    | 'plotKey'
    | 'comparePlotKey'
  > &
    Partial<Pick<PriceAlert, 'symbol' | 'interval'>>,
  candles: Candle[]
): { lastTriggeredBarTime?: number; lastEventKey?: string; lastTriggeredEventKeys?: string[] } {
  if (!alert.indicatorSnapshot || candles.length === 0) return {};
  const lastCandle = candles[candles.length - 1];
  const evalRes = computeIndicatorEvaluation(
    alert.indicatorSnapshot,
    candles,
    alert.symbol || alert.interval
      ? { symbol: alert.symbol, interval: alert.interval }
      : undefined
  );
  const mode = alert.indicatorMode ?? 'plot_condition';

  if (mode === 'strategy_order_fills' || mode === 'strategy_all') {
    const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : lastCandle;
    const prevEvents =
      prevCandle.time !== lastCandle.time
        ? evalRes.strategyEvents.filter((e) => e.time === prevCandle.time)
        : [];
    const stratAtLast = evalRes.strategyEvents.filter((e) => e.time === lastCandle.time);
    const seededKeys = [...prevEvents, ...stratAtLast].map((e) => e.eventKey).slice(-30);
    const lastStrat = stratAtLast[stratAtLast.length - 1];
    if (lastStrat) {
      return {
        lastTriggeredBarTime: lastCandle.time,
        lastEventKey: lastStrat.eventKey,
        lastTriggeredEventKeys: seededKeys,
      };
    }
    if (mode === 'strategy_all') {
      const callsAtLast = evalRes.alertCalls.filter((c) => c.time === lastCandle.time);
      if (callsAtLast.length > 0) {
        const acKey = `alertcall:${lastCandle.time}:${callsAtLast.length - 1}`;
        return {
          lastTriggeredBarTime: lastCandle.time,
          lastEventKey: acKey,
          lastTriggeredEventKeys: [...seededKeys, acKey].slice(-30),
        };
      }
    }
    // Seed to previous completed bar so future signals on the current forming bar can still fire
    return {
      lastTriggeredBarTime: prevCandle.time,
      lastEventKey: undefined,
      lastTriggeredEventKeys: seededKeys,
    };
  }

  if (mode === 'pine_alert_calls') {
    const callsAtLast = evalRes.alertCalls.filter((c) => c.time === lastCandle.time);
    if (callsAtLast.length > 0) {
      return {
        lastTriggeredBarTime: lastCandle.time,
        lastEventKey: `alertcall:${lastCandle.time}:${callsAtLast.length - 1}`,
      };
    }
    const prevTime = candles.length >= 2 ? candles[candles.length - 2].time : lastCandle.time;
    return { lastTriggeredBarTime: prevTime };
  }

  if (mode === 'pine_alertcondition') {
    const ac = evalRes.alertConditions[alert.alertConditionIndex ?? 0];
    if (ac && ac.triggeredTimes.includes(lastCandle.time)) {
      return {
        lastTriggeredBarTime: lastCandle.time,
        lastEventKey: `ac:${ac.index}:${lastCandle.time}`,
      };
    }
    const prevTime = candles.length >= 2 ? candles[candles.length - 2].time : lastCandle.time;
    return { lastTriggeredBarTime: prevTime };
  }

  if (mode === 'pattern_signal') {
    const patAtLast = evalRes.patternEvents.find((e) => e.time === lastCandle.time);
    if (patAtLast) {
      return {
        lastTriggeredBarTime: lastCandle.time,
        lastEventKey: `pat:${lastCandle.time}:${patAtLast.text}`,
      };
    }
    const prevTime = candles.length >= 2 ? candles[candles.length - 2].time : lastCandle.time;
    return { lastTriggeredBarTime: prevTime };
  }

  // plot_condition: only prevent re-firing already-completed bars
  const prevTime = candles.length >= 2 ? candles[candles.length - 2].time : lastCandle.time;
  return { lastTriggeredBarTime: prevTime };
}

export async function precomputePineEvalsForAlerts(
  alerts: PriceAlert[],
  symbol: string,
  interval: Interval,
  candles: Candle[],
  isBarClose: boolean
): Promise<Map<string, PineEvalResult> | null | undefined> {
  if (candles.length < 2) return undefined;
  const upperSym = symbol.toUpperCase();
  const scripts: {
    indicatorId: string;
    code: string;
    inputOverrides?: Record<string, number | boolean | string>;
    skipStrategyReport: boolean;
  }[] = [];
  const mtfCandles: Record<string, Candle[]> = {};
  for (const a of alerts) {
    if (
      !a.active ||
      a.symbol !== upperSym ||
      !a.indicatorSnapshot ||
      (a.interval !== undefined && a.interval !== interval)
    ) {
      continue;
    }
    const freq = a.frequency ?? 'once_per_bar';
    if (freq === 'once_per_bar_close' && !isBarClose) continue;
    const ind = a.indicatorSnapshot;
    const code =
      ind.type === 'PINE' && ind.pineCode
        ? ind.pineCode
        : ind.type === 'VOL_24H'
        ? BUILTIN_24H_VOLUME_PINE_CODE
        : '';
    if (!code) continue;
    const reqTfs = extractRequestedTimeframes(code, ind.pineInputs);
    for (const tf of reqTfs) {
      if (mtfCandles[tf]) continue;
      const cached = getSymbolCandles(upperSym, tf as Interval)?.candles;
      if (cached && cached.length > 0) mtfCandles[tf] = cached;
    }
    scripts.push({
      indicatorId: a.id,
      code,
      inputOverrides: ind.pineInputs,
      skipStrategyReport: true,
    });
  }
  if (scripts.length === 0) return undefined;
  const lastBarConfirmed = isBarClose
    ? false
    : getSymbolCandles(upperSym, interval)?.lastBarConfirmed ??
      estimateLastBarConfirmed(candles, interval);
  const evals = await runPineEvalInWorker({
    scope: 'alerts',
    symbol: upperSym,
    interval,
    lastBarConfirmed,
    candles,
    mtfCandles: Object.keys(mtfCandles).length > 0 ? mtfCandles : undefined,
    scripts,
  });
  return evals;
}

export function evaluateIndicatorAlertOnCandles(
  alert: PriceAlert,
  candles: Candle[],
  isBarClose: boolean,
  nowMs = Date.now(),
  precomputedEval?: PineEvalResult
): EvaluatedAlertTrigger[] {
  if (!alert.active || !alert.indicatorSnapshot || candles.length < 2) return [];
  if (alert.expiration && nowMs >= alert.expiration) return [];

  const freq = alert.frequency ?? 'once_per_bar';
  if (freq === 'once_per_bar_close' && !isBarClose) return [];

  const evalIdx =
    freq === 'once_per_bar_close'
      ? candles.length - 2
      : isBarClose
      ? candles.length - 2
      : candles.length - 1;
  if (evalIdx < 1) return [];

  const evalBar = candles[evalIdx];
  const prevBar = candles[evalIdx - 1];
  const minAllowedBarTime = alert.lastTriggeredBarTime ?? 0;
  if (evalBar.time < minAllowedBarTime) return [];

  const cachedConfirmed =
    alert.interval !== undefined
      ? getSymbolCandles(alert.symbol, alert.interval)?.lastBarConfirmed
      : getSymbolCandles(alert.symbol)?.lastBarConfirmed;
  const lastBarConfirmed = isBarClose
    ? false
    : cachedConfirmed !== undefined
    ? cachedConfirmed
    : alert.interval
    ? estimateLastBarConfirmed(candles, alert.interval)
    : false;
  const evalRes = computeIndicatorEvaluation(alert.indicatorSnapshot, candles, {
    symbol: alert.symbol,
    interval: alert.interval,
    lastBarConfirmed,
    precomputedEval,
  });
  const mode = alert.indicatorMode ?? 'plot_condition';
  const plotValues = evalRes.plots.map((pl) => evalRes.plotMaps.get(pl.key)?.get(evalBar.time) ?? NaN);
  const plotByTitle: Record<string, number> = {};
  evalRes.plots.forEach((pl, i) => {
    plotByTitle[pl.label] = plotValues[i];
  });

  const makeCtx = (strategyEvent?: PineStrategyEvent): AlertPlaceholderContext => ({
    symbol: alert.symbol,
    interval: alert.interval,
    candle: evalBar,
    plotValues,
    plotByTitle,
    strategyEvent,
  });

  const triggers: EvaluatedAlertTrigger[] = [];

  if (mode === 'strategy_order_fills' || mode === 'strategy_all') {
    const seenKeys = new Set<string>(alert.lastTriggeredEventKeys ?? []);
    if (alert.lastEventKey) seenKeys.add(alert.lastEventKey);

    const barEvents = evalRes.strategyEvents.filter((e) => e.time === evalBar.time);
    for (const ev of barEvents) {
      if (seenKeys.has(ev.eventKey)) continue;
      if (matchesLegacyEventKey(alert.lastEventKey, ev)) continue;
      seenKeys.add(ev.eventKey);

      const desc = describeStrategyEvent(ev);
      const rawTemplate = alert.message?.trim() ?? '';
      const resolvedMessage =
        !rawTemplate || rawTemplate === LEGACY_DEFAULT_STRATEGY_MSG
          ? buildDefaultStrategyMessage(ev, alert.symbol, alert.interval, evalBar.close)
          : resolveAlertPlaceholders(alert.message, makeCtx(ev));

      triggers.push({
        barTime: evalBar.time,
        eventKey: ev.eventKey,
        triggerPrice: ev.price > 0 ? ev.price : evalBar.close,
        resolvedMessage,
        conditionSummary: desc.conditionSummary,
        strategyAction: ev.action,
        strategyEventKind: ev.kind,
        strategyExitReason: ev.exitReason,
        strategyEntryPrice: ev.entryPrice,
        strategyStopLoss: ev.stopLoss,
        strategyTakeProfit: ev.takeProfit,
        strategyPnl: ev.pnl,
      });
    }

    if (mode === 'strategy_all') {
      const calls = evalRes.alertCalls.filter((c) => c.time === evalBar.time);
      calls.forEach((c, idx) => {
        const eKey = `alertcall:${evalBar.time}:${idx}`;
        if (seenKeys.has(eKey)) return;
        triggers.push({
          barTime: evalBar.time,
          eventKey: eKey,
          triggerPrice: evalBar.close,
          resolvedMessage: resolveAlertPlaceholders(c.message || alert.message, makeCtx()),
          conditionSummary: 'alert() call',
        });
      });
    }
    return freq === 'once' ? triggers.slice(0, 1) : triggers;
  }

  if (mode === 'pine_alert_calls') {
    const calls = evalRes.alertCalls.filter((c) => c.time === evalBar.time);
    calls.forEach((c, idx) => {
      const eKey = `alertcall:${evalBar.time}:${idx}`;
      if (eKey === alert.lastEventKey) return;
      if (freq !== 'every_time' && alert.lastTriggeredBarTime === evalBar.time) return;
      triggers.push({
        barTime: evalBar.time,
        eventKey: eKey,
        triggerPrice: evalBar.close,
        resolvedMessage: resolveAlertPlaceholders(c.message || alert.message, makeCtx()),
        conditionSummary: 'alert() call',
      });
    });
    return freq === 'once' ? triggers.slice(0, 1) : triggers;
  }

  if (mode === 'pine_alertcondition') {
    const ac = evalRes.alertConditions[alert.alertConditionIndex ?? 0];
    if (!ac) return [];
    const eKey = `ac:${ac.index}:${evalBar.time}`;
    if (eKey === alert.lastEventKey) return [];
    if (freq !== 'every_time' && alert.lastTriggeredBarTime === evalBar.time) return [];
    if (ac.triggeredTimes.includes(evalBar.time)) {
      triggers.push({
        barTime: evalBar.time,
        eventKey: eKey,
        triggerPrice: evalBar.close,
        resolvedMessage: resolveAlertPlaceholders(
          alert.message || ac.message || ac.title,
          makeCtx()
        ),
        conditionSummary: ac.title,
      });
    }
    return triggers;
  }

  if (mode === 'pattern_signal') {
    const pat = evalRes.patternEvents.find((e) => e.time === evalBar.time);
    if (!pat) return [];
    const eKey = `pat:${evalBar.time}:${pat.text}`;
    if (eKey === alert.lastEventKey) return [];
    if (freq !== 'every_time' && alert.lastTriggeredBarTime === evalBar.time) return [];
    triggers.push({
      barTime: evalBar.time,
      eventKey: eKey,
      triggerPrice: evalBar.close,
      resolvedMessage: resolveAlertPlaceholders(
        alert.message || `Pattern ${pat.text} detected on {{ticker}} ({{interval}})`,
        makeCtx()
      ),
      conditionSummary: pat.text,
    });
    return triggers;
  }

  // plot_condition (also handles Price vs Indicator Plot)
  const getVal = (kind: 'plot' | 'price' | 'value', key: string | undefined, bar: Candle) => {
    if (kind === 'price') return bar.close;
    if (kind === 'value') return alert.price;
    if (!key) return undefined;
    return evalRes.plotMaps.get(key)?.get(bar.time);
  };

  const lhsKind: 'plot' | 'price' =
    alert.sourceKind === 'price' || alert.plotKey === 'price' ? 'price' : 'plot';
  const rhsKind: 'value' | 'price' | 'plot' = alert.compareTarget ?? 'value';

  const prevL = getVal(lhsKind, alert.plotKey, prevBar);
  const curL = getVal(lhsKind, alert.plotKey, evalBar);
  const prevR = getVal(rhsKind, alert.comparePlotKey, prevBar);
  const curR = getVal(rhsKind, alert.comparePlotKey, evalBar);

  if (checkNumericCondition(alert.condition, prevL, curL, prevR, curR)) {
    const eKey = `plot:${evalBar.time}:${alert.condition}`;
    if (freq === 'once_per_bar' && alert.lastTriggeredBarTime === evalBar.time) return [];
    if (freq === 'once_per_bar_close' && alert.lastTriggeredBarTime === evalBar.time) return [];
    if (
      freq === 'every_time' &&
      alert.triggeredAt &&
      nowMs - alert.triggeredAt < 15000 &&
      eKey === alert.lastEventKey
    ) {
      return [];
    }
    if (alert.lastTriggeredBarTime === evalBar.time && alert.lastEventKey === eKey && freq !== 'every_time') {
      return [];
    }

    const meta = getAlertConditionMeta(alert.condition);
    const lhsName =
      lhsKind === 'price'
        ? alert.symbol
        : alert.plotLabel || alert.indicatorTitle || 'Plot';
    const rhsName =
      rhsKind === 'price'
        ? alert.symbol
        : rhsKind === 'plot'
        ? alert.comparePlotLabel || 'Plot'
        : formatPrice(alert.price);
    const summary = `${lhsName} ${meta.shortLabel} ${rhsName}`;
    triggers.push({
      barTime: evalBar.time,
      eventKey: eKey,
      triggerPrice: evalBar.close,
      resolvedMessage: resolveAlertPlaceholders(
        alert.message || `${summary} on {{ticker}} ({{interval}})`,
        makeCtx()
      ),
      conditionSummary: summary,
    });
  }

  return triggers;
}
