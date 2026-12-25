export interface PineTemplateItem {
  id: string;
  name: string;
  description: string;
  code: string;
}

export interface CommunityPineScript {
  id: string;
  name: string;
  author: string;
  likes: string;
  sections: ('editors_picks' | 'top' | 'trending')[];
  badge?: 'NEW' | 'UPDATED';
  description: string;
  code: string;
}

export const DEFAULT_BLANK_INDICATOR_CODE = `//@version=5
indicator("My Indicator", overlay=true)

length = input.int(20, title="Length", minval=1)
src = input.source(close, title="Source")
ma = ta.ema(src, length)

plot(ma, title="EMA", color=color.blue, linewidth=2)
`;

export const DEFAULT_BLANK_STRATEGY_CODE = `//@version=5
strategy("My Strategy", overlay=true)

fastLen = input.int(9, title="Fast EMA", minval=1)
slowLen = input.int(21, title="Slow EMA", minval=1)

fastMA = ta.ema(close, fastLen)
slowMA = ta.ema(close, slowLen)

longCond = ta.crossover(fastMA, slowMA)
shortCond = ta.crossunder(fastMA, slowMA)

if longCond
    strategy.entry("Long", strategy.long)
if shortCond
    strategy.entry("Short", strategy.short)

plot(fastMA, title="Fast EMA", color=color.green, linewidth=2)
plot(slowMA, title="Slow EMA", color=color.red, linewidth=2)
`;

export const PINE_TEMPLATES: PineTemplateItem[] = [
  {
    id: 'blank-indicator',
    name: 'Blank Indicator (EMA)',
    description: 'Simple overlay EMA template to start coding from scratch.',
    code: DEFAULT_BLANK_INDICATOR_CODE,
  },
  {
    id: 'ema-cross-signals',
    name: 'EMA Crossover Signals',
    description: 'Fast & slow EMA with Buy/Sell triangle signals.',
    code: `//@version=5
indicator("EMA Cross Signals", overlay=true)

fastLen = input.int(9, title="Fast Length", minval=1)
slowLen = input.int(21, title="Slow Length", minval=1)

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)

buy = ta.crossover(fast, slow)
sell = ta.crossunder(fast, slow)

plot(fast, title="Fast EMA", color=color.green, linewidth=2)
plot(slow, title="Slow EMA", color=color.orange, linewidth=2)
plotshape(buy, title="Buy", style=shape.triangleup, location=location.belowbar, color=color.green, text="BUY")
plotshape(sell, title="Sell", style=shape.triangledown, location=location.abovebar, color=color.red, text="SELL")
`,
  },
  {
    id: 'rsi-zones',
    name: 'RSI Overbought / Oversold',
    description: 'Sub-pane RSI oscillator with 70 / 50 / 30 levels and dynamic coloring.',
    code: `//@version=5
indicator("Custom RSI Zones", overlay=false)

len = input.int(14, title="RSI Length", minval=1)
ob = input.int(70, title="Overbought")
os = input.int(30, title="Oversold")

rsiVal = ta.rsi(close, len)
rsiCol = rsiVal >= ob ? color.red : rsiVal <= os ? color.green : color.purple

plot(rsiVal, title="RSI", color=rsiCol, linewidth=2)
hline(ob, title="Overbought", color=color.red, linestyle=hline.style_dashed)
hline(50, title="Mid", color=color.gray, linestyle=hline.style_dotted)
hline(os, title="Oversold", color=color.green, linestyle=hline.style_dashed)
`,
  },
  {
    id: 'supertrend-signals',
    name: 'SuperTrend Overlay',
    description: 'ATR-based trend trailing line with direction flip markers.',
    code: `//@version=5
indicator("Custom SuperTrend", overlay=true)

factor = input.float(3.0, title="Multiplier", minval=0.5, step=0.1)
atrLen = input.int(10, title="ATR Period", minval=1)

[st, dir] = ta.supertrend(factor, atrLen)
stColor = dir < 0 ? color.green : color.red

buy = ta.crossunder(dir, 0)
sell = ta.crossover(dir, 0)

plot(st, title="SuperTrend", color=stColor, linewidth=2)
plotshape(buy, title="Buy", style=shape.arrowup, location=location.belowbar, color=color.green, text="Long")
plotshape(sell, title="Sell", style=shape.arrowdown, location=location.abovebar, color=color.red, text="Short")
`,
  },
  {
    id: 'macd-momentum',
    name: 'MACD Histogram',
    description: 'Classic MACD line, signal line, and colored momentum histogram.',
    code: `//@version=5
indicator("Custom MACD", overlay=false)

fastLen = input.int(12, title="Fast Length")
slowLen = input.int(26, title="Slow Length")
sigLen = input.int(9, title="Signal Length")

[macdLine, signalLine, hist] = ta.macd(close, fastLen, slowLen, sigLen)
histColor = hist >= 0 ? (hist >= hist[1] ? color.teal : color.aqua) : (hist <= hist[1] ? color.red : color.orange)

plot(hist, title="Histogram", style=plot.style_histogram, color=histColor)
plot(macdLine, title="MACD", color=color.blue, linewidth=2)
plot(signalLine, title="Signal", color=color.orange, linewidth=1)
hline(0, title="Zero", color=color.gray, linestyle=hline.style_dashed)
`,
  },
  {
    id: 'ma-cross-strategy',
    name: 'MA Cross Strategy',
    description: 'Backtestable EMA crossover strategy with entry markers and trade stats.',
    code: DEFAULT_BLANK_STRATEGY_CODE,
  },
];

