import type { ChartPaneConfig, ChartStyle, IndicatorConfig, IndicatorType, Interval, SymbolInfo } from '../types/trading';

export const INTERVAL_SECONDS: Record<Interval, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '6h': 21600,
  '12h': 43200,
  '1d': 86400,
  '3d': 259200,
  '1w': 604800,
  '1M': 2592000,
};

export const INTERVAL_LABELS: Record<Interval, string> = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '2h': '2h',
  '4h': '4h',
  '6h': '6h',
  '12h': '12h',
  '1d': '1D',
  '3d': '3D',
  '1w': '1W',
  '1M': '1M',
};

export const INTERVAL_FULL_LABELS: Record<Interval, string> = {
  '1m': '1 minute',
  '3m': '3 minutes',
  '5m': '5 minutes',
  '15m': '15 minutes',
  '30m': '30 minutes',
  '1h': '1 hour',
  '2h': '2 hours',
  '4h': '4 hours',
  '6h': '6 hours',
  '12h': '12 hours',
  '1d': '1 day',
  '3d': '3 days',
  '1w': '1 week',
  '1M': '1 month',
};

export const INTERVAL_TV_SUBTITLE_LABELS: Record<Interval, string> = {
  '1m': '1',
  '3m': '3',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '2h': '120',
  '4h': '240',
  '6h': '360',
  '12h': '720',
  '1d': '1D',
  '3d': '3D',
  '1w': '1W',
  '1M': '1M',
};

export const FAVORITE_INTERVALS: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

export const ALL_INTERVAL_GROUPS: { label: string; items: Interval[] }[] = [
  { label: 'MINUTES', items: ['1m', '3m', '5m', '15m', '30m'] },
  { label: 'HOURS', items: ['1h', '2h', '4h', '6h', '12h'] },
  { label: 'DAYS', items: ['1d', '3d', '1w', '1M'] },
];

export const CHART_STYLES: { id: ChartStyle; label: string }[] = [
  { id: 'bars', label: 'Bars' },
  { id: 'candles', label: 'Candles' },
  { id: 'hollow', label: 'Hollow candles' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'heikinAshi', label: 'Heikin Ashi' },
];

export const DEFAULT_WATCHLIST: string[] = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'ADAUSDT',
  'AVAXUSDT',
  'LINKUSDT',
  'SUIUSDT',
  'PEPEUSDT',
  'TONUSDT',
];

export const INDICATOR_CATALOG: {
  type: IndicatorType;
  name: string;
  shortName: string;
  category: 'overlay' | 'oscillator';
  description: string;
  defaultParams: Record<string, number>;
  defaultColor: string;
  secondaryColor?: string;
  tertiaryColor?: string;
}[] = [
  {
    type: 'SMA',
    name: 'Moving Average Simple',
    shortName: 'SMA',
    category: 'overlay',
    description: 'Simple arithmetic average of closing prices over N bars.',
    defaultParams: { period: 20 },
    defaultColor: '#2962FF',
  },
  {
    type: 'EMA',
    name: 'Moving Average Exponential',
    shortName: 'EMA',
    category: 'overlay',
    description: 'Exponentially weighted moving average giving more weight to recent prices.',
    defaultParams: { period: 21 },
    defaultColor: '#FF9800',
  },
  {
    type: 'BB',
    name: 'Bollinger Bands',
    shortName: 'BB',
    category: 'overlay',
    description: 'Volatility bands placed above and below a simple moving average.',
    defaultParams: { period: 20, stdDev: 2 },
    defaultColor: '#2962FF',
    secondaryColor: '#2962FF',
    tertiaryColor: '#2962FF',
  },
  {
    type: 'VWAP',
    name: 'Volume Weighted Average Price',
    shortName: 'VWAP',
    category: 'overlay',
    description: 'Intraday session benchmark average price weighted by volume.',
    defaultParams: {},
    defaultColor: '#E040FB',
  },
  {
    type: 'VOLUME',
    name: 'Volume',
    shortName: 'Vol',
    category: 'overlay',
    description: 'Trading volume histogram colored by bullish/bearish candle direction.',
    defaultParams: {},
    defaultColor: '#089981',
    secondaryColor: '#F23645',
  },
  {
    type: 'RSI',
    name: 'Relative Strength Index',
    shortName: 'RSI',
    category: 'oscillator',
    description: 'Momentum oscillator measuring speed and change of price movements (0–100).',
    defaultParams: { period: 14 },
    defaultColor: '#7E57C2',
  },
  {
    type: 'MACD',
    name: 'MACD',
    shortName: 'MACD',
    category: 'oscillator',
    description: 'Moving Average Convergence Divergence trend-following momentum indicator.',
    defaultParams: { fast: 12, slow: 26, signal: 9 },
    defaultColor: '#2962FF',
    secondaryColor: '#FF6D00',
    tertiaryColor: '#089981',
  },
];

export function createIndicatorConfig(type: IndicatorType, customParams?: Record<string, number>): IndicatorConfig {
  const meta = INDICATOR_CATALOG.find((item) => item.type === type)!;
  return {
    id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    visible: true,
    params: { ...meta.defaultParams, ...(customParams ?? {}) },
    color: meta.defaultColor,
    secondaryColor: meta.secondaryColor,
    tertiaryColor: meta.tertiaryColor,
  };
}

