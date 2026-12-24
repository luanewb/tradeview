import type {
  IChartApi,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import { formatPrice } from '../../utils/indicators';

export interface DrawingPriceLabelItem {
  id: string;
  price: number;
  color: string;
  opacity: number;
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
    return null;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
  }
  return null;
}

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function getContrastTextColor(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#FFFFFF';
  const lum = 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  return lum > 0.36 ? '#131722' : '#FFFFFF';
}

function applyColorOpacity(hex: string, opacity: number): string {
  if (opacity >= 100) return hex;
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const alpha = Math.max(0.15, Math.min(1, opacity / 100));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

class DrawingPriceAxisView implements ISeriesPrimitiveAxisView {
  private _item: DrawingPriceLabelItem;
  private _getSeries: () => ISeriesApi<SeriesType> | null;
  private _getChart: () => IChartApi | null;
  private _coordinate = -10000;
  private _visible = false;

  constructor(
    item: DrawingPriceLabelItem,
    getSeries: () => ISeriesApi<SeriesType> | null,
    getChart: () => IChartApi | null
  ) {
    this._item = item;
    this._getSeries = getSeries;
    this._getChart = getChart;
  }

  update(): void {
    const series = this._getSeries();
    const chart = this._getChart();
    if (!series || !chart) {
      this._visible = false;
      this._coordinate = -10000;
      return;
    }
    try {
      const y = series.priceToCoordinate(this._item.price);
      const paneHeight = chart.paneSize(0).height;
      if (
        y === null ||
        !Number.isFinite(y) ||
        (paneHeight > 0 && (y < -20 || y > paneHeight + 20))
      ) {
        this._visible = false;
        this._coordinate = -10000;
      } else {
        this._visible = true;
        this._coordinate = y;
      }
    } catch {
      this._visible = false;
      this._coordinate = -10000;
    }
  }

  coordinate(): number {
    return this._coordinate;
  }

  text(): string {
    const series = this._getSeries();
    try {
      return series?.priceFormatter().format(this._item.price) ?? formatPrice(this._item.price);
    } catch {
      return formatPrice(this._item.price);
    }
  }

  textColor(): string {
    return getContrastTextColor(this._item.color);
  }

  backColor(): string {
    return applyColorOpacity(this._item.color, this._item.opacity);
  }

  visible(): boolean {
    return this._visible;
  }

  tickVisible(): boolean {
    return false;
  }
}

export class DrawingPriceLabelsPrimitive implements ISeriesPrimitive<Time> {
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType> | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _items: DrawingPriceLabelItem[] = [];
  private _views: DrawingPriceAxisView[] = [];
  private _lastViewportSig = '';
  private _rafId: number | null = null;
  private _onViewportChange?: () => void;

  constructor(onViewportChange?: () => void) {
    this._onViewportChange = onViewportChange;
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._chart = param.chart;
    this._series = param.series;
    this._requestUpdate = param.requestUpdate;
    this._rebuildViews();
    this._requestUpdate?.();
  }

  detached(): void {
    if (this._rafId !== null) {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  setLabels(items: DrawingPriceLabelItem[]): void {
    this._items = items;
    this._rebuildViews();
    this._requestUpdate?.();
  }

  updateAllViews(): void {
    for (const view of this._views) {
      view.update();
    }
    if (!this._chart || !this._series) return;
    try {
      const size = this._chart.paneSize(0);
      const topPrice = this._series.coordinateToPrice(10);
      const bottomPrice = this._series.coordinateToPrice(Math.max(20, size.height - 10));
      const sig = `${size.width}x${size.height}|${topPrice ?? ''}|${bottomPrice ?? ''}`;
      if (sig !== this._lastViewportSig) {
        this._lastViewportSig = sig;
        if (this._rafId === null && this._onViewportChange) {
          this._rafId = window.requestAnimationFrame(() => {
            this._rafId = null;
            this._onViewportChange?.();
          });
        }
      }
    } catch {
      // chart may be disposed
    }
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this._views;
  }

  private _rebuildViews(): void {
    const getSeries = () => this._series;
    const getChart = () => this._chart;
    this._views = this._items.map((item) => {
      const v = new DrawingPriceAxisView(item, getSeries, getChart);
      v.update();
      return v;
    });
  }
}
