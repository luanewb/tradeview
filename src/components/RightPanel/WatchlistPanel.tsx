import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eraser,
  FolderOpen,
  ListPlus,
  Pencil,
  Rows3,
  Upload,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolInfo } from '../../constants/markets';
import { prefetchKlines } from '../../services/binance';
import { SymbolLogo } from '../Common/SymbolLogo';
import { getDisplayWatchlistRows, useTradeStore } from '../../store/useTradeStore';
import type { TickerData, WatchlistDragKey, WatchlistItem, WatchlistSortKey } from '../../types/trading';
import { formatPrice, formatVolume } from '../../utils/indicators';
import {
  StarIcon,
  TvChevronDownIcon,
  TvChevronUpIcon,
  TvMoreIcon,
  TvPlusIcon,
  TvSectionChevronDownIcon,
  TvSectionChevronRightIcon,
  TvWatchlistTrashIcon,
} from '../icons/TvIcons';

type PromptMode = 'create' | 'rename' | 'copy' | null;

type DragPreviewInfo =
  | {
      type: 'symbol';
      symbol: string;
      priceText: string;
      chgPercentText: string;
      isUp: boolean;
    }
  | {
      type: 'section';
      title: string;
      collapsed: boolean;
    };

interface PendingDrag {
  item: WatchlistDragKey;
  startX: number;
  startY: number;
  offsetY: number;
  rowLeft: number;
  rowWidth: number;
  rowHeight: number;
  preview: DragPreviewInfo;
}

interface ActiveDragState {
  item: WatchlistDragKey;
  offsetY: number;
  pointerY: number;
  rowLeft: number;
  rowWidth: number;
  rowHeight: number;
  dropSlot: number;
  preview: DragPreviewInfo;
}

function getRowDomKey(item: WatchlistItem): string {
  return item.type === 'symbol' ? `sym:${item.symbol}` : `sec:${item.id}`;
}

function toDragKey(item: WatchlistItem): WatchlistDragKey {
  return item.type === 'symbol'
    ? { type: 'symbol', symbol: item.symbol }
    : { type: 'section', id: item.id };
}

function matchesDragKey(item: WatchlistItem, key: WatchlistDragKey): boolean {
  return key.type === 'symbol'
    ? item.type === 'symbol' && item.symbol === key.symbol
    : item.type === 'section' && item.id === key.id;
}

const EMPTY_TICKERS: Record<string, TickerData> = {};

interface WatchlistSymbolRowProps {
  sym: string;
  domKey: string;
  gridCols: string;
  isSelected: boolean;
  isBeingDragged: boolean;
  showWatchlistChg: boolean;
  showTopIndicator: boolean;
  showBottomIndicator: boolean;
  onRowRef: (domKey: string, el: HTMLDivElement | null, isSelected: boolean) => void;
  onRowPointerDown: (
    e: React.PointerEvent<HTMLDivElement>,
    item: WatchlistDragKey,
    preview: DragPreviewInfo
  ) => void;
  onRowMouseEnter: (sym: string) => void;
  onRowMouseLeave: () => void;
  onSelectSymbol: (sym: string) => void;
  onRemoveSymbol: (sym: string) => void;
}

