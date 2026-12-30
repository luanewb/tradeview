import type {
  DrawingObject,
  DrawingTool,
  DrawingToolStyleDefaults,
  ElliottWaveDegree,
  FavoriteDrawingTool,
  FibLevelConfig,
} from '../types/trading';

export const FIB_TOOL_IDS: FavoriteDrawingTool[] = [
  'fibonacci',
  'fib_extension',
  'fib_channel',
  'fib_timezone',
  'fib_speed_fan',
  'fib_trend_time',
  'fib_circles',
  'fib_spiral',
  'fib_arcs',
  'fib_wedge',
  'pitchfan',
];

export const GANN_TOOL_IDS: FavoriteDrawingTool[] = [
  'gann_box',
  'gann_square_fixed',
  'gann_square',
  'gann_fan',
];

export const FIB_GANN_TOOL_IDS: FavoriteDrawingTool[] = [...FIB_TOOL_IDS, ...GANN_TOOL_IDS];

export const FORECASTING_TOOL_IDS: FavoriteDrawingTool[] = ['long_position', 'short_position'];

export const MEASURER_TOOL_IDS: FavoriteDrawingTool[] = ['price_range', 'date_range'];

export const VOLUME_TOOL_IDS: FavoriteDrawingTool[] = ['volume_profile'];

export const PROJECTION_GROUP_TOOL_IDS: FavoriteDrawingTool[] = [
  ...FORECASTING_TOOL_IDS,
  ...MEASURER_TOOL_IDS,
  ...VOLUME_TOOL_IDS,
];

export const BRUSH_TOOL_IDS: FavoriteDrawingTool[] = ['brush', 'highlighter'];

export const ARROW_TOOL_IDS: FavoriteDrawingTool[] = [
  'arrow_marker',
  'arrow',
  'arrow_mark_up',
  'arrow_mark_down',
];

export const SHAPE_TOOL_IDS: FavoriteDrawingTool[] = [
  'rectangle',
  'rotated_rectangle',
  'path',
  'circle',
  'ellipse',
  'polyline',
  'triangle',
  'arc',
  'curve',
  'double_curve',
];

export const GEOMETRIC_GROUP_TOOL_IDS: FavoriteDrawingTool[] = [
  ...BRUSH_TOOL_IDS,
  ...ARROW_TOOL_IDS,
  ...SHAPE_TOOL_IDS,
];

export const CHART_PATTERN_TOOL_IDS: FavoriteDrawingTool[] = [
  'xabcd_pattern',
  'cypher_pattern',
  'head_and_shoulders',
  'abcd_pattern',
  'triangle_pattern',
  'three_drives_pattern',
];

export const ELLIOTT_WAVE_TOOL_IDS: FavoriteDrawingTool[] = [
  'elliott_impulse',
  'elliott_correction',
  'elliott_triangle',
  'elliott_double_combo',
  'elliott_triple_combo',
];

export const CYCLE_TOOL_IDS: FavoriteDrawingTool[] = [
  'cyclic_lines',
  'time_cycles',
  'sine_line',
];

export const PATTERN_GROUP_TOOL_IDS: FavoriteDrawingTool[] = [
  ...CHART_PATTERN_TOOL_IDS,
  ...ELLIOTT_WAVE_TOOL_IDS,
  ...CYCLE_TOOL_IDS,
];

const FIB_GANN_SET = new Set<string>(FIB_GANN_TOOL_IDS);
const PROJECTION_GROUP_SET = new Set<string>(PROJECTION_GROUP_TOOL_IDS);
const GEOMETRIC_GROUP_SET = new Set<string>(GEOMETRIC_GROUP_TOOL_IDS);
const CHART_PATTERN_SET = new Set<string>(CHART_PATTERN_TOOL_IDS);
const ELLIOTT_WAVE_SET = new Set<string>(ELLIOTT_WAVE_TOOL_IDS);
const CYCLE_SET = new Set<string>(CYCLE_TOOL_IDS);
const PATTERN_GROUP_SET = new Set<string>(PATTERN_GROUP_TOOL_IDS);
const FREEHAND_SET = new Set<string>(BRUSH_TOOL_IDS);
const MULTI_POINT_SET = new Set<string>(['path', 'polyline']);
const BACKGROUND_TOOL_SET = new Set<string>([
  'rectangle',
  'rotated_rectangle',
  'circle',
  'ellipse',
  'triangle',
  'arc',
  'polyline',
  'xabcd_pattern',
  'cypher_pattern',
  'head_and_shoulders',
  'triangle_pattern',
  'three_drives_pattern',
  'time_cycles',
]);

