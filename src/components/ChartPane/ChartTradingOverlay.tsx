import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import { BellPlus, Eye, EyeOff, Settings, Trash2, TrendingDown, TrendingUp, XCircle } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import { isPositionTool } from '../../constants/drawingTools';
import {
  cancelBinanceOrder,
  closeBinancePosition,
  computeBreakevenPrice,
  computeQuickLimitOrderParams,
  fetchBinanceSymbolInfo,
  getSlWorkingType,
  getTpWorkingType,
  isSlOnLossSide,
  modifyBinanceLimitOrder,
  placeBinanceOrder,
  resolveBinanceTradingSymbol,
  setBinancePositionTpSl,
} from '../../services/binanceTrade';
import {
  cancelMt5Order,
  closeMt5Position,
  computeMt5PnlUsd,
  computeMt5QuickLimitOrderParams,
  fetchMt5SymbolInfo,
  matchesMt5ChartSymbol,
  modifyMt5PendingOrder,
  placeMt5Order,
  resolveEffectiveBrokerForSymbol,
  resolveMt5TradingSymbol,
  setMt5PositionTpSl,
  validateMt5StrictLimitPrice,
} from '../../services/mt5Trade';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import { isAdminUser } from '../../utils/adminAuth';
import type {
  BinanceSymbolFilters,
  Candle,
  ChartStyle,
  DrawingPoint,
  Interval,
  Mt5SymbolInfo,
  OrderSide,
  ThemeMode,
} from '../../types/trading';
import { calculateHeikinAshi, formatPrice, getPricePrecision } from '../../utils/indicators';
import { playChime } from '../../utils/sound';
import { findLastCandleAtOrBefore, getHandlePositions, pointToXY, xyToPointWithSnap } from './drawingGeometry';
import {
  TradingLinesPrimitive,
  type TradingLineDragPreview,
  type TradingLineItem,
} from './TradingLinesPrimitive';

interface ChartTradingOverlayProps {
  chart: IChartApi | null;
  chartRef: React.RefObject<IChartApi | null>;
  mainSeries: ISeriesApi<SeriesType> | null;
  chartContainerRef: React.RefObject<HTMLDivElement | null>;
  candlesRef: React.MutableRefObject<Candle[]>;
  symbol: string;
  interval: Interval;
  chartStyle: ChartStyle;
  theme: ThemeMode;
  livePrice: number;
  onActivatePane: () => void;
}

interface ChartContextMenuState {
  x: number;
  y: number;
  price: number;
  side: OrderSide;
  lineHit: TradingLineItem | null;
}

function roundToChartPrecision(price: number, symbol: string): number {
  if (!Number.isFinite(price) || price <= 0) return price;
  const prec = getPricePrecision(price, symbol);
  return Number(price.toFixed(prec));
}

function formatPnlUsd(pnl: number): string {
  const abs = Math.abs(pnl);
  const sign = pnl >= 0 ? '+' : '-';
  return `${sign}$${abs >= 100 ? abs.toFixed(1) : abs.toFixed(2)}`;
}

function resolveCandleTimeForMs(
  candles: Candle[],
  tsMs: number | undefined,
  stepSec: number
): number | undefined {
  if (!tsMs || !Number.isFinite(tsMs) || tsMs <= 0) return undefined;
  const tsSec = Math.floor(tsMs / 1000);
  if (candles.length > 0) {
    if (tsSec >= candles[candles.length - 1].time) return candles[candles.length - 1].time;
    if (tsSec < candles[0].time) return Math.floor(tsSec / stepSec) * stepSec;
    const idx = findLastCandleAtOrBefore(candles, tsSec);
    if (idx >= 0) return candles[idx].time;
  }
  return Math.floor(tsSec / stepSec) * stepSec;
}