export const DEFAULT_PANES: ChartPaneConfig[] = [
  {
    id: 'pane-1',
    symbol: 'BTCUSDT',
    interval: '15m',
    style: 'candles',
    indicators: [
      {
        id: 'default-vol-1',
        type: 'VOLUME',
        visible: true,
        params: {},
        color: '#089981',
        secondaryColor: '#F23645',
      },
    ],
    logScale: false,
    percentScale: false,
    autoScale: true,
  },
  {
    id: 'pane-2',
    symbol: 'ETHUSDT',
    interval: '15m',
    style: 'candles',
    indicators: [
      {
        id: 'default-vol-2',
        type: 'VOLUME',
        visible: true,
        params: {},
        color: '#089981',
        secondaryColor: '#F23645',
      },
    ],
    logScale: false,
    percentScale: false,
    autoScale: true,
  },
  {
    id: 'pane-3',
    symbol: 'SOLUSDT',
    interval: '1h',
    style: 'candles',
    indicators: [
      {
        id: 'default-vol-3',
        type: 'VOLUME',
        visible: true,
        params: {},
        color: '#089981',
        secondaryColor: '#F23645',
      },
    ],
    logScale: false,
    percentScale: false,
    autoScale: true,
  },
  {
    id: 'pane-4',
    symbol: 'BNBUSDT',
    interval: '4h',
    style: 'candles',
    indicators: [
      {
        id: 'default-vol-4',
        type: 'VOLUME',
        visible: true,
        params: {},
        color: '#089981',
        secondaryColor: '#F23645',
      },
    ],
    logScale: false,
    percentScale: false,
    autoScale: true,
  },
];