const WatchlistSymbolRow = React.memo<WatchlistSymbolRowProps>(
  ({
    sym,
    domKey,
    gridCols,
    isSelected,
    isBeingDragged,
    showWatchlistChg,
    showTopIndicator,
    showBottomIndicator,
    onRowRef,
    onRowPointerDown,
    onRowMouseEnter,
    onRowMouseLeave,
    onSelectSymbol,
    onRemoveSymbol,
  }) => {
    const t = useTradeStore((s) => s.tickers[sym]);
    const info = useMemo(() => getSymbolInfo(sym), [sym]);
    const priceSpanRef = useRef<HTMLSpanElement>(null);
    const prevPriceRef = useRef<number | undefined>(t?.price);
    const flashRafRef = useRef<number | null>(null);

    useEffect(() => {
      const nextPrice = t?.price;
      const prevPrice = prevPriceRef.current;
      prevPriceRef.current = nextPrice;
      const el = priceSpanRef.current;
      if (!el || nextPrice === undefined || prevPrice === undefined || nextPrice === prevPrice) {
        return;
      }
      const cls = nextPrice > prevPrice ? 'flash-up' : 'flash-down';
      el.classList.remove('flash-up', 'flash-down');
      if (flashRafRef.current !== null) {
        window.cancelAnimationFrame(flashRafRef.current);
      }
      flashRafRef.current = window.requestAnimationFrame(() => {
        flashRafRef.current = null;
        priceSpanRef.current?.classList.add(cls);
      });
    }, [t?.price]);

    useEffect(() => {
      return () => {
        if (flashRafRef.current !== null) {
          window.cancelAnimationFrame(flashRafRef.current);
        }
      };
    }, []);

    const isUp = (t?.priceChangePercent ?? 0) >= 0;
    const priceText = t ? formatPrice(t.price, sym) : '—';
    const chgPercentText = t ? `${isUp ? '+' : ''}${t.priceChangePercent.toFixed(2)}%` : '—';

    return (
      <div
        ref={(el) => onRowRef(domKey, el, isSelected)}
        onPointerDown={(e) =>
          onRowPointerDown(
            e,
            { type: 'symbol', symbol: sym },
            {
              type: 'symbol',
              symbol: sym,
              priceText,
              chgPercentText,
              isUp,
            }
          )
        }
        className={`group relative grid h-[31px] cursor-pointer ${gridCols} items-center gap-1.5 px-3 text-[14px] font-normal leading-[18px] tabular-nums transition-colors hover:bg-[var(--tv-bg-hover)] ${
          isBeingDragged ? 'select-none opacity-35' : ''
        }`}
        style={{
          backgroundColor: isSelected ? 'var(--tv-bg-selected-row)' : undefined,
          borderBottom: '1px solid var(--tv-border-subtle)',
        }}
        onMouseEnter={() => onRowMouseEnter(sym)}
        onMouseLeave={onRowMouseLeave}
        onClick={() => onSelectSymbol(sym)}
        data-testid={`watchlist-row-${sym}`}
      >
        {showTopIndicator && (
          <div
            className="pointer-events-none absolute -top-[1px] left-0 right-0 z-20 h-[2px]"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            <span
              className="absolute -left-[3px] top-1/2 h-[8px] w-[8px] -translate-y-1/2 rounded-full"
              style={{ backgroundColor: 'var(--tv-accent)' }}
            />
          </div>
        )}
        <div className="flex min-w-0 items-center gap-1.5">
          <SymbolLogo
            info={info}
            size={18}
            ringColor={isSelected ? 'var(--tv-bg-selected-row)' : 'var(--tv-bg-panel)'}
          />
          <span
            className="truncate font-normal"
            style={{
              color: isSelected ? 'var(--tv-text-white)' : 'var(--tv-text-primary)',
            }}
          >
            {sym}
          </span>
        </div>
        <span
          ref={priceSpanRef}
          className="truncate rounded px-0.5 text-right font-normal"
          style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
        >
          {priceText}
        </span>
        {showWatchlistChg && (
          <span
            className="truncate text-right font-normal"
            style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
          >
            {t ? `${isUp ? '+' : ''}${formatPrice(t.priceChange, sym)}` : '—'}
          </span>
        )}
        <span
          className="text-right font-normal"
          style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
        >
          {chgPercentText}
        </span>
        <button
          type="button"
          className="absolute right-[4px] top-1/2 z-10 hidden h-[24px] w-[24px] -translate-y-1/2 items-center justify-center rounded-[6px] transition-colors hover:bg-[var(--tv-bg-active-hover)] group-hover:flex"
          style={{
            backgroundColor: 'var(--tv-bg-active)',
            color: 'var(--tv-text-bright)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onRemoveSymbol(sym);
          }}
          title="Remove"
        >
          <TvWatchlistTrashIcon size={18} />
        </button>
        {showBottomIndicator && (
          <div
            className="pointer-events-none absolute -bottom-[1px] left-0 right-0 z-20 h-[2px]"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            <span
              className="absolute -left-[3px] top-1/2 h-[8px] w-[8px] -translate-y-1/2 rounded-full"
              style={{ backgroundColor: 'var(--tv-accent)' }}
            />
          </div>
        )}
      </div>
    );
  }
);
WatchlistSymbolRow.displayName = 'WatchlistSymbolRow';

