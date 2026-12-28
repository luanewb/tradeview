import { COIN_COLORS, FALLBACK_SYMBOLS } from './defaults';
import type { MarketCategory, SymbolInfo } from '../types/trading';
import { emitExternalSettingChange } from '../utils/syncEvents';

const CUSTOM_SYMBOLS_STORAGE_KEY = 'tradeview-custom-symbols-v1';

export const MARKET_CATEGORY_LABELS: Record<'all' | MarketCategory, string> = {
  all: 'All',
  spot: 'Binance Spot',
  futures: 'Binance Futures',
  forex: 'Forex',
  commodities: 'Gold / Oil / Metals',
  stocks: 'US Stocks',
};

export const COMMODITY_SYMBOLS: SymbolInfo[] = [
  {
    symbol: 'XAUUSD',
    baseAsset: 'XAU',
    quoteAsset: 'USD',
    description: 'XAU/USD Spot - Gold (MT5)',
    category: 'commodities',
    exchange: 'MT5',
    source: 'mt5',
    providerSymbol: 'XAUUSD',
    mt5Symbol: 'XAUUSD',
    keywords: ['gold', 'vang', 'vàng', 'xau', 'xauusd', 'mt5', 'spot', 'metals', 'kim loai', 'kim loại'],
  },
  {
    symbol: 'XAUUSD.FXCM',
    baseAsset: 'XAU',
    quoteAsset: 'USD',
    description: 'XAU/USD Spot - Gold (FXCM)',
    category: 'commodities',
    exchange: 'FXCM',
    source: 'twelvedata_fxcm',
    providerSymbol: 'XAU/USD',
    fxcmSymbol: 'XAUUSD',
    keywords: ['gold', 'vang', 'vàng', 'xau', 'xauusd', 'xauusd.fxcm', 'fxcm', 'twelvedata', 'spot', 'metals', 'kim loai', 'kim loại'],
  },
  {
    symbol: 'GC1!',
    baseAsset: 'XAU',
    quoteAsset: 'USD',
    description: 'Gold Futures / Vàng (COMEX)',
    category: 'commodities',
    exchange: 'COMEX',
    source: 'yahoo',
    providerSymbol: 'GC=F',
    keywords: ['gold', 'vang', 'vàng', 'xau', 'gc=f', 'comex', 'futures', 'metals'],
  },
  {
    symbol: 'XAGUSD',
    baseAsset: 'XAG',
    quoteAsset: 'USD',
    description: 'Silver Futures / Bạc (COMEX)',
    category: 'commodities',
    exchange: 'COMEX',
    source: 'yahoo',
    providerSymbol: 'SI=F',
    keywords: ['silver', 'bac', 'bạc', 'xag', 'si=f', 'metals', 'kim loai', 'kim loại'],
  },
  {
    symbol: 'USOIL',
    baseAsset: 'WTI',
    quoteAsset: 'USD',
    description: 'WTI Crude Oil / Dầu WTI (NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'CL=F',
    keywords: ['oil', 'wti', 'dau', 'dầu', 'crude', 'cl=f', 'energy', 'xang dau'],
  },
  {
    symbol: 'UKOIL',
    baseAsset: 'BRENT',
    quoteAsset: 'USD',
    description: 'Brent Crude Oil / Dầu Brent (ICE/NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'BZ=F',
    keywords: ['oil', 'brent', 'dau', 'dầu', 'crude', 'bz=f', 'energy'],
  },
  {
    symbol: 'XPTUSD',
    baseAsset: 'XPT',
    quoteAsset: 'USD',
    description: 'Platinum Futures / Bạch kim (NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'PL=F',
    keywords: ['platinum', 'bach kim', 'bạch kim', 'xpt', 'pl=f', 'metals'],
  },
  {
    symbol: 'XPDUSD',
    baseAsset: 'XPD',
    quoteAsset: 'USD',
    description: 'Palladium Futures (NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'PA=F',
    keywords: ['palladium', 'xpd', 'pa=f', 'metals'],
  },
  {
    symbol: 'COPPER',
    baseAsset: 'HG',
    quoteAsset: 'USD',
    description: 'Copper Futures / Đồng (COMEX)',
    category: 'commodities',
    exchange: 'COMEX',
    source: 'yahoo',
    providerSymbol: 'HG=F',
    keywords: ['copper', 'dong', 'đồng', 'hg=f', 'metals'],
  },
  {
    symbol: 'NGAS',
    baseAsset: 'NG',
    quoteAsset: 'USD',
    description: 'Natural Gas Futures / Khí tự nhiên (NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'NG=F',
    keywords: ['natural gas', 'gas', 'khi tu nhien', 'khí tự nhiên', 'ng=f', 'energy'],
  },
  {
    symbol: 'RBOB',
    baseAsset: 'RB',
    quoteAsset: 'USD',
    description: 'RBOB Gasoline Futures / Xăng (NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'RB=F',
    keywords: ['gasoline', 'xang', 'xăng', 'rb=f', 'fuel', 'energy'],
  },
  {
    symbol: 'HOIL',
    baseAsset: 'HO',
    quoteAsset: 'USD',
    description: 'Heating Oil Futures (NYMEX)',
    category: 'commodities',
    exchange: 'NYMEX',
    source: 'yahoo',
    providerSymbol: 'HO=F',
    keywords: ['heating oil', 'oil', 'dau', 'dầu', 'ho=f', 'energy'],
  },
];

