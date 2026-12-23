# TradeView (`v1.0.0`)

A TradingView Supercharts-inspired crypto charting web application built with **React 19 + TypeScript + Vite + Tailwind CSS + Lightweight Charts v5**, powered by live **Binance REST & WebSocket** market data.

## Features

- **TradingView-faithful layout & icons**: Dark/Light theme, 4px panel gutters, exact toolbar placement, custom SVG tool icons, tabular price typography.
- **Realtime Crypto Charts**: Live Binance kline streams with auto-fallback (`data-api.binance.vision` + demo simulator if offline), infinite scroll historical loading, candle countdown timer, `% / log / auto` scales, and date range shortcuts (`1D`–`All`).
- **Chart Styles**: Bars, Candles, Hollow Candles, Line, Area, Heikin Ashi.
- **Timeframes**: `1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `12h`, `1D`, `3D`, `1W`, `1M`.
- **Technical Indicators**:
  - Overlays: `SMA`, `EMA`, `Bollinger Bands`, `VWAP`, `Volume`.
  - Oscillators (native sub-panes): `RSI`, `MACD`.
  - Hover eye/settings/remove controls and inline parameter editor.
- **Interactive Drawing Tools**: Trend Line, Ray, Extended Line, Horizontal Line, Vertical Line, Fibonacci Retracement, Rectangle, Text, Measure ruler, Weak Magnet, Stay in Drawing Mode, Lock/Hide, Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), and inline style toolbar.
- **Multi-Chart Layouts**: `1`, `2V`, `2H`, and `2×2` with optional crosshair sync.
- **Right Sidebar**: Live Watchlist with flash animations & Symbol Details, Price Alerts (with chart lines, sound chime & toast), Order Ticket, and Object Tree.
- **Paper Trading**: `$100,000` simulated account with Market/Limit orders, TP/SL auto-execution, instant chart `SELL`/`BUY` buttons, Entry/TP/SL lines on chart, Positions, Open Orders, and Trade History.

## Development

```bash
npm install
npm run dev
npm run build
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `/` | Open Symbol Search |
| `Alt + T` | Trend Line |
| `Alt + H` | Horizontal Line |
| `Alt + F` | Fibonacci Retracement |
| `Alt + A` | Create Price Alert |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo drawing |
| `Delete` | Delete selected drawing |
| `Esc` | Crosshair / Cancel draft |