export const WatchlistPanel: React.FC = () => {
  const {
    theme,
    watchlists,
    activeWatchlistId,
    tickers,
    activeSymbol,
    showWatchlistChg,
    watchlistSort,
    watchlistSortDir,
    setActiveSymbol,
    setSymbolSearchOpen,
    removeFromWatchlist,
    createWatchlist,
    selectWatchlist,
    renameWatchlist,
    duplicateWatchlist,
    clearWatchlist,
    toggleStarWatchlist,
    addSectionToWatchlist,
    renameSection,
    toggleSectionCollapsed,
    removeSection,
    importSymbolsToWatchlist,
    setWatchlistManagerOpen,
    setShowWatchlistChg,
    setWatchlistSort,
    reorderWatchlistItem,
    placeOrder,
    setRightPanelTab,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        theme: s.theme,
        watchlists: s.watchlists,
        activeWatchlistId: s.activeWatchlistId,
        tickers: s.watchlistSort === 'manual' ? EMPTY_TICKERS : s.tickers,
        activeSymbol: pane.symbol,
        showWatchlistChg: s.showWatchlistChg,
        watchlistSort: s.watchlistSort,
        watchlistSortDir: s.watchlistSortDir,
        setActiveSymbol: s.setActiveSymbol,
        setSymbolSearchOpen: s.setSymbolSearchOpen,
        removeFromWatchlist: s.removeFromWatchlist,
        createWatchlist: s.createWatchlist,
        selectWatchlist: s.selectWatchlist,
        renameWatchlist: s.renameWatchlist,
        duplicateWatchlist: s.duplicateWatchlist,
        clearWatchlist: s.clearWatchlist,
        toggleStarWatchlist: s.toggleStarWatchlist,
        addSectionToWatchlist: s.addSectionToWatchlist,
        renameSection: s.renameSection,
        toggleSectionCollapsed: s.toggleSectionCollapsed,
        removeSection: s.removeSection,
        importSymbolsToWatchlist: s.importSymbolsToWatchlist,
        setWatchlistManagerOpen: s.setWatchlistManagerOpen,
        setShowWatchlistChg: s.setShowWatchlistChg,
        setWatchlistSort: s.setWatchlistSort,
        reorderWatchlistItem: s.reorderWatchlistItem,
        placeOrder: s.placeOrder,
        setRightPanelTab: s.setRightPanelTab,
        pushNotification: s.pushNotification,
      };
    })
  );

  const activeList = watchlists.find((w) => w.id === activeWatchlistId) ?? watchlists[0];
  const recentLists = useMemo(
    () => [...watchlists].sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 8),
    [watchlists]
  );
  const starredLists = useMemo(
    () => watchlists.filter((w) => Boolean(w.starred)),
    [watchlists]
  );

  const [listMenuOpen, setListMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [promptMode, setPromptMode] = useState<PromptMode>(null);
  const [promptValue, setPromptValue] = useState('');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionVal, setEditingSectionVal] = useState('');
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);

  const headerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeRowRef = useRef<HTMLDivElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const rowElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingDragRef = useRef<PendingDrag | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const pointerYRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const hoverPrefetchTimerRef = useRef<number | null>(null);
  const reorderRef = useRef(reorderWatchlistItem);
  reorderRef.current = reorderWatchlistItem;

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeSymbol, activeWatchlistId]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setListMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const openPrompt = (mode: Exclude<PromptMode, null>) => {
    setListMenuOpen(false);
    setPromptMode(mode);
    if (mode === 'create') setPromptValue('');
    else if (mode === 'rename') setPromptValue(activeList.name);
    else setPromptValue(`${activeList.name} Copy`);
  };

  const submitPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promptValue.trim();
    if (!clean) return;
    if (promptMode === 'create') {
      createWatchlist(clean, []);
      pushNotification('Watchlist created', `Switched to "${clean}"`, 'info');
    } else if (promptMode === 'rename') {
      renameWatchlist(activeList.id, clean);
    } else if (promptMode === 'copy') {
      duplicateWatchlist(activeList.id, clean);
      pushNotification('Watchlist copied', `Created "${clean}"`, 'info');
    }
    setPromptMode(null);
    setPromptValue('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      const listName = file.name.replace(/\.(txt|csv)$/i, '') || 'Imported';
      const newId = createWatchlist(listName, []);
      const count = importSymbolsToWatchlist(newId, content);
      pushNotification(
        `Imported "${listName}"`,
        count > 0 ? `Added ${count} symbol(s)` : 'No valid symbols found in file',
        'info'
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportList = () => {
    const lines = activeList.items.map((item) => {
      if (item.type === 'section') return `###${item.title}`;
      const info = getSymbolInfo(item.symbol);
      return `${info.exchange}:${item.symbol}`;
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeList.name.replace(/\s+/g, '_')}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    setMoreMenuOpen(false);
  };

  const handleRowPointerDownRef = useRef<
    | ((
        e: React.PointerEvent<HTMLDivElement>,
        item: WatchlistDragKey,
        preview: DragPreviewInfo
      ) => void)
    | null
  >(null);

  const stableRowRef = useCallback(
    (domKey: string, el: HTMLDivElement | null, isSelected: boolean) => {
      if (el) rowElsRef.current.set(domKey, el);
      else rowElsRef.current.delete(domKey);
      if (isSelected) activeRowRef.current = el;
    },
    []
  );

  const stableRowPointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      item: WatchlistDragKey,
      preview: DragPreviewInfo
    ) => {
      handleRowPointerDownRef.current?.(e, item, preview);
    },
    []
  );

  const stableRowMouseEnter = useCallback((sym: string) => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
    }
    hoverPrefetchTimerRef.current = window.setTimeout(() => {
      hoverPrefetchTimerRef.current = null;
      const st = useTradeStore.getState();
      const activePane = st.panes.find((p) => p.id === st.activePaneId) ?? st.panes[0];
      if (!activePane || activePane.symbol === sym) return;
      void prefetchKlines(sym, activePane.interval);
    }, 60);
  }, []);

  const stableRowMouseLeave = useCallback(() => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  }, []);

  const stableSelectSymbol = useCallback(
    (sym: string) => {
      if (suppressClickRef.current) return;
      setActiveSymbol(sym);
    },
    [setActiveSymbol]
  );

  // Apply sorting cleanly (per-section sort while preserving headers & collapsed groups)
  const displayRows = useMemo(
    () => getDisplayWatchlistRows(activeList, tickers, watchlistSort, watchlistSortDir),
    [activeList, tickers, watchlistSort, watchlistSortDir]
  );

  const displayRowsRef = useRef(displayRows);
  displayRowsRef.current = displayRows;
  const activeListIdRef = useRef(activeList.id);
  activeListIdRef.current = activeList.id;

  const computeDropSlot = (clientY: number): number => {
    const rows = displayRowsRef.current;
    for (let i = 0; i < rows.length; i += 1) {
      const el = rowElsRef.current.get(getRowDomKey(rows[i]));
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        return i;
      }
    }
    return rows.length;
  };

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      if (hoverPrefetchTimerRef.current !== null) {
        window.clearTimeout(hoverPrefetchTimerRef.current);
        hoverPrefetchTimerRef.current = null;
      }
    };
  }, []);

  const handleRowPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: WatchlistDragKey,
    preview: DragPreviewInfo
  ) => {
    if (e.button !== 0) return;
    if (editingSectionId !== null) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, a')) return;

    const rect = e.currentTarget.getBoundingClientRect();
    pendingDragRef.current = {
      item,
      startX: e.clientX,
      startY: e.clientY,
      offsetY: e.clientY - rect.top,
      rowLeft: rect.left,
      rowWidth: rect.width,
      rowHeight: rect.height,
      preview,
    };
    pointerYRef.current = e.clientY;

    const stopAutoScroll = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    const startAutoScroll = () => {
      if (rafRef.current !== null) return;
      const tick = () => {
        const drag = activeDragRef.current;
        const container = listScrollRef.current;
        if (!drag || !container) {
          rafRef.current = null;
          return;
        }
        const rect = container.getBoundingClientRect();
        const edge = 36;
        const py = pointerYRef.current;
        let delta = 0;
        if (py < rect.top + edge) {
          delta = -Math.ceil(((rect.top + edge - py) / edge) * 12);
        } else if (py > rect.bottom - edge) {
          delta = Math.ceil(((py - (rect.bottom - edge)) / edge) * 12);
        }
        if (delta !== 0) {
          const prevScroll = container.scrollTop;
          container.scrollTop += delta;
          if (container.scrollTop !== prevScroll) {
            const nextSlot = computeDropSlot(py);
            if (nextSlot !== drag.dropSlot) {
              const updated: ActiveDragState = { ...drag, pointerY: py, dropSlot: nextSlot };
              activeDragRef.current = updated;
              setDragState(updated);
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKeyDown);
      stopAutoScroll();
      pendingDragRef.current = null;
      activeDragRef.current = null;
      setDragState(null);
      document.body.style.cursor = '';
      dragCleanupRef.current = null;
    };

    const onPointerMove = (ev: PointerEvent) => {
      pointerYRef.current = ev.clientY;
      const pending = pendingDragRef.current;
      const active = activeDragRef.current;

      if (!active && pending) {
        const dx = ev.clientX - pending.startX;
        const dy = ev.clientY - pending.startY;
        if (Math.hypot(dx, dy) < 4) return;
        const dropSlot = computeDropSlot(ev.clientY);
        const started: ActiveDragState = {
          item: pending.item,
          offsetY: pending.offsetY,
          pointerY: ev.clientY,
          rowLeft: pending.rowLeft,
          rowWidth: pending.rowWidth,
          rowHeight: pending.rowHeight,
          dropSlot,
          preview: pending.preview,
        };
        activeDragRef.current = started;
        setDragState(started);
        document.body.style.cursor = 'grabbing';
        startAutoScroll();
        return;
      }

      if (active) {
        ev.preventDefault();
        const dropSlot = computeDropSlot(ev.clientY);
        const updated: ActiveDragState = {
          ...active,
          pointerY: ev.clientY,
          dropSlot,
        };
        activeDragRef.current = updated;
        setDragState(updated);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const drag = activeDragRef.current;
      if (drag) {
        const dropSlot = computeDropSlot(ev.clientY);
        const rows = displayRowsRef.current;
        const targetBefore =
          dropSlot >= rows.length ? null : toDragKey(rows[dropSlot]);
        reorderRef.current(activeListIdRef.current, drag.item, targetBefore);
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      cleanup();
    };

    const onCancel = () => {
      cleanup();
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        cleanup();
      }
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKeyDown);
  };
  handleRowPointerDownRef.current = handleRowPointerDown;

  const draggedRowIdx = dragState
    ? displayRows.findIndex((r) => matchesDragKey(r, dragState.item))
    : -1;
  const showBottomDropIndicator =
    Boolean(dragState) &&
    displayRows.length > 0 &&
    dragState!.dropSlot === displayRows.length &&
    draggedRowIdx !== displayRows.length - 1;

  const activeTicker = tickers[activeSymbol];
  const activeInfo = getSymbolInfo(activeSymbol);
  const rangeSpan =
    activeTicker && activeTicker.highPrice > activeTicker.lowPrice
      ? activeTicker.highPrice - activeTicker.lowPrice
      : 1;
  const rangePos = activeTicker
    ? Math.max(0, Math.min(100, ((activeTicker.price - activeTicker.lowPrice) / rangeSpan) * 100))
    : 50;

  const gridCols = showWatchlistChg
    ? 'grid-cols-[minmax(92px,1.25fr)_minmax(72px,1.02fr)_minmax(64px,0.9fr)_minmax(54px,0.78fr)]'
    : 'grid-cols-[minmax(112px,1.5fr)_minmax(80px,1fr)_minmax(62px,0.82fr)]';

  const sortOptions: { key: WatchlistSortKey; label: string }[] = [
    { key: 'manual', label: 'Manual order' },
    { key: 'symbol', label: 'Symbol (A–Z)' },
    { key: 'price', label: 'Last price' },
    { key: 'changePercent', label: 'Change %' },
  ];

  return (
    <div className="flex h-full flex-col">
      {/* Hidden file input for Upload list... */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.csv"
        className="hidden"
        onChange={handleFileUpload}
      />

      {/* Header */}
      <div
        ref={headerRef}
        className="relative flex h-[48px] shrink-0 items-center justify-between px-3"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        {/* Multi-watchlist selector button */}
        <button
          className="tv-btn h-[34px] max-w-[205px] gap-1 rounded-[6px] px-2 text-[14px] font-semibold leading-[20px]"
          style={{
            color: 'var(--tv-text-bright)',
            backgroundColor: listMenuOpen ? 'var(--tv-bg-active)' : undefined,
            border: listMenuOpen ? '1px solid var(--tv-border-strong)' : '1px solid transparent',
          }}
          onClick={() => {
            setListMenuOpen((v) => !v);
            setMoreMenuOpen(false);
          }}
          title="Switch or manage watchlists"
          data-testid="watchlist-selector-btn"
        >
          <span className="truncate">{activeList.name}</span>
          {listMenuOpen ? <TvChevronUpIcon size={14} /> : <TvChevronDownIcon size={14} />}
        </button>

        {/* Right actions */}
        <div className="flex items-center gap-0.5">
          <button
            className="tv-btn h-[34px] w-[34px] rounded-[6px]"
            onClick={() => setSymbolSearchOpen(true, 'watchlist')}
            title="Add symbol"
            data-testid="watchlist-add-symbol-btn"
          >
            <TvPlusIcon size={24} />
          </button>
          <button
            className="tv-btn h-[34px] w-[34px] rounded-[6px]"
            onClick={() => {
              setMoreMenuOpen((v) => !v);
              setListMenuOpen(false);
            }}
            title="More options"
            data-testid="watchlist-more-btn"
          >
            <TvMoreIcon size={24} />
          </button>
        </div>

        {/* TradingView Watchlist Dropdown Menu */}
        {listMenuOpen && (
          <div
            className="tv-modal-enter absolute left-2 top-[46px] z-50 w-[256px] rounded-[6px] py-1.5 text-[14px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="watchlist-dropdown-menu"
          >
            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => openPrompt('copy')}
            >
              <Copy size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span>Make a copy...</span>
            </button>
            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => openPrompt('rename')}
            >
              <Pencil size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span>Rename</span>
            </button>
            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                const secId = addSectionToWatchlist(activeList.id, 'NEW SECTION');
                setEditingSectionId(secId);
                setEditingSectionVal('NEW SECTION');
                setListMenuOpen(false);
              }}
              data-testid="watchlist-add-section-btn"
            >
              <Rows3 size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span>Add section</span>
            </button>
            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                clearWatchlist(activeList.id);
                setListMenuOpen(false);
              }}
            >
              <Eraser size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span>Clear list</span>
            </button>

            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => openPrompt('create')}
              data-testid="watchlist-create-new-btn"
            >
              <ListPlus size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span>Create new list...</span>
            </button>
            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setListMenuOpen(false);
                fileInputRef.current?.click();
              }}
            >
              <Upload size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span>Upload list...</span>
            </button>

            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

            <div
              className="px-3 pb-1 pt-0.5 text-[10px] font-semibold tracking-wider"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              RECENTLY USED
            </div>
            <div className="max-h-[190px] overflow-y-auto px-1.5">
              {recentLists.map((wl) => {
                const isCur = wl.id === activeList.id;
                const activeBg = theme === 'dark' ? '#F0F3FA' : '#131722';
                const activeFg = theme === 'dark' ? '#131722' : '#FFFFFF';
                return (
                  <div
                    key={wl.id}
                    className={`group/wl flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-[6px] transition-colors ${
                      isCur ? '' : 'hover:bg-[var(--tv-bg-hover)]'
                    }`}
                    style={{
                      backgroundColor: isCur ? activeBg : undefined,
                      color: isCur ? activeFg : 'var(--tv-text-primary)',
                    }}
                    onClick={() => {
                      selectWatchlist(wl.id);
                      setListMenuOpen(false);
                    }}
                    data-testid={`watchlist-switch-${wl.name}`}
                  >
                    <span className={`truncate ${isCur ? 'font-semibold' : 'font-medium'}`}>
                      {wl.name}
                    </span>
                    <button
                      type="button"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded transition-opacity ${
                        wl.starred ? 'opacity-100' : 'opacity-0 group-hover/wl:opacity-80'
                      }`}
                      style={{ color: isCur ? activeFg : 'var(--tv-text-secondary)' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleStarWatchlist(wl.id);
                      }}
                      title={wl.starred ? 'Unstar list' : 'Star list'}
                    >
                      <StarIcon size={14} filled={wl.starred} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

            <button
              className="flex w-full items-center gap-2.5 px-3 py-[7px] text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => {
                setListMenuOpen(false);
                setWatchlistManagerOpen(true);
              }}
              data-testid="watchlist-open-list-btn"
            >
              <FolderOpen size={16} style={{ color: 'var(--tv-text-secondary)' }} />
              <span className="flex-1">Open list...</span>
              <span className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                Shift + W
              </span>
            </button>
          </div>
        )}

        {/* More options (...) menu */}
        {moreMenuOpen && (
          <div
            className="tv-modal-enter absolute right-2 top-[46px] z-50 w-[198px] rounded-[6px] py-1 text-[13.5px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            <div
              className="px-3 py-1 text-[10px] font-semibold tracking-wider"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              SORT BY
            </div>
            {sortOptions.map((opt) => (
              <button
                key={opt.key}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  if (opt.key === 'manual') {
                    setWatchlistSort('manual');
                  } else {
                    setWatchlistSort(opt.key, opt.key === 'symbol' ? 'asc' : 'desc');
                  }
                  setMoreMenuOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {watchlistSort === opt.key && (
                  <Check size={13} style={{ color: 'var(--tv-accent)' }} />
                )}
              </button>
            ))}
            <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
            <button
              className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={() => setShowWatchlistChg(!showWatchlistChg)}
            >
              <span>Show Chg column</span>
              {showWatchlistChg && <Check size={13} style={{ color: 'var(--tv-accent)' }} />}
            </button>
            <button
              className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
              onClick={handleExportList}
            >
              <span>Export list (.txt)</span>
            </button>
          </div>
        )}
      </div>

      {/* Quick-switch watchlist circular pills */}
      {starredLists.length > 0 && (
        <div
          className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 py-1.5"
          style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
          data-testid="watchlist-starred-bar"
        >
          {starredLists.map((wl) => {
            const isActive = wl.id === activeList.id;
            const char = (wl.name.trim().charAt(0) || '?').toUpperCase();
            return (
              <button
                key={wl.id}
                type="button"
                onClick={() => selectWatchlist(wl.id)}
                title={wl.name}
                data-testid={`watchlist-badge-${wl.id}`}
                className="flex h-[24px] w-[24px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor: isActive
                    ? theme === 'dark'
                      ? '#ffffff'
                      : '#131722'
                    : 'transparent',
                  color: isActive
                    ? theme === 'dark'
                      ? '#000000'
                      : '#ffffff'
                    : 'var(--tv-text-primary)',
                  border: `1px solid ${
                    isActive
                      ? theme === 'dark'
                        ? '#ffffff'
                        : '#131722'
                      : 'var(--tv-border-strong)'
                  }`,
                }}
              >
                {char}
              </button>
            );
          })}
        </div>
      )}

      {/* Column headers */}
      <div
        className={`grid ${gridCols} items-center gap-1.5 px-3 py-1.5 text-[14px] font-normal leading-[18px]`}
        style={{
          color: 'var(--tv-text-secondary)',
          borderBottom: '1px solid var(--tv-border-subtle)',
        }}
      >
        <button
          className="text-left hover:text-[var(--tv-text-primary)]"
          onClick={() => setWatchlistSort('symbol')}
        >
          Symbol {watchlistSort === 'symbol' ? (watchlistSortDir === 'asc' ? '▲' : '▼') : ''}
        </button>
        <button
          className="text-right hover:text-[var(--tv-text-primary)]"
          onClick={() => setWatchlistSort('price')}
        >
          Last {watchlistSort === 'price' ? (watchlistSortDir === 'asc' ? '▲' : '▼') : ''}
        </button>
        {showWatchlistChg && <span className="text-right">Chg</span>}
        <button
          className="text-right hover:text-[var(--tv-text-primary)]"
          onClick={() => setWatchlistSort('changePercent')}
        >
          Chg% {watchlistSort === 'changePercent' ? (watchlistSortDir === 'asc' ? '▲' : '▼') : ''}
        </button>
      </div>

      {/* Rows */}
      <div ref={listScrollRef} className="relative min-h-0 flex-1 overflow-y-auto">
        {displayRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <p className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
              &ldquo;{activeList.name}&rdquo; is empty.
            </p>
            <button
              className="rounded px-3 py-1.5 text-[12px] font-medium text-white"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              onClick={() => setSymbolSearchOpen(true, 'watchlist')}
            >
              + Add symbol
            </button>
          </div>
        ) : (
          displayRows.map((item, idx) => {
            const isBeingDragged = dragState ? matchesDragKey(item, dragState.item) : false;
            const showTopIndicator =
              Boolean(dragState) &&
              dragState!.dropSlot === idx &&
              idx !== draggedRowIdx &&
              idx !== draggedRowIdx + 1;
            const isLastRow = idx === displayRows.length - 1;
            const showBottomIndicator = isLastRow && showBottomDropIndicator;
            const domKey = getRowDomKey(item);

            if (item.type === 'section') {
              const isEditing = editingSectionId === item.id;
              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    if (el) rowElsRef.current.set(domKey, el);
                    else rowElsRef.current.delete(domKey);
                  }}
                  onPointerDown={(e) =>
                    handleRowPointerDown(
                      e,
                      { type: 'section', id: item.id },
                      {
                        type: 'section',
                        title: item.title,
                        collapsed: Boolean(item.collapsed),
                      }
                    )
                  }
                  className={`group/sec relative flex min-h-[32px] cursor-grab items-center justify-between px-2.5 py-[4px] text-[12px] font-normal leading-[18px] tracking-wider hover:bg-[var(--tv-bg-hover)] active:cursor-grabbing ${
                    isBeingDragged ? 'select-none opacity-35' : ''
                  }`}
                  style={{
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border-subtle)',
                  }}
                  data-testid={`watchlist-section-${item.id}`}
                >
                  {showTopIndicator && (
                    <div
                      className="pointer-events-none absolute -top-[1px] left-0 right-0 z-20 h-[2px]"
                      style={{ backgroundColor: 'var(--tv-accent)' }}
                    >
                      <span
                        className="absolute -left-[3px] top-1/2 h-[8px] w-[8px] -translate-y-1/2 rounded-full"
                        style={{ backgroundColor: 'var(--tv-accent)' }}
                      />
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <button
                      type="button"
                      className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[6px] bg-[var(--tv-bg-hover)]/70 transition-colors hover:bg-[var(--tv-bg-active)] hover:text-[var(--tv-text-bright)]"
                      onClick={() => toggleSectionCollapsed(activeList.id, item.id)}
                      title={item.collapsed ? 'Expand section' : 'Collapse section'}
                    >
                      {item.collapsed ? (
                        <TvSectionChevronRightIcon size={16} />
                      ) : (
                        <TvSectionChevronDownIcon size={16} />
                      )}
                    </button>
                    {isEditing ? (
                      <input
                        autoFocus
                        type="text"
                        value={editingSectionVal}
                        onChange={(e) => setEditingSectionVal(e.target.value)}
                        onBlur={() => {
                          renameSection(activeList.id, item.id, editingSectionVal);
                          setEditingSectionId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            renameSection(activeList.id, item.id, editingSectionVal);
                            setEditingSectionId(null);
                          } else if (e.key === 'Escape') {
                            setEditingSectionId(null);
                          }
                        }}
                        className="h-[20px] flex-1 rounded px-1.5 text-[11px] uppercase outline-none"
                        style={{
                          backgroundColor: 'var(--tv-bg-elevated)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-accent)',
                        }}
                      />
                    ) : (
                      <span
                        className="cursor-grab truncate uppercase"
                        onDoubleClick={() => {
                          setEditingSectionId(item.id);
                          setEditingSectionVal(item.title);
                        }}
                        title="Drag to move divider · Double-click to rename"
                      >
                        {item.title}
                      </span>
                    )}
                  </div>
                  {!isEditing && (
                    <div className="hidden items-center gap-1 group-hover/sec:flex">
                      <button
                        type="button"
                        className="flex h-[24px] w-[24px] items-center justify-center rounded-[6px] transition-colors hover:bg-[var(--tv-bg-active)] hover:text-[var(--tv-text-bright)]"
                        onClick={() => {
                          setEditingSectionId(item.id);
                          setEditingSectionVal(item.title);
                        }}
                        title="Rename section"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="flex h-[24px] w-[24px] items-center justify-center rounded-[6px] transition-colors hover:bg-[var(--tv-bg-active)] hover:text-[var(--tv-text-white)]"
                        style={{ color: 'var(--tv-text-primary)' }}
                        onClick={() => removeSection(activeList.id, item.id)}
                        title="Remove section"
                      >
                        <TvWatchlistTrashIcon size={18} />
                      </button>
                    </div>
                  )}
                  {showBottomIndicator && (
                    <div
                      className="pointer-events-none absolute -bottom-[1px] left-0 right-0 z-20 h-[2px]"
                      style={{ backgroundColor: 'var(--tv-accent)' }}
                    >
                      <span
                        className="absolute -left-[3px] top-1/2 h-[8px] w-[8px] -translate-y-1/2 rounded-full"
                        style={{ backgroundColor: 'var(--tv-accent)' }}
                      />
                    </div>
                  )}
                </div>
              );
            }

            const sym = item.symbol;
            const isSelected = activeSymbol === sym;
            return (
              <WatchlistSymbolRow
                key={sym}
                sym={sym}
                domKey={domKey}
                gridCols={gridCols}
                isSelected={isSelected}
                isBeingDragged={isBeingDragged}
                showWatchlistChg={showWatchlistChg}
                showTopIndicator={showTopIndicator}
                showBottomIndicator={showBottomIndicator}
                onRowRef={stableRowRef}
                onRowPointerDown={stableRowPointerDown}
                onRowMouseEnter={stableRowMouseEnter}
                onRowMouseLeave={stableRowMouseLeave}
                onSelectSymbol={stableSelectSymbol}
                onRemoveSymbol={removeFromWatchlist}
              />
            );
          })
        )}
      </div>

      {/* Floating Drag Ghost Preview */}
      {dragState && (
        <div
          className="pointer-events-none fixed z-50 rounded"
          style={{
            left: dragState.rowLeft,
            top: dragState.pointerY - dragState.offsetY,
            width: dragState.rowWidth,
            minHeight: dragState.rowHeight,
            backgroundColor: 'var(--tv-bg-elevated)',
            border: '1px solid var(--tv-accent)',
            boxShadow: 'var(--tv-shadow)',
          }}
        >
          {dragState.preview.type === 'section' ? (
            <div
              className="flex items-center gap-2 px-2.5 py-[6px] text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--tv-text-bright)' }}
            >
              {dragState.preview.collapsed ? (
                <TvSectionChevronRightIcon size={15} />
              ) : (
                <TvSectionChevronDownIcon size={15} />
              )}
              <span className="truncate">{dragState.preview.title}</span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 px-3 py-[8px] text-[13px] tabular-nums">
              <div className="flex min-w-0 items-center gap-1.5">
                <SymbolLogo
                  info={getSymbolInfo(dragState.preview.symbol)}
                  size={20}
                  ringColor="var(--tv-bg-elevated)"
                />
                <span className="truncate font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                  {dragState.preview.symbol}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-medium" style={{ color: 'var(--tv-text-primary)' }}>
                  {dragState.preview.priceText}
                </span>
                <span
                  className="font-medium"
                  style={{ color: dragState.preview.isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
                >
                  {dragState.preview.chgPercentText}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Symbol Details */}
      <div
        className="shrink-0 p-3"
        style={{ borderTop: '4px solid var(--tv-gutter)' }}
      >
        <div className="mb-1.5 flex items-center gap-2">
          <SymbolLogo info={activeInfo} size={24} ringColor="var(--tv-bg-panel)" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[14px] font-bold" style={{ color: 'var(--tv-text-bright)' }}>
                {activeSymbol}
              </span>
              <span className="text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                {activeInfo.exchange}
              </span>
            </div>
          </div>
          <span className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--tv-up)' }}>
            <span className="h-1.5 w-1.5 rounded-full bg-[#089981]" />
            Live
          </span>
        </div>

        <div className="mb-2 flex items-baseline gap-2 tabular-nums">
          <span
            className="text-[22px] font-bold leading-none"
            style={{ color: 'var(--tv-text-bright)' }}
          >
            {activeTicker ? formatPrice(activeTicker.price, activeSymbol) : '—'}
          </span>
          <span className="text-[11px]" style={{ color: 'var(--tv-text-secondary)' }}>
            {activeInfo.quoteAsset}
          </span>
          {activeTicker && (
            <span
              className="ml-auto text-[12px] font-medium"
              style={{
                color: activeTicker.priceChangePercent >= 0 ? 'var(--tv-up)' : 'var(--tv-down)',
              }}
            >
              {activeTicker.priceChangePercent >= 0 ? '+' : ''}
              {activeTicker.priceChangePercent.toFixed(2)}%
            </span>
          )}
        </div>

        {activeTicker && (
          <div className="mb-2.5">
            <div
              className="mb-1 flex justify-between text-[10.5px] tabular-nums"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              <span>L: {formatPrice(activeTicker.lowPrice, activeSymbol)}</span>
              <span>H: {formatPrice(activeTicker.highPrice, activeSymbol)}</span>
            </div>
            <div
              className="relative h-[4px] w-full rounded-full"
              style={{ backgroundColor: 'var(--tv-border-strong)' }}
            >
              <div
                className="absolute top-0 h-full rounded-full"
                style={{
                  left: 0,
                  width: `${rangePos}%`,
                  backgroundColor:
                    activeTicker.priceChangePercent >= 0 ? 'var(--tv-up)' : 'var(--tv-down)',
                }}
              />
              <div
                className="absolute top-1/2 h-[8px] w-[8px] -translate-x-1/2 -translate-y-1/2 rounded-full border"
                style={{
                  left: `${rangePos}%`,
                  backgroundColor: 'var(--tv-text-bright)',
                  borderColor: 'var(--tv-bg-panel)',
                }}
              />
            </div>
            {activeTicker.volume > 0 && (
              <div
                className="mt-1.5 flex justify-between text-[10.5px] tabular-nums"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                <span>{activeInfo.source === 'yahoo' ? 'Volume' : '24h Vol'}</span>
                <span style={{ color: 'var(--tv-text-primary)' }}>
                  {activeInfo.source === 'yahoo'
                    ? formatVolume(activeTicker.volume)
                    : `${formatVolume(activeTicker.quoteVolume)} ${activeInfo.quoteAsset}`}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            className="rounded py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: '#F23645' }}
            onClick={() => {
              if (!activeTicker) return;
              placeOrder({
                symbol: activeSymbol,
                side: 'sell',
                type: 'market',
                qty: activeTicker.price >= 10000 ? 0.01 : activeTicker.price >= 100 ? 0.1 : 1,
                price: activeTicker.price,
                openBottomPanel: false,
              });
            }}
          >
            Sell
          </button>
          <button
            className="rounded py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: '#2962FF' }}
            onClick={() => {
              if (!activeTicker) return;
              placeOrder({
                symbol: activeSymbol,
                side: 'buy',
                type: 'market',
                qty: activeTicker.price >= 10000 ? 0.01 : activeTicker.price >= 100 ? 0.1 : 1,
                price: activeTicker.price,
                openBottomPanel: false,
              });
            }}
          >
            Buy
          </button>
        </div>
        <button
          className="mt-1.5 w-full rounded py-1 text-[11px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
          style={{ color: 'var(--tv-text-secondary)' }}
          onClick={() => setRightPanelTab('order')}
        >
          Open Order Ticket →
        </button>
      </div>

      {/* Create / Rename / Copy Watchlist Modal */}
      {promptMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
          onMouseDown={() => setPromptMode(null)}
        >
          <form
            onSubmit={submitPrompt}
            className="tv-modal-enter w-[92vw] max-w-[360px] overflow-hidden rounded-lg"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
            data-testid="watchlist-prompt-modal"
          >
            <div
              className="flex items-center justify-between px-4 py-3"
              style={{ borderBottom: '1px solid var(--tv-border)' }}
            >
              <span className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                {promptMode === 'create'
                  ? 'Create new list'
                  : promptMode === 'rename'
                  ? 'Rename list'
                  : 'Make a copy'}
              </span>
              <button type="button" className="tv-btn h-6 w-6" onClick={() => setPromptMode(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="p-4">
              <label
                htmlFor="watchlist-name-input"
                className="mb-1.5 block text-[12px]"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                List name
              </label>
              <input
                id="watchlist-name-input"
                name="watchlist-name-input"
                autoFocus
                type="text"
                value={promptValue}
                onChange={(e) => setPromptValue(e.target.value)}
                placeholder="e.g. Scalp, Binance-Spot, Swing"
                className="h-[34px] w-full rounded px-2.5 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--tv-bg-panel)',
                  color: 'var(--tv-text-bright)',
                  border: '1px solid var(--tv-border-strong)',
                }}
                data-testid="watchlist-prompt-input"
              />
            </div>
            <div
              className="flex justify-end gap-2 px-4 py-3"
              style={{ borderTop: '1px solid var(--tv-border)' }}
            >
              <button
                type="button"
                className="rounded px-3.5 py-1.5 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                style={{ border: '1px solid var(--tv-border-strong)' }}
                onClick={() => setPromptMode(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90"
                style={{ backgroundColor: 'var(--tv-accent)' }}
                data-testid="watchlist-prompt-submit"
              >
                {promptMode === 'create' ? 'Save' : promptMode === 'rename' ? 'Rename' : 'Copy'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
