import { DRAWING_TOOL_NAMES } from '../constants/drawingTools';
import type {
  AlertCondition,
  AlertTriggerFrequency,
  DrawingTool,
  Interval,
  PriceAlert,
} from '../types/trading';
import { formatPrice } from './indicators';

export interface AlertConditionMeta {
  value: AlertCondition;
  label: string;
  shortLabel: string;
  verb: string;
  symbol: string;
}

export interface AlertTriggerOption {
  value: AlertTriggerFrequency;
  label: string;
  shortLabel: string;
}

export const ALERT_TRIGGER_OPTIONS: AlertTriggerOption[] = [
  { value: 'once', label: 'Only once', shortLabel: 'Once' },
  { value: 'once_per_bar', label: 'Once Per Bar', shortLabel: 'Per bar' },
  { value: 'once_per_bar_close', label: 'Once Per Bar Close', shortLabel: 'Bar close' },
  { value: 'every_time', label: 'Every time', shortLabel: 'Every time' },
];

export const ALERT_CONDITION_OPTIONS: AlertConditionMeta[] = [
  {
    value: 'crossing',
    label: 'Crossing',
    shortLabel: 'Crossing',
    verb: 'crossed',
    symbol: '✕',
  },
  {
    value: 'crossing_up',
    label: 'Crossing Up',
    shortLabel: 'Crossing Up',
    verb: 'crossed above',
    symbol: '▲',
  },
  {
    value: 'crossing_down',
    label: 'Crossing Down',
    shortLabel: 'Crossing Down',
    verb: 'crossed below',
    symbol: '▼',
  },
  {
    value: 'greater_than',
    label: 'Greater Than',
    shortLabel: 'Greater Than',
    verb: 'is greater than',
    symbol: '>',
  },
  {
    value: 'less_than',
    label: 'Less Than',
    shortLabel: 'Less Than',
    verb: 'is less than',
    symbol: '<',
  },
];

export function getAlertConditionMeta(condition: AlertCondition): AlertConditionMeta {
  return (
    ALERT_CONDITION_OPTIONS.find((opt) => opt.value === condition) ?? ALERT_CONDITION_OPTIONS[1]
  );
}

export function formatAlertInterval(interval?: Interval): string {
  if (!interval) return '';
  if (interval === '1d') return '1D';
  if (interval === '3d') return '3D';
  if (interval === '1w') return '1W';
  return interval;
}

export function getDrawingToolAlertLabel(tool?: Exclude<DrawingTool, 'cursor'>): string {
  switch (tool) {
    case 'hray':
      return 'horizontal ray';
    case 'hline':
      return 'horizontal line';
    case 'trendline':
      return 'trend line';
    case 'ray':
      return 'ray';
    case 'extended':
      return 'extended line';
    case 'infoline':
      return 'info line';
    case 'trendangle':
      return 'trend angle';
    case 'crossline':
      return 'cross line';
    case 'vline':
      return 'vertical line';
    case 'rectangle':
      return 'rectangle';
    default:
      return (tool && DRAWING_TOOL_NAMES[tool]?.toLowerCase()) || 'line';
  }
}

export function getAlertConditionSummary(
  alert: Pick<
    PriceAlert,
    | 'symbol'
    | 'condition'
    | 'price'
    | 'sourceKind'
    | 'indicatorMode'
    | 'indicatorTitle'
    | 'plotLabel'
    | 'compareTarget'
    | 'comparePlotLabel'
    | 'alertConditionTitle'
    | 'sourceDrawingTool'
  >
): string {
  const meta = getAlertConditionMeta(alert.condition);
  if (alert.sourceKind === 'strategy' || alert.sourceKind === 'indicator') {
    const mode = alert.indicatorMode ?? 'plot_condition';
    if (mode === 'strategy_order_fills') return 'Order fills only';
    if (mode === 'strategy_all') return 'Order fills & alert() calls';
    if (mode === 'pine_alert_calls') return 'alert() function calls';
    if (mode === 'pine_alertcondition') {
      return alert.alertConditionTitle || 'Alert condition';
    }
    if (mode === 'pattern_signal') return 'Pattern detected';
    const lhs = alert.plotLabel || alert.indicatorTitle || 'Plot';
    const rhs =
      alert.compareTarget === 'price'
        ? alert.symbol
        : alert.compareTarget === 'plot'
        ? alert.comparePlotLabel || 'Plot'
        : formatPrice(alert.price);
    return `${lhs} ${meta.shortLabel} ${rhs}`;
  }
  if (alert.compareTarget === 'plot') {
    return `${alert.symbol} ${meta.shortLabel} ${alert.comparePlotLabel || alert.indicatorTitle || 'Plot'}`;
  }
  if (alert.sourceDrawingTool) {
    return `${meta.shortLabel} ${getDrawingToolAlertLabel(alert.sourceDrawingTool)}`;
  }
  return `${meta.shortLabel} ${formatPrice(alert.price)}`;
}

export function getAlertDisplayTitle(
  alert: Pick<
    PriceAlert,
    | 'symbol'
    | 'interval'
    | 'name'
    | 'condition'
    | 'price'
    | 'sourceDrawingTool'
    | 'sourceKind'
    | 'indicatorMode'
    | 'indicatorTitle'
    | 'plotLabel'
    | 'compareTarget'
    | 'comparePlotLabel'
    | 'alertConditionTitle'
  >
): string {
  const customName = alert.name?.trim();
  if (customName) return customName;
  const meta = getAlertConditionMeta(alert.condition);
  const tf = formatAlertInterval(alert.interval);
  const head = tf ? `${alert.symbol}, ${tf}` : alert.symbol;

  if (alert.sourceKind === 'strategy' || alert.sourceKind === 'indicator') {
    const srcTitle = alert.indicatorTitle || (alert.sourceKind === 'strategy' ? 'Strategy' : 'Indicator');
    const summary = getAlertConditionSummary(alert);
    if (alert.indicatorMode === 'plot_condition') {
      return `${srcTitle}: ${summary}`;
    }
    return `${srcTitle} (${summary})`;
  }
  if (alert.compareTarget === 'plot') {
    return `${head} ${meta.shortLabel} ${alert.comparePlotLabel || alert.indicatorTitle || 'Plot'}`;
  }
  if (alert.sourceDrawingTool) {
    return `${head} ${meta.shortLabel} ${getDrawingToolAlertLabel(alert.sourceDrawingTool)}`;
  }
  return `${head} ${meta.shortLabel} ${formatPrice(alert.price)}`;
}

export function isIndicatorOrStrategyAlert(
  alert: Pick<PriceAlert, 'sourceKind' | 'compareTarget'>
): boolean {
  return (
    alert.sourceKind === 'indicator' ||
    alert.sourceKind === 'strategy' ||
    alert.compareTarget === 'plot'
  );
}

export function buildDefaultAlertMessage(
  symbol: string,
  condition: AlertCondition,
  priceStr: string
): string {
  const meta = getAlertConditionMeta(condition);
  return `${symbol} ${meta.verb} ${priceStr}`;
}
