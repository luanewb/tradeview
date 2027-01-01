export type Interval =
  | '1m'
  | '3m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '12h'
  | '1d'
  | '3d'
  | '1w'
  | '1M';

export type ChartStyle =
  | 'candles'
  | 'hollow'
  | 'bars'
  | 'line'
  | 'area'
  | 'heikinAshi';

export type LayoutMode = '1' | '2v' | '2h' | '2x2';

export type ThemeMode = 'dark' | 'light';

export type ChartTimezone = 'UTC' | 'exchange' | (string & {});

export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type IndicatorType =
  // Moving Averages & Overlays
  | 'SMA'
  | 'EMA'
  | 'WMA'
  | 'HMA'
  | 'ALMA'
  | 'DEMA'
  | 'TEMA'
  | 'VWMA'
  | 'BB'
  | 'KC'
  | 'DC'
  | 'ENV'
  | 'ICHIMOKU'
  | 'PSAR'
  | 'SUPERTREND'
  | 'VWAP'
  | 'PIVOTS'
  | 'ATH_ATL'
  | 'LINREG'
  | 'VOLUME'
  // Oscillators (Sub-panes)
  | 'RSI'
  | 'MACD'
  | 'STOCH'
  | 'STOCH_RSI'
  | 'ATR'
  | 'ADX'
  | 'CCI'
  | 'MFI'
  | 'OBV'
  | 'ADL'
  | 'CMF'
  | 'WILLR'
  | 'ROC'
  | 'MOM'
  | 'AO'
  | 'TSI'
  | 'BB_PCT_B'
  | 'BBW'
  // Strategies (markers + optional overlay/sub-pane)
  | 'STRAT_MA_CROSS'
  | 'STRAT_RSI'
  | 'STRAT_SUPERTREND'
  | 'STRAT_BB'
  // Profiles
  | 'VOL_24H'
  | 'VRVP'
  // Patterns
  | 'PAT_ENGULFING'
  | 'PAT_DOJI'
  | 'PAT_HAMMER'
  | 'PAT_STAR'
  | 'PAT_ALL'
  // Custom / Community Pine Script
  | 'PINE';

export interface PineScriptItem {
  id: string;
  name: string;
  code: string;
  updatedAt: number;
  createdAt: number;
}

export type IndicatorTabCategory = 'indicators' | 'strategies' | 'profiles' | 'patterns';

export type IndicatorSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4';
export type IndicatorPlotStyleType =
  | 'line'
  | 'stepline'
  | 'area'
  | 'columns'
  | 'histogram'
  | 'circles';

export interface IndicatorPlotStyleConfig {
  visible?: boolean;
  color?: string;
  opacity?: number; // 0..100
  lineWidth?: number; // 1..4
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  plotType?: IndicatorPlotStyleType;
  location?: 'belowbar' | 'abovebar' | 'top' | 'bottom' | 'absolute';
}

export interface IndicatorGraphicObjectsConfig {
  tables?: boolean; // default true
  tradesOnChart?: boolean; // default true
  signalLabels?: boolean; // default true
  quantity?: boolean; // default false
}

export interface IndicatorVisibilityRange {
  enabled: boolean;
  min: number;
  max: number;
}

export interface IndicatorVisibility {
  seconds: IndicatorVisibilityRange;
  minutes: IndicatorVisibilityRange;
  hours: IndicatorVisibilityRange;
  days: IndicatorVisibilityRange;
  weeks: IndicatorVisibilityRange;
  months: IndicatorVisibilityRange;
}

export interface IndicatorSmoothingConfig {
  type: 'None' | 'SMA' | 'SMA + Bollinger Bands' | 'EMA' | 'WMA';
  length: number;
  bbMult: number;
}

export interface IndicatorConfig {
  id: string;
  type: IndicatorType;
  visible: boolean;
  params: Record<string, number>;
  color: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  source?: IndicatorSource;
  offset?: number;
  smoothing?: IndicatorSmoothingConfig;
  lineWidth?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  plotStyles?: Record<string, IndicatorPlotStyleConfig>;
  graphicObjects?: IndicatorGraphicObjectsConfig;
  precision?: 'default' | number;
  showPriceScaleLabels?: boolean;
  showStatusLineValues?: boolean;
  showStatusLineInputs?: boolean;
  visibility?: IndicatorVisibility;
  pineScriptId?: string;
  pineCode?: string;
  pineName?: string;
  pineOverlay?: boolean;
  pineInputs?: Record<string, number | boolean | string>;
}