export function isFibGannTool(tool: DrawingTool): boolean {
  return FIB_GANN_SET.has(tool);
}

export function isGeometricGroupTool(tool: DrawingTool): boolean {
  return GEOMETRIC_GROUP_SET.has(tool);
}

export function isChartPatternTool(tool: DrawingTool): boolean {
  return CHART_PATTERN_SET.has(tool);
}

export function isElliottWaveTool(tool: DrawingTool): boolean {
  return ELLIOTT_WAVE_SET.has(tool);
}

export function isCycleTool(tool: DrawingTool): boolean {
  return CYCLE_SET.has(tool);
}

export function isPatternGroupTool(tool: DrawingTool): boolean {
  return PATTERN_GROUP_SET.has(tool);
}

export function isFreehandTool(tool: DrawingTool): tool is 'brush' | 'highlighter' {
  return FREEHAND_SET.has(tool);
}

export function isMultiPointTool(tool: DrawingTool): tool is 'path' | 'polyline' {
  return MULTI_POINT_SET.has(tool);
}

export function toolSupportsBackground(tool: DrawingTool): boolean {
  return BACKGROUND_TOOL_SET.has(tool);
}

export function isPositionTool(tool: DrawingTool): boolean {
  return tool === 'long_position' || tool === 'short_position';
}

export function isSyncedOrderPositionDrawing(
  d: Pick<DrawingObject, 'id' | 'tool' | 'linkedPositionId' | 'fromFilledOrder'> | null | undefined
): boolean {
  if (!d || !isPositionTool(d.tool)) return false;
  return Boolean(
    d.fromFilledOrder ||
      d.linkedPositionId ||
      (typeof d.id === 'string' && d.id.startsWith('drw-pos-'))
  );
}

export function isAngleSnapLineTool(tool: DrawingTool): boolean {
  return (
    tool === 'trendline' ||
    tool === 'ray' ||
    tool === 'infoline' ||
    tool === 'extended' ||
    tool === 'trendangle' ||
    tool === 'arrow' ||
    tool === 'arrow_marker'
  );
}

export function isProjectionGroupTool(tool: DrawingTool): boolean {
  return PROJECTION_GROUP_SET.has(tool);
}

export function getPositionRR(d: DrawingObject): number | null {
  if (!isPositionTool(d.tool) || d.points.length < 3) return null;
  const risk = Math.abs(d.points[0].price - d.points[2].price);
  const reward = Math.abs(d.points[1].price - d.points[0].price);
  if (risk <= 0 || !Number.isFinite(risk) || !Number.isFinite(reward)) return null;
  return reward / risk;
}

export function computePositionTargetForRR(d: DrawingObject, rr: number): number | null {
  if (!isPositionTool(d.tool) || d.points.length < 3 || !Number.isFinite(rr) || rr <= 0) {
    return null;
  }
  const entry = d.points[0].price;
  const sl = d.points[2].price;
  const risk = Math.abs(entry - sl);
  if (risk <= 0 || !Number.isFinite(risk)) return null;
  return d.tool === 'long_position' ? entry + risk * rr : entry - risk * rr;
}

