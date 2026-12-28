import type { Interval } from '../types/trading';
import type { PineTableOutput } from './pineEngine';
import { formatSnapshotTimestamp } from './timezones';

export interface SnapshotIndicatorItem {
  title: string;
  inputs: string;
  values: { text: string; color: string }[];
}

export interface SnapshotSubPaneLegend {
  topCssPx: number;
  indicator: SnapshotIndicatorItem;
}

export interface SnapshotMeta {
  symbol: string;
  description: string;
  interval: Interval;
  intervalLabel: string;
  exchange: string;
  theme: 'dark' | 'light';
  author: string;
}

export interface SnapshotUploadResponse {
  ok: true;
  id: string;
  filename: string;
  url: string;
  imageUrl: string;
  fullUrl: string;
  createdAt: number;
}

export interface ChartSnapshotInput {
  chartCanvas: HTMLCanvasElement;
  cssWidth: number;
  cssHeight: number;
  theme: 'dark' | 'light';
  symbol: string;
  description?: string;
  quoteAsset?: string;
  interval: Interval;
  intervalLabel: string;
  exchange: string;
  author?: string;
  effectiveTimezone: string;
  candle?: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  } | null;
  formattedOhlc?: {
    open: string;
    high: string;
    low: string;
    close: string;
    changeText: string;
    isUp: boolean;
  } | null;
  countdown?: string;
  mainIndicators: SnapshotIndicatorItem[];
  subPaneLegends: SnapshotSubPaneLegend[];
  pineTables?: PineTableOutput[];
  rightScaleWidthCss?: number;
  bottomScaleHeightCss?: number;
}

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.stroke();
}

interface TextSegment {
  text: string;
  color: string;
  font: string;
  gapBefore?: number;
}

function measureSegments(ctx: CanvasRenderingContext2D, segments: TextSegment[]): number {
  let total = 0;
  for (const seg of segments) {
    if (seg.gapBefore) total += seg.gapBefore;
    ctx.font = seg.font;
    total += ctx.measureText(seg.text).width;
  }
  return total;
}

function drawSegmentsPill(
  ctx: CanvasRenderingContext2D,
  segments: TextSegment[],
  x: number,
  y: number,
  height: number,
  padX: number,
  bgColor: string
): number {
  if (segments.length === 0) return 0;
  const contentW = measureSegments(ctx, segments);
  const pillW = contentW + padX * 2;
  ctx.fillStyle = bgColor;
  fillRoundedRect(ctx, x, y, pillW, height, 4);

  let cursorX = x + padX;
  const midY = y + height / 2;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const seg of segments) {
    if (seg.gapBefore) cursorX += seg.gapBefore;
    ctx.font = seg.font;
    ctx.fillStyle = seg.color;
    ctx.fillText(seg.text, cursorX, midY);
    cursorX += ctx.measureText(seg.text).width;
  }
  return pillW;
}

function drawIndicatorRow(
  ctx: CanvasRenderingContext2D,
  ind: SnapshotIndicatorItem,
  x: number,
  y: number,
  maxWidth: number,
  palette: {
    textBright: string;
    textMuted: string;
    legendBg: string;
  }
) {
  const fontMain = `400 12px ${FONT_FAMILY}`;
  const segments: TextSegment[] = [{ text: ind.title, color: palette.textBright, font: fontMain }];
  if (ind.inputs) {
    segments.push({ text: ind.inputs, color: palette.textMuted, font: fontMain, gapBefore: 5 });
  }
  for (const v of ind.values) {
    if (!v.text) continue;
    segments.push({ text: v.text, color: v.color, font: fontMain, gapBefore: 7 });
  }

  // Trim trailing value segments if exceeding maxWidth
  while (segments.length > 2 && measureSegments(ctx, segments) + 12 > maxWidth) {
    segments.pop();
  }
  drawSegmentsPill(ctx, segments, x, y, 18, 5, palette.legendBg);
}

