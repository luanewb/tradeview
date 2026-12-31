import type { Candle } from '../types/trading';
import {
  atrValues,
  emaValues,
  rmaValues,
  rsiValues,
  smaValues,
  stdevValues,
  trValues,
  wmaValues,
} from './indicators';
import {
  buildStrategyReport,
  type RawOpenPosition,
  type RawStrategyTrade,
  type StrategyBacktestOptions,
  type StrategyBacktestReport,
  type StrategyCommissionType,
  type StrategyQtyType,
} from './strategyAnalytics';

export interface PineInputDef {
  id: string;
  title: string;
  type: 'int' | 'float' | 'bool' | 'source' | 'color' | 'string';
  defaultValue: number | boolean | string;
  minval?: number;
  maxval?: number;
  step?: number;
  options?: string[];
  group?: string;
  inline?: string;
  tooltip?: string;
}

export interface PineBgColorOutput {
  title: string;
  bars: { time: number; color: string }[];
}

export type PineFillOutput =
  | { kind: 'hline'; price1: number; price2: number; color: string; title?: string }
  | {
      kind: 'plot';
      data1: { time: number; value: number }[];
      data2: { time: number; value: number }[];
      color: string;
      title?: string;
    }
  | {
      kind: 'gradient';
      data1: { time: number; value: number }[];
      data2: { time: number; value: number }[];
      topValue: number;
      bottomValue: number;
      topColor: string;
      bottomColor: string;
      title?: string;
    };

export interface PinePlotOutput {
  title: string;
  style: 'line' | 'histogram' | 'columns' | 'area' | 'stepline' | 'circles' | 'cross';
  color: string;
  lineWidth: number;
  lineBreak?: boolean;
  statusLineOnly?: boolean;
  data: { time: number; value: number; color?: string }[];
}

export interface PineTableCell {
  col: number;
  row: number;
  text: string;
  bgcolor?: string;
  textColor?: string;
  textSize?: string;
  textHalign?: string;
}

export interface PineTableOutput {
  id: string;
  position: string;
  columns: number;
  rows: number;
  bgcolor?: string;
  borderColor?: string;
  borderWidth?: number;
  frameColor?: string;
  frameWidth?: number;
  cells: PineTableCell[];
}

export interface PineHlineOutput {
  price: number;
  title: string;
  color: string;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  lineWidth: number;
}

export interface PineMarkerOutput {
  time: number;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
  color: string;
  text?: string;
}

export interface PineTradeMarker {
  time: number;
  price: number;
  kind: 'entry_long' | 'entry_short' | 'close_long' | 'close_short';
  text: string;
  qty: number;
}

export interface PineShapeSeriesOutput {
  title: string;
  style: string;
  location: 'belowbar' | 'abovebar' | 'top' | 'bottom' | 'absolute';
  color: string;
  textColor: string;
  text: string;
  points: { time: number; color?: string }[];
}

export interface PineAlertConditionMeta {
  index: number;
  title: string;
  message: string;
}

export interface PineAlertConditionOutput extends PineAlertConditionMeta {
  triggeredTimes: number[];
}

export interface PineAlertCallOutput {
  time: number;
  barIndex: number;
  message: string;
  freq: 'once_per_bar' | 'once_per_bar_close' | 'all';
}

export type PineStrategyExitReason = 'tp' | 'sl' | 'be' | 'signal' | 'reverse';

export interface PineStrategyEvent {
  time: number;
  barIndex: number;
  eventKey: string;
  kind: 'entry_long' | 'entry_short' | 'close_long' | 'close_short';
  action: 'buy' | 'sell';
  id: string;
  comment: string;
  price: number;
  qty: number;
  marketPosition: 'long' | 'short' | 'flat';
  marketPositionSize: number;
  exitReason?: PineStrategyExitReason;
  entryPrice?: number;
  pnl?: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface PineLineOutput {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  xloc: 'bar_index' | 'bar_time';
  extend: 'none' | 'left' | 'right' | 'both';
  color: string;
  style: 'solid' | 'dashed' | 'dotted';
  width: number;
}

export interface PineLabelOutput {
  id: string;
  x: number;
  y: number;
  text: string;
  xloc: 'bar_index' | 'bar_time';
  color: string;
  textColor: string;
  style: string;
  size: string;
  textAlign?: string;
}

export interface PineBoxOutput {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  xloc: 'bar_index' | 'bar_time';
  extend: 'none' | 'left' | 'right' | 'both';
  borderColor: string;
  borderWidth: number;
  borderStyle: 'solid' | 'dashed' | 'dotted';
  bgcolor: string;
  text?: string;
  textColor?: string;
  textSize?: string;
}

export interface PineLineFillOutput {
  id: string;
  line1: string;
  line2: string;
  color: string;
}

export interface PineExecutionContext {
  symbol?: string;
  interval?: string;
  mtfCandles?: Record<string, Candle[]>;
  theme?: 'dark' | 'light';
  lastBarConfirmed?: boolean;
  skipStrategyReport?: boolean;
}

export interface PineExecutionResult {
  ok: boolean;
  error?: string;
  errorLine?: number;
  title: string;
  shortTitle: string;
  isStrategy: boolean;
  overlay: boolean;
  format?: 'price' | 'volume' | 'percent';
  inputs: PineInputDef[];
  plots: PinePlotOutput[];
  hlines: PineHlineOutput[];
  markers: PineMarkerOutput[];
  shapes: PineShapeSeriesOutput[];
  tradeMarkers: PineTradeMarker[];
  strategyEvents: PineStrategyEvent[];
  alertConditions: PineAlertConditionOutput[];
  alertCalls: PineAlertCallOutput[];
  fills: PineFillOutput[];
  bgcolors: PineBgColorOutput[];
  tables: PineTableOutput[];
  lines: PineLineOutput[];
  labels: PineLabelOutput[];
  boxes: PineBoxOutput[];
  linefills: PineLineFillOutput[];
  precision?: number;
  strategySummary?: { trades: number; wins: number; netPct: number };
  strategyReport?: StrategyBacktestReport;
}

class PineError extends Error {
  line?: number;
  constructor(message: string, line?: number) {
    super(message);
    this.line = line;
  }
}

// ============================================================
// Constants & Color helpers
// ============================================================

const NAMED_COLORS: Record<string, string> = {
  red: '#F23645',
  green: '#089981',
  blue: '#2962FF',
  orange: '#FF9800',
  yellow: '#FDD835',
  purple: '#9C27B0',
  aqua: '#00BCD4',
  teal: '#00897B',
  lime: '#4CAF50',
  white: '#FFFFFF',
  gray: '#787B86',
  silver: '#B2B5BE',
  black: '#131722',
  fuchsia: '#E040FB',
  maroon: '#880E4F',
  olive: '#808000',
  navy: '#311B92',
};

function applyColorTransparency(color: string, transp: number): string {
  const alpha = Math.max(0, Math.min(1, 1 - transp / 100));
  const c = String(color || '#2962FF').trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
    }
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
    }
  }
  const rgbaMatch = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbaMatch) {
    return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${alpha.toFixed(2)})`;
  }
  return c;
}

const DISPLAY_FLAGS: Record<string, number> = {
  'display.none': 0,
  'display.pane': 1,
  'display.data_window': 2,
  'display.price_scale': 4,
  'display.status_line': 8,
  'display.all': 15,
};

const DAYOFWEEK_CONSTANTS: Record<string, number> = {
  'dayofweek.sunday': 1,
  'dayofweek.monday': 2,
  'dayofweek.tuesday': 3,
  'dayofweek.wednesday': 4,
  'dayofweek.thursday': 5,
  'dayofweek.friday': 6,
  'dayofweek.saturday': 7,
};

const DYNAMIC_STRATEGY_VARS = new Set([
  'strategy.position_size',
  'strategy.position_avg_price',
  'strategy.equity',
  'strategy.closedtrades',
  'strategy.wintrades',
  'strategy.losstrades',
  'strategy.eventrades',
  'strategy.netprofit',
  'strategy.grossprofit',
  'strategy.grossloss',
  'strategy.openprofit',
  'strategy.opentrades',
]);

function isDisplayHiddenFromPane(d: Val): boolean {
  if (typeof d === 'number') {
    return Number.isFinite(d) && (Math.trunc(d) & 1) === 0;
  }
  if (typeof d === 'string') {
    return d === 'display.none' || (!d.includes('all') && !d.includes('pane'));
  }
  return false;
}

function isDisplayVisibleInStatusLine(d: Val): boolean {
  if (typeof d === 'number') {
    return Number.isFinite(d) && (Math.trunc(d) & 8) !== 0;
  }
  if (typeof d === 'string') {
    return d.includes('all') || d.includes('status_line');
  }
  return true;
}

const PLOT_STYLE_MAP: Record<string, PinePlotOutput['style']> = {
  'plot.style_line': 'line',
  'plot.style_linebr': 'line',
  'plot.style_histogram': 'histogram',
  'plot.style_columns': 'columns',
  'plot.style_area': 'area',
  'plot.style_stepline': 'stepline',
  'plot.style_steplinebr': 'stepline',
  'plot.style_circles': 'circles',
  'plot.style_cross': 'cross',
};

const HLINE_STYLE_MAP: Record<string, PineHlineOutput['lineStyle']> = {
  'hline.style_solid': 'solid',
  'hline.style_dashed': 'dashed',
  'hline.style_dotted': 'dotted',
};

const SHAPE_MAP: Record<string, PineMarkerOutput['shape']> = {
  'shape.triangleup': 'arrowUp',
  'shape.arrowup': 'arrowUp',
  'shape.labelup': 'arrowUp',
  'shape.triangledown': 'arrowDown',
  'shape.arrowdown': 'arrowDown',
  'shape.labeldown': 'arrowDown',
  'shape.circle': 'circle',
  'shape.cross': 'circle',
  'shape.xcross': 'circle',
  'shape.square': 'square',
  'shape.diamond': 'square',
  'shape.flag': 'square',
};

const LOCATION_MAP: Record<string, PineMarkerOutput['position']> = {
  'location.belowbar': 'belowBar',
  'location.bottom': 'belowBar',
  'location.abovebar': 'aboveBar',
  'location.top': 'aboveBar',
  'location.absolute': 'inBar',
};

// ============================================================
// Tokenizer
// ============================================================

type TokType =
  | 'num'
  | 'str'
  | 'color'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'lbrack'
  | 'rbrack'
  | 'comma'
  | 'dot'
  | 'question'
  | 'colon'
  | 'eof';

interface Tok {
  type: TokType;
  val: string;
  line: number;
}

function tokenizeLine(src: string, line: number): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      break;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let s = '';
      while (j < n && src[j] !== quote) {
        if (src[j] === '\\' && j + 1 < n) {
          j++;
          s += src[j] === 'n' ? '\n' : src[j];
        } else {
          s += src[j];
        }
        j++;
      }
      if (j >= n) throw new PineError('Unterminated string literal', line);
      toks.push({ type: 'str', val: s, line });
      i = j + 1;
      continue;
    }
    if (ch === '#') {
      let j = i + 1;
      while (j < n && /[0-9a-fA-F]/.test(src[j])) j++;
      if (j === i + 1) throw new PineError('Invalid hex color literal', line);
      toks.push({ type: 'color', val: src.slice(i, j), line });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      while (j < n && /[0-9.]/.test(src[j])) j++;
      if (j < n && (src[j] === 'e' || src[j] === 'E')) {
        j++;
        if (j < n && (src[j] === '+' || src[j] === '-')) j++;
        while (j < n && /[0-9]/.test(src[j])) j++;
      }
      toks.push({ type: 'num', val: src.slice(i, j), line });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < n && /[a-zA-Z0-9_.]/.test(src[j])) j++;
      toks.push({ type: 'ident', val: src.slice(i, j), line });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if ([':=', '=>', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%='].includes(two)) {
      toks.push({ type: 'op', val: two, line });
      i += 2;
      continue;
    }
    if ('+-*/%<>='.includes(ch)) {
      toks.push({ type: 'op', val: ch, line });
      i++;
      continue;
    }
    if (ch === '(') {
      toks.push({ type: 'lparen', val: '(', line });
      i++;
      continue;
    }
    if (ch === ')') {
      toks.push({ type: 'rparen', val: ')', line });
      i++;
      continue;
    }
    if (ch === '[') {
      toks.push({ type: 'lbrack', val: '[', line });
      i++;
      continue;
    }
    if (ch === ']') {
      toks.push({ type: 'rbrack', val: ']', line });
      i++;
      continue;
    }
    if (ch === ',') {
      toks.push({ type: 'comma', val: ',', line });
      i++;
      continue;
    }
    if (ch === '.') {
      toks.push({ type: 'dot', val: '.', line });
      i++;
      continue;
    }
    if (ch === '?') {
      toks.push({ type: 'question', val: '?', line });
      i++;
      continue;
    }
    if (ch === ':') {
      toks.push({ type: 'colon', val: ':', line });
      i++;
      continue;
    }
    throw new PineError(`Unexpected character '${ch}'`, line);
  }
  return toks;
}

// ============================================================
// AST & Expression Parser
// ============================================================

type Expr =
  | { kind: 'num'; val: number; line: number }
  | { kind: 'str'; val: string; line: number }
  | { kind: 'bool'; val: boolean; line: number }
  | { kind: 'color'; val: string; line: number }
  | { kind: 'na'; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'unary'; op: string; arg: Expr; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'ternary'; cond: Expr; thenE: Expr; elseE: Expr; line: number }
  | { kind: 'index'; target: Expr; offset: Expr; line: number }
  | { kind: 'array'; items: Expr[]; line: number }
  | {
      kind: 'call';
      name: string;
      posArgs: Expr[];
      namedArgs: Record<string, Expr>;
      line: number;
    }
  | {
      kind: 'methodCall';
      target: Expr;
      method: string;
      posArgs: Expr[];
      namedArgs: Record<string, Expr>;
      line: number;
    };

class ExprParser {
  private toks: Tok[];
  private pos = 0;
  private fallbackLine: number;

  constructor(toks: Tok[], fallbackLine = 1) {
    this.toks = toks;
    this.fallbackLine = fallbackLine;
  }

  private peek(): Tok {
    return (
      this.toks[this.pos] ?? {
        type: 'eof',
        val: '',
        line: this.toks[this.toks.length - 1]?.line ?? this.fallbackLine,
      }
    );
  }

  private next(): Tok {
    return (
      this.toks[this.pos++] ?? {
        type: 'eof',
        val: '',
        line: this.toks[this.toks.length - 1]?.line ?? this.fallbackLine,
      }
    );
  }

  parseFull(): Expr {
    const e = this.parseTernary();
    if (this.peek().type !== 'eof') {
      throw new PineError(`Unexpected token '${this.peek().val}'`, this.peek().line);
    }
    return e;
  }

  private parseTernary(): Expr {
    const cond = this.parseOr();
    if (this.peek().type === 'question') {
      const q = this.next();
      const thenE = this.parseTernary();
      if (this.peek().type !== 'colon') {
        throw new PineError("Expected ':' in ternary expression", q.line);
      }
      this.next();
      const elseE = this.parseTernary();
      return { kind: 'ternary', cond, thenE, elseE, line: q.line };
    }
    return cond;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peek().type === 'ident' && this.peek().val === 'or') {
      const op = this.next();
      const right = this.parseAnd();
      left = { kind: 'binary', op: 'or', left, right, line: op.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseEquality();
    while (this.peek().type === 'ident' && this.peek().val === 'and') {
      const op = this.next();
      const right = this.parseEquality();
      left = { kind: 'binary', op: 'and', left, right, line: op.line };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseCompare();
    while (this.peek().type === 'op' && (this.peek().val === '==' || this.peek().val === '!=')) {
      const op = this.next();
      const right = this.parseCompare();
      left = { kind: 'binary', op: op.val, left, right, line: op.line };
    }
    return left;
  }

  private parseCompare(): Expr {
    let left = this.parseAdd();
    while (
      this.peek().type === 'op' &&
      (this.peek().val === '<' ||
        this.peek().val === '<=' ||
        this.peek().val === '>' ||
        this.peek().val === '>=')
    ) {
      const op = this.next();
      const right = this.parseAdd();
      left = { kind: 'binary', op: op.val, left, right, line: op.line };
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek().type === 'op' && (this.peek().val === '+' || this.peek().val === '-')) {
      const op = this.next();
      const right = this.parseMul();
      left = { kind: 'binary', op: op.val, left, right, line: op.line };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (
      this.peek().type === 'op' &&
      (this.peek().val === '*' || this.peek().val === '/' || this.peek().val === '%')
    ) {
      const op = this.next();
      const right = this.parseUnary();
      left = { kind: 'binary', op: op.val, left, right, line: op.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (
      (t.type === 'op' && (t.val === '-' || t.val === '+')) ||
      (t.type === 'ident' && t.val === 'not')
    ) {
      this.next();
      const arg = this.parseUnary();
      return { kind: 'unary', op: t.val, arg, line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (this.peek().type === 'lbrack' || this.peek().type === 'dot') {
      if (this.peek().type === 'lbrack') {
        const lb = this.next();
        const offset = this.parseTernary();
        if (this.peek().type !== 'rbrack') {
          throw new PineError("Expected ']'", lb.line);
        }
        this.next();
        expr = { kind: 'index', target: expr, offset, line: lb.line };
      } else {
        const dotTok = this.next();
        const memberTok = this.peek();
        if (memberTok.type !== 'ident') {
          throw new PineError(`Expected member name after '.'`, dotTok.line);
        }
        this.next();
        const posArgs: Expr[] = [];
        const namedArgs: Record<string, Expr> = {};
        if (this.peek().type === 'lparen') {
          this.next(); // consume '('
          if (this.peek().type !== 'rparen') {
            while (true) {
              const p0 = this.toks[this.pos];
              const p1 = this.toks[this.pos + 1];
              if (p0 && p0.type === 'ident' && p1 && p1.type === 'op' && p1.val === '=') {
                this.next();
                this.next();
                namedArgs[p0.val] = this.parseTernary();
              } else {
                posArgs.push(this.parseTernary());
              }
              if (this.peek().type === 'comma') {
                this.next();
                if (this.peek().type === 'rparen') break;
                continue;
              }
              break;
            }
          }
          if (this.peek().type !== 'rparen') {
            throw new PineError(`Expected ')' in method call '${memberTok.val}'`, memberTok.line);
          }
          this.next();
        }
        expr = { kind: 'methodCall', target: expr, method: memberTok.val, posArgs, namedArgs, line: dotTok.line };
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();
    if (t.type === 'num') {
      this.next();
      return { kind: 'num', val: Number(t.val), line: t.line };
    }
    if (t.type === 'str') {
      this.next();
      return { kind: 'str', val: t.val, line: t.line };
    }
    if (t.type === 'color') {
      this.next();
      return { kind: 'color', val: t.val, line: t.line };
    }
    if (t.type === 'lparen') {
      this.next();
      const e = this.parseTernary();
      if (this.peek().type !== 'rparen') {
        throw new PineError("Expected ')'", t.line);
      }
      this.next();
      return e;
    }
    if (t.type === 'lbrack') {
      this.next();
      const items: Expr[] = [];
      if (this.peek().type !== 'rbrack') {
        while (true) {
          items.push(this.parseTernary());
          if (this.peek().type === 'comma') {
            this.next();
            continue;
          }
          break;
        }
      }
      if (this.peek().type !== 'rbrack') {
        throw new PineError("Expected ']'", t.line);
      }
      this.next();
      return { kind: 'array', items, line: t.line };
    }
    if (t.type === 'ident') {
      this.next();
      if (t.val === 'true') return { kind: 'bool', val: true, line: t.line };
      if (t.val === 'false') return { kind: 'bool', val: false, line: t.line };
      if (t.val === 'na' && this.peek().type !== 'lparen') {
        return { kind: 'na', line: t.line };
      }
      if (this.peek().type === 'lparen') {
        this.next(); // consume '('
        const posArgs: Expr[] = [];
        const namedArgs: Record<string, Expr> = {};
        if (this.peek().type !== 'rparen') {
          while (true) {
            const p0 = this.toks[this.pos];
            const p1 = this.toks[this.pos + 1];
            if (p0 && p0.type === 'ident' && p1 && p1.type === 'op' && p1.val === '=') {
              this.next(); // name
              this.next(); // '='
              namedArgs[p0.val] = this.parseTernary();
            } else {
              posArgs.push(this.parseTernary());
            }
            if (this.peek().type === 'comma') {
              this.next();
              if (this.peek().type === 'rparen') break;
              continue;
            }
            break;
          }
        }
        if (this.peek().type !== 'rparen') {
          throw new PineError(`Expected ')' in call to '${t.val}'`, t.line);
        }
        this.next();
        return { kind: 'call', name: t.val, posArgs, namedArgs, line: t.line };
      }
      return { kind: 'ident', name: t.val, line: t.line };
    }
    throw new PineError(`Unexpected token '${t.val || 'end of line'}'`, t.line);
  }
}

// ============================================================
// Statement Parser (handles multi-line calls & indentation blocks)
// ============================================================

type Stmt =
  | { kind: 'import'; owner: string; library: string; version: number; alias: string; line: number }
  | { kind: 'assign'; isVar: boolean; isReassign: boolean; target: string; expr: Expr; line: number }
  | {
      kind: 'assignBlock';
      isVar: boolean;
      isReassign: boolean;
      target: string;
      block: Extract<Stmt, { kind: 'if' | 'switch' }>;
      line: number;
    }
  | { kind: 'tupleAssign'; targets: string[]; expr: Expr; line: number }
  | { kind: 'funcDef'; name: string; params: string[]; body: Stmt[]; line: number }
  | { kind: 'expr'; expr: Expr; line: number }
  | {
      kind: 'if';
      branches: { cond: Expr | null; body: Stmt[]; line: number }[];
      line: number;
    }
  | {
      kind: 'switch';
      subject: Expr | null;
      cases: { match: Expr | null; body: Stmt[]; line: number }[];
      line: number;
    }
  | {
      kind: 'forRange';
      varName: string;
      fromExpr: Expr;
      toExpr: Expr;
      stepExpr: Expr | null;
      body: Stmt[];
      line: number;
    }
  | {
      kind: 'forIn';
      varName: string;
      indexVar: string | null;
      iterExpr: Expr;
      body: Stmt[];
      line: number;
    };

interface LogicalLine {
  indent: number;
  line: number;
  toks: Tok[];
}

const CONTINUATION_OPS = new Set([
  '=',
  ':=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '+',
  '-',
  '*',
  '/',
  '%',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
]);

function buildLogicalLines(code: string): LogicalLine[] {
  const rawLines = code.split(/\r?\n/);
  const result: LogicalLine[] = [];
  let bufToks: Tok[] = [];
  let bufIndent = 0;
  let bufLine = 1;
  let parenDepth = 0;
  let brackDepth = 0;

  const isContinuationEnd = (tok: Tok | undefined): boolean => {
    if (!tok) return false;
    if (tok.type === 'op' && CONTINUATION_OPS.has(tok.val)) return true;
    if (tok.type === 'question' || tok.type === 'colon' || tok.type === 'comma') return true;
    if (tok.type === 'ident' && (tok.val === 'and' || tok.val === 'or')) return true;
    return false;
  };

  const isContinuationStart = (tok: Tok | undefined): boolean => {
    if (!tok) return false;
    if (tok.type === 'question' || tok.type === 'colon' || tok.type === 'comma') return true;
    if (tok.type === 'ident' && (tok.val === 'and' || tok.val === 'or')) return true;
    return false;
  };

  const flush = () => {
    if (bufToks.length === 0) return;
    // Split comma-separated top-level statements (e.g. `var trend = 0, var itrend = 0`)
    let start = 0;
    let p = 0;
    let b = 0;
    for (let k = 0; k < bufToks.length; k++) {
      const tk = bufToks[k];
      if (tk.type === 'lparen') p++;
      else if (tk.type === 'rparen') p = Math.max(0, p - 1);
      else if (tk.type === 'lbrack') b++;
      else if (tk.type === 'rbrack') b = Math.max(0, b - 1);
      else if (tk.type === 'comma' && p === 0 && b === 0) {
        const part = bufToks.slice(start, k);
        if (part.length > 0) {
          result.push({ indent: bufIndent, line: part[0].line, toks: part });
        }
        start = k + 1;
      }
    }
    const tail = bufToks.slice(start);
    if (tail.length > 0) {
      result.push({ indent: bufIndent, line: tail[0].line, toks: tail });
    }
    bufToks = [];
  };

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const lineNum = i + 1;
    const stripped = raw.replace(/\t/g, '    ');
    const trimmed = stripped.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    const indent = stripped.length - stripped.trimStart().length;
    const lineToks = tokenizeLine(stripped, lineNum);
    if (lineToks.length === 0) continue;

    if (bufToks.length === 0) {
      bufIndent = indent;
      bufLine = lineNum;
      bufToks = [...lineToks];
    } else {
      const lastTok = bufToks[bufToks.length - 1];
      const firstTok = lineToks[0];
      const isNonMult4Wrap = indent > bufIndent && (indent - bufIndent) % 4 !== 0;
      const shouldJoin =
        parenDepth > 0 ||
        brackDepth > 0 ||
        isNonMult4Wrap ||
        isContinuationEnd(lastTok) ||
        isContinuationStart(firstTok);

      if (shouldJoin) {
        bufToks.push(...lineToks);
      } else {
        flush();
        bufIndent = indent;
        bufLine = lineNum;
        bufToks = [...lineToks];
      }
    }

    for (const t of lineToks) {
      if (t.type === 'lparen') parenDepth++;
      else if (t.type === 'rparen') parenDepth = Math.max(0, parenDepth - 1);
      else if (t.type === 'lbrack') brackDepth++;
      else if (t.type === 'rbrack') brackDepth = Math.max(0, brackDepth - 1);
    }
  }

  if (parenDepth > 0 || brackDepth > 0) {
    throw new PineError('Unclosed parenthesis or bracket', bufLine);
  }
  flush();
  return result;
}

const TYPE_KEYWORDS = new Set([
  'int',
  'float',
  'bool',
  'string',
  'color',
  'series',
  'simple',
  'const',
  'input',
  'table',
  'line',
  'label',
  'box',
  'linefill',
  'polyline',
  'chart.point',
  'array',
  'matrix',
  'map',
]);

const COMPOUND_ASSIGN_OPS = new Set(['+=', '-=', '*=', '/=', '%=']);

function parseStatements(lines: LogicalLine[], startIdx: number, minIndent: number): { stmts: Stmt[]; nextIdx: number } {
  const stmts: Stmt[] = [];
  let idx = startIdx;

  const parseSwitchBlock = (swToks: Tok[], baseIndent: number, lineNum: number): Extract<Stmt, { kind: 'switch' }> => {
    const subject = swToks.length > 1 ? new ExprParser(swToks.slice(1), lineNum).parseFull() : null;
    const cases: { match: Expr | null; body: Stmt[]; line: number }[] = [];
    idx++;
    while (idx < lines.length && lines[idx].indent > baseIndent) {
      const cLine = lines[idx];
      const cToks = cLine.toks;
      const cArrow = cToks.findIndex((t) => t.type === 'op' && t.val === '=>');
      if (cArrow === -1) {
        throw new PineError("Expected '=>' in switch case", cLine.line);
      }
      const match = cArrow > 0 ? new ExprParser(cToks.slice(0, cArrow), cLine.line).parseFull() : null;
      const after = cToks.slice(cArrow + 1);
      idx++;
      let body: Stmt[];
      if (after.length > 0) {
        body = [{ kind: 'expr', expr: new ExprParser(after, cLine.line).parseFull(), line: cLine.line }];
      } else {
        const childIndent = idx < lines.length && lines[idx].indent > cLine.indent ? lines[idx].indent : cLine.indent + 1;
        const res = parseStatements(lines, idx, childIndent);
        body = res.stmts;
        idx = res.nextIdx;
      }
      cases.push({ match, body, line: cLine.line });
    }
    return { kind: 'switch', subject, cases, line: lineNum };
  };

  const parseIfBlock = (ifToks: Tok[], baseIndent: number, lineNum: number): Extract<Stmt, { kind: 'if' }> => {
    const branches: { cond: Expr | null; body: Stmt[]; line: number }[] = [];
    const condExpr = new ExprParser(ifToks.slice(1), lineNum).parseFull();
    idx++;
    const childIndent = idx < lines.length && lines[idx].indent > baseIndent ? lines[idx].indent : baseIndent + 1;
    const bodyRes = parseStatements(lines, idx, childIndent);
    idx = bodyRes.nextIdx;
    branches.push({ cond: condExpr, body: bodyRes.stmts, line: lineNum });

    while (
      idx < lines.length &&
      (lines[idx].indent === baseIndent || lines[idx].indent > baseIndent) &&
      lines[idx].toks[0]?.type === 'ident' &&
      lines[idx].toks[0]?.val === 'else'
    ) {
      const elLine = lines[idx];
      if (elLine.indent !== baseIndent) break;
      const elToks = elLine.toks;
      idx++;
      let cond: Expr | null = null;
      if (elToks[1]?.type === 'ident' && elToks[1]?.val === 'if') {
        cond = new ExprParser(elToks.slice(2), elLine.line).parseFull();
      }
      const elChildIndent = idx < lines.length && lines[idx].indent > elLine.indent ? lines[idx].indent : elLine.indent + 1;
      const elBody = parseStatements(lines, idx, elChildIndent);
      idx = elBody.nextIdx;
      branches.push({ cond, body: elBody.stmts, line: elLine.line });
    }
    return { kind: 'if', branches, line: lineNum };
  };

  while (idx < lines.length) {
    const ln = lines[idx];
    if (ln.indent < minIndent) break;

    const toks = ln.toks;
    const first = toks[0];

    // import <owner>/<library>/<version> [as <alias>]
    if (first.type === 'ident' && first.val === 'import') {
      const ownerTok = toks[1];
      const slash1 = toks[2];
      const libTok = toks[3];
      const slash2 = toks[4];
      const verTok = toks[5];
      if (
        !ownerTok ||
        ownerTok.type !== 'ident' ||
        !slash1 ||
        slash1.type !== 'op' ||
        slash1.val !== '/' ||
        !libTok ||
        libTok.type !== 'ident' ||
        !slash2 ||
        slash2.type !== 'op' ||
        slash2.val !== '/' ||
        !verTok ||
        verTok.type !== 'num'
      ) {
        throw new PineError('Invalid import syntax. Expected: import owner/library/version [as alias]', ln.line);
      }
      let alias = libTok.val;
      if (toks[6]?.type === 'ident' && toks[6].val === 'as' && toks[7]?.type === 'ident') {
        alias = toks[7].val;
      } else if (toks[6] !== undefined) {
        throw new PineError(`Unexpected token '${toks[6].val}' in import statement`, toks[6].line);
      }
      stmts.push({
        kind: 'import',
        owner: ownerTok.val,
        library: libTok.val,
        version: Number(verTok.val),
        alias,
        line: ln.line,
      });
      idx++;
      continue;
    }

    // switch [subject]
    if (first.type === 'ident' && first.val === 'switch') {
      stmts.push(parseSwitchBlock(toks, ln.indent, ln.line));
      continue;
    }

    // if / else if / else
    if (first.type === 'ident' && first.val === 'if') {
      stmts.push(parseIfBlock(toks, ln.indent, ln.line));
      continue;
    }

    // for loops: `for i = from to to [by step]`, `for item in arr`, `for [idx, item] in arr`
    if (first.type === 'ident' && first.val === 'for') {
      if (toks[1]?.type === 'lbrack') {
        let closeIdx = -1;
        for (let k = 2; k < toks.length; k++) {
          if (toks[k].type === 'rbrack') { closeIdx = k; break; }
        }
        const inTok = toks[closeIdx + 1];
        if (closeIdx > 2 && inTok?.type === 'ident' && inTok.val === 'in') {
          const namesInBrack = toks.slice(2, closeIdx).filter((t) => t.type === 'ident').map((t) => t.val);
          const iterExpr = new ExprParser(toks.slice(closeIdx + 2), ln.line).parseFull();
          idx++;
          const childIndent = idx < lines.length && lines[idx].indent > ln.indent ? lines[idx].indent : ln.indent + 1;
          const bodyRes = parseStatements(lines, idx, childIndent);
          idx = bodyRes.nextIdx;
          stmts.push({
            kind: 'forIn',
            indexVar: namesInBrack[0] ?? null,
            varName: namesInBrack[1] ?? namesInBrack[0] ?? '_item',
            iterExpr,
            body: bodyRes.stmts,
            line: ln.line,
          });
          continue;
        }
      }
      if (toks[1]?.type === 'ident' && toks[2]?.type === 'ident' && toks[2].val === 'in') {
        const varName = toks[1].val;
        const iterExpr = new ExprParser(toks.slice(3), ln.line).parseFull();
        idx++;
        const childIndent = idx < lines.length && lines[idx].indent > ln.indent ? lines[idx].indent : ln.indent + 1;
        const bodyRes = parseStatements(lines, idx, childIndent);
        idx = bodyRes.nextIdx;
        stmts.push({
          kind: 'forIn',
          indexVar: null,
          varName,
          iterExpr,
          body: bodyRes.stmts,
          line: ln.line,
        });
        continue;
      }
      if (toks[1]?.type === 'ident' && toks[2]?.type === 'op' && toks[2].val === '=') {
        const varName = toks[1].val;
        let toIdx = -1;
        let byIdx = -1;
        let p = 0;
        let b = 0;
        for (let k = 3; k < toks.length; k++) {
          const tk = toks[k];
          if (tk.type === 'lparen') p++;
          else if (tk.type === 'rparen') p = Math.max(0, p - 1);
          else if (tk.type === 'lbrack') b++;
          else if (tk.type === 'rbrack') b = Math.max(0, b - 1);
          else if (p === 0 && b === 0 && tk.type === 'ident') {
            if (tk.val === 'to' && toIdx === -1) toIdx = k;
            else if (tk.val === 'by' && toIdx !== -1 && byIdx === -1) byIdx = k;
          }
        }
        if (toIdx === -1) {
          throw new PineError("Expected 'to' in for loop", ln.line);
        }
        const fromExpr = new ExprParser(toks.slice(3, toIdx), ln.line).parseFull();
        const toExpr = new ExprParser(
          byIdx !== -1 ? toks.slice(toIdx + 1, byIdx) : toks.slice(toIdx + 1),
          ln.line
        ).parseFull();
        const stepExpr = byIdx !== -1 ? new ExprParser(toks.slice(byIdx + 1), ln.line).parseFull() : null;
        idx++;
        const childIndent = idx < lines.length && lines[idx].indent > ln.indent ? lines[idx].indent : ln.indent + 1;
        const bodyRes = parseStatements(lines, idx, childIndent);
        idx = bodyRes.nextIdx;
        stmts.push({
          kind: 'forRange',
          varName,
          fromExpr,
          toExpr,
          stepExpr,
          body: bodyRes.stmts,
          line: ln.line,
        });
        continue;
      }
      throw new PineError('Invalid for loop syntax', ln.line);
    }

    // Tuple destructuring: [a, b, c] = expr
    if (first.type === 'lbrack') {
      let closeIdx = -1;
      for (let k = 1; k < toks.length; k++) {
        if (toks[k].type === 'rbrack') {
          closeIdx = k;
          break;
        }
      }
      if (closeIdx > 1 && toks[closeIdx + 1]?.type === 'op' && toks[closeIdx + 1]?.val === '=') {
        const targets: string[] = [];
        for (let k = 1; k < closeIdx; k++) {
          if (toks[k].type === 'ident') targets.push(toks[k].val);
        }
        const expr = new ExprParser(toks.slice(closeIdx + 2), ln.line).parseFull();
        stmts.push({ kind: 'tupleAssign', targets, expr, line: ln.line });
        idx++;
        continue;
      }
    }

    // Single-line or multi-line user function: foo(a, b) => [expr | block]
    const arrowIdx = toks.findIndex((t) => t.type === 'op' && t.val === '=>');
    const hasAssignBeforeArrow =
      arrowIdx > 0 && toks.slice(0, arrowIdx).some((t) => t.type === 'op' && (t.val === '=' || t.val === ':='));
    const hasRparenBeforeArrow =
      arrowIdx > 0 && toks.slice(0, arrowIdx).some((t) => t.type === 'rparen');
    if (arrowIdx > 0 && !hasAssignBeforeArrow && hasRparenBeforeArrow && first.type === 'ident' && toks[1]?.type === 'lparen') {
      const name = first.val;
      const params: string[] = [];
      for (let k = 2; k < arrowIdx; k++) {
        if (toks[k].type === 'rparen') break;
        if (toks[k].type === 'ident' && !TYPE_KEYWORDS.has(toks[k].val)) {
          params.push(toks[k].val);
        }
      }
      const afterArrow = toks.slice(arrowIdx + 1);
      if (afterArrow.length > 0) {
        const bodyExpr = new ExprParser(afterArrow, ln.line).parseFull();
        stmts.push({
          kind: 'funcDef',
          name,
          params,
          body: [{ kind: 'expr', expr: bodyExpr, line: ln.line }],
          line: ln.line,
        });
        idx++;
      } else {
        idx++;
        const childIndent = idx < lines.length && lines[idx].indent > ln.indent ? lines[idx].indent : ln.indent + 1;
        const bodyRes = parseStatements(lines, idx, childIndent);
        stmts.push({ kind: 'funcDef', name, params, body: bodyRes.stmts, line: ln.line });
        idx = bodyRes.nextIdx;
      }
      continue;
    }

    // Variable declaration / reassignment: [var] [type...] name =|:=|+=|-=|*=|/=|%= expr|switch|if
    let offset = 0;
    let isVar = false;
    if (toks[offset]?.type === 'ident' && (toks[offset].val === 'var' || toks[offset].val === 'varip')) {
      isVar = true;
      offset++;
    }
    while (toks[offset]?.type === 'ident' && TYPE_KEYWORDS.has(toks[offset].val) && toks[offset + 1]?.type === 'ident') {
      offset++;
    }
    const assignTok = toks[offset + 1];
    if (
      toks[offset]?.type === 'ident' &&
      assignTok?.type === 'op' &&
      (assignTok.val === '=' || assignTok.val === ':=' || COMPOUND_ASSIGN_OPS.has(assignTok.val))
    ) {
      const target = toks[offset].val;
      if (COMPOUND_ASSIGN_OPS.has(assignTok.val)) {
        const rhsExpr = new ExprParser(toks.slice(offset + 2), ln.line).parseFull();
        stmts.push({
          kind: 'assign',
          isVar: false,
          isReassign: true,
          target,
          expr: {
            kind: 'binary',
            op: assignTok.val[0],
            left: { kind: 'ident', name: target, line: ln.line },
            right: rhsExpr,
            line: ln.line,
          },
          line: ln.line,
        });
        idx++;
        continue;
      }
      const isReassign = assignTok.val === ':=';
      const rhsToks = toks.slice(offset + 2);
      if (rhsToks[0]?.type === 'ident' && (rhsToks[0].val === 'switch' || rhsToks[0].val === 'if')) {
        const block =
          rhsToks[0].val === 'switch'
            ? parseSwitchBlock(rhsToks, ln.indent, ln.line)
            : parseIfBlock(rhsToks, ln.indent, ln.line);
        stmts.push({ kind: 'assignBlock', isVar, isReassign, target, block, line: ln.line });
        continue;
      }
      const expr = new ExprParser(rhsToks, ln.line).parseFull();
      stmts.push({ kind: 'assign', isVar, isReassign, target, expr, line: ln.line });
      idx++;
      continue;
    }

    // Expression statement (e.g., indicator(), plot(), hline(), plotshape(), strategy.entry())
    const expr = new ExprParser(toks, ln.line).parseFull();
    stmts.push({ kind: 'expr', expr, line: ln.line });
    idx++;
  }

  return { stmts, nextIdx: idx };
}

// ============================================================
// Value helpers & Pine runtime objects
// ============================================================

interface PineRollingTimeWindow {
  __pineType: 'rollingTimeWindow';
  src: number[];
  timesMs: number[];
  durationMs: number;
  cond?: boolean[];
}

interface PineRollingBarsWindow {
  __pineType: 'rollingBarsWindow';
  src: number[];
  length: number;
  cond?: boolean[];
}

interface PineArrayObj {
  __pineType: 'array';
  items: Val[];
}

type PineObj = PineRollingTimeWindow | PineRollingBarsWindow | PineArrayObj;
type Val = number | string | boolean | null | Val[] | PineObj;

function isPineObj(v: unknown): v is PineObj {
  return typeof v === 'object' && v !== null && '__pineType' in v;
}

function isArraySeries(v: unknown): v is Val[] {
  return Array.isArray(v);
}

function calcStats(vals: number[], method: string): number {
  const n = vals.length;
  if (method === 'size') return n;
  if (n === 0) return method === 'sum' ? 0 : NaN;
  if (method === 'first') return vals[0];
  if (method === 'last') return vals[n - 1];
  if (method === 'sum') {
    let s = 0;
    for (let i = 0; i < n; i++) s += vals[i];
    return s;
  }
  if (method === 'avg') {
    let s = 0;
    for (let i = 0; i < n; i++) s += vals[i];
    return s / n;
  }
  if (method === 'max') {
    let m = -Infinity;
    for (let i = 0; i < n; i++) if (vals[i] > m) m = vals[i];
    return m;
  }
  if (method === 'min') {
    let m = Infinity;
    for (let i = 0; i < n; i++) if (vals[i] < m) m = vals[i];
    return m;
  }
  if (method === 'stdev') {
    let s = 0;
    for (let i = 0; i < n; i++) s += vals[i];
    const mean = s / n;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = vals[i] - mean;
      v += d * d;
    }
    return Math.sqrt(v / n);
  }
  if (method === 'median') {
    const sorted = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(n / 2);
    return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return NaN;
}

function evalRollingMethod(obj: PineRollingTimeWindow | PineRollingBarsWindow, method: string, barIdx: number | null): Val {
  const N = obj.src.length;
  const supported = new Set(['sum', 'avg', 'size', 'max', 'min', 'first', 'last', 'stdev', 'median']);
  if (!supported.has(method)) return null;

  if (obj.__pineType === 'rollingTimeWindow') {
    const { src, timesMs, durationMs, cond } = obj;
    if (barIdx !== null) {
      const endT = timesMs[barIdx];
      const vals: number[] = [];
      for (let j = barIdx; j >= 0; j--) {
        if (endT - timesMs[j] >= durationMs) break;
        if (cond && !cond[j]) continue;
        if (Number.isFinite(src[j])) vals.push(src[j]);
      }
      vals.reverse();
      return calcStats(vals, method);
    }
    const out = new Array<number>(N).fill(method === 'sum' || method === 'size' ? 0 : NaN);
    if (method === 'sum') {
      let start = 0;
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const active = !cond || Boolean(cond[i]);
        if (active && Number.isFinite(src[i])) sum += src[i];
        const curT = timesMs[i];
        while (start < i && curT - timesMs[start] >= durationMs) {
          const sActive = !cond || Boolean(cond[start]);
          if (sActive && Number.isFinite(src[start])) sum -= src[start];
          start++;
        }
        out[i] = sum;
      }
      return out;
    }
    let start = 0;
    for (let i = 0; i < N; i++) {
      const curT = timesMs[i];
      while (start < i && curT - timesMs[start] >= durationMs) start++;
      const vals: number[] = [];
      for (let j = start; j <= i; j++) {
        if (cond && !cond[j]) continue;
        if (Number.isFinite(src[j])) vals.push(src[j]);
      }
      out[i] = calcStats(vals, method);
    }
    return out;
  }

  // rollingBarsWindow
  const { src, length, cond } = obj;
  const maxLen = Math.max(0, Math.floor(length));
  if (barIdx !== null) {
    const vals: number[] = [];
    for (let j = barIdx; j >= 0 && vals.length < maxLen; j--) {
      if (cond && !cond[j]) continue;
      if (Number.isFinite(src[j])) vals.push(src[j]);
    }
    vals.reverse();
    return calcStats(vals, method);
  }
  const out = new Array<number>(N).fill(method === 'sum' || method === 'size' ? 0 : NaN);
  const windowVals: number[] = [];
  for (let i = 0; i < N; i++) {
    const active = !cond || Boolean(cond[i]);
    if (active && Number.isFinite(src[i])) {
      windowVals.push(src[i]);
      if (windowVals.length > maxLen) windowVals.shift();
    }
    out[i] = calcStats(windowVals, method);
  }
  return out;
}

interface ParsedTimeframeInfo {
  period: string;
  multiplier: number;
  seconds: number;
  isseconds: boolean;
  isminutes: boolean;
  isintraday: boolean;
  isdaily: boolean;
  isweekly: boolean;
  ismonthly: boolean;
  isdwm: boolean;
}

function parseIntervalInfo(interval: string | undefined, candles: Candle[]): ParsedTimeframeInfo {
  const mkSeconds = (sec: number): ParsedTimeframeInfo => {
    const s = Math.max(1, Math.round(sec));
    if (s < 60) {
      return {
        period: `${s}S`,
        multiplier: s,
        seconds: s,
        isseconds: true,
        isminutes: false,
        isintraday: true,
        isdaily: false,
        isweekly: false,
        ismonthly: false,
        isdwm: false,
      };
    }
    if (s < 86400) {
      const mins = Math.max(1, Math.round(s / 60));
      return {
        period: String(mins),
        multiplier: mins,
        seconds: mins * 60,
        isseconds: false,
        isminutes: true,
        isintraday: true,
        isdaily: false,
        isweekly: false,
        ismonthly: false,
        isdwm: false,
      };
    }
    if (s < 86400 * 7) {
      const days = Math.max(1, Math.round(s / 86400));
      return {
        period: days === 1 ? 'D' : `${days}D`,
        multiplier: days,
        seconds: days * 86400,
        isseconds: false,
        isminutes: false,
        isintraday: false,
        isdaily: true,
        isweekly: false,
        ismonthly: false,
        isdwm: true,
      };
    }
    if (s < 86400 * 28) {
      const weeks = Math.max(1, Math.round(s / (86400 * 7)));
      return {
        period: weeks === 1 ? 'W' : `${weeks}W`,
        multiplier: weeks,
        seconds: weeks * 86400 * 7,
        isseconds: false,
        isminutes: false,
        isintraday: false,
        isdaily: false,
        isweekly: true,
        ismonthly: false,
        isdwm: true,
      };
    }
    const months = Math.max(1, Math.round(s / (86400 * 30)));
    return {
      period: months === 1 ? 'M' : `${months}M`,
      multiplier: months,
      seconds: months * 86400 * 30,
      isseconds: false,
      isminutes: false,
      isintraday: false,
      isdaily: false,
      isweekly: false,
      ismonthly: true,
      isdwm: true,
    };
  };

  if (interval && interval.trim()) {
    const raw = interval.trim();
    const m = raw.match(/^(\d*)([smhHdDwWM])$/);
    if (m) {
      const mult = m[1] ? parseInt(m[1], 10) : 1;
      const unit = m[2];
      if (unit === 's' || unit === 'S') return mkSeconds(mult);
      if (unit === 'm') return mkSeconds(mult * 60);
      if (unit === 'h' || unit === 'H') return mkSeconds(mult * 3600);
      if (unit === 'd' || unit === 'D') return mkSeconds(mult * 86400);
      if (unit === 'w' || unit === 'W') return mkSeconds(mult * 86400 * 7);
      if (unit === 'M') return mkSeconds(mult * 86400 * 30);
    }
    if (/^\d+$/.test(raw)) {
      return mkSeconds(parseInt(raw, 10) * 60);
    }
  }

  if (candles.length >= 2) {
    const deltas: number[] = [];
    const limit = Math.min(candles.length - 1, 50);
    for (let i = 1; i <= limit; i++) {
      const d = candles[i].time - candles[i - 1].time;
      if (d > 0) deltas.push(d);
    }
    if (deltas.length > 0) {
      deltas.sort((a, b) => a - b);
      const med = deltas[Math.floor(deltas.length / 2)];
      return mkSeconds(med);
    }
  }

  return mkSeconds(3600);
}

function normalizePineTimeframeToInterval(tfRaw: string): { interval: string | null; seconds: number } {
  const s = tfRaw.trim();
  const map: Record<string, { interval: string; seconds: number }> = {
    '1': { interval: '1m', seconds: 60 },
    '1m': { interval: '1m', seconds: 60 },
    '3': { interval: '3m', seconds: 180 },
    '3m': { interval: '3m', seconds: 180 },
    '5': { interval: '5m', seconds: 300 },
    '5m': { interval: '5m', seconds: 300 },
    '15': { interval: '15m', seconds: 900 },
    '15m': { interval: '15m', seconds: 900 },
    '30': { interval: '30m', seconds: 1800 },
    '30m': { interval: '30m', seconds: 1800 },
    '60': { interval: '1h', seconds: 3600 },
    '1h': { interval: '1h', seconds: 3600 },
    '1H': { interval: '1h', seconds: 3600 },
    '120': { interval: '2h', seconds: 7200 },
    '2h': { interval: '2h', seconds: 7200 },
    '2H': { interval: '2h', seconds: 7200 },
    '240': { interval: '4h', seconds: 14400 },
    '4h': { interval: '4h', seconds: 14400 },
    '4H': { interval: '4h', seconds: 14400 },
    '360': { interval: '6h', seconds: 21600 },
    '6h': { interval: '6h', seconds: 21600 },
    '6H': { interval: '6h', seconds: 21600 },
    '720': { interval: '12h', seconds: 43200 },
    '12h': { interval: '12h', seconds: 43200 },
    '12H': { interval: '12h', seconds: 43200 },
    D: { interval: '1d', seconds: 86400 },
    '1D': { interval: '1d', seconds: 86400 },
    '1d': { interval: '1d', seconds: 86400 },
    d: { interval: '1d', seconds: 86400 },
    '3D': { interval: '3d', seconds: 259200 },
    '3d': { interval: '3d', seconds: 259200 },
    W: { interval: '1w', seconds: 604800 },
    '1W': { interval: '1w', seconds: 604800 },
    '1w': { interval: '1w', seconds: 604800 },
    w: { interval: '1w', seconds: 604800 },
    M: { interval: '1M', seconds: 2592000 },
    '1M': { interval: '1M', seconds: 2592000 },
  };
  if (map[s]) return map[s];
  return { interval: null, seconds: parseIntervalInfo(s, []).seconds };
}

const TA_ALIASES = new Set([
  'sma', 'ema', 'rma', 'wma', 'hma', 'vwma', 'alma', 'rsi', 'macd', 'bb', 'kc',
  'supertrend', 'atr', 'tr', 'stoch', 'cci', 'mfi', 'roc', 'mom', 'obv', 'vwap',
  'cum', 'dmi', 'highest', 'lowest', 'stdev', 'change', 'crossover', 'crossunder',
  'cross', 'pivothigh', 'pivotlow', 'valuewhen', 'barssince', 'rising', 'falling', 'linreg',
]);

const MATH_ALIASES = new Set([
  'abs', 'max', 'min', 'avg', 'sqrt', 'pow', 'log', 'round', 'floor', 'ceil', 'sign', 'sum',
]);

const IGNORED_VISUAL_FUNCS = new Set(['barcolor', 'plotcandle', 'hline', 'max_bars_back']);

const TABLE_CELL_SET_NAMED_KEYS: Record<string, string> = {
  'table.cell_set_text': 'text',
  'table.cell_set_bgcolor': 'bgcolor',
  'table.cell_set_text_color': 'text_color',
  'table.cell_set_text_size': 'text_size',
  'table.cell_set_text_halign': 'text_halign',
};

function isTransparentColor(c: Val): boolean {
  if (c === null || c === undefined || c === 'na' || c === '') return true;
  if (typeof c === 'string') {
    const ch0 = c.charCodeAt(0);
    if (ch0 === 35) {
      const len = c.length;
      if (len === 7 || len === 4) return false;
      if (len === 9) return c.charCodeAt(7) === 48 && c.charCodeAt(8) === 48;
    }
    if (ch0 === 114 && c.startsWith('rgba(')) {
      const comma = c.lastIndexOf(',');
      const close = c.lastIndexOf(')');
      if (comma !== -1 && close > comma) {
        const a = parseFloat(c.slice(comma + 1, close));
        return Number.isFinite(a) && a <= 0.001;
      }
    }
    const trim = c.trim();
    if (trim === '' || trim === 'na') return true;
    if (trim !== c) return isTransparentColor(trim);
    const rgba = trim.match(/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i);
    if (rgba && Number(rgba[1]) <= 0.001) return true;
    if (/^#[0-9a-f]{8}$/i.test(trim) && parseInt(trim.slice(7, 9), 16) === 0) return true;
  }
  return false;
}

function normLineStyle(s: Val): 'solid' | 'dashed' | 'dotted' {
  const str = String(s ?? '');
  if (str.includes('dashed')) return 'dashed';
  if (str.includes('dotted')) return 'dotted';
  return 'solid';
}

function normExtend(e: Val): 'none' | 'left' | 'right' | 'both' {
  const str = String(e ?? '');
  if (str.includes('both')) return 'both';
  if (str.includes('right')) return 'right';
  if (str.includes('left')) return 'left';
  return 'none';
}

function normXloc(x: Val): 'bar_index' | 'bar_time' {
  return String(x ?? '').includes('bar_time') ? 'bar_time' : 'bar_index';
}

function pruneOldest<T>(map: Map<string, T>, max: number) {
  while (map.size > max) {
    const firstKey = map.keys().next().value;
    if (firstKey === undefined) break;
    map.delete(firstKey);
  }
}

const PARSED_PINE_CACHE = new Map<string, Stmt[]>();
const MAX_PARSED_PINE_CACHE = 64;

function parsePineProgramCached(code: string): Stmt[] {
  const cached = PARSED_PINE_CACHE.get(code);
  if (cached) return cached;
  const lines = buildLogicalLines(code);
  const { stmts } = parseStatements(lines, 0, 0);
  if (PARSED_PINE_CACHE.size >= MAX_PARSED_PINE_CACHE) {
    const oldest = PARSED_PINE_CACHE.keys().next().value;
    if (oldest !== undefined) PARSED_PINE_CACHE.delete(oldest);
  }
  PARSED_PINE_CACHE.set(code, stmts);
  return stmts;
}

const MAX_REQ_TF_CACHE = 128;
const requestedTfsCache = new Map<string, string[]>();

export function extractRequestedTimeframes(
  code: string,
  inputOverrides?: Record<string, string | number | boolean>
): string[] {
  const cacheKey = `${code}\0${stableSerialize(inputOverrides)}`;
  const cached = requestedTfsCache.get(cacheKey);
  if (cached) {
    requestedTfsCache.delete(cacheKey);
    requestedTfsCache.set(cacheKey, cached);
    return cached.slice();
  }
  const result = new Set<string>();
  try {
    const stmts = parsePineProgramCached(code);
    const tfVarMap = new Map<string, string>();
    const extractTfFromExpr = (e: Expr | undefined): string | undefined => {
      if (!e) return undefined;
      if (e.kind === 'str' && e.val.trim()) return e.val.trim();
      if (
        e.kind === 'call' &&
        (e.name === 'input.timeframe' || e.name === 'input.string')
      ) {
        const defExpr = e.namedArgs.defval ?? e.posArgs[0];
        if (defExpr && defExpr.kind === 'str' && defExpr.val.trim()) {
          return defExpr.val.trim();
        }
      }
      if (e.kind === 'ternary') {
        return extractTfFromExpr(e.thenE) ?? extractTfFromExpr(e.elseE);
      }
      if (e.kind === 'binary') {
        return extractTfFromExpr(e.left) ?? extractTfFromExpr(e.right);
      }
      return undefined;
    };
    for (const s of stmts) {
      if (s.kind !== 'assign') continue;
      const override = inputOverrides?.[s.target];
      if (typeof override === 'string' && override.trim()) {
        tfVarMap.set(s.target, override.trim());
        continue;
      }
      const tfFound = extractTfFromExpr(s.expr);
      if (tfFound) tfVarMap.set(s.target, tfFound);
    }
    const scanExpr = (e: Expr | undefined) => {
      if (!e) return;
      if (e.kind === 'call') {
        if (e.name === 'request.security' || e.name === 'security') {
          const tfExpr = e.namedArgs.timeframe ?? e.posArgs[1];
          const tfRaw =
            tfExpr?.kind === 'str'
              ? tfExpr.val
              : tfExpr?.kind === 'ident'
              ? tfVarMap.get(tfExpr.name)
              : undefined;
          if (tfRaw && tfRaw.trim()) {
            const norm = normalizePineTimeframeToInterval(tfRaw);
            if (norm.interval) result.add(norm.interval);
          }
        }
        e.posArgs.forEach(scanExpr);
        Object.values(e.namedArgs).forEach(scanExpr);
      } else if (e.kind === 'binary') {
        scanExpr(e.left);
        scanExpr(e.right);
      } else if (e.kind === 'ternary') {
        scanExpr(e.cond);
        scanExpr(e.thenE);
        scanExpr(e.elseE);
      } else if (e.kind === 'unary') {
        scanExpr(e.arg);
      } else if (e.kind === 'index') {
        scanExpr(e.target);
        scanExpr(e.offset);
      } else if (e.kind === 'array') {
        e.items.forEach(scanExpr);
      } else if (e.kind === 'methodCall') {
        scanExpr(e.target);
        e.posArgs.forEach(scanExpr);
        Object.values(e.namedArgs).forEach(scanExpr);
      }
    };
    const scanStmts = (list: Stmt[]) => {
      for (const s of list) {
        if (s.kind === 'expr' || s.kind === 'assign' || s.kind === 'tupleAssign') {
          scanExpr(s.expr);
        } else if (s.kind === 'assignBlock') {
          scanStmts([s.block]);
        } else if (s.kind === 'funcDef') {
          scanStmts(s.body);
        } else if (s.kind === 'if') {
          s.branches.forEach((b) => {
            scanExpr(b.cond ?? undefined);
            scanStmts(b.body);
          });
        } else if (s.kind === 'switch') {
          scanExpr(s.subject ?? undefined);
          s.cases.forEach((c) => {
            scanExpr(c.match ?? undefined);
            scanStmts(c.body);
          });
        } else if (s.kind === 'forRange') {
          scanExpr(s.fromExpr);
          scanExpr(s.toExpr);
          scanExpr(s.stepExpr ?? undefined);
          scanStmts(s.body);
        } else if (s.kind === 'forIn') {
          scanExpr(s.iterExpr);
          scanStmts(s.body);
        }
      }
    };
    scanStmts(stmts);
  } catch {
    return [];
  }
  const out = Array.from(result);
  requestedTfsCache.set(cacheKey, out);
  if (requestedTfsCache.size > MAX_REQ_TF_CACHE) {
    const oldest = requestedTfsCache.keys().next().value;
    if (oldest !== undefined) requestedTfsCache.delete(oldest);
  }
  return out.slice();
}

function resampleCandlesToTimeframe(candles: Candle[], targetSec: number): Candle[] {
  if (candles.length === 0 || !Number.isFinite(targetSec) || targetSec <= 0) return [];
  const out: Candle[] = [];
  let curBucket = -1;
  let curCandle: Candle | null = null;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const bucket = Math.floor(c.time / targetSec) * targetSec;
    if (bucket !== curBucket || !curCandle) {
      if (curCandle) out.push(curCandle);
      curBucket = bucket;
      curCandle = {
        time: bucket,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      };
    } else {
      if (c.high > curCandle.high) curCandle.high = c.high;
      if (c.low < curCandle.low) curCandle.low = c.low;
      curCandle.close = c.close;
      curCandle.volume += c.volume;
    }
  }
  if (curCandle) out.push(curCandle);
  return out;
}

interface ParsedSessionSegment {
  startMin: number;
  endMin: number;
  days: Set<number>; // Pine convention: 1=Sun, 2=Mon, ..., 7=Sat
}

const MAX_SESSION_SPEC_CACHE = 128;
const sessionSpecCache = new Map<string, ParsedSessionSegment[]>();

function parsePineSessionSpec(sessionStr: string): ParsedSessionSegment[] {
  const raw = sessionStr.trim();
  if (!raw) return [];
  const cached = sessionSpecCache.get(raw);
  if (cached) return cached;
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return [];

  // Check if trailing segment has :days suffix to inherit
  const lastColon = parts[parts.length - 1].indexOf(':');
  const trailingDaysStr = lastColon >= 0 ? parts[parts.length - 1].slice(lastColon + 1).trim() : '';

  const parseDaysSet = (daysStr: string): Set<number> => {
    const s = new Set<number>();
    if (!daysStr) {
      for (let d = 1; d <= 7; d++) s.add(d);
      return s;
    }
    for (const ch of daysStr) {
      const n = Number(ch);
      if (n >= 1 && n <= 7) s.add(n);
    }
    if (s.size === 0) {
      for (let d = 1; d <= 7; d++) s.add(d);
    }
    return s;
  };

  const segments: ParsedSessionSegment[] = [];
  for (const part of parts) {
    const cIdx = part.indexOf(':');
    const rangePart = (cIdx >= 0 ? part.slice(0, cIdx) : part).trim();
    const daysPart = cIdx >= 0 ? part.slice(cIdx + 1).trim() : trailingDaysStr;
    const m = rangePart.match(/^(\d{2})(\d{2})-(\d{2})(\d{2})$/);
    if (!m) continue;
    const sh = parseInt(m[1], 10);
    const sm = parseInt(m[2], 10);
    const eh = parseInt(m[3], 10);
    const em = parseInt(m[4], 10);
    if (sh > 24 || eh > 24 || sm >= 60 || em >= 60) continue;
    segments.push({
      startMin: (sh % 24) * 60 + sm,
      endMin: (eh % 24) * 60 + em,
      days: parseDaysSet(daysPart),
    });
  }
  if (sessionSpecCache.size >= MAX_SESSION_SPEC_CACHE) {
    const oldest = sessionSpecCache.keys().next().value;
    if (oldest !== undefined) sessionSpecCache.delete(oldest);
  }
  sessionSpecCache.set(raw, segments);
  return segments;
}

interface PineDateParts {
  year: number;
  month: number;
  dayofmonth: number;
  dayofweek: number;
  hour: number;
  minute: number;
  second: number;
}

const IANA_BUCKET_MS = 1_800_000;
const IANA_FMT_CACHE = new Map<string, Intl.DateTimeFormat | null>();
const IANA_OFFSET_CACHE = new Map<string, Map<number, number>>();
const MAX_IANA_OFFSET_ENTRIES = 20000;

function getIanaOffsetMs(tz: string, ms: number): number {
  let fmt = IANA_FMT_CACHE.get(tz);
  if (fmt === undefined) {
    try {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      fmt = null;
    }
    IANA_FMT_CACHE.set(tz, fmt);
  }
  if (!fmt) return 0;

  let tzMap = IANA_OFFSET_CACHE.get(tz);
  if (!tzMap) {
    tzMap = new Map<number, number>();
    IANA_OFFSET_CACHE.set(tz, tzMap);
  }
  const bucket = Math.floor(ms / IANA_BUCKET_MS);
  const cached = tzMap.get(bucket);
  if (cached !== undefined) return cached;

  const probeMs = bucket * IANA_BUCKET_MS;
  const parts = fmt.formatToParts(new Date(probeMs));
  let y = 1970;
  let m = 1;
  let d = 1;
  let hr = 0;
  let mn = 0;
  let sc = 0;
  for (const p of parts) {
    if (p.type === 'year') y = parseInt(p.value, 10) || y;
    else if (p.type === 'month') m = parseInt(p.value, 10) || m;
    else if (p.type === 'day') d = parseInt(p.value, 10) || d;
    else if (p.type === 'hour') hr = (parseInt(p.value, 10) || 0) % 24;
    else if (p.type === 'minute') mn = parseInt(p.value, 10) || 0;
    else if (p.type === 'second') sc = parseInt(p.value, 10) || 0;
  }
  const offsetMs = Date.UTC(y, m - 1, d, hr, mn, sc) - probeMs;
  if (tzMap.size >= MAX_IANA_OFFSET_ENTRIES) tzMap.clear();
  tzMap.set(bucket, offsetMs);
  return offsetMs;
}

function makePineDatePartsExtractor(tzRaw: string): (ms: number) => PineDateParts {
  const tz = tzRaw.trim();
  if (!tz || tz.toUpperCase() === 'UTC' || tz.toUpperCase() === 'GMT' || tz.toUpperCase() === 'Z') {
    return (ms: number) => {
      const d = new Date(ms);
      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        dayofmonth: d.getUTCDate(),
        dayofweek: d.getUTCDay() + 1,
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        second: d.getUTCSeconds(),
      };
    };
  }
  const fixedMatch = tz.toUpperCase().match(/^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/);
  if (fixedMatch) {
    const sign = fixedMatch[1] === '-' ? -1 : 1;
    const offsetMs =
      sign * ((parseInt(fixedMatch[2], 10) || 0) * 60 + (parseInt(fixedMatch[3] ?? '0', 10) || 0)) * 60 * 1000;
    return (ms: number) => {
      const d = new Date(ms + offsetMs);
      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        dayofmonth: d.getUTCDate(),
        dayofweek: d.getUTCDay() + 1,
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        second: d.getUTCSeconds(),
      };
    };
  }
  return (ms: number) => {
    const offsetMs = getIanaOffsetMs(tz, ms);
    const d = new Date(ms + offsetMs);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      dayofmonth: d.getUTCDate(),
      dayofweek: d.getUTCDay() + 1,
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
    };
  };
}

const MAX_TZ_EXTRACTOR_CACHE = 64;
const tzExtractorCache = new Map<string, (ms: number) => { pineDay: number; curMin: number }>();

function makePineTimezoneExtractor(tzRaw: string): (ms: number) => { pineDay: number; curMin: number } {
  const tz = tzRaw.trim();
  const key = tz.toUpperCase() || 'UTC';
  const cached = tzExtractorCache.get(key);
  if (cached) return cached;
  let fn: (ms: number) => { pineDay: number; curMin: number };
  if (!tz || key === 'UTC' || key === 'GMT' || key === 'Z') {
    fn = (ms: number) => {
      const d = new Date(ms);
      return { pineDay: d.getUTCDay() + 1, curMin: d.getUTCHours() * 60 + d.getUTCMinutes() };
    };
  } else {
    const fixedMatch = key.match(/^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/);
    if (fixedMatch) {
      const sign = fixedMatch[1] === '-' ? -1 : 1;
      const offsetMs = sign * ((parseInt(fixedMatch[2], 10) || 0) * 60 + (parseInt(fixedMatch[3] ?? '0', 10) || 0)) * 60 * 1000;
      fn = (ms: number) => {
        const d = new Date(ms + offsetMs);
        return { pineDay: d.getUTCDay() + 1, curMin: d.getUTCHours() * 60 + d.getUTCMinutes() };
      };
    } else {
      fn = (ms: number) => {
        const offsetMs = getIanaOffsetMs(tz, ms);
        const d = new Date(ms + offsetMs);
        return { pineDay: d.getUTCDay() + 1, curMin: d.getUTCHours() * 60 + d.getUTCMinutes() };
      };
    }
  }
  if (tzExtractorCache.size >= MAX_TZ_EXTRACTOR_CACHE) {
    const oldest = tzExtractorCache.keys().next().value;
    if (oldest !== undefined) tzExtractorCache.delete(oldest);
  }
  tzExtractorCache.set(key, fn);
  return fn;
}

function isTimestampInPineSession(
  ms: number,
  segments: ParsedSessionSegment[],
  extractLocal: (ms: number) => { pineDay: number; curMin: number }
): boolean {
  if (segments.length === 0) return false;
  const { pineDay, curMin } = extractLocal(ms);
  const prevPineDay = pineDay === 1 ? 7 : pineDay - 1;
  for (const seg of segments) {
    if (seg.startMin === seg.endMin) {
      if (seg.days.has(pineDay)) return true;
    } else if (seg.startMin < seg.endMin) {
      if (seg.days.has(pineDay) && curMin >= seg.startMin && curMin < seg.endMin) return true;
    } else {
      // Overnight session (e.g. 2200-0600)
      if ((seg.days.has(pineDay) && curMin >= seg.startMin) || (seg.days.has(prevPineDay) && curMin < seg.endMin)) {
        return true;
      }
    }
  }
  return false;
}

const KNOWN_FOREX_PAIRS = new Set([
  'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD',
  'EURJPY', 'GBPJPY', 'EURGBP', 'AUDJPY', 'CADJPY', 'CHFJPY', 'NZDJPY',
  'EURAUD', 'EURCAD', 'EURCHF', 'EURNZD', 'GBPAUD', 'GBPCAD', 'GBPCHF', 'GBPNZD',
  'AUDCAD', 'AUDCHF', 'AUDNZD', 'CADCHF', 'NZDCAD', 'NZDCHF',
]);

const KNOWN_COMMODITIES = new Set([
  'XAUUSD', 'XAGUSD', 'GC1!', 'USOIL', 'UKOIL', 'XPTUSD', 'XPDUSD', 'COPPER', 'NGAS', 'RBOB',
]);

function parseSyminfo(symbol: string | undefined, candles: Candle[]) {
  const raw = (symbol || '').trim().toUpperCase();
  let prefix = '';
  let ticker = raw;
  const colonIdx = raw.indexOf(':');
  if (colonIdx !== -1) {
    prefix = raw.slice(0, colonIdx);
    ticker = raw.slice(colonIdx + 1);
  }

  let type = 'crypto';
  let volumetype = 'base';
  let currency = 'USDT';
  let basecurrency = 'BTC';

  if (!ticker) {
    ticker = 'BTCUSDT';
    prefix = prefix || 'BINANCE';
  } else if (KNOWN_COMMODITIES.has(ticker)) {
    type = 'commodity';
    volumetype = 'base';
    prefix = prefix || 'COMEX';
    currency = 'USD';
    basecurrency = ticker.replace(/USD$|1!$/, '') || ticker;
  } else if (KNOWN_FOREX_PAIRS.has(ticker)) {
    type = 'forex';
    volumetype = 'tick';
    prefix = prefix || 'FX';
    basecurrency = ticker.slice(0, 3);
    currency = ticker.slice(3, 6);
  } else {
    const cryptoQuotes = ['USDT', 'USDC', 'BUSD', 'FDUSD', 'TUSD', 'BTC', 'ETH', 'BNB'];
    const matchedQuote = cryptoQuotes.find((q) => ticker.length > q.length && ticker.endsWith(q));
    if (matchedQuote) {
      type = 'crypto';
      volumetype = 'base';
      prefix = prefix || 'BINANCE';
      currency = matchedQuote;
      basecurrency = ticker.slice(0, -matchedQuote.length);
    } else {
      type = 'stock';
      volumetype = 'base';
      prefix = prefix || 'NASDAQ';
      currency = 'USD';
      basecurrency = ticker;
    }
  }

  const lastPrice = candles.length > 0 ? candles[candles.length - 1].close : 100;
  const mintick =
    type === 'forex'
      ? currency === 'JPY' ? 0.001 : 0.00001
      : lastPrice >= 1000 ? 0.01 : lastPrice >= 1 ? 0.001 : 0.000001;

  return {
    tickerid: `${prefix}:${ticker}`,
    ticker,
    prefix,
    root: ticker,
    type,
    volumetype,
    currency,
    basecurrency,
    mintick,
    pointvalue: 1,
  };
}

const USD_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.36,
  JPY: 150,
  HKD: 7.8,
  CNY: 7.25,
  NZD: 1.65,
  RUB: 90,
  AUD: 1.52,
  CHF: 0.88,
  VND: 25400,
};

const USD_STABLECOINS = new Set(['USD', 'USDT', 'USDC', 'BUSD', 'FDUSD', 'TUSD', 'DAI']);

function currencyRate(fromRaw: string, toRaw: string): number {
  const from = fromRaw.trim().toUpperCase().replace(/^CURRENCY\./, '');
  const to = toRaw.trim().toUpperCase().replace(/^CURRENCY\./, '');
  if (!to || to === 'NONE' || from === to) return 1;
  if (USD_STABLECOINS.has(from) && USD_STABLECOINS.has(to)) return 1;
  const normFrom = USD_STABLECOINS.has(from) ? 'USD' : from;
  const normTo = USD_STABLECOINS.has(to) ? 'USD' : to;
  if (normFrom === normTo) return 1;
  const fromRate = USD_RATES[normFrom];
  const toRate = USD_RATES[normTo];
  if (fromRate && toRate) return toRate / fromRate;
  return 1;
}

function toNum(v: Val): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined) return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function toBool(v: Val): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'string') return v.length > 0;
  return false;
}

function isNaVal(v: Val): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'number') return !Number.isFinite(v);
  return false;
}

function asNumArray(v: Val, len: number): number[] {
  if (Array.isArray(v)) {
    return v.map((x) => toNum(x));
  }
  return new Array<number>(len).fill(toNum(v));
}

function asAnyArray(v: Val, len: number): Val[] {
  if (Array.isArray(v)) return v;
  return new Array<Val>(len).fill(v);
}

function asStrArray(v: Val, len: number, fallback: string): string[] {
  if (Array.isArray(v)) {
    return v.map((x) => (typeof x === 'string' && x ? x : fallback));
  }
  const s = typeof v === 'string' && v ? v : fallback;
  return new Array<string>(len).fill(s);
}

function asBoolArray(v: Val, len: number): boolean[] {
  if (Array.isArray(v)) return v.map((x) => toBool(x));
  return new Array<boolean>(len).fill(toBool(v));
}

// ============================================================
// Header Parser (used by Settings modal & Legend without candles)
// ============================================================

type PineHeaderResult = {
  title: string;
  shortTitle: string;
  overlay: boolean;
  isStrategy: boolean;
  precision?: number;
  format?: 'price' | 'volume' | 'percent';
  inputs: PineInputDef[];
  alertConditions: PineAlertConditionMeta[];
  hasAlertCalls: boolean;
  plotTitles: string[];
};

const PARSED_HEADER_CACHE = new Map<string, PineHeaderResult>();
const MAX_PARSED_HEADER_CACHE = 64;

export function parsePineHeader(code: string): PineHeaderResult {
  const cached = PARSED_HEADER_CACHE.get(code);
  if (cached) {
    PARSED_HEADER_CACHE.delete(code);
    PARSED_HEADER_CACHE.set(code, cached);
    return cached;
  }
  let title = 'Pine Script';
  let shortTitle = '';
  let overlay = true;
  let isStrategy = false;
  let precision: number | undefined;
  let format: 'price' | 'volume' | 'percent' | undefined;
  const inputs: PineInputDef[] = [];
  const alertConditions: PineAlertConditionMeta[] = [];
  let hasAlertCalls = false;
  const plotTitles: string[] = [];

  try {
    const lines = buildLogicalLines(code);
    const { stmts } = parseStatements(lines, 0, 0);

    const strConsts: Record<string, string> = {};
    const isInputCallName = (name: string) => name === 'input' || name.startsWith('input.');
    const usedInputIds = new Set<string>();
    const allocInputId = (preferred?: string): string => {
      if (preferred) {
        if (!usedInputIds.has(preferred)) {
          usedInputIds.add(preferred);
          return preferred;
        }
        let seq = 2;
        while (usedInputIds.has(`${preferred}_${seq}`)) seq++;
        const id = `${preferred}_${seq}`;
        usedInputIds.add(id);
        return id;
      }
      let seq = inputs.length + 1;
      while (usedInputIds.has(`input_${seq}`)) seq++;
      const id = `input_${seq}`;
      usedInputIds.add(id);
      return id;
    };
    const scanExprForInputs = (e: Expr | undefined, assignTarget?: string): void => {
      if (!e) return;
      if (e.kind === 'call') {
        if (isInputCallName(e.name)) {
          const def = extractInputDef(allocInputId(assignTarget), e, evalLiteral);
          if (def) inputs.push(def);
          return;
        }
        e.posArgs.forEach((a) => scanExprForInputs(a));
        Object.values(e.namedArgs).forEach((a) => scanExprForInputs(a));
      } else if (e.kind === 'ternary') {
        scanExprForInputs(e.cond);
        scanExprForInputs(e.thenE, assignTarget);
        scanExprForInputs(e.elseE, assignTarget);
      } else if (e.kind === 'binary') {
        scanExprForInputs(e.left, assignTarget);
        scanExprForInputs(e.right, assignTarget);
      } else if (e.kind === 'unary') {
        scanExprForInputs(e.arg, assignTarget);
      } else if (e.kind === 'index') {
        scanExprForInputs(e.target);
        scanExprForInputs(e.offset);
      } else if (e.kind === 'methodCall') {
        scanExprForInputs(e.target);
        e.posArgs.forEach((a) => scanExprForInputs(a));
        Object.values(e.namedArgs).forEach((a) => scanExprForInputs(a));
      } else if (e.kind === 'array') {
        e.items.forEach((a) => scanExprForInputs(a));
      }
    };
    const evalLiteral = (e: Expr | undefined): Val => {
      if (!e) return null;
      if (e.kind === 'num') return e.val;
      if (e.kind === 'str') return e.val;
      if (e.kind === 'bool') return e.val;
      if (e.kind === 'color') return e.val;
      if (e.kind === 'na') return null;
      if (e.kind === 'unary' && e.op === '-') {
        const inner = evalLiteral(e.arg);
        return typeof inner === 'number' ? -inner : null;
      }
      if (e.kind === 'ident') {
        if (e.name in strConsts) return strConsts[e.name];
        if (e.name.startsWith('color.')) {
          return NAMED_COLORS[e.name.slice(6)] ?? '#2962FF';
        }
        return e.name;
      }
      if (e.kind === 'array') {
        return e.items.map((it) => evalLiteral(it));
      }
      if (e.kind === 'call') {
        if (e.name === 'color.new') {
          const c = String(evalLiteral(e.namedArgs.color ?? e.posArgs[0]) ?? '#2962FF');
          const t = Number(evalLiteral(e.namedArgs.transp ?? e.posArgs[1]) ?? 0);
          return applyColorTransparency(c, Number.isFinite(t) ? t : 0);
        }
        if (e.name === 'color.rgb') {
          const r = Number(evalLiteral(e.namedArgs.red ?? e.posArgs[0]) ?? 0);
          const g = Number(evalLiteral(e.namedArgs.green ?? e.posArgs[1]) ?? 0);
          const b = Number(evalLiteral(e.namedArgs.blue ?? e.posArgs[2]) ?? 0);
          const t = Number(evalLiteral(e.namedArgs.transp ?? e.posArgs[3]) ?? 0);
          const alpha = Math.max(0, Math.min(1, 1 - (Number.isFinite(t) ? t : 0) / 100));
          return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha.toFixed(2)})`;
        }
      }
      return null;
    };

    const scanExprForAlerts = (e: Expr | undefined) => {
      if (!e) return;
      if (e.kind === 'call') {
        if (e.name === 'alertcondition') {
          const titleRaw = evalLiteral(e.namedArgs.title ?? e.posArgs[1]);
          const msgRaw = evalLiteral(e.namedArgs.message ?? e.posArgs[2]);
          const condTitle =
            typeof titleRaw === 'string' && titleRaw.trim()
              ? titleRaw.trim()
              : `Alert condition ${alertConditions.length + 1}`;
          const condMsg =
            typeof msgRaw === 'string' && msgRaw.trim() ? msgRaw.trim() : condTitle;
          alertConditions.push({
            index: alertConditions.length,
            title: condTitle,
            message: condMsg,
          });
        } else if (e.name === 'alert') {
          hasAlertCalls = true;
        } else if (e.name === 'plot') {
          const disp = e.namedArgs.display;
          const dispStr = disp ? String(evalLiteral(disp) ?? '') : '';
          if (dispStr !== 'display.none') {
            const pTitleRaw = evalLiteral(e.namedArgs.title ?? e.posArgs[1]);
            const pTitle =
              typeof pTitleRaw === 'string' && pTitleRaw.trim()
                ? pTitleRaw.trim()
                : `Plot ${plotTitles.length + 1}`;
            plotTitles.push(pTitle);
          }
        }
        e.posArgs.forEach(scanExprForAlerts);
        Object.values(e.namedArgs).forEach(scanExprForAlerts);
      } else if (e.kind === 'binary') {
        scanExprForAlerts(e.left);
        scanExprForAlerts(e.right);
      } else if (e.kind === 'ternary') {
        scanExprForAlerts(e.cond);
        scanExprForAlerts(e.thenE);
        scanExprForAlerts(e.elseE);
      } else if (e.kind === 'unary') {
        scanExprForAlerts(e.arg);
      } else if (e.kind === 'index') {
        scanExprForAlerts(e.target);
        scanExprForAlerts(e.offset);
      } else if (e.kind === 'methodCall') {
        scanExprForAlerts(e.target);
        e.posArgs.forEach(scanExprForAlerts);
        Object.values(e.namedArgs).forEach(scanExprForAlerts);
      }
    };

    const scanStmts = (list: Stmt[], isTop: boolean) => {
      for (const s of list) {
        if (isTop && s.kind === 'expr' && s.expr.kind === 'call') {
          const cname = s.expr.name;
          if (cname === 'indicator' || cname === 'study' || cname === 'strategy') {
            isStrategy = cname === 'strategy';
            const tArg = s.expr.namedArgs.title ?? s.expr.posArgs[0];
            const stArg = s.expr.namedArgs.shorttitle ?? s.expr.posArgs[1];
            const ovArg = s.expr.namedArgs.overlay;
            const tv = evalLiteral(tArg);
            if (typeof tv === 'string' && tv.trim()) title = tv.trim();
            const stv = evalLiteral(stArg);
            if (typeof stv === 'string' && stv.trim()) shortTitle = stv.trim();
            if (ovArg !== undefined) {
              overlay = Boolean(evalLiteral(ovArg));
            } else {
              overlay = false;
            }
            const precVal = evalLiteral(s.expr.namedArgs.precision);
            if (typeof precVal === 'number' && Number.isFinite(precVal)) {
              precision = Math.max(0, Math.min(8, Math.round(precVal)));
            }
            const fmtVal = evalLiteral(s.expr.namedArgs.format);
            if (fmtVal === 'format.volume') format = 'volume';
            else if (fmtVal === 'format.percent') format = 'percent';
            else if (fmtVal === 'format.price') format = 'price';
          }
        }
        if (s.kind === 'import') continue;
        if (isTop && s.kind === 'assign' && s.expr.kind === 'str') {
          strConsts[s.target] = s.expr.val;
        }
        if (isTop && s.kind === 'assign') {
          scanExprForInputs(s.expr, s.target);
        } else if (isTop && s.kind === 'expr') {
          scanExprForInputs(s.expr);
        }
        if (s.kind === 'expr' || s.kind === 'assign' || s.kind === 'tupleAssign') {
          scanExprForAlerts(s.expr);
        } else if (s.kind === 'assignBlock') {
          scanStmts([s.block], false);
        } else if (s.kind === 'if') {
          s.branches.forEach((b) => {
            scanExprForAlerts(b.cond ?? undefined);
            scanStmts(b.body, false);
          });
        } else if (s.kind === 'switch') {
          scanExprForAlerts(s.subject ?? undefined);
          s.cases.forEach((c) => {
            scanExprForAlerts(c.match ?? undefined);
            scanStmts(c.body, false);
          });
        } else if (s.kind === 'forRange') {
          scanExprForAlerts(s.fromExpr);
          scanExprForAlerts(s.toExpr);
          scanExprForAlerts(s.stepExpr ?? undefined);
          scanStmts(s.body, false);
        } else if (s.kind === 'forIn') {
          scanExprForAlerts(s.iterExpr);
          scanStmts(s.body, false);
        }
      }
    };

    scanStmts(stmts, true);
  } catch {
    // Return best-effort defaults
  }

  const parsedHeader: PineHeaderResult = {
    title,
    shortTitle: shortTitle || title,
    overlay,
    isStrategy,
    precision,
    format,
    inputs,
    alertConditions,
    hasAlertCalls,
    plotTitles,
  };
  PARSED_HEADER_CACHE.set(code, parsedHeader);
  if (PARSED_HEADER_CACHE.size > MAX_PARSED_HEADER_CACHE) {
    const firstKey = PARSED_HEADER_CACHE.keys().next().value;
    if (firstKey !== undefined) PARSED_HEADER_CACHE.delete(firstKey);
  }
  return parsedHeader;
}

function extractInputDef(
  id: string,
  call: Extract<Expr, { kind: 'call' }>,
  evalLiteral: (e: Expr | undefined) => Val
): PineInputDef | null {
  const n = call.name;
  if (!n.startsWith('input.') && n !== 'input') return null;

  const defExpr = call.namedArgs.defval ?? call.posArgs[0];
  const titleExpr = call.namedArgs.title ?? call.posArgs[1];
  const defVal = evalLiteral(defExpr);
  const titleStr = typeof evalLiteral(titleExpr) === 'string' ? String(evalLiteral(titleExpr)) : id;
  const groupRaw = evalLiteral(call.namedArgs.group);
  const group = typeof groupRaw === 'string' && groupRaw.trim() ? groupRaw.trim() : undefined;
  const inlineRaw = evalLiteral(call.namedArgs.inline);
  const inline = typeof inlineRaw === 'string' && inlineRaw.trim() ? inlineRaw.trim() : undefined;
  const tooltipRaw = evalLiteral(call.namedArgs.tooltip);
  const tooltip = typeof tooltipRaw === 'string' && tooltipRaw.trim() ? tooltipRaw.trim() : undefined;
  const extra = {
    ...(group ? { group } : {}),
    ...(inline ? { inline } : {}),
    ...(tooltip ? { tooltip } : {}),
  };

  if (n === 'input.int') {
    return {
      id,
      title: titleStr,
      type: 'int',
      defaultValue: typeof defVal === 'number' ? Math.round(defVal) : 14,
      minval: typeof evalLiteral(call.namedArgs.minval) === 'number' ? Number(evalLiteral(call.namedArgs.minval)) : undefined,
      maxval: typeof evalLiteral(call.namedArgs.maxval) === 'number' ? Number(evalLiteral(call.namedArgs.maxval)) : undefined,
      step: typeof evalLiteral(call.namedArgs.step) === 'number' ? Number(evalLiteral(call.namedArgs.step)) : 1,
      ...extra,
    };
  }
  if (n === 'input.float') {
    return {
      id,
      title: titleStr,
      type: 'float',
      defaultValue: typeof defVal === 'number' ? defVal : 1.0,
      minval: typeof evalLiteral(call.namedArgs.minval) === 'number' ? Number(evalLiteral(call.namedArgs.minval)) : undefined,
      maxval: typeof evalLiteral(call.namedArgs.maxval) === 'number' ? Number(evalLiteral(call.namedArgs.maxval)) : undefined,
      step: typeof evalLiteral(call.namedArgs.step) === 'number' ? Number(evalLiteral(call.namedArgs.step)) : 0.1,
      ...extra,
    };
  }
  if (n === 'input.bool') {
    return {
      id,
      title: titleStr,
      type: 'bool',
      defaultValue: typeof defVal === 'boolean' ? defVal : true,
      ...extra,
    };
  }
  if (n === 'input.source') {
    const srcName = typeof defVal === 'string' ? defVal : 'close';
    return {
      id,
      title: titleStr,
      type: 'source',
      defaultValue: ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'].includes(srcName) ? srcName : 'close',
      options: ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'],
      ...extra,
    };
  }
  if (n === 'input.color') {
    return {
      id,
      title: titleStr,
      type: 'color',
      defaultValue: typeof defVal === 'string' ? defVal : '#2962FF',
      ...extra,
    };
  }
  if (n === 'input.session') {
    return {
      id,
      title: titleStr,
      type: 'string',
      defaultValue: typeof defVal === 'string' ? defVal : '0900-1700',
      ...extra,
    };
  }
  if (n === 'input.timeframe') {
    return {
      id,
      title: titleStr,
      type: 'string',
      defaultValue: typeof defVal === 'string' ? defVal : '',
      ...extra,
    };
  }
  if (n === 'input.string') {
    const opts = evalLiteral(call.namedArgs.options ?? call.posArgs[2]);
    return {
      id,
      title: titleStr,
      type: 'string',
      defaultValue: typeof defVal === 'string' ? defVal : '',
      options: Array.isArray(opts) ? opts.map((x) => String(x)) : undefined,
      ...extra,
    };
  }
  // Legacy input()
  if (typeof defVal === 'boolean') {
    return { id, title: titleStr, type: 'bool', defaultValue: defVal, ...extra };
  }
  if (typeof defVal === 'number') {
    return {
      id,
      title: titleStr,
      type: Number.isInteger(defVal) ? 'int' : 'float',
      defaultValue: defVal,
      ...extra,
    };
  }
  if (typeof defVal === 'string') {
    if (['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'].includes(defVal)) {
      return {
        id,
        title: titleStr,
        type: 'source',
        defaultValue: defVal,
        options: ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'],
        ...extra,
      };
    }
    if (defVal.startsWith('#')) {
      return { id, title: titleStr, type: 'color', defaultValue: defVal, ...extra };
    }
    return { id, title: titleStr, type: 'string', defaultValue: defVal, ...extra };
  }
  return null;
}

// ============================================================
// Technical Analysis helper implementations
// ============================================================

function highestValues(src: number[], len: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(len));
  const out = new Array<number>(n).fill(NaN);
  if (n < p) return out;
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (Number.isFinite(v)) {
      while (tail > head && src[dq[tail - 1]] <= v) tail -= 1;
      dq[tail++] = i;
    }
    const minIdx = i - p + 1;
    while (tail > head && dq[head] < minIdx) head += 1;
    if (i >= p - 1 && tail > head) out[i] = src[dq[head]];
  }
  return out;
}

function lowestValues(src: number[], len: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(len));
  const out = new Array<number>(n).fill(NaN);
  if (n < p) return out;
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (Number.isFinite(v)) {
      while (tail > head && src[dq[tail - 1]] >= v) tail -= 1;
      dq[tail++] = i;
    }
    const minIdx = i - p + 1;
    while (tail > head && dq[head] < minIdx) head += 1;
    if (i >= p - 1 && tail > head) out[i] = src[dq[head]];
  }
  return out;
}

function linregValues(src: number[], len: number, offset = 0): number[] {
  const n = src.length;
  const p = Math.max(2, Math.floor(len));
  const out = new Array<number>(n).fill(NaN);
  if (n < p) return out;
  const sx = (p * (p - 1)) / 2;
  const sx2 = ((p - 1) * p * (2 * p - 1)) / 6;
  const denom = p * sx2 - sx * sx;
  if (denom === 0) return out;

  let finiteRun = 0;
  let base = 0;
  let sy = 0;
  let sxy = 0;
  let sinceReset = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) {
      finiteRun = 0;
      sy = 0;
      sxy = 0;
      sinceReset = 0;
      continue;
    }
    finiteRun += 1;
    if (finiteRun < p) continue;
    if (finiteRun === p || sinceReset >= 256) {
      base = src[i - p + 1];
      sy = 0;
      sxy = 0;
      for (let j = 0; j < p; j++) {
        const y = src[i - p + 1 + j] - base;
        sy += y;
        sxy += j * y;
      }
      sinceReset = 0;
    } else {
      const yOut = src[i - p] - base;
      const yIn = v - base;
      sxy = sxy - (sy - yOut) + (p - 1) * yIn;
      sy = sy - yOut + yIn;
      sinceReset += 1;
    }
    const slope = (p * sxy - sx * sy) / denom;
    const interceptShift = (sy - slope * sx) / p;
    out[i] = base + interceptShift + slope * (p - 1 - offset);
  }
  return out;
}

function almaValues(src: number[], len: number, offset = 0.85, sigma = 6): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(len));
  const s = Math.max(0.01, sigma);
  const m = offset * (p - 1);
  const w = p / s;
  const weights: number[] = [];
  let norm = 0;
  for (let j = 0; j < p; j++) {
    const val = Math.exp(-((j - m) * (j - m)) / (2 * w * w));
    weights.push(val);
    norm += val;
  }
  const out = new Array<number>(n).fill(NaN);
  for (let i = p - 1; i < n; i++) {
    let sum = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = src[i - p + 1 + j];
      if (!Number.isFinite(v)) { ok = false; break; }
      sum += v * weights[j];
    }
    if (ok && norm > 0) out[i] = sum / norm;
  }
  return out;
}

function vwmaValues(src: number[], vol: number[], len: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(len));
  const out = new Array<number>(n).fill(NaN);
  if (n < p) return out;
  let pv = 0;
  let vv = 0;
  let sinceReset = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(src[i]) && Number.isFinite(vol[i])) {
      pv += src[i] * vol[i];
      vv += vol[i];
    }
    if (i >= p) {
      const oi = i - p;
      if (Number.isFinite(src[oi]) && Number.isFinite(vol[oi])) {
        pv -= src[oi] * vol[oi];
        vv -= vol[oi];
      }
      sinceReset += 1;
      if (sinceReset >= 512) {
        pv = 0;
        vv = 0;
        for (let j = i - p + 1; j <= i; j++) {
          if (Number.isFinite(src[j]) && Number.isFinite(vol[j])) {
            pv += src[j] * vol[j];
            vv += vol[j];
          }
        }
        sinceReset = 0;
      }
    }
    if (i >= p - 1 && vv > 0) out[i] = pv / vv;
  }
  return out;
}

function hmaValues(src: number[], len: number): number[] {
  const p = Math.max(2, Math.floor(len));
  const half = Math.max(1, Math.floor(p / 2));
  const sqrtP = Math.max(1, Math.round(Math.sqrt(p)));
  const wh = wmaValues(src, half);
  const wf = wmaValues(src, p);
  const diff = wh.map((v, i) => (Number.isFinite(v) && Number.isFinite(wf[i]) ? 2 * v - wf[i] : NaN));
  return wmaValues(diff, sqrtP);
}

function cciValues(src: number[], len: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(len));
  const m = smaValues(src, p);
  const out = new Array<number>(n).fill(NaN);
  for (let i = p - 1; i < n; i++) {
    if (!Number.isFinite(m[i])) continue;
    let mad = 0;
    for (let j = i - p + 1; j <= i; j++) mad += Math.abs(src[j] - m[i]);
    mad /= p;
    out[i] = mad > 0 ? (src[i] - m[i]) / (0.015 * mad) : 0;
  }
  return out;
}

function supertrendArrays(candles: Candle[], factor: number, atrPeriod: number): [number[], number[]] {
  const n = candles.length;
  const atr = atrValues(candles, atrPeriod);
  const st = new Array<number>(n).fill(NaN);
  const dir = new Array<number>(n).fill(1);
  let prevUpper = NaN;
  let prevLower = NaN;
  let prevDir = 1;
  let prevClose = NaN;
  for (let i = 0; i < n; i++) {
    const a = atr[i];
    if (!Number.isFinite(a)) continue;
    const c = candles[i];
    const hl2 = (c.high + c.low) / 2;
    const bu = hl2 + factor * a;
    const bl = hl2 - factor * a;
    const fu = Number.isFinite(prevUpper) && Number.isFinite(prevClose) && prevClose <= prevUpper ? Math.min(bu, prevUpper) : bu;
    const fl = Number.isFinite(prevLower) && Number.isFinite(prevClose) && prevClose >= prevLower ? Math.max(bl, prevLower) : bl;
    // Pine convention: direction < 0 is uptrend, direction > 0 is downtrend
    let d: number;
    if (!Number.isFinite(prevUpper)) {
      d = c.close >= hl2 ? -1 : 1;
    } else if (prevDir === 1 && c.close > fu) {
      d = -1;
    } else if (prevDir === -1 && c.close < fl) {
      d = 1;
    } else {
      d = prevDir;
    }
    st[i] = d === -1 ? fl : fu;
    dir[i] = d;
    prevUpper = fu;
    prevLower = fl;
    prevDir = d;
    prevClose = c.close;
  }
  return [st, dir];
}

// ============================================================
// Execution Engine (with LRU cache for identical runs)
// ============================================================

interface PineMtfSnapshotItem {
  tf: string;
  len: number;
  firstTime: number;
  lastTime: number;
  lastOpen: number;
  lastHigh: number;
  lastLow: number;
  lastClose: number;
  lastVolume: number;
}

let nextExprId = 1;
const exprIdMap = new WeakMap<Expr, number>();
function getExprId(e: Expr): number {
  let id = exprIdMap.get(e);
  if (id === undefined) {
    id = nextExprId++;
    exprIdMap.set(e, id);
  }
  return id;
}

const MAX_PINE_EXEC_CACHE = 16;
interface PineExecCacheEntry {
  key: string;
  candlesLen: number;
  firstTime: number;
  prevClose: number;
  lastTime: number;
  lastOpen: number;
  lastHigh: number;
  lastLow: number;
  lastClose: number;
  lastVolume: number;
  mtfSnapshot: PineMtfSnapshotItem[];
  hasStrategyReport: boolean;
  result: PineExecutionResult;
}
const pineExecCache: PineExecCacheEntry[] = [];

type PineTableEntrySnapshot = {
  id: string;
  position: string;
  columns: number;
  rows: number;
  bgcolor?: string;
  borderColor?: string;
  borderWidth?: number;
  frameColor?: string;
  frameWidth?: number;
  cells: Map<string, PineTableCell>;
};

interface PineLoopCheckpoint {
  key: string;
  cpBar: number;
  hasStratOrders: boolean;
  touchesTable: boolean;
  firstTime: number;
  prevBarTime: number;
  cpBarCandle: { time: number; open: number; high: number; low: number; close: number; volume: number };
  mtfSnapshot: PineMtfSnapshotItem[];
  inputSampleIndices: number[];
  inputSamples: { name: string; vals: Val[] }[];
  stratSampleVals: number[];
  writtenEnv: Record<string, Val[]>;
  stratEquity: number;
  stratWinTrades: number;
  stratLossTrades: number;
  stratEvenTrades: number;
  stratNetProfit: number;
  stratGrossProfit: number;
  stratGrossLoss: number;
  stratPos: (RawOpenPosition & { id: string }) | null;
  stratPendingExit: {
    fromEntry?: string;
    stop?: number;
    limit?: number;
    comment: string;
    commentProfit?: string;
    commentLoss?: string;
    placedBar: number;
  } | null;
  barEquityArr: number[];
  stratPosSizeArr: number[];
  stratPosAvgPriceArr: number[];
  stratClosedTradesArr: number[];
  stratWinTradesArr: number[];
  stratLossTradesArr: number[];
  stratEvenTradesArr: number[];
  stratNetProfitArr: number[];
  stratGrossProfitArr: number[];
  stratGrossLossArr: number[];
  stratOpenProfitArr: number[];
  stratOpenTradesArr: number[];
  stratTrades: { entry: number; exit: number; dir: 1 | -1 }[];
  stratRawTrades: RawStrategyTrade[];
  tradeMarkers: PineTradeMarker[];
  strategyEvents: PineStrategyEvent[];
  markers: PineMarkerOutput[];
  stratSeenMarkers: Set<string>;
  barEventCounts: Map<number, number>;
  rootVarInitDone: Set<Stmt>;
  varInitDone: Set<string>;
  varTopLevelNames: Set<string>;
  barssinceState: Map<string, number>;
  cumState: Map<string, { sum: number; lastBar: number }>;
  valuewhenState: Map<string, number[]>;
  tableStore: Map<string, PineTableEntrySnapshot> | null;
  alertCalls: PineAlertCallOutput[];
  alertConditionTriggered: Map<string, number[]>;
  bgColorBars: Map<string, { time: number; color: string }[]>;
}

interface DerivedCandleArrays {
  opens: number[];
  highs: number[];
  lows: number[];
  closes: number[];
  volumes: number[];
  times: number[];
  timesMs: number[];
  barIndices: number[];
  hl2: number[];
  hlc3: number[];
  ohlc4: number[];
  hlcc4: number[];
}

interface CachedOhlcvEntry extends DerivedCandleArrays {
  len: number;
  firstTime: number;
  prevTime: number;
  prevClose: number;
  lastTime: number;
}

const ohlcvCache = new WeakMap<Candle[], CachedOhlcvEntry>();

function fillDerivedAt(d: DerivedCandleArrays, idx: number, c: Candle): void {
  d.opens[idx] = c.open;
  d.highs[idx] = c.high;
  d.lows[idx] = c.low;
  d.closes[idx] = c.close;
  d.volumes[idx] = c.volume;
  d.times[idx] = c.time;
  d.timesMs[idx] = c.time < 1e12 ? c.time * 1000 : c.time;
  d.barIndices[idx] = idx;
  d.hl2[idx] = (c.high + c.low) / 2;
  d.hlc3[idx] = (c.high + c.low + c.close) / 3;
  d.ohlc4[idx] = (c.open + c.high + c.low + c.close) / 4;
  d.hlcc4[idx] = (c.high + c.low + 2 * c.close) / 4;
}

function getOrBuildOhlcv(candles: Candle[]): DerivedCandleArrays {
  const n = candles.length;
  if (n === 0) {
    return {
      opens: [],
      highs: [],
      lows: [],
      closes: [],
      volumes: [],
      times: [],
      timesMs: [],
      barIndices: [],
      hl2: [],
      hlc3: [],
      ohlc4: [],
      hlcc4: [],
    };
  }
  const fTime = candles[0].time;
  const pTime = n >= 2 ? candles[n - 2].time : 0;
  const pClose = n >= 2 ? candles[n - 2].close : 0;
  const lTime = candles[n - 1].time;
  const cached = ohlcvCache.get(candles);
  if (cached && cached.firstTime === fTime) {
    if (cached.len === n && (n < 2 || cached.prevTime === pTime)) {
      if (n >= 2 && cached.prevClose !== pClose) {
        fillDerivedAt(cached, n - 2, candles[n - 2]);
        cached.prevClose = pClose;
      }
      fillDerivedAt(cached, n - 1, candles[n - 1]);
      cached.lastTime = lTime;
      return cached;
    }
    if (cached.len === n - 1 && n >= 2 && cached.lastTime === pTime) {
      fillDerivedAt(cached, n - 2, candles[n - 2]);
      cached.opens.push(0);
      cached.highs.push(0);
      cached.lows.push(0);
      cached.closes.push(0);
      cached.volumes.push(0);
      cached.times.push(0);
      cached.timesMs.push(0);
      cached.barIndices.push(0);
      cached.hl2.push(0);
      cached.hlc3.push(0);
      cached.ohlc4.push(0);
      cached.hlcc4.push(0);
      fillDerivedAt(cached, n - 1, candles[n - 1]);
      cached.len = n;
      cached.prevTime = pTime;
      cached.prevClose = pClose;
      cached.lastTime = lTime;
      return cached;
    }
  }
  const d: CachedOhlcvEntry = {
    opens: new Array<number>(n),
    highs: new Array<number>(n),
    lows: new Array<number>(n),
    closes: new Array<number>(n),
    volumes: new Array<number>(n),
    times: new Array<number>(n),
    timesMs: new Array<number>(n),
    barIndices: new Array<number>(n),
    hl2: new Array<number>(n),
    hlc3: new Array<number>(n),
    ohlc4: new Array<number>(n),
    hlcc4: new Array<number>(n),
    len: n,
    firstTime: fTime,
    prevTime: pTime,
    prevClose: pClose,
    lastTime: lTime,
  };
  for (let i = 0; i < n; i++) {
    fillDerivedAt(d, i, candles[i]);
  }
  ohlcvCache.set(candles, d);
  return d;
}

function cloneValGraph(val: Val, seen: Map<object, object>): Val {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  const existing = seen.get(val);
  if (existing !== undefined) return existing as Val;
  if (Array.isArray(val)) {
    const out = new Array<Val>(val.length);
    seen.set(val, out);
    for (let i = 0; i < val.length; i++) {
      out[i] = cloneValGraph(val[i], seen);
    }
    return out;
  }
  if (isPineObj(val) && val.__pineType === 'array') {
    const copy: PineArrayObj = { __pineType: 'array', items: new Array<Val>(val.items.length) };
    seen.set(val, copy);
    for (let i = 0; i < val.items.length; i++) {
      copy.items[i] = cloneValGraph(val.items[i], seen);
    }
    return copy;
  }
  return val;
}

interface PineUnifiedCheckpoint {
  cpBar: number;
  firstTime: number;
  prevBarTime: number;
  cpBarCandle: { time: number; open: number; high: number; low: number; close: number; volume: number };
  mtfSnapshot: PineMtfSnapshotItem[];
  inputSamples: { name: string; vals: Val[] }[];
  inputSampleIndices: number[];
  writtenEnv: Record<string, Val[]>;
  lineStore: Map<string, PineLineOutput>;
  labelStore: Map<string, PineLabelOutput>;
  boxStore: Map<string, PineBoxOutput>;
  linefillStore: Map<string, PineLineFillOutput>;
  nextLineSeq: number;
  nextLabelSeq: number;
  nextBoxSeq: number;
  nextLinefillSeq: number;
  callSiteStates: Map<string, { locals: Record<string, Val[]>; lastBar: number }>;
  rootVarInitDone: Set<Stmt>;
  varInitDone: Set<string>;
  varTopLevelNames: Set<string>;
  barssinceState: Map<string, number>;
  cumState: Map<string, { sum: number; lastBar: number }>;
  valuewhenState: Map<string, number[]>;
  tableStore: Map<string, PineTableEntrySnapshot> | null;
  alertCalls: PineAlertCallOutput[];
  alertConditionTriggered: Map<string, number[]>;
  bgColorBars: Map<string, { time: number; color: string }[]>;
}

const MAX_PINE_LOOP_CHECKPOINTS = 64;
const pineLoopCheckpoints = new Map<string, PineLoopCheckpoint>();
const MAX_UNIFIED_CHECKPOINTS = 32;
const pineUnifiedCheckpoints = new Map<string, PineUnifiedCheckpoint>();

function cloneTableStoreMap(
  src: Map<string, PineTableEntrySnapshot>
): Map<string, PineTableEntrySnapshot> {
  const out = new Map<string, PineTableEntrySnapshot>();
  src.forEach((tbl, id) => {
    const cellsCopy = new Map<string, PineTableCell>();
    tbl.cells.forEach((cell, ck) => {
      cellsCopy.set(ck, { ...cell });
    });
    out.set(id, { ...tbl, cells: cellsCopy });
  });
  return out;
}

function buildPineCheckpointBaseKey(
  code: string,
  inputOverrides?: Record<string, number | boolean | string>,
  strategyOverrides?: StrategyBacktestOptions,
  context?: PineExecutionContext
): string {
  const usesTheme = code.includes('chart.bg_color') || code.includes('chart.fg_color');
  const normTheme = usesTheme ? (context?.theme ?? 'dark') : '';
  return `${code}\0${stableSerialize(inputOverrides)}\0${stableSerialize(strategyOverrides)}\0${context?.symbol ?? ''}\0${context?.interval ?? ''}\0${normTheme}`;
}

function mtfSnapshotsMatch(
  a: PineMtfSnapshotItem[],
  b: PineMtfSnapshotItem[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.tf !== y.tf ||
      x.len !== y.len ||
      x.firstTime !== y.firstTime ||
      x.lastTime !== y.lastTime ||
      x.lastOpen !== y.lastOpen ||
      x.lastHigh !== y.lastHigh ||
      x.lastLow !== y.lastLow ||
      x.lastClose !== y.lastClose ||
      x.lastVolume !== y.lastVolume
    ) {
      return false;
    }
  }
  return true;
}

function buildMtfSnapshot(mtfCandles?: Record<string, Candle[]>): PineMtfSnapshotItem[] {
  if (!mtfCandles) return [];
  const keys = Object.keys(mtfCandles).sort();
  return keys.map((tf) => {
    const arr = mtfCandles[tf] ?? [];
    const first = arr.length > 0 ? arr[0] : undefined;
    const last = arr.length > 0 ? arr[arr.length - 1] : undefined;
    return {
      tf,
      len: arr.length,
      firstTime: first ? first.time : 0,
      lastTime: last ? last.time : 0,
      lastOpen: last ? last.open : 0,
      lastHigh: last ? last.high : 0,
      lastLow: last ? last.low : 0,
      lastClose: last ? last.close : 0,
      lastVolume: last ? last.volume : 0,
    };
  });
}

function stableSerialize(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const rec = obj as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  let out = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = rec[k];
    if (v === undefined) continue;
    out += `${k}=${String(v)};`;
  }
  return out;
}

function buildPineCacheKey(
  code: string,
  inputOverrides?: Record<string, number | boolean | string>,
  strategyOverrides?: StrategyBacktestOptions,
  context?: PineExecutionContext
): string {
  const usesTheme = code.includes('chart.bg_color') || code.includes('chart.fg_color');
  const normTheme = usesTheme ? (context?.theme ?? 'dark') : '';
  const lastBarConfirmed = context?.lastBarConfirmed !== false;
  return `${code}\0${stableSerialize(inputOverrides)}\0${stableSerialize(strategyOverrides)}\0${context?.symbol ?? ''}\0${context?.interval ?? ''}\0${normTheme}\0${lastBarConfirmed ? '1' : '0'}`;
}

export function primePineExecCache(
  code: string,
  candles: Candle[],
  inputOverrides: Record<string, number | boolean | string> | undefined,
  strategyOverrides: StrategyBacktestOptions | undefined,
  context: PineExecutionContext | undefined,
  result: PineExecutionResult
): void {
  if (!result.ok) return;
  const cLen = candles.length;
  const firstC = cLen > 0 ? candles[0] : undefined;
  const lastC = cLen > 0 ? candles[cLen - 1] : undefined;
  const key = buildPineCacheKey(code, inputOverrides, strategyOverrides, context);
  const mtfSnapshot = buildMtfSnapshot(context?.mtfCandles);

  for (let ci = pineExecCache.length - 1; ci >= 0; ci--) {
    if (pineExecCache[ci].key === key) {
      pineExecCache.splice(ci, 1);
    }
  }

  pineExecCache.push({
    key,
    candlesLen: cLen,
    firstTime: firstC ? firstC.time : 0,
    prevClose: cLen >= 2 ? candles[cLen - 2].close : 0,
    lastTime: lastC ? lastC.time : 0,
    lastOpen: lastC ? lastC.open : 0,
    lastHigh: lastC ? lastC.high : 0,
    lastLow: lastC ? lastC.low : 0,
    lastClose: lastC ? lastC.close : 0,
    lastVolume: lastC ? lastC.volume : 0,
    mtfSnapshot,
    hasStrategyReport: Boolean(result.strategyReport),
    result,
  });
  if (pineExecCache.length > MAX_PINE_EXEC_CACHE) {
    pineExecCache.shift();
  }
}

export function executePineScript(
  code: string,
  candles: Candle[],
  inputOverrides?: Record<string, number | boolean | string>,
  strategyOverrides?: StrategyBacktestOptions,
  context?: PineExecutionContext
): PineExecutionResult {
  const cLen = candles.length;
  const firstC = cLen > 0 ? candles[0] : undefined;
  const lastC = cLen > 0 ? candles[cLen - 1] : undefined;
  const prevClose = cLen >= 2 ? candles[cLen - 2].close : 0;
  const fTime = firstC ? firstC.time : 0;
  const lTime = lastC ? lastC.time : 0;
  const lOpen = lastC ? lastC.open : 0;
  const lHigh = lastC ? lastC.high : 0;
  const lLow = lastC ? lastC.low : 0;
  const lClose = lastC ? lastC.close : 0;
  const lVol = lastC ? lastC.volume : 0;
  const lastBarConfirmed = context?.lastBarConfirmed !== false;
  const wantReport = !context?.skipStrategyReport;
  const mtfSnapshot = buildMtfSnapshot(context?.mtfCandles);
  const cacheKey = buildPineCacheKey(code, inputOverrides, strategyOverrides, context);
  const checkpointBaseKey = buildPineCheckpointBaseKey(code, inputOverrides, strategyOverrides, context);

  for (let ci = pineExecCache.length - 1; ci >= 0; ci--) {
    const entry = pineExecCache[ci];
    if (
      entry.key === cacheKey &&
      (!wantReport || entry.hasStrategyReport) &&
      entry.candlesLen === cLen &&
      entry.firstTime === fTime &&
      entry.prevClose === prevClose &&
      entry.lastTime === lTime &&
      entry.lastOpen === lOpen &&
      entry.lastHigh === lHigh &&
      entry.lastLow === lLow &&
      entry.lastClose === lClose &&
      entry.lastVolume === lVol &&
      mtfSnapshotsMatch(entry.mtfSnapshot, mtfSnapshot)
    ) {
      if (ci !== pineExecCache.length - 1) {
        pineExecCache.splice(ci, 1);
        pineExecCache.push(entry);
      }
      return entry.result;
    }
  }

  const isInputCallName = (name: string) => name === 'input' || name.startsWith('input.');
  const callSiteInputIds = new Map<Expr, string>();
  const usedRuntimeInputIds = new Set<string>();
  const allocRuntimeInputId = (callExpr: Expr, preferred?: string): string => {
    const existing = callSiteInputIds.get(callExpr);
    if (existing !== undefined) return existing;
    let id: string;
    if (preferred) {
      if (!usedRuntimeInputIds.has(preferred)) {
        id = preferred;
      } else {
        let seq = 2;
        while (usedRuntimeInputIds.has(`${preferred}_${seq}`)) seq++;
        id = `${preferred}_${seq}`;
      }
    } else {
      let seq = inputs.length + 1;
      while (usedRuntimeInputIds.has(`input_${seq}`)) seq++;
      id = `input_${seq}`;
    }
    usedRuntimeInputIds.add(id);
    callSiteInputIds.set(callExpr, id);
    return id;
  };

  const inputs: PineInputDef[] = [];
  const plots: PinePlotOutput[] = [];
  const hlines: PineHlineOutput[] = [];
  const markers: PineMarkerOutput[] = [];
  const shapes: PineShapeSeriesOutput[] = [];
  const tradeMarkers: PineTradeMarker[] = [];
  const strategyEvents: PineStrategyEvent[] = [];
  const barEventCounts = new Map<number, number>();
  const nextBarEventKey = (barTime: number, suffix: string): string => {
    const seq = barEventCounts.get(barTime) ?? 0;
    barEventCounts.set(barTime, seq + 1);
    return `${barTime}:${seq}:${suffix}`;
  };
  const alertConditionMap = new Map<string, PineAlertConditionOutput>();
  const alertCalls: PineAlertCallOutput[] = [];
  const fills: PineFillOutput[] = [];
  const bgColorMap = new Map<string, PineBgColorOutput>();
  const plotHandles = new Map<string, { time: number; value: number }[]>();
  const hlineHandles = new Map<string, number>();
  const tableStore = new Map<
    string,
    {
      id: string;
      position: string;
      columns: number;
      rows: number;
      bgcolor?: string;
      borderColor?: string;
      borderWidth?: number;
      frameColor?: string;
      frameWidth?: number;
      cells: Map<string, PineTableCell>;
    }
  >();
  const lineStore = new Map<string, PineLineOutput>();
  const labelStore = new Map<string, PineLabelOutput>();
  const boxStore = new Map<string, PineBoxOutput>();
  const linefillStore = new Map<string, PineLineFillOutput>();
  let nextLineSeq = 0;
  let nextLabelSeq = 0;
  let nextBoxSeq = 0;
  let nextLinefillSeq = 0;
  let maxLinesCount = 500;
  let maxLabelsCount = 500;
  let maxBoxesCount = 500;
  let title = 'Pine Script';
  let shortTitle = '';
  let isStrategy = false;
  let overlay = false;
  let precision: number | undefined;
  let format: 'price' | 'volume' | 'percent' | undefined;

  const emptyErr = (error: string, errorLine?: number): PineExecutionResult => ({
    ok: false,
    error,
    errorLine,
    title,
    shortTitle: shortTitle || title,
    isStrategy,
    overlay,
    format,
    inputs,
    plots,
    hlines,
    markers,
    shapes,
    tradeMarkers,
    strategyEvents: [],
    alertConditions: [],
    alertCalls: [],
    fills,
    bgcolors: [],
    tables: [],
    lines: [],
    labels: [],
    boxes: [],
    linefills: [],
    precision,
  });

  try {
    const stmts = parsePineProgramCached(code);
    if (stmts.length === 0) {
      return emptyErr('Script is empty');
    }
    let curCandles = candles;
    let curN = curCandles.length;
    const N = curN;

    const baseOhlcv = getOrBuildOhlcv(curCandles);
    let opens = baseOhlcv.opens;
    let highs = baseOhlcv.highs;
    let lows = baseOhlcv.lows;
    let closes = baseOhlcv.closes;
    let volumes = baseOhlcv.volumes;
    let times = baseOhlcv.times;
    let timesMs = baseOhlcv.timesMs;
    let barIndices = baseOhlcv.barIndices;
    let hl2 = baseOhlcv.hl2;
    let hlc3 = baseOhlcv.hlc3;
    let ohlc4 = baseOhlcv.ohlc4;
    let hlcc4 = baseOhlcv.hlcc4;
    const sourceInputVars = new Map<string, string>();

    const tfInfo = parseIntervalInfo(context?.interval, candles);
    const symInfo = parseSyminfo(context?.symbol, candles);

    const bsIsFirst = new Array<boolean>(N);
    const bsIsLast = new Array<boolean>(N);
    const bsIsHistory = new Array<boolean>(N);
    const bsIsRealtime = new Array<boolean>(N);
    const bsIsConfirmed = new Array<boolean>(N);
    const bsIsNew = new Array<boolean>(N);
    for (let i = 0; i < N; i++) {
      const isLastBar = i === N - 1;
      bsIsFirst[i] = i === 0;
      bsIsLast[i] = isLastBar;
      bsIsHistory[i] = !isLastBar;
      bsIsRealtime[i] = isLastBar;
      bsIsConfirmed[i] = !isLastBar || lastBarConfirmed;
      bsIsNew[i] = true;
    }

    const env: Record<string, Val> = Object.create(null);
    Object.assign(env, {
      open: opens,
      high: highs,
      low: lows,
      close: closes,
      volume: volumes,
      time: timesMs,
      bar_index: barIndices,
      hl2,
      hlc3,
      ohlc4,
      hlcc4,
      'barstate.isfirst': bsIsFirst,
      'barstate.islast': bsIsLast,
      'barstate.ishistory': bsIsHistory,
      'barstate.isrealtime': bsIsRealtime,
      'barstate.isconfirmed': bsIsConfirmed,
      'barstate.isnew': bsIsNew,
      'barstate.islastconfirmedhistory': bsIsLast,
      'timeframe.period': tfInfo.period,
      'timeframe.multiplier': tfInfo.multiplier,
      'timeframe.isseconds': tfInfo.isseconds,
      'timeframe.isminutes': tfInfo.isminutes,
      'timeframe.isintraday': tfInfo.isintraday,
      'timeframe.isdaily': tfInfo.isdaily,
      'timeframe.isweekly': tfInfo.isweekly,
      'timeframe.ismonthly': tfInfo.ismonthly,
      'timeframe.isdwm': tfInfo.isdwm,
      'syminfo.tickerid': symInfo.tickerid,
      'syminfo.ticker': symInfo.ticker,
      'syminfo.prefix': symInfo.prefix,
      'syminfo.root': symInfo.root,
      'syminfo.type': symInfo.type,
      'syminfo.volumetype': symInfo.volumetype,
      'syminfo.currency': symInfo.currency,
      'syminfo.basecurrency': symInfo.basecurrency,
      'syminfo.mintick': symInfo.mintick,
      'syminfo.pointvalue': symInfo.pointvalue,
    });

    const importedLibs: Record<string, string> = {};
    interface RegisteredUserFunc {
      params: string[];
      body: Stmt[];
      localNames: Set<string>;
      isStateful: boolean;
      simpleExpr: Expr | null;
    }
    const userFuncs: Record<string, RegisteredUserFunc> = {};
    const exprHasStatefulOrIndex = (e: Expr): boolean => {
      if (e.kind === 'index' || e.kind === 'methodCall') return true;
      if (e.kind === 'call') {
        if (
          e.name.startsWith('ta.') ||
          e.name.startsWith('strategy.') ||
          e.name.startsWith('request.') ||
          e.name.startsWith('line.') ||
          e.name.startsWith('label.') ||
          e.name.startsWith('box.') ||
          e.name.startsWith('table.') ||
          e.name.startsWith('array.') ||
          e.name.startsWith('linefill.') ||
          e.name === 'alert' ||
          e.name === 'alertcondition' ||
          e.name === 'plot' ||
          e.name === 'plotshape' ||
          e.name === 'plotchar' ||
          e.name === 'hline' ||
          e.name === 'fill' ||
          e.name === 'bgcolor'
        ) {
          return true;
        }
        return (
          e.posArgs.some(exprHasStatefulOrIndex) ||
          Object.values(e.namedArgs).some(exprHasStatefulOrIndex)
        );
      }
      if (e.kind === 'unary') return exprHasStatefulOrIndex(e.arg);
      if (e.kind === 'binary') return exprHasStatefulOrIndex(e.left) || exprHasStatefulOrIndex(e.right);
      if (e.kind === 'ternary') {
        return (
          exprHasStatefulOrIndex(e.cond) ||
          exprHasStatefulOrIndex(e.thenE) ||
          exprHasStatefulOrIndex(e.elseE)
        );
      }
      if (e.kind === 'array') return e.items.some(exprHasStatefulOrIndex);
      return false;
    };
    const registerUserFunc = (fnName: string, params: string[], body: Stmt[]) => {
      const localNames = new Set<string>(params);
      collectAssignedNames(body, localNames);
      let isStateful = false;
      for (const s of body) {
        if (s.kind === 'if' || s.kind === 'forRange' || s.kind === 'forIn' || s.kind === 'switch') {
          isStateful = true;
          break;
        }
        if ((s.kind === 'assign' || s.kind === 'assignBlock') && (s.isVar || s.isReassign)) {
          isStateful = true;
          break;
        }
      }
      let simpleExpr: Expr | null = null;
      if (
        !isStateful &&
        body.length === 1 &&
        body[0].kind === 'expr' &&
        localNames.size === params.length &&
        !exprHasStatefulOrIndex(body[0].expr)
      ) {
        simpleExpr = body[0].expr;
      }
      userFuncs[fnName] = { params, body, localNames, isStateful, simpleExpr };
    };
    let activeScopePrefix = 'root';
    const varInitDone = new Set<string>();
    const rootVarInitDone = new Set<Stmt>();
    const varTopLevelNames = new Set<string>();
    const callSiteStates = new Map<string, { locals: Record<string, Val[]>; lastBar: number }>();
    const taMemo = new Map<string, Val>();
    const securityMemo = new Map<string, Val>();
    const resampledHtfCache = new Map<number, Candle[]>();
    const htfDerivedCache = new Map<
      Candle[],
      {
        opens: number[];
        highs: number[];
        lows: number[];
        closes: number[];
        volumes: number[];
        times: number[];
        timesMs: number[];
        barIndices: number[];
        hl2: number[];
        hlc3: number[];
        ohlc4: number[];
        hlcc4: number[];
      }
    >();
    const valuewhenState = new Map<string, number[]>();
    const cumState = new Map<string, { sum: number; lastBar: number }>();
    let inFuncCallDepth = 0;
    const stratTrades: { entry: number; exit: number; dir: 1 | -1 }[] = [];
    const stratRawTrades: RawStrategyTrade[] = [];
    let stratInitialCapital =
      strategyOverrides?.initialCapital !== undefined &&
      Number.isFinite(strategyOverrides.initialCapital) &&
      strategyOverrides.initialCapital > 0
        ? strategyOverrides.initialCapital
        : 10000;
    let stratDefaultQtyType: StrategyQtyType = strategyOverrides?.defaultQtyType ?? 'percent_of_equity';
    let stratDefaultQtyValue =
      strategyOverrides?.defaultQtyValue !== undefined && Number.isFinite(strategyOverrides.defaultQtyValue)
        ? strategyOverrides.defaultQtyValue
        : 100;
    let stratCommissionPct =
      strategyOverrides?.commissionPct !== undefined && Number.isFinite(strategyOverrides.commissionPct)
        ? Math.max(0, strategyOverrides.commissionPct)
        : 0;
    let stratCommissionType: StrategyCommissionType = 'percent';
    let stratCommissionValue = stratCommissionPct;
    let stratCurrency = strategyOverrides?.currency || 'USDT';
    let stratEquity = stratInitialCapital;
    let stratWinTrades = 0;
    let stratLossTrades = 0;
    let stratEvenTrades = 0;
    let stratNetProfit = 0;
    let stratGrossProfit = 0;
    let stratGrossLoss = 0;
    let currentStratBarIdx = -1;
    const mayUseStrategy = code.includes('strategy');
    const barEquityArr = mayUseStrategy ? new Array<number>(N).fill(stratInitialCapital) : [];
    let stratPos: (RawOpenPosition & { id: string }) | null = null;
    const stratPosSizeArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratPosAvgPriceArr = mayUseStrategy ? new Array<number>(N).fill(NaN) : [];
    const stratClosedTradesArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratWinTradesArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratLossTradesArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratEvenTradesArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratNetProfitArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratGrossProfitArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratGrossLossArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratOpenProfitArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    const stratOpenTradesArr = mayUseStrategy ? new Array<number>(N).fill(0) : [];
    let inStrategyBarLoop = false;
    let stratCalcOnEveryTick = false;
    let stratPendingExit: {
      fromEntry?: string;
      stop?: number;
      limit?: number;
      comment: string;
      commentProfit?: string;
      commentLoss?: string;
      placedBar: number;
    } | null = null;
    const stratSeenMarkers = new Set<string>();
    const datePartsCache = new Map<string, (ms: number) => PineDateParts>();
    const getDatePartsExtractor = (tz: string) => {
      const key = tz.trim() || 'UTC';
      let ext = datePartsCache.get(key);
      if (!ext) {
        ext = makePineDatePartsExtractor(key);
        datePartsCache.set(key, ext);
      }
      return ext;
    };
    const barssinceState = new Map<string, number>();

    const calcOrderCommission = (price: number, qty: number): number => {
      const absQty = Math.abs(qty);
      if (stratCommissionType === 'cash_per_contract') return absQty * stratCommissionValue;
      if (stratCommissionType === 'cash_per_order') return stratCommissionValue;
      return price * absQty * (stratCommissionValue / 100);
    };

    const getLiveUnrealized = (i: number): number => {
      if (!stratPos) return 0;
      return (closes[i] - stratPos.entryPrice) * stratPos.qty * stratPos.dir - stratPos.entryCommission;
    };

    const stratFromTime =
      strategyOverrides?.fromTime !== undefined && Number.isFinite(strategyOverrides.fromTime)
        ? strategyOverrides.fromTime
        : undefined;
    const stratToTime =
      strategyOverrides?.toTime !== undefined && Number.isFinite(strategyOverrides.toTime)
        ? strategyOverrides.toTime
        : undefined;
    const isBeforeStratWindow = (i: number) => stratFromTime !== undefined && times[i] < stratFromTime;
    const isAfterStratWindow = (i: number) => stratToTime !== undefined && times[i] > stratToTime;

    const openStratPos = (i: number, dir: 1 | -1, id: string, entryPrice: number, explicitQty?: number) => {
      if (isBeforeStratWindow(i) || isAfterStratWindow(i)) return;
      if (!Number.isFinite(entryPrice) || entryPrice <= 0) return;
      let qty = 0;
      if (explicitQty !== undefined && Number.isFinite(explicitQty) && explicitQty > 0) {
        qty = explicitQty;
      } else if (stratDefaultQtyType === 'percent_of_equity') {
        qty = stratEquity > 0 ? (stratEquity * (stratDefaultQtyValue / 100)) / entryPrice : 0;
      } else if (stratDefaultQtyType === 'cash') {
        qty = stratDefaultQtyValue / entryPrice;
      } else {
        qty = stratDefaultQtyValue;
      }
      if (!Number.isFinite(qty) || qty <= 0) return;
      const entryCommission = calcOrderCommission(entryPrice, qty);
      stratPos = {
        dir,
        entryBar: i,
        entryTime: times[i],
        entryPrice,
        entrySignal: id,
        id,
        qty,
        entryCommission,
        maxHigh: highs[i],
        minLow: lows[i],
      };
      stratPendingExit = null;
    };

    const closeStratPos = (i: number, exitPrice: number, exitSignal: string) => {
      if (!stratPos) return;
      const grossPnl = (exitPrice - stratPos.entryPrice) * stratPos.qty * stratPos.dir;
      const exitCommission = calcOrderCommission(exitPrice, stratPos.qty);
      const totalCommission = stratPos.entryCommission + exitCommission;
      const netPnl = grossPnl - totalCommission;
      stratEquity += netPnl;
      stratNetProfit += netPnl;
      if (netPnl > 1e-8) {
        stratWinTrades++;
        stratGrossProfit += netPnl;
      } else if (netPnl < -1e-8) {
        stratLossTrades++;
        stratGrossLoss += Math.abs(netPnl);
      } else {
        stratEvenTrades++;
      }
      const runup =
        stratPos.dir === 1
          ? Math.max(0, (stratPos.maxHigh - stratPos.entryPrice) * stratPos.qty)
          : Math.max(0, (stratPos.entryPrice - stratPos.minLow) * stratPos.qty);
      const drawdown =
        stratPos.dir === 1
          ? Math.max(0, (stratPos.entryPrice - stratPos.minLow) * stratPos.qty)
          : Math.max(0, (stratPos.maxHigh - stratPos.entryPrice) * stratPos.qty);
      stratRawTrades.push({
        dir: stratPos.dir,
        entryBar: stratPos.entryBar,
        exitBar: i,
        entryTime: stratPos.entryTime,
        exitTime: times[i],
        entryPrice: stratPos.entryPrice,
        exitPrice,
        entrySignal: stratPos.entrySignal,
        exitSignal,
        qty: stratPos.qty,
        pnl: netPnl,
        commission: totalCommission,
        runup,
        drawdown,
        equityAfter: stratEquity,
      });
      stratTrades.push({ entry: stratPos.entryPrice, exit: exitPrice, dir: stratPos.dir });
      stratPos = null;
      stratPendingExit = null;
    };

    const sourceByName = (name: string): number[] => {
      switch (name) {
        case 'open': return opens;
        case 'high': return highs;
        case 'low': return lows;
        case 'close': return closes;
        case 'volume': return volumes;
        case 'hl2': return hl2;
        case 'hlc3': return hlc3;
        case 'ohlc4': return ohlc4;
        default: return closes;
      }
    };

    // Resolve constant identifiers (color.*, plot.style_*, strategy.*, etc.)
    const resolveIdent = (name: string, barIdx: number | null): Val => {
      const envVal = env[name];
      if (envVal !== undefined) {
        if (barIdx !== null && isArraySeries(envVal)) return envVal[barIdx] ?? null;
        return envVal;
      }
      if (name === 'strategy.initial_capital') return stratInitialCapital;
      if (DYNAMIC_STRATEGY_VARS.has(name)) {
        const isLive = inStrategyBarLoop && barIdx !== null && barIdx === currentStratBarIdx;
        if (name === 'strategy.position_size') {
          return barIdx === null ? stratPosSizeArr : isLive ? (stratPos ? stratPos.dir * stratPos.qty : 0) : (stratPosSizeArr[barIdx] ?? 0);
        }
        if (name === 'strategy.position_avg_price') {
          return barIdx === null ? stratPosAvgPriceArr : isLive ? (stratPos ? stratPos.entryPrice : NaN) : (stratPosAvgPriceArr[barIdx] ?? NaN);
        }
        if (name === 'strategy.equity') {
          return barIdx === null ? barEquityArr : isLive ? stratEquity + getLiveUnrealized(barIdx) : (barEquityArr[barIdx] ?? stratInitialCapital);
        }
        if (name === 'strategy.closedtrades') {
          return barIdx === null ? stratClosedTradesArr : isLive ? stratRawTrades.length : (stratClosedTradesArr[barIdx] ?? 0);
        }
        if (name === 'strategy.wintrades') {
          return barIdx === null ? stratWinTradesArr : isLive ? stratWinTrades : (stratWinTradesArr[barIdx] ?? 0);
        }
        if (name === 'strategy.losstrades') {
          return barIdx === null ? stratLossTradesArr : isLive ? stratLossTrades : (stratLossTradesArr[barIdx] ?? 0);
        }
        if (name === 'strategy.eventrades') {
          return barIdx === null ? stratEvenTradesArr : isLive ? stratEvenTrades : (stratEvenTradesArr[barIdx] ?? 0);
        }
        if (name === 'strategy.netprofit') {
          return barIdx === null ? stratNetProfitArr : isLive ? stratNetProfit : (stratNetProfitArr[barIdx] ?? 0);
        }
        if (name === 'strategy.grossprofit') {
          return barIdx === null ? stratGrossProfitArr : isLive ? stratGrossProfit : (stratGrossProfitArr[barIdx] ?? 0);
        }
        if (name === 'strategy.grossloss') {
          return barIdx === null ? stratGrossLossArr : isLive ? stratGrossLoss : (stratGrossLossArr[barIdx] ?? 0);
        }
        if (name === 'strategy.openprofit') {
          return barIdx === null ? stratOpenProfitArr : isLive ? getLiveUnrealized(barIdx) : (stratOpenProfitArr[barIdx] ?? 0);
        }
        if (name === 'strategy.opentrades') {
          return barIdx === null ? stratOpenTradesArr : isLive ? (stratPos ? 1 : 0) : (stratOpenTradesArr[barIdx] ?? 0);
        }
      }
      if (name in DAYOFWEEK_CONSTANTS) return DAYOFWEEK_CONSTANTS[name];
      if (name in DISPLAY_FLAGS) return DISPLAY_FLAGS[name];
      if (
        name === 'year' ||
        name === 'month' ||
        name === 'dayofmonth' ||
        name === 'dayofweek' ||
        name === 'hour' ||
        name === 'minute' ||
        name === 'second'
      ) {
        const ext = getDatePartsExtractor('UTC');
        if (barIdx !== null) {
          const ms = timesMs[barIdx];
          return Number.isFinite(ms) ? ext(ms)[name] : NaN;
        }
        return timesMs.map((ms) => (Number.isFinite(ms) ? ext(ms)[name] : NaN));
      }
      if (name.startsWith('color.')) {
        return NAMED_COLORS[name.slice(6)] ?? '#2962FF';
      }
      if (name in PLOT_STYLE_MAP) return name;
      if (name in HLINE_STYLE_MAP) return name;
      if (name in SHAPE_MAP) return name;
      if (name in LOCATION_MAP) return name;
      if (name === 'chart.bg_color') {
        return context?.theme === 'light' ? '#FFFFFF' : '#131722';
      }
      if (name === 'chart.fg_color') {
        return context?.theme === 'light' ? '#131722' : '#D1D4DC';
      }
      if (name === 'strategy.long') return 'long';
      if (name === 'strategy.short') return 'short';
      if (name === 'alert.freq_once_per_bar') return 'once_per_bar';
      if (name === 'alert.freq_once_per_bar_close') return 'once_per_bar_close';
      if (name === 'alert.freq_all') return 'all';
      if (
        name.startsWith('format.') ||
        name.startsWith('display.') ||
        name.startsWith('position.') ||
        name.startsWith('currency.') ||
        name.startsWith('strategy.') ||
        name.startsWith('size.') ||
        name.startsWith('text.') ||
        name.startsWith('extend.') ||
        name.startsWith('xloc.') ||
        name.startsWith('yloc.') ||
        name.startsWith('barmerge.') ||
        name.startsWith('line.style_') ||
        name.startsWith('label.style_') ||
        name.startsWith('box.style_') ||
        name.startsWith('linefill.')
      ) {
        return name;
      }
      if (name === 'na') return null;
      return undefined as unknown as Val;
    };

    const getAt = (v: Val, i: number): Val => {
      if (isArraySeries(v)) return i >= 0 && i < v.length ? v[i] : null;
      return v;
    };

    const evalBinaryScalar = (op: string, l: Val, r: Val): Val => {
      if (op === 'and') return toBool(l) && toBool(r);
      if (op === 'or') return toBool(l) || toBool(r);
      if (op === '+' && (typeof l === 'string' || typeof r === 'string')) {
        return String(l ?? '') + String(r ?? '');
      }
      const ln = toNum(l);
      const rn = toNum(r);
      if (op === '==') {
        if (typeof l === 'string' || typeof r === 'string') return l === r;
        if (typeof l === 'boolean' || typeof r === 'boolean') return l === r;
        if (isNaVal(l) && isNaVal(r)) return true;
        return ln === rn;
      }
      if (op === '!=') {
        if (typeof l === 'string' || typeof r === 'string') return l !== r;
        if (typeof l === 'boolean' || typeof r === 'boolean') return l !== r;
        if (isNaVal(l) && isNaVal(r)) return false;
        return ln !== rn;
      }
      if (!Number.isFinite(ln) || !Number.isFinite(rn)) return op === '<' || op === '<=' || op === '>' || op === '>=' ? false : NaN;
      switch (op) {
        case '+': return ln + rn;
        case '-': return ln - rn;
        case '*': return ln * rn;
        case '/': return rn === 0 ? NaN : ln / rn;
        case '%': return rn === 0 ? NaN : ln % rn;
        case '<': return ln < rn;
        case '<=': return ln <= rn;
        case '>': return ln > rn;
        case '>=': return ln >= rn;
        default: return NaN;
      }
    };

    let pendingMethodTarget: { obj: Val; posArgs: Expr[]; namedArgs: Record<string, Expr> } | null = null;

    const evalCall = (
      call: Extract<Expr, { kind: 'call' }>,
      barIdx: number | null,
      assignTarget?: string
    ): Val => {
      const name = call.name;

      // Fast scalar paths for hot per-bar built-ins (avoid closure/array allocations)
      if (barIdx !== null) {
        const fastUf = userFuncs[name];
        if (fastUf && fastUf.simpleExpr && fastUf.params.length === 0) {
          return evalExpr(fastUf.simpleExpr, barIdx);
        }
        if (name === 'na') {
          const e0 = call.posArgs[0] ?? call.namedArgs.source;
          return isNaVal(e0 ? evalExpr(e0, barIdx) : null);
        }
        if (name === 'nz') {
          const e0 = call.posArgs[0] ?? call.namedArgs.source;
          const x = e0 ? evalExpr(e0, barIdx) : null;
          if (!isNaVal(x)) return x;
          const e1 = call.posArgs[1] ?? call.namedArgs.replacement;
          return e1 ? evalExpr(e1, barIdx) : 0;
        }
        const fastMfn = name.startsWith('math.') ? name.slice(5) : MATH_ALIASES.has(name) ? name : null;
        if (fastMfn && fastMfn !== 'sum') {
          const pa = call.posArgs;
          const nLen = pa.length;
          if (fastMfn === 'max' && nLen === 2) {
            return Math.max(toNum(evalExpr(pa[0], barIdx)), toNum(evalExpr(pa[1], barIdx)));
          }
          if (fastMfn === 'min' && nLen === 2) {
            return Math.min(toNum(evalExpr(pa[0], barIdx)), toNum(evalExpr(pa[1], barIdx)));
          }
          if (fastMfn === 'abs' && nLen >= 1) return Math.abs(toNum(evalExpr(pa[0], barIdx)));
          if (fastMfn === 'round' && nLen >= 1) return Math.round(toNum(evalExpr(pa[0], barIdx)));
          if (fastMfn === 'floor' && nLen >= 1) return Math.floor(toNum(evalExpr(pa[0], barIdx)));
          if (fastMfn === 'ceil' && nLen >= 1) return Math.ceil(toNum(evalExpr(pa[0], barIdx)));
          if (fastMfn === 'sign' && nLen >= 1) return Math.sign(toNum(evalExpr(pa[0], barIdx)));
          if (fastMfn === 'sqrt' && nLen >= 1) {
            const v = toNum(evalExpr(pa[0], barIdx));
            return v >= 0 ? Math.sqrt(v) : NaN;
          }
          if (fastMfn === 'log' && nLen >= 1) {
            const v = toNum(evalExpr(pa[0], barIdx));
            return v > 0 ? Math.log(v) : NaN;
          }
          if (fastMfn === 'pow' && nLen >= 2) {
            return Math.pow(toNum(evalExpr(pa[0], barIdx)), toNum(evalExpr(pa[1], barIdx)));
          }
          if (fastMfn === 'max' && nLen > 2) {
            let m = -Infinity;
            for (let k = 0; k < nLen; k++) { const v = toNum(evalExpr(pa[k], barIdx)); if (v > m) m = v; }
            return m;
          }
          if (fastMfn === 'min' && nLen > 2) {
            let m = Infinity;
            for (let k = 0; k < nLen; k++) { const v = toNum(evalExpr(pa[k], barIdx)); if (v < m) m = v; }
            return m;
          }
          if (fastMfn === 'avg' && nLen > 0) {
            let sum = 0;
            for (let k = 0; k < nLen; k++) sum += toNum(evalExpr(pa[k], barIdx));
            return sum / nLen;
          }
        }
      }

      const ev = (e: Expr | undefined): Val => (e ? evalExpr(e, barIdx) : (undefined as unknown as Val));
      const arg = (pos: number, key?: string): Val => {
        if (key && key in call.namedArgs) return ev(call.namedArgs[key]);
        if (pos >= 0 && pos < call.posArgs.length) return ev(call.posArgs[pos]);
        return undefined as unknown as Val;
      };

      // Declarations
      if (name === 'indicator' || name === 'study' || name === 'strategy') {
        if (barIdx !== null && barIdx > 0) return null;
        isStrategy = name === 'strategy';
        const tv = arg(0, 'title');
        if (typeof tv === 'string' && tv.trim()) title = tv.trim();
        const stv = arg(1, 'shorttitle');
        if (typeof stv === 'string' && stv.trim()) shortTitle = stv.trim();
        const ov = call.namedArgs.overlay !== undefined ? ev(call.namedArgs.overlay) : false;
        overlay = toBool(ov);
        if (call.namedArgs.precision !== undefined) {
          const pv = toNum(ev(call.namedArgs.precision));
          if (Number.isFinite(pv)) precision = Math.max(0, Math.min(8, Math.round(pv)));
        }
        if (call.namedArgs.format !== undefined) {
          const fv = String(ev(call.namedArgs.format) ?? '');
          if (fv === 'format.volume') format = 'volume';
          else if (fv === 'format.percent') format = 'percent';
          else if (fv === 'format.price') format = 'price';
        }
        if (call.namedArgs.max_lines_count !== undefined) {
          const mv = toNum(ev(call.namedArgs.max_lines_count));
          if (Number.isFinite(mv)) maxLinesCount = Math.max(50, Math.min(500, Math.round(mv)));
        }
        if (call.namedArgs.max_labels_count !== undefined) {
          const mv = toNum(ev(call.namedArgs.max_labels_count));
          if (Number.isFinite(mv)) maxLabelsCount = Math.max(50, Math.min(500, Math.round(mv)));
        }
        if (call.namedArgs.max_boxes_count !== undefined) {
          const mv = toNum(ev(call.namedArgs.max_boxes_count));
          if (Number.isFinite(mv)) maxBoxesCount = Math.max(50, Math.min(500, Math.round(mv)));
        }
        if (isStrategy) {
          if (call.namedArgs.initial_capital !== undefined && strategyOverrides?.initialCapital === undefined) {
            const ic = toNum(ev(call.namedArgs.initial_capital));
            if (Number.isFinite(ic) && ic > 0) stratInitialCapital = ic;
          }
          if (call.namedArgs.default_qty_type !== undefined && strategyOverrides?.defaultQtyType === undefined) {
            const qt = String(ev(call.namedArgs.default_qty_type) ?? '');
            if (qt.includes('percent_of_equity')) stratDefaultQtyType = 'percent_of_equity';
            else if (qt.includes('cash')) stratDefaultQtyType = 'cash';
            else if (qt.includes('fixed')) stratDefaultQtyType = 'fixed';
          }
          if (call.namedArgs.default_qty_value !== undefined && strategyOverrides?.defaultQtyValue === undefined) {
            const qv = toNum(ev(call.namedArgs.default_qty_value));
            if (Number.isFinite(qv) && qv > 0) stratDefaultQtyValue = qv;
          } else if (strategyOverrides?.defaultQtyValue === undefined) {
            stratDefaultQtyValue =
              stratDefaultQtyType === 'percent_of_equity'
                ? 100
                : stratDefaultQtyType === 'cash'
                ? 1000
                : 1;
          }
          if (call.namedArgs.commission_type !== undefined && strategyOverrides?.commissionPct === undefined) {
            const ct = String(ev(call.namedArgs.commission_type) ?? '');
            if (ct.includes('cash_per_contract')) stratCommissionType = 'cash_per_contract';
            else if (ct.includes('cash_per_order')) stratCommissionType = 'cash_per_order';
            else stratCommissionType = 'percent';
          }
          if (call.namedArgs.commission_value !== undefined && strategyOverrides?.commissionPct === undefined) {
            const cv = toNum(ev(call.namedArgs.commission_value));
            if (Number.isFinite(cv) && cv >= 0) {
              stratCommissionValue = cv;
              stratCommissionPct = stratCommissionType === 'percent' ? cv : 0;
            }
          }
          if (call.namedArgs.calc_on_every_tick !== undefined) {
            stratCalcOnEveryTick = toBool(ev(call.namedArgs.calc_on_every_tick));
          }
          if (call.namedArgs.currency !== undefined && strategyOverrides?.currency === undefined) {
            const curRaw = String(ev(call.namedArgs.currency) ?? '').replace(/^currency\./, '');
            stratCurrency = curRaw && curRaw !== 'NONE' ? curRaw : 'USDT';
          }
          stratEquity = stratInitialCapital;
          barEquityArr.fill(stratInitialCapital);
        }
        return null;
      }

      // Inputs
      if (name.startsWith('input.') || name === 'input') {
        const key = allocRuntimeInputId(call, assignTarget);
        const evalLit = (e: Expr | undefined): Val => {
          if (!e) return null;
          if (e.kind === 'num' || e.kind === 'str' || e.kind === 'bool' || e.kind === 'color') return e.val;
          if (e.kind === 'unary' && e.op === '-') {
            const x = evalLit(e.arg);
            return typeof x === 'number' ? -x : null;
          }
          if (e.kind === 'ident') {
            if (env[e.name] !== undefined && typeof env[e.name] === 'string') return env[e.name];
            if (e.name.startsWith('color.')) return NAMED_COLORS[e.name.slice(6)] ?? '#2962FF';
            return e.name;
          }
          if (e.kind === 'array') return e.items.map(evalLit);
          if (e.kind === 'call') {
            if (e.name === 'color.new') {
              const c = String(evalLit(e.namedArgs.color ?? e.posArgs[0]) ?? '#2962FF');
              const t = Number(evalLit(e.namedArgs.transp ?? e.posArgs[1]) ?? 0);
              return applyColorTransparency(c, Number.isFinite(t) ? t : 0);
            }
            if (e.name === 'color.rgb') {
              const r = Number(evalLit(e.namedArgs.red ?? e.posArgs[0]) ?? 0);
              const g = Number(evalLit(e.namedArgs.green ?? e.posArgs[1]) ?? 0);
              const b = Number(evalLit(e.namedArgs.blue ?? e.posArgs[2]) ?? 0);
              const t = Number(evalLit(e.namedArgs.transp ?? e.posArgs[3]) ?? 0);
              const alpha = Math.max(0, Math.min(1, 1 - (Number.isFinite(t) ? t : 0) / 100));
              return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha.toFixed(2)})`;
            }
          }
          return null;
        };
        let def = inputs.find((d) => d.id === key);
        if (!def) {
          def = extractInputDef(key, call, evalLit) ?? undefined;
          if (def) inputs.push(def);
        }
        const override = inputOverrides?.[key];
        if (def?.type === 'source') {
          const srcName = typeof override === 'string' ? override : String(def.defaultValue);
          if (assignTarget) sourceInputVars.set(assignTarget, srcName);
          const arr = sourceByName(srcName);
          return barIdx !== null ? arr[barIdx] : arr;
        }
        if (override !== undefined) return override;
        if (def) return def.defaultValue;
        return arg(0, 'defval');
      }

      // color.new / color.rgb
      if (name === 'color.new') {
        const cVal = arg(0, 'color');
        const tVal = arg(1, 'transp');
        if (barIdx === null && (isArraySeries(cVal) || isArraySeries(tVal))) {
          const ca = asStrArray(cVal, curN, '#2962FF');
          const ta = asNumArray(tVal, curN);
          return ca.map((c, i) => applyColorTransparency(c, Number.isFinite(ta[i]) ? ta[i] : 0));
        }
        return applyColorTransparency(String(cVal ?? '#2962FF'), toNum(tVal ?? 0) || 0);
      }
      if (name === 'color.rgb') {
        const rVal = arg(0, 'red');
        const gVal = arg(1, 'green');
        const bVal = arg(2, 'blue');
        const tVal = arg(3, 'transp') ?? 0;
        const makeRgb = (r: number, g: number, b: number, t: number) => {
          const alpha = Math.max(0, Math.min(1, 1 - (Number.isFinite(t) ? t : 0) / 100));
          return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha.toFixed(2)})`;
        };
        if (
          barIdx === null &&
          (isArraySeries(rVal) || isArraySeries(gVal) || isArraySeries(bVal) || isArraySeries(tVal))
        ) {
          const ra = asNumArray(rVal, curN);
          const ga = asNumArray(gVal, curN);
          const ba = asNumArray(bVal, curN);
          const ta = asNumArray(tVal, curN);
          return barIndices.map((_, i) => makeRgb(ra[i], ga[i], ba[i], ta[i]));
        }
        return makeRgb(toNum(rVal), toNum(gVal), toNum(bVal), toNum(tVal));
      }

      // nz / na
      if (name === 'nz') {
        const x = arg(0);
        const rep = arg(1) ?? 0;
        if (barIdx === null && (isArraySeries(x) || isArraySeries(rep))) {
          const xa = asAnyArray(x, curN);
          const ra = asAnyArray(rep, curN);
          return xa.map((v, i) => (isNaVal(v) ? ra[i] : v));
        }
        return isNaVal(x) ? rep : x;
      }
      if (name === 'na') {
        const x = arg(0);
        if (barIdx === null && isArraySeries(x)) return x.map((v) => isNaVal(v));
        return isNaVal(x);
      }

      // Date/time component functions: year/month/dayofmonth/dayofweek/hour/minute/second(time[, timezone])
      if (
        name === 'hour' ||
        name === 'minute' ||
        name === 'second' ||
        name === 'dayofweek' ||
        name === 'year' ||
        name === 'month' ||
        name === 'dayofmonth'
      ) {
        const hasTimeArg = call.posArgs.length >= 1 || 'time' in call.namedArgs;
        const tVal = hasTimeArg ? arg(0, 'time') : barIdx !== null ? timesMs[barIdx] : timesMs;
        const tzRaw = call.posArgs.length >= 2 || 'timezone' in call.namedArgs ? arg(1, 'timezone') : 'UTC';
        const tzScalar = isArraySeries(tzRaw) ? tzRaw[barIdx ?? tzRaw.length - 1] : tzRaw;
        const tzStr = tzScalar === null || tzScalar === undefined ? 'UTC' : String(tzScalar);
        const extract = getDatePartsExtractor(tzStr);
        if (barIdx === null && isArraySeries(tVal)) {
          return tVal.map((item) => {
            const ms = toNum(item);
            return Number.isFinite(ms) ? extract(ms)[name] : NaN;
          });
        }
        const ms = toNum(isArraySeries(tVal) ? tVal[barIdx ?? tVal.length - 1] : tVal);
        return Number.isFinite(ms) ? extract(ms)[name] : NaN;
      }

      // time(timeframe, session, timezone) & time_close(...)
      if (name === 'time' || name === 'time_close') {
        const isClose = name === 'time_close';
        const pickStr = (v: Val): string => {
          const s = isArraySeries(v) ? v[barIdx ?? v.length - 1] : v;
          return s === null || s === undefined ? '' : String(s);
        };
        const tfStr = call.posArgs.length >= 1 || 'timeframe' in call.namedArgs ? pickStr(arg(0, 'timeframe')) : '';
        const sessStr = call.posArgs.length >= 2 || 'session' in call.namedArgs ? pickStr(arg(1, 'session')) : '';
        const tzStr = call.posArgs.length >= 3 || 'timezone' in call.namedArgs ? pickStr(arg(2, 'timezone')) : 'UTC';

        const tfTrim = tfStr.trim();
        const useCustomTf = tfTrim.length > 0 && tfTrim !== tfInfo.period;
        const targetSec = useCustomTf ? normalizePineTimeframeToInterval(tfTrim).seconds : tfInfo.seconds;
        const segments = sessStr.trim() ? parsePineSessionSpec(sessStr) : null;
        const extractLocal = segments ? makePineTimezoneExtractor(tzStr) : null;

        const evalAt = (i: number): number | null => {
          const sec = times[i];
          if (!Number.isFinite(sec)) return null;
          const baseMs = useCustomTf
            ? Math.floor(sec / targetSec) * targetSec * 1000
            : timesMs[i];
          const outMs = isClose ? baseMs + targetSec * 1000 : baseMs;
          if (segments && extractLocal) {
            return isTimestampInPineSession(timesMs[i], segments, extractLocal) ? outMs : null;
          }
          return outMs;
        };

        if (barIdx !== null) return evalAt(barIdx);
        return barIndices.map((_, i) => evalAt(i));
      }

      // timestamp(...) -> Unix ms (Pine Script v5 standard)
      if (name === 'timestamp') {
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[v.length - 1] : v);
        const parseTzOffsetMs = (tz: string): number => {
          const s = tz.trim().toUpperCase();
          if (!s || s === 'UTC' || s === 'GMT' || s === 'Z') return 0;
          const m = s.match(/^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/);
          if (!m) return 0;
          const sign = m[1] === '-' ? -1 : 1;
          const hrs = parseInt(m[2], 10) || 0;
          const mins = parseInt(m[3] ?? '0', 10) || 0;
          return sign * (hrs * 60 + mins) * 60 * 1000;
        };
        const hasNamed =
          'year' in call.namedArgs ||
          'month' in call.namedArgs ||
          'day' in call.namedArgs ||
          'hour' in call.namedArgs ||
          'minute' in call.namedArgs ||
          'second' in call.namedArgs ||
          'timezone' in call.namedArgs;

        if (!hasNamed && call.posArgs.length === 1) {
          const sVal = pickScalar(ev(call.posArgs[0]));
          const parsed = typeof sVal === 'string' ? Date.parse(sVal) : toNum(sVal);
          return Number.isFinite(parsed) ? parsed : NaN;
        }
        let tzOffsetMs = 0;
        let year = 1970;
        let month = 1;
        let day = 1;
        let hour = 0;
        let minute = 0;
        let second = 0;

        if (hasNamed) {
          if ('timezone' in call.namedArgs) {
            const tz = pickScalar(ev(call.namedArgs.timezone));
            if (typeof tz === 'string') tzOffsetMs = parseTzOffsetMs(tz);
          }
          if ('year' in call.namedArgs) year = Math.round(toNum(pickScalar(ev(call.namedArgs.year))));
          if ('month' in call.namedArgs) month = Math.round(toNum(pickScalar(ev(call.namedArgs.month))));
          if ('day' in call.namedArgs) day = Math.round(toNum(pickScalar(ev(call.namedArgs.day))));
          if ('hour' in call.namedArgs) hour = Math.round(toNum(pickScalar(ev(call.namedArgs.hour))));
          if ('minute' in call.namedArgs) minute = Math.round(toNum(pickScalar(ev(call.namedArgs.minute))));
          if ('second' in call.namedArgs) second = Math.round(toNum(pickScalar(ev(call.namedArgs.second))));
        } else {
          const firstVal = pickScalar(ev(call.posArgs[0]));
          let pIdx = 0;
          if (typeof firstVal === 'string') {
            tzOffsetMs = parseTzOffsetMs(firstVal);
            pIdx = 1;
          }
          if (call.posArgs[pIdx]) year = Math.round(toNum(pickScalar(ev(call.posArgs[pIdx]))));
          if (call.posArgs[pIdx + 1]) month = Math.round(toNum(pickScalar(ev(call.posArgs[pIdx + 1]))));
          if (call.posArgs[pIdx + 2]) day = Math.round(toNum(pickScalar(ev(call.posArgs[pIdx + 2]))));
          if (call.posArgs[pIdx + 3]) hour = Math.round(toNum(pickScalar(ev(call.posArgs[pIdx + 3]))));
          if (call.posArgs[pIdx + 4]) minute = Math.round(toNum(pickScalar(ev(call.posArgs[pIdx + 4]))));
          if (call.posArgs[pIdx + 5]) second = Math.round(toNum(pickScalar(ev(call.posArgs[pIdx + 5]))));
        }
        if (![year, month, day, hour, minute, second].every(Number.isFinite)) return NaN;
        return Date.UTC(year, month - 1, day, hour, minute, second) - tzOffsetMs;
      }

      // str.* string helpers
      if (name.startsWith('str.')) {
        const sfn = name.slice(4);
        const fmtSingle = (v: Val, fmt?: string): string => {
          if (v === null || v === undefined) return 'NaN';
          if (typeof v === 'string') return v;
          if (typeof v === 'boolean') return v ? 'true' : 'false';
          if (typeof v === 'number') {
            if (!Number.isFinite(v)) return 'NaN';
            if (fmt === 'format.percent') return `${(v * 100).toFixed(2)}%`;
            if (fmt) {
              const useComma = fmt.includes(',');
              const hasPattern = fmt.includes('#') || fmt.includes('0');
              if (hasPattern) {
                const absV = Math.abs(v);
                const dotMatch = fmt.match(/\.(#+|0+)/);
                let body: string;
                if (dotMatch) {
                  const dec = dotMatch[1].length;
                  const s = absV.toFixed(dec);
                  body = dotMatch[1].startsWith('#') ? s.replace(/\.?0+$/, '') : s;
                } else {
                  body = String(Math.round(absV));
                }
                const parts = body.split('.');
                let intPart = parts[0] || '0';
                const fracPart = parts[1];
                if (useComma) {
                  intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
                }
                const formatted = fracPart ? `${intPart}.${fracPart}` : intPart;
                const isZero = /^0(?:\.0+)?$/.test(body);
                return v < 0 && !isZero ? `-${formatted}` : formatted;
              }
            }
            return String(v);
          }
          return String(v);
        };
        if (sfn === 'tostring') {
          const val = arg(0, 'value');
          const fmtRaw = arg(1, 'format');
          const fmt = typeof fmtRaw === 'string' ? fmtRaw : undefined;
          if (barIdx === null && isArraySeries(val)) {
            return val.map((item) => fmtSingle(item, fmt));
          }
          return fmtSingle(val, fmt);
        }
        if (sfn === 'tonumber') {
          const val = arg(0, 'string');
          if (barIdx === null && isArraySeries(val)) {
            return val.map((item) => {
              const n = Number(item);
              return Number.isFinite(n) ? n : NaN;
            });
          }
          const n = Number(val);
          return Number.isFinite(n) ? n : NaN;
        }
        if (sfn === 'length') {
          const val = arg(0, 'string');
          if (barIdx === null && isArraySeries(val)) return val.map((item) => String(item ?? '').length);
          return String(val ?? '').length;
        }
        if (sfn === 'contains') {
          const srcV = arg(0, 'source');
          const subV = arg(1, 'str');
          if (barIdx === null && (isArraySeries(srcV) || isArraySeries(subV))) {
            const sa = asAnyArray(srcV, curN);
            const sb = asAnyArray(subV, curN);
            return barIndices.map((_, i) => String(sa[i] ?? '').includes(String(sb[i] ?? '')));
          }
          return String(srcV ?? '').includes(String(subV ?? ''));
        }
        if (sfn === 'upper') {
          const val = arg(0, 'source');
          if (barIdx === null && isArraySeries(val)) return val.map((item) => String(item ?? '').toUpperCase());
          return String(val ?? '').toUpperCase();
        }
        if (sfn === 'lower') {
          const val = arg(0, 'source');
          if (barIdx === null && isArraySeries(val)) return val.map((item) => String(item ?? '').toLowerCase());
          return String(val ?? '').toLowerCase();
        }
        if (sfn === 'replace' || sfn === 'replace_all') {
          const srcStr = String(arg(0, 'source') ?? '');
          const tgt = String(arg(1, 'target') ?? '');
          const repl = String(arg(2, 'replacement') ?? '');
          return sfn === 'replace_all' ? srcStr.split(tgt).join(repl) : srcStr.replace(tgt, repl);
        }
        if (sfn === 'format') {
          const tpl = String(arg(0, 'formatString') ?? '');
          const rest = call.posArgs.slice(1).map((e) => {
            const rv = ev(e);
            return isArraySeries(rv) ? rv[barIdx ?? rv.length - 1] : rv;
          });
          return tpl.replace(/\{(\d+)(?:,number,([^}]*))?(?:,[^}]*)?\}/g, (_, idxStr, numFmt) => {
            const idx = parseInt(idxStr, 10);
            if (idx >= rest.length) return '';
            const val = rest[idx];
            if (numFmt && typeof val === 'number' && Number.isFinite(val)) {
              const pct = numFmt.includes('%');
              const numVal = pct ? val * 100 : val;
              const dotMatch = numFmt.match(/\.(#+|0+)/);
              let formatted: string;
              if (dotMatch) {
                const dec = dotMatch[1].length;
                const s = numVal.toFixed(dec);
                formatted = dotMatch[1].startsWith('#') ? s.replace(/\.?0+$/, '') : s;
              } else {
                formatted = numFmt.includes('#') ? String(Math.round(numVal)) : String(numVal);
              }
              return pct ? `${formatted}%` : formatted;
            }
            return fmtSingle(val);
          });
        }
      }

      // Primitive type cast functions: int(), float(), bool(), string(), color()
      if (name === 'int' || name === 'float' || name === 'bool' || name === 'string' || name === 'color') {
        const v = arg(0);
        if (barIdx === null && isArraySeries(v)) {
          if (name === 'int') return v.map((x) => { const n = toNum(x); return Number.isFinite(n) ? Math.trunc(n) : NaN; });
          if (name === 'float') return v.map((x) => toNum(x));
          if (name === 'bool') return v.map((x) => toBool(x));
          if (name === 'string') return v.map((x) => (x === null || x === undefined ? '' : String(x)));
          return v;
        }
        if (name === 'int') { const n = toNum(v); return Number.isFinite(n) ? Math.trunc(n) : NaN; }
        if (name === 'float') return toNum(v);
        if (name === 'bool') return toBool(v);
        if (name === 'string') return v === null || v === undefined ? '' : String(v);
        return v;
      }

      // timeframe.change(timeframe)
      if (name === 'timeframe.change') {
        const tfArg = call.namedArgs.timeframe ?? call.posArgs[0];
        const tfRaw = tfArg ? evalExpr(tfArg, barIdx) : '';
        const tfStr = String(isArraySeries(tfRaw) ? tfRaw[barIdx ?? tfRaw.length - 1] : (tfRaw ?? '')).trim();
        const sec = tfStr ? normalizePineTimeframeToInterval(tfStr).seconds : tfInfo.seconds;
        const isChangeAt = (i: number): boolean => {
          if (i <= 0) return true;
          return Math.floor(times[i] / sec) !== Math.floor(times[i - 1] / sec);
        };
        if (barIdx !== null) return isChangeAt(barIdx);
        return barIndices.map((_, i) => isChangeAt(i));
      }

      // Helper for full-series ta.* calls (returns length-N array or scalar at barIdx)
      const wrapSeries = (arr: number[]): Val => (barIdx !== null ? arr[barIdx] : arr);
      const wrapBoolSeries = (arr: boolean[]): Val => (barIdx !== null ? arr[barIdx] : arr);
      const numArrArg = (pos: number, key?: string, fallback?: number[]): number[] => {
        const e = key && key in call.namedArgs ? call.namedArgs[key] : call.posArgs[pos];
        if (!e) return fallback ?? closes;
        const full = evalExpr(e, null);
        return asNumArray(full, curN);
      };
      const intArg = (pos: number, key?: string, fallback = 14): number => {
        const e = key && key in call.namedArgs ? call.namedArgs[key] : call.posArgs[pos];
        if (!e) return fallback;
        const v = evalExpr(e, null);
        const n = isArraySeries(v) ? toNum(v[v.length - 1]) : toNum(v);
        return Number.isFinite(n) ? Math.max(1, Math.round(n)) : fallback;
      };
      const floatArg = (pos: number, key?: string, fallback = 2): number => {
        const e = key && key in call.namedArgs ? call.namedArgs[key] : call.posArgs[pos];
        if (!e) return fallback;
        const v = evalExpr(e, null);
        const n = isArraySeries(v) ? toNum(v[v.length - 1]) : toNum(v);
        return Number.isFinite(n) ? n : fallback;
      };

      // Normalize v4 short names -> v5 ta.* / math.*
      const fn = name.startsWith('ta.') ? name.slice(3) : TA_ALIASES.has(name) ? name : null;

      if (fn) {
        const taCacheKey = `${activeScopePrefix}:${getExprId(call)}`;
        const memoSeries = (compute: () => number[]): Val => {
          if (barIdx === null) return compute();
          let cached = taMemo.get(taCacheKey);
          if (!cached) {
            cached = compute();
            taMemo.set(taCacheKey, cached);
          }
          return isArraySeries(cached) ? (cached[barIdx] ?? NaN) : cached;
        };
        const memoBoolSeries = (compute: () => boolean[]): Val => {
          if (barIdx === null) return compute();
          let cached = taMemo.get(taCacheKey);
          if (!cached) {
            cached = compute();
            taMemo.set(taCacheKey, cached);
          }
          return isArraySeries(cached) ? Boolean(cached[barIdx]) : cached;
        };
        const memoVal = (compute: () => Val): Val => {
          if (barIdx === null) return compute();
          let cached = taMemo.get(taCacheKey);
          if (!cached) {
            cached = compute();
            taMemo.set(taCacheKey, cached);
          }
          if (Array.isArray(cached) && cached.length > 0 && Array.isArray(cached[0])) {
            return cached.map((el) => (isArraySeries(el) ? (el[barIdx] ?? NaN) : el));
          }
          return isArraySeries(cached) ? (cached[barIdx] ?? NaN) : cached;
        };
        const getScalarLen = (pos: number, key?: string, fallback = 14): number => {
          const e = key && key in call.namedArgs ? call.namedArgs[key] : call.posArgs[pos];
          if (!e) return fallback;
          const v = evalExpr(e, barIdx);
          const n = isArraySeries(v) ? toNum(v[barIdx ?? v.length - 1]) : toNum(v);
          return Number.isFinite(n) ? Math.max(1, Math.round(n)) : fallback;
        };
        const getNumAt = (e: Expr | undefined, idx: number, fallbackArr?: number[]): number => {
          if (!e) return fallbackArr ? (fallbackArr[idx] ?? NaN) : (closes[idx] ?? NaN);
          if (idx < 0 || idx >= curN) return NaN;
          if (e.kind === 'ident' && env[e.name] !== undefined) {
            const s = env[e.name];
            return isArraySeries(s) ? toNum(s[idx]) : toNum(s);
          }
          const v = evalExpr(e, idx);
          return isArraySeries(v) ? toNum(v[idx]) : toNum(v);
        };

        // Fast per-bar O(1) crossover/crossunder/cross
        if (barIdx !== null && (fn === 'crossover' || fn === 'crossunder' || fn === 'cross')) {
          if (barIdx <= 0) return false;
          const a0 = getNumAt(call.posArgs[0], barIdx);
          const a1 = getNumAt(call.posArgs[0], barIdx - 1);
          const b0 = getNumAt(call.posArgs[1], barIdx);
          const b1 = getNumAt(call.posArgs[1], barIdx - 1);
          if (!Number.isFinite(a1) || !Number.isFinite(b1) || !Number.isFinite(a0) || !Number.isFinite(b0)) return false;
          if (fn === 'crossover') return a1 <= b1 && a0 > b0;
          if (fn === 'crossunder') return a1 >= b1 && a0 < b0;
          return (a1 <= b1 && a0 > b0) || (a1 >= b1 && a0 < b0);
        }

        // Fast per-bar dynamic-length highest / lowest
        if (barIdx !== null && (fn === 'highest' || fn === 'lowest')) {
          const hasSrc = call.posArgs.length >= 2 || Boolean(call.namedArgs.source);
          const srcExpr = hasSrc ? (call.namedArgs.source ?? call.posArgs[0]) : undefined;
          const fallbackArr = fn === 'highest' ? highs : lows;
          const len = hasSrc ? getScalarLen(1, 'length', 14) : getScalarLen(0, 'length', 14);
          const start = Math.max(0, barIdx - len + 1);
          let acc = fn === 'highest' ? -Infinity : Infinity;
          let found = false;
          for (let j = start; j <= barIdx; j++) {
            const val = getNumAt(srcExpr, j, fallbackArr);
            if (Number.isFinite(val)) {
              if (fn === 'highest' ? val > acc : val < acc) acc = val;
              found = true;
            }
          }
          return found ? acc : NaN;
        }

        // Fast per-bar pivothigh / pivotlow
        if (barIdx !== null && (fn === 'pivothigh' || fn === 'pivotlow')) {
          const isHigh = fn === 'pivothigh';
          const hasSrc = call.posArgs.length >= 3;
          const srcExpr = hasSrc ? call.posArgs[0] : undefined;
          const fallbackArr = isHigh ? highs : lows;
          const left = hasSrc ? getScalarLen(1, undefined, 5) : getScalarLen(0, undefined, 5);
          const right = hasSrc ? getScalarLen(2, undefined, 5) : getScalarLen(1, undefined, 5);
          const cIdx = barIdx - right;
          if (cIdx < left || cIdx < 0) return NaN;
          const cv = getNumAt(srcExpr, cIdx, fallbackArr);
          if (!Number.isFinite(cv)) return NaN;
          for (let j = cIdx - left; j <= cIdx + right; j++) {
            if (j === cIdx) continue;
            const v = getNumAt(srcExpr, j, fallbackArr);
            if (isHigh ? v > cv : v < cv) return NaN;
          }
          return cv;
        }

        // Stateful per-bar barssince
        if (barIdx !== null && fn === 'barssince') {
          const cond = toBool(evalExpr(call.posArgs[0], barIdx));
          if (cond) {
            barssinceState.set(taCacheKey, barIdx);
            return 0;
          }
          const last = barssinceState.get(taCacheKey);
          return last !== undefined && last <= barIdx ? barIdx - last : NaN;
        }

        // Stateful per-bar valuewhen
        if (barIdx !== null && fn === 'valuewhen') {
          let hist = valuewhenState.get(taCacheKey);
          if (!hist) {
            hist = [];
            valuewhenState.set(taCacheKey, hist);
          }
          const cond = toBool(evalExpr(call.posArgs[0], barIdx));
          const occ = Math.max(0, Math.floor(toNum(call.posArgs[2] ? evalExpr(call.posArgs[2], barIdx) : 0)));
          if (cond) {
            const v = evalExpr(call.posArgs[1], barIdx);
            hist.push(toNum(isArraySeries(v) ? v[barIdx] : v));
          }
          return hist.length > occ ? hist[hist.length - 1 - occ] : NaN;
        }

        // Stateful per-bar cum
        if (barIdx !== null && fn === 'cum') {
          let st = cumState.get(taCacheKey);
          if (!st) {
            st = { sum: 0, lastBar: -1 };
            cumState.set(taCacheKey, st);
          }
          if (barIdx !== st.lastBar) {
            const v = getNumAt(call.posArgs[0], barIdx);
            if (Number.isFinite(v)) st.sum += v;
            st.lastBar = barIdx;
          }
          return st.sum;
        }

        if (fn === 'sma') return memoSeries(() => smaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'ema') return memoSeries(() => emaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'rma') return memoSeries(() => rmaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'wma') return memoSeries(() => wmaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'hma') return memoSeries(() => hmaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'vwma') return memoSeries(() => vwmaValues(numArrArg(0, 'source'), volumes, intArg(1, 'length', 20)));
        if (fn === 'alma') return memoSeries(() => almaValues(numArrArg(0, 'source'), intArg(1, 'length', 9), floatArg(2, 'offset', 0.85), floatArg(3, 'sigma', 6)));
        if (fn === 'linreg') return memoSeries(() => linregValues(numArrArg(0, 'source'), intArg(1, 'length', 14), floatArg(2, 'offset', 0)));
        if (fn === 'rsi') return memoSeries(() => rsiValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'stdev') return memoSeries(() => stdevValues(numArrArg(0, 'source'), intArg(1, 'length', 20)));
        if (fn === 'highest') {
          const hasSrc = call.posArgs.length >= 2 || Boolean(call.namedArgs.source);
          const s = hasSrc ? numArrArg(0, 'source', highs) : highs;
          const len = hasSrc ? intArg(1, 'length', 14) : intArg(0, 'length', 14);
          return wrapSeries(highestValues(s, len));
        }
        if (fn === 'lowest') {
          const hasSrc = call.posArgs.length >= 2 || Boolean(call.namedArgs.source);
          const s = hasSrc ? numArrArg(0, 'source', lows) : lows;
          const len = hasSrc ? intArg(1, 'length', 14) : intArg(0, 'length', 14);
          return wrapSeries(lowestValues(s, len));
        }
        if (fn === 'tr') return memoSeries(() => trValues(curCandles));
        if (fn === 'atr') return memoSeries(() => atrValues(curCandles, intArg(0, 'length', 14)));
        if (fn === 'cci') return memoSeries(() => cciValues(numArrArg(0, 'source', hlc3), intArg(1, 'length', 20)));
        if (fn === 'roc') {
          if (barIdx !== null) {
            const len = getScalarLen(1, 'length', 9);
            if (barIdx < len) return NaN;
            const srcE = call.namedArgs.source ?? call.posArgs[0];
            const cur = getNumAt(srcE, barIdx);
            const prev = getNumAt(srcE, barIdx - len);
            return Number.isFinite(prev) && prev !== 0 ? ((cur - prev) / prev) * 100 : NaN;
          }
          const s = numArrArg(0, 'source');
          const len = intArg(1, 'length', 9);
          return s.map((v, i) => (i >= len && Number.isFinite(s[i - len]) && s[i - len] !== 0 ? ((v - s[i - len]) / s[i - len]) * 100 : NaN));
        }
        if (fn === 'mom') {
          if (barIdx !== null) {
            const len = getScalarLen(1, 'length', 10);
            if (barIdx < len) return NaN;
            const srcE = call.namedArgs.source ?? call.posArgs[0];
            return getNumAt(srcE, barIdx) - getNumAt(srcE, barIdx - len);
          }
          const s = numArrArg(0, 'source');
          const len = intArg(1, 'length', 10);
          return s.map((v, i) => (i >= len ? v - s[i - len] : NaN));
        }
        if (fn === 'change') {
          if (barIdx !== null) {
            const len = getScalarLen(1, 'length', 1);
            if (barIdx < len) return NaN;
            const srcE = call.namedArgs.source ?? call.posArgs[0];
            return getNumAt(srcE, barIdx) - getNumAt(srcE, barIdx - len);
          }
          const s = numArrArg(0, 'source');
          const len = intArg(1, 'length', 1);
          return s.map((v, i) => (i >= len ? v - s[i - len] : NaN));
        }
        if (fn === 'cum') {
          const s = numArrArg(0, 'source');
          let sum = 0;
          return wrapSeries(s.map((v) => { if (Number.isFinite(v)) sum += v; return sum; }));
        }
        if (fn === 'obv') {
          return memoSeries(() => {
            let obv = 0;
            const out = new Array<number>(curN);
            for (let i = 0; i < curN; i++) {
              if (i > 0) {
                if (closes[i] > closes[i - 1]) obv += volumes[i];
                else if (closes[i] < closes[i - 1]) obv -= volumes[i];
              }
              out[i] = obv;
            }
            return out;
          });
        }
        if (fn === 'vwap') {
          return memoSeries(() => {
            let curDay = -1, tpv = 0, cv = 0;
            const out = new Array<number>(curN);
            for (let i = 0; i < curN; i++) {
              const c = curCandles[i];
              const d = Math.floor(c.time / 86400);
              if (d !== curDay) { curDay = d; tpv = 0; cv = 0; }
              tpv += ((c.high + c.low + c.close) / 3) * c.volume;
              cv += c.volume;
              out[i] = cv > 0 ? tpv / cv : NaN;
            }
            return out;
          });
        }
        if (fn === 'mfi') {
          return memoSeries(() => {
            const s = numArrArg(0, 'series', hlc3);
            const len = intArg(1, 'length', 14);
            const pos = new Array<number>(curN).fill(0);
            const neg = new Array<number>(curN).fill(0);
            const out = new Array<number>(curN).fill(NaN);
            let sp = 0, sn = 0, sinceReset = 0;
            for (let i = 1; i < curN; i++) {
              const mf = s[i] * volumes[i];
              if (s[i] > s[i - 1]) pos[i] = mf;
              else if (s[i] < s[i - 1]) neg[i] = mf;
              sp += pos[i];
              sn += neg[i];
              if (i > len) {
                sp -= pos[i - len];
                sn -= neg[i - len];
                sinceReset += 1;
                if (sinceReset >= 512) {
                  sp = 0; sn = 0;
                  for (let j = i - len + 1; j <= i; j++) { sp += pos[j]; sn += neg[j]; }
                  sinceReset = 0;
                }
              }
              if (i >= len) {
                out[i] = sn <= 0 ? 100 : 100 - 100 / (1 + sp / sn);
              }
            }
            return out;
          });
        }
        if (fn === 'stoch') {
          return memoSeries(() => {
            const s = numArrArg(0, 'source', closes);
            const h = numArrArg(1, 'high', highs);
            const l = numArrArg(2, 'low', lows);
            const len = intArg(3, 'length', 14);
            const hiArr = highestValues(h, len);
            const loArr = lowestValues(l, len);
            const out = new Array<number>(curN).fill(NaN);
            for (let i = len - 1; i < curN; i++) {
              const hi = hiArr[i];
              const lo = loArr[i];
              if (Number.isFinite(hi) && Number.isFinite(lo)) {
                out[i] = hi > lo ? ((s[i] - lo) / (hi - lo)) * 100 : 50;
              }
            }
            return out;
          });
        }
        if (fn === 'crossover') {
          const a = numArrArg(0);
          const b = numArrArg(1);
          return wrapBoolSeries(a.map((v, i) => i > 0 && Number.isFinite(a[i - 1]) && Number.isFinite(b[i - 1]) && a[i - 1] <= b[i - 1] && v > b[i]));
        }
        if (fn === 'crossunder') {
          const a = numArrArg(0);
          const b = numArrArg(1);
          return wrapBoolSeries(a.map((v, i) => i > 0 && Number.isFinite(a[i - 1]) && Number.isFinite(b[i - 1]) && a[i - 1] >= b[i - 1] && v < b[i]));
        }
        if (fn === 'cross') {
          const a = numArrArg(0);
          const b = numArrArg(1);
          return wrapBoolSeries(
            a.map(
              (v, i) =>
                i > 0 &&
                Number.isFinite(a[i - 1]) &&
                Number.isFinite(b[i - 1]) &&
                ((a[i - 1] <= b[i - 1] && v > b[i]) || (a[i - 1] >= b[i - 1] && v < b[i]))
            )
          );
        }
        if (fn === 'rising') {
          if (barIdx !== null) {
            const len = getScalarLen(1, 'length', 1);
            if (barIdx < len) return false;
            const srcE = call.posArgs[0];
            for (let j = barIdx - len + 1; j <= barIdx; j++) {
              if (!(getNumAt(srcE, j) > getNumAt(srcE, j - 1))) return false;
            }
            return true;
          }
          return memoBoolSeries(() => {
            const s = numArrArg(0);
            const len = intArg(1, 'length', 1);
            const out = new Array<boolean>(curN).fill(false);
            let run = 0;
            for (let i = 1; i < curN; i++) {
              run = s[i] > s[i - 1] ? run + 1 : 0;
              if (run >= len) out[i] = true;
            }
            return out;
          });
        }
        if (fn === 'falling') {
          if (barIdx !== null) {
            const len = getScalarLen(1, 'length', 1);
            if (barIdx < len) return false;
            const srcE = call.posArgs[0];
            for (let j = barIdx - len + 1; j <= barIdx; j++) {
              if (!(getNumAt(srcE, j) < getNumAt(srcE, j - 1))) return false;
            }
            return true;
          }
          return memoBoolSeries(() => {
            const s = numArrArg(0);
            const len = intArg(1, 'length', 1);
            const out = new Array<boolean>(curN).fill(false);
            let run = 0;
            for (let i = 1; i < curN; i++) {
              run = s[i] < s[i - 1] ? run + 1 : 0;
              if (run >= len) out[i] = true;
            }
            return out;
          });
        }
        if (fn === 'barssince') {
          const cond = asBoolArray(evalExpr(call.posArgs[0], null), curN);
          const out = new Array<number>(curN).fill(NaN);
          let last = -1;
          for (let i = 0; i < curN; i++) {
            if (cond[i]) last = i;
            if (last >= 0) out[i] = i - last;
          }
          return wrapSeries(out);
        }
        if (fn === 'valuewhen') {
          const cond = asBoolArray(evalExpr(call.posArgs[0], null), curN);
          const s = numArrArg(1);
          const occ = Math.max(0, Math.floor(floatArg(2, undefined, 0)));
          const hist: number[] = [];
          const out = new Array<number>(curN).fill(NaN);
          for (let i = 0; i < curN; i++) {
            if (cond[i]) hist.push(s[i]);
            if (hist.length > occ) out[i] = hist[hist.length - 1 - occ];
          }
          return wrapSeries(out);
        }
        if (fn === 'pivothigh' || fn === 'pivotlow') {
          const isHigh = fn === 'pivothigh';
          const hasSrc = call.posArgs.length >= 3;
          const s = hasSrc ? numArrArg(0) : isHigh ? highs : lows;
          const left = hasSrc ? intArg(1, undefined, 5) : intArg(0, undefined, 5);
          const right = hasSrc ? intArg(2, undefined, 5) : intArg(1, undefined, 5);
          const out = new Array<number>(curN).fill(NaN);
          for (let i = left + right; i < curN; i++) {
            const cIdx = i - right;
            const cv = s[cIdx];
            if (!Number.isFinite(cv)) continue;
            let ok = true;
            for (let j = cIdx - left; j <= cIdx + right; j++) {
              if (j === cIdx) continue;
              if (isHigh ? s[j] > cv : s[j] < cv) { ok = false; break; }
            }
            if (ok) out[i] = cv;
          }
          return wrapSeries(out);
        }
        // Tuple-returning ta.* functions (memoized in bar loops)
        if (fn === 'macd') {
          return memoVal(() => {
            const s = numArrArg(0, 'source');
            const fast = intArg(1, 'fastlen', 12);
            const slow = intArg(2, 'slowlen', 26);
            const sigLen = intArg(3, 'siglen', 9);
            const fe = emaValues(s, fast);
            const se = emaValues(s, slow);
            const m = fe.map((v, i) => (Number.isFinite(v) && Number.isFinite(se[i]) ? v - se[i] : NaN));
            const sig = emaValues(m, sigLen);
            const hist = m.map((v, i) => (Number.isFinite(v) && Number.isFinite(sig[i]) ? v - sig[i] : NaN));
            return [m, sig, hist];
          });
        }
        if (fn === 'bb') {
          return memoVal(() => {
            const s = numArrArg(0, 'series');
            const len = intArg(1, 'length', 20);
            const mult = floatArg(2, 'mult', 2);
            const basis = smaValues(s, len);
            const dev = stdevValues(s, len);
            const upper = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(dev[i]) ? m + mult * dev[i] : NaN));
            const lower = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(dev[i]) ? m - mult * dev[i] : NaN));
            return [basis, upper, lower];
          });
        }
        if (fn === 'kc') {
          return memoVal(() => {
            const s = numArrArg(0, 'series');
            const len = intArg(1, 'length', 20);
            const mult = floatArg(2, 'mult', 1.5);
            const basis = emaValues(s, len);
            const r = atrValues(curCandles, len);
            const upper = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(r[i]) ? m + mult * r[i] : NaN));
            const lower = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(r[i]) ? m - mult * r[i] : NaN));
            return [basis, upper, lower];
          });
        }
        if (fn === 'supertrend') {
          return memoVal(() => {
            const factor = floatArg(0, 'factor', 3);
            const atrPeriod = intArg(1, 'atrPeriod', 10);
            return supertrendArrays(curCandles, factor, atrPeriod);
          });
        }
        if (fn === 'dmi') {
          return memoVal(() => {
            const len = intArg(0, 'diLength', 14);
            const adxSmooth = intArg(1, 'adxSmoothing', 14);
            const plusDM = new Array<number>(curN).fill(NaN);
            const minusDM = new Array<number>(curN).fill(NaN);
            for (let i = 1; i < curN; i++) {
              const up = highs[i] - highs[i - 1];
              const dn = lows[i - 1] - lows[i];
              plusDM[i] = up > dn && up > 0 ? up : 0;
              minusDM[i] = dn > up && dn > 0 ? dn : 0;
            }
            const sTR = rmaValues(trValues(curCandles), len);
            const sp = rmaValues(plusDM, len);
            const sm = rmaValues(minusDM, len);
            const pDI = sTR.map((v, i) => (v > 0 ? (100 * sp[i]) / v : NaN));
            const mDI = sTR.map((v, i) => (v > 0 ? (100 * sm[i]) / v : NaN));
            const dx = pDI.map((p, i) => (p + mDI[i] > 0 ? (100 * Math.abs(p - mDI[i])) / (p + mDI[i]) : NaN));
            const adx = rmaValues(dx, adxSmooth);
            return [pDI, mDI, adx];
          });
        }
      }

      // math.* functions
      const mfn = name.startsWith('math.') ? name.slice(5) : MATH_ALIASES.has(name) ? name : null;
      if (mfn) {
        if (mfn === 'sum') {
          const sumKey = `${activeScopePrefix}:${getExprId(call)}`;
          if (barIdx !== null) {
            let cached = taMemo.get(sumKey);
            if (!cached) {
              const s = numArrArg(0);
              const len = intArg(1, undefined, 10);
              const out = new Array<number>(curN).fill(NaN);
              let acc = 0, sinceReset = 0;
              for (let i = 0; i < curN; i++) {
                acc += Number.isFinite(s[i]) ? s[i] : 0;
                if (i >= len) {
                  acc -= Number.isFinite(s[i - len]) ? s[i - len] : 0;
                  sinceReset += 1;
                  if (sinceReset >= 512) {
                    acc = 0;
                    for (let j = i - len + 1; j <= i; j++) acc += Number.isFinite(s[j]) ? s[j] : 0;
                    sinceReset = 0;
                  }
                }
                if (i >= len - 1) out[i] = acc;
              }
              cached = out;
              taMemo.set(sumKey, cached);
            }
            return isArraySeries(cached) ? (cached[barIdx] ?? NaN) : cached;
          }
          const s = numArrArg(0);
          const len = intArg(1, undefined, 10);
          const out = new Array<number>(curN).fill(NaN);
          let acc = 0, sinceReset = 0;
          for (let i = 0; i < curN; i++) {
            acc += Number.isFinite(s[i]) ? s[i] : 0;
            if (i >= len) {
              acc -= Number.isFinite(s[i - len]) ? s[i - len] : 0;
              sinceReset += 1;
              if (sinceReset >= 512) {
                acc = 0;
                for (let j = i - len + 1; j <= i; j++) acc += Number.isFinite(s[j]) ? s[j] : 0;
                sinceReset = 0;
              }
            }
            if (i >= len - 1) out[i] = acc;
          }
          return out;
        }
        const evalVals = call.posArgs.map((e) => evalExpr(e, barIdx));
        const anySeries = barIdx === null && evalVals.some(isArraySeries);
        const applyMath = (vals: number[]): number => {
          switch (mfn) {
            case 'abs': return Math.abs(vals[0]);
            case 'sqrt': return vals[0] >= 0 ? Math.sqrt(vals[0]) : NaN;
            case 'pow': return Math.pow(vals[0], vals[1]);
            case 'log': return vals[0] > 0 ? Math.log(vals[0]) : NaN;
            case 'round': return Math.round(vals[0]);
            case 'floor': return Math.floor(vals[0]);
            case 'ceil': return Math.ceil(vals[0]);
            case 'sign': return Math.sign(vals[0]);
            case 'max': return Math.max(...vals);
            case 'min': return Math.min(...vals);
            case 'avg': return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
            default: return NaN;
          }
        };
        if (anySeries) {
          const arrs = evalVals.map((v) => asNumArray(v, curN));
          if (arrs.length === 1) {
            const a = arrs[0];
            const out = new Array<number>(curN);
            if (mfn === 'abs') { for (let i = 0; i < curN; i++) out[i] = Math.abs(a[i]); return out; }
            if (mfn === 'sqrt') { for (let i = 0; i < curN; i++) out[i] = a[i] >= 0 ? Math.sqrt(a[i]) : NaN; return out; }
            if (mfn === 'log') { for (let i = 0; i < curN; i++) out[i] = a[i] > 0 ? Math.log(a[i]) : NaN; return out; }
            if (mfn === 'round') { for (let i = 0; i < curN; i++) out[i] = Math.round(a[i]); return out; }
            if (mfn === 'floor') { for (let i = 0; i < curN; i++) out[i] = Math.floor(a[i]); return out; }
            if (mfn === 'ceil') { for (let i = 0; i < curN; i++) out[i] = Math.ceil(a[i]); return out; }
            if (mfn === 'sign') { for (let i = 0; i < curN; i++) out[i] = Math.sign(a[i]); return out; }
          } else if (arrs.length === 2) {
            const a = arrs[0];
            const b = arrs[1];
            const out = new Array<number>(curN);
            if (mfn === 'pow') { for (let i = 0; i < curN; i++) out[i] = Math.pow(a[i], b[i]); return out; }
            if (mfn === 'max') { for (let i = 0; i < curN; i++) out[i] = Math.max(a[i], b[i]); return out; }
            if (mfn === 'min') { for (let i = 0; i < curN; i++) out[i] = Math.min(a[i], b[i]); return out; }
            if (mfn === 'avg') { for (let i = 0; i < curN; i++) out[i] = (a[i] + b[i]) * 0.5; return out; }
          }
          const out = new Array<number>(curN);
          const tmp = new Array<number>(arrs.length);
          for (let i = 0; i < curN; i++) {
            for (let k = 0; k < arrs.length; k++) tmp[k] = arrs[k][i];
            out[i] = applyMath(tmp);
          }
          return out;
        }
        return applyMath(evalVals.map((v) => toNum(v)));
      }

      // User-defined function (supports single-line, multi-line & stateful `var` bodies with call-site persistence)
      if (name in userFuncs) {
        const uf = userFuncs[name];
        const localNames = uf.localNames;

        // Fast path for pure stateless single-expression user functions (e.g. window() => time >= start and time <= finish)
        if (barIdx !== null && uf.simpleExpr) {
          if (uf.params.length === 0) {
            return evalExpr(uf.simpleExpr, barIdx);
          }
          const paramCount = uf.params.length;
          const argVals = new Array<Val>(paramCount);
          for (let k = 0; k < paramCount; k++) {
            const pn = uf.params[k];
            const argExpr = pn in call.namedArgs ? call.namedArgs[pn] : call.posArgs[k];
            argVals[k] = argExpr ? evalExpr(argExpr, barIdx) : null;
          }
          const savedHad = new Array<boolean>(paramCount);
          const savedVal = new Array<Val>(paramCount);
          for (let k = 0; k < paramCount; k++) {
            const pn = uf.params[k];
            savedHad[k] = env[pn] !== undefined;
            savedVal[k] = env[pn];
            env[pn] = argVals[k];
          }
          try {
            return evalExpr(uf.simpleExpr, barIdx);
          } finally {
            for (let k = 0; k < paramCount; k++) {
              const pn = uf.params[k];
              if (savedHad[k]) env[pn] = savedVal[k];
              else env[pn] = undefined as unknown as Val;
            }
          }
        }

        const callSiteKey = `${activeScopePrefix}:${call.line}:${name}`;

        const runUserFuncAtBar = (bIdx: number, argVals: Val[]): Val => {
          let state = callSiteStates.get(callSiteKey);
          if (!state) {
            const locals: Record<string, Val[]> = {};
            localNames.forEach((ln) => { locals[ln] = new Array<Val>(curN).fill(null); });
            state = { locals, lastBar: -1 };
            callSiteStates.set(callSiteKey, state);
          }
          // Ensure arrays match curN (e.g. if called on HTF candles)
          localNames.forEach((ln) => {
            if (!state!.locals[ln] || state!.locals[ln].length < curN) {
              const prev = state!.locals[ln] ?? [];
              const next = new Array<Val>(curN).fill(null);
              for (let j = 0; j < Math.min(prev.length, curN); j++) next[j] = prev[j];
              state!.locals[ln] = next;
            }
          });
          // Forward-fill locals from lastBar to bIdx so `[1]` references previous invocation
          if (state.lastBar >= 0 && state.lastBar < bIdx) {
            const from = state.lastBar;
            localNames.forEach((ln) => {
              const arr = state!.locals[ln];
              const lastVal = arr[from];
              for (let j = from + 1; j <= bIdx; j++) {
                arr[j] = lastVal;
              }
            });
          }

          const saved: Record<string, { had: boolean; val: Val }> = {};
          localNames.forEach((ln) => {
            saved[ln] = { had: env[ln] !== undefined, val: env[ln] };
            env[ln] = state!.locals[ln];
          });
          for (let k = 0; k < uf.params.length; k++) {
            const pn = uf.params[k];
            state.locals[pn][bIdx] = argVals[k];
          }
          const prevScope = activeScopePrefix;
          activeScopePrefix = callSiteKey;
          inFuncCallDepth++;
          try {
            let ret: Val = null;
            for (const s of uf.body) {
              ret = execStmtBar(s, bIdx);
            }
            state.lastBar = bIdx;
            return ret;
          } finally {
            inFuncCallDepth--;
            activeScopePrefix = prevScope;
            localNames.forEach((ln) => {
              if (saved[ln].had) env[ln] = saved[ln].val;
              else env[ln] = undefined as unknown as Val;
            });
          }
        };

        if (barIdx !== null) {
          const argVals = uf.params.map((pn, k) => {
            const argExpr = pn in call.namedArgs ? call.namedArgs[pn] : call.posArgs[k];
            return argExpr ? evalExpr(argExpr, barIdx) : null;
          });
          return runUserFuncAtBar(barIdx, argVals);
        }

        // Vectorized top-level call: if body is stateful (var/if/for), run bar-by-bar and collect series/tuple
        if (uf.isStateful && curN > 0) {
          const argSeries = uf.params.map((pn, k) => {
            const argExpr = pn in call.namedArgs ? call.namedArgs[pn] : call.posArgs[k];
            return argExpr ? evalExpr(argExpr, null) : null;
          });
          const firstRes = runUserFuncAtBar(0, argSeries.map((a) => (isArraySeries(a) ? (a[0] ?? null) : a)));
          if (Array.isArray(firstRes)) {
            const cols = firstRes.map((v) => {
              const col = new Array<Val>(curN).fill(null);
              col[0] = v;
              return col;
            });
            for (let i = 1; i < curN; i++) {
              const r = runUserFuncAtBar(i, argSeries.map((a) => (isArraySeries(a) ? (a[i] ?? null) : a)));
              if (Array.isArray(r)) {
                for (let c = 0; c < cols.length; c++) cols[c][i] = r[c] ?? null;
              }
            }
            return cols;
          }
          const out = new Array<Val>(curN).fill(null);
          out[0] = firstRes;
          for (let i = 1; i < curN; i++) {
            out[i] = runUserFuncAtBar(i, argSeries.map((a) => (isArraySeries(a) ? (a[i] ?? null) : a)));
          }
          return out;
        }

        // Pure vectorized user function
        const argVals = uf.params.map((pn, k) => {
          const argExpr = pn in call.namedArgs ? call.namedArgs[pn] : call.posArgs[k];
          return argExpr ? evalExpr(argExpr, null) : null;
        });
        const saved: Record<string, { had: boolean; val: Val }> = {};
        localNames.forEach((ln) => {
          saved[ln] = { had: env[ln] !== undefined, val: env[ln] };
        });
        for (let k = 0; k < uf.params.length; k++) {
          env[uf.params[k]] = argVals[k];
        }
        try {
          return evalStmtList(uf.body, null);
        } finally {
          localNames.forEach((ln) => {
            if (saved[ln].had) env[ln] = saved[ln].val;
            else env[ln] = undefined as unknown as Val;
          });
        }
      }

      // Output: plot(...) — always registers a handle for fill() even if hidden
      if (name === 'plot') {
        const seriesVal = evalExpr(call.posArgs[0] ?? call.namedArgs.series, null);
        const vals = asNumArray(seriesVal, N);
        const offExpr = call.namedArgs.offset;
        const offRaw = offExpr ? evalExpr(offExpr, null) : 0;
        const off = Math.round(toNum(isArraySeries(offRaw) ? offRaw[offRaw.length - 1] : offRaw) || 0);

        const rawPoints: { time: number; value: number }[] = [];
        for (let i = 0; i < N; i++) {
          const tIdx = i + off;
          if (tIdx < 0 || tIdx >= N) continue;
          if (!Number.isFinite(vals[i])) continue;
          rawPoints.push({ time: times[tIdx], value: vals[i] });
        }
        const handleId = `__pine_plot_${plotHandles.size}`;
        plotHandles.set(handleId, rawPoints);

        const dispExpr = call.namedArgs.display;
        const dispRaw = dispExpr ? evalExpr(dispExpr, null) : 15;
        const hiddenFromPane = isArraySeries(dispRaw)
          ? dispRaw.every((d) => isDisplayHiddenFromPane(d))
          : isDisplayHiddenFromPane(dispRaw);
        const visibleInStatusLine = isArraySeries(dispRaw)
          ? dispRaw.some((d) => isDisplayVisibleInStatusLine(d))
          : isDisplayVisibleInStatusLine(dispRaw);
        if (hiddenFromPane && !visibleInStatusLine) return handleId;

        const cExpr = call.namedArgs.color ?? call.posArgs[2];
        const cRaw = cExpr ? evalExpr(cExpr, null) : '#2962FF';
        if (cExpr && !isArraySeries(cRaw) && isTransparentColor(cRaw)) return handleId;

        const tVal = call.namedArgs.title ?? call.posArgs[1];
        const titleRaw = tVal ? evalExpr(tVal, null) : undefined;
        const titleStr = typeof titleRaw === 'string'
          ? titleRaw
          : `Plot ${plots.length + 1}`;
        const isConstColor = !isArraySeries(cRaw);
        const isConstDisp = !isArraySeries(dispRaw);
        const constColorStr = isConstColor ? String(cRaw) : '#2962FF';
        const cArr = isConstColor ? null : (cRaw as Val[]);
        const dispArr = isConstDisp ? null : (dispRaw as Val[]);
        const lwExpr = call.namedArgs.linewidth ?? call.posArgs[3];
        const lwRaw = lwExpr ? evalExpr(lwExpr, null) : 1;
        const lw = Math.max(1, Math.min(4, Math.round(toNum(isArraySeries(lwRaw) ? lwRaw[lwRaw.length - 1] : lwRaw) || 1)));
        const stExpr = call.namedArgs.style ?? call.posArgs[4];
        const stRaw = stExpr ? String(evalExpr(stExpr, null) ?? '') : '';
        const style: PinePlotOutput['style'] = PLOT_STYLE_MAP[stRaw] ?? 'line';

        const data: PinePlotOutput['data'] = [];
        let lastColor = constColorStr;
        let firstValidColor: string | null = isConstColor ? constColorStr : null;
        if (cArr) {
          for (let ci = 0; ci < cArr.length; ci++) {
            const c = cArr[ci];
            if (!isTransparentColor(c)) {
              firstValidColor = String(c);
              break;
            }
          }
        }
        if (isConstColor && isConstDisp) {
          const skipConstDisp = hiddenFromPane
            ? !isDisplayVisibleInStatusLine(dispRaw)
            : isDisplayHiddenFromPane(dispRaw);
          if (!skipConstDisp) {
            for (let i = 0; i < N; i++) {
              const tIdx = i + off;
              if (tIdx < 0 || tIdx >= N) continue;
              const v = vals[i];
              if (!Number.isFinite(v)) continue;
              data.push({ time: times[tIdx], value: v });
            }
          }
        } else {
          for (let i = 0; i < N; i++) {
            const tIdx = i + off;
            if (tIdx < 0 || tIdx >= N) continue;
            if (dispArr) {
              const d = dispArr[i];
              if (hiddenFromPane ? !isDisplayVisibleInStatusLine(d) : isDisplayHiddenFromPane(d)) continue;
            }
            const v = vals[i];
            if (!Number.isFinite(v)) continue;
            if (cArr) {
              const barColor = cArr[i];
              if (isTransparentColor(barColor)) continue;
              const colorStr = String(barColor);
              lastColor = colorStr;
              data.push({ time: times[tIdx], value: v, color: colorStr });
            } else {
              data.push({ time: times[tIdx], value: v });
            }
          }
        }
        const defaultPlotColor = isConstColor ? constColorStr : (data.length > 0 ? lastColor : (firstValidColor ?? '#2962FF'));
        plots.push({
          title: titleStr,
          style,
          color: defaultPlotColor,
          lineWidth: lw,
          lineBreak: stRaw === 'plot.style_linebr' || stRaw === 'plot.style_steplinebr' ? true : undefined,
          statusLineOnly: hiddenFromPane ? true : undefined,
          data,
        });
        return handleId;
      }

      // Output: hline(...) — registers handle for fill()
      if (name === 'hline') {
        const pVal = arg(0, 'price');
        const price = toNum(isArraySeries(pVal) ? pVal[pVal.length - 1] : pVal);
        if (Number.isFinite(price)) {
          const handleId = `__pine_hline_${hlineHandles.size}`;
          hlineHandles.set(handleId, price);
          const tStr = String(arg(1, 'title') ?? '');
          const cStr = String(arg(2, 'color') ?? '#787B86');
          const stRaw = String(arg(3, 'linestyle') ?? 'hline.style_dashed');
          const lw = Math.max(1, Math.min(4, Math.round(toNum(arg(4, 'linewidth') ?? 1) || 1)));
          hlines.push({
            price,
            title: tStr,
            color: cStr,
            lineStyle: HLINE_STYLE_MAP[stRaw] ?? 'dashed',
            lineWidth: lw,
          });
          return handleId;
        }
        return null;
      }

      // Output: fill(hline1|plot1, hline2|plot2, ...)
      if (name === 'fill') {
        const dispExpr = call.namedArgs.display;
        const dispRaw = dispExpr ? evalExpr(dispExpr, null) : 15;
        if (isDisplayHiddenFromPane(dispRaw)) return null;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => isDisplayHiddenFromPane(d))) return null;

        const h1 = String(evalExpr(call.posArgs[0] ?? call.namedArgs.hline1 ?? call.namedArgs.plot1, null) ?? '');
        const h2 = String(evalExpr(call.posArgs[1] ?? call.namedArgs.hline2 ?? call.namedArgs.plot2, null) ?? '');
        const tExpr = call.namedArgs.title;
        const fTitle = tExpr ? String(evalExpr(tExpr, null) ?? '') : undefined;

        const pickSolidColor = (cVal: Val): string | null => {
          if (isArraySeries(cVal)) {
            for (let k = cVal.length - 1; k >= 0; k--) {
              if (!isTransparentColor(cVal[k])) return String(cVal[k]);
            }
            return null;
          }
          return isTransparentColor(cVal) ? null : String(cVal);
        };

        if (hlineHandles.has(h1) && hlineHandles.has(h2)) {
          const cExpr = call.namedArgs.color ?? call.posArgs[2];
          const color = pickSolidColor(cExpr ? evalExpr(cExpr, null) : 'rgba(41, 98, 255, 0.10)');
          if (color) {
            fills.push({
              kind: 'hline',
              price1: hlineHandles.get(h1)!,
              price2: hlineHandles.get(h2)!,
              color,
              title: fTitle,
            });
          }
          return null;
        }

        if (plotHandles.has(h1) && plotHandles.has(h2)) {
          const isGradient =
            call.namedArgs.top_color !== undefined ||
            call.namedArgs.bottom_color !== undefined ||
            call.posArgs.length >= 4;
          const d1 = plotHandles.get(h1)!;
          const d2 = plotHandles.get(h2)!;
          if (isGradient) {
            const tvExpr = call.namedArgs.top_value ?? call.posArgs[2];
            const bvExpr = call.namedArgs.bottom_value ?? call.posArgs[3];
            const tcExpr = call.namedArgs.top_color ?? call.posArgs[4];
            const bcExpr = call.namedArgs.bottom_color ?? call.posArgs[5];
            const topValue = toNum(tvExpr ? evalExpr(tvExpr, null) : NaN);
            const bottomValue = toNum(bvExpr ? evalExpr(bvExpr, null) : NaN);
            const topColor = String(tcExpr ? (evalExpr(tcExpr, null) ?? 'rgba(8, 153, 129, 0.45)') : 'rgba(8, 153, 129, 0.45)');
            const bottomColor = String(bcExpr ? (evalExpr(bcExpr, null) ?? 'rgba(8, 153, 129, 0.00)') : 'rgba(8, 153, 129, 0.00)');
            if (Number.isFinite(topValue) && Number.isFinite(bottomValue) && d1.length > 0 && d2.length > 0) {
              fills.push({
                kind: 'gradient',
                data1: d1,
                data2: d2,
                topValue,
                bottomValue,
                topColor,
                bottomColor,
                title: fTitle,
              });
            }
          } else {
            const cExpr = call.namedArgs.color ?? call.posArgs[2];
            const color = pickSolidColor(cExpr ? evalExpr(cExpr, null) : 'rgba(41, 98, 255, 0.10)');
            if (color && d1.length > 0 && d2.length > 0) {
              fills.push({
                kind: 'plot',
                data1: d1,
                data2: d2,
                color,
                title: fTitle,
              });
            }
          }
        }
        return null;
      }

      // Output: plotshape(...) / plotchar(...)
      if (name === 'plotshape' || name === 'plotchar') {
        const dispExpr = call.namedArgs.display;
        const dispRaw = dispExpr ? evalExpr(dispExpr, null) : 15;
        if (isDisplayHiddenFromPane(dispRaw)) return null;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => isDisplayHiddenFromPane(d))) return null;

        const condArr = asBoolArray(evalExpr(call.posArgs[0] ?? call.namedArgs.series, null), N);
        const shapeRaw = String(evalExpr(call.namedArgs.style ?? call.posArgs[2], null) ?? (name === 'plotchar' ? 'shape.circle' : 'shape.triangleup'));
        const locRaw = String(evalExpr(call.namedArgs.location ?? call.posArgs[3], null) ?? 'location.abovebar');
        const cRaw = evalExpr(call.namedArgs.color ?? call.posArgs[4], null);
        const cArr = asStrArray(cRaw, N, '#2962FF');
        const textRaw = call.namedArgs.text ?? (name === 'plotchar' ? call.posArgs[2] : undefined);
        const textStr = textRaw ? String(evalExpr(textRaw, null) ?? '') : '';
        const titleRaw = call.namedArgs.title;
        const shapeTitle = titleRaw
          ? String(evalExpr(titleRaw, null) ?? '')
          : textStr || (name === 'plotchar' ? 'Plotchar' : 'Plotshape');
        const textColorRaw = call.namedArgs.textcolor;
        const textColorVal = textColorRaw ? evalExpr(textColorRaw, null) : '#FFFFFF';
        const textColorStr = isArraySeries(textColorVal)
          ? String(textColorVal.find((v) => !isTransparentColor(v)) ?? '#FFFFFF')
          : !isTransparentColor(textColorVal)
          ? String(textColorVal)
          : '#FFFFFF';
        const offExpr = call.namedArgs.offset;
        const offRaw = offExpr ? evalExpr(offExpr, null) : 0;
        const off = Math.round(toNum(isArraySeries(offRaw) ? offRaw[offRaw.length - 1] : offRaw) || 0);

        const locNormRaw = locRaw.replace(/^location\./, '');
        const normLocation: PineShapeSeriesOutput['location'] =
          locNormRaw === 'belowbar' ||
          locNormRaw === 'abovebar' ||
          locNormRaw === 'top' ||
          locNormRaw === 'bottom' ||
          locNormRaw === 'absolute'
            ? locNormRaw
            : 'abovebar';

        const firstShapeColor =
          cArr.find((v) => typeof v === 'string' && v && !isTransparentColor(v)) ?? '#2962FF';

        const shape = SHAPE_MAP[shapeRaw] ?? 'arrowUp';
        const position: PineMarkerOutput['position'] =
          locRaw === 'location.absolute'
            ? shape === 'arrowUp'
              ? 'belowBar'
              : shape === 'arrowDown'
              ? 'aboveBar'
              : 'inBar'
            : LOCATION_MAP[locRaw] ?? (shape === 'arrowUp' ? 'belowBar' : 'aboveBar');

        const shapePoints: { time: number; color?: string }[] = [];
        for (let i = 0; i < N; i++) {
          const tIdx = i + off;
          if (tIdx < 0 || tIdx >= N) continue;
          if (condArr[i]) {
            shapePoints.push({ time: times[tIdx], color: cArr[i] });
            markers.push({
              time: times[tIdx],
              position,
              shape,
              color: cArr[i],
              text: textStr || undefined,
            });
          }
        }
        shapes.push({
          title: shapeTitle,
          style: shapeRaw,
          location: normLocation,
          color: firstShapeColor,
          textColor: textColorStr,
          text: textStr,
          points: shapePoints,
        });
        return null;
      }

      // Strategy orders (evaluated inside bar loop or vectorized)
      if (name === 'strategy.entry') {
        const id = String(arg(0, 'id') ?? 'Entry');
        const dirRaw = String(arg(1, 'direction') ?? 'long');
        const dir: 1 | -1 = dirRaw === 'short' ? -1 : 1;
        const qtyExpr = call.namedArgs.qty ?? call.posArgs[2];
        const commentRaw = call.namedArgs.comment !== undefined ? ev(call.namedArgs.comment) : undefined;
        const commentStr = typeof commentRaw === 'string' && commentRaw ? commentRaw : id;
        const whenExpr = call.namedArgs.when;
        const runAt = (i: number) => {
          if (!stratCalcOnEveryTick && !lastBarConfirmed && i === N - 1) return;
          if (isBeforeStratWindow(i) || isAfterStratWindow(i)) return;
          if (whenExpr && !toBool(evalExpr(whenExpr, i))) return;
          const mKey = `${times[i]}:${dir}`;
          if (!stratPos || stratPos.dir !== dir) {
            if (stratPos) {
              const prevDir = stratPos.dir;
              const prevQty = stratPos.qty;
              const prevId = stratPos.id;
              const prevEntryPrice = stratPos.entryPrice;
              closeStratPos(i, closes[i], commentStr);
              const closedTrade = stratRawTrades[stratRawTrades.length - 1];
              tradeMarkers.push({
                time: times[i],
                price: closes[i],
                kind: prevDir === 1 ? 'close_long' : 'close_short',
                text: 'Close position order',
                qty: prevQty,
              });
              strategyEvents.push({
                time: times[i],
                barIndex: i,
                eventKey: nextBarEventKey(times[i], `${prevDir === 1 ? 'close_long' : 'close_short'}:${prevId}:reverse`),
                kind: prevDir === 1 ? 'close_long' : 'close_short',
                action: prevDir === 1 ? 'sell' : 'buy',
                id: prevId,
                comment: 'Close position order',
                price: closes[i],
                qty: prevQty,
                marketPosition: 'flat',
                marketPositionSize: 0,
                exitReason: 'reverse',
                entryPrice: prevEntryPrice,
                pnl: closedTrade?.pnl,
              });
            }
            const rawQty = qtyExpr ? toNum(evalExpr(qtyExpr, i)) : NaN;
            const explicitQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : undefined;
            openStratPos(i, dir, id, closes[i], explicitQty);
            if (stratPos) {
              const curPos = stratPos;
              tradeMarkers.push({
                time: times[i],
                price: closes[i],
                kind: dir === 1 ? 'entry_long' : 'entry_short',
                text: commentStr,
                qty: curPos.qty,
              });
              strategyEvents.push({
                time: times[i],
                barIndex: i,
                eventKey: nextBarEventKey(times[i], `${dir === 1 ? 'entry_long' : 'entry_short'}:${id}`),
                kind: dir === 1 ? 'entry_long' : 'entry_short',
                action: dir === 1 ? 'buy' : 'sell',
                id,
                comment: commentStr,
                price: closes[i],
                qty: curPos.qty,
                marketPosition: dir === 1 ? 'long' : 'short',
                marketPositionSize: dir * curPos.qty,
                entryPrice: closes[i],
              });
            }
            if (stratPos && !stratSeenMarkers.has(mKey)) {
              stratSeenMarkers.add(mKey);
              markers.push({
                time: times[i],
                position: dir === 1 ? 'belowBar' : 'aboveBar',
                shape: dir === 1 ? 'arrowUp' : 'arrowDown',
                color: dir === 1 ? '#2962FF' : '#F23645',
                text: commentStr,
              });
            }
          }
        };
        if (barIdx !== null) runAt(barIdx);
        else {
          for (let i = 0; i < N; i++) {
            if (stratPos) {
              if (highs[i] > stratPos.maxHigh) stratPos.maxHigh = highs[i];
              if (lows[i] < stratPos.minLow) stratPos.minLow = lows[i];
            }
            runAt(i);
            const u = stratPos
              ? (closes[i] - stratPos.entryPrice) * stratPos.qty * stratPos.dir - stratPos.entryCommission
              : 0;
            barEquityArr[i] = stratEquity + u;
          }
        }
        return null;
      }

      if (name === 'strategy.close' || name === 'strategy.close_all') {
        const isCloseAll = name === 'strategy.close_all';
        const idRaw = !isCloseAll ? arg(0, 'id') : undefined;
        const idFilter = idRaw !== undefined && idRaw !== null ? String(idRaw) : '';
        const commentRaw = isCloseAll
          ? call.namedArgs.comment !== undefined
            ? ev(call.namedArgs.comment)
            : call.posArgs[0] !== undefined
            ? ev(call.posArgs[0])
            : undefined
          : call.namedArgs.comment !== undefined
          ? ev(call.namedArgs.comment)
          : call.posArgs[1] !== undefined
          ? ev(call.posArgs[1])
          : undefined;
        const defaultCloseComment = isCloseAll
          ? 'Close position order'
          : idFilter
          ? `Close entry(s) order ${idFilter}`
          : 'Close position order';
        const commentStr =
          typeof commentRaw === 'string' && commentRaw ? commentRaw : defaultCloseComment;
        const whenExpr = call.namedArgs.when;
        const runAt = (i: number) => {
          if (!stratCalcOnEveryTick && !lastBarConfirmed && i === N - 1) return;
          if (isAfterStratWindow(i)) return;
          if (whenExpr && !toBool(evalExpr(whenExpr, i))) return;
          if (stratPos && (isCloseAll || !idFilter || stratPos.id === idFilter)) {
            const closeDir = stratPos.dir;
            const closedQty = stratPos.qty;
            const closedId = stratPos.id;
            const prevEntryPrice = stratPos.entryPrice;
            closeStratPos(i, closes[i], commentStr);
            const closedTrade = stratRawTrades[stratRawTrades.length - 1];
            tradeMarkers.push({
              time: times[i],
              price: closes[i],
              kind: closeDir === 1 ? 'close_long' : 'close_short',
              text: commentStr,
              qty: closedQty,
            });
            strategyEvents.push({
              time: times[i],
              barIndex: i,
              eventKey: nextBarEventKey(times[i], `${closeDir === 1 ? 'close_long' : 'close_short'}:${closedId}:signal`),
              kind: closeDir === 1 ? 'close_long' : 'close_short',
              action: closeDir === 1 ? 'sell' : 'buy',
              id: closedId,
              comment: commentStr,
              price: closes[i],
              qty: closedQty,
              marketPosition: 'flat',
              marketPositionSize: 0,
              exitReason: 'signal',
              entryPrice: prevEntryPrice,
              pnl: closedTrade?.pnl,
            });
            markers.push({
              time: times[i],
              position: closeDir === 1 ? 'aboveBar' : 'belowBar',
              shape: closeDir === 1 ? 'arrowDown' : 'arrowUp',
              color: '#B535F6',
              text: commentStr,
            });
          }
        };
        if (barIdx !== null) runAt(barIdx);
        else {
          for (let i = 0; i < N; i++) {
            runAt(i);
            const u = stratPos
              ? (closes[i] - stratPos.entryPrice) * stratPos.qty * stratPos.dir - stratPos.entryCommission
              : 0;
            barEquityArr[i] = stratEquity + u;
          }
        }
        return null;
      }

      if (name === 'strategy.exit') {
        const id = String(arg(0, 'id') ?? 'Exit');
        const fromEntryRaw = arg(1, 'from_entry');
        const fromEntry = typeof fromEntryRaw === 'string' && fromEntryRaw ? fromEntryRaw : undefined;
        const stopVal = call.namedArgs.stop !== undefined ? toNum(ev(call.namedArgs.stop)) : NaN;
        const limitVal = call.namedArgs.limit !== undefined ? toNum(ev(call.namedArgs.limit)) : NaN;
        const commentRaw = call.namedArgs.comment !== undefined ? ev(call.namedArgs.comment) : undefined;
        const commentStr = typeof commentRaw === 'string' && commentRaw ? commentRaw : id;
        const commentProfitRaw = call.namedArgs.comment_profit !== undefined ? ev(call.namedArgs.comment_profit) : undefined;
        const commentProfit = typeof commentProfitRaw === 'string' && commentProfitRaw ? commentProfitRaw : undefined;
        const commentLossRaw = call.namedArgs.comment_loss !== undefined ? ev(call.namedArgs.comment_loss) : undefined;
        const commentLoss = typeof commentLossRaw === 'string' && commentLossRaw ? commentLossRaw : undefined;
        if (barIdx !== null && !isAfterStratWindow(barIdx) && (Number.isFinite(stopVal) || Number.isFinite(limitVal))) {
          stratPendingExit = {
            fromEntry,
            stop: Number.isFinite(stopVal) ? stopVal : undefined,
            limit: Number.isFinite(limitVal) ? limitVal : undefined,
            comment: commentStr,
            commentProfit,
            commentLoss,
            placedBar: barIdx,
          };
        }
        return null;
      }

      // strategy.closedtrades.* trade accessor functions
      if (name.startsWith('strategy.closedtrades.')) {
        const cfn = name.slice('strategy.closedtrades.'.length);
        const rawIdx = arg(0, 'trade_num');
        const idx = Math.trunc(toNum(isArraySeries(rawIdx) ? rawIdx[barIdx ?? rawIdx.length - 1] : rawIdx));
        const tr = idx >= 0 && idx < stratRawTrades.length ? stratRawTrades[idx] : undefined;
        if (cfn === 'profit') return tr ? tr.pnl : NaN;
        if (cfn === 'commission') return tr ? tr.commission : NaN;
        if (cfn === 'entry_price') return tr ? tr.entryPrice : NaN;
        if (cfn === 'exit_price') return tr ? tr.exitPrice : NaN;
        if (cfn === 'size') return tr ? tr.dir * tr.qty : NaN;
        if (cfn === 'entry_bar_index') return tr ? tr.entryBar : NaN;
        if (cfn === 'exit_bar_index') return tr ? tr.exitBar : NaN;
        if (cfn === 'entry_time') return tr ? (tr.entryTime < 1e12 ? tr.entryTime * 1000 : tr.entryTime) : NaN;
        if (cfn === 'exit_time') return tr ? (tr.exitTime < 1e12 ? tr.exitTime * 1000 : tr.exitTime) : NaN;
        if (cfn === 'entry_id') return tr ? tr.entrySignal : '';
        if (cfn === 'exit_id') return tr ? tr.exitSignal : '';
        if (cfn === 'max_runup') return tr ? tr.runup : NaN;
        if (cfn === 'max_drawdown') return tr ? tr.drawdown : NaN;
        return NaN;
      }

      // table.* support (builds overlay table rendered on chart)
      if (name === 'table.new') {
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);
        const pos = String(pickScalar(arg(0, 'position')) ?? 'position.top_right');
        const columns = Math.max(1, Math.round(toNum(pickScalar(arg(1, 'columns'))) || 1));
        const rows = Math.max(1, Math.round(toNum(pickScalar(arg(2, 'rows'))) || 1));
        const bgRaw = pickScalar(arg(3, 'bgcolor'));
        const frameColorRaw = pickScalar(arg(4, 'frame_color'));
        const frameWidthRaw = pickScalar(arg(5, 'frame_width'));
        const borderWidthRaw = pickScalar(arg(6, 'border_width'));
        const borderColorRaw = pickScalar(arg(7, 'border_color'));
        const tid = `__pine_table_${tableStore.size}`;
        tableStore.set(tid, {
          id: tid,
          position: pos,
          columns,
          rows,
          bgcolor: typeof bgRaw === 'string' && bgRaw ? bgRaw : undefined,
          frameColor: typeof frameColorRaw === 'string' && frameColorRaw ? frameColorRaw : undefined,
          frameWidth: Number.isFinite(toNum(frameWidthRaw)) ? toNum(frameWidthRaw) : undefined,
          borderWidth: Number.isFinite(toNum(borderWidthRaw)) ? toNum(borderWidthRaw) : undefined,
          borderColor: typeof borderColorRaw === 'string' && borderColorRaw ? borderColorRaw : undefined,
          cells: new Map<string, PineTableCell>(),
        });
        return tid;
      }

      if (name === 'table.cell') {
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);
        const tid = String(pickScalar(arg(0, 'table_id')) ?? '');
        const tbl = tableStore.get(tid);
        if (!tbl) return null;
        const col = Math.max(0, Math.round(toNum(pickScalar(arg(1, 'column'))) || 0));
        const row = Math.max(0, Math.round(toNum(pickScalar(arg(2, 'row'))) || 0));
        const txtRaw = pickScalar(arg(3, 'text'));
        const textColorRaw = pickScalar(arg(5, 'text_color'));
        const textHalignRaw = pickScalar(arg(6, 'text_halign'));
        const textSizeRaw = pickScalar(arg(8, 'text_size'));
        const bgcolorRaw = pickScalar(arg(9, 'bgcolor'));
        tbl.cells.set(`${row}:${col}`, {
          col,
          row,
          text: txtRaw === null || txtRaw === undefined ? '' : String(txtRaw),
          bgcolor: typeof bgcolorRaw === 'string' && bgcolorRaw ? bgcolorRaw : undefined,
          textColor: typeof textColorRaw === 'string' && textColorRaw ? textColorRaw : undefined,
          textSize: typeof textSizeRaw === 'string' && textSizeRaw ? textSizeRaw : undefined,
          textHalign: typeof textHalignRaw === 'string' && textHalignRaw ? textHalignRaw : undefined,
        });
        return null;
      }

      if (name === 'table.clear') {
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);
        const tid = String(pickScalar(arg(0, 'table_id')) ?? '');
        const tbl = tableStore.get(tid);
        if (tbl) {
          if (call.posArgs.length >= 5 || 'end_row' in call.namedArgs) {
            const c0 = Math.max(0, Math.round(toNum(pickScalar(arg(1, 'start_column'))) || 0));
            const r0 = Math.max(0, Math.round(toNum(pickScalar(arg(2, 'start_row'))) || 0));
            const c1 = Math.round(toNum(pickScalar(arg(3, 'end_column'))) || tbl.columns - 1);
            const r1 = Math.round(toNum(pickScalar(arg(4, 'end_row'))) || tbl.rows - 1);
            for (let r = r0; r <= r1; r++) {
              for (let c = c0; c <= c1; c++) {
                tbl.cells.delete(`${r}:${c}`);
              }
            }
          } else {
            tbl.cells.clear();
          }
        }
        return null;
      }

      if (name === 'table.delete') {
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);
        const tid = String(pickScalar(arg(0, 'table_id')) ?? '');
        tableStore.delete(tid);
        return null;
      }

      if (name.startsWith('table.cell_set_')) {
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);
        const tid = String(pickScalar(arg(0, 'table_id')) ?? '');
        const tbl = tableStore.get(tid);
        if (!tbl) return null;
        const col = Math.max(0, Math.round(toNum(pickScalar(arg(1, 'column'))) || 0));
        const row = Math.max(0, Math.round(toNum(pickScalar(arg(2, 'row'))) || 0));
        const key = `${row}:${col}`;
        const existing = tbl.cells.get(key) ?? { col, row, text: '' };
        const valExpr = call.namedArgs[TABLE_CELL_SET_NAMED_KEYS[name]] ?? call.posArgs[3];
        const val = pickScalar(ev(valExpr));
        if (name === 'table.cell_set_text') existing.text = val === null || val === undefined ? '' : String(val);
        else if (name === 'table.cell_set_bgcolor' && typeof val === 'string') existing.bgcolor = val;
        else if (name === 'table.cell_set_text_color' && typeof val === 'string') existing.textColor = val;
        else if (name === 'table.cell_set_text_size' && typeof val === 'string') existing.textSize = val;
        else if (name === 'table.cell_set_text_halign' && typeof val === 'string') existing.textHalign = val;
        tbl.cells.set(key, existing);
        return null;
      }

      // alertcondition(condition, title, message)
      if (name === 'alertcondition') {
        const condRaw = arg(0, 'condition');
        const titleRaw = arg(1, 'title');
        const msgRaw = arg(2, 'message');
        const pickStr = (v: Val, fallback: string) => {
          const s = isArraySeries(v) ? v[barIdx ?? v.length - 1] : v;
          return typeof s === 'string' && s.trim() ? s.trim() : fallback;
        };
        const siteKey = `${call.line}:${pickStr(titleRaw, '')}`;
        let entry = alertConditionMap.get(siteKey);
        if (!entry) {
          const fallbackTitle = `Alert condition ${alertConditionMap.size + 1}`;
          const condTitle = pickStr(titleRaw, fallbackTitle);
          entry = {
            index: alertConditionMap.size,
            title: condTitle,
            message: pickStr(msgRaw, condTitle),
            triggeredTimes: [],
          };
          alertConditionMap.set(siteKey, entry);
        }
        if (barIdx !== null) {
          if (toBool(condRaw) && times[barIdx] !== undefined) {
            entry.triggeredTimes.push(times[barIdx]);
          }
        } else {
          for (let i = 0; i < N; i++) {
            const v = isArraySeries(condRaw) ? condRaw[i] : condRaw;
            if (toBool(v)) entry.triggeredTimes.push(times[i]);
          }
        }
        return null;
      }

      // alert(message, freq)
      if (name === 'alert') {
        const msgRaw = arg(0, 'message');
        const freqRaw = arg(1, 'freq');
        const pickScalar = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);
        const freqVal = String(pickScalar(freqRaw) ?? 'once_per_bar');
        const freq: 'once_per_bar' | 'once_per_bar_close' | 'all' =
          freqVal === 'once_per_bar_close'
            ? 'once_per_bar_close'
            : freqVal === 'all'
            ? 'all'
            : 'once_per_bar';
        if (barIdx !== null && times[barIdx] !== undefined) {
          const m = pickScalar(msgRaw);
          alertCalls.push({
            time: times[barIdx],
            barIndex: barIdx,
            message: m === null || m === undefined ? '' : String(m),
            freq,
          });
        } else if (N > 0) {
          const i = N - 1;
          const m = isArraySeries(msgRaw) ? msgRaw[i] : msgRaw;
          alertCalls.push({
            time: times[i],
            barIndex: i,
            message: m === null || m === undefined ? '' : String(m),
            freq,
          });
        }
        return null;
      }

      // runtime.error
      if (name === 'runtime.error') {
        const msgVal = arg(0, 'message');
        const msg = isArraySeries(msgVal) ? msgVal[barIdx ?? msgVal.length - 1] : msgVal;
        throw new PineError(String(msg ?? 'Runtime error'), call.line);
      }

      // timeframe.in_seconds
      if (name === 'timeframe.in_seconds') {
        const tfArg = arg(0, 'timeframe');
        const tfStr = isArraySeries(tfArg) ? tfArg[barIdx ?? tfArg.length - 1] : tfArg;
        if (typeof tfStr === 'string' && tfStr.trim()) {
          return parseIntervalInfo(tfStr, []).seconds;
        }
        return tfInfo.seconds;
      }

      // request.currency_rate(from, to)
      if (name === 'request.currency_rate') {
        const fromV = arg(0, 'from');
        const toV = arg(1, 'to');
        const fromS = String((isArraySeries(fromV) ? fromV[barIdx ?? fromV.length - 1] : fromV) ?? '');
        const toS = String((isArraySeries(toV) ? toV[barIdx ?? toV.length - 1] : toV) ?? '');
        return currencyRate(fromS, toS);
      }

      // Output: bgcolor(color, offset, editable, show_last, title, display)
      if (name === 'bgcolor') {
        const dispExpr = call.namedArgs.display;
        const dispRaw = dispExpr ? evalExpr(dispExpr, barIdx) : 15;
        if (isDisplayHiddenFromPane(dispRaw)) return null;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => isDisplayHiddenFromPane(d))) return null;

        const colorExpr = call.namedArgs.color ?? call.posArgs[0];
        if (!colorExpr) return null;
        const titleExpr = call.namedArgs.title ?? call.posArgs[4];
        const offsetExpr = call.namedArgs.offset ?? call.posArgs[1];
        const bgTitleRaw = titleExpr ? evalExpr(titleExpr, barIdx) : undefined;
        const bgTitle =
          typeof bgTitleRaw === 'string' && bgTitleRaw.trim()
            ? bgTitleRaw.trim()
            : isArraySeries(bgTitleRaw) && typeof bgTitleRaw[0] === 'string'
            ? bgTitleRaw[0]
            : 'Background';
        const offRaw = offsetExpr ? evalExpr(offsetExpr, barIdx) : 0;
        const off = Math.round(toNum(isArraySeries(offRaw) ? offRaw[offRaw.length - 1] : offRaw) || 0);

        const siteKey = `${call.line}:${bgTitle}`;
        let entry = bgColorMap.get(siteKey);
        if (!entry) {
          entry = { title: bgTitle, bars: [] };
          bgColorMap.set(siteKey, entry);
        }

        if (barIdx !== null) {
          const c = evalExpr(colorExpr, barIdx);
          const tIdx = barIdx + off;
          if (!isTransparentColor(c) && tIdx >= 0 && tIdx < curN) {
            entry.bars.push({ time: times[tIdx], color: String(c) });
          }
        } else {
          const cRaw = evalExpr(colorExpr, null);
          const dispArr = isArraySeries(dispRaw) ? dispRaw : null;
          for (let i = 0; i < curN; i++) {
            if (dispArr && isDisplayHiddenFromPane(dispArr[i])) continue;
            const c = isArraySeries(cRaw) ? cRaw[i] : cRaw;
            const tIdx = i + off;
            if (!isTransparentColor(c) && tIdx >= 0 && tIdx < curN) {
              entry.bars.push({ time: times[tIdx], color: String(c) });
            }
          }
        }
        return null;
      }

      // request.security(symbol, timeframe, expression, ...) & v4 security(...)
      if (name === 'request.security' || name === 'security') {
        if (call.posArgs[0]) ev(call.posArgs[0]);
        const tfExpr = call.namedArgs.timeframe ?? call.posArgs[1];
        const exprArg = call.namedArgs.expression ?? call.posArgs[2];
        if (!exprArg) return null;

        const tfVal = tfExpr ? evalExpr(tfExpr, barIdx) : '';
        const tfStr = String(isArraySeries(tfVal) ? tfVal[tfVal.length - 1] : (tfVal ?? ''));
        const { interval: reqInterval, seconds: reqSec } = normalizePineTimeframeToInterval(tfStr);
        const isDifferentTf =
          tfStr.trim().length > 0 &&
          (reqSec !== tfInfo.seconds ||
            Boolean(reqInterval && context?.interval && reqInterval !== context.interval));

        if (isDifferentTf && curCandles.length > 0) {
          const secKey = `${activeScopePrefix}:${getExprId(call)}:${reqInterval ?? ''}:${reqSec}:${tfStr}`;
          const cachedSec = barIdx !== null ? securityMemo.get(secKey) : undefined;
          if (barIdx !== null && cachedSec !== undefined) {
            if (Array.isArray(cachedSec) && cachedSec.length > 0 && Array.isArray(cachedSec[0])) {
              return cachedSec.map((el) => (isArraySeries(el) ? (el[barIdx] ?? null) : el));
            }
            return isArraySeries(cachedSec) ? (cachedSec[barIdx] ?? null) : cachedSec;
          }
          let htfCandles = reqInterval ? context?.mtfCandles?.[reqInterval] : undefined;
          if ((!htfCandles || htfCandles.length === 0) && reqSec > tfInfo.seconds) {
            htfCandles = resampledHtfCache.get(reqSec);
            if (!htfCandles) {
              htfCandles = resampleCandlesToTimeframe(curCandles, reqSec);
              resampledHtfCache.set(reqSec, htfCandles);
            }
          }
          if (htfCandles && htfCandles.length > 0) {
            const evalExprOnCandles = (ex: Expr, target: Candle[]): Val => {
              const prevCandles = curCandles;
              const prevN = curN;
              const prevOpens = opens;
              const prevHighs = highs;
              const prevLows = lows;
              const prevCloses = closes;
              const prevVolumes = volumes;
              const prevTimes = times;
              const prevTimesMs = timesMs;
              const prevBarIndices = barIndices;
              const prevHl2 = hl2;
              const prevHlc3 = hlc3;
              const prevOhlc4 = ohlc4;
              const prevHlcc4 = hlcc4;
              const savedEnv: Record<string, { had: boolean; val: Val }> = {};
              const envKeys = [
                'open', 'high', 'low', 'close', 'volume', 'time', 'bar_index',
                'hl2', 'hlc3', 'ohlc4', 'hlcc4',
                ...Array.from(sourceInputVars.keys()),
              ];
              for (const k of envKeys) savedEnv[k] = { had: env[k] !== undefined, val: env[k] };

              let derived = htfDerivedCache.get(target);
              if (!derived) {
                const tLen = target.length;
                derived = {
                  opens: new Array<number>(tLen),
                  highs: new Array<number>(tLen),
                  lows: new Array<number>(tLen),
                  closes: new Array<number>(tLen),
                  volumes: new Array<number>(tLen),
                  times: new Array<number>(tLen),
                  timesMs: new Array<number>(tLen),
                  barIndices: new Array<number>(tLen),
                  hl2: new Array<number>(tLen),
                  hlc3: new Array<number>(tLen),
                  ohlc4: new Array<number>(tLen),
                  hlcc4: new Array<number>(tLen),
                };
                for (let ti = 0; ti < tLen; ti++) {
                  const c = target[ti];
                  derived.opens[ti] = c.open;
                  derived.highs[ti] = c.high;
                  derived.lows[ti] = c.low;
                  derived.closes[ti] = c.close;
                  derived.volumes[ti] = c.volume;
                  derived.times[ti] = c.time;
                  derived.timesMs[ti] = c.time < 1e12 ? c.time * 1000 : c.time;
                  derived.barIndices[ti] = ti;
                  derived.hl2[ti] = (c.high + c.low) / 2;
                  derived.hlc3[ti] = (c.high + c.low + c.close) / 3;
                  derived.ohlc4[ti] = (c.open + c.high + c.low + c.close) / 4;
                  derived.hlcc4[ti] = (c.high + c.low + 2 * c.close) / 4;
                }
                htfDerivedCache.set(target, derived);
              }

              curCandles = target;
              curN = target.length;
              opens = derived.opens;
              highs = derived.highs;
              lows = derived.lows;
              closes = derived.closes;
              volumes = derived.volumes;
              times = derived.times;
              timesMs = derived.timesMs;
              barIndices = derived.barIndices;
              hl2 = derived.hl2;
              hlc3 = derived.hlc3;
              ohlc4 = derived.ohlc4;
              hlcc4 = derived.hlcc4;

              env.open = opens;
              env.high = highs;
              env.low = lows;
              env.close = closes;
              env.volume = volumes;
              env.time = timesMs;
              env.bar_index = barIndices;
              env.hl2 = hl2;
              env.hlc3 = hlc3;
              env.ohlc4 = ohlc4;
              env.hlcc4 = hlcc4;
              sourceInputVars.forEach((srcName, varName) => {
                env[varName] = sourceByName(srcName);
              });

              try {
                return evalExpr(ex, null);
              } finally {
                curCandles = prevCandles;
                curN = prevN;
                opens = prevOpens;
                highs = prevHighs;
                lows = prevLows;
                closes = prevCloses;
                volumes = prevVolumes;
                times = prevTimes;
                timesMs = prevTimesMs;
                barIndices = prevBarIndices;
                hl2 = prevHl2;
                hlc3 = prevHlc3;
                ohlc4 = prevOhlc4;
                hlcc4 = prevHlcc4;
                for (const k of envKeys) {
                  if (savedEnv[k].had) env[k] = savedEnv[k].val;
                  else env[k] = undefined as unknown as Val;
                }
              }
            };

            const alignSeries = (htfVal: Val): Val => {
              if (!isArraySeries(htfVal)) return htfVal;
              const aligned = new Array<Val>(curN);
              let j = 0;
              const hLen = htfCandles!.length;
              for (let i = 0; i < curN; i++) {
                const barEnd = i + 1 < curN ? times[i + 1] : Infinity;
                while (j + 1 < hLen && htfCandles![j + 1].time < barEnd) {
                  j++;
                }
                if (htfCandles![j].time < barEnd) {
                  aligned[i] = htfVal[j] ?? null;
                } else {
                  aligned[i] = null;
                }
              }
              return aligned;
            };

            const rawRes = evalExprOnCandles(exprArg, htfCandles);
            const isTuple =
              exprArg.kind === 'array' ||
              (Array.isArray(rawRes) && (rawRes.length !== htfCandles.length || rawRes.some(Array.isArray)));

            if (isTuple && Array.isArray(rawRes)) {
              const alignedTuple = rawRes.map((el) => alignSeries(el));
              if (barIdx !== null) {
                securityMemo.set(secKey, alignedTuple);
                return alignedTuple.map((el) => (isArraySeries(el) ? (el[barIdx] ?? null) : el));
              }
              return alignedTuple;
            }
            const aligned = alignSeries(rawRes);
            if (barIdx !== null) {
              securityMemo.set(secKey, aligned);
              return isArraySeries(aligned) ? (aligned[barIdx] ?? null) : aligned;
            }
            return aligned;
          }
        }

        return evalExpr(exprArg, barIdx);
      }

      const pickScalarVal = (v: Val): Val => (isArraySeries(v) ? v[barIdx ?? v.length - 1] : v);

      const dispatchObjectMethod = (
        targetObj: Val,
        method: string,
        mPosArgs: Expr[],
        mNamedArgs: Record<string, Expr>
      ): Val => {
        const mArg = (pos: number, key?: string): Val => {
          if (key && key in mNamedArgs) return ev(mNamedArgs[key]);
          if (pos >= 0 && pos < mPosArgs.length) return ev(mPosArgs[pos]);
          return undefined as unknown as Val;
        };

        if (isPineObj(targetObj)) {
          if (targetObj.__pineType === 'rollingTimeWindow' || targetObj.__pineType === 'rollingBarsWindow') {
            return evalRollingMethod(targetObj, method, barIdx);
          }
          if (targetObj.__pineType === 'array') {
            const items = targetObj.items;
            const numItems = () => items.map((x) => toNum(x)).filter((n) => Number.isFinite(n));
            if (method === 'sum' || method === 'avg' || method === 'max' || method === 'min' || method === 'stdev' || method === 'median') {
              return calcStats(numItems(), method);
            }
            if (method === 'size') return items.length;
            if (method === 'first') return items.length > 0 ? items[0] : null;
            if (method === 'last') return items.length > 0 ? items[items.length - 1] : null;
            if (method === 'get') {
              const i = Math.trunc(toNum(pickScalarVal(mArg(0, 'index'))));
              return i >= 0 && i < items.length ? items[i] : null;
            }
            if (method === 'set') {
              const i = Math.trunc(toNum(pickScalarVal(mArg(0, 'index'))));
              const v = pickScalarVal(mArg(1, 'value'));
              if (i >= 0 && i < items.length) items[i] = v;
              return null;
            }
            if (method === 'push') {
              items.push(pickScalarVal(mArg(0, 'value')));
              return null;
            }
            if (method === 'unshift') {
              items.unshift(pickScalarVal(mArg(0, 'value')));
              return null;
            }
            if (method === 'insert') {
              const i = Math.max(0, Math.min(items.length, Math.trunc(toNum(pickScalarVal(mArg(0, 'index')))) || 0));
              items.splice(i, 0, pickScalarVal(mArg(1, 'value')));
              return null;
            }
            if (method === 'remove') {
              const i = Math.trunc(toNum(pickScalarVal(mArg(0, 'index'))));
              if (i >= 0 && i < items.length) return items.splice(i, 1)[0] ?? null;
              return null;
            }
            if (method === 'indexof') {
              const v = pickScalarVal(mArg(0, 'value'));
              return items.indexOf(v);
            }
            if (method === 'lastindexof') {
              const v = pickScalarVal(mArg(0, 'value'));
              return items.lastIndexOf(v);
            }
            if (method === 'includes') {
              const v = pickScalarVal(mArg(0, 'value'));
              return items.includes(v);
            }
            if (method === 'copy') return { __pineType: 'array', items: [...items] };
            if (method === 'reverse') { items.reverse(); return null; }
            if (method === 'pop') return items.pop() ?? null;
            if (method === 'shift') return items.shift() ?? null;
            if (method === 'clear') { items.length = 0; return null; }
          }
        }

        if (typeof targetObj === 'string') {
          if (targetObj.startsWith('__pine_line_')) {
            const ln = lineStore.get(targetObj);
            if (!ln) return null;
            if (method === 'delete') { lineStore.delete(targetObj); return null; }
            if (method === 'set_xy1') { ln.x1 = toNum(pickScalarVal(mArg(0, 'x'))); ln.y1 = toNum(pickScalarVal(mArg(1, 'y'))); return null; }
            if (method === 'set_xy2') { ln.x2 = toNum(pickScalarVal(mArg(0, 'x'))); ln.y2 = toNum(pickScalarVal(mArg(1, 'y'))); return null; }
            if (method === 'set_x1') { ln.x1 = toNum(pickScalarVal(mArg(0, 'x'))); return null; }
            if (method === 'set_y1') { ln.y1 = toNum(pickScalarVal(mArg(0, 'y'))); return null; }
            if (method === 'set_x2') { ln.x2 = toNum(pickScalarVal(mArg(0, 'x'))); return null; }
            if (method === 'set_y2') { ln.y2 = toNum(pickScalarVal(mArg(0, 'y'))); return null; }
            if (method === 'set_color') { const c = pickScalarVal(mArg(0, 'color')); if (typeof c === 'string') ln.color = c; return null; }
            if (method === 'set_style') { ln.style = normLineStyle(pickScalarVal(mArg(0, 'style'))); return null; }
            if (method === 'set_width') { ln.width = Math.max(1, Math.round(toNum(pickScalarVal(mArg(0, 'width'))) || 1)); return null; }
            if (method === 'set_extend') { ln.extend = normExtend(pickScalarVal(mArg(0, 'extend'))); return null; }
            if (method === 'get_x1') return ln.x1;
            if (method === 'get_y1') return ln.y1;
            if (method === 'get_x2') return ln.x2;
            if (method === 'get_y2') return ln.y2;
          }
          if (targetObj.startsWith('__pine_label_')) {
            const lb = labelStore.get(targetObj);
            if (!lb) return null;
            if (method === 'delete') { labelStore.delete(targetObj); return null; }
            if (method === 'set_xy') { lb.x = toNum(pickScalarVal(mArg(0, 'x'))); lb.y = toNum(pickScalarVal(mArg(1, 'y'))); return null; }
            if (method === 'set_x') { lb.x = toNum(pickScalarVal(mArg(0, 'x'))); return null; }
            if (method === 'set_y') { lb.y = toNum(pickScalarVal(mArg(0, 'y'))); return null; }
            if (method === 'set_text') { const t = pickScalarVal(mArg(0, 'text')); lb.text = t === null || t === undefined ? '' : String(t); return null; }
            if (method === 'set_color') { const c = pickScalarVal(mArg(0, 'color')); if (typeof c === 'string') lb.color = c; return null; }
            if (method === 'set_textcolor') { const c = pickScalarVal(mArg(0, 'textcolor')); if (typeof c === 'string') lb.textColor = c; return null; }
            if (method === 'set_style') { lb.style = String(pickScalarVal(mArg(0, 'style')) ?? lb.style); return null; }
            if (method === 'set_size') { lb.size = String(pickScalarVal(mArg(0, 'size')) ?? lb.size); return null; }
            if (method === 'get_x') return lb.x;
            if (method === 'get_y') return lb.y;
            if (method === 'get_text') return lb.text;
          }
          if (targetObj.startsWith('__pine_box_')) {
            const bx = boxStore.get(targetObj);
            if (!bx) return null;
            if (method === 'delete') { boxStore.delete(targetObj); return null; }
            if (method === 'set_lefttop') { bx.left = toNum(pickScalarVal(mArg(0, 'left'))); bx.top = toNum(pickScalarVal(mArg(1, 'top'))); return null; }
            if (method === 'set_rightbottom') { bx.right = toNum(pickScalarVal(mArg(0, 'right'))); bx.bottom = toNum(pickScalarVal(mArg(1, 'bottom'))); return null; }
            if (method === 'set_left') { bx.left = toNum(pickScalarVal(mArg(0, 'left'))); return null; }
            if (method === 'set_top') { bx.top = toNum(pickScalarVal(mArg(0, 'top'))); return null; }
            if (method === 'set_right') { bx.right = toNum(pickScalarVal(mArg(0, 'right'))); return null; }
            if (method === 'set_bottom') { bx.bottom = toNum(pickScalarVal(mArg(0, 'bottom'))); return null; }
            if (method === 'set_extend') { bx.extend = normExtend(pickScalarVal(mArg(0, 'extend'))); return null; }
            if (method === 'set_border_color') { const c = pickScalarVal(mArg(0, 'color')); if (typeof c === 'string') bx.borderColor = c; return null; }
            if (method === 'set_border_width') { bx.borderWidth = Math.max(0, Math.round(toNum(pickScalarVal(mArg(0, 'width'))) || 0)); return null; }
            if (method === 'set_border_style') { bx.borderStyle = normLineStyle(pickScalarVal(mArg(0, 'style'))); return null; }
            if (method === 'set_bgcolor') { const c = pickScalarVal(mArg(0, 'color')); if (typeof c === 'string') bx.bgcolor = c; return null; }
            if (method === 'set_text') { const t = pickScalarVal(mArg(0, 'text')); bx.text = t === null || t === undefined ? '' : String(t); return null; }
            if (method === 'set_text_color') { const c = pickScalarVal(mArg(0, 'text_color')); if (typeof c === 'string') bx.textColor = c; return null; }
            if (method === 'set_text_size') { bx.textSize = String(pickScalarVal(mArg(0, 'text_size')) ?? bx.textSize); return null; }
            if (method === 'get_top') return bx.top;
            if (method === 'get_bottom') return bx.bottom;
            if (method === 'get_left') return bx.left;
            if (method === 'get_right') return bx.right;
          }
          if (targetObj.startsWith('__pine_linefill_')) {
            const lf = linefillStore.get(targetObj);
            if (!lf) return null;
            if (method === 'delete') { linefillStore.delete(targetObj); return null; }
            if (method === 'set_color') { const c = pickScalarVal(mArg(0, 'color')); if (typeof c === 'string') lf.color = c; return null; }
          }
        }
        return undefined as unknown as Val;
      };

      // Chained methodCall dispatch (e.g. TPs.first().set_x2(bar_index))
      if (name.startsWith('__method__.')) {
        const pm = pendingMethodTarget;
        if (!pm) return null;
        const mName = name.slice('__method__.'.length);
        const res = dispatchObjectMethod(pm.obj, mName, pm.posArgs, pm.namedArgs);
        return res === undefined ? null : res;
      }

      // line.* namespace
      if (name.startsWith('line.')) {
        const lfn = name.slice(5);
        if (lfn === 'new') {
          const x1 = toNum(pickScalarVal(arg(0, 'x1')));
          const y1 = toNum(pickScalarVal(arg(1, 'y1')));
          const x2 = toNum(pickScalarVal(arg(2, 'x2')));
          const y2 = toNum(pickScalarVal(arg(3, 'y2')));
          const xloc = normXloc(pickScalarVal(arg(4, 'xloc')));
          const extend = normExtend(pickScalarVal(arg(5, 'extend')));
          const colorRaw = pickScalarVal(arg(6, 'color'));
          const style = normLineStyle(pickScalarVal(arg(7, 'style')));
          const width = Math.max(1, Math.round(toNum(pickScalarVal(arg(8, 'width'))) || 1));
          const id = `__pine_line_${nextLineSeq++}`;
          lineStore.set(id, {
            id,
            x1,
            y1,
            x2,
            y2,
            xloc,
            extend,
            color: typeof colorRaw === 'string' && colorRaw ? colorRaw : '#2962FF',
            style,
            width,
          });
          pruneOldest(lineStore, maxLinesCount);
          return id;
        }
        const lid = pickScalarVal(arg(0, 'id'));
        if (typeof lid === 'string' && lid.startsWith('__pine_line_')) {
          const res = dispatchObjectMethod(lid, lfn, call.posArgs.slice(1), call.namedArgs);
          if (res !== undefined) return res;
        }
        return null;
      }

      // label.* namespace
      if (name.startsWith('label.')) {
        const lfn = name.slice(6);
        if (lfn === 'new') {
          const x = toNum(pickScalarVal(arg(0, 'x')));
          const y = toNum(pickScalarVal(arg(1, 'y')));
          const txtRaw = pickScalarVal(arg(2, 'text'));
          const xloc = normXloc(pickScalarVal(arg(3, 'xloc')));
          const colorRaw = pickScalarVal(arg(5, 'color'));
          const styleRaw = pickScalarVal(arg(6, 'style'));
          const textColorRaw = pickScalarVal(arg(7, 'textcolor'));
          const sizeRaw = pickScalarVal(arg(8, 'size'));
          const textAlignRaw = pickScalarVal(arg(9, 'textalign'));
          const id = `__pine_label_${nextLabelSeq++}`;
          labelStore.set(id, {
            id,
            x,
            y,
            text: txtRaw === null || txtRaw === undefined ? '' : String(txtRaw),
            xloc,
            color: typeof colorRaw === 'string' && colorRaw ? colorRaw : '#2962FF',
            textColor: typeof textColorRaw === 'string' && textColorRaw ? textColorRaw : '#FFFFFF',
            style: typeof styleRaw === 'string' && styleRaw ? styleRaw : 'label.style_label_down',
            size: typeof sizeRaw === 'string' && sizeRaw ? sizeRaw : 'size.small',
            textAlign: typeof textAlignRaw === 'string' ? textAlignRaw : undefined,
          });
          pruneOldest(labelStore, maxLabelsCount);
          return id;
        }
        const lid = pickScalarVal(arg(0, 'id'));
        if (typeof lid === 'string' && lid.startsWith('__pine_label_')) {
          const res = dispatchObjectMethod(lid, lfn, call.posArgs.slice(1), call.namedArgs);
          if (res !== undefined) return res;
        }
        return null;
      }

      // box.* namespace
      if (name.startsWith('box.')) {
        const bfn = name.slice(4);
        if (bfn === 'new') {
          const left = toNum(pickScalarVal(arg(0, 'left')));
          const top = toNum(pickScalarVal(arg(1, 'top')));
          const right = toNum(pickScalarVal(arg(2, 'right')));
          const bottom = toNum(pickScalarVal(arg(3, 'bottom')));
          const borderColorRaw = pickScalarVal(arg(4, 'border_color'));
          const borderWidth = Math.max(0, Math.round(toNum(pickScalarVal(arg(5, 'border_width'))) || 1));
          const borderStyle = normLineStyle(pickScalarVal(arg(6, 'border_style')));
          const extend = normExtend(pickScalarVal(arg(7, 'extend')));
          const xloc = normXloc(pickScalarVal(arg(8, 'xloc')));
          const bgcolorRaw = pickScalarVal(arg(9, 'bgcolor'));
          const textRaw = pickScalarVal(ev(call.namedArgs.text));
          const textSizeRaw = pickScalarVal(ev(call.namedArgs.text_size));
          const textColorRaw = pickScalarVal(ev(call.namedArgs.text_color));
          const id = `__pine_box_${nextBoxSeq++}`;
          boxStore.set(id, {
            id,
            left,
            top,
            right,
            bottom,
            xloc,
            extend,
            borderColor: typeof borderColorRaw === 'string' ? borderColorRaw : '#2962FF',
            borderWidth,
            borderStyle,
            bgcolor: typeof bgcolorRaw === 'string' ? bgcolorRaw : 'rgba(41, 98, 255, 0.15)',
            text: textRaw === null || textRaw === undefined ? undefined : String(textRaw),
            textSize: typeof textSizeRaw === 'string' ? textSizeRaw : undefined,
            textColor: typeof textColorRaw === 'string' ? textColorRaw : undefined,
          });
          pruneOldest(boxStore, maxBoxesCount);
          return id;
        }
        const bid = pickScalarVal(arg(0, 'id'));
        if (typeof bid === 'string' && bid.startsWith('__pine_box_')) {
          const res = dispatchObjectMethod(bid, bfn, call.posArgs.slice(1), call.namedArgs);
          if (res !== undefined) return res;
        }
        return null;
      }

      // linefill.* namespace
      if (name.startsWith('linefill.')) {
        const lffn = name.slice(9);
        if (lffn === 'new') {
          const l1 = String(pickScalarVal(arg(0, 'line1')) ?? '');
          const l2 = String(pickScalarVal(arg(1, 'line2')) ?? '');
          const colorRaw = pickScalarVal(arg(2, 'color'));
          const id = `__pine_linefill_${nextLinefillSeq++}`;
          linefillStore.set(id, {
            id,
            line1: l1,
            line2: l2,
            color: typeof colorRaw === 'string' && colorRaw ? colorRaw : 'rgba(41, 98, 255, 0.15)',
          });
          pruneOldest(linefillStore, maxLinesCount);
          return id;
        }
        const lfid = pickScalarVal(arg(0, 'id'));
        if (typeof lfid === 'string' && lfid.startsWith('__pine_linefill_')) {
          const res = dispatchObjectMethod(lfid, lffn, call.posArgs.slice(1), call.namedArgs);
          if (res !== undefined) return res;
        }
        return null;
      }

      // Imported library calls & object method calls
      const dotIdx = name.indexOf('.');
      if (dotIdx > 0) {
        const prefix = name.slice(0, dotIdx);
        const method = name.slice(dotIdx + 1);
        if (prefix in importedLibs) {
          const libId = importedLibs[prefix];
          if (libId === 'PineCoders/getSeries') {
            if (method === 'rollOnTimeWhen') {
              const srcFull = evalExpr(call.namedArgs.source ?? call.posArgs[0], null);
              const durVal = evalExpr(call.namedArgs.duration ?? call.posArgs[1], barIdx);
              const durMs = toNum(isArraySeries(durVal) ? durVal[barIdx ?? durVal.length - 1] : durVal);
              const condExpr = call.namedArgs.condition ?? call.posArgs[2];
              const condArr = condExpr ? asBoolArray(evalExpr(condExpr, null), N) : undefined;
              return {
                __pineType: 'rollingTimeWindow',
                src: asNumArray(srcFull, N),
                timesMs,
                durationMs: Number.isFinite(durMs) && durMs > 0 ? durMs : 86400000,
                cond: condArr,
              };
            }
            if (method === 'rollOnBarsWhen') {
              const srcFull = evalExpr(call.namedArgs.source ?? call.posArgs[0], null);
              const lenVal = evalExpr(call.namedArgs.length ?? call.posArgs[1], barIdx);
              const length = Math.max(1, Math.round(toNum(isArraySeries(lenVal) ? lenVal[barIdx ?? lenVal.length - 1] : lenVal) || 1));
              const condExpr = call.namedArgs.condition ?? call.posArgs[2];
              const condArr = condExpr ? asBoolArray(evalExpr(condExpr, null), N) : undefined;
              return {
                __pineType: 'rollingBarsWindow',
                src: asNumArray(srcFull, N),
                length,
                cond: condArr,
              };
            }
          }
        }
        if (env[prefix] !== undefined) {
          const rawTarget = env[prefix];
          const targetObj = barIdx !== null && isArraySeries(rawTarget) ? (rawTarget[barIdx] ?? null) : rawTarget;
          if (targetObj === null || targetObj === undefined) return null;
          const res = dispatchObjectMethod(targetObj, method, call.posArgs, call.namedArgs);
          if (res !== undefined) return res;
        }
      }

      // array.* namespace helpers
      if (name.startsWith('array.')) {
        const afn = name.slice(6);
        if (
          afn === 'new_float' ||
          afn === 'new_int' ||
          afn === 'new_bool' ||
          afn === 'new_string' ||
          afn === 'new_line' ||
          afn === 'new_box' ||
          afn === 'new_label' ||
          afn === 'new_color' ||
          afn === 'new_table' ||
          afn === 'new'
        ) {
          const sz = Math.max(0, Math.round(toNum(pickScalarVal(arg(0, 'size') ?? 0)) || 0));
          const init = pickScalarVal(arg(1, 'initial_value'));
          const fillVal = init === undefined ? (afn === 'new_bool' ? false : afn === 'new_string' ? '' : null) : init;
          return { __pineType: 'array', items: new Array<Val>(sz).fill(fillVal) };
        }
        const arrVal = pickScalarVal(arg(0, 'id'));
        if (arrVal === null || arrVal === undefined) return null;
        const res = dispatchObjectMethod(arrVal, afn, call.posArgs.slice(1), call.namedArgs);
        if (res !== undefined) return res;
        return null;
      }

      // Gracefully ignore unsupported visual functions
      if (IGNORED_VISUAL_FUNCS.has(name) || name.startsWith('table.')) {
        return null;
      }

      throw new PineError(`Unknown function '${name}'`, call.line);
    };

    const evalExpr = (e: Expr, barIdx: number | null, assignTarget?: string): Val => {
      switch (e.kind) {
        case 'num': return e.val;
        case 'str': return e.val;
        case 'bool': return e.val;
        case 'color': return e.val;
        case 'na': return null;
        case 'array': return e.items.map((it) => evalExpr(it, barIdx));
        case 'ident': {
          const v = resolveIdent(e.name, barIdx);
          if (v === undefined) throw new PineError(`Undefined variable '${e.name}'`, e.line);
          return v;
        }
        case 'unary': {
          const a = evalExpr(e.arg, barIdx, assignTarget);
          if (barIdx === null && isArraySeries(a)) {
            return a.map((x) => (e.op === 'not' ? !toBool(x) : e.op === '-' ? -toNum(x) : toNum(x)));
          }
          return e.op === 'not' ? !toBool(a) : e.op === '-' ? -toNum(a) : toNum(a);
        }
        case 'binary': {
          if (barIdx !== null) {
            if (e.op === 'and') {
              const l = evalExpr(e.left, barIdx, assignTarget);
              if (!toBool(l)) return false;
              return toBool(evalExpr(e.right, barIdx, assignTarget));
            }
            if (e.op === 'or') {
              const l = evalExpr(e.left, barIdx, assignTarget);
              if (toBool(l)) return true;
              return toBool(evalExpr(e.right, barIdx, assignTarget));
            }
            const l = evalExpr(e.left, barIdx, assignTarget);
            const r = evalExpr(e.right, barIdx, assignTarget);
            return evalBinaryScalar(e.op, l, r);
          }
          const l = evalExpr(e.left, null, assignTarget);
          const r = evalExpr(e.right, null, assignTarget);
          const lArr = isArraySeries(l);
          const rArr = isArraySeries(r);
          if (lArr || rArr) {
            const out = new Array<Val>(curN);
            const op = e.op;
            if (op === '-' || op === '*' || op === '/' || op === '<' || op === '<=' || op === '>' || op === '>=') {
              const rConst = rArr ? 0 : toNum(r);
              const lConst = lArr ? 0 : toNum(l);
              for (let i = 0; i < curN; i++) {
                const lv = lArr ? toNum(l[i]) : lConst;
                const rv = rArr ? toNum(r[i]) : rConst;
                switch (op) {
                  case '-': out[i] = lv - rv; break;
                  case '*': out[i] = lv * rv; break;
                  case '/': out[i] = rv === 0 ? NaN : lv / rv; break;
                  case '<': out[i] = lv < rv; break;
                  case '<=': out[i] = lv <= rv; break;
                  case '>': out[i] = lv > rv; break;
                  case '>=': out[i] = lv >= rv; break;
                }
              }
              return out;
            }
            if (op === '+') {
              const lSample = lArr ? l[curN - 1] ?? l[0] : l;
              const rSample = rArr ? r[curN - 1] ?? r[0] : r;
              if (typeof lSample !== 'string' && typeof rSample !== 'string') {
                const rConst = rArr ? 0 : toNum(r);
                const lConst = lArr ? 0 : toNum(l);
                for (let i = 0; i < curN; i++) {
                  const lv = lArr ? toNum(l[i]) : lConst;
                  const rv = rArr ? toNum(r[i]) : rConst;
                  out[i] = lv + rv;
                }
                return out;
              }
            }
            for (let i = 0; i < curN; i++) {
              out[i] = evalBinaryScalar(op, lArr ? l[i] : l, rArr ? r[i] : r);
            }
            return out;
          }
          return evalBinaryScalar(e.op, l, r);
        }
        case 'ternary': {
          if (barIdx !== null) {
            return toBool(evalExpr(e.cond, barIdx))
              ? evalExpr(e.thenE, barIdx, assignTarget)
              : evalExpr(e.elseE, barIdx, assignTarget);
          }
          const c = evalExpr(e.cond, null);
          const t = evalExpr(e.thenE, null, assignTarget);
          const f = evalExpr(e.elseE, null, assignTarget);
          if (isArraySeries(c) || isArraySeries(t) || isArraySeries(f)) {
            const out = new Array<Val>(curN);
            for (let i = 0; i < curN; i++) {
              out[i] = toBool(getAt(c, i)) ? getAt(t, i) : getAt(f, i);
            }
            return out;
          }
          return toBool(c) ? t : f;
        }
        case 'index': {
          const offVal = evalExpr(e.offset, barIdx);
          const off = Math.max(0, Math.round(toNum(isArraySeries(offVal) ? offVal[offVal.length - 1] : offVal) || 0));
          if (barIdx !== null) {
            const targetIdx = barIdx - off;
            if (targetIdx < 0) return null;
            if (e.target.kind === 'ident' && env[e.target.name] !== undefined) {
              const s = env[e.target.name];
              return isArraySeries(s) ? (s[targetIdx] ?? null) : s;
            }
            return evalExpr(e.target, targetIdx);
          }
          const arr = asAnyArray(evalExpr(e.target, null), curN);
          const out = new Array<Val>(curN);
          for (let i = 0; i < curN; i++) {
            out[i] = i - off >= 0 ? arr[i - off] : null;
          }
          return out;
        }
        case 'call':
          return evalCall(e, barIdx, assignTarget);
        case 'methodCall': {
          const tgt = evalExpr(e.target, barIdx);
          const scalarTgt = barIdx !== null && isArraySeries(tgt) ? (tgt[barIdx] ?? null) : tgt;
          if (scalarTgt === null || scalarTgt === undefined) return null;
          const prev = pendingMethodTarget;
          pendingMethodTarget = { obj: scalarTgt, posArgs: e.posArgs, namedArgs: e.namedArgs };
          try {
            return evalCall(
              { kind: 'call', name: `__method__.${e.method}`, posArgs: [], namedArgs: {}, line: e.line },
              barIdx
            );
          } finally {
            pendingMethodTarget = prev;
          }
        }
      }
    };

    const exprHasStrategyOrderCalls = (e: Expr): boolean => {
      switch (e.kind) {
        case 'unary':
          return exprHasStrategyOrderCalls(e.arg);
        case 'binary':
          return exprHasStrategyOrderCalls(e.left) || exprHasStrategyOrderCalls(e.right);
        case 'ternary':
          return exprHasStrategyOrderCalls(e.cond) || exprHasStrategyOrderCalls(e.thenE) || exprHasStrategyOrderCalls(e.elseE);
        case 'index':
          return exprHasStrategyOrderCalls(e.target) || exprHasStrategyOrderCalls(e.offset);
        case 'array':
          return e.items.some(exprHasStrategyOrderCalls);
        case 'call':
          return (
            e.name === 'strategy.entry' ||
            e.name === 'strategy.close' ||
            e.name === 'strategy.close_all' ||
            e.name === 'strategy.exit' ||
            e.posArgs.some(exprHasStrategyOrderCalls) ||
            Object.values(e.namedArgs).some(exprHasStrategyOrderCalls)
          );
        case 'methodCall':
          return (
            exprHasStrategyOrderCalls(e.target) ||
            e.posArgs.some(exprHasStrategyOrderCalls) ||
            Object.values(e.namedArgs).some(exprHasStrategyOrderCalls)
          );
        default:
          return false;
      }
    };

    const stmtHasStrategyOrderCalls = (list: Stmt[]): boolean => {
      for (const s of list) {
        if (s.kind === 'assign' || s.kind === 'tupleAssign' || s.kind === 'expr') {
          if (exprHasStrategyOrderCalls(s.expr)) return true;
        } else if (s.kind === 'assignBlock') {
          if (stmtHasStrategyOrderCalls([s.block])) return true;
        } else if (s.kind === 'if') {
          for (const br of s.branches) {
            if (br.cond && exprHasStrategyOrderCalls(br.cond)) return true;
            if (stmtHasStrategyOrderCalls(br.body)) return true;
          }
        } else if (s.kind === 'switch') {
          if (s.subject && exprHasStrategyOrderCalls(s.subject)) return true;
          for (const c of s.cases) {
            if (c.match && exprHasStrategyOrderCalls(c.match)) return true;
            if (stmtHasStrategyOrderCalls(c.body)) return true;
          }
        } else if (s.kind === 'forRange') {
          if (exprHasStrategyOrderCalls(s.fromExpr) || exprHasStrategyOrderCalls(s.toExpr) || (s.stepExpr && exprHasStrategyOrderCalls(s.stepExpr))) return true;
          if (stmtHasStrategyOrderCalls(s.body)) return true;
        } else if (s.kind === 'forIn') {
          if (exprHasStrategyOrderCalls(s.iterExpr)) return true;
          if (stmtHasStrategyOrderCalls(s.body)) return true;
        }
      }
      return false;
    };

    const exprHasStrategyOps = (e: Expr): boolean => {
      switch (e.kind) {
        case 'ident':
          return DYNAMIC_STRATEGY_VARS.has(e.name);
        case 'unary':
          return exprHasStrategyOps(e.arg);
        case 'binary':
          return exprHasStrategyOps(e.left) || exprHasStrategyOps(e.right);
        case 'ternary':
          return exprHasStrategyOps(e.cond) || exprHasStrategyOps(e.thenE) || exprHasStrategyOps(e.elseE);
        case 'index':
          return exprHasStrategyOps(e.target) || exprHasStrategyOps(e.offset);
        case 'array':
          return e.items.some(exprHasStrategyOps);
        case 'call':
          return (
            e.name === 'strategy.entry' ||
            e.name === 'strategy.close' ||
            e.name === 'strategy.close_all' ||
            e.name === 'strategy.exit' ||
            e.name.startsWith('strategy.closedtrades.') ||
            e.name.startsWith('strategy.opentrades.') ||
            e.posArgs.some(exprHasStrategyOps) ||
            Object.values(e.namedArgs).some(exprHasStrategyOps)
          );
        case 'methodCall':
          return (
            exprHasStrategyOps(e.target) ||
            e.posArgs.some(exprHasStrategyOps) ||
            Object.values(e.namedArgs).some(exprHasStrategyOps)
          );
        default:
          return false;
      }
    };

    const stmtHasStrategyOps = (list: Stmt[]): boolean => {
      for (const s of list) {
        if (s.kind === 'assign' || s.kind === 'tupleAssign' || s.kind === 'expr') {
          if (exprHasStrategyOps(s.expr)) return true;
        } else if (s.kind === 'assignBlock') {
          if (stmtHasStrategyOps([s.block])) return true;
        } else if (s.kind === 'if') {
          for (const br of s.branches) {
            if (br.cond && exprHasStrategyOps(br.cond)) return true;
            if (stmtHasStrategyOps(br.body)) return true;
          }
        } else if (s.kind === 'switch') {
          if (s.subject && exprHasStrategyOps(s.subject)) return true;
          for (const c of s.cases) {
            if (c.match && exprHasStrategyOps(c.match)) return true;
            if (stmtHasStrategyOps(c.body)) return true;
          }
        } else if (s.kind === 'forRange') {
          if (exprHasStrategyOps(s.fromExpr) || exprHasStrategyOps(s.toExpr) || (s.stepExpr && exprHasStrategyOps(s.stepExpr))) return true;
          if (stmtHasStrategyOps(s.body)) return true;
        } else if (s.kind === 'forIn') {
          if (exprHasStrategyOps(s.iterExpr)) return true;
          if (stmtHasStrategyOps(s.body)) return true;
        }
      }
      return false;
    };

    const isStatefulStmt = (s: Stmt): boolean => {
      if (s.kind === 'if' || s.kind === 'forRange' || s.kind === 'forIn') return true;
      if (s.kind === 'assign' && (s.isVar || s.isReassign)) return true;
      if (s.kind === 'assignBlock' && (s.isVar || s.isReassign)) return true;
      return false;
    };

    const exprReadsAny = (e: Expr, names: Set<string>): boolean => {
      switch (e.kind) {
        case 'ident': return names.has(e.name);
        case 'unary': return exprReadsAny(e.arg, names);
        case 'binary': return exprReadsAny(e.left, names) || exprReadsAny(e.right, names);
        case 'ternary': return exprReadsAny(e.cond, names) || exprReadsAny(e.thenE, names) || exprReadsAny(e.elseE, names);
        case 'index': return exprReadsAny(e.target, names) || exprReadsAny(e.offset, names);
        case 'array': return e.items.some((it) => exprReadsAny(it, names));
        case 'call':
          return (
            e.posArgs.some((a) => exprReadsAny(a, names)) ||
            Object.values(e.namedArgs).some((a) => exprReadsAny(a, names))
          );
        case 'methodCall':
          return (
            exprReadsAny(e.target, names) ||
            e.posArgs.some((a) => exprReadsAny(a, names)) ||
            Object.values(e.namedArgs).some((a) => exprReadsAny(a, names))
          );
        default:
          return false;
      }
    };

    const stmtReadsAny = (s: Stmt, names: Set<string>): boolean => {
      if (names.size === 0) return false;
      if (s.kind === 'assign' || s.kind === 'tupleAssign' || s.kind === 'expr') {
        return exprReadsAny(s.expr, names);
      }
      if (s.kind === 'if' || s.kind === 'switch' || s.kind === 'assignBlock' || s.kind === 'forRange' || s.kind === 'forIn') return true;
      return false;
    };

    // Collect names declared with var/reassigned so we initialize their arrays
    const collectAssignedNames = (list: Stmt[], set: Set<string>) => {
      for (const s of list) {
        if (s.kind === 'assign') set.add(s.target);
        else if (s.kind === 'assignBlock') {
          set.add(s.target);
          collectAssignedNames([s.block], set);
        } else if (s.kind === 'tupleAssign') s.targets.forEach((t) => set.add(t));
        else if (s.kind === 'if') s.branches.forEach((b) => collectAssignedNames(b.body, set));
        else if (s.kind === 'switch') s.cases.forEach((c) => collectAssignedNames(c.body, set));
        else if (s.kind === 'forRange') {
          set.add(s.varName);
          collectAssignedNames(s.body, set);
        } else if (s.kind === 'forIn') {
          if (s.indexVar) set.add(s.indexVar);
          set.add(s.varName);
          collectAssignedNames(s.body, set);
        }
      }
    };

    // Pre-scan all variables that are mutated with ':=' anywhere at top level
    const mutatedNames = new Set<string>();
    const scanMutated = (list: Stmt[]) => {
      for (const s of list) {
        if (s.kind === 'assign' && s.isReassign) mutatedNames.add(s.target);
        else if (s.kind === 'assignBlock') {
          if (s.isReassign) mutatedNames.add(s.target);
          scanMutated([s.block]);
        } else if (s.kind === 'if') s.branches.forEach((b) => scanMutated(b.body));
        else if (s.kind === 'switch') s.cases.forEach((c) => scanMutated(c.body));
        else if (s.kind === 'forRange') scanMutated(s.body);
        else if (s.kind === 'forIn') scanMutated(s.body);
      }
    };
    scanMutated(stmts);

    const isInvariantVal = (v: Val): boolean => {
      if (!isArraySeries(v)) return true;
      if (v.length === 0) return true;
      const first = v[0];
      for (let i = 1; i < v.length; i++) {
        if (v[i] !== first) return false;
      }
      return true;
    };

    const evalStmtList = (list: Stmt[], barIdx: number | null): Val => {
      let lastVal: Val = null;
      for (const s of list) {
        if (s.kind === 'import') {
          importedLibs[s.alias] = `${s.owner}/${s.library}`;
          continue;
        }
        if (s.kind === 'funcDef') {
          registerUserFunc(s.name, s.params, s.body);
          continue;
        }
        if (s.kind === 'assign') {
          const val = evalExpr(s.expr, barIdx, s.target);
          if (barIdx !== null) {
            if (!isArraySeries(env[s.target])) env[s.target] = new Array<Val>(N).fill(null);
            (env[s.target] as Val[])[barIdx] = val;
          } else {
            env[s.target] = val;
          }
          lastVal = val;
        } else if (s.kind === 'assignBlock') {
          const val = evalStmtList([s.block], barIdx);
          if (barIdx !== null) {
            if (!isArraySeries(env[s.target])) env[s.target] = new Array<Val>(N).fill(null);
            (env[s.target] as Val[])[barIdx] = val;
          } else {
            env[s.target] = val;
          }
          lastVal = val;
        } else if (s.kind === 'tupleAssign') {
          const res = evalExpr(s.expr, barIdx);
          if (Array.isArray(res)) {
            s.targets.forEach((t, k) => {
              if (barIdx !== null) {
                if (!isArraySeries(env[t])) env[t] = new Array<Val>(N).fill(null);
                const val = res[k];
                (env[t] as Val[])[barIdx] = isArraySeries(val) ? val[barIdx] : val;
              } else {
                env[t] = res[k] ?? null;
              }
            });
          }
          lastVal = res;
        } else if (s.kind === 'expr') {
          lastVal = evalExpr(s.expr, barIdx);
        } else if (s.kind === 'if') {
          for (const br of s.branches) {
            if (br.cond === null || toBool(evalExpr(br.cond, barIdx))) {
              lastVal = evalStmtList(br.body, barIdx);
              break;
            }
          }
        } else if (s.kind === 'switch') {
          if (s.subject !== null) {
            const subVal = evalExpr(s.subject, barIdx);
            if (barIdx === null && isArraySeries(subVal) && !isInvariantVal(subVal)) {
              const out = new Array<Val>(N).fill(null);
              for (let i = 0; i < N; i++) {
                const sv = subVal[i];
                for (const c of s.cases) {
                  if (c.match === null || toBool(evalBinaryScalar('==', sv, evalExpr(c.match, i)))) {
                    out[i] = evalStmtList(c.body, i);
                    break;
                  }
                }
              }
              lastVal = out;
            } else {
              const sv = isArraySeries(subVal) ? subVal[0] : subVal;
              for (const c of s.cases) {
                const mv = c.match !== null ? evalExpr(c.match, barIdx) : null;
                const mScalar = isArraySeries(mv) ? mv[0] : mv;
                if (c.match === null || toBool(evalBinaryScalar('==', sv, mScalar))) {
                  lastVal = evalStmtList(c.body, barIdx);
                  break;
                }
              }
            }
          } else {
            if (barIdx === null) {
              const caseConds: { inv: boolean; val: boolean }[] = [];
              let allInvariant = true;
              for (const c of s.cases) {
                if (c.match === null) {
                  caseConds.push({ inv: true, val: true });
                } else {
                  const mv = evalExpr(c.match, null);
                  if (isInvariantVal(mv)) {
                    caseConds.push({ inv: true, val: toBool(isArraySeries(mv) ? mv[0] : mv) });
                  } else {
                    allInvariant = false;
                    break;
                  }
                }
              }
              if (allInvariant) {
                const matchIdx = caseConds.findIndex((b) => b.val);
                if (matchIdx >= 0) {
                  lastVal = evalStmtList(s.cases[matchIdx].body, null);
                } else {
                  lastVal = null;
                }
              } else {
                const out = new Array<Val>(N).fill(null);
                for (let i = 0; i < N; i++) {
                  for (const c of s.cases) {
                    if (c.match === null || toBool(evalExpr(c.match, i))) {
                      out[i] = evalStmtList(c.body, i);
                      break;
                    }
                  }
                }
                lastVal = out;
              }
            } else {
              for (const c of s.cases) {
                if (c.match === null || toBool(evalExpr(c.match, barIdx))) {
                  lastVal = evalStmtList(c.body, barIdx);
                  break;
                }
              }
            }
          }
        }
      }
      return lastVal;
    };

    const execStmtBar = (s: Stmt, i: number): Val => {
      if (s.kind === 'funcDef' || s.kind === 'import') return null;
      if (s.kind === 'assign') {
        if (!isArraySeries(env[s.target])) env[s.target] = new Array<Val>(curN).fill(null);
        const arr = env[s.target] as Val[];
        if (s.isVar) {
          if (activeScopePrefix === 'root') {
            if (!rootVarInitDone.has(s)) {
              const v = evalExpr(s.expr, i, s.target);
              arr[i] = v;
              rootVarInitDone.add(s);
              varTopLevelNames.add(s.target);
            } else {
              arr[i] = i > 0 ? arr[i - 1] : arr[i];
            }
          } else {
            const vk = `${activeScopePrefix}:${s.line}:${s.target}`;
            if (!varInitDone.has(vk)) {
              const v = evalExpr(s.expr, i, s.target);
              arr[i] = v;
              varInitDone.add(vk);
            } else {
              arr[i] = i > 0 ? arr[i - 1] : arr[i];
            }
          }
        } else {
          arr[i] = evalExpr(s.expr, i, s.target);
        }
        return arr[i];
      }
      if (s.kind === 'assignBlock') {
        if (!isArraySeries(env[s.target])) env[s.target] = new Array<Val>(curN).fill(null);
        const arr = env[s.target] as Val[];
        if (s.isVar) {
          if (activeScopePrefix === 'root') {
            if (!rootVarInitDone.has(s)) {
              arr[i] = evalStmtList([s.block], i);
              rootVarInitDone.add(s);
              varTopLevelNames.add(s.target);
            } else {
              arr[i] = i > 0 ? arr[i - 1] : arr[i];
            }
          } else {
            const vk = `${activeScopePrefix}:${s.line}:${s.target}`;
            if (!varInitDone.has(vk)) {
              arr[i] = evalStmtList([s.block], i);
              varInitDone.add(vk);
            } else {
              arr[i] = i > 0 ? arr[i - 1] : arr[i];
            }
          }
        } else {
          arr[i] = evalStmtList([s.block], i);
        }
        return arr[i];
      }
      if (s.kind === 'tupleAssign') {
        const res = evalExpr(s.expr, i);
        if (Array.isArray(res)) {
          s.targets.forEach((t, idx) => {
            if (!isArraySeries(env[t])) env[t] = new Array<Val>(curN).fill(null);
            const val = res[idx];
            (env[t] as Val[])[i] = isArraySeries(val) ? val[i] : val;
          });
        }
        return res;
      }
      if (s.kind === 'if') {
        for (const br of s.branches) {
          if (br.cond === null || toBool(evalExpr(br.cond, i))) {
            let last: Val = null;
            for (const inner of br.body) last = execStmtBar(inner, i);
            return last;
          }
        }
        return null;
      }
      if (s.kind === 'switch') {
        return evalStmtList([s], i);
      }
      if (s.kind === 'forRange') {
        const fromVal = Math.trunc(toNum(evalExpr(s.fromExpr, i)));
        const toVal = Math.trunc(toNum(evalExpr(s.toExpr, i)));
        const stepVal = s.stepExpr ? Math.trunc(toNum(evalExpr(s.stepExpr, i))) : 1;
        if (!Number.isFinite(fromVal) || !Number.isFinite(toVal) || !Number.isFinite(stepVal) || stepVal === 0) {
          return null;
        }
        const had = env[s.varName] !== undefined;
        const prev = env[s.varName];
        let last: Val = null;
        let iters = 0;
        try {
          for (let k = fromVal; stepVal > 0 ? k <= toVal : k >= toVal; k += stepVal) {
            if (++iters > 10000) break;
            env[s.varName] = k;
            for (const inner of s.body) last = execStmtBar(inner, i);
          }
        } finally {
          if (had) env[s.varName] = prev;
          else env[s.varName] = undefined as unknown as Val;
        }
        return last;
      }
      if (s.kind === 'forIn') {
        const iterVal = evalExpr(s.iterExpr, i);
        const scalarIter = isArraySeries(iterVal) ? iterVal[i] : iterVal;
        if (!isPineObj(scalarIter) || scalarIter.__pineType !== 'array') return null;
        const snapshot = [...scalarIter.items];
        const hadVar = env[s.varName] !== undefined;
        const prevVar = env[s.varName];
        const hadIdx = s.indexVar ? env[s.indexVar] !== undefined : false;
        const prevIdx = s.indexVar ? env[s.indexVar] : null;
        let last: Val = null;
        try {
          for (let k = 0; k < snapshot.length; k++) {
            if (k > 10000) break;
            if (s.indexVar) env[s.indexVar] = k;
            env[s.varName] = snapshot[k];
            for (const inner of s.body) last = execStmtBar(inner, i);
          }
        } finally {
          if (hadVar) env[s.varName] = prevVar;
          else env[s.varName] = undefined as unknown as Val;
          if (s.indexVar) {
            if (hadIdx) env[s.indexVar] = prevIdx;
            else env[s.indexVar] = undefined as unknown as Val;
          }
        }
        return last;
      }
      if (s.kind === 'expr') {
        return evalExpr(s.expr, i);
      }
      return null;
    };

    // Execute a list of top-level statements (recursive for invariant `if` blocks)
    const execTopLevel = (list: Stmt[]) => {
      let idx = 0;
      while (idx < list.length) {
        const s = list[idx];
        if (s.kind === 'import') {
          importedLibs[s.alias] = `${s.owner}/${s.library}`;
          idx++;
          continue;
        }
        if (s.kind === 'funcDef') {
          registerUserFunc(s.name, s.params, s.body);
          idx++;
          continue;
        }

        // Fast-path: invariant `if` (e.g. `if calculateDivergence` driven by input.bool)
        if (s.kind === 'if' && !stmtHasStrategyOps([s])) {
          const branchConds: { inv: boolean; val: boolean }[] = [];
          let allInvariant = true;
          for (const br of s.branches) {
            if (br.cond === null) {
              branchConds.push({ inv: true, val: true });
            } else {
              const cv = evalExpr(br.cond, null);
              if (isInvariantVal(cv)) {
                branchConds.push({ inv: true, val: toBool(isArraySeries(cv) ? cv[0] : cv) });
              } else {
                allInvariant = false;
                break;
              }
            }
          }
          if (allInvariant) {
            const matchIdx = branchConds.findIndex((b) => b.val);
            if (matchIdx >= 0) {
              execTopLevel(s.branches[matchIdx].body);
            }
            idx++;
            continue;
          }
        }

        // Non-recursive `:=` (e.g., inside invariant `if` like `plFound := not na(ta.pivotlow(...))`)
        if (s.kind === 'assign' && s.isReassign && !s.isVar && !exprReadsAny(s.expr, new Set([s.target]))) {
          const val = evalExpr(s.expr, null, s.target);
          env[s.target] = val;
          idx++;
          continue;
        }

        if (isStatefulStmt(s) || stmtHasStrategyOrderCalls([s])) {
          const blockStartIdx = idx;
          const block: Stmt[] = [];
          const activeNames = new Set<string>();
          while (idx < list.length) {
            const cur = list[idx];
            if (cur.kind === 'funcDef') break;
            if (
              cur.kind === 'expr' &&
              cur.expr.kind === 'call' &&
              (cur.expr.name === 'plot' ||
                cur.expr.name === 'plotshape' ||
                cur.expr.name === 'plotchar' ||
                cur.expr.name === 'hline')
            ) {
              break;
            }
            const isSt = isStatefulStmt(cur) || stmtHasStrategyOps([cur]);
            const readsActive = stmtReadsAny(cur, activeNames);
            if (!isSt && !readsActive) break;
            if (!isSt && readsActive) {
              const target = cur.kind === 'assign' ? cur.target : null;
              const depSet = new Set<string>(target ? [target] : []);
              let neededInLoop = false;
              for (let k = idx + 1; k < list.length; k++) {
                const fut = list[k];
                if (fut.kind === 'funcDef') break;
                if (
                  fut.kind === 'expr' &&
                  fut.expr.kind === 'call' &&
                  (fut.expr.name === 'plot' ||
                    fut.expr.name === 'plotshape' ||
                    fut.expr.name === 'plotchar' ||
                    fut.expr.name === 'hline')
                ) {
                  break;
                }
                if (depSet.size > 0 && stmtReadsAny(fut, depSet)) {
                  if (isStatefulStmt(fut) || stmtHasStrategyOps([fut])) {
                    neededInLoop = true;
                    break;
                  }
                  if (fut.kind === 'assign') depSet.add(fut.target);
                }
              }
              if (!neededInLoop) break;
            }
            block.push(cur);
            if (cur.kind === 'assign') {
              activeNames.add(cur.target);
            }
            idx++;
          }
          const names = new Set<string>();
          collectAssignedNames(block, names);
          const declaredVarInBlock = new Set<string>();
          for (const bs of block) {
            if ((bs.kind === 'assign' || bs.kind === 'assignBlock') && bs.isVar) {
              declaredVarInBlock.add(bs.target);
            }
          }
          const carryVarNames: string[] = [];
          names.forEach((nm) => {
            if (!isArraySeries(env[nm])) {
              const initVal = nm in env ? env[nm] : null;
              env[nm] = new Array<Val>(N).fill(initVal);
            }
            if (varTopLevelNames.has(nm) && !declaredVarInBlock.has(nm)) {
              carryVarNames.push(nm);
            }
          });
          const hasStratOrders = stmtHasStrategyOrderCalls(block);
          const readsStratVars = !hasStratOrders && stmtHasStrategyOps(block);

          const exprCallsTable = (e: Expr): boolean => {
            switch (e.kind) {
              case 'call':
                if (e.name.startsWith('table.')) return true;
                for (let ai = 0; ai < e.posArgs.length; ai++) if (exprCallsTable(e.posArgs[ai])) return true;
                for (const k in e.namedArgs) if (exprCallsTable(e.namedArgs[k])) return true;
                return false;
              case 'methodCall':
                if (exprCallsTable(e.target)) return true;
                for (let ai = 0; ai < e.posArgs.length; ai++) if (exprCallsTable(e.posArgs[ai])) return true;
                for (const k in e.namedArgs) if (exprCallsTable(e.namedArgs[k])) return true;
                return false;
              case 'unary': return exprCallsTable(e.arg);
              case 'binary': return exprCallsTable(e.left) || exprCallsTable(e.right);
              case 'ternary': return exprCallsTable(e.cond) || exprCallsTable(e.thenE) || exprCallsTable(e.elseE);
              case 'index': return exprCallsTable(e.target) || exprCallsTable(e.offset);
              case 'array': return e.items.some(exprCallsTable);
              default: return false;
            }
          };
          const stmtCallsTable = (slist: Stmt[]): boolean => {
            for (let si = 0; si < slist.length; si++) {
              const st = slist[si];
              if (st.kind === 'assign' || st.kind === 'tupleAssign' || st.kind === 'expr') {
                if (exprCallsTable(st.expr)) return true;
              } else if (st.kind === 'assignBlock') {
                if (stmtCallsTable([st.block])) return true;
              } else if (st.kind === 'if') {
                for (const br of st.branches) {
                  if (br.cond && exprCallsTable(br.cond)) return true;
                  if (stmtCallsTable(br.body)) return true;
                }
              } else if (st.kind === 'switch') {
                if (st.subject && exprCallsTable(st.subject)) return true;
                for (const c of st.cases) {
                  if (c.match && exprCallsTable(c.match)) return true;
                  if (stmtCallsTable(c.body)) return true;
                }
              } else if (st.kind === 'forRange') {
                if (exprCallsTable(st.fromExpr) || exprCallsTable(st.toExpr) || (st.stepExpr && exprCallsTable(st.stepExpr))) return true;
                if (stmtCallsTable(st.body)) return true;
              } else if (st.kind === 'forIn') {
                if (exprCallsTable(st.iterExpr) || stmtCallsTable(st.body)) return true;
              }
            }
            return false;
          };
          const touchesTable = stmtCallsTable(block);

          // Collect read-only array series inputs to verify checkpoint validity
          const canCheckpoint = N >= 100 && curCandles === candles && list === stmts;
          const cpKey = `${checkpointBaseKey}\0block:${blockStartIdx}`;
          const collectExprIdents = (e: Expr, out: Set<string>): void => {
            switch (e.kind) {
              case 'ident':
                out.add(e.name);
                return;
              case 'unary':
                collectExprIdents(e.arg, out);
                return;
              case 'binary':
                collectExprIdents(e.left, out);
                collectExprIdents(e.right, out);
                return;
              case 'ternary':
                collectExprIdents(e.cond, out);
                collectExprIdents(e.thenE, out);
                collectExprIdents(e.elseE, out);
                return;
              case 'index':
                collectExprIdents(e.target, out);
                collectExprIdents(e.offset, out);
                return;
              case 'array':
                for (let ai = 0; ai < e.items.length; ai++) collectExprIdents(e.items[ai], out);
                return;
              case 'call':
                for (let ai = 0; ai < e.posArgs.length; ai++) collectExprIdents(e.posArgs[ai], out);
                for (const k in e.namedArgs) collectExprIdents(e.namedArgs[k], out);
                return;
              case 'methodCall':
                collectExprIdents(e.target, out);
                for (let ai = 0; ai < e.posArgs.length; ai++) collectExprIdents(e.posArgs[ai], out);
                for (const k in e.namedArgs) collectExprIdents(e.namedArgs[k], out);
                return;
              default:
                return;
            }
          };
          const collectStmtIdents = (slist: Stmt[], out: Set<string>): void => {
            for (let si = 0; si < slist.length; si++) {
              const st = slist[si];
              if (st.kind === 'assign' || st.kind === 'tupleAssign' || st.kind === 'expr') {
                collectExprIdents(st.expr, out);
              } else if (st.kind === 'assignBlock') {
                collectStmtIdents([st.block], out);
              } else if (st.kind === 'if') {
                for (const br of st.branches) {
                  if (br.cond) collectExprIdents(br.cond, out);
                  collectStmtIdents(br.body, out);
                }
              } else if (st.kind === 'switch') {
                if (st.subject) collectExprIdents(st.subject, out);
                for (const c of st.cases) {
                  if (c.match) collectExprIdents(c.match, out);
                  collectStmtIdents(c.body, out);
                }
              } else if (st.kind === 'forRange') {
                collectExprIdents(st.fromExpr, out);
                collectExprIdents(st.toExpr, out);
                if (st.stepExpr) collectExprIdents(st.stepExpr, out);
                collectStmtIdents(st.body, out);
              } else if (st.kind === 'forIn') {
                collectExprIdents(st.iterExpr, out);
                collectStmtIdents(st.body, out);
              }
            }
          };
          const blockInputNames: string[] = [];
          if (canCheckpoint) {
            const readSet = new Set<string>();
            collectStmtIdents(block, readSet);
            readSet.forEach((rn) => {
              if (!names.has(rn) && isArraySeries(env[rn])) {
                blockInputNames.push(rn);
              }
            });
          }

          const valEq = (a: Val, b: Val): boolean =>
            a === b || (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b));

          const copyIntoSeries = (dst: number[], src: number[]) => {
            const lim = Math.min(dst.length, src.length);
            for (let k = 0; k < lim; k++) dst[k] = src[k];
          };

          let startBar = 0;
          if (canCheckpoint) {
            const cp = pineLoopCheckpoints.get(cpKey);
            if (
              cp &&
              cp.hasStratOrders === hasStratOrders &&
              cp.touchesTable === touchesTable &&
              cp.firstTime === times[0] &&
              cp.cpBar >= 1 &&
              cp.cpBar < N &&
              N - cp.cpBar <= 3 &&
              candles[cp.cpBar - 1].time === cp.prevBarTime &&
              candles[cp.cpBar].time === cp.cpBarCandle.time &&
              candles[cp.cpBar].open === cp.cpBarCandle.open &&
              candles[cp.cpBar].high === cp.cpBarCandle.high &&
              candles[cp.cpBar].low === cp.cpBarCandle.low &&
              candles[cp.cpBar].close === cp.cpBarCandle.close &&
              candles[cp.cpBar].volume === cp.cpBarCandle.volume &&
              mtfSnapshotsMatch(cp.mtfSnapshot, mtfSnapshot)
            ) {
              let inputsMatch = true;
              if (cp.inputSamples.length !== blockInputNames.length) {
                inputsMatch = false;
              } else {
                for (let si = 0; si < cp.inputSamples.length; si++) {
                  const sample = cp.inputSamples[si];
                  const arr = env[sample.name];
                  if (!isArraySeries(arr)) {
                    inputsMatch = false;
                    break;
                  }
                  for (let vi = 0; vi < cp.inputSampleIndices.length; vi++) {
                    if (!valEq(arr[cp.inputSampleIndices[vi]], sample.vals[vi])) {
                      inputsMatch = false;
                      break;
                    }
                  }
                  if (!inputsMatch) break;
                }
              }
              if (inputsMatch && readsStratVars) {
                let sIdx = 0;
                for (let vi = 0; vi < cp.inputSampleIndices.length; vi++) {
                  const bi = cp.inputSampleIndices[vi];
                  if (
                    !valEq(barEquityArr[bi], cp.stratSampleVals[sIdx++]) ||
                    !valEq(stratClosedTradesArr[bi], cp.stratSampleVals[sIdx++]) ||
                    !valEq(stratWinTradesArr[bi], cp.stratSampleVals[sIdx++]) ||
                    !valEq(stratLossTradesArr[bi], cp.stratSampleVals[sIdx++]) ||
                    !valEq(stratPosSizeArr[bi], cp.stratSampleVals[sIdx++])
                  ) {
                    inputsMatch = false;
                    break;
                  }
                }
              }
              if (inputsMatch) {
                // Promote LRU
                pineLoopCheckpoints.delete(cpKey);
                pineLoopCheckpoints.set(cpKey, cp);

                // Restore writtenEnv series arrays (0 .. cpBar)
                const copyLen = cp.cpBar + 1;
                names.forEach((nm) => {
                  const savedArr = cp.writtenEnv[nm];
                  if (savedArr) {
                    const dst = env[nm] as Val[];
                    for (let k = 0; k < copyLen; k++) dst[k] = savedArr[k];
                  }
                });

                // Only restore strategy globals & trade logs for blocks that actually execute strategy orders
                if (hasStratOrders) {
                  stratEquity = cp.stratEquity;
                  stratWinTrades = cp.stratWinTrades;
                  stratLossTrades = cp.stratLossTrades;
                  stratEvenTrades = cp.stratEvenTrades;
                  stratNetProfit = cp.stratNetProfit;
                  stratGrossProfit = cp.stratGrossProfit;
                  stratGrossLoss = cp.stratGrossLoss;
                  stratPos = cp.stratPos ? { ...cp.stratPos } : null;
                  stratPendingExit = cp.stratPendingExit ? { ...cp.stratPendingExit } : null;
                  copyIntoSeries(barEquityArr, cp.barEquityArr);
                  copyIntoSeries(stratPosSizeArr, cp.stratPosSizeArr);
                  copyIntoSeries(stratPosAvgPriceArr, cp.stratPosAvgPriceArr);
                  copyIntoSeries(stratClosedTradesArr, cp.stratClosedTradesArr);
                  copyIntoSeries(stratWinTradesArr, cp.stratWinTradesArr);
                  copyIntoSeries(stratLossTradesArr, cp.stratLossTradesArr);
                  copyIntoSeries(stratEvenTradesArr, cp.stratEvenTradesArr);
                  copyIntoSeries(stratNetProfitArr, cp.stratNetProfitArr);
                  copyIntoSeries(stratGrossProfitArr, cp.stratGrossProfitArr);
                  copyIntoSeries(stratGrossLossArr, cp.stratGrossLossArr);
                  copyIntoSeries(stratOpenProfitArr, cp.stratOpenProfitArr);
                  copyIntoSeries(stratOpenTradesArr, cp.stratOpenTradesArr);

                  stratTrades.length = 0;
                  for (let k = 0; k < cp.stratTrades.length; k++) stratTrades.push(cp.stratTrades[k]);
                  stratRawTrades.length = 0;
                  for (let k = 0; k < cp.stratRawTrades.length; k++) stratRawTrades.push(cp.stratRawTrades[k]);
                  tradeMarkers.length = 0;
                  for (let k = 0; k < cp.tradeMarkers.length; k++) tradeMarkers.push(cp.tradeMarkers[k]);
                  strategyEvents.length = 0;
                  for (let k = 0; k < cp.strategyEvents.length; k++) strategyEvents.push(cp.strategyEvents[k]);
                  markers.length = 0;
                  for (let k = 0; k < cp.markers.length; k++) markers.push(cp.markers[k]);
                  stratSeenMarkers.clear();
                  cp.stratSeenMarkers.forEach((v) => stratSeenMarkers.add(v));
                  barEventCounts.clear();
                  cp.barEventCounts.forEach((v, k) => barEventCounts.set(k, v));
                }

                rootVarInitDone.clear();
                cp.rootVarInitDone.forEach((v) => rootVarInitDone.add(v));
                varInitDone.clear();
                cp.varInitDone.forEach((v) => varInitDone.add(v));
                varTopLevelNames.clear();
                cp.varTopLevelNames.forEach((v) => varTopLevelNames.add(v));
                carryVarNames.length = 0;
                names.forEach((nm) => {
                  if (varTopLevelNames.has(nm) && !declaredVarInBlock.has(nm)) {
                    carryVarNames.push(nm);
                  }
                });

                barssinceState.clear();
                cp.barssinceState.forEach((v, k) => barssinceState.set(k, v));
                cumState.clear();
                cp.cumState.forEach((v, k) => cumState.set(k, { sum: v.sum, lastBar: v.lastBar }));
                valuewhenState.clear();
                cp.valuewhenState.forEach((v, k) => valuewhenState.set(k, v.slice()));

                if (touchesTable && cp.tableStore) {
                  tableStore.clear();
                  cloneTableStoreMap(cp.tableStore).forEach((v, k) => tableStore.set(k, v));
                }

                alertCalls.length = 0;
                for (let k = 0; k < cp.alertCalls.length; k++) alertCalls.push(cp.alertCalls[k]);
                alertConditionMap.forEach((ac, k) => {
                  const savedTimes = cp.alertConditionTriggered.get(k);
                  ac.triggeredTimes = savedTimes ? savedTimes.slice() : [];
                });
                bgColorMap.forEach((bg, k) => {
                  const savedBars = cp.bgColorBars.get(k);
                  bg.bars = savedBars ? savedBars.slice() : [];
                });

                startBar = cp.cpBar + 1;
              }
            }
          }

          if (hasStratOrders) inStrategyBarLoop = true;
          try {
            for (let i = startBar; i < N; i++) {
              if (i > 0 && carryVarNames.length > 0) {
                for (let ci = 0; ci < carryVarNames.length; ci++) {
                  const arr = env[carryVarNames[ci]];
                  if (isArraySeries(arr)) arr[i] = arr[i - 1];
                }
              }
              if (hasStratOrders) currentStratBarIdx = i;
              const afterTo = hasStratOrders && isAfterStratWindow(i);
              if (hasStratOrders && !afterTo && stratPos) {
                if (highs[i] > stratPos.maxHigh) stratPos.maxHigh = highs[i];
                if (lows[i] < stratPos.minLow) stratPos.minLow = lows[i];
              }
              if (hasStratOrders && !afterTo && stratPos && stratPendingExit && stratPendingExit.placedBar < i) {
                const pe = stratPendingExit;
                if (!pe.fromEntry || pe.fromEntry === stratPos.id) {
                  let exitPrice: number | null = null;
                  let hitType: 'stop' | 'limit' | null = null;
                  if (stratPos.dir === 1) {
                    if (pe.stop !== undefined && lows[i] <= pe.stop) {
                      exitPrice = pe.stop;
                      hitType = 'stop';
                    } else if (pe.limit !== undefined && highs[i] >= pe.limit) {
                      exitPrice = pe.limit;
                      hitType = 'limit';
                    }
                  } else {
                    if (pe.stop !== undefined && highs[i] >= pe.stop) {
                      exitPrice = pe.stop;
                      hitType = 'stop';
                    } else if (pe.limit !== undefined && lows[i] <= pe.limit) {
                      exitPrice = pe.limit;
                      hitType = 'limit';
                    }
                  }
                  if (exitPrice !== null) {
                    const closeDir = stratPos.dir;
                    const closedQty = stratPos.qty;
                    const closedId = stratPos.id;
                    const prevEntryPrice = stratPos.entryPrice;
                    let exitReason: PineStrategyExitReason;
                    if (hitType === 'limit') {
                      exitReason = 'tp';
                    } else {
                      const beTol = Math.max(symInfo.mintick * 2, Math.abs(prevEntryPrice) * 1e-6);
                      if (Math.abs(exitPrice - prevEntryPrice) <= beTol) {
                        exitReason = 'be';
                      } else if ((exitPrice - prevEntryPrice) * closeDir > 0) {
                        exitReason = 'tp';
                      } else {
                        exitReason = 'sl';
                      }
                    }
                    const resolvedComment =
                      exitReason === 'tp' && pe.commentProfit
                        ? pe.commentProfit
                        : exitReason === 'sl' && pe.commentLoss
                        ? pe.commentLoss
                        : pe.comment;
                    closeStratPos(i, exitPrice, resolvedComment);
                    const closedTrade = stratRawTrades[stratRawTrades.length - 1];
                    tradeMarkers.push({
                      time: times[i],
                      price: exitPrice,
                      kind: closeDir === 1 ? 'close_long' : 'close_short',
                      text: resolvedComment,
                      qty: closedQty,
                    });
                    strategyEvents.push({
                      time: times[i],
                      barIndex: i,
                      eventKey: nextBarEventKey(times[i], `${closeDir === 1 ? 'close_long' : 'close_short'}:${closedId}:${exitReason}`),
                      kind: closeDir === 1 ? 'close_long' : 'close_short',
                      action: closeDir === 1 ? 'sell' : 'buy',
                      id: closedId,
                      comment: resolvedComment,
                      price: exitPrice,
                      qty: closedQty,
                      marketPosition: 'flat',
                      marketPositionSize: 0,
                      exitReason,
                      entryPrice: prevEntryPrice,
                      pnl: closedTrade?.pnl,
                    });
                    markers.push({
                      time: times[i],
                      position: closeDir === 1 ? 'aboveBar' : 'belowBar',
                      shape: closeDir === 1 ? 'arrowDown' : 'arrowUp',
                      color: '#B535F6',
                      text: resolvedComment,
                    });
                  }
                }
              }
              for (const bs of block) execStmtBar(bs, i);
              if (hasStratOrders && stratPendingExit && stratPendingExit.placedBar === i) {
                for (let k = strategyEvents.length - 1; k >= 0; k--) {
                  const ev = strategyEvents[k];
                  if (ev.barIndex !== i) break;
                  if (
                    (ev.kind === 'entry_long' || ev.kind === 'entry_short') &&
                    (!stratPendingExit.fromEntry || stratPendingExit.fromEntry === ev.id)
                  ) {
                    ev.stopLoss = stratPendingExit.stop;
                    ev.takeProfit = stratPendingExit.limit;
                  }
                }
              }
              if (hasStratOrders) {
                if (afterTo) {
                  const prevEq = i > 0 ? barEquityArr[i - 1] : stratEquity;
                  stratPosSizeArr[i] = stratPos ? stratPos.dir * stratPos.qty : 0;
                  stratPosAvgPriceArr[i] = stratPos ? stratPos.entryPrice : NaN;
                  barEquityArr[i] = prevEq;
                  stratClosedTradesArr[i] = stratRawTrades.length;
                  stratWinTradesArr[i] = stratWinTrades;
                  stratLossTradesArr[i] = stratLossTrades;
                  stratEvenTradesArr[i] = stratEvenTrades;
                  stratNetProfitArr[i] = stratNetProfit;
                  stratGrossProfitArr[i] = stratGrossProfit;
                  stratGrossLossArr[i] = stratGrossLoss;
                  stratOpenProfitArr[i] = i > 0 ? stratOpenProfitArr[i - 1] : 0;
                  stratOpenTradesArr[i] = stratPos ? 1 : 0;
                } else {
                  const unrealized = getLiveUnrealized(i);
                  stratPosSizeArr[i] = stratPos ? stratPos.dir * stratPos.qty : 0;
                  stratPosAvgPriceArr[i] = stratPos ? stratPos.entryPrice : NaN;
                  barEquityArr[i] = stratEquity + unrealized;
                  stratClosedTradesArr[i] = stratRawTrades.length;
                  stratWinTradesArr[i] = stratWinTrades;
                  stratLossTradesArr[i] = stratLossTrades;
                  stratEvenTradesArr[i] = stratEvenTrades;
                  stratNetProfitArr[i] = stratNetProfit;
                  stratGrossProfitArr[i] = stratGrossProfit;
                  stratGrossLossArr[i] = stratGrossLoss;
                  stratOpenProfitArr[i] = unrealized;
                  stratOpenTradesArr[i] = stratPos ? 1 : 0;
                }
              }
              if (
                canCheckpoint &&
                i === N - 2 &&
                callSiteStates.size === 0 &&
                lineStore.size === 0 &&
                labelStore.size === 0 &&
                boxStore.size === 0 &&
                linefillStore.size === 0
              ) {
                const cpBar = i;
                const cpCandle = candles[cpBar];
                const inputSampleIndices = [
                  0,
                  cpBar >> 2,
                  cpBar >> 1,
                  (cpBar * 3) >> 2,
                  Math.max(0, cpBar - 1),
                  cpBar,
                ];
                const inputSamples = blockInputNames.map((nm) => {
                  const arr = env[nm] as Val[];
                  return {
                    name: nm,
                    vals: inputSampleIndices.map((si) => arr[si]),
                  };
                });
                const stratSampleVals: number[] = [];
                if (readsStratVars) {
                  for (let vi = 0; vi < inputSampleIndices.length; vi++) {
                    const bi = inputSampleIndices[vi];
                    stratSampleVals.push(
                      barEquityArr[bi],
                      stratClosedTradesArr[bi],
                      stratWinTradesArr[bi],
                      stratLossTradesArr[bi],
                      stratPosSizeArr[bi]
                    );
                  }
                }
                const writtenEnv: Record<string, Val[]> = {};
                names.forEach((nm) => {
                  const arr = env[nm];
                  if (isArraySeries(arr)) {
                    writtenEnv[nm] = arr.slice(0, cpBar + 1);
                  }
                });
                const cumCopy = new Map<string, { sum: number; lastBar: number }>();
                cumState.forEach((v, k) => cumCopy.set(k, { sum: v.sum, lastBar: v.lastBar }));
                const vwCopy = new Map<string, number[]>();
                valuewhenState.forEach((v, k) => vwCopy.set(k, v.slice()));
                const acCopy = new Map<string, number[]>();
                alertConditionMap.forEach((ac, k) => acCopy.set(k, ac.triggeredTimes.slice()));
                const bgCopy = new Map<string, { time: number; color: string }[]>();
                bgColorMap.forEach((bg, k) => bgCopy.set(k, bg.bars.slice()));

                pineLoopCheckpoints.delete(cpKey);
                pineLoopCheckpoints.set(cpKey, {
                  key: cpKey,
                  cpBar,
                  hasStratOrders,
                  touchesTable,
                  firstTime: times[0],
                  prevBarTime: candles[cpBar - 1].time,
                  cpBarCandle: {
                    time: cpCandle.time,
                    open: cpCandle.open,
                    high: cpCandle.high,
                    low: cpCandle.low,
                    close: cpCandle.close,
                    volume: cpCandle.volume,
                  },
                  mtfSnapshot,
                  inputSampleIndices,
                  inputSamples,
                  stratSampleVals,
                  writtenEnv,
                  stratEquity,
                  stratWinTrades,
                  stratLossTrades,
                  stratEvenTrades,
                  stratNetProfit,
                  stratGrossProfit,
                  stratGrossLoss,
                  stratPos: hasStratOrders && stratPos ? { ...stratPos } : null,
                  stratPendingExit: hasStratOrders && stratPendingExit ? { ...stratPendingExit } : null,
                  barEquityArr: hasStratOrders ? barEquityArr.slice(0, cpBar + 1) : [],
                  stratPosSizeArr: hasStratOrders ? stratPosSizeArr.slice(0, cpBar + 1) : [],
                  stratPosAvgPriceArr: hasStratOrders ? stratPosAvgPriceArr.slice(0, cpBar + 1) : [],
                  stratClosedTradesArr: hasStratOrders ? stratClosedTradesArr.slice(0, cpBar + 1) : [],
                  stratWinTradesArr: hasStratOrders ? stratWinTradesArr.slice(0, cpBar + 1) : [],
                  stratLossTradesArr: hasStratOrders ? stratLossTradesArr.slice(0, cpBar + 1) : [],
                  stratEvenTradesArr: hasStratOrders ? stratEvenTradesArr.slice(0, cpBar + 1) : [],
                  stratNetProfitArr: hasStratOrders ? stratNetProfitArr.slice(0, cpBar + 1) : [],
                  stratGrossProfitArr: hasStratOrders ? stratGrossProfitArr.slice(0, cpBar + 1) : [],
                  stratGrossLossArr: hasStratOrders ? stratGrossLossArr.slice(0, cpBar + 1) : [],
                  stratOpenProfitArr: hasStratOrders ? stratOpenProfitArr.slice(0, cpBar + 1) : [],
                  stratOpenTradesArr: hasStratOrders ? stratOpenTradesArr.slice(0, cpBar + 1) : [],
                  stratTrades: hasStratOrders ? stratTrades.slice() : [],
                  stratRawTrades: hasStratOrders ? stratRawTrades.slice() : [],
                  tradeMarkers: hasStratOrders ? tradeMarkers.slice() : [],
                  strategyEvents: hasStratOrders ? strategyEvents.slice() : [],
                  markers: hasStratOrders ? markers.slice() : [],
                  stratSeenMarkers: hasStratOrders ? new Set(stratSeenMarkers) : new Set(),
                  barEventCounts: hasStratOrders ? new Map(barEventCounts) : new Map(),
                  rootVarInitDone: new Set(rootVarInitDone),
                  varInitDone: new Set(varInitDone),
                  varTopLevelNames: new Set(varTopLevelNames),
                  barssinceState: new Map(barssinceState),
                  cumState: cumCopy,
                  valuewhenState: vwCopy,
                  tableStore: touchesTable ? cloneTableStoreMap(tableStore) : null,
                  alertCalls: alertCalls.slice(),
                  alertConditionTriggered: acCopy,
                  bgColorBars: bgCopy,
                });
                if (pineLoopCheckpoints.size > MAX_PINE_LOOP_CHECKPOINTS) {
                  const oldestKey = pineLoopCheckpoints.keys().next().value;
                  if (oldestKey !== undefined) pineLoopCheckpoints.delete(oldestKey);
                }
              }
            }
          } finally {
            if (hasStratOrders) {
              inStrategyBarLoop = false;
              currentStratBarIdx = -1;
            }
          }
          continue;
        }

        if (s.kind === 'assign') {
          const val = evalExpr(s.expr, null, s.target);
          env[s.target] = val;
        } else if (s.kind === 'assignBlock') {
          const val = evalStmtList([s.block], null);
          env[s.target] = val;
        } else if (s.kind === 'tupleAssign') {
          const res = evalExpr(s.expr, null);
          if (Array.isArray(res)) {
            s.targets.forEach((t, k) => {
              env[t] = res[k] ?? null;
            });
          }
        } else if (s.kind === 'switch') {
          evalStmtList([s], null);
        } else if (s.kind === 'expr') {
          evalExpr(s.expr, null);
        }
        idx++;
      }
    };

    // Detect scripts needing unified bar-by-bar execution (loops, drawing objects, typed arrays, stateful user funcs)
    const exprNeedsUnified = (e: Expr): boolean => {
      if (e.kind === 'call') {
        if (
          e.name.startsWith('line.') ||
          e.name.startsWith('label.') ||
          e.name.startsWith('box.') ||
          e.name.startsWith('linefill.') ||
          e.name.startsWith('array.new_') ||
          e.name === 'array.unshift' ||
          e.name === 'array.remove' ||
          e.name === 'array.push'
        ) {
          return true;
        }
        return e.posArgs.some(exprNeedsUnified) || Object.values(e.namedArgs).some(exprNeedsUnified);
      }
      if (e.kind === 'methodCall') return true;
      if (e.kind === 'unary') return exprNeedsUnified(e.arg);
      if (e.kind === 'binary') return exprNeedsUnified(e.left) || exprNeedsUnified(e.right);
      if (e.kind === 'ternary') return exprNeedsUnified(e.cond) || exprNeedsUnified(e.thenE) || exprNeedsUnified(e.elseE);
      if (e.kind === 'index') return exprNeedsUnified(e.target) || exprNeedsUnified(e.offset);
      if (e.kind === 'array') return e.items.some(exprNeedsUnified);
      return false;
    };
    const stmtsNeedUnified = (list: Stmt[]): boolean => {
      for (const s of list) {
        if (s.kind === 'forRange' || s.kind === 'forIn') return true;
        if (s.kind === 'funcDef') {
          if (stmtsNeedUnified(s.body)) return true;
          for (const inner of s.body) {
            if ((inner.kind === 'assign' || inner.kind === 'assignBlock') && inner.isVar) return true;
          }
        } else if (s.kind === 'assign' || s.kind === 'tupleAssign' || s.kind === 'expr') {
          if (exprNeedsUnified(s.expr)) return true;
        } else if (s.kind === 'assignBlock') {
          if (stmtsNeedUnified([s.block])) return true;
        } else if (s.kind === 'if') {
          for (const br of s.branches) {
            if (br.cond && exprNeedsUnified(br.cond)) return true;
            if (stmtsNeedUnified(br.body)) return true;
          }
        } else if (s.kind === 'switch') {
          if (s.subject && exprNeedsUnified(s.subject)) return true;
          for (const c of s.cases) {
            if (c.match && exprNeedsUnified(c.match)) return true;
            if (stmtsNeedUnified(c.body)) return true;
          }
        }
      }
      return false;
    };

    const DEFERRED_OUTPUT_CALLS = new Set([
      'plot',
      'plotshape',
      'plotchar',
      'plotcandle',
      'hline',
      'fill',
      'bgcolor',
      'barcolor',
      'alertcondition',
    ]);

    const exprHasInputCall = (e: Expr | undefined): boolean => {
      if (!e) return false;
      if (e.kind === 'call') {
        if (isInputCallName(e.name)) return true;
        return e.posArgs.some(exprHasInputCall) || Object.values(e.namedArgs).some(exprHasInputCall);
      }
      if (e.kind === 'ternary') {
        return exprHasInputCall(e.cond) || exprHasInputCall(e.thenE) || exprHasInputCall(e.elseE);
      }
      if (e.kind === 'binary') return exprHasInputCall(e.left) || exprHasInputCall(e.right);
      if (e.kind === 'unary') return exprHasInputCall(e.arg);
      if (e.kind === 'index') return exprHasInputCall(e.target) || exprHasInputCall(e.offset);
      if (e.kind === 'methodCall') {
        return exprHasInputCall(e.target) || e.posArgs.some(exprHasInputCall) || Object.values(e.namedArgs).some(exprHasInputCall);
      }
      if (e.kind === 'array') return e.items.some(exprHasInputCall);
      return false;
    };

    const isPrePassStmt = (s: Stmt): boolean => {
      if (s.kind === 'import' || s.kind === 'funcDef') return true;
      if (s.kind === 'expr' && s.expr.kind === 'call') {
        return ['indicator', 'study', 'strategy'].includes(s.expr.name);
      }
      if (s.kind === 'assign') {
        if (s.expr.kind === 'call' && (isInputCallName(s.expr.name) || s.expr.name === 'request.security' || s.expr.name === 'security')) {
          return true;
        }
        return exprHasInputCall(s.expr);
      }
      if (s.kind === 'tupleAssign' && s.expr.kind === 'call') {
        return s.expr.name === 'request.security' || s.expr.name === 'security';
      }
      return false;
    };

    const execUnified = (list: Stmt[]) => {
      const deferredOutputs: Stmt[] = [];
      const barStmts: Stmt[] = [];

      // Pre-pass: imports, funcDefs, indicator(), input.*, request.security
      for (const s of list) {
        if (s.kind === 'import') {
          importedLibs[s.alias] = `${s.owner}/${s.library}`;
        } else if (s.kind === 'funcDef') {
          registerUserFunc(s.name, s.params, s.body);
        } else if (isPrePassStmt(s)) {
          if (s.kind === 'assign') {
            env[s.target] = evalExpr(s.expr, null, s.target);
          } else if (s.kind === 'tupleAssign') {
            const res = evalExpr(s.expr, null);
            if (Array.isArray(res)) {
              s.targets.forEach((t, k) => {
                env[t] = res[k] ?? null;
              });
            }
          } else if (s.kind === 'expr') {
            evalExpr(s.expr, null);
          }
        } else if (s.kind === 'expr' && s.expr.kind === 'call' && DEFERRED_OUTPUT_CALLS.has(s.expr.name)) {
          deferredOutputs.push(s);
        } else {
          barStmts.push(s);
        }
      }

      // Initialize arrays for all variables assigned in barStmts (preserving pre-pass values)
      const names = new Set<string>();
      collectAssignedNames(barStmts, names);
      const prePassInputNames: string[] = [];
      names.forEach((nm) => {
        if (!isArraySeries(env[nm])) {
          const initVal = env[nm] !== undefined ? env[nm] : null;
          env[nm] = new Array<Val>(N).fill(initVal);
        }
      });
      const prePassKeys = Object.keys(env);
      for (let pi = 0; pi < prePassKeys.length; pi++) {
        const pk = prePassKeys[pi];
        if (!names.has(pk) && isArraySeries(env[pk])) {
          prePassInputNames.push(pk);
        }
      }

      const hasStrat = stmtHasStrategyOps(barStmts);
      const canUnifiedCheckpoint = !hasStrat && N >= 16;
      const uCpKey = `${checkpointBaseKey}\0unified`;
      const valEqU = (a: Val, b: Val): boolean =>
        a === b || (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b));

      let startBar = 0;
      if (canUnifiedCheckpoint) {
        const cp = pineUnifiedCheckpoints.get(uCpKey);
        if (
          cp &&
          cp.firstTime === times[0] &&
          cp.cpBar >= 1 &&
          cp.cpBar < N &&
          N - cp.cpBar <= 3 &&
          candles[cp.cpBar - 1].time === cp.prevBarTime &&
          candles[cp.cpBar].time === cp.cpBarCandle.time &&
          candles[cp.cpBar].open === cp.cpBarCandle.open &&
          candles[cp.cpBar].high === cp.cpBarCandle.high &&
          candles[cp.cpBar].low === cp.cpBarCandle.low &&
          candles[cp.cpBar].close === cp.cpBarCandle.close &&
          candles[cp.cpBar].volume === cp.cpBarCandle.volume &&
          mtfSnapshotsMatch(cp.mtfSnapshot, mtfSnapshot) &&
          cp.inputSamples.length === prePassInputNames.length
        ) {
          let inputsMatch = true;
          for (let si = 0; si < cp.inputSamples.length; si++) {
            const sample = cp.inputSamples[si];
            const arr = env[sample.name];
            if (!isArraySeries(arr)) {
              inputsMatch = false;
              break;
            }
            for (let vi = 0; vi < cp.inputSampleIndices.length; vi++) {
              if (!valEqU(arr[cp.inputSampleIndices[vi]], sample.vals[vi])) {
                inputsMatch = false;
                break;
              }
            }
            if (!inputsMatch) break;
          }
          if (inputsMatch) {
            pineUnifiedCheckpoints.delete(uCpKey);
            pineUnifiedCheckpoints.set(uCpKey, cp);
            const seen = new Map<object, object>();
            const copyLen = cp.cpBar + 1;
            names.forEach((nm) => {
              const savedArr = cp.writtenEnv[nm];
              if (savedArr) {
                const dst = env[nm] as Val[];
                for (let k = 0; k < copyLen; k++) {
                  dst[k] = cloneValGraph(savedArr[k], seen);
                }
              }
            });
            callSiteStates.clear();
            cp.callSiteStates.forEach((st, key) => {
              const localsCopy: Record<string, Val[]> = {};
              for (const ln of Object.keys(st.locals)) {
                const srcArr = st.locals[ln];
                const dstArr = new Array<Val>(N).fill(null);
                const lim = Math.min(srcArr.length, copyLen);
                for (let k = 0; k < lim; k++) dstArr[k] = cloneValGraph(srcArr[k], seen);
                localsCopy[ln] = dstArr;
              }
              callSiteStates.set(key, { locals: localsCopy, lastBar: st.lastBar });
            });
            lineStore.clear();
            cp.lineStore.forEach((v, k) => lineStore.set(k, { ...v }));
            labelStore.clear();
            cp.labelStore.forEach((v, k) => labelStore.set(k, { ...v }));
            boxStore.clear();
            cp.boxStore.forEach((v, k) => boxStore.set(k, { ...v }));
            linefillStore.clear();
            cp.linefillStore.forEach((v, k) => linefillStore.set(k, { ...v }));
            nextLineSeq = cp.nextLineSeq;
            nextLabelSeq = cp.nextLabelSeq;
            nextBoxSeq = cp.nextBoxSeq;
            nextLinefillSeq = cp.nextLinefillSeq;

            rootVarInitDone.clear();
            cp.rootVarInitDone.forEach((v) => rootVarInitDone.add(v));
            varInitDone.clear();
            cp.varInitDone.forEach((v) => varInitDone.add(v));
            varTopLevelNames.clear();
            cp.varTopLevelNames.forEach((v) => varTopLevelNames.add(v));

            barssinceState.clear();
            cp.barssinceState.forEach((v, k) => barssinceState.set(k, v));
            cumState.clear();
            cp.cumState.forEach((v, k) => cumState.set(k, { sum: v.sum, lastBar: v.lastBar }));
            valuewhenState.clear();
            cp.valuewhenState.forEach((v, k) => valuewhenState.set(k, v.slice()));

            if (cp.tableStore) {
              tableStore.clear();
              cloneTableStoreMap(cp.tableStore).forEach((v, k) => tableStore.set(k, v));
            }
            alertCalls.length = 0;
            for (let k = 0; k < cp.alertCalls.length; k++) alertCalls.push(cp.alertCalls[k]);
            alertConditionMap.forEach((ac, k) => {
              const savedTimes = cp.alertConditionTriggered.get(k);
              ac.triggeredTimes = savedTimes ? savedTimes.slice() : [];
            });
            bgColorMap.forEach((bg, k) => {
              const savedBars = cp.bgColorBars.get(k);
              bg.bars = savedBars ? savedBars.slice() : [];
            });
            startBar = cp.cpBar + 1;
          }
        }
      }

      if (hasStrat) inStrategyBarLoop = true;
      try {
        for (let i = startBar; i < N; i++) {
          // Carry forward top-level var variables before running bar statements
          if (i > 0) {
            varTopLevelNames.forEach((nm) => {
              const arr = env[nm];
              if (isArraySeries(arr)) arr[i] = arr[i - 1];
            });
          }
          for (const bs of barStmts) {
            execStmtBar(bs, i);
          }
          if (canUnifiedCheckpoint && i === N - 2) {
            const cpBar = i;
            const cpCandle = candles[cpBar];
            const inputSampleIndices = [
              0,
              cpBar >> 2,
              cpBar >> 1,
              (cpBar * 3) >> 2,
              Math.max(0, cpBar - 1),
              cpBar,
            ];
            const inputSamples = prePassInputNames.map((nm) => {
              const arr = env[nm] as Val[];
              return { name: nm, vals: inputSampleIndices.map((si) => arr[si]) };
            });
            const seen = new Map<object, object>();
            const copyLen = cpBar + 1;
            const writtenEnv: Record<string, Val[]> = {};
            names.forEach((nm) => {
              const arr = env[nm];
              if (isArraySeries(arr)) {
                const copy = new Array<Val>(copyLen);
                for (let k = 0; k < copyLen; k++) copy[k] = cloneValGraph(arr[k], seen);
                writtenEnv[nm] = copy;
              }
            });
            const csCopy = new Map<string, { locals: Record<string, Val[]>; lastBar: number }>();
            callSiteStates.forEach((st, key) => {
              const localsCopy: Record<string, Val[]> = {};
              for (const ln of Object.keys(st.locals)) {
                const srcArr = st.locals[ln];
                const lim = Math.min(srcArr.length, copyLen);
                const copy = new Array<Val>(lim);
                for (let k = 0; k < lim; k++) copy[k] = cloneValGraph(srcArr[k], seen);
                localsCopy[ln] = copy;
              }
              csCopy.set(key, { locals: localsCopy, lastBar: st.lastBar });
            });
            const lineCopy = new Map<string, PineLineOutput>();
            lineStore.forEach((v, k) => lineCopy.set(k, { ...v }));
            const labelCopy = new Map<string, PineLabelOutput>();
            labelStore.forEach((v, k) => labelCopy.set(k, { ...v }));
            const boxCopy = new Map<string, PineBoxOutput>();
            boxStore.forEach((v, k) => boxCopy.set(k, { ...v }));
            const lfCopy = new Map<string, PineLineFillOutput>();
            linefillStore.forEach((v, k) => lfCopy.set(k, { ...v }));
            const cumCopy = new Map<string, { sum: number; lastBar: number }>();
            cumState.forEach((v, k) => cumCopy.set(k, { sum: v.sum, lastBar: v.lastBar }));
            const vwCopy = new Map<string, number[]>();
            valuewhenState.forEach((v, k) => vwCopy.set(k, v.slice()));
            const acCopy = new Map<string, number[]>();
            alertConditionMap.forEach((ac, k) => acCopy.set(k, ac.triggeredTimes.slice()));
            const bgCopy = new Map<string, { time: number; color: string }[]>();
            bgColorMap.forEach((bg, k) => bgCopy.set(k, bg.bars.slice()));

            pineUnifiedCheckpoints.delete(uCpKey);
            pineUnifiedCheckpoints.set(uCpKey, {
              cpBar,
              firstTime: times[0],
              prevBarTime: candles[cpBar - 1].time,
              cpBarCandle: {
                time: cpCandle.time,
                open: cpCandle.open,
                high: cpCandle.high,
                low: cpCandle.low,
                close: cpCandle.close,
                volume: cpCandle.volume,
              },
              mtfSnapshot,
              inputSamples,
              inputSampleIndices,
              writtenEnv,
              lineStore: lineCopy,
              labelStore: labelCopy,
              boxStore: boxCopy,
              linefillStore: lfCopy,
              nextLineSeq,
              nextLabelSeq,
              nextBoxSeq,
              nextLinefillSeq,
              callSiteStates: csCopy,
              rootVarInitDone: new Set(rootVarInitDone),
              varInitDone: new Set(varInitDone),
              varTopLevelNames: new Set(varTopLevelNames),
              barssinceState: new Map(barssinceState),
              cumState: cumCopy,
              valuewhenState: vwCopy,
              tableStore: tableStore.size > 0 ? cloneTableStoreMap(tableStore) : null,
              alertCalls: alertCalls.slice(),
              alertConditionTriggered: acCopy,
              bgColorBars: bgCopy,
            });
            if (pineUnifiedCheckpoints.size > MAX_UNIFIED_CHECKPOINTS) {
              const oldest = pineUnifiedCheckpoints.keys().next().value;
              if (oldest !== undefined) pineUnifiedCheckpoints.delete(oldest);
            }
          }
        }
      } finally {
        if (hasStrat) inStrategyBarLoop = false;
      }

      // Run deferred output calls once over finalized series
      for (const outStmt of deferredOutputs) {
        if (outStmt.kind === 'expr') evalExpr(outStmt.expr, null);
      }
    };

    if (stmtsNeedUnified(stmts) && !stmtHasStrategyOps(stmts)) {
      execUnified(stmts);
    } else {
      execTopLevel(stmts);
    }

    // Sort markers strictly ascending by time
    markers.sort((a, b) => a.time - b.time);
    tradeMarkers.sort((a, b) => a.time - b.time);

    let strategySummary: PineExecutionResult['strategySummary'];
    if (isStrategy && stratTrades.length > 0) {
      let wins = 0;
      let netPct = 0;
      for (const tr of stratTrades) {
        const pct = tr.entry > 0 ? ((tr.exit - tr.entry) / tr.entry) * 100 * tr.dir : 0;
        if (pct > 0) wins++;
        netPct += pct;
      }
      strategySummary = { trades: stratTrades.length, wins, netPct };
    }

    const strategyReport =
      isStrategy && N > 0 && wantReport
        ? buildStrategyReport(stratRawTrades, stratPos, candles, barEquityArr, {
            initialCapital: stratInitialCapital,
            commissionPct: stratCommissionPct,
            commissionType: stratCommissionType,
            commissionValue: stratCommissionValue,
            currency: stratCurrency,
            fromTime: stratFromTime,
            toTime: stratToTime,
          })
        : undefined;

    const tables: PineTableOutput[] = [];
    tableStore.forEach((t) => {
      if (t.cells.size > 0) {
        tables.push({
          id: t.id,
          position: t.position,
          columns: t.columns,
          rows: t.rows,
          bgcolor: t.bgcolor,
          borderColor: t.borderColor,
          borderWidth: t.borderWidth,
          frameColor: t.frameColor,
          frameWidth: t.frameWidth,
          cells: Array.from(t.cells.values()),
        });
      }
    });

    const linesOut: PineLineOutput[] = [];
    lineStore.forEach((ln) => {
      if (Number.isFinite(ln.x1) && Number.isFinite(ln.y1) && Number.isFinite(ln.x2) && Number.isFinite(ln.y2)) {
        linesOut.push(ln);
      }
    });
    const labelsOut: PineLabelOutput[] = [];
    labelStore.forEach((lb) => {
      if (Number.isFinite(lb.x) && Number.isFinite(lb.y)) {
        labelsOut.push(lb);
      }
    });
    const boxesOut: PineBoxOutput[] = [];
    boxStore.forEach((bx) => {
      if (Number.isFinite(bx.left) && Number.isFinite(bx.top) && Number.isFinite(bx.right) && Number.isFinite(bx.bottom)) {
        boxesOut.push(bx);
      }
    });
    const linefillsOut: PineLineFillOutput[] = [];
    linefillStore.forEach((lf) => {
      if (lineStore.has(lf.line1) && lineStore.has(lf.line2)) {
        linefillsOut.push(lf);
      }
    });

    const result: PineExecutionResult = {
      ok: true,
      title,
      shortTitle: shortTitle || title,
      isStrategy,
      overlay,
      format,
      inputs,
      plots,
      hlines,
      markers,
      shapes,
      tradeMarkers,
      strategyEvents,
      alertConditions: Array.from(alertConditionMap.values()),
      alertCalls,
      fills,
      bgcolors: Array.from(bgColorMap.values()),
      tables,
      lines: linesOut,
      labels: labelsOut,
      boxes: boxesOut,
      linefills: linefillsOut,
      precision,
      strategySummary,
      strategyReport,
    };

    pineExecCache.push({
      key: cacheKey,
      candlesLen: cLen,
      firstTime: fTime,
      prevClose,
      lastTime: lTime,
      lastOpen: lOpen,
      lastHigh: lHigh,
      lastLow: lLow,
      lastClose: lClose,
      lastVolume: lVol,
      mtfSnapshot,
      hasStrategyReport: Boolean(strategyReport),
      result,
    });
    if (pineExecCache.length > MAX_PINE_EXEC_CACHE) {
      pineExecCache.shift();
    }

    return result;
  } catch (err) {
    if (err instanceof PineError) {
      return emptyErr(err.message, err.line);
    }
    return emptyErr(err instanceof Error ? err.message : 'Unknown Pine Script error');
  }
}