export function getRequiredPointCount(
  tool: Exclude<DrawingTool, 'cursor'>
): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  if (
    tool === 'hline' ||
    tool === 'hray' ||
    tool === 'vline' ||
    tool === 'crossline' ||
    tool === 'text' ||
    tool === 'arrow_mark_up' ||
    tool === 'arrow_mark_down' ||
    tool === 'long_position' ||
    tool === 'short_position'
  ) {
    return 1;
  }
  if (
    tool === 'rotated_rectangle' ||
    tool === 'ellipse' ||
    tool === 'triangle' ||
    tool === 'arc' ||
    tool === 'curve' ||
    tool === 'fib_extension' ||
    tool === 'fib_channel' ||
    tool === 'fib_trend_time' ||
    tool === 'fib_wedge' ||
    tool === 'pitchfan'
  ) {
    return 3;
  }
  if (
    tool === 'abcd_pattern' ||
    tool === 'triangle_pattern' ||
    tool === 'elliott_correction' ||
    tool === 'elliott_double_combo'
  ) {
    return 4;
  }
  if (tool === 'xabcd_pattern' || tool === 'cypher_pattern') {
    return 5;
  }
  if (
    tool === 'elliott_impulse' ||
    tool === 'elliott_triangle' ||
    tool === 'elliott_triple_combo'
  ) {
    return 6;
  }
  if (tool === 'head_and_shoulders' || tool === 'three_drives_pattern') {
    return 7;
  }
  return 2;
}

export const DRAWING_TOOL_NAMES: Record<Exclude<DrawingTool, 'cursor'>, string> = {
  trendline: 'Trendline',
  ray: 'Ray',
  infoline: 'Info line',
  extended: 'Extended line',
  trendangle: 'Trend angle',
  hline: 'Horizontal line',
  hray: 'Horizontal ray',
  vline: 'Vertical line',
  crossline: 'Crossline',
  brush: 'Brush',
  highlighter: 'Highlighter',
  arrow_marker: 'Arrow marker',
  arrow: 'Arrow',
  arrow_mark_up: 'Arrow mark up',
  arrow_mark_down: 'Arrow mark down',
  rectangle: 'Rectangle',
  rotated_rectangle: 'Rotated rectangle',
  path: 'Path',
  circle: 'Circle',
  ellipse: 'Ellipse',
  polyline: 'Polyline',
  triangle: 'Triangle',
  arc: 'Arc',
  curve: 'Curve',
  double_curve: 'Double curve',
  xabcd_pattern: 'XABCD pattern',
  cypher_pattern: 'Cypher pattern',
  head_and_shoulders: 'Head and shoulders',
  abcd_pattern: 'ABCD pattern',
  triangle_pattern: 'Triangle pattern',
  three_drives_pattern: 'Three drives pattern',
  elliott_impulse: 'Elliott impulse wave (1·2·3·4·5)',
  elliott_correction: 'Elliott correction wave (A·B·C)',
  elliott_triangle: 'Elliott triangle wave (A·B·C·D·E)',
  elliott_double_combo: 'Elliott double combo wave (W·X·Y)',
  elliott_triple_combo: 'Elliott triple combo wave (W·X·Y·X·Z)',
  cyclic_lines: 'Cyclic lines',
  time_cycles: 'Time cycles',
  sine_line: 'Sine line',
  fibonacci: 'Fib retracement',
  fib_extension: 'Trend-based fib extension',
  fib_channel: 'Fib channel',
  fib_timezone: 'Fib time zone',
  fib_speed_fan: 'Fib speed resistance fan',
  fib_trend_time: 'Trend-based fib time',
  fib_circles: 'Fib circles',
  fib_spiral: 'Fib spiral',
  fib_arcs: 'Fib speed resistance arcs',
  fib_wedge: 'Fib wedge',
  pitchfan: 'Pitchfan',
  gann_box: 'Gann box',
  gann_square_fixed: 'Gann square fixed',
  gann_square: 'Gann square',
  gann_fan: 'Gann fan',
  long_position: 'Long position',
  short_position: 'Short position',
  price_range: 'Price range',
  date_range: 'Date range',
  volume_profile: 'Fixed range volume profile',
  measure: 'Measure',
  text: 'Text',
};

const COLOR_MAP = {
  gray: '#787B86',
  red: '#F23645',
  orange: '#FF9800',
  green: '#4CAF50',
  teal: '#089981',
  cyan: '#00BCD4',
  blue: '#2962FF',
  purple: '#9C27B0',
  pink: '#E91E63',
  indigo: '#5C6BC0',
  amber: '#FFC107',
};