function drawPineTables(
  ctx: CanvasRenderingContext2D,
  tables: PineTableOutput[],
  chartOffsetY: number,
  chartW: number,
  chartH: number,
  rightScaleW: number,
  bottomScaleH: number
) {
  const safeRight = (rightScaleW || 56) + 12;
  const safeBottom = (bottomScaleH || 26) + 12;

  const fontSizeFor = (sz?: string): number => {
    switch (sz) {
      case 'size.tiny':
        return 9.5;
      case 'size.small':
        return 11;
      case 'size.normal':
        return 12;
      case 'size.large':
        return 14;
      case 'size.huge':
        return 16;
      default:
        return 11;
    }
  };

  for (const table of tables) {
    if (!table || table.rows <= 0 || table.columns <= 0) continue;
    const cellMap = new Map(table.cells.map((c) => [`${c.row}:${c.col}`, c]));
    const colWidths = new Array<number>(table.columns).fill(24);
    const rowHeights = new Array<number>(table.rows).fill(18);

    for (let r = 0; r < table.rows; r += 1) {
      for (let c = 0; c < table.columns; c += 1) {
        const cell = cellMap.get(`${r}:${c}`);
        const fs = fontSizeFor(cell?.textSize);
        ctx.font = `400 ${fs}px ${FONT_FAMILY}`;
        const tw = cell?.text ? ctx.measureText(cell.text).width : 0;
        colWidths[c] = Math.max(colWidths[c], Math.ceil(tw + 16));
        rowHeights[r] = Math.max(rowHeights[r], Math.ceil(fs * 1.45 + 4));
      }
    }

    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const totalH = rowHeights.reduce((a, b) => a + b, 0);
    const pos = (table.position || 'position.top_right').replace('position.', '');
    const isTop = pos.startsWith('top_');
    const isMid = pos.startsWith('middle_');
    const isLeft = pos.endsWith('_left');
    const isCenter = pos.endsWith('_center');

    let startX = 8;
    if (isCenter) startX = (chartW - totalW) / 2;
    else if (!isLeft) startX = chartW - safeRight - totalW;

    let startY = chartOffsetY + 8;
    if (isMid) startY = chartOffsetY + (chartH - totalH) / 2;
    else if (!isTop) startY = chartOffsetY + chartH - safeBottom - totalH;

    const borderCol = table.borderColor || 'rgba(120, 123, 134, 0.55)';
    const borderW =
      table.borderWidth !== undefined ? Math.max(0, Math.min(3, table.borderWidth)) : 1;
    const frameW = table.frameWidth ?? borderW;

    ctx.fillStyle = table.bgcolor || 'rgba(19, 23, 34, 0.85)';
    fillRoundedRect(ctx, startX, startY, totalW, totalH, 3);

    let cy = startY;
    for (let r = 0; r < table.rows; r += 1) {
      const rh = rowHeights[r];
      let cx = startX;
      for (let c = 0; c < table.columns; c += 1) {
        const cw = colWidths[c];
        const cell = cellMap.get(`${r}:${c}`);
        if (cell?.bgcolor) {
          ctx.fillStyle = cell.bgcolor;
          ctx.fillRect(cx, cy, cw, rh);
        }
        if (borderW > 0) {
          ctx.strokeStyle = borderCol;
          ctx.lineWidth = borderW;
          ctx.strokeRect(cx, cy, cw, rh);
        }
        if (cell?.text) {
          const fs = fontSizeFor(cell.textSize);
          ctx.font = `400 ${fs}px ${FONT_FAMILY}`;
          ctx.fillStyle = cell.textColor || '#E0E3EB';
          ctx.textBaseline = 'middle';
          if (cell.textHalign === 'text.align_center') {
            ctx.textAlign = 'center';
            ctx.fillText(cell.text, cx + cw / 2, cy + rh / 2);
          } else if (cell.textHalign === 'text.align_right') {
            ctx.textAlign = 'right';
            ctx.fillText(cell.text, cx + cw - 8, cy + rh / 2);
          } else {
            ctx.textAlign = 'left';
            ctx.fillText(cell.text, cx + 8, cy + rh / 2);
          }
        }
        cx += cw;
      }
      cy += rh;
    }

    if (frameW > 0) {
      ctx.strokeStyle = table.frameColor || borderCol;
      ctx.lineWidth = frameW;
      ctx.strokeRect(startX, startY, totalW, totalH);
    }
  }
}

