import React, { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { fetch24hTickers } from '../../services/binance';
import { useTradeStore } from '../../store/useTradeStore';
import { formatPrice } from '../../utils/indicators';

function formatTabPercent(pct: number): string {
  const rounded = Number(pct.toFixed(2));
  if (Object.is(rounded, -0) || rounded === 0) return '0%';
  if (rounded > 0) return `▲ +${rounded}%`;
  return `▼ ${rounded}%`;
}

export const TabTitleSync: React.FC = () => {
  const { activeSymbol, activeLayoutName, price, priceChangePercent } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      const symbol = pane?.symbol ?? 'BTCUSDT';
      const activeLayout = s.savedLayouts.find((l) => l.id === s.activeLayoutId) ?? s.savedLayouts[0];
      const ticker = s.tickers[symbol];
      return {
        activeSymbol: symbol,
        activeLayoutName: activeLayout?.name ?? '',
        price: ticker?.price,
        priceChangePercent: ticker?.priceChangePercent,
      };
    })
  );

  useEffect(() => {
    if (!useTradeStore.getState().tickers[activeSymbol]) {
      fetch24hTickers([activeSymbol]).then((list) => {
        if (list.length > 0) {
          useTradeStore.getState().upsertTickers(list);
        }
      });
    }
  }, [activeSymbol]);

  useEffect(() => {
    let nextTitle: string;
    if (typeof price === 'number' && Number.isFinite(price)) {
      const priceStr = formatPrice(price, activeSymbol);
      const pctStr =
        typeof priceChangePercent === 'number' && Number.isFinite(priceChangePercent)
          ? formatTabPercent(priceChangePercent)
          : '';
      nextTitle = [activeSymbol, priceStr, pctStr, activeLayoutName].filter(Boolean).join(' ');
    } else {
      nextTitle = activeLayoutName ? `${activeSymbol} — ${activeLayoutName}` : `${activeSymbol} — TradeView`;
    }

    if (document.title !== nextTitle) {
      document.title = nextTitle;
    }
  }, [activeSymbol, activeLayoutName, price, priceChangePercent]);

  return null;
};