const FOREX_PAIR_LIST: [string, string][] = [
  // Majors
  ['EURUSD', 'Euro / US Dollar'],
  ['GBPUSD', 'British Pound / US Dollar'],
  ['USDJPY', 'US Dollar / Japanese Yen'],
  ['USDCHF', 'US Dollar / Swiss Franc'],
  ['AUDUSD', 'Australian Dollar / US Dollar'],
  ['USDCAD', 'US Dollar / Canadian Dollar'],
  ['NZDUSD', 'New Zealand Dollar / US Dollar'],
  // Crosses
  ['EURGBP', 'Euro / British Pound'],
  ['EURJPY', 'Euro / Japanese Yen'],
  ['EURCHF', 'Euro / Swiss Franc'],
  ['EURAUD', 'Euro / Australian Dollar'],
  ['EURCAD', 'Euro / Canadian Dollar'],
  ['EURNZD', 'Euro / New Zealand Dollar'],
  ['GBPJPY', 'British Pound / Japanese Yen'],
  ['GBPCHF', 'British Pound / Swiss Franc'],
  ['GBPAUD', 'British Pound / Australian Dollar'],
  ['GBPCAD', 'British Pound / Canadian Dollar'],
  ['GBPNZD', 'British Pound / New Zealand Dollar'],
  ['AUDJPY', 'Australian Dollar / Japanese Yen'],
  ['AUDCHF', 'Australian Dollar / Swiss Franc'],
  ['AUDCAD', 'Australian Dollar / Canadian Dollar'],
  ['AUDNZD', 'Australian Dollar / New Zealand Dollar'],
  ['CADJPY', 'Canadian Dollar / Japanese Yen'],
  ['CADCHF', 'Canadian Dollar / Swiss Franc'],
  ['CHFJPY', 'Swiss Franc / Japanese Yen'],
  ['NZDJPY', 'New Zealand Dollar / Japanese Yen'],
  ['NZDCAD', 'New Zealand Dollar / Canadian Dollar'],
  ['NZDCHF', 'New Zealand Dollar / Swiss Franc'],
  // Exotics
  ['USDVND', 'US Dollar / Vietnamese Dong'],
  ['USDCNH', 'US Dollar / Offshore Chinese Yuan'],
  ['USDSGD', 'US Dollar / Singapore Dollar'],
  ['USDHKD', 'US Dollar / Hong Kong Dollar'],
  ['USDKRW', 'US Dollar / South Korean Won'],
  ['USDTHB', 'US Dollar / Thai Baht'],
  ['USDMXN', 'US Dollar / Mexican Peso'],
  ['USDTRY', 'US Dollar / Turkish Lira'],
  ['USDZAR', 'US Dollar / South African Rand'],
  ['USDINR', 'US Dollar / Indian Rupee'],
  ['USDPLN', 'US Dollar / Polish Zloty'],
  ['USDSEK', 'US Dollar / Swedish Krona'],
  ['USDNOK', 'US Dollar / Norwegian Krone'],
];

export const FOREX_SYMBOLS: SymbolInfo[] = [
  {
    symbol: 'DXY',
    baseAsset: 'DXY',
    quoteAsset: 'USD',
    description: 'US Dollar Index',
    category: 'forex',
    exchange: 'ICE',
    source: 'yahoo',
    providerSymbol: 'DX-Y.NYB',
    keywords: ['dollar index', 'dxy', 'usd', 'dx-y.nyb', 'forex'],
  },
  ...FOREX_PAIR_LIST.map(([sym, description]): SymbolInfo => ({
    symbol: sym,
    baseAsset: sym.slice(0, 3),
    quoteAsset: sym.slice(3, 6),
    description,
    category: 'forex',
    exchange: 'FX',
    source: 'yahoo',
    providerSymbol: `${sym}=X`,
    keywords: ['forex', 'fx', sym.slice(0, 3).toLowerCase(), sym.slice(3, 6).toLowerCase()],
  })),
];