const GANN_RATIO_LABELS: Array<[number, string]> = [
  [0.125, '1/8'],
  [0.25, '1/4'],
  [0.3333, '1/3'],
  [0.5, '1/2'],
  [1, '1/1'],
  [2, '2/1'],
  [3, '3/1'],
  [4, '4/1'],
  [8, '8/1'],
];

export function formatGannRatio(level: number): string {
  for (const [val, label] of GANN_RATIO_LABELS) {
    if (Math.abs(level - val) < 0.01) return label;
  }
  return String(level);
}

export function getDefaultLevelsForTool(tool: Exclude<DrawingTool, 'cursor'>): FibLevelConfig[] {
  switch (tool) {
    case 'fibonacci':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.gray },
        { level: 0.236, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.786, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.gray },
        { level: 1.618, enabled: false, color: COLOR_MAP.blue },
        { level: 2.618, enabled: false, color: COLOR_MAP.purple },
      ];
    case 'fib_extension':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.gray },
        { level: 0.236, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.786, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.gray },
        { level: 1.618, enabled: true, color: COLOR_MAP.blue },
        { level: 2.618, enabled: true, color: COLOR_MAP.purple },
        { level: 3.618, enabled: false, color: COLOR_MAP.pink },
        { level: 4.236, enabled: false, color: COLOR_MAP.amber },
      ];
    case 'fib_channel':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.gray },
        { level: 0.236, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.786, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.gray },
        { level: 1.618, enabled: true, color: COLOR_MAP.blue },
        { level: 2.618, enabled: false, color: COLOR_MAP.purple },
      ];
    case 'fib_timezone':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.gray },
        { level: 1, enabled: true, color: COLOR_MAP.red },
        { level: 2, enabled: true, color: COLOR_MAP.orange },
        { level: 3, enabled: true, color: COLOR_MAP.green },
        { level: 5, enabled: true, color: COLOR_MAP.teal },
        { level: 8, enabled: true, color: COLOR_MAP.cyan },
        { level: 13, enabled: true, color: COLOR_MAP.blue },
        { level: 21, enabled: true, color: COLOR_MAP.indigo },
        { level: 34, enabled: true, color: COLOR_MAP.purple },
        { level: 55, enabled: true, color: COLOR_MAP.pink },
        { level: 89, enabled: true, color: COLOR_MAP.amber },
      ];
    case 'fib_speed_fan':
      return [
        { level: 0.25, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.75, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.blue },
      ];
    case 'fib_trend_time':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.gray },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 1, enabled: true, color: COLOR_MAP.gray },
        { level: 1.382, enabled: true, color: COLOR_MAP.cyan },
        { level: 1.618, enabled: true, color: COLOR_MAP.blue },
        { level: 2, enabled: true, color: COLOR_MAP.indigo },
        { level: 2.618, enabled: true, color: COLOR_MAP.purple },
      ];
    case 'fib_circles':
    case 'fib_arcs':
      return [
        { level: 0.236, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.786, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.blue },
        { level: 1.618, enabled: true, color: COLOR_MAP.purple },
        { level: 2.618, enabled: false, color: COLOR_MAP.pink },
      ];
    case 'fib_wedge':
      return [
        { level: 0.236, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.786, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.blue },
      ];
    case 'pitchfan':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.red },
        { level: 0.25, enabled: true, color: COLOR_MAP.orange },
        { level: 0.382, enabled: true, color: COLOR_MAP.amber },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.75, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.blue },
      ];
    case 'gann_box':
    case 'gann_square_fixed':
    case 'gann_square':
      return [
        { level: 0, enabled: true, color: COLOR_MAP.gray },
        { level: 0.25, enabled: true, color: COLOR_MAP.red },
        { level: 0.382, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 0.618, enabled: true, color: COLOR_MAP.teal },
        { level: 0.75, enabled: true, color: COLOR_MAP.cyan },
        { level: 1, enabled: true, color: COLOR_MAP.gray },
      ];
    case 'gann_fan':
      return [
        { level: 0.125, enabled: true, color: COLOR_MAP.gray },
        { level: 0.25, enabled: true, color: COLOR_MAP.red },
        { level: 0.3333, enabled: true, color: COLOR_MAP.orange },
        { level: 0.5, enabled: true, color: COLOR_MAP.green },
        { level: 1, enabled: true, color: COLOR_MAP.blue },
        { level: 2, enabled: true, color: COLOR_MAP.teal },
        { level: 3, enabled: true, color: COLOR_MAP.cyan },
        { level: 4, enabled: true, color: COLOR_MAP.purple },
        { level: 8, enabled: true, color: COLOR_MAP.pink },
      ];
    case 'fib_spiral':
    default:
      return [];
  }
}