export type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'infoline'
  | 'extended'
  | 'trendangle'
  | 'hline'
  | 'hray'
  | 'vline'
  | 'crossline'
  | 'brush'
  | 'highlighter'
  | 'arrow_marker'
  | 'arrow'
  | 'arrow_mark_up'
  | 'arrow_mark_down'
  | 'rectangle'
  | 'rotated_rectangle'
  | 'path'
  | 'circle'
  | 'ellipse'
  | 'polyline'
  | 'triangle'
  | 'arc'
  | 'curve'
  | 'double_curve'
  | 'xabcd_pattern'
  | 'cypher_pattern'
  | 'head_and_shoulders'
  | 'abcd_pattern'
  | 'triangle_pattern'
  | 'three_drives_pattern'
  | 'elliott_impulse'
  | 'elliott_correction'
  | 'elliott_triangle'
  | 'elliott_double_combo'
  | 'elliott_triple_combo'
  | 'cyclic_lines'
  | 'time_cycles'
  | 'sine_line'
  | 'fibonacci'
  | 'fib_extension'
  | 'fib_channel'
  | 'fib_timezone'
  | 'fib_speed_fan'
  | 'fib_trend_time'
  | 'fib_circles'
  | 'fib_spiral'
  | 'fib_arcs'
  | 'fib_wedge'
  | 'pitchfan'
  | 'gann_box'
  | 'gann_square_fixed'
  | 'gann_square'
  | 'gann_fan'
  | 'long_position'
  | 'short_position'
  | 'price_range'
  | 'date_range'
  | 'volume_profile'
  | 'measure'
  | 'text';

export type FavoriteDrawingTool = Exclude<DrawingTool, 'cursor'>;

export type ElliottWaveDegree =
  | 'grand_supercycle'
  | 'supercycle'
  | 'cycle'
  | 'primary'
  | 'intermediate'
  | 'minor'
  | 'minute'
  | 'minuette'
  | 'subminuette';

export type MagnetStrength = 'weak' | 'strong';

export interface DrawingToolStyleDefaults {
  color?: string;
  opacity?: number;
  lineWidth?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  textColor?: string;
  textOpacity?: number;
  fontSize?: number;
  fontBold?: boolean;
  fontItalic?: boolean;
  textVAlign?: 'top' | 'middle' | 'bottom';
  textHAlign?: 'left' | 'center' | 'right';
  showPriceLabel?: boolean;
  extendLeft?: boolean;
  extendRight?: boolean;
  showBackground?: boolean;
  bgColor?: string;
  bgOpacity?: number;
  showMidline?: boolean;
  midlineColor?: string;
  midlineOpacity?: number;
  midlineWidth?: number;
  midlineStyle?: 'solid' | 'dashed' | 'dotted';
  showLabels?: boolean;
  elliottDegree?: ElliottWaveDegree;
  reverse?: boolean;
  customLevels?: FibLevelConfig[];
  profitColor?: string;
  stopColor?: string;
  vpRows?: number;
  vpValueAreaPct?: number;
  vpWidthPct?: number;
  vpPlacement?: 'left' | 'right';
  vpUpColor?: string;
  vpDownColor?: string;
  vpPocColor?: string;
  vpShowPoc?: boolean;
  vpShowVa?: boolean;
  visibility?: DrawingVisibility;
}

export interface FibLevelConfig {
  level: number;
  enabled: boolean;
  color: string;
}

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface DrawingVisibility {
  minutes: boolean;
  hours: boolean;
  days: boolean;
  weeks: boolean;
  months: boolean;
}

export interface DrawingTemplate {
  id: string;
  name: string;
  color: string;
  opacity: number;
  lineWidth: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  textColor?: string;
  textOpacity?: number;
  fontSize?: number;
  fontBold?: boolean;
  fontItalic?: boolean;
  textVAlign?: 'top' | 'middle' | 'bottom';
  textHAlign?: 'left' | 'center' | 'right';
  text?: string;
  showText?: boolean;
  visibility?: DrawingVisibility;
  showPriceLabel?: boolean;
  showBackground?: boolean;
  bgColor?: string;
  bgOpacity?: number;
  showMidline?: boolean;
  midlineColor?: string;
  midlineOpacity?: number;
  midlineWidth?: number;
  midlineStyle?: 'solid' | 'dashed' | 'dotted';
  extendLeft?: boolean;
  extendRight?: boolean;
}