export const COMMUNITY_PINE_SCRIPTS: CommunityPineScript[] = [
  {
    id: 'squeeze-momentum',
    name: 'Squeeze Momentum Indicator [LazyBear]',
    author: 'LazyBear',
    likes: '98.4K',
    sections: ['editors_picks', 'top'],
    description: 'Detects volatility squeezes using Bollinger Bands inside Keltner Channels with linear regression momentum histogram.',
    code: `//@version=5
indicator("Squeeze Momentum [LazyBear]", overlay=false)

length = input.int(20, title="BB Length")
mult = input.float(2.0, title="BB MultFactor", step=0.1)
lengthKC = input.int(20, title="KC Length")
multKC = input.float(1.5, title="KC MultFactor", step=0.1)

avgHHLL = (ta.highest(high, lengthKC) + ta.lowest(low, lengthKC)) / 2
midVal = (avgHHLL + ta.sma(close, lengthKC)) / 2
val = ta.linreg(close - midVal, lengthKC, 0)

bcol = val > 0 ? (val > nz(val[1]) ? color.lime : color.green) : (val < nz(val[1]) ? color.red : color.maroon)

[basis, upperBB, lowerBB] = ta.bb(close, length, mult)
[maKC, upperKC, lowerKC] = ta.kc(close, lengthKC, multKC)
sqzOn = lowerBB > lowerKC and upperBB < upperKC

plot(val, title="Momentum", style=plot.style_histogram, color=bcol, linewidth=3)
plot(0, title="Squeeze Dot", style=plot.style_circles, color=sqzOn ? color.red : color.green, linewidth=2)
`,
  },
  {
    id: 'ut-bot-alerts',
    name: 'UT Bot Alerts',
    author: 'QuantNomad',
    likes: '74.1K',
    sections: ['top', 'trending'],
    badge: 'UPDATED',
    description: 'ATR-trailing stop system generating clean Buy and Sell alert signals on trend flips.',
    code: `//@version=5
indicator("UT Bot Alerts", overlay=true)

keyVal = input.float(1.0, title="Key Value (Sensitivity)", minval=0.1, step=0.1)
atrLen = input.int(10, title="ATR Period", minval=1)

xATR = ta.atr(atrLen)
nLoss = keyVal * xATR
src = close

var float xATRTrailingStop = 0.0
prevStop = nz(xATRTrailingStop[1], 0.0)
xATRTrailingStop := src > prevStop and src[1] > prevStop ? math.max(prevStop, src - nLoss) : src < prevStop and src[1] < prevStop ? math.min(prevStop, src + nLoss) : src > prevStop ? src - nLoss : src + nLoss

buy = ta.crossover(src, xATRTrailingStop)
sell = ta.crossunder(src, xATRTrailingStop)

plot(xATRTrailingStop, title="Trailing Stop", color=close > xATRTrailingStop ? color.green : color.red, linewidth=2)
plotshape(buy, title="UT Buy", style=shape.triangleup, location=location.belowbar, color=color.green, text="BUY")
plotshape(sell, title="UT Sell", style=shape.triangledown, location=location.abovebar, color=color.red, text="SELL")
`,
  },
  {
    id: 'ema-ribbon',
    name: 'EMA Ribbon (8 / 13 / 21 / 34 / 55)',
    author: 'TradeViewLabs',
    likes: '46.8K',
    sections: ['editors_picks'],
    description: 'Fibonacci exponential moving average ribbon for visualizing trend strength and pullbacks.',
    code: `//@version=5
indicator("EMA Ribbon", overlay=true)

e1 = ta.ema(close, 8)
e2 = ta.ema(close, 13)
e3 = ta.ema(close, 21)
e4 = ta.ema(close, 34)
e5 = ta.ema(close, 55)

plot(e1, title="EMA 8", color=#26A69A, linewidth=1)
plot(e2, title="EMA 13", color=#2962FF, linewidth=1)
plot(e3, title="EMA 21", color=#FDD835, linewidth=1)
plot(e4, title="EMA 34", color=#FF9800, linewidth=1)
plot(e5, title="EMA 55", color=#F23645, linewidth=2)
`,
  },
  {
    id: 'ssl-channel',
    name: 'SSL Channel',
    author: 'ErwinBeckers',
    likes: '38.2K',
    sections: ['trending'],
    description: 'Dynamic high/low SMA crossover channel highlighting trend direction reversals.',
    code: `//@version=5
indicator("SSL Channel", overlay=true)

len = input.int(10, title="Period", minval=1)
smaHigh = ta.sma(high, len)
smaLow = ta.sma(low, len)

var float hlv = 0.0
hlv := close > smaHigh ? 1.0 : close < smaLow ? -1.0 : nz(hlv[1], 1.0)

sslDown = hlv < 0 ? smaHigh : smaLow
sslUp = hlv < 0 ? smaLow : smaHigh

plot(sslDown, title="SSL Down", color=color.red, linewidth=2)
plot(sslUp, title="SSL Up", color=color.green, linewidth=2)
`,
  },
  {
    id: 'macd-ema200',
    name: 'MACD + EMA 200 Trend Filter',
    author: 'CryptoArchitect',
    likes: '52.9K',
    sections: ['top'],
    description: 'Filters MACD crossover signals using the 200-period EMA baseline trend.',
    code: `//@version=5
indicator("MACD + EMA 200 Filter", overlay=true)

emaLen = input.int(200, title="Trend EMA Length", minval=10)
trendEMA = ta.ema(close, emaLen)

[macdLine, signalLine, hist] = ta.macd(close, 12, 26, 9)

bullSig = ta.crossover(macdLine, signalLine) and close > trendEMA
bearSig = ta.crossunder(macdLine, signalLine) and close < trendEMA

plot(trendEMA, title="EMA 200", color=color.yellow, linewidth=2)
plotshape(bullSig, title="Bull Signal", style=shape.triangleup, location=location.belowbar, color=color.green, text="L")
plotshape(bearSig, title="Bear Signal", style=shape.triangledown, location=location.abovebar, color=color.red, text="S")
`,
  },
  {
    id: 'rsi-ma-cross',
    name: 'RSI + Moving Average Crossover',
    author: 'MomentumPro',
    likes: '29.5K',
    sections: ['editors_picks'],
    description: 'RSI oscillator paired with its smoothed EMA signal line for earlier momentum shifts.',
    code: `//@version=5
indicator("RSI + Signal MA", overlay=false)

rsiLen = input.int(14, title="RSI Length", minval=1)
maLen = input.int(14, title="Signal EMA Length", minval=1)

r = ta.rsi(close, rsiLen)
rMa = ta.ema(r, maLen)

plot(r, title="RSI", color=color.purple, linewidth=2)
plot(rMa, title="RSI EMA", color=color.yellow, linewidth=1)
hline(70, title="OB", color=color.red, linestyle=hline.style_dashed)
hline(30, title="OS", color=color.green, linestyle=hline.style_dashed)
`,
  },
  {
    id: 'volatility-stop-breakout',
    name: 'Volatility Stop & Breakout',
    author: 'QuantPulse',
    likes: '18.7K',
    sections: ['trending'],
    badge: 'NEW',
    description: 'Donchian breakout channel combined with an ATR volatility buffer.',
    code: `//@version=5
indicator("Volatility Breakout", overlay=true)

len = input.int(20, title="Channel Length", minval=2)
mult = input.float(1.5, title="ATR Buffer Mult", step=0.1)

hi = ta.highest(high, len)
lo = ta.lowest(low, len)
mid = (hi + lo) / 2
buf = ta.atr(14) * mult

plot(hi, title="Upper Channel", color=color.green, linewidth=1)
plot(mid, title="Mid", color=color.gray, linewidth=1)
plot(lo, title="Lower Channel", color=color.red, linewidth=1)
plotshape(close > hi[1], title="Break Up", style=shape.arrowup, location=location.belowbar, color=color.teal, text="BO")
plotshape(close < lo[1], title="Break Down", style=shape.arrowdown, location=location.abovebar, color=color.orange, text="BD")
`,
  },
  {
    id: 'dual-supertrend',
    name: 'Dual SuperTrend Confirmation',
    author: 'AlgoSignals',
    likes: '33.6K',
    sections: ['top'],
    badge: 'UPDATED',
    description: 'Combines a fast and slow SuperTrend to filter sideways chop and confirm trend direction.',
    code: `//@version=5
indicator("Dual SuperTrend", overlay=true)

fMult = input.float(2.0, title="Fast Mult", step=0.1)
fAtr = input.int(10, title="Fast ATR", minval=1)
sMult = input.float(4.0, title="Slow Mult", step=0.1)
sAtr = input.int(14, title="Slow ATR", minval=1)

[stFast, dFast] = ta.supertrend(fMult, fAtr)
[stSlow, dSlow] = ta.supertrend(sMult, sAtr)

buy = ta.crossunder(dFast, 0) and dSlow < 0
sell = ta.crossover(dFast, 0) and dSlow > 0

plot(stFast, title="Fast ST", color=dFast < 0 ? color.lime : color.red, linewidth=2)
plot(stSlow, title="Slow ST", color=dSlow < 0 ? color.teal : color.maroon, linewidth=1)
plotshape(buy, title="Confirmed Long", style=shape.triangleup, location=location.belowbar, color=color.green, text="BUY")
plotshape(sell, title="Confirmed Short", style=shape.triangledown, location=location.abovebar, color=color.red, text="SELL")
`,
  },
];

