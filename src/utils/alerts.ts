import type { AlertCondition, DrawingTool, Interval, PriceAlert } from '../types/trading';
import { formatPrice } from './indicators';

export interface AlertConditionMeta {
  value: AlertCondition;
  label: string;
  shortLabel: string;
  verb: string;
  symbol: string;
}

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
      return 'line';
  }
}

export function getAlertDisplayTitle(
  alert: Pick<PriceAlert, 'symbol' | 'interval' | 'name' | 'condition' | 'price' | 'sourceDrawingTool'>
): string {
  const customName = alert.name?.trim();
  if (customName) return customName;
  const meta = getAlertConditionMeta(alert.condition);
  const tf = formatAlertInterval(alert.interval);
  const head = tf ? `${alert.symbol}, ${tf}` : alert.symbol;
  if (alert.sourceDrawingTool) {
    return `${head} ${meta.shortLabel} ${getDrawingToolAlertLabel(alert.sourceDrawingTool)}`;
  }
  return `${head} ${meta.shortLabel} ${formatPrice(alert.price)}`;
}

export function buildDefaultAlertMessage(
  symbol: string,
  condition: AlertCondition,
  priceStr: string
): string {
  const meta = getAlertConditionMeta(condition);
  return `${symbol} ${meta.verb} ${priceStr}`;
}