export interface DrawingObject {
  id: string;
  symbol: string;
  tool: Exclude<DrawingTool, 'cursor'>;
  points: DrawingPoint[];
  color: string;
  opacity?: number; // 0..100, default 100
  lineWidth: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  text?: string;
  showText?: boolean;
  textColor?: string;
  textOpacity?: number; // 0..100, default 100
  fontSize?: number; // default 12
  fontBold?: boolean;
  fontItalic?: boolean;
  textVAlign?: 'top' | 'middle' | 'bottom';
  textHAlign?: 'left' | 'center' | 'right';
  showPriceLabel?: boolean; // default true
  extendLeft?: boolean;
  extendRight?: boolean;
  showBackground?: boolean; // default true
  bgColor?: string; // independent fill color; falls back to color
  bgOpacity?: number; // 0..100, default 12
  showMidline?: boolean; // default false
  midlineColor?: string; // default '#9C27B0'
  midlineOpacity?: number; // 0..100, default 100
  midlineWidth?: number; // default 1
  midlineStyle?: 'solid' | 'dashed' | 'dotted'; // default 'dashed'
  showLabels?: boolean; // default true
  elliottDegree?: ElliottWaveDegree; // default 'intermediate'
  reverse?: boolean; // default false
  customLevels?: FibLevelConfig[];
  profitColor?: string; // default '#089981'
  stopColor?: string; // default '#F23645'
  vpRows?: number; // default 24
  vpValueAreaPct?: number; // default 70
  vpWidthPct?: number; // default 30
  vpPlacement?: 'left' | 'right'; // default 'left'
  vpUpColor?: string; // default '#2962FF'
  vpDownColor?: string; // default '#F2A900'
  vpPocColor?: string; // default '#F23645'
  vpShowPoc?: boolean; // default true
  vpShowVa?: boolean; // default true
  visibility?: DrawingVisibility;
  closed?: boolean;
  linkedPositionId?: string;
  fromFilledOrder?: boolean;
  visible: boolean;
  locked: boolean;
}

export interface ChartViewportState {
  symbol?: string;
  interval?: Interval;
  rightOffset?: number;
  barSpan?: number;
  anchorTime?: number;
  anchorDelta?: number;
  priceRange?: { from: number; to: number } | null;
  autoScale?: boolean;
  updatedAt?: number;
}

export interface ChartPaneConfig {
  id: string;
  symbol: string;
  interval: Interval;
  style: ChartStyle;
  indicators: IndicatorConfig[];
  logScale: boolean;
  percentScale: boolean;
  autoScale: boolean;
  invertScale: boolean;
  mainPaneMaximized?: boolean;
  viewport?: ChartViewportState;
  viewportByKey?: Record<string, ChartViewportState>;
}

export interface TickerData {
  symbol: string;
  price: number;
  priceChange: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
  lastDirection?: 'up' | 'down' | 'flat';
  updatedAt?: number;
}

export type AlertCondition =
  | 'crossing'
  | 'crossing_up'
  | 'crossing_down'
  | 'greater_than'
  | 'less_than';

export type AlertTriggerFrequency =
  | 'once'
  | 'once_per_bar'
  | 'once_per_bar_close'
  | 'every_time';
export type AlertsPanelTab = 'alerts' | 'log';

export type AlertSortKey =
  | 'created_desc'
  | 'created_asc'
  | 'ticker_asc'
  | 'ticker_desc'
  | 'name_asc'
  | 'triggered_desc'
  | 'status';

export type AlertLogSortKey = 'date_desc' | 'date_asc' | 'ticker_asc';

export type AlertStatusFilter = 'all' | 'active' | 'inactive';

export type AlertSourceKind = 'price' | 'indicator' | 'strategy';

export type IndicatorAlertMode =
  | 'plot_condition'
  | 'strategy_order_fills'
  | 'strategy_all'
  | 'pine_alert_calls'
  | 'pine_alertcondition'
  | 'pattern_signal';

export interface AlertNotificationsConfig {
  toast?: boolean;
  browser?: boolean;
  sound?: boolean;
  telegram?: boolean;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  enabled: boolean;
  notifyOrders?: boolean; // default true when configured
}

