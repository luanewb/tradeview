import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_PANES, DEFAULT_WATCHLIST, createIndicatorConfig } from '../constants/defaults';
import type {
  AlertNotification,
  BottomPanelTab,
  ChartPaneConfig,
  ChartStyle,
  CrosshairSyncPayload,
  DrawingObject,
  DrawingTool,
  IndicatorConfig,
  IndicatorType,
  Interval,
  LayoutMode,
  OrderSide,
  OrderType,
  PaperOrder,
  PaperPosition,
  PaperTradeHistory,
  PriceAlert,
  RightPanelTab,
  ThemeMode,
  TickerData,
} from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { playChime } from '../utils/sound';

const INITIAL_BALANCE = 100000;

interface TradeStore {
  // UI & Theme
  theme: ThemeMode;
  layout: LayoutMode;
  syncCrosshair: boolean;
  rightPanelTab: RightPanelTab;
  bottomPanelOpen: boolean;
  bottomPanelTab: BottomPanelTab;
  bottomPanelHeight: number;
  showBuySellButtons: boolean;
  isDemoMode: boolean;

  // Modals (transient)
  symbolSearchOpen: boolean;
  indicatorsModalOpen: boolean;
  alertModalOpen: boolean;
  alertModalDefaultPrice: number | null;
  editingIndicator: { paneId: string; indicatorId: string } | null;

  // Chart panes
  activePaneId: string;
  panes: ChartPaneConfig[];
  crosshairSync: CrosshairSyncPayload | null;

  // Drawing tools
  activeTool: DrawingTool;
  magnetMode: boolean;
  stayInDrawingMode: boolean;
  lockDrawings: boolean;
  hideDrawings: boolean;
  drawings: DrawingObject[];
  selectedDrawingId: string | null;
  undoStack: DrawingObject[][];
  redoStack: DrawingObject[][];

  // Market data
  watchlist: string[];
  tickers: Record<string, TickerData>;

  // Alerts
  alerts: PriceAlert[];
  notifications: AlertNotification[];

  // Paper Trading
  balance: number;
  realizedPnl: number;
  positions: PaperPosition[];
  openOrders: PaperOrder[];
  orderHistory: PaperTradeHistory[];

  // Actions
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLayout: (layout: LayoutMode) => void;
  setSyncCrosshair: (sync: boolean) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  setBottomPanelOpen: (open: boolean) => void;
  setBottomPanelTab: (tab: BottomPanelTab) => void;
  setBottomPanelHeight: (height: number) => void;
  setShowBuySellButtons: (show: boolean) => void;
  setDemoMode: (isDemo: boolean) => void;

  setSymbolSearchOpen: (open: boolean) => void;
  setIndicatorsModalOpen: (open: boolean) => void;
  openAlertModal: (defaultPrice?: number | null) => void;
  closeAlertModal: () => void;
  setEditingIndicator: (payload: { paneId: string; indicatorId: string } | null) => void;

  setActivePaneId: (id: string) => void;
  updatePane: (id: string, patch: Partial<ChartPaneConfig>) => void;
  setActiveSymbol: (symbol: string) => void;
  setActiveInterval: (interval: Interval) => void;
  setActiveChartStyle: (style: ChartStyle) => void;
  addIndicator: (type: IndicatorType, paneId?: string) => void;
  updateIndicator: (paneId: string, indicatorId: string, patch: Partial<IndicatorConfig>) => void;
  removeIndicator: (paneId: string, indicatorId: string) => void;
  toggleIndicatorVisibility: (paneId: string, indicatorId: string) => void;
  clearPaneIndicators: (paneId: string) => void;
  setCrosshairSync: (payload: CrosshairSyncPayload | null) => void;