const US_INDEX_FUTURES_AND_INDICES: SymbolInfo[] = [
  // US Index Futures (CME / CBOT)
  {
    symbol: 'NQ1!',
    baseAsset: 'NQ',
    quoteAsset: 'USD',
    description: 'E-mini Nasdaq-100 Futures',
    category: 'stocks',
    exchange: 'CME',
    source: 'yahoo',
    providerSymbol: 'NQ=F',
    keywords: ['nq', 'nq1!', 'nq=f', 'nasdaq', 'nas100', 'us100', 'futures', 'e-mini'],
  },
  {
    symbol: 'ES1!',
    baseAsset: 'ES',
    quoteAsset: 'USD',
    description: 'E-mini S&P 500 Futures',
    category: 'stocks',
    exchange: 'CME',
    source: 'yahoo',
    providerSymbol: 'ES=F',
    keywords: ['es', 'es1!', 'es=f', 'sp500', 'us500', 's&p', 's&p500', 'futures', 'e-mini'],
  },
  {
    symbol: 'YM1!',
    baseAsset: 'YM',
    quoteAsset: 'USD',
    description: 'Mini Dow Jones Futures',
    category: 'stocks',
    exchange: 'CBOT',
    source: 'yahoo',
    providerSymbol: 'YM=F',
    keywords: ['ym', 'ym1!', 'ym=f', 'dow', 'dow jones', 'us30', 'futures'],
  },
  {
    symbol: 'RTY1!',
    baseAsset: 'RTY',
    quoteAsset: 'USD',
    description: 'E-mini Russell 2000 Futures',
    category: 'stocks',
    exchange: 'CME',
    source: 'yahoo',
    providerSymbol: 'RTY=F',
    keywords: ['rty', 'rty1!', 'rty=f', 'russell', 'us2000', 'futures'],
  },
  {
    symbol: 'MNQ1!',
    baseAsset: 'MNQ',
    quoteAsset: 'USD',
    description: 'Micro E-mini Nasdaq-100 Futures',
    category: 'stocks',
    exchange: 'CME',
    source: 'yahoo',
    providerSymbol: 'MNQ=F',
    keywords: ['mnq', 'mnq1!', 'mnq=f', 'micro nasdaq', 'nq', 'futures'],
  },
  {
    symbol: 'MES1!',
    baseAsset: 'MES',
    quoteAsset: 'USD',
    description: 'Micro E-mini S&P 500 Futures',
    category: 'stocks',
    exchange: 'CME',
    source: 'yahoo',
    providerSymbol: 'MES=F',
    keywords: ['mes', 'mes1!', 'mes=f', 'micro sp500', 'es', 'futures'],
  },
  // Spot Indices
  {
    symbol: 'SPX',
    baseAsset: 'SPX',
    quoteAsset: 'USD',
    description: 'S&P 500 Index',
    category: 'stocks',
    exchange: 'INDEX',
    source: 'yahoo',
    providerSymbol: '^GSPC',
    keywords: ['s&p 500', 'sp500', 'us500', 'spx', 'index', 'chung khoan my', 'chứng khoán mỹ'],
  },
  {
    symbol: 'NDX',
    baseAsset: 'NDX',
    quoteAsset: 'USD',
    description: 'Nasdaq 100 Index',
    category: 'stocks',
    exchange: 'INDEX',
    source: 'yahoo',
    providerSymbol: '^NDX',
    keywords: ['nasdaq 100', 'nas100', 'us100', 'ndx', 'index'],
  },
  {
    symbol: 'IXIC',
    baseAsset: 'IXIC',
    quoteAsset: 'USD',
    description: 'Nasdaq Composite Index',
    category: 'stocks',
    exchange: 'INDEX',
    source: 'yahoo',
    providerSymbol: '^IXIC',
    keywords: ['nasdaq', 'composite', 'ixic', 'index'],
  },
  {
    symbol: 'DJI',
    baseAsset: 'DJI',
    quoteAsset: 'USD',
    description: 'Dow Jones Industrial Average',
    category: 'stocks',
    exchange: 'INDEX',
    source: 'yahoo',
    providerSymbol: '^DJI',
    keywords: ['dow jones', 'us30', 'dji', 'index'],
  },
  {
    symbol: 'RUT',
    baseAsset: 'RUT',
    quoteAsset: 'USD',
    description: 'Russell 2000 Index',
    category: 'stocks',
    exchange: 'INDEX',
    source: 'yahoo',
    providerSymbol: '^RUT',
    keywords: ['russell', 'us2000', 'rut', 'index'],
  },
  {
    symbol: 'VIX',
    baseAsset: 'VIX',
    quoteAsset: 'USD',
    description: 'CBOE Volatility Index',
    category: 'stocks',
    exchange: 'INDEX',
    source: 'yahoo',
    providerSymbol: '^VIX',
    keywords: ['volatility', 'fear index', 'vix', 'index'],
  },
];

const US_ETF_LIST: [string, string, string][] = [
  ['SPY', 'SPDR S&P 500 ETF Trust', 'NYSE'],
  ['QQQ', 'Invesco QQQ Trust (Nasdaq-100)', 'NASDAQ'],
  ['DIA', 'SPDR Dow Jones Industrial ETF', 'NYSE'],
  ['IWM', 'iShares Russell 2000 ETF', 'NYSE'],
  ['VOO', 'Vanguard S&P 500 ETF', 'NYSE'],
  ['VTI', 'Vanguard Total Stock Market ETF', 'NYSE'],
  ['GLD', 'SPDR Gold Shares ETF', 'NYSE'],
  ['SLV', 'iShares Silver Trust ETF', 'NYSE'],
  ['USO', 'United States Oil Fund ETF', 'NYSE'],
  ['TLT', 'iShares 20+ Year Treasury Bond ETF', 'NASDAQ'],
  ['SMH', 'VanEck Semiconductor ETF', 'NASDAQ'],
  ['ARKK', 'ARK Innovation ETF', 'NYSE'],
  ['XLF', 'Financial Select Sector SPDR', 'NYSE'],
  ['XLE', 'Energy Select Sector SPDR', 'NYSE'],
  ['XLK', 'Technology Select Sector SPDR', 'NYSE'],
  ['SOXL', 'Direxion Daily Semiconductor Bull 3X', 'NYSE'],
  ['TQQQ', 'ProShares UltraPro QQQ 3X', 'NASDAQ'],
  ['SQQQ', 'ProShares UltraPro Short QQQ 3X', 'NASDAQ'],
];