export function toolSupportsReverse(tool: DrawingTool): boolean {
  return (
    tool === 'fibonacci' ||
    tool === 'fib_extension' ||
    tool === 'fib_channel' ||
    tool === 'fib_arcs' ||
    tool === 'fib_spiral'
  );
}

export function toolSupportsExtend(tool: DrawingTool): boolean {
  return (
    tool === 'trendline' ||
    tool === 'infoline' ||
    tool === 'trendangle' ||
    tool === 'arrow' ||
    tool === 'rectangle' ||
    tool === 'head_and_shoulders' ||
    tool === 'fibonacci' ||
    tool === 'fib_extension' ||
    tool === 'fib_channel' ||
    tool === 'price_range' ||
    tool === 'volume_profile'
  );
}

export function toolSupportsLevels(tool: DrawingTool): boolean {
  if (tool === 'cursor') return false;
  return getDefaultLevelsForTool(tool).length > 0;
}

const DRAWING_STYLE_KEYS: ReadonlyArray<keyof DrawingToolStyleDefaults> = [
  'color',
  'opacity',
  'lineWidth',
  'lineStyle',
  'textColor',
  'textOpacity',
  'fontSize',
  'fontBold',
  'fontItalic',
  'textVAlign',
  'textHAlign',
  'showPriceLabel',
  'extendLeft',
  'extendRight',
  'showBackground',
  'bgColor',
  'bgOpacity',
  'showMidline',
  'midlineColor',
  'midlineOpacity',
  'midlineWidth',
  'midlineStyle',
  'showLabels',
  'elliottDegree',
  'reverse',
  'customLevels',
  'profitColor',
  'stopColor',
  'vpRows',
  'vpValueAreaPct',
  'vpWidthPct',
  'vpPlacement',
  'vpUpColor',
  'vpDownColor',
  'vpPocColor',
  'vpShowPoc',
  'vpShowVa',
  'visibility',
];

export type ResolvedDrawingStyle = DrawingToolStyleDefaults & {
  color: string;
  opacity: number;
  lineWidth: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
};

