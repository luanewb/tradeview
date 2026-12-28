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
}

export interface PineExecutionContext {
  symbol?: string;
  interval?: string;
  mtfCandles?: Record<string, Candle[]>;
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
    while (this.peek().type === 'lbrack') {
      const lb = this.next();
      const offset = this.parseTernary();
      if (this.peek().type !== 'rbrack') {
        throw new PineError("Expected ']'", lb.line);
      }
      this.next();
      expr = { kind: 'index', target: expr, offset, line: lb.line };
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
    };

interface LogicalLine {
  indent: number;
  line: number;
  toks: Tok[];
}

function buildLogicalLines(code: string): LogicalLine[] {
  const rawLines = code.split(/\r?\n/);
  const result: LogicalLine[] = [];
  let bufToks: Tok[] = [];
  let bufIndent = 0;
  let bufLine = 1;
  let parenDepth = 0;
  let brackDepth = 0;

  const flush = () => {
    if (bufToks.length > 0) {
      result.push({ indent: bufIndent, line: bufLine, toks: bufToks });
      bufToks = [];
    }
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
    } else if (parenDepth > 0 || brackDepth > 0) {
      bufToks.push(...lineToks);
    } else {
      flush();
      bufIndent = indent;
      bufLine = lineNum;
      bufToks = [...lineToks];
    }

    for (const t of lineToks) {
      if (t.type === 'lparen') parenDepth++;
      else if (t.type === 'rparen') parenDepth = Math.max(0, parenDepth - 1);
      else if (t.type === 'lbrack') brackDepth++;
      else if (t.type === 'rbrack') brackDepth = Math.max(0, brackDepth - 1);
    }

    if (parenDepth === 0 && brackDepth === 0) {
      flush();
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

export function extractRequestedTimeframes(code: string): string[] {
  const result = new Set<string>();
  try {
    const lines = buildLogicalLines(code);
    const { stmts } = parseStatements(lines, 0, 0);
    const scanExpr = (e: Expr | undefined) => {
      if (!e) return;
      if (e.kind === 'call') {
        if (e.name === 'request.security' || e.name === 'security') {
          const tfExpr = e.namedArgs.timeframe ?? e.posArgs[1];
          if (tfExpr && tfExpr.kind === 'str' && tfExpr.val.trim()) {
            const norm = normalizePineTimeframeToInterval(tfExpr.val);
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
        }
      }
    };
    scanStmts(stmts);
  } catch {
    return [];
  }
  return Array.from(result);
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

function parsePineSessionSpec(sessionStr: string): ParsedSessionSegment[] {
  const raw = sessionStr.trim();
  if (!raw) return [];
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
  return segments;
}

const WEEKDAY_TO_PINE_DAY: Record<string, number> = {
  Sun: 1,
  Mon: 2,
  Tue: 3,
  Wed: 4,
  Thu: 5,
  Fri: 6,
  Sat: 7,
};

function makePineTimezoneExtractor(tzRaw: string): (ms: number) => { pineDay: number; curMin: number } {
  const tz = tzRaw.trim();
  if (!tz || tz.toUpperCase() === 'UTC' || tz.toUpperCase() === 'GMT' || tz.toUpperCase() === 'Z') {
    return (ms: number) => {
      const d = new Date(ms);
      return { pineDay: d.getUTCDay() + 1, curMin: d.getUTCHours() * 60 + d.getUTCMinutes() };
    };
  }
  const fixedMatch = tz.toUpperCase().match(/^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/);
  if (fixedMatch) {
    const sign = fixedMatch[1] === '-' ? -1 : 1;
    const offsetMs = sign * ((parseInt(fixedMatch[2], 10) || 0) * 60 + (parseInt(fixedMatch[3] ?? '0', 10) || 0)) * 60 * 1000;
    return (ms: number) => {
      const d = new Date(ms + offsetMs);
      return { pineDay: d.getUTCDay() + 1, curMin: d.getUTCHours() * 60 + d.getUTCMinutes() };
    };
  }
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    return (ms: number) => {
      const parts = fmt.formatToParts(new Date(ms));
      let wd = '';
      let hr = 0;
      let mn = 0;
      for (const p of parts) {
        if (p.type === 'weekday') wd = p.value;
        else if (p.type === 'hour') hr = parseInt(p.value, 10) % 24;
        else if (p.type === 'minute') mn = parseInt(p.value, 10);
      }
      const pineDay = WEEKDAY_TO_PINE_DAY[wd] ?? new Date(ms).getUTCDay() + 1;
      return { pineDay, curMin: hr * 60 + mn };
    };
  } catch {
    return (ms: number) => {
      const d = new Date(ms);
      return { pineDay: d.getUTCDay() + 1, curMin: d.getUTCHours() * 60 + d.getUTCMinutes() };
    };
  }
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

export function parsePineHeader(code: string): {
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
} {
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
        if (isTop && s.kind === 'assign' && s.expr.kind === 'call') {
          const def = extractInputDef(s.target, s.expr, evalLiteral);
          if (def) inputs.push(def);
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
        }
      }
    };

    scanStmts(stmts, true);
  } catch {
    // Return best-effort defaults
  }

  return {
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
  if (n === 'input.string') {
    const opts = evalLiteral(call.namedArgs.options);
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
  for (let i = p - 1; i < n; i++) {
    let hi = -Infinity;
    let found = false;
    for (let j = i - p + 1; j <= i; j++) {
      if (Number.isFinite(src[j])) {
        if (src[j] > hi) hi = src[j];
        found = true;
      }
    }
    if (found) out[i] = hi;
  }
  return out;
}

function lowestValues(src: number[], len: number): number[] {
  const n = src.length;
  const p = Math.max(1, Math.floor(len));
  const out = new Array<number>(n).fill(NaN);
  for (let i = p - 1; i < n; i++) {
    let lo = Infinity;
    let found = false;
    for (let j = i - p + 1; j <= i; j++) {
      if (Number.isFinite(src[j])) {
        if (src[j] < lo) lo = src[j];
        found = true;
      }
    }
    if (found) out[i] = lo;
  }
  return out;
}

function linregValues(src: number[], len: number, offset = 0): number[] {
  const n = src.length;
  const p = Math.max(2, Math.floor(len));
  const out = new Array<number>(n).fill(NaN);
  for (let i = p - 1; i < n; i++) {
    let sx = 0, sy = 0, sxy = 0, sx2 = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const y = src[i - p + 1 + j];
      if (!Number.isFinite(y)) { ok = false; break; }
      sx += j; sy += y; sxy += j * y; sx2 += j * j;
    }
    if (!ok) continue;
    const denom = p * sx2 - sx * sx;
    if (denom === 0) continue;
    const slope = (p * sxy - sx * sy) / denom;
    const intercept = (sy - slope * sx) / p;
    out[i] = intercept + slope * (p - 1 - offset);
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
  for (let i = p - 1; i < n; i++) {
    let pv = 0;
    let vv = 0;
    for (let j = i - p + 1; j <= i; j++) {
      if (Number.isFinite(src[j]) && Number.isFinite(vol[j])) {
        pv += src[j] * vol[j];
        vv += vol[j];
      }
    }
    if (vv > 0) out[i] = pv / vv;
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
// Execution Engine
// ============================================================

export function executePineScript(
  code: string,
  candles: Candle[],
  inputOverrides?: Record<string, number | boolean | string>,
  strategyOverrides?: StrategyBacktestOptions,
  context?: PineExecutionContext
): PineExecutionResult {
  const inputs: PineInputDef[] = [];
  const plots: PinePlotOutput[] = [];
  const hlines: PineHlineOutput[] = [];
  const markers: PineMarkerOutput[] = [];
  const shapes: PineShapeSeriesOutput[] = [];
  const tradeMarkers: PineTradeMarker[] = [];
  const strategyEvents: PineStrategyEvent[] = [];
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
    precision,
  });

  try {
    const lines = buildLogicalLines(code);
    if (lines.length === 0) {
      return emptyErr('Script is empty');
    }
    const { stmts } = parseStatements(lines, 0, 0);
    let curCandles = candles;
    let curN = curCandles.length;
    const N = curN;

    let opens = curCandles.map((c) => c.open);
    let highs = curCandles.map((c) => c.high);
    let lows = curCandles.map((c) => c.low);
    let closes = curCandles.map((c) => c.close);
    let volumes = curCandles.map((c) => c.volume);
    let times = curCandles.map((c) => c.time);
    let timesMs = curCandles.map((c) => (c.time < 1e12 ? c.time * 1000 : c.time));
    let barIndices = curCandles.map((_, i) => i);
    let hl2 = curCandles.map((c) => (c.high + c.low) / 2);
    let hlc3 = curCandles.map((c) => (c.high + c.low + c.close) / 3);
    let ohlc4 = curCandles.map((c) => (c.open + c.high + c.low + c.close) / 4);
    let hlcc4 = curCandles.map((c) => (c.high + c.low + 2 * c.close) / 4);
    const sourceInputVars = new Map<string, string>();

    const tfInfo = parseIntervalInfo(context?.interval, candles);
    const symInfo = parseSyminfo(context?.symbol, candles);

    const env: Record<string, Val> = {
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
      'barstate.isfirst': candles.map((_, i) => i === 0),
      'barstate.islast': candles.map((_, i) => i === N - 1),
      'barstate.ishistory': candles.map((_, i) => i < N - 1),
      'barstate.isrealtime': candles.map((_, i) => i === N - 1),
      'barstate.isconfirmed': candles.map(() => true),
      'barstate.isnew': candles.map(() => true),
      'barstate.islastconfirmedhistory': candles.map((_, i) => i === N - 1),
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
    };

    const importedLibs: Record<string, string> = {};
    const userFuncs: Record<string, { params: string[]; body: Stmt[] }> = {};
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
    let stratCurrency = strategyOverrides?.currency || 'USDT';
    let stratEquity = stratInitialCapital;
    const barEquityArr = new Array<number>(N).fill(stratInitialCapital);
    let stratPos: (RawOpenPosition & { id: string }) | null = null;
    const stratPosSizeArr = new Array<number>(N).fill(0);
    const stratPosAvgPriceArr = new Array<number>(N).fill(NaN);
    let inStrategyBarLoop = false;
    let stratPendingExit: {
      fromEntry?: string;
      stop?: number;
      limit?: number;
      comment: string;
      placedBar: number;
    } | null = null;
    const stratSeenMarkers = new Set<string>();

    const openStratPos = (i: number, dir: 1 | -1, id: string, entryPrice: number) => {
      if (strategyOverrides?.fromTime !== undefined && times[i] < strategyOverrides.fromTime) return;
      if (strategyOverrides?.toTime !== undefined && times[i] > strategyOverrides.toTime) return;
      if (!Number.isFinite(entryPrice) || entryPrice <= 0) return;
      let qty = 0;
      if (stratDefaultQtyType === 'percent_of_equity') {
        qty = stratEquity > 0 ? (stratEquity * (stratDefaultQtyValue / 100)) / entryPrice : 0;
      } else if (stratDefaultQtyType === 'cash') {
        qty = stratDefaultQtyValue / entryPrice;
      } else {
        qty = stratDefaultQtyValue;
      }
      if (!Number.isFinite(qty) || qty <= 0) return;
      const entryCommission = entryPrice * qty * (stratCommissionPct / 100);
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
      const exitCommission = exitPrice * stratPos.qty * (stratCommissionPct / 100);
      const totalCommission = stratPos.entryCommission + exitCommission;
      const netPnl = grossPnl - totalCommission;
      stratEquity += netPnl;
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
      if (name === 'strategy.position_size') {
        if (barIdx !== null) {
          return inStrategyBarLoop ? (stratPos ? stratPos.dir * stratPos.qty : 0) : (stratPosSizeArr[barIdx] ?? 0);
        }
        return stratPosSizeArr;
      }
      if (name === 'strategy.position_avg_price') {
        if (barIdx !== null) {
          return inStrategyBarLoop ? (stratPos ? stratPos.entryPrice : NaN) : (stratPosAvgPriceArr[barIdx] ?? NaN);
        }
        return stratPosAvgPriceArr;
      }
      if (name in env) {
        const v = env[name];
        if (barIdx !== null && isArraySeries(v)) return v[barIdx] ?? null;
        return v;
      }
      if (name.startsWith('color.')) {
        return NAMED_COLORS[name.slice(6)] ?? '#2962FF';
      }
      if (name in PLOT_STYLE_MAP) return name;
      if (name in HLINE_STYLE_MAP) return name;
      if (name in SHAPE_MAP) return name;
      if (name in LOCATION_MAP) return name;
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
        name.startsWith('line.style_') ||
        name.startsWith('label.style_')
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

    const evalCall = (
      call: Extract<Expr, { kind: 'call' }>,
      barIdx: number | null,
      assignTarget?: string
    ): Val => {
      const name = call.name;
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
          if (call.namedArgs.commission_value !== undefined && strategyOverrides?.commissionPct === undefined) {
            const cv = toNum(ev(call.namedArgs.commission_value));
            if (Number.isFinite(cv) && cv >= 0) stratCommissionPct = cv;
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
        const key = assignTarget || `input_${inputs.length + 1}`;
        const evalLit = (e: Expr | undefined): Val => {
          if (!e) return null;
          if (e.kind === 'num' || e.kind === 'str' || e.kind === 'bool' || e.kind === 'color') return e.val;
          if (e.kind === 'unary' && e.op === '-') {
            const x = evalLit(e.arg);
            return typeof x === 'number' ? -x : null;
          }
          if (e.kind === 'ident') {
            if (e.name in env && typeof env[e.name] === 'string') return env[e.name];
            if (e.name.startsWith('color.')) return NAMED_COLORS[e.name.slice(6)] ?? '#2962FF';
            return e.name;
          }
          if (e.kind === 'array') return e.items.map(evalLit);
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
              const dotMatch = fmt.match(/\.(#+|0+)/);
              if (dotMatch) {
                const dec = dotMatch[1].length;
                const s = v.toFixed(dec);
                return dotMatch[1].startsWith('#') ? s.replace(/\.?0+$/, '') : s;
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
            return isArraySeries(rv) ? rv[rv.length - 1] : rv;
          });
          return tpl.replace(/\{(\d+)(?:,[^}]*)?\}/g, (_, idxStr) => {
            const idx = parseInt(idxStr, 10);
            return idx < rest.length ? fmtSingle(rest[idx]) : '';
          });
        }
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
      const TA_ALIASES = new Set([
        'sma', 'ema', 'rma', 'wma', 'hma', 'vwma', 'alma', 'rsi', 'macd', 'bb', 'kc',
        'supertrend', 'atr', 'tr', 'stoch', 'cci', 'mfi', 'roc', 'mom', 'obv', 'vwap',
        'cum', 'dmi', 'highest', 'lowest', 'stdev', 'change', 'crossover', 'crossunder',
        'cross', 'pivothigh', 'pivotlow', 'valuewhen', 'barssince', 'rising', 'falling', 'linreg',
      ]);
      const fn = name.startsWith('ta.') ? name.slice(3) : TA_ALIASES.has(name) ? name : null;

      if (fn) {
        if (fn === 'sma') return wrapSeries(smaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'ema') return wrapSeries(emaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'rma') return wrapSeries(rmaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'wma') return wrapSeries(wmaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'hma') return wrapSeries(hmaValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'vwma') return wrapSeries(vwmaValues(numArrArg(0, 'source'), volumes, intArg(1, 'length', 20)));
        if (fn === 'alma') return wrapSeries(almaValues(numArrArg(0, 'source'), intArg(1, 'length', 9), floatArg(2, 'offset', 0.85), floatArg(3, 'sigma', 6)));
        if (fn === 'linreg') return wrapSeries(linregValues(numArrArg(0, 'source'), intArg(1, 'length', 14), floatArg(2, 'offset', 0)));
        if (fn === 'rsi') return wrapSeries(rsiValues(numArrArg(0, 'source'), intArg(1, 'length', 14)));
        if (fn === 'stdev') return wrapSeries(stdevValues(numArrArg(0, 'source'), intArg(1, 'length', 20)));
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
        if (fn === 'tr') return wrapSeries(trValues(curCandles));
        if (fn === 'atr') return wrapSeries(atrValues(curCandles, intArg(0, 'length', 14)));
        if (fn === 'cci') return wrapSeries(cciValues(numArrArg(0, 'source', hlc3), intArg(1, 'length', 20)));
        if (fn === 'roc') {
          const s = numArrArg(0, 'source');
          const len = intArg(1, 'length', 9);
          return wrapSeries(s.map((v, i) => (i >= len && Number.isFinite(s[i - len]) && s[i - len] !== 0 ? ((v - s[i - len]) / s[i - len]) * 100 : NaN)));
        }
        if (fn === 'mom') {
          const s = numArrArg(0, 'source');
          const len = intArg(1, 'length', 10);
          return wrapSeries(s.map((v, i) => (i >= len ? v - s[i - len] : NaN)));
        }
        if (fn === 'change') {
          const s = numArrArg(0, 'source');
          const len = intArg(1, 'length', 1);
          return wrapSeries(s.map((v, i) => (i >= len ? v - s[i - len] : NaN)));
        }
        if (fn === 'cum') {
          const s = numArrArg(0, 'source');
          let sum = 0;
          return wrapSeries(s.map((v) => { if (Number.isFinite(v)) sum += v; return sum; }));
        }
        if (fn === 'obv') {
          let obv = 0;
          const out = closes.map((c, i) => {
            if (i > 0) {
              if (c > closes[i - 1]) obv += volumes[i];
              else if (c < closes[i - 1]) obv -= volumes[i];
            }
            return obv;
          });
          return wrapSeries(out);
        }
        if (fn === 'vwap') {
          let curDay = -1, tpv = 0, cv = 0;
          const out = curCandles.map((c) => {
            const d = Math.floor(c.time / 86400);
            if (d !== curDay) { curDay = d; tpv = 0; cv = 0; }
            tpv += ((c.high + c.low + c.close) / 3) * c.volume;
            cv += c.volume;
            return cv > 0 ? tpv / cv : NaN;
          });
          return wrapSeries(out);
        }
        if (fn === 'mfi') {
          const s = numArrArg(0, 'series', hlc3);
          const len = intArg(1, 'length', 14);
          const pos = new Array<number>(curN).fill(0);
          const neg = new Array<number>(curN).fill(0);
          for (let i = 1; i < curN; i++) {
            const mf = s[i] * volumes[i];
            if (s[i] > s[i - 1]) pos[i] = mf;
            else if (s[i] < s[i - 1]) neg[i] = mf;
          }
          const out = new Array<number>(curN).fill(NaN);
          for (let i = len; i < curN; i++) {
            let sp = 0, sn = 0;
            for (let j = i - len + 1; j <= i; j++) { sp += pos[j]; sn += neg[j]; }
            out[i] = sn === 0 ? 100 : 100 - 100 / (1 + sp / sn);
          }
          return wrapSeries(out);
        }
        if (fn === 'stoch') {
          const s = numArrArg(0, 'source', closes);
          const h = numArrArg(1, 'high', highs);
          const l = numArrArg(2, 'low', lows);
          const len = intArg(3, 'length', 14);
          const out = new Array<number>(curN).fill(NaN);
          for (let i = len - 1; i < curN; i++) {
            let hi = -Infinity, lo = Infinity;
            for (let j = i - len + 1; j <= i; j++) {
              if (h[j] > hi) hi = h[j];
              if (l[j] < lo) lo = l[j];
            }
            out[i] = hi > lo ? ((s[i] - lo) / (hi - lo)) * 100 : 50;
          }
          return wrapSeries(out);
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
          const s = numArrArg(0);
          const len = intArg(1, 'length', 1);
          return wrapBoolSeries(s.map((_, i) => {
            if (i < len) return false;
            for (let j = i - len + 1; j <= i; j++) if (!(s[j] > s[j - 1])) return false;
            return true;
          }));
        }
        if (fn === 'falling') {
          const s = numArrArg(0);
          const len = intArg(1, 'length', 1);
          return wrapBoolSeries(s.map((_, i) => {
            if (i < len) return false;
            for (let j = i - len + 1; j <= i; j++) if (!(s[j] < s[j - 1])) return false;
            return true;
          }));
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
        // Tuple-returning ta.* functions
        if (fn === 'macd') {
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
        }
        if (fn === 'bb') {
          const s = numArrArg(0, 'series');
          const len = intArg(1, 'length', 20);
          const mult = floatArg(2, 'mult', 2);
          const basis = smaValues(s, len);
          const dev = stdevValues(s, len);
          const upper = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(dev[i]) ? m + mult * dev[i] : NaN));
          const lower = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(dev[i]) ? m - mult * dev[i] : NaN));
          return [basis, upper, lower];
        }
        if (fn === 'kc') {
          const s = numArrArg(0, 'series');
          const len = intArg(1, 'length', 20);
          const mult = floatArg(2, 'mult', 1.5);
          const basis = emaValues(s, len);
          const r = atrValues(curCandles, len);
          const upper = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(r[i]) ? m + mult * r[i] : NaN));
          const lower = basis.map((m, i) => (Number.isFinite(m) && Number.isFinite(r[i]) ? m - mult * r[i] : NaN));
          return [basis, upper, lower];
        }
        if (fn === 'supertrend') {
          const factor = floatArg(0, 'factor', 3);
          const atrPeriod = intArg(1, 'atrPeriod', 10);
          return supertrendArrays(curCandles, factor, atrPeriod);
        }
        if (fn === 'dmi') {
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
        }
      }

      // math.* functions
      const MATH_ALIASES = new Set(['abs', 'max', 'min', 'avg', 'sqrt', 'pow', 'log', 'round', 'floor', 'ceil', 'sign', 'sum']);
      const mfn = name.startsWith('math.') ? name.slice(5) : MATH_ALIASES.has(name) ? name : null;
      if (mfn) {
        if (mfn === 'sum') {
          const s = numArrArg(0);
          const len = intArg(1, undefined, 10);
          const out = new Array<number>(curN).fill(NaN);
          for (let i = len - 1; i < curN; i++) {
            let acc = 0;
            for (let j = i - len + 1; j <= i; j++) acc += Number.isFinite(s[j]) ? s[j] : 0;
            out[i] = acc;
          }
          return wrapSeries(out);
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
          return barIndices.map((_, i) => applyMath(arrs.map((a) => a[i])));
        }
        return applyMath(evalVals.map((v) => toNum(v)));
      }

      // User-defined function (supports single-line & multi-line bodies)
      if (name in userFuncs) {
        const uf = userFuncs[name];
        const argVals = uf.params.map((pn, k) => {
          const argExpr = pn in call.namedArgs ? call.namedArgs[pn] : call.posArgs[k];
          return argExpr ? evalExpr(argExpr, barIdx) : null;
        });
        const saved: Record<string, { had: boolean; val: Val }> = {};
        const localNames = new Set<string>(uf.params);
        collectAssignedNames(uf.body, localNames);
        localNames.forEach((ln) => {
          saved[ln] = { had: ln in env, val: env[ln] };
        });
        for (let k = 0; k < uf.params.length; k++) {
          env[uf.params[k]] = argVals[k];
        }
        try {
          return evalStmtList(uf.body, barIdx);
        } finally {
          localNames.forEach((ln) => {
            if (saved[ln].had) env[ln] = saved[ln].val;
            else delete env[ln];
          });
        }
      }

      // Helper: detect transparent / na colors
      const isTransparentColor = (c: Val): boolean => {
        if (c === null || c === undefined || c === 'na' || c === '') return true;
        if (typeof c === 'string') {
          const rgba = c.match(/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i);
          if (rgba && Number(rgba[1]) <= 0.001) return true;
        }
        return false;
      };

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
        const dispRaw = dispExpr ? evalExpr(dispExpr, null) : 'display.all';
        if (dispRaw === 'display.none') return handleId;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => d === 'display.none')) return handleId;

        const cExpr = call.namedArgs.color ?? call.posArgs[2];
        const cRaw = cExpr ? evalExpr(cExpr, null) : '#2962FF';
        if (cExpr && !isArraySeries(cRaw) && isTransparentColor(cRaw)) return handleId;

        const tVal = call.namedArgs.title ?? call.posArgs[1];
        const titleStr = typeof (tVal ? evalExpr(tVal, null) : undefined) === 'string'
          ? String(evalExpr(tVal!, null))
          : `Plot ${plots.length + 1}`;
        const cArr = isArraySeries(cRaw) ? cRaw : new Array<Val>(N).fill(cRaw);
        const dispArr = isArraySeries(dispRaw) ? dispRaw : new Array<Val>(N).fill(dispRaw);
        const lwExpr = call.namedArgs.linewidth ?? call.posArgs[3];
        const lwRaw = lwExpr ? evalExpr(lwExpr, null) : 1;
        const lw = Math.max(1, Math.min(4, Math.round(toNum(isArraySeries(lwRaw) ? lwRaw[lwRaw.length - 1] : lwRaw) || 1)));
        const stExpr = call.namedArgs.style ?? call.posArgs[4];
        const stRaw = stExpr ? String(evalExpr(stExpr, null) ?? '') : '';
        const style: PinePlotOutput['style'] = PLOT_STYLE_MAP[stRaw] ?? 'line';

        const data: PinePlotOutput['data'] = [];
        let lastColor = '#2962FF';
        let firstValidColor: string | null = null;
        for (const c of cArr) {
          if (!isTransparentColor(c)) {
            firstValidColor = String(c);
            break;
          }
        }
        for (let i = 0; i < N; i++) {
          const tIdx = i + off;
          if (tIdx < 0 || tIdx >= N) continue;
          if (dispArr[i] === 'display.none') continue;
          if (!Number.isFinite(vals[i])) continue;
          const barColor = cArr[i];
          if (isTransparentColor(barColor)) continue;
          const colorStr = String(barColor);
          lastColor = colorStr;
          data.push({ time: times[tIdx], value: vals[i], color: colorStr });
        }
        const defaultPlotColor = data.length > 0 ? lastColor : (firstValidColor ?? '#2962FF');
        plots.push({
          title: titleStr,
          style,
          color: defaultPlotColor,
          lineWidth: lw,
          lineBreak: stRaw === 'plot.style_linebr' || stRaw === 'plot.style_steplinebr' ? true : undefined,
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
        const dispRaw = dispExpr ? evalExpr(dispExpr, null) : 'display.all';
        if (dispRaw === 'display.none') return null;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => d === 'display.none')) return null;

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
        const dispRaw = dispExpr ? evalExpr(dispExpr, null) : 'display.all';
        if (dispRaw === 'display.none') return null;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => d === 'display.none')) return null;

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
        const commentRaw = call.namedArgs.comment !== undefined ? ev(call.namedArgs.comment) : undefined;
        const commentStr = typeof commentRaw === 'string' && commentRaw ? commentRaw : id;
        const whenExpr = call.namedArgs.when;
        const runAt = (i: number) => {
          if (whenExpr && !toBool(evalExpr(whenExpr, i))) return;
          const mKey = `${times[i]}:${dir}`;
          if (!stratPos || stratPos.dir !== dir) {
            if (stratPos) {
              const prevDir = stratPos.dir;
              const prevQty = stratPos.qty;
              const prevId = stratPos.id;
              closeStratPos(i, closes[i], commentStr);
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
                eventKey: `${times[i]}:${strategyEvents.length}:${prevDir === 1 ? 'close_long' : 'close_short'}:${prevId}`,
                kind: prevDir === 1 ? 'close_long' : 'close_short',
                action: prevDir === 1 ? 'sell' : 'buy',
                id: prevId,
                comment: 'Close position order',
                price: closes[i],
                qty: prevQty,
                marketPosition: 'flat',
                marketPositionSize: 0,
              });
            }
            openStratPos(i, dir, id, closes[i]);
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
                eventKey: `${times[i]}:${strategyEvents.length}:${dir === 1 ? 'entry_long' : 'entry_short'}:${id}`,
                kind: dir === 1 ? 'entry_long' : 'entry_short',
                action: dir === 1 ? 'buy' : 'sell',
                id,
                comment: commentStr,
                price: closes[i],
                qty: curPos.qty,
                marketPosition: dir === 1 ? 'long' : 'short',
                marketPositionSize: dir * curPos.qty,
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
          if (whenExpr && !toBool(evalExpr(whenExpr, i))) return;
          if (stratPos && (isCloseAll || !idFilter || stratPos.id === idFilter)) {
            const closeDir = stratPos.dir;
            const closedQty = stratPos.qty;
            const closedId = stratPos.id;
            closeStratPos(i, closes[i], commentStr);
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
              eventKey: `${times[i]}:${strategyEvents.length}:${closeDir === 1 ? 'close_long' : 'close_short'}:${closedId}:${commentStr}`,
              kind: closeDir === 1 ? 'close_long' : 'close_short',
              action: closeDir === 1 ? 'sell' : 'buy',
              id: closedId,
              comment: commentStr,
              price: closes[i],
              qty: closedQty,
              marketPosition: 'flat',
              marketPositionSize: 0,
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
        if (barIdx !== null && (Number.isFinite(stopVal) || Number.isFinite(limitVal))) {
          stratPendingExit = {
            fromEntry,
            stop: Number.isFinite(stopVal) ? stopVal : undefined,
            limit: Number.isFinite(limitVal) ? limitVal : undefined,
            comment: commentStr,
            placedBar: barIdx,
          };
        }
        return null;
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
        if (tbl) tbl.cells.clear();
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
        const namedKeyMap: Record<string, string> = {
          'table.cell_set_text': 'text',
          'table.cell_set_bgcolor': 'bgcolor',
          'table.cell_set_text_color': 'text_color',
          'table.cell_set_text_size': 'text_size',
          'table.cell_set_text_halign': 'text_halign',
        };
        const valExpr = call.namedArgs[namedKeyMap[name]] ?? call.posArgs[3];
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
        const dispRaw = dispExpr ? evalExpr(dispExpr, barIdx) : 'display.all';
        if (dispRaw === 'display.none') return null;
        if (isArraySeries(dispRaw) && dispRaw.every((d) => d === 'display.none')) return null;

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
            if (dispArr && dispArr[i] === 'display.none') continue;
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
          let htfCandles = reqInterval ? context?.mtfCandles?.[reqInterval] : undefined;
          if ((!htfCandles || htfCandles.length === 0) && reqSec > tfInfo.seconds) {
            htfCandles = resampleCandlesToTimeframe(curCandles, reqSec);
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
              for (const k of envKeys) savedEnv[k] = { had: k in env, val: env[k] };

              curCandles = target;
              curN = target.length;
              opens = target.map((c) => c.open);
              highs = target.map((c) => c.high);
              lows = target.map((c) => c.low);
              closes = target.map((c) => c.close);
              volumes = target.map((c) => c.volume);
              times = target.map((c) => c.time);
              timesMs = target.map((c) => (c.time < 1e12 ? c.time * 1000 : c.time));
              barIndices = target.map((_, i) => i);
              hl2 = target.map((c) => (c.high + c.low) / 2);
              hlc3 = target.map((c) => (c.high + c.low + c.close) / 3);
              ohlc4 = target.map((c) => (c.open + c.high + c.low + c.close) / 4);
              hlcc4 = target.map((c) => (c.high + c.low + 2 * c.close) / 4);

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
                  else delete env[k];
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
                return alignedTuple.map((el) => (isArraySeries(el) ? (el[barIdx] ?? null) : el));
              }
              return alignedTuple;
            }
            const aligned = alignSeries(rawRes);
            if (barIdx !== null) {
              return isArraySeries(aligned) ? (aligned[barIdx] ?? null) : aligned;
            }
            return aligned;
          }
        }

        return evalExpr(exprArg, barIdx);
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
        if (prefix in env) {
          const targetObj = env[prefix];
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
                const i = Math.round(toNum(arg(0, 'index')));
                return i >= 0 && i < items.length ? items[i] : null;
              }
              if (method === 'set') {
                const i = Math.round(toNum(arg(0, 'index')));
                const v = arg(1, 'value');
                if (i >= 0 && i < items.length) items[i] = v;
                return null;
              }
              if (method === 'push') {
                items.push(arg(0, 'value'));
                return null;
              }
              if (method === 'pop') return items.pop() ?? null;
              if (method === 'shift') return items.shift() ?? null;
              if (method === 'clear') {
                items.length = 0;
                return null;
              }
            }
          }
        }
      }

      // array.* namespace helpers
      if (name.startsWith('array.')) {
        const afn = name.slice(6);
        if (afn === 'new_float' || afn === 'new_int' || afn === 'new_bool' || afn === 'new_string' || afn === 'new') {
          const sz = Math.max(0, Math.round(toNum(arg(0, 'size') ?? 0) || 0));
          const init = arg(1, 'initial_value');
          const fillVal = init === undefined ? (afn === 'new_bool' ? false : afn === 'new_string' ? '' : null) : init;
          return { __pineType: 'array', items: new Array<Val>(sz).fill(fillVal) };
        }
        const arrVal = arg(0, 'id');
        if (isPineObj(arrVal)) {
          if (arrVal.__pineType === 'rollingTimeWindow' || arrVal.__pineType === 'rollingBarsWindow') {
            return evalRollingMethod(arrVal, afn, barIdx);
          }
          if (arrVal.__pineType === 'array') {
            const items = arrVal.items;
            const numItems = () => items.map((x) => toNum(x)).filter((n) => Number.isFinite(n));
            if (afn === 'sum' || afn === 'avg' || afn === 'max' || afn === 'min' || afn === 'stdev' || afn === 'median') {
              return calcStats(numItems(), afn);
            }
            if (afn === 'size') return items.length;
            if (afn === 'first') return items.length > 0 ? items[0] : null;
            if (afn === 'last') return items.length > 0 ? items[items.length - 1] : null;
            if (afn === 'get') {
              const i = Math.round(toNum(arg(1, 'index')));
              return i >= 0 && i < items.length ? items[i] : null;
            }
            if (afn === 'set') {
              const i = Math.round(toNum(arg(1, 'index')));
              const v = arg(2, 'value');
              if (i >= 0 && i < items.length) items[i] = v;
              return null;
            }
            if (afn === 'push') {
              items.push(arg(1, 'value'));
              return null;
            }
            if (afn === 'pop') return items.pop() ?? null;
            if (afn === 'shift') return items.shift() ?? null;
            if (afn === 'clear') {
              items.length = 0;
              return null;
            }
          }
        }
      }

      // Gracefully ignore unsupported visual functions
      if (
        ['barcolor', 'hline', 'max_bars_back', 'label.new', 'line.new'].includes(name) ||
        name.startsWith('table.') ||
        name.startsWith('box.') ||
        name.startsWith('label.') ||
        name.startsWith('line.')
      ) {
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
          const a = evalExpr(e.arg, barIdx);
          if (barIdx === null && isArraySeries(a)) {
            return a.map((x) => (e.op === 'not' ? !toBool(x) : e.op === '-' ? -toNum(x) : toNum(x)));
          }
          return e.op === 'not' ? !toBool(a) : e.op === '-' ? -toNum(a) : toNum(a);
        }
        case 'binary': {
          const l = evalExpr(e.left, barIdx);
          const r = evalExpr(e.right, barIdx);
          if (barIdx === null && (isArraySeries(l) || isArraySeries(r))) {
            const out = new Array<Val>(curN);
            for (let i = 0; i < curN; i++) {
              out[i] = evalBinaryScalar(e.op, getAt(l, i), getAt(r, i));
            }
            return out;
          }
          return evalBinaryScalar(e.op, l, r);
        }
        case 'ternary': {
          if (barIdx !== null) {
            return toBool(evalExpr(e.cond, barIdx))
              ? evalExpr(e.thenE, barIdx)
              : evalExpr(e.elseE, barIdx);
          }
          const c = evalExpr(e.cond, null);
          const t = evalExpr(e.thenE, null);
          const f = evalExpr(e.elseE, null);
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
            if (e.target.kind === 'ident' && e.target.name in env) {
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
      }
    };

    const exprHasStrategyOps = (e: Expr): boolean => {
      switch (e.kind) {
        case 'ident':
          return e.name === 'strategy.position_size' || e.name === 'strategy.position_avg_price';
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
        }
      }
      return false;
    };

    const isStatefulStmt = (s: Stmt): boolean => {
      if (s.kind === 'if') return true;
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
        default:
          return false;
      }
    };

    const stmtReadsAny = (s: Stmt, names: Set<string>): boolean => {
      if (names.size === 0) return false;
      if (s.kind === 'assign' || s.kind === 'tupleAssign' || s.kind === 'expr') {
        return exprReadsAny(s.expr, names);
      }
      if (s.kind === 'if' || s.kind === 'switch' || s.kind === 'assignBlock') return true;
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
          userFuncs[s.name] = { params: s.params, body: s.body };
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

    const execStmtBar = (s: Stmt, i: number) => {
      if (s.kind === 'funcDef' || s.kind === 'import') return;
      if (s.kind === 'assign') {
        if (!isArraySeries(env[s.target])) env[s.target] = new Array<Val>(N).fill(null);
        const arr = env[s.target] as Val[];
        if (s.isVar) {
          if (i === 0) arr[i] = evalExpr(s.expr, i, s.target);
          else arr[i] = arr[i - 1];
        } else {
          arr[i] = evalExpr(s.expr, i, s.target);
        }
      } else if (s.kind === 'assignBlock') {
        if (!isArraySeries(env[s.target])) env[s.target] = new Array<Val>(N).fill(null);
        const arr = env[s.target] as Val[];
        if (s.isVar && i > 0) arr[i] = arr[i - 1];
        else arr[i] = evalStmtList([s.block], i);
      } else if (s.kind === 'tupleAssign') {
        const res = evalExpr(s.expr, i);
        if (Array.isArray(res)) {
          s.targets.forEach((t, idx) => {
            if (!isArraySeries(env[t])) env[t] = new Array<Val>(N).fill(null);
            const val = res[idx];
            (env[t] as Val[])[i] = isArraySeries(val) ? val[i] : val;
          });
        }
      } else if (s.kind === 'if') {
        for (const br of s.branches) {
          if (br.cond === null || toBool(evalExpr(br.cond, i))) {
            for (const inner of br.body) execStmtBar(inner, i);
            break;
          }
        }
      } else if (s.kind === 'switch') {
        evalStmtList([s], i);
      } else if (s.kind === 'expr') {
        evalExpr(s.expr, i);
      }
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
          userFuncs[s.name] = { params: s.params, body: s.body };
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

        if (isStatefulStmt(s)) {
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
            const isSt = isStatefulStmt(cur);
            const readsActive = stmtReadsAny(cur, activeNames);
            if (!isSt && !readsActive) break;
            if (!isSt && readsActive) {
              const target = cur.kind === 'assign' ? cur.target : null;
              let neededInLoop = false;
              for (let k = idx + 1; k < list.length; k++) {
                const fut = list[k];
                if (fut.kind === 'expr' && fut.expr.kind === 'call' && fut.expr.name === 'plot') break;
                if (isStatefulStmt(fut) && target && stmtReadsAny(fut, new Set([target]))) {
                  neededInLoop = true;
                  break;
                }
              }
              if (!neededInLoop) break;
            }
            block.push(cur);
            if (cur.kind === 'assign' && (cur.isVar || cur.isReassign || mutatedNames.has(cur.target))) {
              activeNames.add(cur.target);
            } else if (cur.kind === 'assign' && readsActive) {
              activeNames.add(cur.target);
            }
            idx++;
          }
          const names = new Set<string>();
          collectAssignedNames(block, names);
          names.forEach((nm) => {
            if (!isArraySeries(env[nm])) {
              const initVal = nm in env ? env[nm] : null;
              env[nm] = new Array<Val>(N).fill(initVal);
            }
          });
          const hasStrat = stmtHasStrategyOps(block);
          if (hasStrat) inStrategyBarLoop = true;
          try {
            for (let i = 0; i < N; i++) {
              if (hasStrat && stratPos) {
                if (highs[i] > stratPos.maxHigh) stratPos.maxHigh = highs[i];
                if (lows[i] < stratPos.minLow) stratPos.minLow = lows[i];
              }
              if (hasStrat && stratPos && stratPendingExit && stratPendingExit.placedBar < i) {
                const pe = stratPendingExit;
                if (!pe.fromEntry || pe.fromEntry === stratPos.id) {
                  let exitPrice: number | null = null;
                  if (stratPos.dir === 1) {
                    if (pe.stop !== undefined && lows[i] <= pe.stop) exitPrice = pe.stop;
                    else if (pe.limit !== undefined && highs[i] >= pe.limit) exitPrice = pe.limit;
                  } else {
                    if (pe.stop !== undefined && highs[i] >= pe.stop) exitPrice = pe.stop;
                    else if (pe.limit !== undefined && lows[i] <= pe.limit) exitPrice = pe.limit;
                  }
                  if (exitPrice !== null) {
                    const closeDir = stratPos.dir;
                    const closedQty = stratPos.qty;
                    const closedId = stratPos.id;
                    closeStratPos(i, exitPrice, pe.comment);
                    tradeMarkers.push({
                      time: times[i],
                      price: exitPrice,
                      kind: closeDir === 1 ? 'close_long' : 'close_short',
                      text: pe.comment,
                      qty: closedQty,
                    });
                    strategyEvents.push({
                      time: times[i],
                      barIndex: i,
                      eventKey: `${times[i]}:${strategyEvents.length}:${closeDir === 1 ? 'close_long' : 'close_short'}:${closedId}:${pe.comment}`,
                      kind: closeDir === 1 ? 'close_long' : 'close_short',
                      action: closeDir === 1 ? 'sell' : 'buy',
                      id: closedId,
                      comment: pe.comment,
                      price: exitPrice,
                      qty: closedQty,
                      marketPosition: 'flat',
                      marketPositionSize: 0,
                    });
                    markers.push({
                      time: times[i],
                      position: closeDir === 1 ? 'aboveBar' : 'belowBar',
                      shape: closeDir === 1 ? 'arrowDown' : 'arrowUp',
                      color: '#B535F6',
                      text: pe.comment,
                    });
                  }
                }
              }
              for (const bs of block) execStmtBar(bs, i);
              if (hasStrat) {
                stratPosSizeArr[i] = stratPos ? stratPos.dir * stratPos.qty : 0;
                stratPosAvgPriceArr[i] = stratPos ? stratPos.entryPrice : NaN;
                const unrealized = stratPos
                  ? (closes[i] - stratPos.entryPrice) * stratPos.qty * stratPos.dir - stratPos.entryCommission
                  : 0;
                barEquityArr[i] = stratEquity + unrealized;
              }
            }
          } finally {
            if (hasStrat) inStrategyBarLoop = false;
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

    execTopLevel(stmts);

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
      isStrategy && N > 0
        ? buildStrategyReport(stratRawTrades, stratPos, candles, barEquityArr, {
            initialCapital: stratInitialCapital,
            commissionPct: stratCommissionPct,
            currency: stratCurrency,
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

    return {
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
      bgcolors: Array.from(bgColorMap.values()).filter((b) => b.bars.length > 0),
      tables,
      precision,
      strategySummary,
      strategyReport,
    };
  } catch (err) {
    if (err instanceof PineError) {
      return emptyErr(err.message, err.line);
    }
    return emptyErr(err instanceof Error ? err.message : 'Unknown Pine Script error');
  }
}
