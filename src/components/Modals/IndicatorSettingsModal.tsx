import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ChevronDown, Info, X } from 'lucide-react';
import { INDICATOR_CATALOG } from '../../constants/defaults';
import { BUILTIN_24H_VOLUME_PINE_CODE } from '../../constants/pineTemplates';
import { useTradeStore } from '../../store/useTradeStore';
import type {
  Candle,
  IndicatorGraphicObjectsConfig,
  IndicatorPlotStyleConfig,
  IndicatorPlotStyleType,
  IndicatorSmoothingConfig,
  IndicatorSource,
  IndicatorVisibility,
  Interval,
} from '../../types/trading';
import { getSymbolCandles } from '../../utils/activeCandlesRegistry';
import {
  applyHexOpacity,
  getBuiltinPlotSlots,
  getDefaultIndicatorVisibility,
  supportsIndicatorSmoothing,
  supportsIndicatorSource,
} from '../../utils/indicatorHelpers';
import {
  extractRequestedTimeframes,
  parsePineHeader,
} from '../../utils/pineEngine';
import {
  getPineUiMetadata,
  recordPineUiMetadata,
  type PineUiMetadata,
} from '../../utils/pineResultRegistry';
import { runPineScriptsInWorker } from '../../utils/pineWorkerClient';
import { TvColorPicker } from '../Common/TvColorPicker';

type SettingsTab = 'inputs' | 'style' | 'visibility';

const SOURCE_OPTIONS: { value: IndicatorSource; label: string }[] = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'hl2', label: 'HL2' },
  { value: 'hlc3', label: 'HLC3' },
  { value: 'ohlc4', label: 'OHLC4' },
];

const SMOOTHING_TYPES: IndicatorSmoothingConfig['type'][] = [
  'None',
  'SMA',
  'SMA + Bollinger Bands',
  'EMA',
  'WMA',
];

const PLOT_STYLE_OPTIONS: { value: IndicatorPlotStyleType; label: string; symbol: string }[] = [
  { value: 'line', label: 'Line', symbol: '∿' },
  { value: 'stepline', label: 'Step line', symbol: '⎍' },
  { value: 'area', label: 'Area', symbol: '◿' },
  { value: 'columns', label: 'Columns', symbol: '▐▌' },
  { value: 'histogram', label: 'Histogram', symbol: 'ılı' },
  { value: 'circles', label: 'Circles', symbol: '•••' },
];

const PARAM_LABELS: Record<string, string> = {
  period: 'Length',
  stdDev: 'StdDev',
  fast: 'Fast Length',
  slow: 'Slow Length',
  signal: 'Signal Length',
  atrPeriod: 'ATR Length',
  mult: 'Multiplier',
  percent: 'Percent',
  conv: 'Conversion Line',
  base: 'Base Line',
  spanB: 'Leading Span B',
  displacement: 'Displacement',
  start: 'Start',
  increment: 'Increment',
  max: 'Max Value',
  kPeriod: '%K Length',
  smoothK: '%K Smoothing',
  dPeriod: '%D Smoothing',
  rsiPeriod: 'RSI Length',
  stochPeriod: 'Stochastic Length',
  kSmooth: 'K',
  dSmooth: 'D',
  long: 'Long Length',
  short: 'Short Length',
  oversold: 'Oversold',
  overbought: 'Overbought',
  rows: 'Rows',
  offset: 'Offset',
  sigma: 'Sigma',
};

const VIS_ROWS: { key: keyof IndicatorVisibility; label: string; minBound: number; maxBound: number }[] = [
  { key: 'seconds', label: 'Seconds', minBound: 1, maxBound: 59 },
  { key: 'minutes', label: 'Minutes', minBound: 1, maxBound: 59 },
  { key: 'hours', label: 'Hours', minBound: 1, maxBound: 24 },
  { key: 'days', label: 'Days', minBound: 1, maxBound: 366 },
  { key: 'weeks', label: 'Weeks', minBound: 1, maxBound: 52 },
  { key: 'months', label: 'Months', minBound: 1, maxBound: 12 },
];

const SHAPE_LOCATION_OPTIONS: {
  value: NonNullable<IndicatorPlotStyleConfig['location']>;
  label: string;
}[] = [
  { value: 'belowbar', label: 'Below bar' },
  { value: 'abovebar', label: 'Above bar' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'absolute', label: 'Absolute' },
];