  setActiveTool: (tool: DrawingTool) => void;
  toggleMagnetMode: () => void;
  toggleStayInDrawingMode: () => void;
  toggleLockDrawings: () => void;
  toggleHideDrawings: () => void;
  addDrawing: (drawing: DrawingObject) => void;
  updateDrawing: (id: string, patch: Partial<DrawingObject>, recordUndo?: boolean) => void;
  deleteDrawing: (id: string) => void;
  clearDrawingsForSymbol: (symbol: string) => void;
  setSelectedDrawingId: (id: string | null) => void;
  undoDrawing: () => void;
  redoDrawing: () => void;

  addToWatchlist: (symbol: string) => void;
  removeFromWatchlist: (symbol: string) => void;
  upsertTickers: (updates: Partial<TickerData>[]) => void;

  addAlert: (alert: Omit<PriceAlert, 'id' | 'active' | 'createdAt'>) => void;
  toggleAlert: (id: string) => void;
  deleteAlert: (id: string) => void;
  pushNotification: (title: string, body: string, type?: AlertNotification['type']) => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;

  placeOrder: (params: {
    symbol: string;
    side: OrderSide;
    type: OrderType;
    qty: number;
    price: number;
    takeProfit?: number;
    stopLoss?: number;
  }) => void;
  closePosition: (positionId: string, exitPrice: number, reason?: PaperTradeHistory['reason']) => void;
  cancelOrder: (orderId: string) => void;
  resetPaperAccount: () => void;
  processPriceTick: (symbol: string, price: number) => void;
}

const lastPriceSeen = new Map<string, number>();

