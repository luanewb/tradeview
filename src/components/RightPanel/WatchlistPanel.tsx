import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Eraser,
  FolderOpen,
  ListPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Rows3,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  getSymbolBadgeColor,
  getSymbolBadgeText,
  getSymbolInfo,
  resolveUserSymbolInput,
} from '../../constants/markets';
import { getWatchlistSymbols, useTradeStore } from '../../store/useTradeStore';
import type { WatchlistItem, WatchlistSortKey } from '../../types/trading';
import { formatPrice, formatVolume } from '../../utils/indicators';
import { StarIcon } from '../icons/TvIcons';

type PromptMode = 'create' | 'rename' | 'copy' | null;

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
    addToWatchlist,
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
        tickers: s.tickers,
        activeSymbol: pane.symbol,
        showWatchlistChg: s.showWatchlistChg,
        watchlistSort: s.watchlistSort,
        watchlistSortDir: s.watchlistSortDir,
        setActiveSymbol: s.setActiveSymbol,
        addToWatchlist: s.addToWatchlist,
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

  const [listMenuOpen, setListMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [addingSymbol, setAddingSymbol] = useState(false);
  const [newSymbol, setNewSymbol] = useState('');
  const [promptMode, setPromptMode] = useState<PromptMode>(null);
  const [promptValue, setPromptValue] = useState('');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionVal, setEditingSectionVal] = useState('');

  const headerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const handleAddSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = resolveUserSymbolInput(newSymbol);
    if (!sym) return;
    addToWatchlist(sym);
    setActiveSymbol(sym);
    setNewSymbol('');
    setAddingSymbol(false);
  };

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

  // Apply sorting cleanly (when manual, preserve sections and collapsible groups)
  const displayRows = useMemo(() => {
    if (watchlistSort !== 'manual') {
      const syms = getWatchlistSymbols(activeList);
      syms.sort((a, b) => {
        const ta = tickers[a];
        const tb = tickers[b];
        let cmp = 0;
        if (watchlistSort === 'symbol') cmp = a.localeCompare(b);
        else if (watchlistSort === 'price') cmp = (ta?.price ?? 0) - (tb?.price ?? 0);
        else cmp = (ta?.priceChangePercent ?? 0) - (tb?.priceChangePercent ?? 0);
        return watchlistSortDir === 'asc' ? cmp : -cmp;
      });
      return syms.map((symbol): WatchlistItem => ({ type: 'symbol', symbol }));
    }
    const out: WatchlistItem[] = [];
    let isCollapsed = false;
    for (const item of activeList.items) {
      if (item.type === 'section') {
        out.push(item);
        isCollapsed = Boolean(item.collapsed);
      } else if (!isCollapsed) {
        out.push(item);
      }
    }
    return out;
  }, [activeList, tickers, watchlistSort, watchlistSortDir]);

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
        className="relative flex h-[38px] shrink-0 items-center justify-between px-2.5"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        {/* Multi-watchlist selector button */}
        <button
          className="tv-btn h-[28px] max-w-[195px] gap-1 px-2 text-[13px] font-semibold"
          style={{
            color: 'var(--tv-text-bright)',
            backgroundColor: listMenuOpen ? 'var(--tv-bg-hover)' : undefined,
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
          {listMenuOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {/* Right actions */}
        <div className="flex items-center gap-0.5">
          <button
            className="tv-btn h-7 w-7"
            onClick={() => setAddingSymbol((v) => !v)}
            title="Add symbol"
            data-testid="watchlist-add-symbol-btn"
          >
            <Plus size={17} />
          </button>
          <button
            className="tv-btn h-7 w-7"
            onClick={() => {
              setMoreMenuOpen((v) => !v);
              setListMenuOpen(false);
            }}
            title="More options"
            data-testid="watchlist-more-btn"
          >
            <MoreHorizontal size={17} />
          </button>
        </div>

        {/* TradingView Watchlist Dropdown Menu (Image 2 replica) */}
        {listMenuOpen && (
          <div
            className="tv-modal-enter absolute left-2 top-[38px] z-50 w-[250px] rounded-lg py-1.5 text-[13px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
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
                setWatchlistSort('manual');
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
            className="tv-modal-enter absolute right-2 top-[38px] z-50 w-[195px] rounded-md py-1 text-[12.5px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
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
                  setWatchlistSort(opt.key);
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

      {/* Inline add symbol input */}
      {addingSymbol && (
        <form
          onSubmit={handleAddSymbol}
          className="flex items-center gap-1.5 px-2.5 py-2"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <input
            id="watchlist-add-symbol"
            name="watchlist-add-symbol"
            autoFocus
            type="text"
            placeholder="e.g. BTCUSDT, BTCUSDT.P, XAUUSD, NQ, AAPL"
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            className="h-[26px] flex-1 rounded px-2 text-[12px] outline-none"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
            data-testid="watchlist-add-symbol-input"
          />
          <button
            type="submit"
            className="rounded px-2.5 py-1 text-[11px] font-medium text-white"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            Add
          </button>
        </form>
      )}

      {/* Column headers */}
      <div
        className={`grid ${gridCols} items-center gap-1.5 px-3 py-2 text-[12.5px]`}
        style={{
          color: 'var(--tv-text-secondary)',
          borderBottom: '1px solid var(--tv-border)',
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
      <div className="min-h-0 flex-1 overflow-y-auto">
        {displayRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <p className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
              &ldquo;{activeList.name}&rdquo; is empty.
            </p>
            <button
              className="rounded px-3 py-1.5 text-[12px] font-medium text-white"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              onClick={() => setAddingSymbol(true)}
            >
              + Add symbol
            </button>
          </div>
        ) : (
          displayRows.map((item) => {
            if (item.type === 'section') {
              const isEditing = editingSectionId === item.id;
              return (
                <div
                  key={item.id}
                  className="group/sec flex items-center justify-between px-2.5 py-[6px] text-[10.5px] font-semibold tracking-wider hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: 'var(--tv-text-secondary)',
                    borderBottom: '1px solid var(--tv-border)',
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <button
                      type="button"
                      className="flex h-4 w-4 shrink-0 items-center justify-center"
                      onClick={() => toggleSectionCollapsed(activeList.id, item.id)}
                      title={item.collapsed ? 'Expand section' : 'Collapse section'}
                    >
                      {item.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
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
                        className="cursor-pointer truncate uppercase"
                        onDoubleClick={() => {
                          setEditingSectionId(item.id);
                          setEditingSectionVal(item.title);
                        }}
                        title="Double-click to rename section"
                      >
                        {item.title}
                      </span>
                    )}
                  </div>
                  {!isEditing && (
                    <div className="hidden items-center gap-0.5 group-hover/sec:flex">
                      <button
                        className="rounded p-0.5 hover:bg-[var(--tv-bg-elevated)]"
                        onClick={() => {
                          setEditingSectionId(item.id);
                          setEditingSectionVal(item.title);
                        }}
                        title="Rename section"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        className="rounded p-0.5 hover:bg-[var(--tv-bg-elevated)]"
                        style={{ color: 'var(--tv-down)' }}
                        onClick={() => removeSection(activeList.id, item.id)}
                        title="Remove section"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            const sym = item.symbol;
            const info = getSymbolInfo(sym);
            const t = tickers[sym];
            const isSelected = activeSymbol === sym;
            const isUp = (t?.priceChangePercent ?? 0) >= 0;
            const flashClass =
              t?.lastDirection === 'up'
                ? 'flash-up'
                : t?.lastDirection === 'down'
                ? 'flash-down'
                : '';
            const badgeColor = getSymbolBadgeColor(info);
            const badgeText = getSymbolBadgeText(info);

            return (
              <div
                key={sym}
                className={`group relative grid cursor-pointer ${gridCols} items-center gap-1.5 px-3 py-[8px] text-[13.5px] tabular-nums transition-colors hover:bg-[var(--tv-bg-hover)]`}
                style={{
                  backgroundColor: isSelected ? 'var(--tv-bg-active)' : undefined,
                  borderBottom: '1px solid var(--tv-border)',
                }}
                onClick={() => setActiveSymbol(sym)}
                data-testid={`watchlist-row-${sym}`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full text-[8.5px] font-bold text-white"
                    style={{ backgroundColor: badgeColor }}
                  >
                    {badgeText}
                  </span>
                  <span
                    className="truncate font-semibold"
                    style={{
                      color: isSelected ? 'var(--tv-accent)' : 'var(--tv-text-bright)',
                    }}
                  >
                    {sym}
                  </span>
                </div>
                <span
                  key={`${sym}-${t?.price ?? 0}`}
                  className={`truncate rounded px-0.5 text-right font-medium ${flashClass}`}
                  style={{ color: 'var(--tv-text-primary)' }}
                >
                  {t ? formatPrice(t.price, sym) : '—'}
                </span>
                {showWatchlistChg && (
                  <span
                    className="truncate text-right"
                    style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
                  >
                    {t ? `${isUp ? '+' : ''}${formatPrice(t.priceChange, sym)}` : '—'}
                  </span>
                )}
                <span
                  className="text-right font-medium"
                  style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
                >
                  {t ? `${isUp ? '+' : ''}${t.priceChangePercent.toFixed(2)}%` : '—'}
                </span>
                <button
                  className="absolute right-1 hidden rounded p-0.5 hover:bg-[var(--tv-bg-elevated)] group-hover:flex"
                  style={{ color: 'var(--tv-text-secondary)' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFromWatchlist(sym);
                  }}
                  title="Remove"
                >
                  <X size={12} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Symbol Details */}
      <div
        className="shrink-0 p-3"
        style={{ borderTop: '1px solid var(--tv-border)' }}
      >
        <div className="mb-1.5 flex items-center gap-2">
          <span
            className="flex h-[24px] w-[24px] items-center justify-center rounded-full text-[9.5px] font-bold text-white"
            style={{ backgroundColor: getSymbolBadgeColor(activeInfo) }}
          >
            {getSymbolBadgeText(activeInfo)}
          </span>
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