export interface PriceAlert {
  id: string;
  symbol: string;
  interval?: Interval;
  name?: string;
  condition: AlertCondition;
  price: number;
  frequency?: AlertTriggerFrequency; // default 'once' for price, 'once_per_bar' for indicator/strategy
  expiration?: number | null; // Unix ms timestamp, null/undefined = open-ended
  sourceDrawingTool?: Exclude<DrawingTool, 'cursor'>;
  sourceDrawingId?: string;
  // Indicator & Strategy alert extensions:
  sourceKind?: AlertSourceKind; // undefined treated as 'price'
  indicatorMode?: IndicatorAlertMode;
  indicatorId?: string;
  indicatorTitle?: string;
  indicatorSnapshot?: IndicatorConfig;
  // Plot/Series comparison details:
  plotKey?: string;
  plotLabel?: string;
  compareTarget?: 'value' | 'price' | 'plot';
  comparePlotKey?: string;
  comparePlotLabel?: string;
  // Pine alertcondition details:
  alertConditionIndex?: number;
  alertConditionTitle?: string;
  // Runtime deduplication state:
  lastTriggeredBarTime?: number;
  lastEventKey?: string;
  lastTriggeredEventKeys?: string[];
  // Per-alert notification channel settings:
  notifications?: AlertNotificationsConfig;
  message: string;
  active: boolean;
  triggeredAt?: number;
  createdAt: number;
  armedAt?: number;
}

export interface PriceTickCandleContext {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  prevHigh?: number;
  prevLow?: number;
  timeOffsetSec?: number;
}

export interface AlertLogEntry {
  id: string;
  alertId: string;
  symbol: string;
  interval?: Interval;
  name?: string;
  condition: AlertCondition;
  targetPrice: number;
  triggerPrice: number;
  sourceKind?: AlertSourceKind;
  indicatorTitle?: string;
  conditionSummary?: string;
  message: string;
  triggeredAt: number;
  read: boolean;
}

export interface AlertNotification {
  id: string;
  title: string;
  body: string;
  type: 'alert' | 'order' | 'info';
  time: number;
}

export interface AlertPopupItem {
  id: string;
  alertId: string;
  title: string;
  symbol: string;
  interval?: Interval;
  conditionSummary?: string;
  triggerPrice?: number;
  message: string;
  triggeredAt: number;
  sourceKind?: AlertSourceKind;
}

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';
export type TradingBroker = 'paper' | 'binance' | 'mt5';
export type Mt5TradeMode = 'demo' | 'contest' | 'real';
export type BinanceEnvMode = 'testnet' | 'mainnet';
export type BinanceMarketType = 'futures' | 'spot';
export type BinanceMarginType = 'ISOLATED' | 'CROSSED';
export type BinanceWorkingType = 'MARK_PRICE' | 'CONTRACT_PRICE';
export type PositionSizingMode = 'risk_usd' | 'risk_pct' | 'margin_usd' | 'quantity';
export type DrawingSettingsTabId = 'style' | 'text' | 'coordinates' | 'visibility' | 'order';

export interface Mt5PositionOrderSettings {
  orderType: OrderType;
  sizingMode: PositionSizingMode;
  riskUsd: number;
  riskPct: number;
  defaultSlPct: number;
  marginUsd: number;
  quantity: number;
  attachTp: boolean;
  attachSl: boolean;
}

export interface PositionOrderSettings {
  broker: TradingBroker;
  marketType: BinanceMarketType;
  orderType: OrderType;
  sizingMode: PositionSizingMode;
  riskUsd: number;
  riskPct: number;
  defaultSlPct?: number;
  marginUsd: number;
  quantity: number;
  leverage: number;
  marginType: BinanceMarginType;
  attachTp: boolean;
  attachSl: boolean;
  breakevenOnSl: boolean;
  workingType: BinanceWorkingType;
  tpWorkingType: BinanceWorkingType;
  slWorkingType: BinanceWorkingType;
  mt5?: Mt5PositionOrderSettings;
}

export interface BinanceConfigStatus {
  configured: boolean;
  apiKeyMasked: string;
  mode: BinanceEnvMode;
  marketType: BinanceMarketType;
  defaultLeverage: number;
  marginType: BinanceMarginType;
  workingType: BinanceWorkingType;
  tpWorkingType?: BinanceWorkingType;
  slWorkingType?: BinanceWorkingType;
}