export const BUILTIN_24H_VOLUME_PINE_CODE = `//@version=6
indicator("24-hour Volume", "24H Vol", format=format.volume)

import PineCoders/getSeries/1 as gs

priceTooltip = "If the symbol's volume is expressed in base units, it is multiplied by this value to convert it into a price."
price = input.source(close, "Price Source", tooltip = priceTooltip)
currencyInput = input.string(title = "Target Currency", defval="Default", options=["Default", "USD", "EUR", "CAD", "JPY", "GBP", "HKD", "CNY", "NZD", "RUB"], display = display.none)
currency = currencyInput == "Default" ? "" : currencyInput
    
sumVolTF = switch
    timeframe.isminutes or timeframe.isseconds => "1"
    timeframe.isdaily => "5"
    => "60"

sum24hVol(src) =>
    msIn24h = 24 * 60 * 60 * 1000
    sourceValues = gs.rollOnTimeWhen(src, msIn24h)
    sourceValues.sum()
        
noVolumeError = "The data vendor doesn't provide volume data for this symbol."
if syminfo.volumetype == "tick" and syminfo.type == "crypto"
    runtime.error(noVolumeError)

var cumVol = 0.
cumVol += nz(volume)
if barstate.islast and cumVol == 0
    runtime.error(noVolumeError)
    
expr = syminfo.volumetype == "quote" ? volume : price * volume
vol24h = request.security(syminfo.tickerid, sumVolTF, sum24hVol(expr * request.currency_rate(syminfo.currency, currency)))
plot(vol24h, title = "24H Volume", style = plot.style_columns)
`;