function parseColorAndOpacity(raw: string | undefined): { hex: string; opacity: number } {
  const s = String(raw || '#2962FF').trim();
  if (s.startsWith('#')) {
    if (s.length === 4) {
      return {
        hex: `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`,
        opacity: 100,
      };
    }
    return { hex: s.slice(0, 7), opacity: 100 };
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (m) {
    const r = Math.max(0, Math.min(255, Math.round(Number(m[1])))).toString(16).padStart(2, '0');
    const g = Math.max(0, Math.min(255, Math.round(Number(m[2])))).toString(16).padStart(2, '0');
    const b = Math.max(0, Math.min(255, Math.round(Number(m[3])))).toString(16).padStart(2, '0');
    const a = m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1;
    return { hex: `#${r}${g}${b}`, opacity: Math.round(a * 100) };
  }
  return { hex: '#2962FF', opacity: 100 };
}

function getShapeGlyph(style: string): string {
  const s = style.replace(/^shape\./, '').toLowerCase();
  switch (s) {
    case 'labelup':
    case 'triangleup':
      return '⌂';
    case 'arrowup':
      return '↑';
    case 'labeldown':
    case 'triangledown':
      return '⌵';
    case 'arrowdown':
      return '↓';
    case 'square':
      return '■';
    case 'diamond':
      return '◆';
    case 'cross':
      return '+';
    case 'xcross':
      return '✕';
    case 'flag':
      return '⚑';
    default:
      return '●';
  }
}

const IndicatorSettingsModalInner: React.FC = () => {
  const {
    editingIndicator,
    setEditingIndicator,
    panes,
    updateIndicator,
    resetIndicatorSettings,
  } = useTradeStore(
    useShallow((s) => ({
      editingIndicator: s.editingIndicator,
      setEditingIndicator: s.setEditingIndicator,
      panes: s.panes,
      updateIndicator: s.updateIndicator,
      resetIndicatorSettings: s.resetIndicatorSettings,
    }))
  );

  const [activeTab, setActiveTab] = useState<SettingsTab>('inputs');
  const [params, setParams] = useState<Record<string, number>>({});
  const [source, setSource] = useState<IndicatorSource>('close');
  const [offset, setOffset] = useState<number>(0);
  const [smoothing, setSmoothing] = useState<IndicatorSmoothingConfig>({
    type: 'None',
    length: 14,
    bbMult: 2,
  });
  const [pineInputs, setPineInputs] = useState<Record<string, number | boolean | string>>({});
  const [pineNumDrafts, setPineNumDrafts] = useState<Record<string, string>>({});
  const [plotStyles, setPlotStyles] = useState<Record<string, IndicatorPlotStyleConfig>>({});
  const [graphicObjects, setGraphicObjects] = useState<IndicatorGraphicObjectsConfig>({});
  const [precision, setPrecision] = useState<'default' | number>('default');
  const [showPriceScaleLabels, setShowPriceScaleLabels] = useState<boolean>(true);
  const [showStatusLineValues, setShowStatusLineValues] = useState<boolean>(true);
  const [showStatusLineInputs, setShowStatusLineInputs] = useState<boolean>(true);
  const [visibility, setVisibility] = useState<IndicatorVisibility>(getDefaultIndicatorVisibility());

  const [openColorKey, setOpenColorKey] = useState<string | null>(null);
  const [openTypeKey, setOpenTypeKey] = useState<string | null>(null);
  const [defaultsMenuOpen, setDefaultsMenuOpen] = useState(false);
  const modalRef = useRef<HTMLFormElement>(null);

  const pane = editingIndicator
    ? panes.find((p) => p.id === editingIndicator.paneId)
    : undefined;
  const indicator = pane?.indicators.find(
    (i) => i.id === editingIndicator?.indicatorId
  );

  const effectivePineCode =
    indicator?.type === 'PINE'
      ? indicator.pineCode
      : indicator?.type === 'VOL_24H'
      ? BUILTIN_24H_VOLUME_PINE_CODE
      : undefined;
  const isPine = Boolean(effectivePineCode);

  const pineMeta = useMemo(() => {
    if (!effectivePineCode) return null;
    return parsePineHeader(effectivePineCode);
  }, [effectivePineCode]);

  useEffect(() => {
    if (!indicator) return;
    setActiveTab('inputs');
    setOpenColorKey(null);
    setOpenTypeKey(null);
    setDefaultsMenuOpen(false);
    setParams({ ...indicator.params });
    setSource(indicator.source ?? 'close');
    setOffset(indicator.offset ?? 0);
    setSmoothing(
      indicator.smoothing
        ? { ...indicator.smoothing }
        : { type: 'None', length: 14, bbMult: 2 }
    );
    const psCopy: Record<string, IndicatorPlotStyleConfig> = {};
    if (indicator.plotStyles) {
      for (const [k, v] of Object.entries(indicator.plotStyles)) psCopy[k] = { ...v };
    }
    setPlotStyles(psCopy);
    setGraphicObjects(indicator.graphicObjects ? { ...indicator.graphicObjects } : {});
    setPrecision(indicator.precision ?? 'default');
    setShowPriceScaleLabels(indicator.showPriceScaleLabels ?? true);
    setShowStatusLineValues(indicator.showStatusLineValues ?? true);
    setShowStatusLineInputs(indicator.showStatusLineInputs ?? true);
    setVisibility(
      indicator.visibility
        ? {
            seconds: { ...indicator.visibility.seconds },
            minutes: { ...indicator.visibility.minutes },
            hours: { ...indicator.visibility.hours },
            days: { ...indicator.visibility.days },
            weeks: { ...indicator.visibility.weeks },
            months: { ...indicator.visibility.months },
          }
        : getDefaultIndicatorVisibility()
    );

    const code =
      indicator.type === 'PINE'
        ? indicator.pineCode
        : indicator.type === 'VOL_24H'
        ? BUILTIN_24H_VOLUME_PINE_CODE
        : undefined;
    if (code) {
      const meta = parsePineHeader(code);
      const initial: Record<string, number | boolean | string> = {};
      for (const inp of meta.inputs) {
        initial[inp.id] =
          indicator.pineInputs && indicator.pineInputs[inp.id] !== undefined
            ? indicator.pineInputs[inp.id]
            : inp.defaultValue;
      }
      setPineInputs(initial);
    } else {
      setPineInputs({});
    }
    setPineNumDrafts({});
  }, [indicator]);

  const isStyleTab = activeTab === 'style';
  const paneId = pane?.id;
  const paneSymbol = pane?.symbol;
  const paneInterval = pane?.interval;
  const [asyncStyleMeta, setAsyncStyleMeta] = useState<PineUiMetadata | null>(null);

  const cachedStyleMeta = useMemo(() => {
    if (!isPine || !isStyleTab || !effectivePineCode || !indicator || !paneSymbol || !paneInterval) {
      return null;
    }
    return getPineUiMetadata({
      paneId,
      indicatorId: indicator.id,
      code: effectivePineCode,
      inputs: pineInputs,
      symbol: paneSymbol,
      interval: paneInterval,
    });
  }, [isPine, isStyleTab, effectivePineCode, indicator, paneId, paneSymbol, paneInterval, pineInputs]);

  useEffect(() => {
    if (
      !isPine ||
      !isStyleTab ||
      !effectivePineCode ||
      !indicator ||
      !paneSymbol ||
      !paneInterval ||
      cachedStyleMeta
    ) {
      return;
    }
    let cancelled = false;
    const candles = getSymbolCandles(paneSymbol, paneInterval)?.candles ?? [];
    if (candles.length === 0) return;
    const reqTfs = extractRequestedTimeframes(effectivePineCode, pineInputs);
    const mtfCandles: Record<string, Candle[]> = {};
    for (const tf of reqTfs) {
      const cached = getSymbolCandles(paneSymbol, tf as Interval)?.candles;
      if (cached && cached.length > 0) mtfCandles[tf] = cached;
    }
    const hasMtf = Object.keys(mtfCandles).length > 0;
    void runPineScriptsInWorker({
      paneId: '__indicator_settings__',
      symbol: paneSymbol,
      interval: paneInterval,
      theme: useTradeStore.getState().theme,
      lastBarConfirmed: true,
      responseMode: 'full',
      candles,
      mtfCandles: hasMtf ? mtfCandles : undefined,
      scripts: [
        {
          indicatorId: indicator.id,
          code: effectivePineCode,
          inputOverrides: pineInputs,
          skipStrategyReport: true,
        },
      ],
    }).then((out) => {
      if (cancelled || !out) return;
      const res = out.results.get(indicator.id);
      if (!res?.ok) return;
      const lastBarTime = candles[candles.length - 1]?.time ?? 0;
      recordPineUiMetadata(
        paneId ?? '',
        indicator.id,
        effectivePineCode,
        pineInputs,
        paneSymbol,
        paneInterval,
        lastBarTime,
        res
      );
      const recorded = getPineUiMetadata({
        paneId,
        indicatorId: indicator.id,
        code: effectivePineCode,
        inputs: pineInputs,
        symbol: paneSymbol,
        interval: paneInterval,
      });
      if (recorded) setAsyncStyleMeta(recorded);
    });
    return () => {
      cancelled = true;
    };
  }, [isPine, isStyleTab, effectivePineCode, indicator, paneId, paneSymbol, paneInterval, pineInputs, cachedStyleMeta]);

  const resolvedStyleMeta = cachedStyleMeta ?? asyncStyleMeta;

  const styleModel = useMemo(() => {
    if (!indicator || !paneSymbol || !paneInterval) {
      return {
        plotSlots: [] as ReturnType<typeof getBuiltinPlotSlots>,
        shapeSlots: [] as {
          key: string;
          label: string;
          defaultColor: string;
          defaultLocation: NonNullable<IndicatorPlotStyleConfig['location']>;
          style: string;
        }[],
        fillSlots: [] as {
          key: string;
          label: string;
          defaultColor: string;
        }[],
        bgColorSlots: [] as {
          key: string;
          label: string;
          defaultColor: string;
        }[],
        hasTables: false,
        isStrategy: false,
      };
    }
    if (isPine && effectivePineCode) {
      if (!isStyleTab) {
        return {
          plotSlots: [],
          shapeSlots: [],
          fillSlots: [],
          bgColorSlots: [],
          hasTables: /\btable\.new\b/.test(effectivePineCode),
          isStrategy: Boolean(pineMeta?.isStrategy),
        };
      }
      if (
        resolvedStyleMeta &&
        resolvedStyleMeta.code === effectivePineCode &&
        resolvedStyleMeta.symbol === paneSymbol.toUpperCase() &&
        resolvedStyleMeta.interval === paneInterval
      ) {
        return {
          plotSlots: resolvedStyleMeta.plots.map((pl) => ({
            key: pl.key,
            label: pl.title,
            defaultColor: pl.color,
            defaultWidth: pl.lineWidth,
            defaultStyle: 'solid' as const,
            defaultPlotType: (pl.style === 'cross' ? 'circles' : pl.style) as IndicatorPlotStyleType,
          })),
          shapeSlots: resolvedStyleMeta.shapes.map((sh) => ({
            key: sh.key,
            label: sh.title,
            defaultColor: sh.color,
            defaultLocation: sh.location,
            style: sh.style,
          })),
          fillSlots: resolvedStyleMeta.fills.map((f) => ({
            key: f.key,
            label: f.title,
            defaultColor: f.color,
          })),
          bgColorSlots: resolvedStyleMeta.bgcolors.map((bg) => ({
            key: bg.key,
            label: bg.title,
            defaultColor: bg.color,
          })),
          hasTables: resolvedStyleMeta.hasTables || /\btable\.new\b/.test(effectivePineCode),
          isStrategy: resolvedStyleMeta.isStrategy,
        };
      }
      return {
        plotSlots: (pineMeta?.plotTitles ?? []).map((title, idx) => ({
          key: `plot_${idx}`,
          label: title || `Plot ${idx + 1}`,
          defaultColor: '#2962FF',
          defaultWidth: 1,
          defaultStyle: 'solid' as const,
          defaultPlotType: 'line' as IndicatorPlotStyleType,
        })),
        shapeSlots: [],
        fillSlots: [],
        bgColorSlots: [],
        hasTables: /\btable\.new\b/.test(effectivePineCode),
        isStrategy: Boolean(pineMeta?.isStrategy),
      };
    }
    return {
      plotSlots: getBuiltinPlotSlots({
        ...indicator,
        params,
        source,
        offset,
        smoothing,
      }),
      shapeSlots: [],
      fillSlots: [],
      bgColorSlots: [],
      hasTables: false,
      isStrategy: indicator.type.startsWith('STRAT_'),
    };
  }, [indicator, paneSymbol, paneInterval, isPine, isStyleTab, effectivePineCode, resolvedStyleMeta, pineMeta?.isStrategy, pineMeta?.plotTitles, params, source, offset, smoothing]);
  const styleSlots = styleModel.plotSlots;

  if (!editingIndicator || !pane || !indicator) return null;

  const meta = indicator.type !== 'PINE' ? INDICATOR_CATALOG.find((m) => m.type === indicator.type) : undefined;
  const title =
    indicator.type === 'PINE'
      ? indicator.pineName || pineMeta?.title || 'Pine Script'
      : meta?.name ?? pineMeta?.title ?? indicator.type;

  const updatePlotStyle = (key: string, patch: Partial<IndicatorPlotStyleConfig>) => {
    setPlotStyles((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? {}), ...patch },
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const commonPatch = {
      plotStyles,
      graphicObjects,
      precision,
      showPriceScaleLabels,
      showStatusLineValues,
      showStatusLineInputs,
      visibility,
    };
    if (isPine) {
      const clampedPineInputs: Record<string, number | boolean | string> = { ...pineInputs };
      if (pineMeta) {
        for (const inp of pineMeta.inputs) {
          if (inp.type === 'int' || inp.type === 'float') {
            const draftRaw = pineNumDrafts[inp.id];
            const parsed = draftRaw !== undefined && draftRaw.trim() !== '' ? Number(draftRaw) : Number(clampedPineInputs[inp.id]);
            let num = Number.isFinite(parsed) ? parsed : Number(inp.defaultValue);
            if (inp.minval !== undefined && num < inp.minval) num = inp.minval;
            if (inp.maxval !== undefined && num > inp.maxval) num = inp.maxval;
            clampedPineInputs[inp.id] = inp.type === 'int' ? Math.round(num) : num;
          }
        }
      }
      updateIndicator(pane.id, indicator.id, {
        ...commonPatch,
        pineInputs: clampedPineInputs,
      });
    } else {
      const mainStyle = plotStyles.main;
      updateIndicator(pane.id, indicator.id, {
        ...commonPatch,
        params,
        source,
        offset,
        smoothing,
        color: mainStyle?.color ?? indicator.color,
        lineWidth: mainStyle?.lineWidth ?? indicator.lineWidth,
        lineStyle: mainStyle?.lineStyle ?? indicator.lineStyle,
      });
    }
    setEditingIndicator(null);
  };

  // Group Pine inputs by `group` preserving declaration order
  const groupedPineInputs = (() => {
    if (!pineMeta) return [];
    const groups: { name: string; items: typeof pineMeta.inputs }[] = [];
    for (const inp of pineMeta.inputs) {
      const g = inp.group ?? '';
      let found = groups.find((x) => x.name === g);
      if (!found) {
        found = { name: g, items: [] };
        groups.push(found);
      }
      found.items.push(inp);
    }
    return groups;
  })();

  const inputCls =
    'h-[32px] rounded-md px-2.5 text-[13px] outline-none transition-colors focus:border-[var(--tv-accent)]';
  const inputBoxStyle: React.CSSProperties = {
    backgroundColor: 'var(--tv-bg-canvas)',
    color: 'var(--tv-text-bright)',
    border: '1px solid var(--tv-border-strong)',
  };

  const renderPineInputRow = (inp: NonNullable<typeof pineMeta>['inputs'][number]) => {
    const val = pineInputs[inp.id] ?? inp.defaultValue;
    const labelNode = (
      <span className="flex items-center gap-1.5 text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
        <span>{inp.title}</span>
        {inp.tooltip && (
          <span title={inp.tooltip} className="inline-flex cursor-help" style={{ color: 'var(--tv-text-secondary)' }}>
            <Info size={14} />
          </span>
        )}
      </span>
    );

    if (inp.type === 'bool') {
      return (
        <label key={inp.id} className="flex cursor-pointer items-center justify-between gap-4 py-0.5">
          {labelNode}
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.checked }))}
            className="h-4 w-4 accent-[var(--tv-text-bright)]"
          />
        </label>
      );
    }
    if (inp.type === 'source') {
      return (
        <div key={inp.id} className="flex items-center justify-between gap-4">
          {labelNode}
          <select
            value={String(val)}
            onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
            className={`${inputCls} w-[138px]`}
            style={inputBoxStyle}
          >
            {SOURCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }
    if (inp.type === 'color') {
      return (
        <div key={inp.id} className="flex items-center justify-between gap-4">
          {labelNode}
          <input
            type="color"
            value={typeof val === 'string' && val.startsWith('#') ? val.slice(0, 7) : '#2962FF'}
            onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
            className="h-[30px] w-[64px] cursor-pointer rounded border-0 bg-transparent"
          />
        </div>
      );
    }
    if (inp.type === 'string') {
      return (
        <div key={inp.id} className="flex items-center justify-between gap-4">
          {labelNode}
          {inp.options && inp.options.length > 0 ? (
            <select
              value={String(val)}
              onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
              className={`${inputCls} w-[160px]`}
              style={inputBoxStyle}
            >
              {inp.options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={String(val)}
              onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
              className={`${inputCls} w-[160px]`}
              style={inputBoxStyle}
            />
          )}
        </div>
      );
    }
    return (
      <div key={inp.id} className="flex items-center justify-between gap-4">
        {labelNode}
        <input
          type="number"
          step={inp.step ?? (inp.type === 'int' ? 1 : 'any')}
          min={inp.minval}
          max={inp.maxval}
          value={pineNumDrafts[inp.id] ?? String(val)}
          onChange={(e) => {
            const raw = e.target.value;
            setPineNumDrafts((prev) => ({ ...prev, [inp.id]: raw }));
            if (raw.trim() !== '') {
              const parsed = Number(raw);
              if (Number.isFinite(parsed)) {
                setPineInputs((prev) => ({
                  ...prev,
                  [inp.id]: inp.type === 'int' ? Math.round(parsed) : parsed,
                }));
              }
            }
          }}
          onBlur={() => {
            setPineNumDrafts((prev) => {
              if (!(inp.id in prev)) return prev;
              const next = { ...prev };
              delete next[inp.id];
              return next;
            });
          }}
          className={`${inputCls} w-[138px] tabular-nums`}
          style={inputBoxStyle}
        />
      </div>
    );
  };

  const renderPineInlineControl = (inp: NonNullable<typeof pineMeta>['inputs'][number]) => {
    const val = pineInputs[inp.id] ?? inp.defaultValue;
    const hasTitle = Boolean(inp.title && inp.title.trim());

    if (inp.type === 'bool') {
      return (
        <label
          key={inp.id}
          className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap py-0.5"
          title={inp.tooltip}
        >
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.checked }))}
            className="h-4 w-4 accent-[var(--tv-text-bright)]"
          />
          {hasTitle && (
            <span className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
              {inp.title}
            </span>
          )}
        </label>
      );
    }
    if (inp.type === 'color') {
      return (
        <div key={inp.id} className="flex items-center gap-1.5" title={inp.tooltip}>
          {hasTitle && (
            <span className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
              {inp.title}
            </span>
          )}
          <input
            type="color"
            value={typeof val === 'string' && val.startsWith('#') ? val.slice(0, 7) : '#2962FF'}
            onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
            className="h-[30px] w-[40px] cursor-pointer rounded border-0 bg-transparent"
          />
        </div>
      );
    }
    if (inp.type === 'string') {
      return (
        <div key={inp.id} className="flex min-w-0 flex-1 items-center gap-1.5" title={inp.tooltip}>
          {hasTitle && (
            <span className="whitespace-nowrap text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
              {inp.title}
            </span>
          )}
          {inp.options && inp.options.length > 0 ? (
            <select
              value={String(val)}
              onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
              className={`${inputCls} min-w-[96px] flex-1`}
              style={inputBoxStyle}
            >
              {inp.options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={String(val)}
              onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
              className={`${inputCls} min-w-[116px] flex-1`}
              style={inputBoxStyle}
            />
          )}
        </div>
      );
    }
    if (inp.type === 'source') {
      return (
        <div key={inp.id} className="flex items-center gap-1.5" title={inp.tooltip}>
          {hasTitle && (
            <span className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
              {inp.title}
            </span>
          )}
          <select
            value={String(val)}
            onChange={(e) => setPineInputs((prev) => ({ ...prev, [inp.id]: e.target.value }))}
            className={`${inputCls} w-[104px]`}
            style={inputBoxStyle}
          >
            {SOURCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }
    return (
      <div key={inp.id} className="flex items-center gap-1.5" title={inp.tooltip}>
        {hasTitle && (
          <span className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
            {inp.title}
          </span>
        )}
        <input
          type="number"
          step={inp.step ?? (inp.type === 'int' ? 1 : 'any')}
          min={inp.minval}
          max={inp.maxval}
          value={pineNumDrafts[inp.id] ?? String(val)}
          onChange={(e) => {
            const raw = e.target.value;
            setPineNumDrafts((prev) => ({ ...prev, [inp.id]: raw }));
            if (raw.trim() !== '') {
              const parsed = Number(raw);
              if (Number.isFinite(parsed)) {
                setPineInputs((prev) => ({
                  ...prev,
                  [inp.id]: inp.type === 'int' ? Math.round(parsed) : parsed,
                }));
              }
            }
          }}
          onBlur={() => {
            setPineNumDrafts((prev) => {
              if (!(inp.id in prev)) return prev;
              const next = { ...prev };
              delete next[inp.id];
              return next;
            });
          }}
          className={`${inputCls} w-[88px] tabular-nums`}
          style={inputBoxStyle}
        />
      </div>
    );
  };

  const renderPineGroupItems = (items: NonNullable<typeof pineMeta>['inputs']) => {
    const rows: NonNullable<typeof pineMeta>['inputs'][] = [];
    for (const inp of items) {
      const prevRow = rows[rows.length - 1];
      if (inp.inline && prevRow && prevRow[0]?.inline === inp.inline) {
        prevRow.push(inp);
      } else {
        rows.push([inp]);
      }
    }
    return rows.map((row, ri) => {
      if (row.length === 1) {
        return renderPineInputRow(row[0]);
      }
      return (
        <div
          key={`inline-${row[0].inline ?? row[0].id}-${ri}`}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          {row.map(renderPineInlineControl)}
        </div>
      );
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setEditingIndicator(null)}
    >
      <form
        ref={modalRef}
        noValidate
        onSubmit={handleSave}
        className="tv-modal-enter flex max-h-[84vh] w-[94vw] max-w-[410px] flex-col overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          setOpenColorKey(null);
          setOpenTypeKey(null);
          setDefaultsMenuOpen(false);
        }}
        data-testid="indicator-settings-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <span
            className="truncate pr-3 text-[18px] font-semibold"
            style={{ color: 'var(--tv-text-bright)' }}
          >
            {title}
          </span>
          <button
            type="button"
            className="tv-btn h-8 w-8 rounded-full"
            onClick={() => setEditingIndicator(null)}
          >
            <X size={20} />
          </button>
        </div>

        {/* TradingView Tabs: Inputs | Style | Visibility */}
        <div
          className="flex shrink-0 items-center gap-6 px-5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          {(
            [
              { id: 'inputs', label: 'Inputs' },
              { id: 'style', label: 'Style' },
              { id: 'visibility', label: 'Visibility' },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className="relative py-2.5 text-[14px] font-semibold transition-colors"
                style={{
                  color: active ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                }}
                data-testid={`settings-tab-${t.id}`}
              >
                {t.label}
                {active && (
                  <span
                    className="absolute bottom-[-1px] left-0 right-0 h-[3px] rounded-t"
                    style={{ backgroundColor: 'var(--tv-text-bright)' }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {/* TAB 1: INPUTS */}
          {activeTab === 'inputs' && (
            <div className="flex flex-col gap-3">
              {isPine ? (
                groupedPineInputs.length > 0 ? (
                  groupedPineInputs.map((g, gi) => (
                    <div key={`${g.name}-${gi}`} className="flex flex-col gap-2.5">
                      {g.name && (
                        <div
                          className={`text-[10.5px] font-semibold uppercase tracking-wider ${gi > 0 ? 'mt-3' : ''}`}
                          style={{ color: 'var(--tv-text-muted)' }}
                        >
                          {g.name}
                        </div>
                      )}
                      {renderPineGroupItems(g.items)}
                    </div>
                  ))
                ) : (
                  <div className="py-6 text-center text-[13px]" style={{ color: 'var(--tv-text-muted)' }}>
                    This script has no configurable input.* parameters.
                  </div>
                )
              ) : (
                <>
                  {Object.entries(params).map(([key, val]) => (
                    <div key={key} className="flex items-center justify-between gap-4">
                      <label className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
                        {PARAM_LABELS[key] ?? key}
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={val}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setParams((prev) => ({
                            ...prev,
                            [key]: Number.isFinite(next) ? next : val,
                          }));
                        }}
                        className={`${inputCls} w-[138px] tabular-nums`}
                        style={inputBoxStyle}
                      />
                    </div>
                  ))}

                  {supportsIndicatorSource(indicator.type) && (
                    <div className="flex items-center justify-between gap-4">
                      <label className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
                        Source
                      </label>
                      <select
                        value={source}
                        onChange={(e) => setSource(e.target.value as IndicatorSource)}
                        className={`${inputCls} w-[138px]`}
                        style={inputBoxStyle}
                      >
                        {SOURCE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {indicator.type !== 'VOLUME' &&
                    indicator.type !== 'VOL_24H' &&
                    indicator.type !== 'VRVP' &&
                    !indicator.type.startsWith('PAT_') && (
                      <div className="flex items-center justify-between gap-4">
                        <label className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
                          Offset
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={offset}
                          onChange={(e) => setOffset(Math.round(Number(e.target.value) || 0))}
                          className={`${inputCls} w-[138px] tabular-nums`}
                          style={inputBoxStyle}
                        />
                      </div>
                    )}

                  {supportsIndicatorSmoothing(indicator.type) && (
                    <div className="mt-2 flex flex-col gap-3 border-t pt-3" style={{ borderColor: 'var(--tv-border)' }}>
                      <div
                        className="text-[10.5px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--tv-text-muted)' }}
                      >
                        Smoothing
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <label className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
                          Type
                        </label>
                        <select
                          value={smoothing.type}
                          onChange={(e) =>
                            setSmoothing((prev) => ({
                              ...prev,
                              type: e.target.value as IndicatorSmoothingConfig['type'],
                            }))
                          }
                          className={`${inputCls} w-[160px]`}
                          style={inputBoxStyle}
                        >
                          {SMOOTHING_TYPES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <label
                          className="text-[13px]"
                          style={{
                            color:
                              smoothing.type === 'None'
                                ? 'var(--tv-text-muted)'
                                : 'var(--tv-text-primary)',
                          }}
                        >
                          Length
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          disabled={smoothing.type === 'None'}
                          value={smoothing.length}
                          onChange={(e) =>
                            setSmoothing((prev) => ({
                              ...prev,
                              length: Math.max(1, Math.round(Number(e.target.value) || 1)),
                            }))
                          }
                          className={`${inputCls} w-[138px] tabular-nums disabled:opacity-40`}
                          style={inputBoxStyle}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <label
                          className="text-[13px]"
                          style={{
                            color:
                              smoothing.type !== 'SMA + Bollinger Bands'
                                ? 'var(--tv-text-muted)'
                                : 'var(--tv-text-primary)',
                          }}
                        >
                          BB StdDev
                        </label>
                        <input
                          type="number"
                          min="0.1"
                          max="50"
                          step="0.1"
                          disabled={smoothing.type !== 'SMA + Bollinger Bands'}
                          value={smoothing.bbMult}
                          onChange={(e) =>
                            setSmoothing((prev) => ({
                              ...prev,
                              bbMult: Math.max(0.1, Number(e.target.value) || 2),
                            }))
                          }
                          className={`${inputCls} w-[138px] tabular-nums disabled:opacity-40`}
                          style={inputBoxStyle}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 2: STYLE */}
          {activeTab === 'style' && (
            <div className="flex flex-col gap-3">
              {styleSlots.map((slot) => {
                const cfg = plotStyles[slot.key] ?? {};
                const vis = cfg.visible !== false;
                const col = cfg.color ?? slot.defaultColor;
                const opa = cfg.opacity ?? 100;
                const lw = cfg.lineWidth ?? slot.defaultWidth ?? 1;
                const ls = cfg.lineStyle ?? slot.defaultStyle ?? 'solid';
                const pType = cfg.plotType ?? slot.defaultPlotType ?? 'line';
                const previewColor = applyHexOpacity(col, opa);
                const curTypeMeta =
                  PLOT_STYLE_OPTIONS.find((o) => o.value === pType) ?? PLOT_STYLE_OPTIONS[0];

                return (
                  <div
                    key={slot.key}
                    className="relative flex items-center justify-between gap-2"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={vis}
                        onChange={(e) =>
                          updatePlotStyle(slot.key, { visible: e.target.checked })
                        }
                        className="h-4 w-4 shrink-0 accent-[var(--tv-text-bright)]"
                      />
                      <span
                        className="truncate text-[13px]"
                        style={{ color: 'var(--tv-text-primary)' }}
                      >
                        {slot.label}
                      </span>
                    </label>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {/* Color + Line width/style button */}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setOpenTypeKey(null);
                          setOpenColorKey(openColorKey === slot.key ? null : slot.key);
                        }}
                        className="flex h-[32px] items-center gap-2 rounded-md px-2 transition-colors hover:bg-[var(--tv-bg-hover)]"
                        style={{ border: '1px solid var(--tv-border-strong)' }}
                        title="Color, thickness & line style"
                      >
                        <span
                          className="h-[18px] w-[22px] rounded-[3px]"
                          style={{ backgroundColor: previewColor }}
                        />
                        <span
                          className="inline-block w-[28px]"
                          style={{
                            borderTopWidth: `${lw}px`,
                            borderTopStyle: ls,
                            borderTopColor: previewColor,
                          }}
                        />
                      </button>

                      {/* Plot type button */}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setOpenColorKey(null);
                          setOpenTypeKey(openTypeKey === slot.key ? null : slot.key);
                        }}
                        className="flex h-[32px] w-[34px] items-center justify-center rounded-md text-[15px] transition-colors hover:bg-[var(--tv-bg-hover)]"
                        style={{
                          border: '1px solid var(--tv-border-strong)',
                          color: 'var(--tv-text-primary)',
                        }}
                        title={`Plot style: ${curTypeMeta.label}`}
                      >
                        {curTypeMeta.symbol}
                      </button>
                    </div>

                    {/* Color + Thickness + Line Style Popover */}
                    {openColorKey === slot.key && (
                      <div
                        className="absolute right-0 top-[36px] z-50 flex flex-col gap-2"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <div
                          className="rounded-lg p-2"
                          style={{
                            backgroundColor: 'var(--tv-bg-elevated)',
                            border: '1px solid var(--tv-border-strong)',
                            boxShadow: 'var(--tv-shadow)',
                          }}
                        >
                          <TvColorPicker
                            color={col.startsWith('#') ? col : '#2962FF'}
                            opacity={opa}
                            onChangeColor={(hex) => updatePlotStyle(slot.key, { color: hex })}
                            onChangeOpacity={(o) => updatePlotStyle(slot.key, { opacity: o })}
                          />
                          <div
                            className="mt-2 flex items-center justify-between gap-2 border-t pt-2"
                            style={{ borderColor: 'var(--tv-border)' }}
                          >
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4].map((w) => (
                                <button
                                  key={w}
                                  type="button"
                                  onClick={() => updatePlotStyle(slot.key, { lineWidth: w })}
                                  className="flex h-7 w-8 items-center justify-center rounded"
                                  style={{
                                    backgroundColor:
                                      lw === w ? 'var(--tv-bg-active)' : 'transparent',
                                    border:
                                      lw === w
                                        ? '1px solid var(--tv-accent)'
                                        : '1px solid var(--tv-border)',
                                  }}
                                  title={`${w}px`}
                                >
                                  <span
                                    className="block w-4 rounded"
                                    style={{
                                      height: `${w}px`,
                                      backgroundColor: 'var(--tv-text-bright)',
                                    }}
                                  />
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              {(['solid', 'dashed', 'dotted'] as const).map((styleOpt) => (
                                <button
                                  key={styleOpt}
                                  type="button"
                                  onClick={() => updatePlotStyle(slot.key, { lineStyle: styleOpt })}
                                  className="flex h-7 w-8 items-center justify-center rounded"
                                  style={{
                                    backgroundColor:
                                      ls === styleOpt ? 'var(--tv-bg-active)' : 'transparent',
                                    border:
                                      ls === styleOpt
                                        ? '1px solid var(--tv-accent)'
                                        : '1px solid var(--tv-border)',
                                  }}
                                  title={styleOpt}
                                >
                                  <span
                                    className="block w-5"
                                    style={{
                                      borderTopWidth: '2px',
                                      borderTopStyle: styleOpt,
                                      borderTopColor: 'var(--tv-text-bright)',
                                    }}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Plot Type Popover */}
                    {openTypeKey === slot.key && (
                      <div
                        className="absolute right-0 top-[36px] z-50 w-[148px] rounded-lg py-1"
                        style={{
                          backgroundColor: 'var(--tv-bg-elevated)',
                          border: '1px solid var(--tv-border-strong)',
                          boxShadow: 'var(--tv-shadow)',
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        {PLOT_STYLE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              updatePlotStyle(slot.key, { plotType: opt.value });
                              setOpenTypeKey(null);
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] hover:bg-[var(--tv-bg-hover)]"
                            style={{
                              color:
                                pType === opt.value
                                  ? 'var(--tv-accent)'
                                  : 'var(--tv-text-primary)',
                            }}
                          >
                            <span className="w-5 text-center text-[14px]">{opt.symbol}</span>
                            <span>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Pine Shapes (plotshape / plotchar) */}
              {styleModel.shapeSlots.map((slot) => {
                const cfg = plotStyles[slot.key] ?? {};
                const vis = cfg.visible !== false;
                const parsed = parseColorAndOpacity(slot.defaultColor);
                const col = cfg.color ?? parsed.hex;
                const opa = cfg.opacity ?? parsed.opacity;
                const loc = cfg.location ?? slot.defaultLocation;
                const previewColor = applyHexOpacity(col, opa);

                return (
                  <div
                    key={slot.key}
                    className="relative flex items-center justify-between gap-2"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={vis}
                        onChange={(e) =>
                          updatePlotStyle(slot.key, { visible: e.target.checked })
                        }
                        className="h-4 w-4 shrink-0 accent-[var(--tv-text-bright)]"
                      />
                      <span
                        className="truncate text-[13px]"
                        style={{ color: 'var(--tv-text-primary)' }}
                      >
                        {slot.label}
                      </span>
                    </label>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setOpenTypeKey(null);
                          setOpenColorKey(openColorKey === slot.key ? null : slot.key);
                        }}
                        className="flex h-[32px] w-[36px] items-center justify-center rounded-md transition-colors hover:bg-[var(--tv-bg-hover)]"
                        style={{ border: '1px solid var(--tv-border-strong)' }}
                        title="Color & opacity"
                      >
                        <span
                          className="h-[18px] w-[22px] rounded-[3px]"
                          style={{ backgroundColor: previewColor }}
                        />
                      </button>

                      <span
                        className="flex h-[32px] w-[32px] items-center justify-center rounded-md text-[14px]"
                        style={{
                          border: '1px solid var(--tv-border-strong)',
                          color: 'var(--tv-text-primary)',
                        }}
                        title={slot.style}
                      >
                        {getShapeGlyph(slot.style)}
                      </span>

                      <select
                        value={loc}
                        onChange={(e) =>
                          updatePlotStyle(slot.key, {
                            location: e.target.value as IndicatorPlotStyleConfig['location'],
                          })
                        }
                        className="h-[32px] w-[96px] rounded-md px-1.5 text-[12px] outline-none"
                        style={inputBoxStyle}
                      >
                        {SHAPE_LOCATION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {openColorKey === slot.key && (
                      <div
                        className="absolute right-0 top-[36px] z-50 flex flex-col gap-2"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <div
                          className="rounded-lg p-2"
                          style={{
                            backgroundColor: 'var(--tv-bg-elevated)',
                            border: '1px solid var(--tv-border-strong)',
                            boxShadow: 'var(--tv-shadow)',
                          }}
                        >
                          <TvColorPicker
                            color={col}
                            opacity={opa}
                            onChangeColor={(hex) => updatePlotStyle(slot.key, { color: hex })}
                            onChangeOpacity={(o) => updatePlotStyle(slot.key, { opacity: o })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Pine Fills */}
              {styleModel.fillSlots.map((slot) => {
                const cfg = plotStyles[slot.key] ?? {};
                const vis = cfg.visible !== false;
                const parsed = parseColorAndOpacity(slot.defaultColor);
                const col = cfg.color ?? parsed.hex;
                const opa = cfg.opacity ?? parsed.opacity;
                const previewColor = applyHexOpacity(col, opa);

                return (
                  <div
                    key={slot.key}
                    className="relative flex items-center justify-between gap-2"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={vis}
                        onChange={(e) =>
                          updatePlotStyle(slot.key, { visible: e.target.checked })
                        }
                        className="h-4 w-4 shrink-0 accent-[var(--tv-text-bright)]"
                      />
                      <span
                        className="truncate text-[13px]"
                        style={{ color: 'var(--tv-text-primary)' }}
                      >
                        {slot.label}
                      </span>
                    </label>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setOpenTypeKey(null);
                          setOpenColorKey(openColorKey === slot.key ? null : slot.key);
                        }}
                        className="flex h-[32px] w-[36px] items-center justify-center rounded-md transition-colors hover:bg-[var(--tv-bg-hover)]"
                        style={{ border: '1px solid var(--tv-border-strong)' }}
                        title="Fill color & opacity"
                      >
                        <span
                          className="relative h-[18px] w-[22px] overflow-hidden rounded-[3px]"
                          style={{
                            backgroundImage:
                              'linear-gradient(45deg, #4b5563 25%, transparent 25%), linear-gradient(-45deg, #4b5563 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #4b5563 75%), linear-gradient(-45deg, transparent 75%, #4b5563 75%)',
                            backgroundSize: '8px 8px',
                            backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                          }}
                        >
                          <span
                            className="absolute inset-0"
                            style={{ backgroundColor: previewColor }}
                          />
                        </span>
                      </button>
                    </div>

                    {openColorKey === slot.key && (
                      <div
                        className="absolute right-0 top-[36px] z-50 flex flex-col gap-2"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <div
                          className="rounded-lg p-2"
                          style={{
                            backgroundColor: 'var(--tv-bg-elevated)',
                            border: '1px solid var(--tv-border-strong)',
                            boxShadow: 'var(--tv-shadow)',
                          }}
                        >
                          <TvColorPicker
                            color={col}
                            opacity={opa}
                            onChangeColor={(hex) => updatePlotStyle(slot.key, { color: hex })}
                            onChangeOpacity={(o) => updatePlotStyle(slot.key, { opacity: o })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Pine Background Colors (bgcolor) */}
              {styleModel.bgColorSlots.map((slot) => {
                const cfg = plotStyles[slot.key] ?? {};
                const vis = cfg.visible !== false;
                const parsed = parseColorAndOpacity(slot.defaultColor);
                const col = cfg.color ?? parsed.hex;
                const opa = cfg.opacity ?? parsed.opacity;
                const previewColor = applyHexOpacity(col, opa);

                return (
                  <div
                    key={slot.key}
                    className="relative flex items-center justify-between gap-2"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={vis}
                        onChange={(e) =>
                          updatePlotStyle(slot.key, { visible: e.target.checked })
                        }
                        className="h-4 w-4 shrink-0 accent-[var(--tv-text-bright)]"
                      />
                      <span
                        className="truncate text-[13px]"
                        style={{ color: 'var(--tv-text-primary)' }}
                      >
                        {slot.label}
                      </span>
                    </label>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setOpenTypeKey(null);
                          setOpenColorKey(openColorKey === slot.key ? null : slot.key);
                        }}
                        className="flex h-[32px] w-[36px] items-center justify-center rounded-md transition-colors hover:bg-[var(--tv-bg-hover)]"
                        style={{ border: '1px solid var(--tv-border-strong)' }}
                        title="Background color & opacity"
                      >
                        <span
                          className="relative h-[18px] w-[22px] overflow-hidden rounded-[3px]"
                          style={{
                            backgroundImage:
                              'linear-gradient(45deg, #4b5563 25%, transparent 25%), linear-gradient(-45deg, #4b5563 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #4b5563 75%), linear-gradient(-45deg, transparent 75%, #4b5563 75%)',
                            backgroundSize: '8px 8px',
                            backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                          }}
                        >
                          <span
                            className="absolute inset-0"
                            style={{ backgroundColor: previewColor }}
                          />
                        </span>
                      </button>
                    </div>

                    {openColorKey === slot.key && (
                      <div
                        className="absolute right-0 top-[36px] z-50 flex flex-col gap-2"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <div
                          className="rounded-lg p-2"
                          style={{
                            backgroundColor: 'var(--tv-bg-elevated)',
                            border: '1px solid var(--tv-border-strong)',
                            boxShadow: 'var(--tv-shadow)',
                          }}
                        >
                          <TvColorPicker
                            color={col}
                            opacity={opa}
                            onChangeColor={(hex) =>
                              updatePlotStyle(slot.key, { color: hex, opacity: opa })
                            }
                            onChangeOpacity={(o) => updatePlotStyle(slot.key, { opacity: o })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* GRAPHIC OBJECTS */}
              {(styleModel.hasTables || styleModel.isStrategy) && (
                <div className="mt-2 border-t pt-3" style={{ borderColor: 'var(--tv-border)' }}>
                  <div
                    className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--tv-text-muted)' }}
                  >
                    Graphic Objects
                  </div>
                  <div className="flex flex-col gap-2.5">
                    {styleModel.hasTables && (
                      <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                        <input
                          type="checkbox"
                          checked={graphicObjects.tables !== false}
                          onChange={(e) =>
                            setGraphicObjects((prev) => ({ ...prev, tables: e.target.checked }))
                          }
                          className="h-4 w-4 accent-[var(--tv-text-bright)]"
                          data-testid="graphic-obj-tables"
                        />
                        <span style={{ color: 'var(--tv-text-primary)' }}>Tables</span>
                      </label>
                    )}
                    {styleModel.isStrategy && (
                      <>
                        <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                          <input
                            type="checkbox"
                            checked={graphicObjects.tradesOnChart !== false}
                            onChange={(e) =>
                              setGraphicObjects((prev) => ({
                                ...prev,
                                tradesOnChart: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-[var(--tv-text-bright)]"
                            data-testid="graphic-obj-trades"
                          />
                          <span style={{ color: 'var(--tv-text-primary)' }}>Trades on chart</span>
                        </label>
                        <label
                          className={`flex items-center gap-2.5 text-[13px] ${
                            graphicObjects.tradesOnChart === false
                              ? 'cursor-not-allowed opacity-45'
                              : 'cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={graphicObjects.tradesOnChart === false}
                            checked={graphicObjects.signalLabels !== false}
                            onChange={(e) =>
                              setGraphicObjects((prev) => ({
                                ...prev,
                                signalLabels: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-[var(--tv-text-bright)]"
                            data-testid="graphic-obj-labels"
                          />
                          <span style={{ color: 'var(--tv-text-primary)' }}>Signal labels</span>
                        </label>
                        {isPine && (
                          <label
                            className={`flex items-center gap-2.5 text-[13px] ${
                              graphicObjects.tradesOnChart === false
                                ? 'cursor-not-allowed opacity-45'
                                : 'cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={graphicObjects.tradesOnChart === false}
                              checked={graphicObjects.quantity === true}
                              onChange={(e) =>
                                setGraphicObjects((prev) => ({
                                  ...prev,
                                  quantity: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 accent-[var(--tv-text-bright)]"
                              data-testid="graphic-obj-quantity"
                            />
                            <span style={{ color: 'var(--tv-text-primary)' }}>Quantity</span>
                          </label>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* OUTPUT VALUES */}
              <div className="mt-2 border-t pt-3" style={{ borderColor: 'var(--tv-border)' }}>
                <div
                  className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  Output Values
                </div>
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <label className="text-[13px]" style={{ color: 'var(--tv-text-primary)' }}>
                      Precision
                    </label>
                    <select
                      value={String(precision)}
                      onChange={(e) =>
                        setPrecision(
                          e.target.value === 'default' ? 'default' : Number(e.target.value)
                        )
                      }
                      className={`${inputCls} w-[130px]`}
                      style={inputBoxStyle}
                    >
                      <option value="default">Default</option>
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={String(n)}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                    <input
                      type="checkbox"
                      checked={showPriceScaleLabels}
                      onChange={(e) => setShowPriceScaleLabels(e.target.checked)}
                      className="h-4 w-4 accent-[var(--tv-text-bright)]"
                    />
                    <span style={{ color: 'var(--tv-text-primary)' }}>Labels on price scale</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                    <input
                      type="checkbox"
                      checked={showStatusLineValues}
                      onChange={(e) => setShowStatusLineValues(e.target.checked)}
                      className="h-4 w-4 accent-[var(--tv-text-bright)]"
                    />
                    <span style={{ color: 'var(--tv-text-primary)' }}>Values in status line</span>
                  </label>
                </div>
              </div>

              {/* INPUT VALUES */}
              <div className="mt-2 border-t pt-3" style={{ borderColor: 'var(--tv-border)' }}>
                <div
                  className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  Input Values
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={showStatusLineInputs}
                    onChange={(e) => setShowStatusLineInputs(e.target.checked)}
                    className="h-4 w-4 accent-[var(--tv-text-bright)]"
                  />
                  <span style={{ color: 'var(--tv-text-primary)' }}>Inputs in status line</span>
                </label>
              </div>
            </div>
          )}

          {/* TAB 3: VISIBILITY */}
          {activeTab === 'visibility' && (
            <div className="flex flex-col gap-3">
              {VIS_ROWS.map((row) => {
                const cfg = visibility[row.key];
                const leftPct = ((cfg.min - row.minBound) / Math.max(1, row.maxBound - row.minBound)) * 100;
                const widthPct = ((cfg.max - cfg.min) / Math.max(1, row.maxBound - row.minBound)) * 100;
                return (
                  <div key={row.key} className="flex items-center gap-2.5 text-[13px]">
                    <label className="flex w-[92px] shrink-0 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={cfg.enabled}
                        onChange={(e) =>
                          setVisibility((prev) => ({
                            ...prev,
                            [row.key]: { ...prev[row.key], enabled: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 accent-[var(--tv-text-bright)]"
                      />
                      <span
                        style={{
                          color: cfg.enabled
                            ? 'var(--tv-text-primary)'
                            : 'var(--tv-text-muted)',
                        }}
                      >
                        {row.label}
                      </span>
                    </label>
                    <input
                      type="number"
                      min={row.minBound}
                      max={cfg.max}
                      disabled={!cfg.enabled}
                      value={cfg.min}
                      onChange={(e) => {
                        const v = Math.max(
                          row.minBound,
                          Math.min(cfg.max, Math.round(Number(e.target.value) || row.minBound))
                        );
                        setVisibility((prev) => ({
                          ...prev,
                          [row.key]: { ...prev[row.key], min: v },
                        }));
                      }}
                      className={`${inputCls} w-[56px] text-center tabular-nums disabled:opacity-40`}
                      style={inputBoxStyle}
                    />
                    <div className="relative h-2 flex-1 rounded-full" style={{ backgroundColor: 'var(--tv-bg-hover)' }}>
                      <div
                        className="absolute top-0 h-2 rounded-full"
                        style={{
                          left: `${Math.max(0, leftPct)}%`,
                          width: `${Math.max(4, Math.min(100 - leftPct, widthPct))}%`,
                          backgroundColor: cfg.enabled
                            ? 'var(--tv-text-bright)'
                            : 'var(--tv-text-muted)',
                          opacity: cfg.enabled ? 0.9 : 0.35,
                        }}
                      />
                    </div>
                    <input
                      type="number"
                      min={cfg.min}
                      max={row.maxBound}
                      disabled={!cfg.enabled}
                      value={cfg.max}
                      onChange={(e) => {
                        const v = Math.min(
                          row.maxBound,
                          Math.max(cfg.min, Math.round(Number(e.target.value) || row.maxBound))
                        );
                        setVisibility((prev) => ({
                          ...prev,
                          [row.key]: { ...prev[row.key], max: v },
                        }));
                      }}
                      className={`${inputCls} w-[56px] text-center tabular-nums disabled:opacity-40`}
                      style={inputBoxStyle}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between px-5 py-3.5"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setDefaultsMenuOpen((o) => !o)}
              className="flex h-[34px] items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-primary)',
              }}
            >
              <span>Defaults</span>
              <ChevronDown size={14} />
            </button>
            {defaultsMenuOpen && (
              <div
                className="absolute bottom-[40px] left-0 z-50 w-[160px] rounded-lg py-1"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border-strong)',
                  boxShadow: 'var(--tv-shadow)',
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    resetIndicatorSettings(pane.id, indicator.id);
                    setPineNumDrafts({});
                    setDefaultsMenuOpen(false);
                    setEditingIndicator(null);
                  }}
                  className="flex w-full items-center px-3 py-1.5 text-left text-[13px] hover:bg-[var(--tv-bg-hover)]"
                  style={{ color: 'var(--tv-text-primary)' }}
                >
                  Reset settings
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              className="h-[34px] rounded-lg px-4 text-[13px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{
                border: '1px solid var(--tv-border-strong)',
                color: 'var(--tv-text-bright)',
              }}
              onClick={() => setEditingIndicator(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-[34px] rounded-lg px-5 text-[13px] font-semibold transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--tv-text-bright)',
                color: 'var(--tv-bg-canvas)',
              }}
              data-testid="indicator-settings-ok-btn"
            >
              Ok
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export const IndicatorSettingsModal: React.FC = () => {
  const open = useTradeStore((s) => s.editingIndicator !== null);
  if (!open) return null;
  return <IndicatorSettingsModalInner />;
};