export interface BinanceSymbolFilters {
  symbol: string;
  market: BinanceMarketType;
  status: string;
  tickSize: string;
  stepSize: string;
  minQty: number;
  maxQty: number;
  minNotional: number;
  pricePrecision: number;
  quantityPrecision: number;
  markPrice?: number;
}

export interface BinancePosition {
  symbol: string;
  side: OrderSide;
  positionSide: string;
  qty: number;
  entryPrice: number;
  markPrice: number;
  liquidationPrice: number;
  unrealizedPnl: number;
  roe: number;
  leverage: number;
  marginType: BinanceMarginType;
  notional: number;
  updateTime: number;
}

export interface BinanceOpenOrder {
  id: string;
  orderId?: string;
  algoId?: string;
  isAlgo: boolean;
  symbol: string;
  side: OrderSide;
  type: string;
  qty: number;
  price: number;
  stopPrice?: number;
  reduceOnly: boolean;
  closePosition?: boolean;
  positionSide?: string;
  workingType?: BinanceWorkingType;
  status: string;
  time: number;
}

export interface BinanceTradeRecord {
  id: string;
  symbol: string;
  side: OrderSide;
  qty: number;
  price: number;
  realizedPnl: number;
  commission: number;
  commissionAsset: string;
  time: number;
}

export interface BinanceSpotBalance {
  asset: string;
  free: number;
  locked: number;
}

export interface BinanceAccountSnapshot {
  market: BinanceMarketType;
  mode: BinanceEnvMode;
  availableBalance: number;
  walletBalance: number;
  unrealizedPnl: number;
  equity: number;
  dualSidePosition: boolean;
  positions: BinancePosition[];
  openOrders: BinanceOpenOrder[];
  trades: BinanceTradeRecord[];
  balances: BinanceSpotBalance[];
  updatedAt: number;
}

export interface Mt5SymbolInfo {
  symbol: string;
  mt5Symbol: string;
  digits: number;
  point: number;
  tickSize: number;
  tickValue: number;
  tickValueProfit: number;
  tickValueLoss: number;
  contractSize: number;
  volumeMin: number;
  volumeMax: number;
  volumeStep: number;
  stopsLevel: number;
  fillingMode: number;
  tradeMode: number;
  bid: number;
  ask: number;
  spread: number;
  currencyProfit: string;
  currencyMargin: string;
  marginPerLot: number;
}

export interface Mt5Position {
  ticket: number;
  symbol: string;
  canonicalSymbol: string;
  side: OrderSide;
  volume: number;
  entryPrice: number;
  currentPrice: number;
  sl: number;
  tp: number;
  profit: number;
  swap: number;
  commission: number;
  magic: number;
  comment: string;
  timeMs: number;
}

export interface Mt5OpenOrder {
  ticket: number;
  symbol: string;
  canonicalSymbol: string;
  side: OrderSide;
  type: string;
  volume: number;
  price: number;
  sl: number;
  tp: number;
  magic: number;
  comment: string;
  timeMs: number;
}

export interface Mt5DealRecord {
  ticket: number;
  positionId: number;
  symbol: string;
  canonicalSymbol: string;
  side: OrderSide;
  volume: number;
  price: number;
  profit: number;
  swap: number;
  commission: number;
  comment: string;
  timeMs: number;
}

export interface Mt5AccountSnapshot {
  connected: boolean;
  login: number;
  server: string;
  company: string;
  currency: string;
  tradeMode: Mt5TradeMode;
  tradeAllowed: boolean;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number;
  profit: number;
  leverage: number;
  positions: Mt5Position[];
  openOrders: Mt5OpenOrder[];
  deals: Mt5DealRecord[];
  updatedAt: number;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  side: OrderSide;
  qty: number;
  entryPrice: number;
  takeProfit?: number;
  stopLoss?: number;
  breakevenOnSl?: boolean;
  breakevenLimitPrice?: number;
  linkedDrawingId?: string;
  openedAt: number;
}

export interface PaperOrder {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  qty: number;
  price: number;
  takeProfit?: number;
  stopLoss?: number;
  breakevenOnSl?: boolean;
  createdAt: number;
}

export interface PaperTradeHistory {
  id: string;
  symbol: string;
  side: OrderSide;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  reason: 'manual' | 'tp' | 'sl';
  openedAt: number;
  closedAt: number;
}

