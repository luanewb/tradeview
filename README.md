# TradeView (`v1.0.29`)

A TradingView Supercharts-inspired multi-market charting web application built with **React 19 + TypeScript + Vite + Tailwind CSS + Lightweight Charts v5**, powered by live **Binance Spot & Futures REST/WebSocket** and **Yahoo Finance** market data.

## Features

- **TradingView-faithful layout & icons**: Dark/Light theme, 4px panel gutters, exact toolbar placement, custom SVG tool icons, tabular price typography.
- **Multi-Market Data & Search**: Full **Binance Spot** (~1,389 pairs across all quotes), **Binance Futures** USDⓈ-M & COIN-M (~868 contracts, `.P` perpetuals & TradFi perps), **Forex** (~42 pairs + `DXY`), **Commodities** (`XAUUSD` Gold, `XAGUSD` Silver, `USOIL`/`UKOIL` Crude Oil, Natural Gas, Copper, Platinum, Palladium), **US Index Futures** (`NQ1!`, `ES1!`, `YM1!`, `RTY1!`, `MNQ1!`, `MES1!`), US Indices, ETFs, 110+ top US stocks, plus live Yahoo Finance search for any US equity ticker.
- **Realtime Charts**: Live Binance Spot/Futures kline WebSocket streams + Yahoo Finance auto-polling, infinite scroll historical loading, candle countdown timer, TradingView-style timezone selector (`UTC`, `Exchange`, global cities), `% / log / auto` scales, and date range shortcuts (`1D`–`All`).
- **Chart Styles**: Bars, Candles, Hollow Candles, Line, Area, Heikin Ashi.
- **Timeframes**: `1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `12h`, `1D`, `3D`, `1W`, `1M`.
- **Technical Indicators**:
  - Overlays: `SMA`, `EMA`, `Bollinger Bands`, `VWAP`, `Volume`.
  - Oscillators (native sub-panes): `RSI`, `MACD`.
  - Hover eye/settings/remove controls and inline parameter editor.
- **Interactive Drawing Tools**: 9 Line tools (Trend Line, Ray, Info Line, Extended Line, Trend Angle, Horizontal Line, Horizontal Ray, Vertical Line, Crossline), 11 Fibonacci tools (Retracement, Trend-based Extension, Channel, Time Zone, Speed Resistance Fan, Trend-based Time, Circles, Spiral, Speed Resistance Arcs, Wedge, Pitchfan), 4 Gann tools (Box, Square Fixed, Square, Fan), Rectangle, Text, Measure ruler, Favorites toolbar, Weak Magnet, Stay in Drawing Mode, Lock/Hide, Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), inline style toolbar, and full per-level settings modal.
- **Multi-Chart Layouts**: `1`, `2V`, `2H`, and `2×2` with optional crosshair sync.
- **Right Sidebar**: Live Watchlist with flash animations & Symbol Details, Price Alerts (with chart lines, sound chime & toast), Order Ticket, and Object Tree.
- **Paper Trading**: `$100,000` simulated account with Market/Limit orders, TP/SL auto-execution, instant chart `SELL`/`BUY` buttons, Entry/TP/SL lines on chart, Positions, Open Orders, and Trade History.

## Development

```bash
npm install
npm run dev
npm run build
```

## Windows Auto-Start (`http://localhost:5173`)

Run the installer script once to start TradeView silently in the background whenever Windows boots (no console window, no browser auto-open):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
```

To remove auto-start and stop the running server:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\uninstall-autostart.ps1
```

Server logs are written to `logs/server.log`. You can also double-click `scripts/start-tradeview.vbs` anytime to start the server silently.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `/` | Open Symbol Search |
| `↑` / `↓` | Switch to previous / next symbol in Watchlist (when no drawing is selected) |
| `←` / `→` / `↑` / `↓` | Move selected drawing (1 bar horizontally / 2px vertically) |
| `Shift + ←` / `→` / `↑` / `↓` | Move selected drawing faster (10 bars horizontally / 20px vertically) |
| `Alt + T` | Trend Line |
| `Alt + H` | Horizontal Line |
| `Alt + F` | Fibonacci Retracement |
| `Alt + A` | Create Price Alert |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo drawing |
| `Delete` | Delete selected drawing |
| `Esc` | Crosshair / Cancel draft |
