import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tradeviewAccountPlugin } from './server/accountPlugin.mjs'
import { tradeviewBinanceTradePlugin } from './server/binanceTradePlugin.mjs'
import { tradeviewSnapshotPlugin } from './server/snapshotPlugin.mjs'
import { tradeviewPriceCachePlugin } from './server/priceCachePlugin.mjs'
import { tradeviewMarketIntelPlugin } from './server/marketIntelPlugin.mjs'

const yahooProxy = {
  '/api/yahoo': {
    target: 'https://query1.finance.yahoo.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/yahoo/, ''),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
    },
  },
  '/api/yahoo2': {
    target: 'https://query2.finance.yahoo.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/yahoo2/, ''),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
    },
  },
  '/api/twelvedata': {
    target: 'https://api.twelvedata.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/twelvedata/, ''),
    headers: {
      Accept: 'application/json',
    },
  },
  '/api/mt5': {
    target: 'http://127.0.0.1:8765',
    changeOrigin: true,
    ws: true,
    rewrite: (path: string) => path.replace(/^\/api\/mt5/, ''),
  },
  '/api/fxcm-rates': {
    target: 'https://rates.fxcm.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/fxcm-rates/, ''),
    headers: {
      Accept: 'application/xml, text/xml, */*',
    },
  },
  '/api/binance-fapi': {
    target: 'https://fapi.binance.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/binance-fapi/, ''),
    headers: { Accept: 'application/json' },
  },
  '/api/binance-dapi': {
    target: 'https://dapi.binance.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/binance-dapi/, ''),
    headers: { Accept: 'application/json' },
  },
  '/api/binance-spot': {
    target: 'https://data-api.binance.vision',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/binance-spot/, ''),
    headers: { Accept: 'application/json' },
  },
  '/api/binance-spot2': {
    target: 'https://api.binance.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/binance-spot2/, ''),
    headers: { Accept: 'application/json' },
  },
  '/api/telegram': {
    target: 'https://api.telegram.org',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/telegram/, ''),
    headers: { Accept: 'application/json' },
  },
  '/api/tv-search': {
    target: 'https://symbol-search.tradingview.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/tv-search/, ''),
    headers: {
      Origin: 'https://www.tradingview.com',
      Referer: 'https://www.tradingview.com/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
    },
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), tradeviewAccountPlugin(), tradeviewBinanceTradePlugin(), tradeviewSnapshotPlugin(), tradeviewPriceCachePlugin(), tradeviewMarketIntelPlugin()],
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
    proxy: yahooProxy,
    watch: {
      ignored: ['**/mt5_bridge/**', '**/logs/**', '**/data/**', '**/screenshot/**'],
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 40,
      },
    },
  },
  preview: {
    allowedHosts: true,
    proxy: yahooProxy,
  },
})