export const ChartTradingOverlay: React.FC<ChartTradingOverlayProps> = React.memo(({
  chart,
  chartRef,
  mainSeries,
  chartContainerRef,
  candlesRef,
  symbol,
  interval,
  chartStyle,
  theme,
  livePrice,
  onActivatePane,
}) => {
  const {
    activeTool,
    tradingBroker,
    positionOrderSettings,
    binanceConfig,
    binanceAccount,
    binanceLoading,
    binanceError,
    mt5TradingEnabled,
    mt5Account,
    mt5Loading,
    mt5Error,
    balance,
    positions,
    openOrders,
    showChartOrders,
    toggleShowChartOrders,
    hideDrawings,
    magnetMode,
    magnetStrength,
    placeOrder,
    cancelOrder,
    closePosition,
    updateOrderPrice,
    updatePositionTpSl,
    ensurePositionDrawing,
    unlinkClosedBinancePositionDrawings,
    unlinkClosedMt5PositionDrawings,
    updateDrawing,
    refreshBinanceAccount,
    refreshMt5Account,
    setApiSettingsModalOpen,
    setOrderSettingsModalOpen,
    openAlertModal,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => ({
      activeTool: s.activeTool,
      tradingBroker: s.tradingBroker,
      positionOrderSettings: s.positionOrderSettings,
      binanceConfig: s.binanceConfig,
      binanceAccount: s.binanceAccount,
      binanceLoading: s.binanceLoading,
      binanceError: s.binanceError,
      mt5TradingEnabled: s.mt5TradingEnabled,
      mt5Account: s.mt5Account,
      mt5Loading: s.mt5Loading,
      mt5Error: s.mt5Error,
      balance: s.balance,
      positions: s.positions,
      openOrders: s.openOrders,
      showChartOrders: s.showChartOrders,
      toggleShowChartOrders: s.toggleShowChartOrders,
      hideDrawings: s.hideDrawings,
      magnetMode: s.magnetMode,
      magnetStrength: s.magnetStrength,
      placeOrder: s.placeOrder,
      cancelOrder: s.cancelOrder,
      closePosition: s.closePosition,
      updateOrderPrice: s.updateOrderPrice,
      updatePositionTpSl: s.updatePositionTpSl,
      ensurePositionDrawing: s.ensurePositionDrawing,
      unlinkClosedBinancePositionDrawings: s.unlinkClosedBinancePositionDrawings,
      unlinkClosedMt5PositionDrawings: s.unlinkClosedMt5PositionDrawings,
      updateDrawing: s.updateDrawing,
      refreshBinanceAccount: s.refreshBinanceAccount,
      refreshMt5Account: s.refreshMt5Account,
      setApiSettingsModalOpen: s.setApiSettingsModalOpen,
      setOrderSettingsModalOpen: s.setOrderSettingsModalOpen,
      openAlertModal: s.openAlertModal,
      pushNotification: s.pushNotification,
    }))
  );

  const primitiveRef = useRef<TradingLinesPrimitive | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const isDraggingRef = useRef(false);
  const prevBinanceOrderCountRef = useRef<number>(0);
  const prevMt5OrderCountRef = useRef<number>(0);

  const [ctxMenu, setCtxMenu] = useState<ChartContextMenuState | null>(null);
  const [bnFilters, setBnFilters] = useState<BinanceSymbolFilters | null>(null);
  const [mt5Info, setMt5Info] = useState<Mt5SymbolInfo | null>(null);

  const isAdmin = useAuthStore((s) => isAdminUser(s.user));
  const bnResolved = useMemo(() => resolveBinanceTradingSymbol(symbol), [symbol]);
  const mt5Resolved = useMemo(() => resolveMt5TradingSymbol(symbol), [symbol]);
  const effectiveBroker = useMemo(
    () =>
      resolveEffectiveBrokerForSymbol({
        symbol,
        preferredBroker: tradingBroker,
        isAdmin,
        mt5TradingEnabled,
      }),
    [symbol, tradingBroker, isAdmin, mt5TradingEnabled]
  );
  const isBinanceActive = effectiveBroker === 'binance' && bnResolved.supported;
  const isMt5Active = effectiveBroker === 'mt5' && mt5Resolved.supported;

  const hasPaperPos = !isBinanceActive && !isMt5Active && positions.some((p) => p.symbol === symbol);
  const paperLivePrice = hasPaperPos ? livePrice : 0;

  // Build unified list of interactive trading lines for current symbol
  const tradingLines = useMemo<TradingLineItem[]>(() => {
    const items: TradingLineItem[] = [];

    if (isBinanceActive && binanceAccount) {
      const targetBn = bnResolved.binanceSymbol;
      const bnPositions = binanceAccount.positions.filter(
        (p) => p.symbol.toUpperCase() === targetBn
      );
      for (const p of bnPositions) {
        if (!Number.isFinite(p.entryPrice) || p.entryPrice <= 0) continue;
        const posKey = `binance:${p.symbol.toUpperCase()}:${p.positionSide || 'BOTH'}`;
        items.push({
          id: posKey,
          kind: 'position',
          broker: 'binance',
          symbol,
          side: p.side,
          price: p.entryPrice,
          qty: p.qty,
          entryPrice: p.entryPrice,
          leverage: p.leverage,
          positionSide: p.positionSide,
          linkedPositionId: posKey,
          label: `${p.side === 'buy' ? 'LONG' : 'SHORT'} ${p.qty}`,
          pnlText: formatPnlUsd(p.unrealizedPnl),
          color: p.side === 'buy' ? '#2962FF' : '#F23645',
          closeable: true,
          draggable: positionOrderSettings.marketType === 'futures',
        });
      }

      for (const o of binanceAccount.openOrders) {
        if (o.symbol.toUpperCase() !== targetBn) continue;
        const linePrice = o.stopPrice && o.stopPrice > 0 ? o.stopPrice : o.price;
        if (!Number.isFinite(linePrice) || linePrice <= 0) continue;
        const isTp = o.type.includes('TAKE_PROFIT');
        const isSl = o.type.includes('STOP');
        if (isTp || isSl) {
          const matchingPos = bnPositions.find(
            (p) =>
              !o.positionSide ||
              o.positionSide === 'BOTH' ||
              p.positionSide === o.positionSide
          ) ?? bnPositions[0];
          const effectiveQty = o.qty > 0 ? o.qty : matchingPos?.qty ?? 0;
          const projPnl =
            matchingPos && effectiveQty > 0
              ? matchingPos.side === 'buy'
                ? (linePrice - matchingPos.entryPrice) * effectiveQty
                : (matchingPos.entryPrice - linePrice) * effectiveQty
              : undefined;
          const kind: 'tp' | 'sl' = isTp ? 'tp' : 'sl';
          const isBreakevenStop =
            isSl &&
            o.type.toUpperCase() === 'STOP' &&
            Boolean(o.stopPrice && o.stopPrice > 0 && o.price > 0 && Math.abs(o.price - o.stopPrice) > 1e-12);
          const isProfitLockSl = isSl && !isBreakevenStop && projPnl !== undefined && projPnl > 0;
          const lineLabel = isBreakevenStop
            ? effectiveQty > 0
              ? `SL→BE ${effectiveQty} (${formatPrice(o.price, symbol)})`
              : `SL→BE (${formatPrice(o.price, symbol)})`
            : effectiveQty > 0
            ? `${isTp ? 'TP' : isProfitLockSl ? 'SL+' : 'SL'} ${effectiveQty}`
            : isTp
            ? 'TP All'
            : isProfitLockSl
            ? 'SL+ All'
            : 'SL All';
          const lineColor = isTp
            ? '#089981'
            : isBreakevenStop
            ? '#F59E0B'
            : isProfitLockSl
            ? '#089981'
            : '#F23645';
          items.push({
            id: `bn-ord-${o.id}`,
            kind,
            broker: 'binance',
            symbol,
            side: matchingPos?.side ?? (o.side === 'buy' ? 'sell' : 'buy'),
            price: linePrice,
            qty: effectiveQty,
            entryPrice: matchingPos?.entryPrice,
            positionSide: matchingPos?.positionSide ?? o.positionSide,
            orderId: o.orderId,
            algoId: o.algoId,
            isAlgo: o.isAlgo,
            linkedPositionId: matchingPos
              ? `binance:${matchingPos.symbol.toUpperCase()}:${matchingPos.positionSide || 'BOTH'}`
              : undefined,
            label: lineLabel,
            pnlText: projPnl !== undefined ? formatPnlUsd(projPnl) : undefined,
            color: lineColor,
            closeable: true,
            draggable: Boolean(matchingPos && positionOrderSettings.marketType === 'futures'),
          });
        } else {
          items.push({
            id: `bn-ord-${o.id}`,
            kind: 'limit',
            broker: 'binance',
            symbol,
            side: o.side,
            price: linePrice,
            qty: o.qty,
            orderId: o.orderId,
            algoId: o.algoId,
            isAlgo: o.isAlgo,
            label: `${o.side === 'buy' ? 'BUY' : 'SELL'} LIMIT${o.reduceOnly ? ' (RO)' : ''} ${o.qty}`,
            color: o.side === 'buy' ? '#2962FF' : '#F23645',
            closeable: true,
            draggable: Boolean(o.orderId && !o.isAlgo),
          });
        }
      }
      return items;
    }

    if (isMt5Active && mt5Account) {
      const targetMt5 = mt5Resolved.mt5Symbol;
      const mt5Positions = mt5Account.positions.filter((p) =>
        matchesMt5ChartSymbol(p, symbol, targetMt5)
      );
      for (const p of mt5Positions) {
        if (!Number.isFinite(p.entryPrice) || p.entryPrice <= 0) continue;
        const posKey = `mt5:${p.ticket}`;
        const totalPnl = (p.profit || 0) + (p.swap || 0);
        items.push({
          id: posKey,
          kind: 'position',
          broker: 'mt5',
          symbol,
          side: p.side,
          price: p.entryPrice,
          qty: p.volume,
          ticket: p.ticket,
          entryPrice: p.entryPrice,
          linkedPositionId: posKey,
          label: `${p.side === 'buy' ? 'LONG' : 'SHORT'} ${p.volume} lot`,
          pnlText: formatPnlUsd(totalPnl),
          color: p.side === 'buy' ? '#2962FF' : '#F23645',
          closeable: true,
          draggable: true,
        });

        if (p.tp && p.tp > 0) {
          const tpPnl = computeMt5PnlUsd(p.side, p.entryPrice, p.tp, p.volume, mt5Info);
          items.push({
            id: `mt5-tp-${p.ticket}`,
            kind: 'tp',
            broker: 'mt5',
            symbol,
            side: p.side,
            price: p.tp,
            qty: p.volume,
            ticket: p.ticket,
            entryPrice: p.entryPrice,
            linkedPositionId: posKey,
            label: `TP ${p.volume} lot`,
            pnlText: formatPnlUsd(tpPnl),
            color: '#089981',
            closeable: true,
            draggable: true,
          });
        }

        if (p.sl && p.sl > 0) {
          const slPnl = computeMt5PnlUsd(p.side, p.entryPrice, p.sl, p.volume, mt5Info);
          const isProfitLockSl = slPnl > 0;
          items.push({
            id: `mt5-sl-${p.ticket}`,
            kind: 'sl',
            broker: 'mt5',
            symbol,
            side: p.side,
            price: p.sl,
            qty: p.volume,
            ticket: p.ticket,
            entryPrice: p.entryPrice,
            linkedPositionId: posKey,
            label: `${isProfitLockSl ? 'SL+' : 'SL'} ${p.volume} lot`,
            pnlText: formatPnlUsd(slPnl),
            color: isProfitLockSl ? '#089981' : '#F23645',
            closeable: true,
            draggable: true,
          });
        }
      }

      const mt5Orders = mt5Account.openOrders.filter((o) =>
        matchesMt5ChartSymbol(o, symbol, targetMt5)
      );
      for (const o of mt5Orders) {
        if (!Number.isFinite(o.price) || o.price <= 0) continue;
        items.push({
          id: `mt5-ord-${o.ticket}`,
          kind: 'limit',
          broker: 'mt5',
          symbol,
          side: o.side,
          price: o.price,
          qty: o.volume,
          ticket: o.ticket,
          label: `${o.type.replace('_', ' ')} ${o.volume} lot`,
          color: o.side === 'buy' ? '#2962FF' : '#F23645',
          closeable: true,
          draggable: true,
        });
      }
      return items;
    }

    // Paper Trading lines
    const symPositions = positions.filter((p) => p.symbol === symbol);
    for (const p of symPositions) {
      if (!Number.isFinite(p.entryPrice) || p.entryPrice <= 0) continue;
      const liveP = paperLivePrice > 0 ? paperLivePrice : p.entryPrice;
      const pnl =
        p.side === 'buy' ? (liveP - p.entryPrice) * p.qty : (p.entryPrice - liveP) * p.qty;
      items.push({
        id: `pos-${p.id}`,
        kind: 'position',
        broker: 'paper',
        symbol,
        side: p.side,
        price: p.entryPrice,
        qty: p.qty,
        entryPrice: p.entryPrice,
        linkedPositionId: p.id,
        label: `${p.side === 'buy' ? 'LONG' : 'SHORT'} ${p.qty}`,
        pnlText: formatPnlUsd(pnl),
        color: p.side === 'buy' ? '#2962FF' : '#F23645',
        closeable: true,
        draggable: true,
      });

      if (p.takeProfit && Number.isFinite(p.takeProfit) && p.takeProfit > 0) {
        const tpPnl =
          p.side === 'buy'
            ? (p.takeProfit - p.entryPrice) * p.qty
            : (p.entryPrice - p.takeProfit) * p.qty;
        items.push({
          id: `tp-${p.id}`,
          kind: 'tp',
          broker: 'paper',
          symbol,
          side: p.side,
          price: p.takeProfit,
          qty: p.qty,
          entryPrice: p.entryPrice,
          linkedPositionId: p.id,
          label: `TP`,
          pnlText: formatPnlUsd(tpPnl),
          color: '#089981',
          closeable: true,
          draggable: true,
        });
      }
      if (p.stopLoss && Number.isFinite(p.stopLoss) && p.stopLoss > 0) {
        const slPnl =
          p.side === 'buy'
            ? (p.stopLoss - p.entryPrice) * p.qty
            : (p.entryPrice - p.stopLoss) * p.qty;
        const bePrice = computeBreakevenPrice(p.entryPrice, p.side);
        const isBeSl = Boolean(p.breakevenOnSl && bePrice > 0 && isSlOnLossSide(p.side, p.stopLoss, bePrice));
        items.push({
          id: `sl-${p.id}`,
          kind: 'sl',
          broker: 'paper',
          symbol,
          side: p.side,
          price: p.stopLoss,
          qty: p.qty,
          entryPrice: p.entryPrice,
          linkedPositionId: p.id,
          label: isBeSl ? `SL→BE (${formatPrice(bePrice, symbol)})` : slPnl > 0 ? 'SL (Profit)' : 'SL',
          pnlText: formatPnlUsd(slPnl),
          color: isBeSl ? '#F59E0B' : slPnl > 0 ? '#089981' : '#F23645',
          closeable: true,
          draggable: true,
        });
      }
      if (p.breakevenLimitPrice && Number.isFinite(p.breakevenLimitPrice) && p.breakevenLimitPrice > 0) {
        const bePnl =
          p.side === 'buy'
            ? (p.breakevenLimitPrice - p.entryPrice) * p.qty
            : (p.entryPrice - p.breakevenLimitPrice) * p.qty;
        items.push({
          id: `be-${p.id}`,
          kind: 'sl',
          broker: 'paper',
          symbol,
          side: p.side,
          price: p.breakevenLimitPrice,
          qty: p.qty,
          entryPrice: p.entryPrice,
          linkedPositionId: p.id,
          label: `BE LIMIT ${p.qty}`,
          pnlText: formatPnlUsd(bePnl),
          color: '#F59E0B',
          closeable: true,
          draggable: false,
        });
      }
    }

    const symOrders = openOrders.filter((o) => o.symbol === symbol);
    for (const o of symOrders) {
      if (!Number.isFinite(o.price) || o.price <= 0) continue;
      items.push({
        id: `ord-${o.id}`,
        kind: 'limit',
        broker: 'paper',
        symbol,
        side: o.side,
        price: o.price,
        qty: o.qty,
        orderId: o.id,
        label: `${o.side === 'buy' ? 'BUY' : 'SELL'} LIMIT ${o.qty}`,
        color: o.side === 'buy' ? '#2962FF' : '#F23645',
        closeable: true,
        draggable: true,
      });
    }

    return items;
  }, [
    isBinanceActive,
    binanceAccount,
    bnResolved,
    isMt5Active,
    mt5Account,
    mt5Resolved,
    mt5Info,
    positionOrderSettings.marketType,
    positions,
    openOrders,
    symbol,
    paperLivePrice,
  ]);

  // Auto-create/sync linked Long/Short Position drawing for Binance positions when orders fill or TP/SL exist
  useEffect(() => {
    if (!isBinanceActive || !binanceAccount || isDraggingRef.current) return;
    const targetBn = bnResolved.binanceSymbol;
    const bnPositions = binanceAccount.positions.filter(
      (p) => p.symbol.toUpperCase() === targetBn
    );
    const bnLimitCount = binanceAccount.openOrders.filter(
      (o) =>
        o.symbol.toUpperCase() === targetBn &&
        !o.type.includes('TAKE_PROFIT') &&
        !o.type.includes('STOP')
    ).length;
    const hadLimitDrop = bnLimitCount < prevBinanceOrderCountRef.current;
    prevBinanceOrderCountRef.current = bnLimitCount;

    for (const p of bnPositions) {
      const posKey = `binance:${p.symbol.toUpperCase()}:${p.positionSide || 'BOTH'}`;
      const existingDrw = useTradeStore
        .getState()
        .drawings.find((d) => d.linkedPositionId === posKey);
      const tpOrd = binanceAccount.openOrders.find(
        (o) =>
          o.symbol.toUpperCase() === targetBn &&
          o.type.includes('TAKE_PROFIT') &&
          (!o.positionSide || o.positionSide === 'BOTH' || o.positionSide === p.positionSide)
      );
      const slOrd = binanceAccount.openOrders.find(
        (o) =>
          o.symbol.toUpperCase() === targetBn &&
          o.type.includes('STOP') &&
          (!o.positionSide || o.positionSide === 'BOTH' || o.positionSide === p.positionSide)
      );
      const tpPrice = tpOrd ? tpOrd.stopPrice || tpOrd.price : undefined;
      const slPrice = slOrd ? slOrd.stopPrice || slOrd.price : undefined;

      if (existingDrw || hadLimitDrop || tpPrice || slPrice) {
        const stepSec = INTERVAL_SECONDS[interval];
        const entryTime = hadLimitDrop
          ? candlesRef.current[candlesRef.current.length - 1]?.time
          : resolveCandleTimeForMs(candlesRef.current, p.updateTime, stepSec);
        ensurePositionDrawing({
          linkedPositionId: posKey,
          symbol,
          side: p.side,
          entryPrice: p.entryPrice,
          takeProfit: tpPrice,
          stopLoss: slPrice,
          entryTime,
          stepSec,
        });
      }
    }

    if (
      !binanceLoading &&
      !binanceError &&
      binanceAccount.market === positionOrderSettings.marketType
    ) {
      const activePosKeys = bnPositions.map(
        (p) => `binance:${p.symbol.toUpperCase()}:${p.positionSide || 'BOTH'}`
      );
      unlinkClosedBinancePositionDrawings(symbol, targetBn, activePosKeys);
    }
  }, [
    isBinanceActive,
    binanceAccount,
    binanceLoading,
    binanceError,
    bnResolved,
    positionOrderSettings.marketType,
    symbol,
    interval,
    ensurePositionDrawing,
    unlinkClosedBinancePositionDrawings,
  ]);

  // Auto-create/sync linked Long/Short Position drawing for MT5 positions
  useEffect(() => {
    if (!isMt5Active || !mt5Account || isDraggingRef.current) return;
    const targetMt5 = mt5Resolved.mt5Symbol;
    const mt5Positions = mt5Account.positions.filter((p) =>
      matchesMt5ChartSymbol(p, symbol, targetMt5)
    );
    const mt5OrderCount = mt5Account.openOrders.filter((o) =>
      matchesMt5ChartSymbol(o, symbol, targetMt5)
    ).length;
    const hadOrderDrop = mt5OrderCount < prevMt5OrderCountRef.current;
    prevMt5OrderCountRef.current = mt5OrderCount;

    for (const p of mt5Positions) {
      const posKey = `mt5:${p.ticket}`;
      const existingDrw = useTradeStore
        .getState()
        .drawings.find((d) => d.linkedPositionId === posKey);
      const tpPrice = p.tp > 0 ? p.tp : undefined;
      const slPrice = p.sl > 0 ? p.sl : undefined;

      if (existingDrw || hadOrderDrop || tpPrice || slPrice) {
        const stepSec = INTERVAL_SECONDS[interval];
        const entryTime = hadOrderDrop
          ? candlesRef.current[candlesRef.current.length - 1]?.time
          : resolveCandleTimeForMs(candlesRef.current, p.timeMs, stepSec);
        ensurePositionDrawing({
          linkedPositionId: posKey,
          symbol,
          side: p.side,
          entryPrice: p.entryPrice,
          takeProfit: tpPrice,
          stopLoss: slPrice,
          entryTime,
          stepSec,
        });
      }
    }

    if (!mt5Loading && !mt5Error && mt5Account.connected) {
      const activePosKeys = mt5Positions.map((p) => `mt5:${p.ticket}`);
      unlinkClosedMt5PositionDrawings(symbol, activePosKeys);
    }
  }, [
    isMt5Active,
    mt5Account,
    mt5Loading,
    mt5Error,
    mt5Resolved,
    symbol,
    interval,
    candlesRef,
    ensurePositionDrawing,
    unlinkClosedMt5PositionDrawings,
  ]);

  // Fetch MT5 symbol metadata when viewing an MT5 symbol (for accurate drag PnL & lot sizing)
  useEffect(() => {
    if (!isMt5Active) {
      setMt5Info(null);
      return;
    }
    let cancelled = false;
    void fetchMt5SymbolInfo(symbol, Boolean(ctxMenu))
      .then((info) => {
        if (!cancelled) setMt5Info(info);
      })
      .catch(() => {
        if (!cancelled && !ctxMenu) setMt5Info(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isMt5Active, symbol, ctxMenu]);

  const visibleTradingLines = useMemo(
    () => (showChartOrders ? tradingLines : []),
    [showChartOrders, tradingLines]
  );

  // Attach/detach TradingLinesPrimitive on mainSeries
  useEffect(() => {
    if (!chart || !mainSeries) return;
    const primitive = new TradingLinesPrimitive();
    mainSeries.attachPrimitive(primitive);
    primitiveRef.current = primitive;
    primitive.setState(visibleTradingLines, theme, symbol, interval, () => candlesRef.current);

    return () => {
      if (chartRef.current === chart) {
        try {
          mainSeries.detachPrimitive(primitive);
        } catch {
          // ignore
        }
      } else {
        primitive.detached();
      }
      if (primitiveRef.current === primitive) {
        primitiveRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, chartRef, mainSeries]);

  useEffect(() => {
    primitiveRef.current?.setState(visibleTradingLines, theme, symbol, interval, () => candlesRef.current);
  }, [visibleTradingLines, theme, symbol, interval, candlesRef]);

  // Clear hover state and cancel any active drag when orders are hidden
  useEffect(() => {
    if (!showChartOrders) {
      primitiveRef.current?.setHoveredLine(null, null);
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    }
  }, [showChartOrders]);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!ctxMenu) return;
    const onDown = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  // Fetch Binance symbol filters when context menu opens in Binance mode
  useEffect(() => {
    if (!ctxMenu || !isBinanceActive) {
      setBnFilters(null);
      return;
    }
    let cancelled = false;
    void fetchBinanceSymbolInfo(
      bnResolved.binanceSymbol,
      positionOrderSettings.marketType,
      binanceConfig?.mode
    )
      .then((info) => {
        if (!cancelled) setBnFilters(info);
      })
      .catch(() => {
        if (!cancelled) setBnFilters(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    ctxMenu,
    isBinanceActive,
    bnResolved,
    positionOrderSettings.marketType,
    binanceConfig?.mode,
  ]);

  const handleCloseAction = useCallback(
    (item: TradingLineItem) => {
      if (item.kind === 'limit') {
        if (item.broker === 'paper' && item.orderId) {
          cancelOrder(item.orderId);
          pushNotification(`Canceled Limit Order · ${item.symbol}`, formatPrice(item.price, item.symbol), 'info');
        } else if (item.broker === 'binance') {
          void cancelBinanceOrder({
            symbol: bnResolved.supported ? bnResolved.binanceSymbol : item.symbol,
            market: binanceAccount?.market ?? positionOrderSettings.marketType,
            orderId: item.isAlgo ? undefined : item.orderId,
            algoId: item.isAlgo ? item.algoId : undefined,
          })
            .then((res) => {
              const linkedNote =
                res.canceledLinkedCount && res.canceledLinkedCount > 0
                  ? ` (+${res.canceledLinkedCount} TP/SL)`
                  : '';
              pushNotification(
                `Canceled Binance Limit · ${item.symbol}`,
                `${formatPrice(item.price, item.symbol)}${linkedNote}`,
                'info'
              );
              void refreshBinanceAccount(bnResolved.supported ? bnResolved.binanceSymbol : item.symbol, { force: true });
            })
            .catch((err) => {
              pushNotification('Cancel failed', err instanceof Error ? err.message : 'Request failed', 'info');
            });
        } else if (item.broker === 'mt5' && item.ticket) {
          void cancelMt5Order(item.ticket)
            .then(() => {
              pushNotification(
                `Canceled MT5 Limit · ${item.symbol}`,
                `#${item.ticket} @ ${formatPrice(item.price, item.symbol)}`,
                'info'
              );
              void refreshMt5Account({ force: true });
            })
            .catch((err) => {
              pushNotification('MT5 cancel failed', err instanceof Error ? err.message : 'Request failed', 'info');
            });
        }
        return;
      }

      if (item.kind === 'position') {
        if (item.broker === 'paper' && item.linkedPositionId) {
          const exitP = livePrice > 0 ? livePrice : item.price;
          closePosition(item.linkedPositionId, exitP, 'manual');
        } else if (item.broker === 'binance' && bnResolved.supported) {
          void closeBinancePosition({
            symbol: bnResolved.binanceSymbol,
            positionSide: item.positionSide,
            cancelOpenOrders: true,
          })
            .then(() => {
              playChime('order');
              pushNotification(`Closed Binance position · ${bnResolved.binanceSymbol}`, 'Market close submitted.', 'order');
              void refreshBinanceAccount(bnResolved.binanceSymbol, { force: true });
            })
            .catch((err) => {
              pushNotification('Close failed', err instanceof Error ? err.message : 'Request failed', 'info');
            });
        } else if (item.broker === 'mt5' && item.ticket) {
          void closeMt5Position({ ticket: item.ticket })
            .then(() => {
              playChime('order');
              pushNotification(`Closed MT5 position · ${item.symbol}`, `Ticket #${item.ticket} closed.`, 'order');
              void refreshMt5Account({ force: true });
            })
            .catch((err) => {
              pushNotification('MT5 close failed', err instanceof Error ? err.message : 'Request failed', 'info');
            });
        }
        return;
      }

      if (item.kind === 'tp' || item.kind === 'sl') {
        if (item.broker === 'paper' && item.linkedPositionId) {
          if (item.id.startsWith('be-')) {
            updatePositionTpSl(item.linkedPositionId, { breakevenLimitPrice: null });
            pushNotification(`Removed BE LIMIT · ${item.symbol}`, '', 'info');
          } else {
            updatePositionTpSl(
              item.linkedPositionId,
              item.kind === 'tp' ? { takeProfit: null } : { stopLoss: null }
            );
            pushNotification(`Removed ${item.kind.toUpperCase()} · ${item.symbol}`, '', 'info');
          }
        } else if (item.broker === 'binance' && bnResolved.supported) {
          void setBinancePositionTpSl({
            symbol: bnResolved.binanceSymbol,
            side: item.side,
            positionSide: item.positionSide,
            quantity: item.qty,
            kind: item.kind,
            price: null,
            workingType:
              item.kind === 'tp'
                ? getTpWorkingType(positionOrderSettings)
                : getSlWorkingType(positionOrderSettings),
          })
            .then(() => {
              pushNotification(`Removed Binance ${item.kind.toUpperCase()} · ${bnResolved.binanceSymbol}`, '', 'info');
              void refreshBinanceAccount(bnResolved.binanceSymbol, { force: true });
            })
            .catch((err) => {
              pushNotification('Remove TP/SL failed', err instanceof Error ? err.message : 'Request failed', 'info');
            });
        } else if (item.broker === 'mt5' && item.ticket) {
          void setMt5PositionTpSl({
            ticket: item.ticket,
            kind: item.kind,
            price: null,
          })
            .then(() => {
              pushNotification(`Removed MT5 ${item.kind.toUpperCase()} · ${item.symbol}`, `#${item.ticket}`, 'info');
              void refreshMt5Account({ force: true });
            })
            .catch((err) => {
              pushNotification('MT5 remove TP/SL failed', err instanceof Error ? err.message : 'Request failed', 'info');
            });
        }
      }
    },
    [
      bnResolved,
      binanceAccount,
      positionOrderSettings.marketType,
      positionOrderSettings.workingType,
      positionOrderSettings.tpWorkingType,
      positionOrderSettings.slWorkingType,
      livePrice,
      cancelOrder,
      closePosition,
      updatePositionTpSl,
      refreshBinanceAccount,
      refreshMt5Account,
      pushNotification,
    ]
  );

  // Keep latest values in ref for stable DOM listeners
  const latestRef = useRef({
    activeTool,
    tradingLines: visibleTradingLines,
    symbol,
    interval,
    chartStyle,
    magnetMode,
    magnetStrength,
    livePrice,
    positions,
    hideDrawings,
    onActivatePane,
    bnResolved,
    binanceAccount,
    mt5Account,
    mt5Info,
    positionOrderSettings,
    handleCloseAction,
  });
  latestRef.current = {
    activeTool,
    tradingLines: visibleTradingLines,
    symbol,
    interval,
    chartStyle,
    magnetMode,
    magnetStrength,
    livePrice,
    positions,
    hideDrawings,
    onActivatePane,
    bnResolved,
    binanceAccount,
    mt5Account,
    mt5Info,
    positionOrderSettings,
    handleCloseAction,
  };

  // Cancel any active drag when the pane switches symbols
  useEffect(() => {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
  }, [symbol]);

  // Mouse interaction listeners on chartContainerRef
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container || !chart || !mainSeries) return;

    const getLocalXY = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const getPane0Bounds = () => {
      try {
        return chart.paneSize(0);
      } catch {
        return { width: 0, height: 0 };
      }
    };

    // Yield to DrawingOverlay if cursor is directly over a visible handle of any position drawing
    const isOverPositionHandle = (x: number, y: number, paneSize: { width: number; height: number }) => {
      const cur = latestRef.current;
      if (cur.hideDrawings) return false;
      const storeDrawings = useTradeStore.getState().drawings;
      const stepSec = INTERVAL_SECONDS[cur.interval];
      for (let i = storeDrawings.length - 1; i >= 0; i--) {
        const d = storeDrawings[i];
        if (!d.visible || d.symbol !== cur.symbol || !isPositionTool(d.tool)) continue;
        const coords = d.points
          .map((pt) => pointToXY(pt, chart, mainSeries, candlesRef.current, stepSec))
          .filter((c): c is { x: number; y: number } => c !== null);
        const handles = getHandlePositions(d, coords, paneSize.width, paneSize.height);
        if (handles.some((h) => Math.hypot(x - h.x, y - h.y) <= 9)) {
          return true;
        }
      }
      return false;
    };

    let hoverRafId: number | null = null;
    let pendingHoverClient: { x: number; y: number } | null = null;

    const onMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) return;
      const cur = latestRef.current;
      if (cur.activeTool !== 'cursor' || cur.tradingLines.length === 0) {
        if (hoverRafId !== null) {
          window.cancelAnimationFrame(hoverRafId);
          hoverRafId = null;
          pendingHoverClient = null;
        }
        primitiveRef.current?.setHoveredLine(null, null);
        return;
      }
      pendingHoverClient = { x: e.clientX, y: e.clientY };
      if (hoverRafId !== null) return;
      hoverRafId = window.requestAnimationFrame(() => {
        hoverRafId = null;
        const pt = pendingHoverClient;
        pendingHoverClient = null;
        if (!pt || isDraggingRef.current) return;
        const latest = latestRef.current;
        if (latest.activeTool !== 'cursor' || latest.tradingLines.length === 0) {
          primitiveRef.current?.setHoveredLine(null, null);
          return;
        }
        const paneSize = getPane0Bounds();
        const rect = container.getBoundingClientRect();
        const x = pt.x - rect.left;
        const y = pt.y - rect.top;
        if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) {
          primitiveRef.current?.setHoveredLine(null, null);
          return;
        }
        if (isOverPositionHandle(x, y, paneSize)) {
          primitiveRef.current?.setHoveredLine(null, null);
          return;
        }
        const hit = primitiveRef.current?.hitTestLines(x, y);
        primitiveRef.current?.setHoveredLine(hit?.item.id ?? null, hit?.target ?? null);
      });
    };

    const onMouseLeave = () => {
      if (hoverRafId !== null) {
        window.cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
        pendingHoverClient = null;
      }
      if (!isDraggingRef.current) {
        primitiveRef.current?.setHoveredLine(null, null);
      }
    };

    const onMouseDownCapture = (e: MouseEvent) => {
      const cur = latestRef.current;
      if (e.button !== 0 || cur.activeTool !== 'cursor') return;
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) return;
      const { x, y } = getLocalXY(e);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) return;
      if (isOverPositionHandle(x, y, paneSize)) return;

      const hit = primitiveRef.current?.hitTestLines(x, y);
      if (!hit) return;

      if (hit.target === 'closeBtn') {
        e.stopPropagation();
        e.preventDefault();
        cur.onActivatePane();
        cur.handleCloseAction(hit.item);
        return;
      }

      if (!hit.item.draggable) return;

      e.stopPropagation();
      e.preventDefault();
      cur.onActivatePane();

      const item = hit.item;
      const startY = y;
      const startEntryY = mainSeries.priceToCoordinate(item.price) ?? y;
      let activeDrag = false;
      let currentPrice = item.price;
      let currentKind: 'limit' | 'tp' | 'sl' = item.kind === 'position' ? 'tp' : item.kind;
      let activeDrawingId: string | null = null;
      let origDrawingPoints: { time: number; price: number }[] | null = null;
      let lastPreview: TradingLineDragPreview | null = null;

      // Snapshot existing linked drawing if any
      if (item.linkedPositionId) {
        const existingDrw = useTradeStore
          .getState()
          .drawings.find((d) => d.linkedPositionId === item.linkedPositionId);
        if (existingDrw) {
          activeDrawingId = existingDrw.id;
          origDrawingPoints = existingDrw.points.map((pt) => ({ ...pt }));
        }
      }

      dragCleanupRef.current?.();
      isDraggingRef.current = true;
      const dragHaCandles =
        cur.chartStyle === 'heikinAshi' && candlesRef.current.length > 0
          ? calculateHeikinAshi(candlesRef.current)
          : null;

      const restoreDrawing = () => {
        if (activeDrawingId && origDrawingPoints) {
          updateDrawing(activeDrawingId, { points: origDrawingPoints }, false);
        } else if (activeDrawingId && !origDrawingPoints) {
          useTradeStore.getState().deleteDrawing(activeDrawingId);
        }
      };

      const onWindowMove = (ev: MouseEvent) => {
        const latest = latestRef.current;
        const mxy = getLocalXY(ev);
        const clampedY = Math.max(4, Math.min(paneSize.height - 4, mxy.y));
        const rawP = mainSeries.coordinateToPrice(clampedY);
        if (rawP === null || !Number.isFinite(Number(rawP)) || Number(rawP) <= 0) return;
        const rawPrice = Number(rawP);

        let resolvedPrice = rawPrice;
        let snapPoint: DrawingPoint | null = null;
        if (latest.magnetMode && candlesRef.current.length > 0) {
          const snapCandles =
            latest.chartStyle === 'heikinAshi'
              ? (dragHaCandles ?? calculateHeikinAshi(candlesRef.current))
              : candlesRef.current;
          const snapRes = xyToPointWithSnap(
            mxy.x,
            clampedY,
            chart,
            mainSeries,
            snapCandles,
            INTERVAL_SECONDS[latest.interval],
            true,
            latest.magnetStrength
          );
          if (snapRes && snapRes.snapped && snapRes.point.price > 0) {
            resolvedPrice = snapRes.point.price;
            snapPoint = snapRes.point;
          }
        }

        let nextPrice = roundToChartPrecision(resolvedPrice, latest.symbol);

        if (item.kind === 'limit') {
          activeDrag = true;
          currentPrice = nextPrice;
          let warning: string | undefined;
          const liveP = latest.livePrice;
          if (item.broker === 'mt5') {
            const mt5Err = validateMt5StrictLimitPrice({
              side: item.side,
              price: nextPrice,
              bid: latest.mt5Info?.bid,
              ask: latest.mt5Info?.ask,
              livePrice: liveP,
              stopsLevelPoints: latest.mt5Info?.stopsLevel,
              point: latest.mt5Info?.point,
            });
            if (mt5Err) warning = 'Invalid Limit direction (blocked)';
          } else if (liveP > 0) {
            if (item.side === 'buy' && nextPrice >= liveP) {
              warning = 'Crosses market (fills taker)';
            } else if (item.side === 'sell' && nextPrice <= liveP) {
              warning = 'Crosses market (fills taker)';
            }
          }
          lastPreview = {
            mode: 'move_limit',
            lineId: item.id,
            kind: 'limit',
            side: item.side,
            qty: item.qty,
            price: nextPrice,
            label: `${item.side === 'buy' ? 'BUY' : 'SELL'} LIMIT → ${formatPrice(nextPrice, latest.symbol)}`,
            color: item.color,
            warning,
            snapPoint,
          };
          primitiveRef.current?.setDragPreview(lastPreview);
          return;
        }

        const entryPrice = item.entryPrice ?? item.price;
        const minGap = Math.max(Math.abs(entryPrice) * 1e-5, 1e-8);

        if (item.kind === 'position') {
          if (Math.abs(mxy.y - startEntryY) < 6 && Math.abs(mxy.y - startY) < 6) {
            primitiveRef.current?.setDragPreview(null);
            activeDrag = false;
            return;
          }
          activeDrag = true;
          // If snapped point landed right on entry price, fall back to raw cursor price
          if (snapPoint && Math.abs(resolvedPrice - entryPrice) <= minGap) {
            resolvedPrice = rawPrice;
            snapPoint = null;
          }
          // MT5 rule: BUY up=TP down=SL; SELL down=TP up=SL
          const isTp =
            item.side === 'buy' ? resolvedPrice > entryPrice : resolvedPrice < entryPrice;
          currentKind = isTp ? 'tp' : 'sl';
          let effectiveSnap: DrawingPoint | null = snapPoint;
          if (isTp) {
            const validSide =
              item.side === 'buy'
                ? resolvedPrice >= entryPrice + minGap
                : resolvedPrice <= entryPrice - minGap;
            if (!validSide) effectiveSnap = null;
            nextPrice =
              item.side === 'buy'
                ? Math.max(entryPrice + minGap, resolvedPrice)
                : Math.min(entryPrice - minGap, resolvedPrice);
          } else {
            const validSide =
              item.side === 'buy'
                ? resolvedPrice <= entryPrice - minGap
                : resolvedPrice >= entryPrice + minGap;
            if (!validSide) effectiveSnap = null;
            nextPrice =
              item.side === 'buy'
                ? Math.min(entryPrice - minGap, resolvedPrice)
                : Math.max(entryPrice + minGap, resolvedPrice);
          }
          currentPrice = roundToChartPrecision(nextPrice, latest.symbol);

          const projPnl =
            item.broker === 'mt5'
              ? computeMt5PnlUsd(item.side, entryPrice, currentPrice, item.qty, latest.mt5Info)
              : item.side === 'buy'
              ? (currentPrice - entryPrice) * item.qty
              : (entryPrice - currentPrice) * item.qty;
          const pct =
            entryPrice > 0
              ? ((item.side === 'buy' ? currentPrice - entryPrice : entryPrice - currentPrice) /
                  entryPrice) *
                100
              : 0;

          // Ensure Long/Short Position drawing exists and update it live!
          if (item.linkedPositionId) {
            if (!activeDrawingId) {
              const stepSec = INTERVAL_SECONDS[latest.interval];
              let entryTime: number | undefined;
              if (item.broker === 'paper') {
                const pos = latest.positions.find((p) => p.id === item.linkedPositionId);
                entryTime = resolveCandleTimeForMs(candlesRef.current, pos?.openedAt, stepSec);
              } else if (item.broker === 'binance') {
                const parts = item.linkedPositionId.split(':');
                const bnSymbol = parts[1] ?? '';
                const bnPosSide = parts[2] || 'BOTH';
                const bnPos = latest.binanceAccount?.positions.find(
                  (p) =>
                    p.symbol.toUpperCase() === bnSymbol.toUpperCase() &&
                    (p.positionSide || 'BOTH') === bnPosSide
                );
                entryTime = resolveCandleTimeForMs(candlesRef.current, bnPos?.updateTime, stepSec);
              } else if (item.broker === 'mt5' && item.ticket) {
                const mt5Pos = latest.mt5Account?.positions.find((p) => p.ticket === item.ticket);
                entryTime = resolveCandleTimeForMs(candlesRef.current, mt5Pos?.timeMs, stepSec);
              }
              activeDrawingId = ensurePositionDrawing({
                linkedPositionId: item.linkedPositionId,
                symbol: latest.symbol,
                side: item.side,
                entryPrice,
                takeProfit: isTp ? currentPrice : undefined,
                stopLoss: !isTp ? currentPrice : undefined,
                entryTime,
                stepSec,
              });
            }
            const drw = useTradeStore
              .getState()
              .drawings.find((d) => d.id === activeDrawingId);
            if (drw && drw.points.length >= 3) {
              const nextPts = drw.points.map((pt) => ({ ...pt }));
              if (isTp) nextPts[1] = { ...nextPts[1], price: currentPrice };
              else nextPts[2] = { ...nextPts[2], price: currentPrice };
              updateDrawing(activeDrawingId, { points: nextPts }, false);

              // Show R:R in preview when both TP and SL are defined
              const otherPrice = isTp ? nextPts[2].price : nextPts[1].price;
              const hasOther = Math.abs(otherPrice - entryPrice) > 1e-12;
              let rrText = '';
              if (hasOther) {
                const riskDist = Math.abs(entryPrice - (isTp ? otherPrice : currentPrice));
                const rewardDist = Math.abs((isTp ? currentPrice : otherPrice) - entryPrice);
                if (riskDist > 0) {
                  rrText = ` · R:R ${(rewardDist / riskDist).toFixed(2)}`;
                }
              }
              lastPreview = {
                mode: 'new_tpsl',
                lineId: item.id,
                kind: currentKind,
                side: item.side,
                entryPrice,
                qty: item.qty,
                price: currentPrice,
                label: `${isTp ? 'TP' : 'SL'} @ ${formatPrice(currentPrice, latest.symbol)} (${formatPnlUsd(projPnl)} · ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%${rrText})`,
                color: isTp ? '#089981' : '#F23645',
                snapPoint: effectiveSnap,
              };
              primitiveRef.current?.setDragPreview(lastPreview);
              return;
            }
          }

          lastPreview = {
            mode: 'new_tpsl',
            lineId: item.id,
            kind: currentKind,
            side: item.side,
            entryPrice,
            qty: item.qty,
            price: currentPrice,
            label: `${isTp ? 'TP' : 'SL'} @ ${formatPrice(currentPrice, latest.symbol)} (${formatPnlUsd(projPnl)} · ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
            color: isTp ? '#089981' : '#F23645',
            snapPoint: effectiveSnap,
          };
          primitiveRef.current?.setDragPreview(lastPreview);
          return;
        }

        // Moving existing TP or SL line
        if (item.kind === 'tp' || item.kind === 'sl') {
          activeDrag = true;
          const isTp = item.kind === 'tp';
          currentKind = item.kind;
          const liveP =
            latest.livePrice > 0
              ? latest.livePrice
              : candlesRef.current[candlesRef.current.length - 1]?.close ?? entryPrice;
          const slRefPrice = liveP > 0 ? liveP : entryPrice;

          const snapOnValidSide = (p: number) => {
            if (isTp) {
              return item.side === 'buy' ? p > entryPrice + minGap : p < entryPrice - minGap;
            }
            return item.side === 'buy' ? p < slRefPrice - minGap : p > slRefPrice + minGap;
          };

          let effectiveSnap: DrawingPoint | null = snapPoint;
          let candidatePrice = resolvedPrice;
          if (effectiveSnap && !snapOnValidSide(candidatePrice)) {
            effectiveSnap = null;
            candidatePrice = rawPrice;
          }

          if (isTp) {
            nextPrice =
              item.side === 'buy'
                ? Math.max(entryPrice + minGap, candidatePrice)
                : Math.min(entryPrice - minGap, candidatePrice);
          } else {
            nextPrice =
              item.side === 'buy'
                ? Math.min(slRefPrice - minGap, candidatePrice)
                : Math.max(slRefPrice + minGap, candidatePrice);
          }
          currentPrice = roundToChartPrecision(nextPrice, latest.symbol);

          const projPnl =
            item.broker === 'mt5'
              ? computeMt5PnlUsd(item.side, entryPrice, currentPrice, item.qty, latest.mt5Info)
              : item.side === 'buy'
              ? (currentPrice - entryPrice) * item.qty
              : (entryPrice - currentPrice) * item.qty;

          if (activeDrawingId) {
            const drw = useTradeStore
              .getState()
              .drawings.find((d) => d.id === activeDrawingId);
            if (drw && drw.points.length >= 3) {
              const nextPts = drw.points.map((pt) => ({ ...pt }));
              if (isTp) nextPts[1] = { ...nextPts[1], price: currentPrice };
              else nextPts[2] = { ...nextPts[2], price: currentPrice };
              updateDrawing(activeDrawingId, { points: nextPts }, false);
            }
          }

          let previewLabel = `${isTp ? 'TP' : 'SL'} → ${formatPrice(currentPrice, latest.symbol)} (${formatPnlUsd(projPnl)})`;
          let previewColor = isTp ? '#089981' : '#F23645';
          if (!isTp) {
            const bePrice = computeBreakevenPrice(entryPrice, item.side);
            if (
              item.broker !== 'mt5' &&
              latest.positionOrderSettings.breakevenOnSl &&
              bePrice > 0 &&
              isSlOnLossSide(item.side, currentPrice, bePrice)
            ) {
              previewLabel = `SL→BE ${formatPrice(currentPrice, latest.symbol)} → ${formatPrice(bePrice, latest.symbol)}`;
              previewColor = '#F59E0B';
            } else if (projPnl > 0) {
              previewLabel = `SL (Lock Profit) → ${formatPrice(currentPrice, latest.symbol)} (${formatPnlUsd(projPnl)})`;
              previewColor = '#089981';
            }
          }

          lastPreview = {
            mode: 'move_tpsl',
            lineId: item.id,
            kind: item.kind,
            side: item.side,
            entryPrice,
            qty: item.qty,
            price: currentPrice,
            label: previewLabel,
            color: previewColor,
            snapPoint: effectiveSnap,
          };
          primitiveRef.current?.setDragPreview(lastPreview);
        }
      };

      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          activeDrag = false;
          restoreDrawing();
          cleanup();
        }
      };

      const cleanup = () => {
        isDraggingRef.current = false;
        primitiveRef.current?.setDragPreview(null);
        window.removeEventListener('mousemove', onWindowMove);
        window.removeEventListener('mouseup', onWindowUp);
        window.removeEventListener('keydown', onKeyDown);
        dragCleanupRef.current = null;
      };

      const onWindowUp = () => {
        const latest = latestRef.current;
        const shouldCommit = activeDrag && lastPreview !== null;
        cleanup();
        if (latest.symbol !== item.symbol) {
          restoreDrawing();
          return;
        }
        if (!shouldCommit) return;

        if (item.kind === 'limit') {
          if (item.broker === 'paper' && item.orderId) {
            updateOrderPrice(item.orderId, currentPrice);
            pushNotification(
              `Limit moved · ${cur.symbol}`,
              `${item.side.toUpperCase()} ${item.qty} @ ${formatPrice(currentPrice, cur.symbol)}`,
              'info'
            );
          } else if (item.broker === 'binance' && item.orderId && latest.bnResolved.supported) {
            const bnSymbol = latest.bnResolved.binanceSymbol;
            void modifyBinanceLimitOrder({
              symbol: bnSymbol,
              market: latest.binanceAccount?.market ?? latest.positionOrderSettings.marketType,
              orderId: item.orderId,
              side: item.side === 'buy' ? 'BUY' : 'SELL',
              quantity: item.qty,
              price: currentPrice,
            })
              .then((res) => {
                pushNotification(
                  `Binance Limit moved · ${bnSymbol}`,
                  `${item.side.toUpperCase()} ${item.qty} @ ${formatPrice(res.price, cur.symbol)}`,
                  'info'
                );
                void refreshBinanceAccount(bnSymbol, { force: true });
              })
              .catch((err) => {
                pushNotification(
                  'Modify limit failed',
                  err instanceof Error ? err.message : 'Request failed',
                  'info'
                );
              });
          } else if (item.broker === 'mt5' && item.ticket) {
            const mt5Err = validateMt5StrictLimitPrice({
              side: item.side,
              price: currentPrice,
              bid: latest.mt5Info?.bid,
              ask: latest.mt5Info?.ask,
              livePrice: latest.livePrice,
              stopsLevelPoints: latest.mt5Info?.stopsLevel,
              point: latest.mt5Info?.point,
            });
            if (mt5Err) {
              pushNotification('MT5 Limit rejected', mt5Err, 'info');
              return;
            }
            void modifyMt5PendingOrder({
              ticket: item.ticket,
              price: currentPrice,
            })
              .then((res) => {
                pushNotification(
                  `MT5 Limit moved · ${res.symbol}`,
                  `#${res.ticket} @ ${formatPrice(res.price, cur.symbol)}`,
                  'info'
                );
                void refreshMt5Account({ force: true });
              })
              .catch((err) => {
                pushNotification(
                  'MT5 modify limit failed',
                  err instanceof Error ? err.message : 'Request failed',
                  'info'
                );
              });
          }
          return;
        }

        // Commit TP / SL on Paper, Binance, or MT5 position
        if (currentKind === 'tp' || currentKind === 'sl') {
          if (item.broker === 'paper' && item.linkedPositionId) {
            updatePositionTpSl(
              item.linkedPositionId,
              currentKind === 'tp'
                ? { takeProfit: currentPrice }
                : { stopLoss: currentPrice, breakevenOnSl: latest.positionOrderSettings.breakevenOnSl }
            );
            playChime('order');
            pushNotification(
              `${currentKind.toUpperCase()} set · ${cur.symbol}`,
              formatPrice(currentPrice, cur.symbol),
              'info'
            );
          } else if (item.broker === 'mt5' && item.ticket) {
            void setMt5PositionTpSl({
              ticket: item.ticket,
              kind: currentKind,
              price: currentPrice,
            })
              .then(() => {
                playChime('order');
                pushNotification(
                  `MT5 ${currentKind.toUpperCase()} set · ${cur.symbol}`,
                  `#${item.ticket} @ ${formatPrice(currentPrice, cur.symbol)}`,
                  'order'
                );
                void refreshMt5Account({ force: true });
              })
              .catch((err) => {
                pushNotification(
                  `MT5 set ${currentKind.toUpperCase()} failed`,
                  err instanceof Error ? err.message : 'Request failed',
                  'info'
                );
                restoreDrawing();
              });
          } else if (item.broker === 'binance' && latest.bnResolved.supported) {
            const bnSymbol = latest.bnResolved.binanceSymbol;
            void setBinancePositionTpSl({
              symbol: bnSymbol,
              side: item.side,
              positionSide: item.positionSide,
              quantity: item.qty,
              kind: currentKind,
              price: currentPrice,
              entryPrice: currentKind === 'sl' ? item.entryPrice : undefined,
              breakevenOnSl:
                currentKind === 'sl' ? latest.positionOrderSettings.breakevenOnSl : undefined,
              workingType:
                currentKind === 'tp'
                  ? getTpWorkingType(latest.positionOrderSettings)
                  : getSlWorkingType(latest.positionOrderSettings),
            })
              .then((res) => {
                playChime('order');
                const detail =
                  res?.orderMode === 'breakeven_stop_limit' && res.breakevenPrice
                    ? `${formatPrice(currentPrice, cur.symbol)} → BE ${formatPrice(res.breakevenPrice, cur.symbol)}`
                    : formatPrice(currentPrice, cur.symbol);
                pushNotification(
                  `Binance ${res?.orderMode === 'breakeven_stop_limit' ? 'SL→BE' : currentKind.toUpperCase()} set · ${bnSymbol}`,
                  detail,
                  'order'
                );
                void refreshBinanceAccount(bnSymbol, { force: true });
              })
              .catch((err) => {
                pushNotification(
                  `Set ${currentKind.toUpperCase()} failed`,
                  err instanceof Error ? err.message : 'Request failed',
                  'info'
                );
                restoreDrawing();
              });
          }
        }
      };

      window.addEventListener('mousemove', onWindowMove);
      window.addEventListener('mouseup', onWindowUp);
      window.addEventListener('keydown', onKeyDown);
      dragCleanupRef.current = cleanup;
    };

    // Bubble-phase contextmenu so DrawingOverlay's capture-phase handler always gets priority
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const cur = latestRef.current;
      if (cur.activeTool !== 'cursor') return;
      const paneSize = getPane0Bounds();
      if (paneSize.width <= 0 || paneSize.height <= 0) return;
      const { x, y } = getLocalXY(e);
      if (x < 0 || y < 0 || x > paneSize.width || y > paneSize.height) return;

      const rawPrice = mainSeries.coordinateToPrice(y);
      if (rawPrice === null || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) <= 0) return;
      const clickedPrice = roundToChartPrecision(Number(rawPrice), cur.symbol);
      const liveP =
        cur.livePrice > 0
          ? cur.livePrice
          : candlesRef.current[candlesRef.current.length - 1]?.close ?? clickedPrice;
      const side: OrderSide = clickedPrice <= liveP ? 'buy' : 'sell';
      const lineHit = primitiveRef.current?.hitTestLines(x, y)?.item ?? null;

      e.preventDefault();
      e.stopPropagation();
      cur.onActivatePane();

      const menuW = 264;
      const menuH = lineHit ? 244 : 198;
      setCtxMenu({
        x: Math.max(8, Math.min(window.innerWidth - menuW - 8, e.clientX)),
        y: Math.max(8, Math.min(window.innerHeight - menuH - 8, e.clientY)),
        price: clickedPrice,
        side,
        lineHit,
      });
    };

    container.addEventListener('mousedown', onMouseDownCapture, { capture: true });
    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('mouseleave', onMouseLeave);
    container.addEventListener('contextmenu', onContextMenu, { capture: false });

    return () => {
      if (hoverRafId !== null) {
        window.cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
        pendingHoverClient = null;
      }
      container.removeEventListener('mousedown', onMouseDownCapture, { capture: true });
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mouseleave', onMouseLeave);
      container.removeEventListener('contextmenu', onContextMenu, { capture: false });
      primitiveRef.current?.setHoveredLine(null, null);
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [
    chartContainerRef,
    chart,
    mainSeries,
    candlesRef,
    updateOrderPrice,
    updatePositionTpSl,
    ensurePositionDrawing,
    updateDrawing,
    refreshBinanceAccount,
    refreshMt5Account,
    pushNotification,
  ]);

  const menuCalc = useMemo(() => {
    if (!ctxMenu) return null;
    if (isMt5Active) {
      return computeMt5QuickLimitOrderParams({
        symbol,
        side: ctxMenu.side,
        limitPrice: ctxMenu.price,
        livePrice: livePrice > 0 ? livePrice : candlesRef.current[candlesRef.current.length - 1]?.close ?? ctxMenu.price,
        settings: positionOrderSettings,
        availableBalance: mt5Account?.freeMargin ?? 0,
        info: mt5Info,
      });
    }
    const avail = isBinanceActive ? binanceAccount?.availableBalance ?? 0 : balance;
    return computeQuickLimitOrderParams({
      symbol,
      side: ctxMenu.side,
      limitPrice: ctxMenu.price,
      settings: positionOrderSettings,
      broker: isBinanceActive ? 'binance' : 'paper',
      availableBalance: avail,
      filters: isBinanceActive ? bnFilters : null,
    });
  }, [ctxMenu, isMt5Active, mt5Account, mt5Info, isBinanceActive, binanceAccount, balance, symbol, positionOrderSettings, bnFilters, livePrice, candlesRef]);

  const executeQuickLimit = useCallback(async () => {
    if (!ctxMenu || !menuCalc) return;
    const { side, price } = ctxMenu;
    setCtxMenu(null);

    if (menuCalc.errors.length > 0) {
      pushNotification('Limit order rejected', menuCalc.errors[0], 'info');
      return;
    }

    if (isMt5Active) {
      try {
        const info = await fetchMt5SymbolInfo(symbol, true);
        const calc = computeMt5QuickLimitOrderParams({
          symbol,
          side,
          limitPrice: price,
          livePrice: livePrice > 0 ? livePrice : candlesRef.current[candlesRef.current.length - 1]?.close ?? price,
          settings: positionOrderSettings,
          availableBalance: mt5Account?.freeMargin ?? 0,
          info,
        });
        if (calc.errors.length > 0) {
          pushNotification('MT5 Limit rejected', calc.errors[0], 'info');
          return;
        }
        const res = await placeMt5Order({
          symbol,
          side,
          type: 'limit',
          volume: calc.qty,
          price: calc.price,
          comment: 'TV-Chart',
        });
        playChime('order');
        const modeTag = mt5Account?.tradeMode === 'real' ? 'LIVE' : 'DEMO';
        pushNotification(
          `MT5 ${modeTag} ${side === 'buy' ? 'BUY' : 'SELL'} LIMIT · ${res.mt5Symbol}`,
          `${res.volume} lot @ ${formatPrice(res.price, symbol)}`,
          'order'
        );
        void refreshMt5Account({ force: true });
      } catch (err) {
        pushNotification(
          'MT5 Limit failed',
          err instanceof Error ? err.message : 'Request failed',
          'info'
        );
      }
      return;
    }

    if (!isBinanceActive) {
      placeOrder({
        symbol,
        side,
        type: 'limit',
        qty: menuCalc.qty,
        price: menuCalc.price || price,
        openBottomPanel: false,
      });
      return;
    }

    if (!binanceConfig?.configured) {
      pushNotification(
        'Binance API not connected',
        'Connect your Binance API key before placing orders.',
        'info'
      );
      setApiSettingsModalOpen(true);
      return;
    }

    try {
      let filters = bnFilters;
      if (!filters) {
        filters = await fetchBinanceSymbolInfo(
          bnResolved.binanceSymbol,
          positionOrderSettings.marketType,
          binanceConfig.mode
        );
      }
      const calc = computeQuickLimitOrderParams({
        symbol,
        side,
        limitPrice: price,
        settings: positionOrderSettings,
        broker: 'binance',
        availableBalance: binanceAccount?.availableBalance ?? 0,
        filters,
      });
      if (calc.errors.length > 0) {
        pushNotification('Binance Limit rejected', calc.errors[0], 'info');
        return;
      }
      const res = await placeBinanceOrder({
        symbol: bnResolved.binanceSymbol,
        market: positionOrderSettings.marketType,
        side: side === 'buy' ? 'BUY' : 'SELL',
        type: 'LIMIT',
        quantity: calc.qty,
        price: calc.price,
        leverage:
          positionOrderSettings.marketType === 'futures'
            ? positionOrderSettings.leverage
            : undefined,
        marginType:
          positionOrderSettings.marketType === 'futures'
            ? positionOrderSettings.marginType
            : undefined,
      });
      playChime('order');
      pushNotification(
        `Binance ${res.mode === 'mainnet' ? 'LIVE' : 'TESTNET'} ${side === 'buy' ? 'BUY' : 'SELL'} LIMIT · ${res.symbol}`,
        `${res.quantity} @ ${formatPrice(res.price, symbol)}`,
        'order'
      );
      void refreshBinanceAccount(bnResolved.binanceSymbol, { force: true });
    } catch (err) {
      pushNotification(
        'Binance Limit failed',
        err instanceof Error ? err.message : 'Request failed',
        'info'
      );
    }
  }, [
    ctxMenu,
    menuCalc,
    isMt5Active,
    mt5Account,
    livePrice,
    candlesRef,
    isBinanceActive,
    binanceConfig,
    bnFilters,
    bnResolved,
    binanceAccount,
    positionOrderSettings,
    symbol,
    placeOrder,
    pushNotification,
    setApiSettingsModalOpen,
    refreshBinanceAccount,
    refreshMt5Account,
  ]);

  if (!ctxMenu || !menuCalc) return null;

  const isBuyLimit = ctxMenu.side === 'buy';
  const sideColor = isBuyLimit ? '#089981' : '#F23645';
  const brokerTag = isMt5Active
    ? `MT5 ${mt5Account?.tradeMode === 'real' ? 'LIVE' : 'DEMO'}`
    : isBinanceActive
    ? `Binance ${positionOrderSettings.marketType === 'futures' ? 'Fut' : 'Spot'}`
    : 'Paper';

  return (
    <div
      className="pointer-events-auto fixed z-50 w-[264px] rounded-lg py-1 text-[12.5px]"
      style={{
        left: `${ctxMenu.x}px`,
        top: `${ctxMenu.y}px`,
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border-strong)',
        boxShadow: 'var(--tv-shadow)',
        color: 'var(--tv-text-primary)',
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="chart-trading-context-menu"
    >
      <button
        type="button"
        onClick={() => void executeQuickLimit()}
        className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
        data-testid="ctx-place-limit-btn"
      >
        {isBuyLimit ? (
          <TrendingUp size={15} className="mt-0.5 shrink-0" style={{ color: sideColor }} />
        ) : (
          <TrendingDown size={15} className="mt-0.5 shrink-0" style={{ color: sideColor }} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: sideColor }}>
              {isBuyLimit ? 'Buy Limit' : 'Sell Limit'} @ {formatPrice(menuCalc.price, symbol)}
            </span>
            <span
              className="rounded px-1.5 py-[1px] text-[9.5px] font-semibold uppercase"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-secondary)',
                border: '1px solid var(--tv-border)',
              }}
            >
              {brokerTag}
            </span>
          </div>
          <span className="text-[11px] tabular-nums" style={{ color: 'var(--tv-text-secondary)' }}>
            {isMt5Active ? 'Lot' : 'Qty'}{' '}
            <strong style={{ color: 'var(--tv-text-bright)' }}>{menuCalc.qty}</strong> · {menuCalc.riskLabel}
          </span>
          {menuCalc.errors.length > 0 && (
            <span className="text-[10.5px]" style={{ color: '#F59E0B' }}>
              {menuCalc.errors[0]}
            </span>
          )}
        </div>
      </button>

      {ctxMenu.lineHit && (
        <>
          <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
          <button
            type="button"
            onClick={() => {
              const target = ctxMenu.lineHit!;
              setCtxMenu(null);
              handleCloseAction(target);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-down-bg)]"
            style={{ color: 'var(--tv-down)' }}
          >
            {ctxMenu.lineHit.kind === 'limit' ? <Trash2 size={13} /> : <XCircle size={13} />}
            <span>
              {ctxMenu.lineHit.kind === 'limit'
                ? `Cancel ${ctxMenu.lineHit.side.toUpperCase()} Limit (${ctxMenu.lineHit.qty})`
                : ctxMenu.lineHit.kind === 'position'
                ? `Close Position (${ctxMenu.lineHit.qty})`
                : `Remove ${ctxMenu.lineHit.kind.toUpperCase()}`}
            </span>
          </button>
        </>
      )}

      <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

      <button
        type="button"
        onClick={() => {
          setCtxMenu(null);
          toggleShowChartOrders();
        }}
        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
        data-testid="ctx-toggle-chart-orders-btn"
      >
        <span className="flex items-center gap-2">
          {showChartOrders ? (
            <EyeOff size={13} style={{ color: 'var(--tv-text-secondary)' }} />
          ) : (
            <Eye size={13} style={{ color: 'var(--tv-accent)' }} />
          )}
          <span style={{ color: showChartOrders ? undefined : 'var(--tv-accent)' }}>
            {showChartOrders ? 'Hide Orders on Chart' : 'Show Orders on Chart'}
          </span>
        </span>
        {tradingLines.length > 0 && (
          <span
            className="rounded px-1.5 py-[1px] text-[10px] font-medium tabular-nums"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              color: showChartOrders ? 'var(--tv-text-secondary)' : 'var(--tv-accent)',
              border: '1px solid var(--tv-border)',
            }}
          >
            {tradingLines.length}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          setCtxMenu(null);
          setOrderSettingsModalOpen(true);
        }}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
      >
        <Settings size={13} style={{ color: 'var(--tv-text-secondary)' }} />
        <span>Order / Risk Settings...</span>
      </button>

      <button
        type="button"
        onClick={() => {
          const p = ctxMenu.price;
          setCtxMenu(null);
          openAlertModal(p, { symbol, interval });
        }}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
      >
        <BellPlus size={13} style={{ color: 'var(--tv-text-secondary)' }} />
        <span>Add Alert @ {formatPrice(ctxMenu.price, symbol)}</span>
      </button>
    </div>
  );
});
ChartTradingOverlay.displayName = 'ChartTradingOverlay';
