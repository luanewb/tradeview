import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_PANES, DEFAULT_WATCHLIST, createIndicatorConfig } from '../constants/defaults';
import type {
  AlertNotification,
  BottomPanelTab,
  ChartPaneConfig,
  ChartStyle,
  DrawingObject,
  DrawingTemplate,
  DrawingTool,
  FavoriteDrawingTool,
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
  WatchlistItem,
  WatchlistList,
  WatchlistSortKey,
} from '../types/trading';
import { formatPrice } from '../utils/indicators';
import { playChime } from '../utils/sound';

const INITIAL_BALANCE = 100000;

export function getWatchlistSymbols(list: WatchlistList | undefined): string[] {
  if (!list) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list.items) {
    if (item.type === 'symbol' && !seen.has(item.symbol)) {
      seen.add(item.symbol);
      out.push(item.symbol);
    }
  }
  return out;
}

function createDefaultWatchlist(symbols: string[] = DEFAULT_WATCHLIST): WatchlistList {
  return {
    id: 'wl-default',
    name: 'Watchlist',
    items: symbols.map((s) => ({ type: 'symbol', symbol: s })),
    starred: true,
    lastUsedAt: Date.now(),
  };
}

function parseWatchlistText(rawText: string): WatchlistItem[] {
  const items: WatchlistItem[] = [];
  const seen = new Set<string>();
  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('###')) {
      const title = trimmed.slice(3).trim() || 'Section';
      items.push({
        type: 'section',
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        collapsed: false,
      });
      continue;
    }
    const tokens = trimmed.split(/[,;\t]+/);
    for (const token of tokens) {
      let cleaned = token.trim().toUpperCase();
      if (!cleaned) continue;
      if (cleaned.startsWith('###')) {
        items.push({
          type: 'section',
          id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleaned.slice(3).trim() || 'Section',
          collapsed: false,
        });
        continue;
      }
      // Strip exchange prefix like BINANCE:BTCUSDT
      if (cleaned.includes(':')) {
        cleaned = cleaned.split(':').pop() ?? cleaned;
      }
      // Strip perp suffix like .P
      cleaned = cleaned.replace(/\.P$/i, '').replace(/[^A-Z0-9]/g, '');
      if (!cleaned || cleaned === 'SYMBOL') continue;
      if (!/(USDT|BUSD|USDC|BTC|ETH|BNB)$/.test(cleaned)) {
        cleaned = `${cleaned}USDT`;
      }
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        items.push({ type: 'symbol', symbol: cleaned });
      }
    }
  }
  return items;
}

interface TradeStore {
  // UI & Theme
  theme: ThemeMode;
  layout: LayoutMode;
  syncCrosshair: boolean;
  rightPanelTab: RightPanelTab;
  rightSidebarWidth: number;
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
  watchlistManagerOpen: boolean;
  editingIndicator: { paneId: string; indicatorId: string } | null;
  editingDrawingId: string | null;

  // Chart panes
  activePaneId: string;
  panes: ChartPaneConfig[];

  // Drawing tools
  activeTool: DrawingTool;
  magnetMode: boolean;
  stayInDrawingMode: boolean;
  lockDrawings: boolean;
  hideDrawings: boolean;
  favoriteTools: FavoriteDrawingTool[];
  showFavoritesToolbar: boolean;
  favoritesToolbarPos: { x: number; y: number };
  customColors: string[];
  drawingTemplates: DrawingTemplate[];
  drawingToolbarPos: { x: number; y: number } | null;
  drawings: DrawingObject[];
  selectedDrawingId: string | null;
  undoStack: DrawingObject[][];
  redoStack: DrawingObject[][];

  // Multi-watchlist & market data
  watchlists: WatchlistList[];
  activeWatchlistId: string;
  showWatchlistChg: boolean;
  watchlistSort: WatchlistSortKey;
  watchlistSortDir: 'asc' | 'desc';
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
  setRightSidebarWidth: (width: number) => void;
  setBottomPanelOpen: (open: boolean) => void;
  setBottomPanelTab: (tab: BottomPanelTab) => void;
  setBottomPanelHeight: (height: number) => void;
  setShowBuySellButtons: (show: boolean) => void;
  setDemoMode: (isDemo: boolean) => void;