const US_EQUITY_LIST: [string, string, string][] = [
  ['AAPL', 'Apple Inc.', 'NASDAQ'],
  ['MSFT', 'Microsoft Corporation', 'NASDAQ'],
  ['NVDA', 'NVIDIA Corporation', 'NASDAQ'],
  ['AMZN', 'Amazon.com Inc.', 'NASDAQ'],
  ['GOOGL', 'Alphabet Inc. (Class A)', 'NASDAQ'],
  ['GOOG', 'Alphabet Inc. (Class C)', 'NASDAQ'],
  ['META', 'Meta Platforms Inc.', 'NASDAQ'],
  ['TSLA', 'Tesla Inc.', 'NASDAQ'],
  ['BRK-B', 'Berkshire Hathaway Inc. (B)', 'NYSE'],
  ['AVGO', 'Broadcom Inc.', 'NASDAQ'],
  ['TSM', 'Taiwan Semiconductor Mfg.', 'NYSE'],
  ['LLY', 'Eli Lilly and Company', 'NYSE'],
  ['WMT', 'Walmart Inc.', 'NYSE'],
  ['JPM', 'JPMorgan Chase & Co.', 'NYSE'],
  ['V', 'Visa Inc.', 'NYSE'],
  ['MA', 'Mastercard Incorporated', 'NYSE'],
  ['UNH', 'UnitedHealth Group Inc.', 'NYSE'],
  ['XOM', 'Exxon Mobil Corporation', 'NYSE'],
  ['CVX', 'Chevron Corporation', 'NYSE'],
  ['ORCL', 'Oracle Corporation', 'NYSE'],
  ['COST', 'Costco Wholesale Corporation', 'NASDAQ'],
  ['HD', 'The Home Depot Inc.', 'NYSE'],
  ['PG', 'Procter & Gamble Co.', 'NYSE'],
  ['JNJ', 'Johnson & Johnson', 'NYSE'],
  ['NFLX', 'Netflix Inc.', 'NASDAQ'],
  ['AMD', 'Advanced Micro Devices Inc.', 'NASDAQ'],
  ['INTC', 'Intel Corporation', 'NASDAQ'],
  ['QCOM', 'Qualcomm Incorporated', 'NASDAQ'],
  ['MU', 'Micron Technology Inc.', 'NASDAQ'],
  ['ARM', 'Arm Holdings plc', 'NASDAQ'],
  ['PLTR', 'Palantir Technologies Inc.', 'NASDAQ'],
  ['CRM', 'Salesforce Inc.', 'NYSE'],
  ['ADBE', 'Adobe Inc.', 'NASDAQ'],
  ['CSCO', 'Cisco Systems Inc.', 'NASDAQ'],
  ['IBM', 'IBM Corporation', 'NYSE'],
  ['TXN', 'Texas Instruments Inc.', 'NASDAQ'],
  ['AMAT', 'Applied Materials Inc.', 'NASDAQ'],
  ['LRCX', 'Lam Research Corporation', 'NASDAQ'],
  ['KLAC', 'KLA Corporation', 'NASDAQ'],
  ['SNPS', 'Synopsys Inc.', 'NASDAQ'],
  ['PANW', 'Palo Alto Networks Inc.', 'NASDAQ'],
  ['CRWD', 'CrowdStrike Holdings Inc.', 'NASDAQ'],
  ['NOW', 'ServiceNow Inc.', 'NYSE'],
  ['SNOW', 'Snowflake Inc.', 'NYSE'],
  ['DDOG', 'Datadog Inc.', 'NASDAQ'],
  ['NET', 'Cloudflare Inc.', 'NYSE'],
  ['SHOP', 'Shopify Inc.', 'NYSE'],
  ['UBER', 'Uber Technologies Inc.', 'NYSE'],
  ['ABNB', 'Airbnb Inc.', 'NASDAQ'],
  ['BKNG', 'Booking Holdings Inc.', 'NASDAQ'],
  ['DIS', 'The Walt Disney Company', 'NYSE'],
  ['NKE', 'NIKE Inc.', 'NYSE'],
  ['SBUX', 'Starbucks Corporation', 'NASDAQ'],
  ['MCD', 'McDonald\'s Corporation', 'NYSE'],
  ['KO', 'The Coca-Cola Company', 'NYSE'],
  ['PEP', 'PepsiCo Inc.', 'NASDAQ'],
  ['BA', 'The Boeing Company', 'NYSE'],
  ['CAT', 'Caterpillar Inc.', 'NYSE'],
  ['GE', 'GE Aerospace', 'NYSE'],
  ['LMT', 'Lockheed Martin Corp.', 'NYSE'],
  ['RTX', 'RTX Corporation', 'NYSE'],
  ['GS', 'Goldman Sachs Group Inc.', 'NYSE'],
  ['MS', 'Morgan Stanley', 'NYSE'],
  ['BAC', 'Bank of America Corp.', 'NYSE'],
  ['WFC', 'Wells Fargo & Company', 'NYSE'],
  ['C', 'Citigroup Inc.', 'NYSE'],
  ['BLK', 'BlackRock Inc.', 'NYSE'],
  ['PYPL', 'PayPal Holdings Inc.', 'NASDAQ'],
  ['XYZ', 'Block Inc.', 'NYSE'],
  ['COIN', 'Coinbase Global Inc.', 'NASDAQ'],
  ['MSTR', 'MicroStrategy / Strategy Inc.', 'NASDAQ'],
  ['HOOD', 'Robinhood Markets Inc.', 'NASDAQ'],
  ['SOFI', 'SoFi Technologies Inc.', 'NASDAQ'],
  ['RIVN', 'Rivian Automotive Inc.', 'NASDAQ'],
  ['LCID', 'Lucid Group Inc.', 'NASDAQ'],
  ['F', 'Ford Motor Company', 'NYSE'],
  ['GM', 'General Motors Company', 'NYSE'],
  ['BABA', 'Alibaba Group Holding', 'NYSE'],
  ['PDD', 'PDD Holdings Inc.', 'NASDAQ'],
  ['NIO', 'NIO Inc.', 'NYSE'],
  ['PFE', 'Pfizer Inc.', 'NYSE'],
  ['MRK', 'Merck & Co. Inc.', 'NYSE'],
  ['ABBV', 'AbbVie Inc.', 'NYSE'],
  ['TMO', 'Thermo Fisher Scientific', 'NYSE'],
  ['NVO', 'Novo Nordisk A/S', 'NYSE'],
  ['SMCI', 'Super Micro Computer Inc.', 'NASDAQ'],
  ['DELL', 'Dell Technologies Inc.', 'NYSE'],
  ['APP', 'AppLovin Corporation', 'NASDAQ'],
  ['RDDT', 'Reddit Inc.', 'NYSE'],
  ['RKLB', 'Rocket Lab USA Inc.', 'NASDAQ'],
  ['IONQ', 'IonQ Inc.', 'NYSE'],
  ['ASTS', 'AST SpaceMobile Inc.', 'NASDAQ'],
  ['GME', 'GameStop Corp.', 'NYSE'],
  ['AMC', 'AMC Entertainment Holdings', 'NYSE'],
  ['ASML', 'ASML Holding N.V.', 'NASDAQ'],
  ['MRVL', 'Marvell Technology Inc.', 'NASDAQ'],
  ['ON', 'ON Semiconductor Corp.', 'NASDAQ'],
  ['ANET', 'Arista Networks Inc.', 'NYSE'],
  ['INTU', 'Intuit Inc.', 'NASDAQ'],
  ['ADP', 'Automatic Data Processing', 'NASDAQ'],
  ['ISRG', 'Intuitive Surgical Inc.', 'NASDAQ'],
  ['SYK', 'Stryker Corporation', 'NYSE'],
  ['BSX', 'Boston Scientific Corp.', 'NYSE'],
  ['GILD', 'Gilead Sciences Inc.', 'NASDAQ'],
  ['AMGN', 'Amgen Inc.', 'NASDAQ'],
  ['COP', 'ConocoPhillips', 'NYSE'],
  ['SLB', 'Schlumberger Limited', 'NYSE'],
  ['OXY', 'Occidental Petroleum Corp.', 'NYSE'],
  ['UPS', 'United Parcel Service Inc.', 'NYSE'],
  ['FDX', 'FedEx Corporation', 'NYSE'],
  ['DE', 'Deere & Company', 'NYSE'],
  ['HON', 'Honeywell International Inc.', 'NASDAQ'],
  ['MMM', '3M Company', 'NYSE'],
  ['TGT', 'Target Corporation', 'NYSE'],
  ['LOW', 'Lowe\'s Companies Inc.', 'NYSE'],
  ['CMG', 'Chipotle Mexican Grill Inc.', 'NYSE'],
  ['SPOT', 'Spotify Technology S.A.', 'NYSE'],
  ['ROKU', 'Roku Inc.', 'NASDAQ'],
  ['RBLX', 'Roblox Corporation', 'NYSE'],
  ['SNAP', 'Snap Inc.', 'NYSE'],
  ['PINS', 'Pinterest Inc.', 'NYSE'],
  ['ZM', 'Zoom Communications Inc.', 'NASDAQ'],
  ['DOCU', 'DocuSign Inc.', 'NASDAQ'],
  ['OKTA', 'Okta Inc.', 'NASDAQ'],
  ['ZS', 'Zscaler Inc.', 'NASDAQ'],
  ['TEAM', 'Atlassian Corporation', 'NASDAQ'],
  ['MDB', 'MongoDB Inc.', 'NASDAQ'],
  ['DKNG', 'DraftKings Inc.', 'NASDAQ'],
  ['MAR', 'Marriott International Inc.', 'NASDAQ'],
  ['HLT', 'Hilton Worldwide Holdings', 'NYSE'],
  ['DAL', 'Delta Air Lines Inc.', 'NYSE'],
  ['UAL', 'United Airlines Holdings', 'NASDAQ'],
  ['AAL', 'American Airlines Group Inc.', 'NASDAQ'],
];

