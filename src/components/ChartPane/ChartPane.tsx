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
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import { ChevronsRight, Code2, Eye, EyeOff, Settings2, X } from 'lucide-react';
import {
  INDICATOR_CATALOG,
  INTERVAL_LABELS,
  INTERVAL_SECONDS,
  RANGE_SHORTCUTS,
  isOscillatorIndicator,
} from '../../constants/defaults';
import { getSymbolInfo } from '../../constants/markets';
import { fetchKlines, klineWS } from '../../services/binance';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  Candle,
  ChartPaneConfig,
  DrawingPoint,
  IndicatorConfig,
  Interval,
} from '../../types/trading';
import { emitCrosshair, subscribeCrosshair } from '../../utils/crosshairBus';
import { setSymbolCandles } from '../../utils/activeCandlesRegistry';
import { getAlertConditionMeta } from '../../utils/alerts';
import {
  calculate24hVolume,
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
import { executePineScript } from '../../utils/pineEngine';
import {
  formatChartCrosshairTime,
  formatChartTickMark,
  resolveEffectiveTimezone,
} from '../../utils/timezones';
import { DrawingOverlay } from './DrawingOverlay';
import { TimezoneMenu } from './TimezoneMenu';

export interface ChartPaneHandle {
  takeScreenshot: () => HTMLCanvasElement | null;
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

function getIndicatorLabel(ind: IndicatorConfig): string {
  if (ind.type === 'PINE') {
    return ind.pineName || 'Pine Script';
  }
  const meta = INDICATOR_CATALOG.find((c) => c.type === ind.type);
  const base = meta?.shortName ?? ind.type;
  const vals = Object.values(ind.params);
  return vals.length > 0 ? `${base} ${vals.join(' ')}` : base;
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

export const ChartPane = React.forwardRef<ChartPaneHandle, ChartPaneProps>(
  ({ pane, isActive, showActiveBorder }, ref) => {
    const {
      theme,
      timezone,
      setTimezone,
      setActivePaneId,
      updatePane,
      toggleIndicatorVisibility,
      removeIndicator,
      setEditingIndicator,
      openPineEditor,
      showBuySellButtons,
      placeOrder,
      setDemoMode,
      isDemoMode,
    } = useTradeStore(
      useShallow((s) => ({
        theme: s.theme,
        timezone: s.timezone,
        setTimezone: s.setTimezone,
        setActivePaneId: s.setActivePaneId,
        updatePane: s.updatePane,
        toggleIndicatorVisibility: s.toggleIndicatorVisibility,
        removeIndicator: s.removeIndicator,
        setEditingIndicator: s.setEditingIndicator,
        openPineEditor: s.openPineEditor,
        showBuySellButtons: s.showBuySellButtons,
        placeOrder: s.placeOrder,
        setDemoMode: s.setDemoMode,
        isDemoMode: s.isDemoMode,
      }))
    );

    const symbolInfo = useMemo(() => getSymbolInfo(pane.symbol), [pane.symbol]);
    const effectiveTimezone = useMemo(
      () => resolveEffectiveTimezone(timezone, symbolInfo),
      [timezone, symbolInfo]
    );
    const effectiveTimezoneRef = useRef(effectiveTimezone);
    effectiveTimezoneRef.current = effectiveTimezone;
    const symbolRef = useRef(pane.symbol);
    symbolRef.current = pane.symbol;

    const liveTickerPrice = useTradeStore((s) => s.tickers[pane.symbol]?.price);
    const symbolAlerts = useTradeStore(
      useShallow((s) => s.alerts.filter((a) => a.active && a.symbol === pane.symbol))
    );
    const symbolPositions = useTradeStore(
      useShallow((s) => s.positions.filter((p) => p.symbol === pane.symbol))
    );
    const symbolOrders = useTradeStore(
      useShallow((s) => s.openOrders.filter((o) => o.symbol === pane.symbol))
    );

    const containerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
    const indicatorSeriesRef = useRef<Map<string, ISeriesApi<SeriesType>[]>>(new Map());
    const indicatorPriceLinesRef = useRef<IPriceLine[]>([]);
    const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
    const subMarkersPluginsRef = useRef<ISeriesMarkersPluginApi<Time>[]>([]);
    const priceLinesRef = useRef<IPriceLine[]>([]);
    const candlesRef = useRef<Candle[]>([]);
    const candleByTimeRef = useRef<Map<number, Candle>>(new Map());
    const lastCandleRef = useRef<Candle | null>(null);
    const hoverRafRef = useRef<number | null>(null);
    const pendingHoverCandleRef = useRef<Candle | null>(null);
    const isLoadingMoreRef = useRef(false);
    const hasMoreHistoryRef = useRef(true);
    const isSyncingCrosshairRef = useRef(false);
    const lastBarTimeRef = useRef<number>(0);
    const paneIntervalRef = useRef<Interval>(pane.interval);
    paneIntervalRef.current = pane.interval;
    const paneLogScaleRef = useRef(pane.logScale);
    paneLogScaleRef.current = pane.logScale;
    const showScrollToRecentRef = useRef(false);

    // Direct DOM refs for zero-lag OHLCV updates (no React re-renders on crosshair move)
    const oRef = useRef<HTMLSpanElement>(null);
    const hRef = useRef<HTMLSpanElement>(null);
    const lRef = useRef<HTMLSpanElement>(null);
    const cRef = useRef<HTMLSpanElement>(null);
    const chgRef = useRef<HTMLSpanElement>(null);
    const volRef = useRef<HTMLSpanElement>(null);

    const [loading, setLoading] = useState(true);
    const [activeExchange, setActiveExchange] = useState<string>(symbolInfo.exchange);
    const [lastCandle, setLastCandle] = useState<Candle | null>(null);
    const [prevClose, setPrevClose] = useState<number | null>(null);
    const [countdown, setCountdown] = useState<string>('');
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
      } catch {
        // chart might be disposed
      }
    }, []);

    const scrollToRecent = useCallback(() => {
      chartRef.current?.timeScale().scrollToRealTime();
    }, []);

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
          if (Math.abs(dp) < minMove) {
            dp = (deltaY < 0 ? 1 : -1) * minMove;
          } else {
            dp = Math.round(dp / minMove) * minMove;
            if (dp === 0) {
              dp = (deltaY < 0 ? 1 : -1) * minMove;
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

    useImperativeHandle(
      ref,
      () => ({
        takeScreenshot: () => {
          try {
            return chartRef.current?.takeScreenshot(true, false) ?? null;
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
      const tick = () => {
        const barTime = lastBarTimeRef.current;
        if (barTime > 0) {
          const rem = barTime + step - Math.floor(Date.now() / 1000);
          setCountdown(formatCountdown(rem));
        }
      };
      tick();
      const id = window.setInterval(tick, 1000);
      return () => window.clearInterval(id);
    }, [pane.interval]);

    // Theme options helper
    const getChartThemeOptions = useCallback((mode: 'dark' | 'light') => {
      const isDark = mode === 'dark';
      return {
        layout: {
          background: { type: ColorType.Solid, color: isDark ? '#131722' : '#FFFFFF' },
          textColor: isDark ? '#B2B5BE' : '#131722',
          fontSize: 11,
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif',
          panes: {
            separatorColor: isDark ? '#2A2E39' : '#E0E3EB',
            separatorHoverColor: '#2962FF',
            enableResize: true,
          },
        },
        grid: {
          vertLines: { color: isDark ? 'rgba(42, 46, 57, 0.45)' : 'rgba(224, 227, 235, 0.7)' },
          horzLines: { color: isDark ? 'rgba(42, 46, 57, 0.45)' : 'rgba(224, 227, 235, 0.7)' },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: {
            color: isDark ? '#758696' : '#9598A1',
            width: 1 as const,
            style: LineStyle.Dashed,
            labelBackgroundColor: isDark ? '#363A45' : '#1E222D',
          },
          horzLine: {
            color: isDark ? '#758696' : '#9598A1',
            width: 1 as const,
            style: LineStyle.Dashed,
            labelBackgroundColor: isDark ? '#363A45' : '#1E222D',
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

    // Helper: create main series for chart style
    const createMainSeries = useCallback(
      (chart: IChartApi, style: ChartPaneConfig['style'], samplePrice: number) => {
        const precision = getPricePrecision(samplePrice, symbolRef.current);
        const minMove = Number((1 / Math.pow(10, precision)).toFixed(precision));
        const priceFormat = {
          type: 'custom' as const,
          minMove,
          formatter: (p: number) =>
            p.toLocaleString('en-US', {
              minimumFractionDigits: precision,
              maximumFractionDigits: precision,
            }),
        };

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
      []
    );

    // Apply all indicators cleanly
    const syncIndicatorsToChart = useCallback(
      (chart: IChartApi, candles: Candle[], indicators: IndicatorConfig[]) => {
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
        for (const mp of subMarkersPluginsRef.current) {
          try {
            mp.detach();
          } catch {
            // ignore
          }
        }
        subMarkersPluginsRef.current = [];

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

        const addLine = (
          pIdx: number,
          pts: LinePoint[],
          color: string,
          lineWidth = 1,
          lineStyle: LineStyle = LineStyle.Solid,
          lastValueVisible = false,
          lineType: LineType = LineType.Simple,
          dotsOnly = false
        ): ISeriesApi<SeriesType> => {
          const s = chart.addSeries(
            LineSeries,
            {
              color,
              lineWidth: Math.max(1, Math.min(4, lineWidth)) as 1 | 2 | 3 | 4,
              lineStyle,
              lineType,
              lineVisible: !dotsOnly,
              pointMarkersVisible: dotsOnly,
              pointMarkersRadius: dotsOnly ? 2 : undefined,
              priceLineVisible: false,
              lastValueVisible,
              crosshairMarkerVisible: !dotsOnly,
            },
            pIdx
          );
          s.setData(sanitizeLineData(pts));
          return s;
        };

        const addHLine = (
          series: ISeriesApi<SeriesType>,
          price: number,
          color: string,
          lineStyle: LineStyle = LineStyle.Dashed,
          title = '',
          storeOnMain = false
        ) => {
          const pl = series.createPriceLine({
            price,
            color,
            lineWidth: 1,
            lineStyle,
            axisLabelVisible: true,
            title,
          });
          if (storeOnMain) indicatorPriceLinesRef.current.push(pl);
        };

        const addHist = (
          pIdx: number,
          pts: { time: number; value: number; color: string }[],
          opts?: {
            priceScaleId?: string;
            priceFormat?: { type: 'volume' } | { type: 'price'; precision: number; minMove: number };
            lastValueVisible?: boolean;
          }
        ): ISeriesApi<SeriesType> => {
          const s = chart.addSeries(
            HistogramSeries,
            {
              priceLineVisible: false,
              lastValueVisible: opts?.lastValueVisible ?? false,
              priceFormat: opts?.priceFormat,
              priceScaleId: opts?.priceScaleId,
            },
            pIdx
          );
          const clean: { time: Time; value: number; color: string }[] = [];
          let lastT = -Infinity;
          for (const p of pts) {
            if (!Number.isFinite(p.time) || !Number.isFinite(p.value) || p.time <= lastT) continue;
            lastT = p.time;
            clean.push({ time: p.time as Time, value: p.value, color: p.color });
          }
          s.setData(clean);
          return s;
        };

        for (const ind of indicators) {
          if (!ind.visible || candles.length === 0) continue;
          const created: ISeriesApi<SeriesType>[] = [];

          // ---- Moving Averages & Overlays ----
          if (ind.type === 'SMA') {
            created.push(addLine(0, calculateSMA(candles, ind.params.period ?? 20), ind.color, 1));
          } else if (ind.type === 'EMA') {
            created.push(addLine(0, calculateEMA(candles, ind.params.period ?? 21), ind.color, 1));
          } else if (ind.type === 'WMA') {
            created.push(addLine(0, calculateWMA(candles, ind.params.period ?? 20), ind.color, 1));
          } else if (ind.type === 'HMA') {
            created.push(addLine(0, calculateHMA(candles, ind.params.period ?? 16), ind.color, 2));
          } else if (ind.type === 'ALMA') {
            created.push(
              addLine(
                0,
                calculateALMA(
                  candles,
                  ind.params.period ?? 9,
                  ind.params.offset ?? 0.85,
                  ind.params.sigma ?? 6
                ),
                ind.color,
                2
              )
            );
          } else if (ind.type === 'DEMA') {
            created.push(addLine(0, calculateDEMA(candles, ind.params.period ?? 20), ind.color, 1));
          } else if (ind.type === 'TEMA') {
            created.push(addLine(0, calculateTEMA(candles, ind.params.period ?? 20), ind.color, 1));
          } else if (ind.type === 'VWMA') {
            created.push(addLine(0, calculateVWMA(candles, ind.params.period ?? 20), ind.color, 1));
          } else if (ind.type === 'BB') {
            const bb = calculateBollingerBands(
              candles,
              ind.params.period ?? 20,
              ind.params.stdDev ?? 2
            );
            created.push(
              addLine(0, bb.upper, ind.color, 1),
              addLine(0, bb.middle, ind.secondaryColor ?? '#FF6D00', 1, LineStyle.Dashed),
              addLine(0, bb.lower, ind.tertiaryColor ?? ind.color, 1)
            );
          } else if (ind.type === 'KC') {
            const kc = calculateKeltnerChannels(
              candles,
              ind.params.period ?? 20,
              ind.params.mult ?? 2,
              ind.params.atrPeriod ?? 10
            );
            created.push(
              addLine(0, kc.upper, ind.color, 1),
              addLine(0, kc.middle, ind.secondaryColor ?? '#00BCD4', 1, LineStyle.Dashed),
              addLine(0, kc.lower, ind.tertiaryColor ?? ind.color, 1)
            );
          } else if (ind.type === 'DC') {
            const dc = calculateDonchianChannels(candles, ind.params.period ?? 20);
            created.push(
              addLine(0, dc.upper, ind.color, 1),
              addLine(0, dc.middle, ind.secondaryColor ?? '#787B86', 1, LineStyle.Dashed),
              addLine(0, dc.lower, ind.tertiaryColor ?? '#F23645', 1)
            );
          } else if (ind.type === 'ENV') {
            const env = calculateEnvelopes(
              candles,
              ind.params.period ?? 20,
              ind.params.percent ?? 2.5
            );
            created.push(
              addLine(0, env.upper, ind.color, 1),
              addLine(0, env.middle, ind.secondaryColor ?? '#FF9800', 1, LineStyle.Dashed),
              addLine(0, env.lower, ind.tertiaryColor ?? ind.color, 1)
            );
          } else if (ind.type === 'ICHIMOKU') {
            const ich = calculateIchimoku(
              candles,
              ind.params.conv ?? 9,
              ind.params.base ?? 26,
              ind.params.spanB ?? 52,
              ind.params.displacement ?? 26
            );
            created.push(
              addLine(0, ich.tenkan, '#2962FF', 1),
              addLine(0, ich.kijun, '#F23645', 1),
              addLine(0, ich.spanA, 'rgba(8, 153, 129, 0.85)', 1),
              addLine(0, ich.spanB, 'rgba(242, 54, 69, 0.85)', 1),
              addLine(0, ich.chikou, '#9C27B0', 1)
            );
          } else if (ind.type === 'PSAR') {
            created.push(
              addLine(
                0,
                calculateParabolicSAR(
                  candles,
                  ind.params.start ?? 0.02,
                  ind.params.increment ?? 0.02,
                  ind.params.max ?? 0.2
                ),
                ind.color,
                1,
                LineStyle.Solid,
                false,
                LineType.Simple,
                true
              )
            );
          } else if (ind.type === 'SUPERTREND') {
            const st = calculateSuperTrend(
              candles,
              ind.params.atrPeriod ?? 10,
              ind.params.mult ?? 3
            );
            created.push(addLine(0, st.line, ind.color, 2));
          } else if (ind.type === 'VWAP') {
            created.push(addLine(0, calculateVWAP(candles), ind.color, 1));
          } else if (ind.type === 'PIVOTS') {
            const pv = calculatePivotPoints(candles);
            created.push(
              addLine(0, pv.p, '#FF9800', 1, LineStyle.Solid, false, LineType.WithSteps),
              addLine(0, pv.r1, '#F23645', 1, LineStyle.Dashed, false, LineType.WithSteps),
              addLine(0, pv.r2, '#EF5350', 1, LineStyle.Dotted, false, LineType.WithSteps),
              addLine(0, pv.s1, '#089981', 1, LineStyle.Dashed, false, LineType.WithSteps),
              addLine(0, pv.s2, '#26A69A', 1, LineStyle.Dotted, false, LineType.WithSteps)
            );
          } else if (ind.type === 'ATH_ATL') {
            const hl = calculateRollingHighLow(candles, ind.params.period ?? 50);
            created.push(
              addLine(0, hl.high, ind.color, 1, LineStyle.Solid, false, LineType.WithSteps),
              addLine(0, hl.mid, ind.tertiaryColor ?? '#787B86', 1, LineStyle.Dotted),
              addLine(0, hl.low, ind.secondaryColor ?? '#F23645', 1, LineStyle.Solid, false, LineType.WithSteps)
            );
          } else if (ind.type === 'LINREG') {
            const lr = calculateLinearRegression(
              candles,
              ind.params.period ?? 50,
              ind.params.mult ?? 2
            );
            created.push(
              addLine(0, lr.middle, ind.color, 1),
              addLine(0, lr.upper, ind.secondaryColor ?? '#2962FF', 1, LineStyle.Dashed),
              addLine(0, lr.lower, ind.secondaryColor ?? '#2962FF', 1, LineStyle.Dashed)
            );
          } else if (ind.type === 'VOLUME') {
            const s = addHist(
              0,
              candles.map((c) => ({
                time: c.time,
                value: c.volume,
                color:
                  c.close >= c.open
                    ? 'rgba(8, 153, 129, 0.42)'
                    : 'rgba(242, 54, 69, 0.42)',
              })),
              { priceScaleId: 'volume-scale', priceFormat: { type: 'volume' } }
            );
            s.priceScale().applyOptions({
              scaleMargins: { top: 0.82, bottom: 0 },
              visible: false,
            });
            created.push(s);
          } else if (ind.type === 'VOL_24H') {
            const s = addHist(0, calculate24hVolume(candles), {
              priceScaleId: 'vol24h-scale',
              priceFormat: { type: 'volume' },
            });
            s.priceScale().applyOptions({
              scaleMargins: { top: 0.82, bottom: 0 },
              visible: false,
            });
            created.push(s);
          } else if (ind.type === 'VRVP') {
            const lv = calculateVisibleVolumeProfileLevels(candles, ind.params.rows ?? 24);
            if (lv && mainSeries) {
              addHLine(mainSeries, lv.poc, ind.color || '#F23645', LineStyle.Solid, 'POC', true);
              addHLine(mainSeries, lv.vah, ind.secondaryColor ?? '#2962FF', LineStyle.Dashed, 'VAH', true);
              addHLine(mainSeries, lv.val, ind.secondaryColor ?? '#2962FF', LineStyle.Dashed, 'VAL', true);
            }
          }

          // ---- Oscillators (Sub-panes) ----
          else if (ind.type === 'RSI') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateRSI(candles, ind.params.period ?? 14), ind.color, 2, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 70, 'rgba(120, 123, 134, 0.6)');
            addHLine(s, 30, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.26 });
          } else if (ind.type === 'MACD') {
            const pIdx = nextOscPane++;
            const macdData = calculateMACD(
              candles,
              ind.params.fast ?? 12,
              ind.params.slow ?? 26,
              ind.params.signal ?? 9
            );
            const hist = addHist(pIdx, macdData.histogram);
            hist.priceScale().applyOptions({ scaleMargins: { top: 0.16, bottom: 0.14 } });
            created.push(
              hist,
              addLine(pIdx, macdData.macd, ind.color, 1, LineStyle.Solid, true),
              addLine(pIdx, macdData.signal, ind.secondaryColor ?? '#FF6D00', 1, LineStyle.Solid, true)
            );
            paneFactors.push({ idx: pIdx, factor: 0.26 });
          } else if (ind.type === 'STOCH') {
            const pIdx = nextOscPane++;
            const st = calculateStochastic(
              candles,
              ind.params.kPeriod ?? 14,
              ind.params.smoothK ?? 1,
              ind.params.dPeriod ?? 3
            );
            const kLine = addLine(pIdx, st.k, ind.color, 1, LineStyle.Solid, true);
            kLine.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(kLine, 80, 'rgba(120, 123, 134, 0.6)');
            addHLine(kLine, 20, 'rgba(120, 123, 134, 0.6)');
            created.push(kLine, addLine(pIdx, st.d, ind.secondaryColor ?? '#FF6D00', 1, LineStyle.Solid, true));
            paneFactors.push({ idx: pIdx, factor: 0.25 });
          } else if (ind.type === 'STOCH_RSI') {
            const pIdx = nextOscPane++;
            const sr = calculateStochRSI(
              candles,
              ind.params.rsiPeriod ?? 14,
              ind.params.stochPeriod ?? 14,
              ind.params.kSmooth ?? 3,
              ind.params.dSmooth ?? 3
            );
            const kLine = addLine(pIdx, sr.k, ind.color, 1, LineStyle.Solid, true);
            kLine.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(kLine, 80, 'rgba(120, 123, 134, 0.6)');
            addHLine(kLine, 20, 'rgba(120, 123, 134, 0.6)');
            created.push(kLine, addLine(pIdx, sr.d, ind.secondaryColor ?? '#FF6D00', 1, LineStyle.Solid, true));
            paneFactors.push({ idx: pIdx, factor: 0.25 });
          } else if (ind.type === 'ATR') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateATR(candles, ind.params.period ?? 14), ind.color, 2, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
          } else if (ind.type === 'ADX') {
            const pIdx = nextOscPane++;
            const adx = calculateADX(candles, ind.params.period ?? 14);
            const s = addLine(pIdx, adx.adx, ind.color, 2, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 25, 'rgba(120, 123, 134, 0.5)');
            created.push(
              s,
              addLine(pIdx, adx.plusDI, ind.secondaryColor ?? '#089981', 1),
              addLine(pIdx, adx.minusDI, ind.tertiaryColor ?? '#FF9800', 1)
            );
            paneFactors.push({ idx: pIdx, factor: 0.25 });
          } else if (ind.type === 'CCI') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateCCI(candles, ind.params.period ?? 20), ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 100, 'rgba(120, 123, 134, 0.6)');
            addHLine(s, -100, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.25 });
          } else if (ind.type === 'MFI') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateMFI(candles, ind.params.period ?? 14), ind.color, 2, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 80, 'rgba(120, 123, 134, 0.6)');
            addHLine(s, 20, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.25 });
          } else if (ind.type === 'OBV') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateOBV(candles), ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
          } else if (ind.type === 'ADL') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateADL(candles), ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
          } else if (ind.type === 'CMF') {
            const pIdx = nextOscPane++;
            const s = addHist(pIdx, calculateCMF(candles, ind.params.period ?? 20), {
              lastValueVisible: true,
            });
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 0, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
          } else if (ind.type === 'WILLR') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateWilliamsR(candles, ind.params.period ?? 14), ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, -20, 'rgba(120, 123, 134, 0.6)');
            addHLine(s, -80, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.24 });
          } else if (ind.type === 'ROC') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateROC(candles, ind.params.period ?? 9), ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 0, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
          } else if (ind.type === 'MOM') {
            const pIdx = nextOscPane++;
            const s = addLine(pIdx, calculateMomentum(candles, ind.params.period ?? 10), ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 0, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
          } else if (ind.type === 'AO') {
            const pIdx = nextOscPane++;
            const s = addHist(pIdx, calculateAwesomeOscillator(candles), {
              lastValueVisible: true,
            });
            s.priceScale().applyOptions({ scaleMargins: { top: 0.16, bottom: 0.14 } });
            addHLine(s, 0, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.24 });
          } else if (ind.type === 'TSI') {
            const pIdx = nextOscPane++;
            const tsi = calculateTSI(
              candles,
              ind.params.long ?? 25,
              ind.params.short ?? 13,
              ind.params.signal ?? 13
            );
            const s = addLine(pIdx, tsi.tsi, ind.color, 1, LineStyle.Solid, true);
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 0, 'rgba(120, 123, 134, 0.6)');
            created.push(s, addLine(pIdx, tsi.signal, ind.secondaryColor ?? '#FF6D00', 1));
            paneFactors.push({ idx: pIdx, factor: 0.24 });
          } else if (ind.type === 'BB_PCT_B') {
            const pIdx = nextOscPane++;
            const s = addLine(
              pIdx,
              calculateBollingerPctB(candles, ind.params.period ?? 20, ind.params.stdDev ?? 2),
              ind.color,
              1,
              LineStyle.Solid,
              true
            );
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            addHLine(s, 1, 'rgba(120, 123, 134, 0.6)');
            addHLine(s, 0, 'rgba(120, 123, 134, 0.6)');
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.24 });
          } else if (ind.type === 'BBW') {
            const pIdx = nextOscPane++;
            const s = addLine(
              pIdx,
              calculateBollingerWidth(candles, ind.params.period ?? 20, ind.params.stdDev ?? 2),
              ind.color,
              1,
              LineStyle.Solid,
              true
            );
            s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
            created.push(s);
            paneFactors.push({ idx: pIdx, factor: 0.23 });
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
              for (const ln of out.lines) {
                created.push(
                  addLine(
                    0,
                    ln.data,
                    ln.color,
                    ind.type === 'STRAT_SUPERTREND' ? 2 : 1,
                    ln.lineStyle === 'dashed' ? LineStyle.Dashed : LineStyle.Solid
                  )
                );
              }
            }
            for (const m of out.markers) {
              mainMarkers.push({ ...m, time: m.time as Time });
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
            const pats = detectCandlestickPatterns(candles, mode);
            for (const m of pats) {
              mainMarkers.push({ ...m, time: m.time as Time });
            }
          }

          // ---- Custom / Community Pine Script ----
          else if (ind.type === 'PINE' && ind.pineCode) {
            const res = executePineScript(ind.pineCode, candles, ind.pineInputs);
            if (!res.ok) continue;
            const pIdx = res.overlay ? 0 : nextOscPane++;
            let firstSeries: ISeriesApi<SeriesType> | null = null;

            for (const pl of res.plots) {
              if (pl.data.length === 0) continue;
              let s: ISeriesApi<SeriesType>;
              if (pl.style === 'histogram' || pl.style === 'columns') {
                s = addHist(
                  pIdx,
                  pl.data.map((d) => ({
                    time: d.time,
                    value: d.value,
                    color: d.color || pl.color,
                  })),
                  { lastValueVisible: pIdx > 0 }
                );
              } else if (pl.style === 'area') {
                const area = chart.addSeries(
                  AreaSeries,
                  {
                    lineColor: pl.color,
                    topColor: 'rgba(41, 98, 255, 0.25)',
                    bottomColor: 'rgba(41, 98, 255, 0.02)',
                    lineWidth: Math.max(1, Math.min(4, pl.lineWidth)) as 1 | 2 | 3 | 4,
                    priceLineVisible: false,
                    lastValueVisible: pIdx > 0,
                  },
                  pIdx
                );
                area.setData(sanitizeLineData(pl.data).map(({ time, value }) => ({ time, value })));
                s = area;
              } else {
                s = addLine(
                  pIdx,
                  pl.data,
                  pl.color,
                  pl.lineWidth,
                  LineStyle.Solid,
                  pIdx > 0,
                  pl.style === 'stepline' ? LineType.WithSteps : LineType.Simple,
                  pl.style === 'circles' || pl.style === 'cross'
                );
              }
              if (!firstSeries) {
                firstSeries = s;
                if (pIdx > 0) {
                  s.priceScale().applyOptions({ scaleMargins: { top: 0.14, bottom: 0.14 } });
                }
              }
              created.push(s);
            }

            const hlineTarget = pIdx === 0 ? mainSeries : firstSeries;
            if (hlineTarget) {
              for (const hl of res.hlines) {
                const ls =
                  hl.lineStyle === 'solid'
                    ? LineStyle.Solid
                    : hl.lineStyle === 'dotted'
                    ? LineStyle.Dotted
                    : LineStyle.Dashed;
                addHLine(hlineTarget, hl.price, hl.color, ls, hl.title, pIdx === 0);
              }
            }

            if (pIdx === 0) {
              for (const m of res.markers) {
                mainMarkers.push({ ...m, time: m.time as Time });
              }
            } else {
              if (firstSeries && res.markers.length > 0) {
                const sorted = [...res.markers]
                  .sort((a, b) => a.time - b.time)
                  .map((m) => ({ ...m, time: m.time as Time }));
                subMarkersPluginsRef.current.push(createSeriesMarkers(firstSeries, sorted));
              }
              paneFactors.push({ idx: pIdx, factor: 0.26 });
            }
          }

          indicatorSeriesRef.current.set(ind.id, created);
        }

        // Apply collected overlay markers (strategies, patterns, overlay Pine scripts)
        if (mainSeries) {
          mainMarkers.sort((a, b) => Number(a.time) - Number(b.time));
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

        // Apply balanced TradingView-like pane proportions
        const panes = chart.panes();
        if (panes.length > 1) {
          const oscTotal = paneFactors.reduce((acc, f) => acc + f.factor, 0);
          panes[0].setStretchFactor(Math.max(0.4, 1 - Math.min(0.6, oscTotal * 0.55)));
          for (const pf of paneFactors) {
            panes[pf.idx]?.setStretchFactor(pf.factor);
          }
        }
        window.requestAnimationFrame(measurePane0);
      },
      [measurePane0]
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

      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        const pos = chart.timeScale().scrollPosition();
        const shouldShow = candlesRef.current.length > 0 && pos < -0.5;
        if (shouldShow !== showScrollToRecentRef.current) {
          showScrollToRecentRef.current = shouldShow;
          setShowScrollToRecent(shouldShow);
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
          fetchKlines(curPane.symbol, curPane.interval, 300, oldest.time * 1000 - 1)
            .then(({ candles: older }) => {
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
              setSymbolCandles(curPane.symbol, merged, curPane.interval);
              const prevRange = chart.timeScale().getVisibleLogicalRange();
              mainSeriesRef.current?.setData(mapCandlesForStyle(merged, curPane.style) as never);
              syncIndicatorsToChart(chart, merged, curPane.indicators);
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
          scheduleOhlcPaint(lastCandleRef.current);
          const st = useTradeStore.getState();
          if (st.layout !== '1' && st.syncCrosshair) {
            emitCrosshair({ sourcePaneId: pane.id, time: null, price: null });
          }
          return;
        }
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
        chart.timeScale().unsubscribeSizeChange(measurePane0);
        ro.disconnect();
        chart.remove();
        chartRef.current = null;
        mainSeriesRef.current = null;
        setChartInstance(null);
        setSeriesInstance(null);
        indicatorSeriesRef.current.clear();
        indicatorPriceLinesRef.current = [];
        markersPluginRef.current = null;
        subMarkersPluginsRef.current = [];
        priceLinesRef.current = [];
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Apply theme dynamically
    useEffect(() => {
      chartRef.current?.applyOptions(getChartThemeOptions(theme));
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

    // Apply price scale mode (log / percent / auto)
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const mode = pane.percentScale
        ? PriceScaleMode.Percentage
        : pane.logScale
        ? PriceScaleMode.Logarithmic
        : PriceScaleMode.Normal;
      chart.priceScale('right').applyOptions({ mode, autoScale: pane.autoScale });
      window.requestAnimationFrame(measurePane0);
    }, [pane.logScale, pane.percentScale, pane.autoScale, measurePane0]);

    // Fetch candles + subscribe WebSocket when symbol/interval changes
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;

      let cancelled = false;
      setLoading(true);
      setActiveExchange(symbolInfo.exchange);
      hasMoreHistoryRef.current = true;
      setActiveRange(null);
      showScrollToRecentRef.current = false;
      setShowScrollToRecent(false);

      // Update default quick qty proportional to coin price
      const knownPrice = useTradeStore.getState().tickers[pane.symbol]?.price;
      if (knownPrice && knownPrice > 0) {
        if (knownPrice >= 10000) setQuickQty('0.01');
        else if (knownPrice >= 1000) setQuickQty('0.1');
        else if (knownPrice >= 50) setQuickQty('1');
        else if (knownPrice >= 1) setQuickQty('10');
        else setQuickQty('1000');
      }

      fetchKlines(pane.symbol, pane.interval, 500).then(({ candles, isDemo, activeExchange: resolvedExchange }) => {
        if (cancelled || !chartRef.current) return;
        setDemoMode(isDemo);
        setActiveExchange(resolvedExchange ?? symbolInfo.exchange);
        candlesRef.current = candles;
        candleByTimeRef.current = new Map(candles.map((c) => [c.time, c]));
        setSymbolCandles(pane.symbol, candles, pane.interval);
        const sample = candles[candles.length - 1]?.close ?? 100;

        if (mainSeriesRef.current) {
          try {
            chart.removeSeries(mainSeriesRef.current);
          } catch {
            // ignore
          }
          priceLinesRef.current = [];
          indicatorPriceLinesRef.current = [];
          markersPluginRef.current = null;
        }

        const series = createMainSeries(chart, pane.style, sample);
        mainSeriesRef.current = series;
        series.setData(mapCandlesForStyle(candles, pane.style) as never);
        setSeriesInstance(series);

        const last = candles[candles.length - 1] ?? null;
        const prev = candles[candles.length - 2] ?? null;
        lastCandleRef.current = last;
        setLastCandle(last);
        setPrevClose(prev?.close ?? null);
        paintOhlcDom(last);
        if (last) lastBarTimeRef.current = last.time;

        syncIndicatorsToChart(chart, candles, useTradeStore.getState().panes.find((p) => p.id === pane.id)?.indicators ?? pane.indicators);
        chart.timeScale().fitContent();
        if (candles.length > 140) {
          chart.timeScale().setVisibleLogicalRange({
            from: candles.length - 140,
            to: candles.length + 8,
          });
        }
        setLoading(false);
        window.requestAnimationFrame(measurePane0);
      });

      const unsub = klineWS.subscribe(pane.symbol, pane.interval, (liveCandle) => {
        if (cancelled || !mainSeriesRef.current || candlesRef.current.length === 0) return;
        const arr = candlesRef.current;
        const last = arr[arr.length - 1];
        if (liveCandle.time < last.time) return;

        if (liveCandle.time === last.time) {
          arr[arr.length - 1] = liveCandle;
        } else {
          arr.push(liveCandle);
          setPrevClose(last.close);
        }
        candleByTimeRef.current.set(liveCandle.time, liveCandle);
        lastCandleRef.current = liveCandle;
        lastBarTimeRef.current = liveCandle.time;
        setLastCandle(liveCandle);
        paintOhlcDom(liveCandle);

        const curPane = useTradeStore.getState().panes.find((p) => p.id === pane.id);
        const curStyle = curPane?.style ?? pane.style;
        const mapped =
          curStyle === 'heikinAshi'
            ? (() => {
                const ha = calculateHeikinAshi(arr.slice(-3));
                const hLast = ha[ha.length - 1];
                return {
                  time: hLast.time as Time,
                  open: hLast.open,
                  high: hLast.high,
                  low: hLast.low,
                  close: hLast.close,
                };
              })()
            : curStyle === 'line' || curStyle === 'area'
            ? { time: liveCandle.time as Time, value: liveCandle.close }
            : {
                time: liveCandle.time as Time,
                open: liveCandle.open,
                high: liveCandle.high,
                low: liveCandle.low,
                close: liveCandle.close,
              };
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

        // Feed live tick to alerts/paper trading
        useTradeStore.getState().processPriceTick(pane.symbol, liveCandle.close);
      });

      return () => {
        cancelled = true;
        unsub();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pane.symbol, pane.interval]);

    // Recreate main series when chart style changes
    useEffect(() => {
      const chart = chartRef.current;
      const candles = candlesRef.current;
      if (!chart || candles.length === 0) return;
      const prevRange = chart.timeScale().getVisibleLogicalRange();
      if (mainSeriesRef.current) {
        try {
          chart.removeSeries(mainSeriesRef.current);
        } catch {
          // ignore
        }
        priceLinesRef.current = [];
        indicatorPriceLinesRef.current = [];
        markersPluginRef.current = null;
      }
      const series = createMainSeries(chart, pane.style, candles[candles.length - 1].close);
      mainSeriesRef.current = series;
      series.setData(mapCandlesForStyle(candles, pane.style) as never);
      setSeriesInstance(series);
      syncIndicatorsToChart(chart, candles, pane.indicators);
      if (prevRange) chart.timeScale().setVisibleLogicalRange(prevRange);
      window.requestAnimationFrame(measurePane0);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pane.style]);

    // Re-sync indicators when indicators array changes
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart || candlesRef.current.length === 0) return;
      syncIndicatorsToChart(chart, candlesRef.current, pane.indicators);
    }, [pane.indicators, oscillatorKey, syncIndicatorsToChart]);

    // Draw price lines for active Alerts, open Paper Positions, TP/SL, and Limit Orders
    useEffect(() => {
      const series = mainSeriesRef.current;
      if (!series) return;

      for (const pl of priceLinesRef.current) {
        try {
          series.removePriceLine(pl);
        } catch {
          // ignore
        }
      }
      priceLinesRef.current = [];

      const livePrice = liveTickerPrice ?? lastCandle?.close;

      // Alerts
      for (const a of symbolAlerts) {
        const meta = getAlertConditionMeta(a.condition);
        priceLinesRef.current.push(
          series.createPriceLine({
            price: a.price,
            color: '#FF9800',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: a.name?.trim() ? `Alert: ${a.name.trim()}` : `Alert ${meta.symbol}`,
          })
        );
      }

      // Open Positions
      for (const p of symbolPositions) {
        const pnl =
          livePrice !== undefined
            ? p.side === 'buy'
              ? (livePrice - p.entryPrice) * p.qty
              : (p.entryPrice - livePrice) * p.qty
            : 0;
        priceLinesRef.current.push(
          series.createPriceLine({
            price: p.entryPrice,
            color: p.side === 'buy' ? '#2962FF' : '#F23645',
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: `${p.side.toUpperCase()} ${p.qty} (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(1)})`,
          })
        );
        if (p.takeProfit) {
          priceLinesRef.current.push(
            series.createPriceLine({
              price: p.takeProfit,
              color: '#089981',
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: 'TP',
            })
          );
        }
        if (p.stopLoss) {
          priceLinesRef.current.push(
            series.createPriceLine({
              price: p.stopLoss,
              color: '#F23645',
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: 'SL',
            })
          );
        }
      }

      // Pending limit orders
      for (const o of symbolOrders) {
        priceLinesRef.current.push(
          series.createPriceLine({
            price: o.price,
            color: o.side === 'buy' ? '#2962FF' : '#F23645',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `LMT ${o.side.toUpperCase()} ${o.qty}`,
          })
        );
      }
    }, [symbolAlerts, symbolPositions, symbolOrders, pane.symbol, lastCandle?.close, liveTickerPrice]);

    const applyRangeShortcut = (label: string, seconds: number | 'all') => {
      setActiveRange(label);
      const chart = chartRef.current;
      const arr = candlesRef.current;
      if (!chart || arr.length === 0) return;
      if (seconds === 'all') {
        chart.timeScale().fitContent();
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
    };

    const shown = lastCandle;
    const changeVal = shown ? shown.close - shown.open : 0;
    const changePct = shown && shown.open > 0 ? (changeVal / shown.open) * 100 : 0;
    const isUp = changeVal >= 0;
    const changeText = `${isUp ? '+' : ''}${formatPrice(changeVal, pane.symbol)} (${isUp ? '+' : ''}${changePct.toFixed(2)}%)`;
    const livePrice = lastCandle?.close ?? liveTickerPrice ?? 0;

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
          onMouseLeave={() => scheduleOhlcPaint(lastCandleRef.current)}
        >
          <div ref={containerRef} className="h-full w-full" />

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
            onActivatePane={() => {
              if (!isActive) setActivePaneId(pane.id);
            }}
          />

          {/* Top-Left TradingView Legend */}
          <div className="pointer-events-none absolute left-2.5 top-2 z-20 flex max-w-[calc(100%-90px)] flex-col gap-1">
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded px-1 py-0.5 text-[12px]"
              style={{
                backgroundColor:
                  theme === 'dark' ? 'rgba(19, 23, 34, 0.82)' : 'rgba(255, 255, 255, 0.86)',
              }}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="text-[14px] font-semibold"
                  style={{ color: 'var(--tv-text-bright)' }}
                >
                  {pane.symbol}
                </span>
                <span style={{ color: 'var(--tv-text-secondary)' }}>·</span>
                <span style={{ color: 'var(--tv-text-primary)' }}>
                  {INTERVAL_LABELS[pane.interval]}
                </span>
                <span style={{ color: 'var(--tv-text-secondary)' }}>·</span>
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  {activeExchange}
                </span>
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: isDemoMode ? '#FF9800' : '#089981' }}
                  title={isDemoMode ? 'Simulated fallback data' : `Live ${activeExchange} feed`}
                />
              </div>

              {shown && (
                <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] tabular-nums">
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
                  {countdown && (
                    <span
                      className="rounded px-1 text-[10px]"
                      style={{
                        backgroundColor: 'var(--tv-bg-elevated)',
                        color: 'var(--tv-text-secondary)',
                      }}
                    >
                      {countdown}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Instant Buy/Sell Buttons (TradingView-authentic) */}
            {showBuySellButtons && livePrice > 0 && (
              <div className="pointer-events-auto flex w-fit items-center gap-1 pt-0.5">
                <button
                  className="flex flex-col items-start rounded px-2 py-0.5 leading-tight text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: '#F23645' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    placeOrder({
                      symbol: pane.symbol,
                      side: 'sell',
                      type: 'market',
                      qty: Number(quickQty) || 0.01,
                      price: livePrice,
                    });
                  }}
                  title="Quick Market Sell"
                  data-testid="quick-sell-btn"
                >
                  <span className="text-[11px] font-semibold tabular-nums">
                    {formatPrice(livePrice, pane.symbol)}
                  </span>
                  <span className="text-[9px] font-medium opacity-90">SELL</span>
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
                  className="h-[28px] w-[54px] rounded px-1 text-center text-[11px] tabular-nums outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-elevated)',
                    color: 'var(--tv-text-primary)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                  title="Quick order quantity"
                />
                <button
                  className="flex flex-col items-start rounded px-2 py-0.5 leading-tight text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: '#2962FF' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    placeOrder({
                      symbol: pane.symbol,
                      side: 'buy',
                      type: 'market',
                      qty: Number(quickQty) || 0.01,
                      price: livePrice,
                    });
                  }}
                  title="Quick Market Buy"
                  data-testid="quick-buy-btn"
                >
                  <span className="text-[11px] font-semibold tabular-nums">
                    {formatPrice(livePrice, pane.symbol)}
                  </span>
                  <span className="text-[9px] font-medium opacity-90">BUY</span>
                </button>
              </div>
            )}

            {/* Indicator chips */}
            {pane.indicators.length > 0 && (
              <div className="pointer-events-auto flex flex-col gap-0.5 pt-0.5">
                {pane.indicators.map((ind) => (
                  <div
                    key={ind.id}
                    className="group flex w-fit items-center gap-1.5 rounded px-1.5 py-0.5 text-[11.5px] transition-colors hover:bg-[var(--tv-bg-elevated)]"
                    style={{
                      backgroundColor:
                        theme === 'dark' ? 'rgba(19, 23, 34, 0.68)' : 'rgba(255, 255, 255, 0.72)',
                    }}
                  >
                    <span
                      className="font-medium"
                      style={{
                        color: ind.visible ? 'var(--tv-text-primary)' : 'var(--tv-text-muted)',
                      }}
                    >
                      {getIndicatorLabel(ind)}
                    </span>
                    {ind.type === 'VOLUME' && shown && (
                      <span
                        ref={volRef}
                        className="tabular-nums"
                        style={{
                          color: shown.close >= shown.open ? 'var(--tv-up)' : 'var(--tv-down)',
                        }}
                      >
                        {formatVolume(shown.volume)}
                      </span>
                    )}
                    <div className="hidden items-center gap-0.5 group-hover:flex">
                      <button
                        className="rounded p-0.5 hover:bg-[var(--tv-bg-hover)]"
                        onClick={() => toggleIndicatorVisibility(pane.id, ind.id)}
                        title={ind.visible ? 'Hide' : 'Show'}
                      >
                        {ind.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                      </button>
                      {ind.type === 'PINE' && ind.pineCode && (
                        <button
                          className="rounded p-0.5 hover:bg-[var(--tv-bg-hover)]"
                          onClick={() =>
                            openPineEditor({
                              scriptId: ind.pineScriptId?.startsWith('community:')
                                ? null
                                : (ind.pineScriptId ?? null),
                              name: ind.pineName || 'Pine Script',
                              code: ind.pineCode,
                            })
                          }
                          title="Source code (Pine Editor)"
                        >
                          <Code2 size={12} />
                        </button>
                      )}
                      <button
                        className="rounded p-0.5 hover:bg-[var(--tv-bg-hover)]"
                        onClick={() =>
                          setEditingIndicator({ paneId: pane.id, indicatorId: ind.id })
                        }
                        title="Settings"
                      >
                        <Settings2 size={12} />
                      </button>
                      <button
                        className="rounded p-0.5 hover:bg-[var(--tv-bg-hover)]"
                        onClick={() => removeIndicator(pane.id, ind.id)}
                        title="Remove"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {prevClose !== null && isDemoMode && (
            <div
              className="pointer-events-none absolute right-[86px] top-2 z-20 rounded px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: 'rgba(255, 152, 0, 0.16)',
                color: '#FF9800',
              }}
            >
              Demo Feed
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

        {/* Chart Bottom Bar (Range + Clock + %/log/auto) */}
        <div
          className="flex h-[28px] shrink-0 items-center justify-between px-2 text-[11.5px]"
          style={{
            backgroundColor: 'var(--tv-bg-canvas)',
            borderTop: '1px solid var(--tv-border)',
          }}
        >
          <div className="flex items-center gap-0.5">
            {RANGE_SHORTCUTS.map((r) => (
              <button
                key={r.label}
                className={`tv-btn h-[22px] px-1.5 text-[11.5px] font-medium ${
                  activeRange === r.label ? 'tv-btn-active' : ''
                }`}
                style={{
                  color:
                    activeRange === r.label
                      ? 'var(--tv-accent)'
                      : 'var(--tv-text-primary)',
                }}
                onClick={() => applyRangeShortcut(r.label, r.seconds)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <TimezoneMenu
              effectiveTimezone={effectiveTimezone}
              selectedTimezone={timezone}
              onSelect={setTimezone}
              theme={theme}
            />
            <span
              className="mx-1 h-3.5 w-px shrink-0"
              style={{ backgroundColor: 'var(--tv-border-strong)' }}
            />
            <button
              className={`tv-btn h-[20px] px-1.5 text-[11px] font-medium ${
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
              className={`tv-btn h-[20px] px-1.5 text-[11px] font-medium ${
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
              className={`tv-btn h-[20px] px-1.5 text-[11px] font-medium ${
                pane.autoScale ? 'tv-btn-active' : ''
              }`}
              onClick={() => updatePane(pane.id, { autoScale: !pane.autoScale })}
              title="Toggle Auto Scale"
            >
              auto
            </button>
          </div>
        </div>
      </div>
    );
  }
);

ChartPane.displayName = 'ChartPane';