export function getFactoryDrawingDefaults(tool: FavoriteDrawingTool): ResolvedDrawingStyle {
  if (tool === 'hline' || tool === 'hray' || tool === 'vline' || tool === 'crossline') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1.5,
      lineStyle: 'solid',
      showPriceLabel: true,
    };
  }
  if (tool === 'long_position' || tool === 'short_position') {
    return {
      color: '#787B86',
      opacity: 100,
      lineWidth: 1,
      lineStyle: 'solid',
      profitColor: '#089981',
      stopColor: '#F23645',
      showBackground: true,
      bgOpacity: 20,
      showLabels: true,
      showPriceLabel: true,
    };
  }
  if (tool === 'highlighter') {
    return {
      color: '#FFEB3B',
      opacity: 38,
      lineWidth: 16,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (tool === 'brush') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (tool === 'arrow_mark_up') {
    return {
      color: '#089981',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (tool === 'arrow_mark_down') {
    return {
      color: '#F23645',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (tool === 'arrow' || tool === 'arrow_marker') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (tool === 'rectangle') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1,
      lineStyle: 'solid',
      showBackground: true,
      bgColor: '#2962FF',
      bgOpacity: 16,
      showMidline: false,
      midlineColor: '#9C27B0',
      midlineOpacity: 100,
      midlineWidth: 1,
      midlineStyle: 'dashed',
      extendLeft: false,
      extendRight: false,
      showPriceLabel: false,
    };
  }
  if (tool === 'xabcd_pattern' || tool === 'cypher_pattern') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showBackground: true,
      bgColor: '#2962FF',
      bgOpacity: 20,
      showLabels: true,
      showPriceLabel: false,
    };
  }
  if (tool === 'head_and_shoulders') {
    return {
      color: '#089981',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showBackground: true,
      bgColor: '#089981',
      bgOpacity: 20,
      showLabels: true,
      showPriceLabel: false,
      extendLeft: false,
      extendRight: false,
    };
  }
  if (tool === 'abcd_pattern') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showLabels: true,
      showPriceLabel: false,
    };
  }
  if (tool === 'triangle_pattern') {
    return {
      color: '#9C27B0',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showBackground: true,
      bgColor: '#9C27B0',
      bgOpacity: 20,
      showLabels: true,
      showPriceLabel: false,
    };
  }
  if (tool === 'three_drives_pattern') {
    return {
      color: '#7E57C2',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showBackground: true,
      bgColor: '#7E57C2',
      bgOpacity: 20,
      showLabels: true,
      showPriceLabel: false,
    };
  }
  if (isElliottWaveTool(tool)) {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showLabels: true,
      elliottDegree: 'intermediate',
      showPriceLabel: false,
    };
  }
  if (tool === 'time_cycles') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1.5,
      lineStyle: 'solid',
      showBackground: true,
      bgColor: '#2962FF',
      bgOpacity: 14,
      showPriceLabel: false,
    };
  }
  if (tool === 'cyclic_lines' || tool === 'sine_line') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1.5,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (toolSupportsBackground(tool)) {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showBackground: true,
      bgOpacity: 16,
      showPriceLabel: false,
    };
  }
  if (tool === 'path' || tool === 'curve' || tool === 'double_curve') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 2,
      lineStyle: 'solid',
      showPriceLabel: false,
    };
  }
  if (tool === 'text') {
    return {
      color: '#D1D4DC',
      opacity: 100,
      lineWidth: 1,
      lineStyle: 'solid',
    };
  }
  if (tool === 'volume_profile') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1.5,
      lineStyle: 'solid',
      showPriceLabel: true,
      showLabels: true,
      vpRows: 24,
      vpValueAreaPct: 70,
      vpWidthPct: 30,
      vpPlacement: 'left',
      vpUpColor: '#2962FF',
      vpDownColor: '#F2A900',
      vpPocColor: '#F23645',
      vpShowPoc: true,
      vpShowVa: true,
    };
  }
  if (tool === 'price_range' || tool === 'date_range') {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1.5,
      lineStyle: 'solid',
      showPriceLabel: true,
      showBackground: true,
      bgOpacity: 16,
      showLabels: true,
    };
  }
  if (isFibGannTool(tool)) {
    return {
      color: '#2962FF',
      opacity: 100,
      lineWidth: 1,
      lineStyle: 'solid',
      showPriceLabel: true,
      showBackground: true,
      bgOpacity: 12,
      showLabels: true,
    };
  }
  return {
    color: '#2962FF',
    opacity: 100,
    lineWidth: 2,
    lineStyle: 'solid',
    showPriceLabel: true,
  };
}

export function extractDrawingStyleDefaults(
  source: Partial<DrawingObject>
): DrawingToolStyleDefaults {
  const out: DrawingToolStyleDefaults = {};
  for (const key of DRAWING_STYLE_KEYS) {
    const val = source[key];
    if (val === undefined) continue;
    if (key === 'customLevels' && Array.isArray(val)) {
      out.customLevels = val.map((lvl) => ({ ...lvl }));
    } else if (key === 'visibility' && val && typeof val === 'object') {
      out.visibility = { ...(val as NonNullable<DrawingObject['visibility']>) };
    } else {
      (out as Record<string, unknown>)[key] = val;
    }
  }
  return out;
}

export function resolveDrawingStyle(
  tool: FavoriteDrawingTool,
  saved?: DrawingToolStyleDefaults
): ResolvedDrawingStyle {
  const factory = getFactoryDrawingDefaults(tool);
  if (!saved) return factory;
  return {
    ...factory,
    ...extractDrawingStyleDefaults(saved),
  };
}