export const US_STOCK_SYMBOLS: SymbolInfo[] = [
  ...US_INDEX_FUTURES_AND_INDICES,
  ...US_ETF_LIST.map(([symbol, description, exchange]): SymbolInfo => ({
    symbol,
    baseAsset: symbol,
    quoteAsset: 'USD',
    description,
    category: 'stocks',
    exchange,
    source: 'yahoo',
    providerSymbol: symbol,
    keywords: ['etf', 'us', 'chung khoan my', 'chứng khoán mỹ'],
  })),
  ...US_EQUITY_LIST.map(([symbol, description, exchange]): SymbolInfo => ({
    symbol,
    baseAsset: symbol,
    quoteAsset: 'USD',
    description,
    category: 'stocks',
    exchange,
    source: 'yahoo',
    providerSymbol: symbol,
    keywords: ['stock', 'us', 'chung khoan my', 'chứng khoán mỹ'],
  })),
];

export const SYMBOL_ALIASES: Record<string, string> = {
  NQ: 'NQ1!',
  ES: 'ES1!',
  YM: 'YM1!',
  RTY: 'RTY1!',
  MNQ: 'MNQ1!',
  MES: 'MES1!',
  GOLD: 'XAUUSD',
  'FXCM:XAUUSD': 'XAUUSD.FXCM',
  SILVER: 'XAGUSD',
  WTI: 'USOIL',
  BRENT: 'UKOIL',
  OIL: 'USOIL',
  NAS100: 'NQ1!',
  US100: 'NQ1!',
  US500: 'ES1!',
  SP500: 'ES1!',
  US30: 'YM1!',
  US2000: 'RTY1!',
  'GC=F': 'GC1!',
  'SI=F': 'XAGUSD',
  'CL=F': 'USOIL',
  'BZ=F': 'UKOIL',
  'PL=F': 'XPTUSD',
  'PA=F': 'XPDUSD',
  'HG=F': 'COPPER',
  'NG=F': 'NGAS',
  'RB=F': 'RBOB',
  'HO=F': 'HOIL',
  'NQ=F': 'NQ1!',
  'ES=F': 'ES1!',
  'YM=F': 'YM1!',
  'RTY=F': 'RTY1!',
  'MNQ=F': 'MNQ1!',
  'MES=F': 'MES1!',
  'DX-Y.NYB': 'DXY',
  '^GSPC': 'SPX',
  '^NDX': 'NDX',
  '^IXIC': 'IXIC',
  '^DJI': 'DJI',
  '^RUT': 'RUT',
  '^VIX': 'VIX',
};