  setSymbolSearchOpen: (open: boolean) => void;
  setIndicatorsModalOpen: (open: boolean) => void;
  openAlertModal: (defaultPrice?: number | null) => void;
  closeAlertModal: () => void;
  setWatchlistManagerOpen: (open: boolean) => void;
  setEditingIndicator: (payload: { paneId: string; indicatorId: string } | null) => void;
  setEditingDrawingId: (id: string | null) => void;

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

  setActiveTool: (tool: DrawingTool) => void;
  toggleMagnetMode: () => void;
  toggleStayInDrawingMode: () => void;
  toggleLockDrawings: () => void;
  toggleHideDrawings: () => void;
  toggleFavoriteTool: (tool: FavoriteDrawingTool) => void;
  toggleShowFavoritesToolbar: () => void;
  setFavoritesToolbarPos: (pos: { x: number; y: number }) => void;
  addCustomColor: (hex: string) => void;
  saveDrawingTemplate: (name: string, drawing: DrawingObject) => void;
  deleteDrawingTemplate: (id: string) => void;
  applyDrawingTemplate: (drawingId: string, template: DrawingTemplate) => void;
  cloneDrawing: (id: string) => void;
  setDrawingToolbarPos: (pos: { x: number; y: number } | null) => void;
  addDrawing: (drawing: DrawingObject) => void;
  updateDrawing: (id: string, patch: Partial<DrawingObject>, recordUndo?: boolean) => void;
  deleteDrawing: (id: string) => void;
  clearDrawingsForSymbol: (symbol: string) => void;
  setSelectedDrawingId: (id: string | null) => void;
  undoDrawing: () => void;
  redoDrawing: () => void;

  // Multi-watchlist actions
  createWatchlist: (name: string, items?: WatchlistItem[]) => string;
  selectWatchlist: (id: string) => void;
  renameWatchlist: (id: string, name: string) => void;
  duplicateWatchlist: (id: string, newName: string) => string | null;
  deleteWatchlist: (id: string) => void;
  toggleStarWatchlist: (id: string) => void;
  clearWatchlist: (id: string) => void;
  addSectionToWatchlist: (listId: string, title?: string) => string;
  renameSection: (listId: string, sectionId: string, title: string) => void;
  toggleSectionCollapsed: (listId: string, sectionId: string) => void;
  removeSection: (listId: string, sectionId: string) => void;
  addToWatchlist: (symbol: string) => void;
  removeFromWatchlist: (symbol: string) => void;
  importSymbolsToWatchlist: (listId: string, rawText: string) => number;
  setShowWatchlistChg: (show: boolean) => void;
  setWatchlistSort: (key: WatchlistSortKey, dir?: 'asc' | 'desc') => void;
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
      rightSidebarWidth: 315,
      bottomPanelOpen: false,
      bottomPanelTab: 'positions',
      bottomPanelHeight: 220,
      showBuySellButtons: true,
      isDemoMode: false,

      symbolSearchOpen: false,
      indicatorsModalOpen: false,
      alertModalOpen: false,
      alertModalDefaultPrice: null,
      watchlistManagerOpen: false,
      editingIndicator: null,
      editingDrawingId: null,

      activePaneId: 'pane-1',
      panes: DEFAULT_PANES,

      activeTool: 'cursor',
      magnetMode: false,
      stayInDrawingMode: false,
      lockDrawings: false,
      hideDrawings: false,
      favoriteTools: ['trendline', 'ray', 'hray'],
      showFavoritesToolbar: true,
      favoritesToolbarPos: { x: 268, y: 74 },
      customColors: ['#FF00FF', '#206B50', '#6E2634'],
      drawingTemplates: [],
      drawingToolbarPos: null,
      drawings: [],
      selectedDrawingId: null,
      undoStack: [],
      redoStack: [],

