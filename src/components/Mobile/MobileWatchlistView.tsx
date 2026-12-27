import React, { useMemo, useState } from 'react';
import {
  FolderOpen,
  ListPlus,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolInfo } from '../../constants/markets';
import { getDisplayWatchlistRows, useTradeStore } from '../../store/useTradeStore';
import { formatPrice } from '../../utils/indicators';
import { SymbolLogo } from '../Common/SymbolLogo';
import {
  TvLogoIcon,
  TvSectionChevronDownIcon,
  TvSectionChevronRightIcon,
} from '../icons/TvIcons';

interface MobileWatchlistViewProps {
  onSelectSymbol: () => void;
}

export const MobileWatchlistView: React.FC<MobileWatchlistViewProps> = ({ onSelectSymbol }) => {
  const {
    watchlists,
    activeWatchlistId,
    tickers,
    activeSymbol,
    watchlistSort,
    watchlistSortDir,
    selectWatchlist,
    setActiveSymbol,
    setSymbolSearchOpen,
    removeFromWatchlist,
    createWatchlist,
    addSectionToWatchlist,
    toggleSectionCollapsed,
    setWatchlistManagerOpen,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        watchlists: s.watchlists,
        activeWatchlistId: s.activeWatchlistId,
        tickers: s.tickers,
        activeSymbol: pane.symbol,
        watchlistSort: s.watchlistSort,
        watchlistSortDir: s.watchlistSortDir,
        selectWatchlist: s.selectWatchlist,
        setActiveSymbol: s.setActiveSymbol,
        setSymbolSearchOpen: s.setSymbolSearchOpen,
        removeFromWatchlist: s.removeFromWatchlist,
        createWatchlist: s.createWatchlist,
        addSectionToWatchlist: s.addSectionToWatchlist,
        toggleSectionCollapsed: s.toggleSectionCollapsed,
        setWatchlistManagerOpen: s.setWatchlistManagerOpen,
      };
    })
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);

  const activeList = watchlists.find((w) => w.id === activeWatchlistId) ?? watchlists[0];
  const rows = useMemo(
    () => getDisplayWatchlistRows(activeList, tickers, watchlistSort, watchlistSortDir),
    [activeList, tickers, watchlistSort, watchlistSortDir]
  );

  const handleCreateList = () => {
    setMenuOpen(false);
    const name = window.prompt('Tên danh sách theo dõi mới:');
    if (name && name.trim()) {
      createWatchlist(name.trim(), []);
    }
  };

  const handleAddSection = () => {
    setMenuOpen(false);
    const title = window.prompt('Tên phân mục (Section):', 'SECTION 1');
    if (title && title.trim() && activeList) {
      addSectionToWatchlist(activeList.id, title.trim());
    }
  };

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        paddingTop: 'var(--sat)',
      }}
      data-testid="mobile-watchlist-view"
    >
      {/* Header matching TradingView mobile screenshot 2 */}
      <div className="relative flex h-[48px] shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="tv-btn h-9 w-9 rounded-full"
          aria-label="Watchlist menu"
        >
          <MoreHorizontal size={22} />
        </button>

        <div className="pointer-events-none flex items-center">
          <TvLogoIcon size={28} />
        </div>

        <button
          type="button"
          onClick={() => setSymbolSearchOpen(true, 'watchlist')}
          className="tv-btn h-9 w-9 rounded-full"
          aria-label="Search symbol"
        >
          <Search size={21} />
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div
              className="tv-modal-enter absolute left-3 top-[46px] z-50 w-[216px] rounded-[10px] py-1.5 text-[13.5px]"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border-strong)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              <button
                type="button"
                onClick={handleCreateList}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--tv-bg-hover)]"
              >
                <ListPlus size={16} />
                <span>Tạo danh sách mới</span>
              </button>
              <button
                type="button"
                onClick={handleAddSection}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--tv-bg-hover)]"
              >
                <Plus size={16} />
                <span>Thêm phân mục (Section)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setEditMode((v) => !v);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--tv-bg-hover)]"
              >
                <Trash2 size={16} />
                <span>{editMode ? 'Xong chỉnh sửa' : 'Xóa mã khỏi danh sách'}</span>
              </button>
              <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setWatchlistManagerOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--tv-bg-hover)]"
              >
                <FolderOpen size={16} />
                <span>Quản lý danh sách</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Horizontal Watchlist Tabs */}
      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-4 pb-3 pt-1">
        {watchlists.map((wl) => {
          const active = wl.id === activeList?.id;
          return (
            <button
              key={wl.id}
              type="button"
              onClick={() => selectWatchlist(wl.id)}
              className="shrink-0 rounded-full px-3.5 py-1.5 text-[14.5px] font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--tv-bg-active)' : 'transparent',
                color: active ? 'var(--tv-text-white)' : 'var(--tv-text-secondary)',
              }}
            >
              {wl.name}
            </button>
          );
        })}
      </div>

      {editMode && (
        <div
          className="flex shrink-0 items-center justify-between px-4 py-1.5 text-[12px]"
          style={{
            backgroundColor: 'var(--tv-bg-active-blue)',
            color: 'var(--tv-text-white)',
          }}
        >
          <span>Chế độ xóa mã</span>
          <button
            type="button"
            onClick={() => setEditMode(false)}
            className="inline-flex items-center gap-1 font-semibold"
          >
            <X size={14} /> Xong
          </button>
        </div>
      )}

      {/* Symbol List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {rows.map((item) => {
          if (item.type === 'section') {
            return (
              <button
                key={`sec-${item.id}`}
                type="button"
                onClick={() => activeList && toggleSectionCollapsed(activeList.id, item.id)}
                className="flex w-full items-center gap-1.5 pb-1.5 pt-4 text-left text-[11.5px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                {item.collapsed ? (
                  <TvSectionChevronRightIcon size={12} />
                ) : (
                  <TvSectionChevronDownIcon size={12} />
                )}
                <span>{item.title}</span>
              </button>
            );
          }

          const info = getSymbolInfo(item.symbol);
          const ticker = tickers[item.symbol];
          const price = ticker?.price ?? 0;
          const chg = ticker?.priceChange ?? 0;
          const pct = ticker?.priceChangePercent ?? 0;
          const isUp = pct >= 0;
          const isCurrent = item.symbol === activeSymbol;

          return (
            <div
              key={`sym-${item.symbol}`}
              className="flex h-[62px] w-full items-center gap-3 rounded-[10px] px-1 active:bg-[var(--tv-bg-hover)]"
              style={{
                backgroundColor: isCurrent ? 'rgba(255,255,255,0.03)' : 'transparent',
              }}
              onClick={() => {
                if (editMode) return;
                setActiveSymbol(item.symbol);
                onSelectSymbol();
              }}
            >
              <SymbolLogo info={info} size={34} ringColor="var(--tv-bg-panel)" />

              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-[15.5px] font-semibold leading-[20px]"
                  style={{ color: 'var(--tv-text-white)' }}
                >
                  {item.symbol}
                </div>
                <div
                  className="truncate text-[12.5px] leading-[16px]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  {info.description || `${info.baseAsset} / ${info.quoteAsset}`}
                </div>
              </div>

              {editMode ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFromWatchlist(item.symbol);
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'var(--tv-down-bg)', color: 'var(--tv-down)' }}
                  aria-label={`Remove ${item.symbol}`}
                >
                  <Trash2 size={16} />
                </button>
              ) : (
                <div className="shrink-0 text-right tabular-nums">
                  <div
                    className="text-[15.5px] font-medium leading-[20px]"
                    style={{ color: 'var(--tv-text-white)' }}
                  >
                    {price > 0 ? formatPrice(price, item.symbol) : '—'}
                  </div>
                  <div
                    className="text-[12.5px] font-medium leading-[16px]"
                    style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
                  >
                    {price > 0 ? (
                      <>
                        {isUp ? '+' : ''}
                        {formatPrice(chg, item.symbol)} {isUp ? '+' : ''}
                        {pct.toFixed(2)}%
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Add Symbol Button matching Screenshot 2 */}
        <button
          type="button"
          onClick={() => setSymbolSearchOpen(true, 'watchlist')}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-[12px] py-3.5 text-[15px] font-medium transition-opacity active:opacity-75"
          style={{ color: 'var(--tv-text-white)' }}
        >
          <Plus size={20} />
          <span>Add symbol</span>
        </button>
      </div>
    </div>
  );
};