export const STATIC_MARKET_SYMBOLS: SymbolInfo[] = [
  ...COMMODITY_SYMBOLS,
  ...FOREX_SYMBOLS,
  ...US_STOCK_SYMBOLS,
];

const STATIC_PROVIDER_MAP = new Map<string, SymbolInfo>();
const registry = new Map<string, SymbolInfo>();

for (const info of FALLBACK_SYMBOLS) {
  registry.set(info.symbol.toUpperCase(), info);
}
for (const info of STATIC_MARKET_SYMBOLS) {
  registry.set(info.symbol.toUpperCase(), info);
  STATIC_PROVIDER_MAP.set(info.providerSymbol.toUpperCase(), info);
}

// Load persisted custom symbols (e.g. dynamically searched US stocks)
function loadCustomSymbols(): SymbolInfo[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_SYMBOLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SymbolInfo[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s) => s && typeof s.symbol === 'string' && typeof s.providerSymbol === 'string');
  } catch {
    return [];
  }
}

const persistedCustomMap = new Map<string, SymbolInfo>();
for (const info of loadCustomSymbols()) {
  const key = info.symbol.toUpperCase();
  if (!registry.has(key)) {
    registry.set(key, info);
  }
  persistedCustomMap.set(key, info);
}

function saveCustomSymbols() {
  try {
    if (typeof localStorage === 'undefined') return;
    const arr = Array.from(persistedCustomMap.values()).slice(-200);
    localStorage.setItem(CUSTOM_SYMBOLS_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

export function getPersistedCustomSymbols(): SymbolInfo[] {
  return Array.from(persistedCustomMap.values());
}

export function replacePersistedCustomSymbols(symbols: SymbolInfo[]): void {
  if (!Array.isArray(symbols)) return;
  persistedCustomMap.clear();
  for (const info of symbols) {
    if (!info || typeof info.symbol !== 'string' || typeof info.providerSymbol !== 'string') {
      continue;
    }
    const key = info.symbol.toUpperCase();
    registry.set(key, info);
    if (!STATIC_PROVIDER_MAP.has(info.providerSymbol.toUpperCase())) {
      persistedCustomMap.set(key, info);
    }
  }
  saveCustomSymbols();
}

export function mergePersistedCustomSymbols(symbols: SymbolInfo[]): void {
  if (!Array.isArray(symbols) || symbols.length === 0) return;
  let changed = false;
  for (const info of symbols) {
    if (!info || typeof info.symbol !== 'string' || typeof info.providerSymbol !== 'string') {
      continue;
    }
    const key = info.symbol.toUpperCase();
    registry.set(key, info);
    if (!STATIC_PROVIDER_MAP.has(info.providerSymbol.toUpperCase())) {
      const prev = persistedCustomMap.get(key);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(info)) {
        persistedCustomMap.set(key, info);
        changed = true;
      }
    }
  }
  if (changed) {
    saveCustomSymbols();
  }
}

export function findStaticByProviderSymbol(providerSymbol: string): SymbolInfo | undefined {
  return STATIC_PROVIDER_MAP.get(providerSymbol.toUpperCase());
}

export function registerSymbol(info: SymbolInfo, persistCustom = false): void {
  const key = info.symbol.toUpperCase();
  registry.set(key, info);
  if (persistCustom && !STATIC_PROVIDER_MAP.has(info.providerSymbol.toUpperCase())) {
    persistedCustomMap.set(key, info);
    saveCustomSymbols();
    emitExternalSettingChange();
  }
}

export function hasRegisteredSymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  return registry.has(upper) || Boolean(SYMBOL_ALIASES[upper]);
}

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

const FOREX_REGEX =
  /^(EUR|GBP|USD|JPY|CHF|AUD|CAD|NZD)(EUR|GBP|USD|JPY|CHF|AUD|CAD|NZD|VND|CNH|SGD|HKD|KRW|THB|MXN|TRY|ZAR|INR|PLN|SEK|NOK)$/;

const SPOT_QUOTE_REGEX =
  /(USDT|USDC|FDUSD|BUSD|TUSD|USD1|BTC|ETH|BNB|TRY|EUR|JPY|BRL|ARS|IDR|THB|ZAR|MXN|COP|KZT|AED|RLUSD|USDS|EURI|XRP|SOL|USD)$/;

export function getSymbolInfo(symbol: string): SymbolInfo {
  const rawUpper = symbol.trim().toUpperCase();
  const aliased = SYMBOL_ALIASES[rawUpper] ?? rawUpper;

  const hit = registry.get(aliased);
  if (hit) return hit;

  const staticByProv = STATIC_PROVIDER_MAP.get(rawUpper);
  if (staticByProv) return staticByProv;

  // Binance USD-M perpetual with .P suffix
  if (aliased.endsWith('.P')) {
    const providerSymbol = aliased.slice(0, -2);
    const quoteMatch = providerSymbol.match(/(USDT|USDC|USD1|BTC|U)$/);
    const quoteAsset = quoteMatch ? quoteMatch[1] : 'USDT';
    const baseAsset = providerSymbol.slice(0, providerSymbol.length - quoteAsset.length) || providerSymbol;
    return {
      symbol: aliased,
      baseAsset,
      quoteAsset,
      description: `${baseAsset} / ${quoteAsset} Perpetual`,
      category: 'futures',
      exchange: 'BINANCE PERP',
      source: 'binance_fapi',
      providerSymbol,
      contractType: 'PERPETUAL',
    };
  }

  // Binance COIN-M perpetual / delivery
  if (aliased.endsWith('_PERP') || /USD_\d{6}$/.test(aliased)) {
    const baseAsset = aliased.split('USD_')[0] || aliased;
    return {
      symbol: aliased,
      baseAsset,
      quoteAsset: 'USD',
      description: `${baseAsset} COIN-M Futures`,
      category: 'futures',
      exchange: 'BINANCE COIN-M',
      source: 'binance_dapi',
      providerSymbol: aliased,
    };
  }

  // Binance USD-M delivery
  if (/(USDT|USDC)_\d{6}$/.test(aliased)) {
    const m = aliased.match(/^(.+?)(USDT|USDC)_(\d{6})$/);
    return {
      symbol: aliased,
      baseAsset: m?.[1] ?? aliased,
      quoteAsset: m?.[2] ?? 'USDT',
      description: `${m?.[1] ?? aliased} Quarterly Futures (${m?.[3] ?? ''})`,
      category: 'futures',
      exchange: 'BINANCE FUTURES',
      source: 'binance_fapi',
      providerSymbol: aliased,
    };
  }

  // Yahoo forex pair format
  if (aliased.endsWith('=X')) {
    const clean = aliased.slice(0, -2);
    return {
      symbol: aliased,
      baseAsset: clean.slice(0, 3),
      quoteAsset: clean.slice(3, 6) || 'USD',
      description: `${clean.slice(0, 3)} / ${clean.slice(3, 6) || 'USD'}`,
      category: 'forex',
      exchange: 'FX',
      source: 'yahoo',
      providerSymbol: aliased,
    };
  }

  // Yahoo futures format
  if (aliased.endsWith('=F')) {
    const base = aliased.slice(0, -2);
    return {
      symbol: aliased,
      baseAsset: base,
      quoteAsset: 'USD',
      description: `${base} Futures`,
      category: 'commodities',
      exchange: 'FUTURES',
      source: 'yahoo',
      providerSymbol: aliased,
    };
  }

  // Yahoo index format
  if (aliased.startsWith('^')) {
    const base = aliased.slice(1);
    return {
      symbol: aliased,
      baseAsset: base,
      quoteAsset: 'USD',
      description: `${base} Index`,
      category: 'stocks',
      exchange: 'INDEX',
      source: 'yahoo',
      providerSymbol: aliased,
    };
  }

  // 6-letter forex pair
  if (aliased.length === 6 && FOREX_REGEX.test(aliased)) {
    return {
      symbol: aliased,
      baseAsset: aliased.slice(0, 3),
      quoteAsset: aliased.slice(3, 6),
      description: `${aliased.slice(0, 3)} / ${aliased.slice(3, 6)}`,
      category: 'forex',
      exchange: 'FX',
      source: 'yahoo',
      providerSymbol: `${aliased}=X`,
    };
  }

  // Binance Spot symbol heuristic (length >= 5 and ends with known spot quote asset)
  if (aliased.length >= 5 && SPOT_QUOTE_REGEX.test(aliased) && !aliased.includes('-')) {
    const m = aliased.match(SPOT_QUOTE_REGEX);
    const quoteAsset = m?.[1] ?? 'USDT';
    const baseAsset = aliased.slice(0, aliased.length - quoteAsset.length) || aliased;
    return {
      symbol: aliased,
      baseAsset,
      quoteAsset,
      description: `${baseAsset} / ${quoteAsset}`,
      category: 'spot',
      exchange: 'BINANCE',
      source: 'binance_spot',
      providerSymbol: aliased,
    };
  }

  // Default: US Stock / ETF on Yahoo Finance
  return {
    symbol: aliased,
    baseAsset: aliased,
    quoteAsset: 'USD',
    description: `${aliased} (US Equity)`,
    category: 'stocks',
    exchange: 'US',
    source: 'yahoo',
    providerSymbol: aliased,
  };
}

export function resolveUserSymbolInput(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return '';

  let prefix = '';
  let body = trimmed;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    prefix = parts[0]?.trim() ?? '';
    body = parts.slice(1).join(':').trim();
  }

  // Preserve valid ticker punctuation: .P, !, -, =, ^, _
  body = body.replace(/[^A-Z0-9.!=\-^_]/g, '');
  if (!body) return '';

  // Explicit FXCM prefix: route to .FXCM variant when registered (e.g. FXCM:XAUUSD -> XAUUSD.FXCM)
  if (prefix === 'FXCM' && registry.has(`${body}.FXCM`)) {
    return `${body}.FXCM`;
  }

  // Alias match first (e.g. NQ -> NQ1!, GOLD -> XAUUSD, GC=F -> XAUUSD)
  if (SYMBOL_ALIASES[body]) {
    return SYMBOL_ALIASES[body];
  }

  // Already registered (static, Binance catalog, or custom)
  if (registry.has(body)) {
    return body;
  }

  // Static provider symbol match (e.g. EURUSD=X -> EURUSD)
  const byProvider = STATIC_PROVIDER_MAP.get(body);
  if (byProvider) {
    return byProvider.symbol;
  }

  // Explicit BINANCE prefix: append USDT only when bare ticker without quote/suffix
  if (prefix.startsWith('BINANCE')) {
    if (body.endsWith('.P') || body.endsWith('_PERP') || /_\d{6}$/.test(body)) {
      return body;
    }
    if (SPOT_QUOTE_REGEX.test(body) && body.length >= 5) {
      return body;
    }
    return `${body}USDT`;
  }

  // Keep explicit forex, futures, index, and delivery formats
  if (
    body.endsWith('.P') ||
    body.endsWith('_PERP') ||
    body.endsWith('=X') ||
    body.endsWith('=F') ||
    body.endsWith('!') ||
    body.startsWith('^') ||
    /_\d{6}$/.test(body) ||
    body.includes('-')
  ) {
    return body;
  }

  if (body.length === 6 && FOREX_REGEX.test(body)) {
    return body;
  }

  // If exchange prefix is stock/fx/futures, keep exact body
  if (
    prefix === 'NASDAQ' ||
    prefix === 'NYSE' ||
    prefix === 'AMEX' ||
    prefix === 'ARCA' ||
    prefix === 'FX' ||
    prefix === 'OANDA' ||
    prefix === 'COMEX' ||
    prefix === 'NYMEX' ||
    prefix === 'CME' ||
    prefix === 'CME_MINI' ||
    prefix === 'CBOT' ||
    prefix === 'ICE'
  ) {
    return body;
  }

  // Otherwise leave as-is (supports US stock tickers like AAPL, NVDA, V, C, F, and crypto pairs like BTCUSDT)
  return body;
}