export const useTradeStore = create<TradeStore>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      layout: '1',
      syncCrosshair: true,
      rightPanelTab: 'watchlist',
      bottomPanelOpen: false,
      bottomPanelTab: 'positions',
      bottomPanelHeight: 220,
      showBuySellButtons: true,
      isDemoMode: false,

      symbolSearchOpen: false,
      indicatorsModalOpen: false,
      alertModalOpen: false,
      alertModalDefaultPrice: null,
      editingIndicator: null,

      activePaneId: 'pane-1',
      panes: DEFAULT_PANES,
      crosshairSync: null,

      activeTool: 'cursor',
      magnetMode: false,
      stayInDrawingMode: false,
      lockDrawings: false,
      hideDrawings: false,
      drawings: [],
      selectedDrawingId: null,
      undoStack: [],
      redoStack: [],

      watchlist: DEFAULT_WATCHLIST,
      tickers: {},

      alerts: [],
      notifications: [],

      balance: INITIAL_BALANCE,
      realizedPnl: 0,
      positions: [],
      openOrders: [],
      orderHistory: [],

      setTheme: (theme) => {
        document.documentElement.setAttribute('data-theme', theme);
        set({ theme });
      },
      toggleTheme: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        set({ theme: next });
      },
      setLayout: (layout) => set({ layout }),
      setSyncCrosshair: (syncCrosshair) => set({ syncCrosshair }),
      setRightPanelTab: (tab) =>
        set((s) => ({ rightPanelTab: s.rightPanelTab === tab ? null : tab })),
      setBottomPanelOpen: (bottomPanelOpen) => set({ bottomPanelOpen }),
      setBottomPanelTab: (bottomPanelTab) => set({ bottomPanelTab, bottomPanelOpen: true }),
      setBottomPanelHeight: (bottomPanelHeight) =>
        set({ bottomPanelHeight: Math.max(140, Math.min(480, bottomPanelHeight)) }),
      setShowBuySellButtons: (showBuySellButtons) => set({ showBuySellButtons }),
      setDemoMode: (isDemoMode) => set({ isDemoMode }),

      setSymbolSearchOpen: (symbolSearchOpen) => set({ symbolSearchOpen }),
      setIndicatorsModalOpen: (indicatorsModalOpen) => set({ indicatorsModalOpen }),
      openAlertModal: (defaultPrice = null) =>
        set({ alertModalOpen: true, alertModalDefaultPrice: defaultPrice }),
      closeAlertModal: () => set({ alertModalOpen: false, alertModalDefaultPrice: null }),
      setEditingIndicator: (editingIndicator) => set({ editingIndicator }),

      setActivePaneId: (activePaneId) => set({ activePaneId }),
      updatePane: (id, patch) =>
        set((s) => ({
          panes: s.panes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      setActiveSymbol: (symbol) => {
        const upper = symbol.toUpperCase();
        const { activePaneId, watchlist } = get();
        set((s) => ({
          panes: s.panes.map((p) => (p.id === activePaneId ? { ...p, symbol: upper } : p)),
          selectedDrawingId: null,
          watchlist: watchlist.includes(upper) ? watchlist : watchlist,
        }));
      },
      setActiveInterval: (interval) => {
        const id = get().activePaneId;
        set((s) => ({
          panes: s.panes.map((p) => (p.id === id ? { ...p, interval } : p)),
        }));
      },
      setActiveChartStyle: (style) => {
        const id = get().activePaneId;
        set((s) => ({
          panes: s.panes.map((p) => (p.id === id ? { ...p, style } : p)),
        }));
      },
      addIndicator: (type, paneId) => {
        const targetId = paneId ?? get().activePaneId;
        const cfg = createIndicatorConfig(type);
        set((s) => ({
          panes: s.panes.map((p) => {
            if (p.id !== targetId) return p;
            if (type === 'VOLUME' && p.indicators.some((i) => i.type === 'VOLUME')) {
              return p;
            }
            return { ...p, indicators: [...p.indicators, cfg] };
          }),
        }));
      },
      updateIndicator: (paneId, indicatorId, patch) =>
        set((s) => ({
          panes: s.panes.map((p) =>
            p.id === paneId
              ? {
                  ...p,
                  indicators: p.indicators.map((i) =>
                    i.id === indicatorId ? { ...i, ...patch } : i
                  ),
                }
              : p
          ),
        })),
      removeIndicator: (paneId, indicatorId) =>
        set((s) => ({
          panes: s.panes.map((p) =>
            p.id === paneId
              ? { ...p, indicators: p.indicators.filter((i) => i.id !== indicatorId) }
              : p
          ),
        })),
      toggleIndicatorVisibility: (paneId, indicatorId) =>
        set((s) => ({
          panes: s.panes.map((p) =>
            p.id === paneId
              ? {
                  ...p,
                  indicators: p.indicators.map((i) =>
                    i.id === indicatorId ? { ...i, visible: !i.visible } : i
                  ),
                }
              : p
          ),
        })),
      clearPaneIndicators: (paneId) =>
        set((s) => ({
          panes: s.panes.map((p) => (p.id === paneId ? { ...p, indicators: [] } : p)),
        })),
      setCrosshairSync: (crosshairSync) => set({ crosshairSync }),

      setActiveTool: (activeTool) => set({ activeTool }),
      toggleMagnetMode: () => set((s) => ({ magnetMode: !s.magnetMode })),
      toggleStayInDrawingMode: () => set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode })),
      toggleLockDrawings: () => set((s) => ({ lockDrawings: !s.lockDrawings })),
      toggleHideDrawings: () => set((s) => ({ hideDrawings: !s.hideDrawings })),
      addDrawing: (drawing) =>
        set((s) => ({
          undoStack: [...s.undoStack.slice(-30), s.drawings],
          redoStack: [],
          drawings: [...s.drawings, drawing],
          selectedDrawingId: drawing.id,
          activeTool: s.stayInDrawingMode ? s.activeTool : 'cursor',
        })),
      updateDrawing: (id, patch, recordUndo = false) =>
        set((s) => ({
          undoStack: recordUndo ? [...s.undoStack.slice(-30), s.drawings] : s.undoStack,
          redoStack: recordUndo ? [] : s.redoStack,
          drawings: s.drawings.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        })),
      deleteDrawing: (id) =>
        set((s) => ({
          undoStack: [...s.undoStack.slice(-30), s.drawings],
          redoStack: [],
          drawings: s.drawings.filter((d) => d.id !== id),
          selectedDrawingId: s.selectedDrawingId === id ? null : s.selectedDrawingId,
        })),
      clearDrawingsForSymbol: (symbol) =>
        set((s) => ({
          undoStack: [...s.undoStack.slice(-30), s.drawings],
          redoStack: [],
          drawings: s.drawings.filter((d) => d.symbol !== symbol),
          selectedDrawingId: null,
        })),
      setSelectedDrawingId: (selectedDrawingId) => set({ selectedDrawingId }),
      undoDrawing: () =>
        set((s) => {
          if (s.undoStack.length === 0) return s;
          const prev = s.undoStack[s.undoStack.length - 1];
          return {
            drawings: prev,
            undoStack: s.undoStack.slice(0, -1),
            redoStack: [...s.redoStack.slice(-30), s.drawings],
            selectedDrawingId: null,
          };
        }),
      redoDrawing: () =>
        set((s) => {
          if (s.redoStack.length === 0) return s;
          const next = s.redoStack[s.redoStack.length - 1];
          return {
            drawings: next,
            redoStack: s.redoStack.slice(0, -1),
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            selectedDrawingId: null,
          };
        }),

      addToWatchlist: (symbol) => {
        const upper = symbol.toUpperCase();
        set((s) =>
          s.watchlist.includes(upper) ? s : { watchlist: [...s.watchlist, upper] }
        );
      },
      removeFromWatchlist: (symbol) =>
        set((s) => ({ watchlist: s.watchlist.filter((x) => x !== symbol) })),
      upsertTickers: (updates) => {
        const current = get().tickers;
        const watchlist = get().watchlist;
        const paneSymbols = new Set(get().panes.map((p) => p.symbol));
        const posSymbols = new Set(get().positions.map((p) => p.symbol));
        const orderSymbols = new Set(get().openOrders.map((o) => o.symbol));
        const alertSymbols = new Set(get().alerts.filter((a) => a.active).map((a) => a.symbol));

        const next: Record<string, TickerData> = { ...current };
        const ticksToProcess: [string, number][] = [];
        let changed = false;

        for (const u of updates) {
          if (!u.symbol || u.price === undefined) continue;
          const sym = u.symbol;
          const isRelevant =
            watchlist.includes(sym) ||
            paneSymbols.has(sym) ||
            posSymbols.has(sym) ||
            orderSymbols.has(sym) ||
            alertSymbols.has(sym);
          if (!isRelevant) continue;

          const prev = current[sym];
          let dir: TickerData['lastDirection'] = 'flat';
          if (prev && u.price > prev.price) dir = 'up';
          else if (prev && u.price < prev.price) dir = 'down';

          next[sym] = {
            symbol: sym,
            price: u.price,
            priceChange: u.priceChange ?? prev?.priceChange ?? 0,
            priceChangePercent: u.priceChangePercent ?? prev?.priceChangePercent ?? 0,
            highPrice: u.highPrice ?? prev?.highPrice ?? u.price,
            lowPrice: u.lowPrice ?? prev?.lowPrice ?? u.price,
            volume: u.volume ?? prev?.volume ?? 0,
            quoteVolume: u.quoteVolume ?? prev?.quoteVolume ?? 0,
            lastDirection: dir,
            updatedAt: Date.now(),
          };
          changed = true;
          ticksToProcess.push([sym, u.price]);
        }

        if (changed) {
          set({ tickers: next });
          for (const [sym, price] of ticksToProcess) {
            get().processPriceTick(sym, price);
          }
        }
      },

      addAlert: (alertInput) => {
        const alert: PriceAlert = {
          ...alertInput,
          symbol: alertInput.symbol.toUpperCase(),
          id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          active: true,
          createdAt: Date.now(),
        };
        set((s) => ({ alerts: [alert, ...s.alerts] }));
        get().pushNotification(
          `Alert created · ${alert.symbol}`,
          `${alert.condition === 'crossing_up' ? 'Crossing up' : 'Crossing down'} ${formatPrice(alert.price)}`,
          'info'
        );
      },
      toggleAlert: (id) =>
        set((s) => ({
          alerts: s.alerts.map((a) =>
            a.id === id ? { ...a, active: !a.active, triggeredAt: !a.active ? undefined : a.triggeredAt } : a
          ),
        })),
      deleteAlert: (id) =>
        set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),
      pushNotification: (title, body, type = 'info') => {
        const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((s) => ({
          notifications: [{ id, title, body, type, time: Date.now() }, ...s.notifications].slice(0, 6),
        }));
        window.setTimeout(() => {
          get().dismissNotification(id);
        }, 5500);
      },
      dismissNotification: (id) =>
        set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
      clearNotifications: () => set({ notifications: [] }),

      placeOrder: ({ symbol, side, type, qty, price, takeProfit, stopLoss }) => {
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) return;
        const sym = symbol.toUpperCase();

        if (type === 'market') {
          const position: PaperPosition = {
            id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            symbol: sym,
            side,
            qty,
            entryPrice: price,
            takeProfit: takeProfit && takeProfit > 0 ? takeProfit : undefined,
            stopLoss: stopLoss && stopLoss > 0 ? stopLoss : undefined,
            openedAt: Date.now(),
          };
          set((s) => ({
            positions: [position, ...s.positions],
            bottomPanelOpen: true,
            bottomPanelTab: 'positions',
          }));
          playChime('order');
          get().pushNotification(
            `${side === 'buy' ? 'BUY' : 'SELL'} Market filled · ${sym}`,
            `${qty} @ ${formatPrice(price)}`,
            'order'
          );
        } else {
          const order: PaperOrder = {
            id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            symbol: sym,
            side,
            type,
            qty,
            price,
            takeProfit: takeProfit && takeProfit > 0 ? takeProfit : undefined,
            stopLoss: stopLoss && stopLoss > 0 ? stopLoss : undefined,
            createdAt: Date.now(),
          };
          set((s) => ({
            openOrders: [order, ...s.openOrders],
            bottomPanelOpen: true,
            bottomPanelTab: 'orders',
          }));
          get().pushNotification(
            `${side === 'buy' ? 'BUY' : 'SELL'} Limit placed · ${sym}`,
            `${qty} @ ${formatPrice(price)}`,
            'info'
          );
        }
      },
      closePosition: (positionId, exitPrice, reason = 'manual') => {
        const pos = get().positions.find((p) => p.id === positionId);
        if (!pos) return;
        const pnl =
          pos.side === 'buy'
            ? (exitPrice - pos.entryPrice) * pos.qty
            : (pos.entryPrice - exitPrice) * pos.qty;
        const record: PaperTradeHistory = {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbol: pos.symbol,
          side: pos.side,
          qty: pos.qty,
          entryPrice: pos.entryPrice,
          exitPrice,
          pnl,
          reason,
          openedAt: pos.openedAt,
          closedAt: Date.now(),
        };
        set((s) => ({
          positions: s.positions.filter((p) => p.id !== positionId),
          orderHistory: [record, ...s.orderHistory].slice(0, 200),
          balance: s.balance + pnl,
          realizedPnl: s.realizedPnl + pnl,
        }));
        playChime('order');
        const reasonText = reason === 'tp' ? 'Take Profit' : reason === 'sl' ? 'Stop Loss' : 'Closed';
        get().pushNotification(
          `${reasonText} · ${pos.symbol}`,
          `${pos.side.toUpperCase()} ${pos.qty} @ ${formatPrice(exitPrice)} (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)})`,
          'order'
        );
      },
      cancelOrder: (orderId) =>
        set((s) => ({ openOrders: s.openOrders.filter((o) => o.id !== orderId) })),
      resetPaperAccount: () => {
        set({
          balance: INITIAL_BALANCE,
          realizedPnl: 0,
          positions: [],
          openOrders: [],
          orderHistory: [],
        });
        get().pushNotification('Paper account reset', 'Balance restored to $100,000.00', 'info');
      },

      processPriceTick: (symbol, price) => {
        const prev = lastPriceSeen.get(symbol);
        lastPriceSeen.set(symbol, price);

        const state = get();
        // Check alerts
        const activeAlerts = state.alerts.filter((a) => a.active && a.symbol === symbol);
        if (activeAlerts.length > 0 && prev !== undefined) {
          for (const alert of activeAlerts) {
            const hitUp = alert.condition === 'crossing_up' && prev < alert.price && price >= alert.price;
            const hitDown = alert.condition === 'crossing_down' && prev > alert.price && price <= alert.price;
            if (hitUp || hitDown) {
              set((s) => ({
                alerts: s.alerts.map((a) =>
                  a.id === alert.id ? { ...a, active: false, triggeredAt: Date.now() } : a
                ),
              }));
              playChime('alert');
              get().pushNotification(
                `Alert triggered · ${symbol}`,
                alert.message || `Price crossed ${formatPrice(alert.price)}`,
                'alert'
              );
            }
          }
        }

        // Check limit orders
        const orders = state.openOrders.filter((o) => o.symbol === symbol);
        if (orders.length > 0 && prev !== undefined) {
          for (const o of orders) {
            const fillBuy = o.side === 'buy' && price <= o.price;
            const fillSell = o.side === 'sell' && price >= o.price;
            if (fillBuy || fillSell) {
              set((s) => ({
                openOrders: s.openOrders.filter((x) => x.id !== o.id),
                positions: [
                  {
                    id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    symbol: o.symbol,
                    side: o.side,
                    qty: o.qty,
                    entryPrice: o.price,
                    takeProfit: o.takeProfit,
                    stopLoss: o.stopLoss,
                    openedAt: Date.now(),
                  },
                  ...s.positions,
                ],
              }));
              playChime('order');
              get().pushNotification(
                `Limit filled · ${o.symbol}`,
                `${o.side.toUpperCase()} ${o.qty} @ ${formatPrice(o.price)}`,
                'order'
              );
            }
          }
        }

        // Check TP/SL on positions
        const positions = state.positions.filter((p) => p.symbol === symbol);
        for (const p of positions) {
          if (p.side === 'buy') {
            if (p.takeProfit && price >= p.takeProfit) {
              get().closePosition(p.id, p.takeProfit, 'tp');
            } else if (p.stopLoss && price <= p.stopLoss) {
              get().closePosition(p.id, p.stopLoss, 'sl');
            }
          } else {
            if (p.takeProfit && price <= p.takeProfit) {
              get().closePosition(p.id, p.takeProfit, 'tp');
            } else if (p.stopLoss && price >= p.stopLoss) {
              get().closePosition(p.id, p.stopLoss, 'sl');
            }
          }
        }
      },
    }),
    {
      name: 'tradeview-storage-v1',
      partialize: (state) => ({
        theme: state.theme,
        layout: state.layout,
        syncCrosshair: state.syncCrosshair,
        rightPanelTab: state.rightPanelTab,
        bottomPanelOpen: state.bottomPanelOpen,
        bottomPanelTab: state.bottomPanelTab,
        bottomPanelHeight: state.bottomPanelHeight,
        showBuySellButtons: state.showBuySellButtons,
        activePaneId: state.activePaneId,
        panes: state.panes,
        magnetMode: state.magnetMode,
        stayInDrawingMode: state.stayInDrawingMode,
        lockDrawings: state.lockDrawings,
        hideDrawings: state.hideDrawings,
        drawings: state.drawings,
        watchlist: state.watchlist,
        alerts: state.alerts,
        balance: state.balance,
        realizedPnl: state.realizedPnl,
        positions: state.positions,
        openOrders: state.openOrders,
        orderHistory: state.orderHistory,
      }),
    }
  )
);