export function getResetToDefaultPatch(tool: FavoriteDrawingTool): Partial<DrawingObject> {
  return {
    textColor: undefined,
    textOpacity: 100,
    fontSize: 12,
    fontBold: false,
    fontItalic: false,
    textVAlign: 'top',
    textHAlign: 'center',
    extendLeft: false,
    extendRight: false,
    bgColor: undefined,
    showMidline: false,
    midlineColor: undefined,
    midlineOpacity: 100,
    midlineWidth: 1,
    midlineStyle: 'dashed',
    elliottDegree: undefined,
    reverse: false,
    customLevels: undefined,
    visibility: undefined,
    ...getFactoryDrawingDefaults(tool),
  };
}

export const ELLIOTT_DEGREE_OPTIONS: ReadonlyArray<{
  id: ElliottWaveDegree;
  label: string;
}> = [
  { id: 'grand_supercycle', label: 'Grand Supercycle ((I))' },
  { id: 'supercycle', label: 'Supercycle (I)' },
  { id: 'cycle', label: 'Cycle I' },
  { id: 'primary', label: 'Primary ①' },
  { id: 'intermediate', label: 'Intermediate (1)' },
  { id: 'minor', label: 'Minor 1' },
  { id: 'minute', label: 'Minute (i)' },
  { id: 'minuette', label: 'Minuette i' },
  { id: 'subminuette', label: 'Subminuette (1)' },
];

const ROMAN_MAP: Record<string, string> = {
  '1': 'I',
  '2': 'II',
  '3': 'III',
  '4': 'IV',
  '5': 'V',
};

const CIRCLED_MAP: Record<string, string> = {
  '1': '①',
  '2': '②',
  '3': '③',
  '4': '④',
  '5': '⑤',
  A: 'Ⓐ',
  B: 'Ⓑ',
  C: 'Ⓒ',
  D: 'Ⓓ',
  E: 'Ⓔ',
  W: 'Ⓦ',
  X: 'Ⓧ',
  Y: 'Ⓨ',
  Z: 'Ⓩ',
};

export function formatElliottWaveLabel(
  raw: string,
  degree: ElliottWaveDegree = 'intermediate'
): string {
  const key = raw.toUpperCase();
  if (raw === '0') return '0';
  switch (degree) {
    case 'grand_supercycle':
      return `((${ROMAN_MAP[key] ?? key}))`;
    case 'supercycle':
      return `(${ROMAN_MAP[key] ?? key})`;
    case 'cycle':
      return ROMAN_MAP[key] ?? key;
    case 'primary':
      return CIRCLED_MAP[key] ?? key;
    case 'intermediate':
      return `(${key})`;
    case 'minor':
      return key;
    case 'minute': {
      const lower = (ROMAN_MAP[key] ?? key).toLowerCase();
      return `(${lower})`;
    }
    case 'minuette':
      return (ROMAN_MAP[key] ?? key).toLowerCase();
    case 'subminuette':
      return `(${key.toLowerCase()})`;
    default:
      return `(${key})`;
  }
}

export function getPatternPointLabels(tool: DrawingTool): string[] | null {
  switch (tool) {
    case 'xabcd_pattern':
    case 'cypher_pattern':
      return ['X', 'A', 'B', 'C', 'D'];
    case 'head_and_shoulders':
      return ['Start', 'Left Shoulder', 'Neckline 1', 'Head', 'Neckline 2', 'Right Shoulder', 'End'];
    case 'abcd_pattern':
    case 'triangle_pattern':
      return ['A', 'B', 'C', 'D'];
    case 'three_drives_pattern':
      return ['Start', '1', 'A', '2', 'B', '3', 'End'];
    case 'elliott_impulse':
      return ['0', '1', '2', '3', '4', '5'];
    case 'elliott_correction':
      return ['0', 'A', 'B', 'C'];
    case 'elliott_triangle':
      return ['0', 'A', 'B', 'C', 'D', 'E'];
    case 'elliott_double_combo':
      return ['0', 'W', 'X', 'Y'];
    case 'elliott_triple_combo':
      return ['0', 'W', 'X', 'Y', 'X', 'Z'];
    default:
      return null;
  }
}