export function getSymbolBadgeColor(info: SymbolInfo): string {
  if (info.category === 'commodities') {
    if (info.symbol === 'XAUUSD' || info.baseAsset === 'XAU') return '#D4A017';
    if (info.symbol === 'XAGUSD' || info.baseAsset === 'XAG') return '#8E99A2';
    if (info.symbol === 'USOIL' || info.symbol === 'UKOIL' || info.symbol === 'HOIL') return '#3E4652';
    if (info.symbol === 'NGAS') return '#0288D1';
    if (info.symbol === 'COPPER') return '#B87333';
    return '#C58B2A';
  }
  if (info.category === 'forex') {
    return info.symbol === 'DXY' ? '#0F766E' : '#089981';
  }
  if (info.category === 'stocks') {
    if (info.symbol.endsWith('1!')) return '#7E57C2';
    if (info.exchange === 'INDEX') return '#5C6BC0';
    return '#2962FF';
  }
  if (info.category === 'futures') {
    return COIN_COLORS[info.baseAsset] ?? '#F2A900';
  }
  return COIN_COLORS[info.baseAsset] ?? '#2962FF';
}

export function getSymbolBadgeText(info: SymbolInfo): string {
  if (info.symbol === 'XAUUSD' || info.baseAsset === 'XAU') return 'Au';
  if (info.symbol === 'XAGUSD') return 'Ag';
  if (info.symbol === 'XPTUSD') return 'Pt';
  if (info.symbol === 'XPDUSD') return 'Pd';
  if (info.symbol === 'USOIL') return 'WTI';
  if (info.symbol === 'UKOIL') return 'BR';
  if (info.symbol === 'DXY') return '$';
  if (info.category === 'forex') return info.baseAsset.slice(0, 2);
  if (info.symbol.endsWith('1!')) return info.baseAsset.slice(0, 2);
  if (info.symbol.length <= 4 && info.category === 'stocks') return info.symbol.slice(0, 2);
  return info.baseAsset.slice(0, 1);
}