export function composeTradingViewSnapshot(input: ChartSnapshotInput): HTMLCanvasElement {
  const { chartCanvas, cssWidth, theme } = input;
  const dpr =
    cssWidth > 0
      ? Math.max(1, Math.min(3, chartCanvas.width / cssWidth))
      : typeof window !== 'undefined'
      ? Math.max(1, Math.min(2, window.devicePixelRatio || 1))
      : 1;

  const topBarH = 30;
  const bottomBarH = 40;
  const chartW = chartCanvas.width / dpr;
  const chartH = chartCanvas.height / dpr;
  const totalH = topBarH + chartH + bottomBarH;

  const out = document.createElement('canvas');
  out.width = chartCanvas.width;
  out.height = Math.round(totalH * dpr);
  const ctx = out.getContext('2d');
  if (!ctx) return chartCanvas;

  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        bg: '#131722',
        border: '#2A2E39',
        textBright: '#D1D4DC',
        textSecondary: '#B2B5BE',
        textMuted: '#787B86',
        up: '#089981',
        down: '#F23645',
        legendBg: 'rgba(19, 23, 34, 0.72)',
        badgeBg: '#1E222D',
        badgeBorder: '#363A45',
        pillBg: 'rgba(42, 46, 57, 0.9)',
      }
    : {
        bg: '#FFFFFF',
        border: '#E0E3EB',
        textBright: '#131722',
        textSecondary: '#434651',
        textMuted: '#787B86',
        up: '#089981',
        down: '#F23645',
        legendBg: 'rgba(255, 255, 255, 0.82)',
        badgeBg: '#F0F3FA',
        badgeBorder: '#D1D4DC',
        pillBg: 'rgba(224, 227, 235, 0.92)',
      };

  // 1. Fill full background in device pixels
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, out.width, out.height);

  // 2. Draw raw chart canvas at exact device pixel offset (zero scaling blur)
  const chartTopPx = Math.round(topBarH * dpr);
  ctx.drawImage(chartCanvas, 0, chartTopPx, chartCanvas.width, chartCanvas.height);

  // Switch to CSS pixel space for crisp bars, legends, and logo
  ctx.save();
  ctx.scale(dpr, dpr);

  // 3. Top meta header bar
  const authorPrefix = input.author?.trim()
    ? `${input.author.trim()} created with TradeView`
    : 'Created with TradeView';
  const timestamp = formatSnapshotTimestamp(input.effectiveTimezone);
  ctx.font = `400 12px ${FONT_FAMILY}`;
  ctx.fillStyle = palette.textSecondary;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`${authorPrefix}, ${timestamp}`, 10, topBarH / 2);

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, topBarH - 0.5);
  ctx.lineTo(chartW, topBarH - 0.5);
  ctx.stroke();

  // 4. Pine tables inside chart area
  const rightScaleW = input.rightScaleWidthCss ?? 64;
  const bottomScaleH = input.bottomScaleHeightCss ?? 26;
  if (input.pineTables && input.pineTables.length > 0) {
    drawPineTables(ctx, input.pineTables, topBarH, chartW, chartH, rightScaleW, bottomScaleH);
  }

  // 5. Top-left chart legend (Symbol · Description · Interval · Exchange + OHLC)
  const legendX = 10;
  let legendY = topBarH + 8;
  const maxLegendW = Math.max(180, chartW - rightScaleW - 22);

  const fontTitle = `500 13px ${FONT_FAMILY}`;
  const fontSub = `400 12.5px ${FONT_FAMILY}`;
  const fontOhlc = `400 12px ${FONT_FAMILY}`;
  const fontOhlcLabel = `400 12px ${FONT_FAMILY}`;

  const desc = (input.description ?? '').trim();
  const sym = input.symbol.trim();
  const hasDistinctDesc =
    Boolean(desc) && desc.toUpperCase() !== sym.toUpperCase();
  const titleLabel =
    hasDistinctDesc && desc.toUpperCase().includes(sym.toUpperCase())
      ? desc
      : hasDistinctDesc
      ? `${sym} · ${desc}`
      : sym;

  const fullTitleSegs: TextSegment[] = [
    { text: titleLabel, color: palette.textBright, font: fontTitle },
    { text: '·', color: palette.textMuted, font: fontSub, gapBefore: 6 },
    { text: input.intervalLabel, color: palette.textBright, font: fontSub, gapBefore: 6 },
  ];
  if (input.exchange) {
    fullTitleSegs.push(
      { text: '·', color: palette.textMuted, font: fontSub, gapBefore: 6 },
      { text: input.exchange, color: palette.textBright, font: fontSub, gapBefore: 6 }
    );
  }

  const compactTitleSegs: TextSegment[] = [
    { text: sym, color: palette.textBright, font: fontTitle },
    { text: '·', color: palette.textMuted, font: fontSub, gapBefore: 6 },
    { text: input.intervalLabel, color: palette.textBright, font: fontSub, gapBefore: 6 },
  ];
  if (input.exchange) {
    compactTitleSegs.push(
      { text: '·', color: palette.textMuted, font: fontSub, gapBefore: 6 },
      { text: input.exchange, color: palette.textBright, font: fontSub, gapBefore: 6 }
    );
  }

  const ohlcSegs: TextSegment[] = [];
  if (input.formattedOhlc) {
    const oColor = input.formattedOhlc.isUp ? palette.up : palette.down;
    ohlcSegs.push(
      { text: 'O', color: palette.textMuted, font: fontOhlcLabel },
      { text: input.formattedOhlc.open, color: oColor, font: fontOhlc, gapBefore: 2 },
      { text: 'H', color: palette.textMuted, font: fontOhlcLabel, gapBefore: 7 },
      { text: input.formattedOhlc.high, color: oColor, font: fontOhlc, gapBefore: 2 },
      { text: 'L', color: palette.textMuted, font: fontOhlcLabel, gapBefore: 7 },
      { text: input.formattedOhlc.low, color: oColor, font: fontOhlc, gapBefore: 2 },
      { text: 'C', color: palette.textMuted, font: fontOhlcLabel, gapBefore: 7 },
      { text: input.formattedOhlc.close, color: oColor, font: fontOhlc, gapBefore: 2 },
      { text: input.formattedOhlc.changeText, color: oColor, font: fontOhlc, gapBefore: 7 }
    );
  }

  const combinedTitleSegs =
    ohlcSegs.length > 0
      ? [
          ...fullTitleSegs,
          ...ohlcSegs.map((s, idx) => (idx === 0 ? { ...s, gapBefore: 10 } : s)),
        ]
      : fullTitleSegs;

  const combinedCompactSegs =
    ohlcSegs.length > 0
      ? [
          ...compactTitleSegs,
          ...ohlcSegs.map((s, idx) => (idx === 0 ? { ...s, gapBefore: 10 } : s)),
        ]
      : compactTitleSegs;

  const countdownW = input.countdown
    ? (() => {
        ctx.font = `400 11px ${FONT_FAMILY}`;
        return ctx.measureText(input.countdown).width + 10;
      })()
    : 0;

  if (measureSegments(ctx, combinedTitleSegs) + 12 + countdownW + 6 <= maxLegendW) {
    const usedW = drawSegmentsPill(
      ctx,
      combinedTitleSegs,
      legendX,
      legendY,
      22,
      6,
      palette.legendBg
    );
    if (input.countdown) {
      drawSegmentsPill(
        ctx,
        [{ text: input.countdown, color: palette.textBright, font: `400 11px ${FONT_FAMILY}` }],
        legendX + usedW + 6,
        legendY + 2,
        18,
        5,
        palette.pillBg
      );
    }
    legendY += 24;
  } else if (measureSegments(ctx, combinedCompactSegs) + 12 + countdownW + 6 <= maxLegendW) {
    const usedW = drawSegmentsPill(
      ctx,
      combinedCompactSegs,
      legendX,
      legendY,
      22,
      6,
      palette.legendBg
    );
    if (input.countdown) {
      drawSegmentsPill(
        ctx,
        [{ text: input.countdown, color: palette.textBright, font: `400 11px ${FONT_FAMILY}` }],
        legendX + usedW + 6,
        legendY + 2,
        18,
        5,
        palette.pillBg
      );
    }
    legendY += 24;
  } else {
    const chosenTitle =
      measureSegments(ctx, fullTitleSegs) + 12 <= maxLegendW ? fullTitleSegs : compactTitleSegs;
    drawSegmentsPill(ctx, chosenTitle, legendX, legendY, 22, 6, palette.legendBg);
    legendY += 24;
    if (ohlcSegs.length > 0) {
      const usedW = drawSegmentsPill(ctx, ohlcSegs, legendX, legendY, 19, 6, palette.legendBg);
      if (input.countdown && usedW + 6 + countdownW <= maxLegendW) {
        drawSegmentsPill(
          ctx,
          [{ text: input.countdown, color: palette.textBright, font: `400 11px ${FONT_FAMILY}` }],
          legendX + usedW + 6,
          legendY + 1,
          17,
          5,
          palette.pillBg
        );
      }
      legendY += 21;
    }
  }

  // Main pane indicators
  for (const ind of input.mainIndicators) {
    if (legendY > topBarH + chartH - bottomScaleH - 22) break;
    drawIndicatorRow(ctx, ind, legendX, legendY, maxLegendW, palette);
    legendY += 20;
  }

  // 6. Sub-pane indicator legends
  for (const sp of input.subPaneLegends) {
    const sy = topBarH + sp.topCssPx + 6;
    if (sy < topBarH || sy > topBarH + chartH - bottomScaleH - 18) continue;
    drawIndicatorRow(ctx, sp.indicator, legendX, sy, maxLegendW, palette);
  }

  // 7. Quote currency unit badge at top-right of price scale (matches TradingView "USDT" badge)
  const unit = (input.quoteAsset ?? '').trim().toUpperCase();
  if (unit && rightScaleW >= 34) {
    ctx.font = `500 11px ${FONT_FAMILY}`;
    const textW = ctx.measureText(unit).width;
    const badgeW = Math.min(rightScaleW - 8, Math.max(36, Math.ceil(textW + 12)));
    const badgeH = 20;
    const badgeX = chartW - rightScaleW + (rightScaleW - badgeW) / 2;
    const badgeY = topBarH + 6;
    ctx.fillStyle = palette.badgeBg;
    fillRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 4);
    ctx.strokeStyle = palette.badgeBorder;
    ctx.lineWidth = 1;
    strokeRoundedRect(ctx, badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1, 4);
    ctx.fillStyle = palette.textBright;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unit, badgeX + badgeW / 2, badgeY + badgeH / 2);
  }

  // 8. Bottom branding bar
  const footerTop = topBarH + chartH;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, footerTop + 0.5);
  ctx.lineTo(chartW, footerTop + 0.5);
  ctx.stroke();

  // Draw TradeView geometric logo (matching TvLogoIcon viewBox 0 0 36 26)
  ctx.save();
  const logoScale = 0.72;
  ctx.translate(10, footerTop + (bottomBarH - 26 * logoScale) / 2);
  ctx.scale(logoScale, logoScale);
  ctx.fillStyle = palette.textBright;
  ctx.fill(new Path2D('M14 22H7V11H2V5h12v17z'));
  ctx.beginPath();
  ctx.arc(19.5, 8.5, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fill(new Path2D('M24 22h-6.2l7-17H31l-7 17z'));
  ctx.restore();

  ctx.font = `700 16px ${FONT_FAMILY}`;
  ctx.fillStyle = palette.textBright;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('TradeView', 10 + 36 * logoScale + 5, footerTop + bottomBarH / 2 + 0.5);

  ctx.restore();
  return out;
}

export async function createAndSaveSnapshot(
  canvas: HTMLCanvasElement,
  meta: SnapshotMeta
): Promise<SnapshotUploadResponse> {
  const imageDataUrl = canvas.toDataURL('image/png');
  const res = await fetch('/api/snapshots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl,
      symbol: meta.symbol,
      description: meta.description,
      interval: meta.interval,
      intervalLabel: meta.intervalLabel,
      exchange: meta.exchange,
      theme: meta.theme,
      author: meta.author,
    }),
  });

  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!res.ok || !data || data.ok !== true || typeof data.url !== 'string') {
    const msg = typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`;
    throw new Error(msg);
  }

  const url = String(data.url);
  const fullUrl = new URL(url, window.location.origin).toString();
  return {
    ok: true,
    id: String(data.id),
    filename: String(data.filename),
    url,
    imageUrl: String(data.imageUrl),
    fullUrl,
    createdAt: Number(data.createdAt) || Date.now(),
  };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below (e.g. non-HTTPS local LAN origin)
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