export type MarketCategory = 'spot' | 'futures' | 'forex' | 'commodities' | 'stocks';
export type DataSource = 'binance_spot' | 'binance_fapi' | 'binance_dapi' | 'yahoo' | 'twelvedata_fxcm' | 'mt5';
export type SymbolSearchMode = 'chart' | 'watchlist';

export interface SymbolInfo {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  description?: string;
  category: MarketCategory;
  exchange: string;
  source: DataSource;
  providerSymbol: string;
  fxcmSymbol?: string;
  mt5Symbol?: string;
  keywords?: string[];
  contractType?: string;
}

export type RightPanelTab = 'watchlist' | 'alerts' | 'order' | 'objects' | 'movers' | null;
export type BottomPanelTab = 'positions' | 'orders' | 'history' | 'alerts' | 'strategy' | 'pine' | 'autotrade';

export type AutoTradeDirection = 'both' | 'long_only' | 'short_only';
export type AutoTradeSizingMode = 'margin_usd' | 'balance_pct' | 'quantity' | 'risk_usd';
export type AutoTradeTiming = 'on_bar_close' | 'realtime';

export interface StrategyAutoTradeBot {
  id: string;
  name: string;
  symbol: string;
  interval: Interval;
  enabled: boolean;
  indicatorId: string;
  indicatorTitle: string;
  indicatorSnapshot: IndicatorConfig;
  broker: TradingBroker;
  marketType: BinanceMarketType;
  direction: AutoTradeDirection;
  sizingMode: AutoTradeSizingMode;
  marginUsd: number;
  balancePct: number;
  quantity: number;
  riskUsd?: number;
  leverage: number;
  marginType: BinanceMarginType;
  workingType: BinanceWorkingType;
  tpWorkingType?: BinanceWorkingType;
  slWorkingType?: BinanceWorkingType;
  timing: AutoTradeTiming;
  useTpPct: boolean;
  tpPct: number;
  useSlPct: boolean;
  slPct: number;
  notifyToast: boolean;
  notifySound: boolean;
  notifyTelegram: boolean;
  lastProcessedBarTime?: number;
  lastProcessedEventKey?: string;
  processedEventKeys?: string[];
  consecutiveErrors: number;
  lastError?: string;
  lastSignalSummary?: string;
  lastExecutedAt?: number;
  totalExecutions: number;
  createdAt: number;
  updatedAt: number;
}

export interface AutoTradeLogEntry {
  id: string;
  botId: string;
  botName: string;
  symbol: string;
  interval: Interval;
  broker: TradingBroker;
  marketType?: BinanceMarketType;
  eventKind: 'entry_long' | 'entry_short' | 'close_long' | 'close_short' | 'system';
  action: 'buy' | 'sell' | 'close' | 'info';
  status: 'filled' | 'skipped' | 'error';
  qty?: number;
  price?: number;
  comment?: string;
  message: string;
  time: number;
}

export interface AutoTradeModalDefaults {
  symbol?: string;
  interval?: Interval;
  sourcePaneId?: string;
  sourceIndicatorId?: string;
}

export type StrategyTestingPeriodPreset =
  | 'available'
  | '7d'
  | '30d'
  | '90d'
  | '365d'
  | 'entire'
  | 'custom';

export interface StrategyTestingPeriod {
  preset: StrategyTestingPeriodPreset;
  customFrom?: number; // Unix seconds (UTC)
  customTo?: number; // Unix seconds (UTC)
}

export type WatchlistItem =
  | { type: 'symbol'; symbol: string }
  | { type: 'section'; id: string; title: string; collapsed?: boolean };

export type WatchlistDragKey =
  | { type: 'symbol'; symbol: string }
  | { type: 'section'; id: string };

export interface WatchlistList {
  id: string;
  name: string;
  items: WatchlistItem[];
  starred: boolean;
  lastUsedAt: number;
}

export type WatchlistSortKey = 'manual' | 'symbol' | 'price' | 'changePercent';

export interface CrosshairSyncPayload {
  sourcePaneId: string;
  time: number | null;
  price: number | null;
}

export interface SavedChartLayout {
  id: string;
  name: string;
  starred: boolean;
  shared: boolean;
  layout: LayoutMode;
  syncCrosshair: boolean;
  activePaneId: string;
  panes: ChartPaneConfig[];
  drawings: DrawingObject[];
  updatedAt: number;
  lastUsedAt: number;
}