export function createFreshPanes(primarySymbol?: string, primaryInterval?: Interval): ChartPaneConfig[] {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return DEFAULT_PANES.map((p, idx) => ({
    ...p,
    symbol: idx === 0 && primarySymbol ? primarySymbol.toUpperCase() : p.symbol,
    interval: idx === 0 && primaryInterval ? primaryInterval : p.interval,
    indicators: p.indicators.map((ind) => ({
      ...ind,
      id: `${ind.type}-${stamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      params: { ...ind.params },
    })),
  }));
}

export const DRAWING_COLORS = [
  '#2962FF',
  '#089981',
  '#F23645',
  '#FF9800',
  '#9C27B0',
  '#D1D4DC',
  '#F2B705',
  '#00BCD4',
];

export const FIB_LEVELS: { level: number; color: string; bg: string }[] = [
  { level: 0, color: '#787B86', bg: 'rgba(120, 123, 134, 0.08)' },
  { level: 0.236, color: '#F23645', bg: 'rgba(242, 54, 69, 0.08)' },
  { level: 0.382, color: '#FF9800', bg: 'rgba(255, 152, 0, 0.08)' },
  { level: 0.5, color: '#4CAF50', bg: 'rgba(76, 175, 80, 0.08)' },
  { level: 0.618, color: '#089981', bg: 'rgba(8, 153, 129, 0.10)' },
  { level: 0.786, color: '#00BCD4', bg: 'rgba(0, 188, 212, 0.08)' },
  { level: 1, color: '#787B86', bg: 'rgba(120, 123, 134, 0.08)' },
];

export const FALLBACK_SYMBOLS: SymbolInfo[] = [
  ['BTC', 'Bitcoin'],
  ['ETH', 'Ethereum'],
  ['SOL', 'Solana'],
  ['BNB', 'BNB'],
  ['XRP', 'XRP'],
  ['DOGE', 'Dogecoin'],
  ['ADA', 'Cardano'],
  ['AVAX', 'Avalanche'],
  ['LINK', 'Chainlink'],
  ['SUI', 'Sui'],
  ['PEPE', 'Pepe'],
  ['TON', 'Toncoin'],
  ['DOT', 'Polkadot'],
  ['TRX', 'TRON'],
  ['MATIC', 'Polygon'],
  ['SHIB', 'Shiba Inu'],
  ['LTC', 'Litecoin'],
  ['BCH', 'Bitcoin Cash'],
  ['UNI', 'Uniswap'],
  ['NEAR', 'NEAR Protocol'],
  ['APT', 'Aptos'],
  ['ARB', 'Arbitrum'],
  ['OP', 'Optimism'],
  ['FIL', 'Filecoin'],
  ['ATOM', 'Cosmos'],
  ['INJ', 'Injective'],
  ['AAVE', 'Aave'],
  ['RENDER', 'Render'],
  ['FET', 'Fetch.ai'],
  ['TIA', 'Celestia'],
  ['SEI', 'Sei'],
  ['WIF', 'dogwifhat'],
  ['BONK', 'Bonk'],
  ['FLOKI', 'FLOKI'],
  ['HBAR', 'Hedera'],
  ['VET', 'VeChain'],
  ['ICP', 'Internet Computer'],
  ['ETC', 'Ethereum Classic'],
  ['ALGO', 'Algorand'],
  ['FTM', 'Fantom'],
  ['JUP', 'Jupiter'],
  ['STX', 'Stacks'],
  ['RUNE', 'THORChain'],
  ['ONDO', 'Ondo'],
  ['ENA', 'Ethena'],
  ['TAO', 'Bittensor'],
  ['WLD', 'Worldcoin'],
  ['GRT', 'The Graph'],
  ['SAND', 'The Sandbox'],
  ['MANA', 'Decentraland'],
].map(([base, description]) => ({
  symbol: `${base}USDT`,
  baseAsset: base,
  quoteAsset: 'USDT',
  description,
  category: 'spot' as const,
  exchange: 'BINANCE',
  source: 'binance_spot' as const,
  providerSymbol: `${base}USDT`,
}));

export const FALLBACK_FUTURES_SYMBOLS: SymbolInfo[] = [
  ['BTC', 'USDT', 'Bitcoin Perpetual'],
  ['ETH', 'USDT', 'Ethereum Perpetual'],
  ['SOL', 'USDT', 'Solana Perpetual'],
  ['BNB', 'USDT', 'BNB Perpetual'],
  ['XAU', 'USDT', 'Gold / USDT Perpetual'],
  ['XAG', 'USDT', 'Silver / USDT Perpetual'],
  ['XRP', 'USDT', 'XRP Perpetual'],
  ['DOGE', 'USDT', 'Dogecoin Perpetual'],
  ['ADA', 'USDT', 'Cardano Perpetual'],
  ['AVAX', 'USDT', 'Avalanche Perpetual'],
  ['LINK', 'USDT', 'Chainlink Perpetual'],
  ['SUI', 'USDT', 'Sui Perpetual'],
  ['1000PEPE', 'USDT', '1000PEPE Perpetual'],
  ['TON', 'USDT', 'Toncoin Perpetual'],
  ['DOT', 'USDT', 'Polkadot Perpetual'],
  ['TRX', 'USDT', 'TRON Perpetual'],
  ['LTC', 'USDT', 'Litecoin Perpetual'],
  ['BCH', 'USDT', 'Bitcoin Cash Perpetual'],
  ['UNI', 'USDT', 'Uniswap Perpetual'],
  ['NEAR', 'USDT', 'NEAR Protocol Perpetual'],
  ['APT', 'USDT', 'Aptos Perpetual'],
  ['ARB', 'USDT', 'Arbitrum Perpetual'],
  ['OP', 'USDT', 'Optimism Perpetual'],
  ['ATOM', 'USDT', 'Cosmos Perpetual'],
  ['INJ', 'USDT', 'Injective Perpetual'],
  ['AAVE', 'USDT', 'Aave Perpetual'],
  ['TIA', 'USDT', 'Celestia Perpetual'],
  ['SEI', 'USDT', 'Sei Perpetual'],
  ['WIF', 'USDT', 'dogwifhat Perpetual'],
  ['ONDO', 'USDT', 'Ondo Perpetual'],
  ['ENA', 'USDT', 'Ethena Perpetual'],
  ['WLD', 'USDT', 'Worldcoin Perpetual'],
].map(([base, quote, description]) => {
  const providerSymbol = `${base}${quote}`;
  const extraKw =
    base === 'XAU'
      ? ['gold', 'vang', 'vàng', 'xau']
      : base === 'XAG'
      ? ['silver', 'bac', 'bạc', 'xag']
      : [];
  return {
    symbol: `${providerSymbol}.P`,
    baseAsset: base,
    quoteAsset: quote,
    description,
    category: 'futures' as const,
    exchange: 'BINANCE PERP',
    source: 'binance_fapi' as const,
    providerSymbol,
    contractType: 'PERPETUAL',
    keywords: ['perp', 'futures', providerSymbol.toLowerCase(), ...extraKw],
  };
});

export const COIN_COLORS: Record<string, string> = {
  BTC: '#F7931A',
  ETH: '#627EEA',
  SOL: '#14F195',
  BNB: '#F3BA2F',
  XRP: '#23292F',
  DOGE: '#C2A633',
  ADA: '#0033AD',
  AVAX: '#E84142',
  LINK: '#2A5ADA',
  SUI: '#4DA2FF',
  PEPE: '#4CAF50',
  TON: '#0098EA',
  DOT: '#E6007A',
  TRX: '#FF0013',
  LTC: '#345D9D',
  UNI: '#FF007A',
  NEAR: '#00C08B',
  AAVE: '#B6509E',
};

export const RANGE_SHORTCUTS: { label: string; seconds: number | 'all'; suggestedInterval?: Interval }[] = [
  { label: '1D', seconds: 86400, suggestedInterval: '5m' },
  { label: '5D', seconds: 86400 * 5, suggestedInterval: '15m' },
  { label: '1M', seconds: 86400 * 30, suggestedInterval: '1h' },
  { label: '3M', seconds: 86400 * 90, suggestedInterval: '4h' },
  { label: '6M', seconds: 86400 * 180, suggestedInterval: '1d' },
  { label: '1Y', seconds: 86400 * 365, suggestedInterval: '1d' },
  { label: 'All', seconds: 'all' },
];