      watchlists: [createDefaultWatchlist()],
      activeWatchlistId: 'wl-default',
      showWatchlistChg: true,
      watchlistSort: 'manual',
      watchlistSortDir: 'asc',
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
      setRightSidebarWidth: (width) =>
        set({ rightSidebarWidth: Math.max(260, Math.min(480, Math.round(width))) }),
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
      setWatchlistManagerOpen: (watchlistManagerOpen) => set({ watchlistManagerOpen }),
      setEditingIndicator: (editingIndicator) => set({ editingIndicator }),
      setEditingDrawingId: (editingDrawingId) => set({ editingDrawingId }),

      setActivePaneId: (activePaneId) => set({ activePaneId }),
      updatePane: (id, patch) =>
        set((s) => ({
          panes: s.panes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      setActiveSymbol: (symbol) => {
        const upper = symbol.toUpperCase();
        const { activePaneId } = get();
        set((s) => ({
          panes: s.panes.map((p) => (p.id === activePaneId ? { ...p, symbol: upper } : p)),
          selectedDrawingId: null,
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

      setActiveTool: (activeTool) => set({ activeTool }),
      toggleMagnetMode: () => set((s) => ({ magnetMode: !s.magnetMode })),
      toggleStayInDrawingMode: () => set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode })),
      toggleLockDrawings: () => set((s) => ({ lockDrawings: !s.lockDrawings })),
      toggleHideDrawings: () => set((s) => ({ hideDrawings: !s.hideDrawings })),
      toggleFavoriteTool: (tool) =>
        set((s) => {
          const exists = s.favoriteTools.includes(tool);
          const next = exists
            ? s.favoriteTools.filter((t) => t !== tool)
            : [...s.favoriteTools, tool];
          return {
            favoriteTools: next,
            showFavoritesToolbar: !exists ? true : s.showFavoritesToolbar,
          };
        }),
      toggleShowFavoritesToolbar: () =>
        set((s) => ({ showFavoritesToolbar: !s.showFavoritesToolbar })),
      setFavoritesToolbarPos: (pos) =>
        set({
          favoritesToolbarPos: {
            x: Math.max(0, Math.round(pos.x)),
            y: Math.max(0, Math.round(pos.y)),
          },
        }),
      addCustomColor: (hex) => {
        const clean = hex.toUpperCase();
        set((s) => ({
          customColors: s.customColors.includes(clean)
            ? s.customColors
            : [...s.customColors, clean].slice(-12),
        }));
      },
      saveDrawingTemplate: (name, drawing) => {
        const clean = name.trim();
        if (!clean) return;
        const tpl: DrawingTemplate = {
          id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: clean,
          color: drawing.color,
          opacity: drawing.opacity ?? 100,
          lineWidth: drawing.lineWidth,
          lineStyle: drawing.lineStyle,
          textColor: drawing.textColor,
          textOpacity: drawing.textOpacity ?? 100,
          fontSize: drawing.fontSize ?? 12,
          showPriceLabel: drawing.showPriceLabel ?? true,
        };
        set((s) => ({ drawingTemplates: [...s.drawingTemplates, tpl] }));
      },
      deleteDrawingTemplate: (id) =>
        set((s) => ({ drawingTemplates: s.drawingTemplates.filter((t) => t.id !== id) })),
      applyDrawingTemplate: (drawingId, tpl) =>
        set((s) => ({
          undoStack: [...s.undoStack.slice(-30), s.drawings],
          redoStack: [],
          drawings: s.drawings.map((d) =>
            d.id === drawingId
              ? {
                  ...d,
                  color: tpl.color,
                  opacity: tpl.opacity,
                  lineWidth: tpl.lineWidth,
                  lineStyle: tpl.lineStyle,
                  textColor: tpl.textColor ?? d.textColor,
                  textOpacity: tpl.textOpacity ?? d.textOpacity,
                  fontSize: tpl.fontSize ?? d.fontSize,
                  showPriceLabel: tpl.showPriceLabel ?? d.showPriceLabel,
                }
              : d
          ),
        })),
      cloneDrawing: (id) =>
        set((s) => {
          const src = s.drawings.find((d) => d.id === id);
          if (!src) return s;
          const offset = (src.points[0]?.price || 100) * 0.008;
          const cloned: DrawingObject = {
            ...src,
            id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            points: src.points.map((p) => ({ time: p.time, price: p.price + offset })),
            locked: false,
          };
          return {
            undoStack: [...s.undoStack.slice(-30), s.drawings],
            redoStack: [],
            drawings: [...s.drawings, cloned],
            selectedDrawingId: cloned.id,
          };
        }),
      setDrawingToolbarPos: (pos) => set({ drawingToolbarPos: pos }),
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

      // Multi-Watchlist actions
      createWatchlist: (name, items = []) => {
        const cleanName = name.trim() || 'New List';
        const id = `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newList: WatchlistList = {
          id,
          name: cleanName,
          items,
          starred: false,
          lastUsedAt: Date.now(),
        };
        set((s) => ({
          watchlists: [newList, ...s.watchlists],
          activeWatchlistId: id,
        }));
        return id;
      },
      selectWatchlist: (id) =>
        set((s) => ({
          activeWatchlistId: s.watchlists.some((w) => w.id === id) ? id : s.activeWatchlistId,
          watchlists: s.watchlists.map((w) =>
            w.id === id ? { ...w, lastUsedAt: Date.now() } : w
          ),
        })),
      renameWatchlist: (id, name) => {
        const clean = name.trim();
        if (!clean) return;
        set((s) => ({
          watchlists: s.watchlists.map((w) => (w.id === id ? { ...w, name: clean } : w)),
        }));
      },
      duplicateWatchlist: (id, newName) => {
        const src = get().watchlists.find((w) => w.id === id);
        if (!src) return null;
        const clonedItems: WatchlistItem[] = src.items.map((item) =>
          item.type === 'section'
            ? {
                ...item,
                id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              }
            : { ...item }
        );
        return get().createWatchlist(newName.trim() || `${src.name} Copy`, clonedItems);
      },
      deleteWatchlist: (id) =>
        set((s) => {
          if (s.watchlists.length <= 1) return s;
          const remaining = s.watchlists.filter((w) => w.id !== id);
          const nextActive =
            s.activeWatchlistId === id ? remaining[0].id : s.activeWatchlistId;
          return { watchlists: remaining, activeWatchlistId: nextActive };
        }),
      toggleStarWatchlist: (id) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === id ? { ...w, starred: !w.starred } : w
          ),
        })),
      clearWatchlist: (id) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) => (w.id === id ? { ...w, items: [] } : w)),
        })),
      addSectionToWatchlist: (listId, title = 'NEW SECTION') => {
        const secId = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === listId
              ? {
                  ...w,
                  items: [
                    ...w.items,
                    { type: 'section', id: secId, title, collapsed: false },
                  ],
                }
              : w
          ),
        }));
        return secId;
      },
      renameSection: (listId, sectionId, title) => {
        const clean = title.trim();
        if (!clean) return;
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === listId
              ? {
                  ...w,
                  items: w.items.map((item) =>
                    item.type === 'section' && item.id === sectionId
                      ? { ...item, title: clean }
                      : item
                  ),
                }
              : w
          ),
        }));
      },
      toggleSectionCollapsed: (listId, sectionId) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === listId
              ? {
                  ...w,
                  items: w.items.map((item) =>
                    item.type === 'section' && item.id === sectionId
                      ? { ...item, collapsed: !item.collapsed }
                      : item
                  ),
                }
              : w
          ),
        })),
      removeSection: (listId, sectionId) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === listId
              ? {
                  ...w,
                  items: w.items.filter(
                    (item) => !(item.type === 'section' && item.id === sectionId)
                  ),
                }
              : w
          ),
        })),
      addToWatchlist: (symbol) => {
        const upper = symbol.toUpperCase();
        set((s) => ({
          watchlists: s.watchlists.map((w) => {
            if (w.id !== s.activeWatchlistId) return w;
            if (w.items.some((i) => i.type === 'symbol' && i.symbol === upper)) return w;
            return { ...w, items: [...w.items, { type: 'symbol', symbol: upper }] };
          }),
        }));
      },
      removeFromWatchlist: (symbol) =>
        set((s) => ({
          watchlists: s.watchlists.map((w) =>
            w.id === s.activeWatchlistId
              ? {
                  ...w,
                  items: w.items.filter(
                    (i) => !(i.type === 'symbol' && i.symbol === symbol)
                  ),
                }
              : w
          ),
        })),
      importSymbolsToWatchlist: (listId, rawText) => {
        const parsed = parseWatchlistText(rawText);
        if (parsed.length === 0) return 0;
        let added = 0;
        set((s) => ({
          watchlists: s.watchlists.map((w) => {
            if (w.id !== listId) return w;
            const existing = new Set(getWatchlistSymbols(w));
            const nextItems = [...w.items];
            for (const item of parsed) {
              if (item.type === 'section') {
                nextItems.push(item);
              } else if (!existing.has(item.symbol)) {
                existing.add(item.symbol);
                nextItems.push(item);
                added += 1;
              }
            }
            return { ...w, items: nextItems };
          }),
        }));
        return added;
      },
      setShowWatchlistChg: (showWatchlistChg) => set({ showWatchlistChg }),
      setWatchlistSort: (key, dir) =>
        set((s) => {
          if (key === 'manual') return { watchlistSort: 'manual', watchlistSortDir: 'asc' };
          const nextDir =
            dir ?? (s.watchlistSort === key ? (s.watchlistSortDir === 'asc' ? 'desc' : 'asc') : 'desc');
          return { watchlistSort: key, watchlistSortDir: nextDir };
        }),

      upsertTickers: (updates) => {
        const state = get();
        const activeList = state.watchlists.find((w) => w.id === state.activeWatchlistId) ?? state.watchlists[0];
        const wlSymbols = new Set(getWatchlistSymbols(activeList));
        const paneSymbols = new Set(state.panes.map((p) => p.symbol));
        const posSymbols = new Set(state.positions.map((p) => p.symbol));
        const orderSymbols = new Set(state.openOrders.map((o) => o.symbol));
        const alertSymbols = new Set(state.alerts.filter((a) => a.active).map((a) => a.symbol));

        const next: Record<string, TickerData> = { ...state.tickers };
        const ticksToProcess: [string, number][] = [];
        let changed = false;

        for (const u of updates) {
          if (!u.symbol || u.price === undefined) continue;
          const sym = u.symbol;
          const isRelevant =
            wlSymbols.has(sym) ||
            paneSymbols.has(sym) ||
            posSymbols.has(sym) ||
            orderSymbols.has(sym) ||
            alertSymbols.has(sym);
          if (!isRelevant) continue;

          const prev = state.tickers[sym];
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
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Record<string, unknown>;
        const merged = { ...currentState, ...persisted } as TradeStore;
        // Migrate legacy v1.0.0 watchlist: string[] -> watchlists: WatchlistList[]
        if (!Array.isArray(persisted.watchlists) || persisted.watchlists.length === 0) {
          const legacy = Array.isArray(persisted.watchlist)
            ? (persisted.watchlist as string[])
            : DEFAULT_WATCHLIST;
          const wl = createDefaultWatchlist(legacy.length > 0 ? legacy : DEFAULT_WATCHLIST);
          merged.watchlists = [wl];
          merged.activeWatchlistId = wl.id;
        }
        return merged;
      },
      partialize: (state) => ({
        theme: state.theme,
        layout: state.layout,
        syncCrosshair: state.syncCrosshair,
        rightPanelTab: state.rightPanelTab,
        rightSidebarWidth: state.rightSidebarWidth,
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
        favoriteTools: state.favoriteTools,
        showFavoritesToolbar: state.showFavoritesToolbar,
        favoritesToolbarPos: state.favoritesToolbarPos,
        customColors: state.customColors,
        drawingTemplates: state.drawingTemplates,
        drawingToolbarPos: state.drawingToolbarPos,
        drawings: state.drawings,
        watchlists: state.watchlists,
        activeWatchlistId: state.activeWatchlistId,
        showWatchlistChg: state.showWatchlistChg,
        watchlistSort: state.watchlistSort,
        watchlistSortDir: state.watchlistSortDir,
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
