import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolInfo } from '../../constants/markets';
import {
  fetchBinance24hScreener,
  prefetchKlines,
  type BinanceScreenerItem,
  type BinanceScreenerMarket,
} from '../../services/binance';
import { getWatchlistSymbols, useTradeStore } from '../../store/useTradeStore';
import { formatPrice, formatVolume } from '../../utils/indicators';
import { SymbolLogo } from '../Common/SymbolLogo';

type QuoteFilter = 'USDT' | 'USDC' | 'ALL';
type SortKey = 'changePercent' | 'quoteVolume' | 'price' | 'symbol';
type SortDir = 'asc' | 'desc';
type DirectionFilter = 'all' | 'gainers' | 'losers';
type MinVolOption = 0 | 1_000_000 | 10_000_000 | 50_000_000;

interface MoversPrefs {
  market: BinanceScreenerMarket;
  quoteFilter: QuoteFilter;
  sortBy: SortKey;
  sortDir: SortDir;
  directionFilter: DirectionFilter;
  minVolUsd: MinVolOption;
  autoRefresh: boolean;
}

const PREFS_STORAGE_KEY = 'tradeview-binance-movers-prefs-v1';
const AUTO_REFRESH_MS = 15_000;
const INITIAL_VISIBLE_COUNT = 100;

const DEFAULT_PREFS: MoversPrefs = {
  market: 'spot',
  quoteFilter: 'USDT',
  sortBy: 'changePercent',
  sortDir: 'desc',
  directionFilter: 'all',
  minVolUsd: 0,
  autoRefresh: true,
};

function loadPrefs(): MoversPrefs {
  if (typeof localStorage === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<MoversPrefs>;
    const market: BinanceScreenerMarket = parsed.market === 'futures' ? 'futures' : 'spot';
    const quoteFilter: QuoteFilter =
      parsed.quoteFilter === 'USDC' || parsed.quoteFilter === 'ALL' ? parsed.quoteFilter : 'USDT';
    const sortBy: SortKey =
      parsed.sortBy === 'quoteVolume' ||
      parsed.sortBy === 'price' ||
      parsed.sortBy === 'symbol'
        ? parsed.sortBy
        : 'changePercent';
    const sortDir: SortDir = parsed.sortDir === 'asc' ? 'asc' : 'desc';
    const directionFilter: DirectionFilter =
      parsed.directionFilter === 'gainers' || parsed.directionFilter === 'losers'
        ? parsed.directionFilter
        : 'all';
    const minVolUsd: MinVolOption =
      parsed.minVolUsd === 1_000_000 ||
      parsed.minVolUsd === 10_000_000 ||
      parsed.minVolUsd === 50_000_000
        ? parsed.minVolUsd
        : 0;
    const autoRefresh = typeof parsed.autoRefresh === 'boolean' ? parsed.autoRefresh : true;
    return { market, quoteFilter, sortBy, sortDir, directionFilter, minVolUsd, autoRefresh };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: MoversPrefs): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function formatTimeHHMMSS(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

const MIN_VOL_OPTIONS: { value: MinVolOption; label: string }[] = [
  { value: 0, label: 'All' },
  { value: 1_000_000, label: '>1M' },
  { value: 10_000_000, label: '>10M' },
  { value: 50_000_000, label: '>50M' },
];

const GRID_COLS =
  'grid-cols-[minmax(88px,1.25fr)_minmax(66px,0.95fr)_minmax(56px,0.75fr)_minmax(62px,0.85fr)]';

interface MoverRowProps {
  item: BinanceScreenerItem;
  isSelected: boolean;
  inWatchlist: boolean;
  showQuoteBadge: boolean;
  onSelect: (symbol: string) => void;
  onAddToWatchlist: (symbol: string) => void;
  onHoverPrefetch: (symbol: string) => void;
  onHoverCancel: () => void;
}

const MoverRow = React.memo<MoverRowProps>(
  ({
    item,
    isSelected,
    inWatchlist,
    showQuoteBadge,
    onSelect,
    onAddToWatchlist,
    onHoverPrefetch,
    onHoverCancel,
  }) => {
    const info = useMemo(() => getSymbolInfo(item.symbol), [item.symbol]);
    const isUp = item.priceChangePercent >= 0;
    const priceText = formatPrice(item.price, item.symbol);
    const volText = formatVolume(item.quoteVolume);
    const pctText = `${isUp ? '+' : ''}${item.priceChangePercent.toFixed(2)}%`;

    return (
      <div
        className={`group relative grid h-[34px] cursor-pointer ${GRID_COLS} items-center gap-1 px-2.5 text-[12.5px] leading-[16px] tabular-nums transition-colors hover:bg-[var(--tv-bg-hover)]`}
        style={{
          backgroundColor: isSelected ? 'var(--tv-bg-selected-row)' : undefined,
          borderBottom: '1px solid var(--tv-border-subtle)',
        }}
        onClick={() => onSelect(item.symbol)}
        onMouseEnter={() => onHoverPrefetch(item.symbol)}
        onMouseLeave={onHoverCancel}
        data-testid={`movers-row-${item.symbol}`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <SymbolLogo
            info={info}
            size={18}
            ringColor={isSelected ? 'var(--tv-bg-selected-row)' : 'var(--tv-bg-panel)'}
          />
          <div className="flex min-w-0 items-center gap-1">
            <span
              className="truncate font-medium"
              style={{
                color: isSelected ? 'var(--tv-text-white)' : 'var(--tv-text-primary)',
              }}
            >
              {item.baseAsset}
            </span>
            {showQuoteBadge && (
              <span
                className="shrink-0 text-[10px]"
                style={{ color: 'var(--tv-text-muted)' }}
              >
                /{item.quoteAsset}
              </span>
            )}
            {item.market === 'futures' && (
              <span
                className="shrink-0 rounded px-1 py-[1px] text-[9px] font-semibold leading-none"
                style={{
                  backgroundColor: 'var(--tv-bg-active)',
                  color: 'var(--tv-text-secondary)',
                }}
                title="USD-M Perpetual"
              >
                P
              </span>
            )}
          </div>
        </div>

        <span
          className="truncate text-right font-normal"
          style={{ color: 'var(--tv-text-primary)' }}
        >
          {priceText}
        </span>

        <span
          className="truncate text-right font-normal"
          style={{ color: 'var(--tv-text-secondary)' }}
        >
          {volText}
        </span>

        <span
          className="text-right font-medium"
          style={{ color: isUp ? 'var(--tv-up)' : 'var(--tv-down)' }}
        >
          {pctText}
        </span>

        <button
          type="button"
          className="absolute right-[4px] top-1/2 z-10 hidden h-[22px] w-[22px] -translate-y-1/2 items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--tv-bg-active-hover)] group-hover:flex"
          style={{
            backgroundColor: 'var(--tv-bg-active)',
            color: inWatchlist ? 'var(--tv-up)' : 'var(--tv-text-bright)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onAddToWatchlist(item.symbol);
          }}
          title={inWatchlist ? 'Đã có trong Watchlist' : 'Thêm vào Watchlist'}
          data-testid={`movers-add-${item.symbol}`}
        >
          {inWatchlist ? <Check size={13} /> : <Plus size={14} />}
        </button>
      </div>
    );
  }
);

MoverRow.displayName = 'MoverRow';

export const BinanceMoversPanel: React.FC = () => {
  const {
    activeSymbol,
    activeWatchlist,
    setActiveSymbol,
    addToWatchlist,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => {
      const pane = s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];
      return {
        activeSymbol: pane.symbol,
        activeWatchlist:
          s.watchlists.find((w) => w.id === s.activeWatchlistId) ?? s.watchlists[0],
        setActiveSymbol: s.setActiveSymbol,
        addToWatchlist: s.addToWatchlist,
        pushNotification: s.pushNotification,
      };
    })
  );

  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [market, setMarket] = useState<BinanceScreenerMarket>(initialPrefs.market);
  const [quoteFilter, setQuoteFilter] = useState<QuoteFilter>(initialPrefs.quoteFilter);
  const [sortBy, setSortBy] = useState<SortKey>(initialPrefs.sortBy);
  const [sortDir, setSortDir] = useState<SortDir>(initialPrefs.sortDir);
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>(
    initialPrefs.directionFilter
  );
  const [minVolUsd, setMinVolUsd] = useState<MinVolOption>(initialPrefs.minVolUsd);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(initialPrefs.autoRefresh);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  const [items, setItems] = useState<BinanceScreenerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState(0);

  const reqSeqRef = useRef(0);
  const hoverPrefetchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    savePrefs({
      market,
      quoteFilter,
      sortBy,
      sortDir,
      directionFilter,
      minVolUsd,
      autoRefresh,
    });
  }, [market, quoteFilter, sortBy, sortDir, directionFilter, minVolUsd, autoRefresh]);

  useEffect(() => {
    setShowAll(false);
  }, [market, quoteFilter, sortBy, sortDir, directionFilter, minVolUsd]);

  const loadData = useCallback(async (targetMarket: BinanceScreenerMarket, force: boolean) => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBinance24hScreener(targetMarket, force);
      if (seq !== reqSeqRef.current) return;
      setItems(res.items);
      setUpdatedAt(res.updatedAt);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg || 'Không thể tải dữ liệu từ Binance');
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadData(market, false);
  }, [market, loadData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadData(market, true);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, market, loadData]);

  useEffect(() => {
    return () => {
      if (hoverPrefetchTimerRef.current !== null) {
        window.clearTimeout(hoverPrefetchTimerRef.current);
        hoverPrefetchTimerRef.current = null;
      }
    };
  }, []);

  const watchlistSet = useMemo(
    () => new Set(getWatchlistSymbols(activeWatchlist).map((s) => s.toUpperCase())),
    [activeWatchlist]
  );

  const marketQuoteItems = useMemo(() => {
    if (quoteFilter === 'ALL') return items;
    return items.filter((item) => item.quoteAsset === quoteFilter);
  }, [items, quoteFilter]);

  const breadth = useMemo(() => {
    let gainers = 0;
    let losers = 0;
    let totalVol = 0;
    for (const item of marketQuoteItems) {
      if (item.priceChangePercent > 0) gainers += 1;
      else if (item.priceChangePercent < 0) losers += 1;
      totalVol += item.quoteVolume;
    }
    return { gainers, losers, totalVol };
  }, [marketQuoteItems]);

  const filteredSorted = useMemo(() => {
    const q = search.trim().toUpperCase();
    const list = marketQuoteItems.filter((item) => {
      if (minVolUsd > 0 && item.quoteVolume < minVolUsd) return false;
      if (directionFilter === 'gainers' && item.priceChangePercent <= 0) return false;
      if (directionFilter === 'losers' && item.priceChangePercent >= 0) return false;
      if (q) {
        return (
          item.baseAsset.includes(q) ||
          item.providerSymbol.includes(q) ||
          item.symbol.toUpperCase().includes(q)
        );
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sortBy === 'symbol') {
        return a.baseAsset.localeCompare(b.baseAsset) * mult;
      }
      if (sortBy === 'price') {
        return (a.price - b.price) * mult;
      }
      if (sortBy === 'quoteVolume') {
        return (a.quoteVolume - b.quoteVolume) * mult;
      }
      return (a.priceChangePercent - b.priceChangePercent) * mult;
    });

    return list;
  }, [marketQuoteItems, search, minVolUsd, directionFilter, sortBy, sortDir]);

  const visibleRows = useMemo(() => {
    if (showAll || search.trim().length > 0) return filteredSorted;
    return filteredSorted.slice(0, INITIAL_VISIBLE_COUNT);
  }, [filteredSorted, showAll, search]);

  const handleSortToggle = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const handleAddToWatchlist = useCallback(
    (symbol: string) => {
      const upper = symbol.toUpperCase();
      if (watchlistSet.has(upper)) {
        pushNotification('Watchlist', `${symbol} đã có trong "${activeWatchlist.name}"`, 'info');
        return;
      }
      addToWatchlist(symbol);
      pushNotification(
        'Đã thêm vào Watchlist',
        `${symbol} → "${activeWatchlist.name}"`,
        'info'
      );
    },
    [addToWatchlist, activeWatchlist.name, pushNotification, watchlistSet]
  );

  const handleHoverPrefetch = useCallback((symbol: string) => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
    }
    hoverPrefetchTimerRef.current = window.setTimeout(() => {
      hoverPrefetchTimerRef.current = null;
      const st = useTradeStore.getState();
      const activePane = st.panes.find((p) => p.id === st.activePaneId) ?? st.panes[0];
      if (!activePane || activePane.symbol === symbol) return;
      void prefetchKlines(symbol, activePane.interval);
    }, 60);
  }, []);

  const handleHoverCancel = useCallback(() => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  }, []);

  const renderSortArrow = (key: SortKey) => {
    if (sortBy !== key) return null;
    return sortDir === 'desc' ? (
      <ArrowDown size={11} className="inline shrink-0" />
    ) : (
      <ArrowUp size={11} className="inline shrink-0" />
    );
  };

  const pillCls = (active: boolean) =>
    `cursor-pointer rounded-[5px] px-2 py-[3px] text-[11px] font-medium transition-colors ${
      active
        ? 'text-[var(--tv-text-white)]'
        : 'text-[var(--tv-text-secondary)] hover:bg-[var(--tv-bg-hover)] hover:text-[var(--tv-text-primary)]'
    }`;

  return (
    <div className="flex h-full flex-col" data-testid="binance-movers-panel">
      {/* Header */}
      <div
        className="flex h-[44px] shrink-0 items-center justify-between px-3"
        style={{ borderBottom: '1px solid var(--tv-border)' }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <TrendingUp size={16} style={{ color: 'var(--tv-up)' }} className="shrink-0" />
          <span
            className="truncate text-[13.5px] font-semibold"
            style={{ color: 'var(--tv-text-bright)' }}
          >
            Binance 24h
          </span>
          <span
            className="rounded px-1.5 py-[1px] text-[10px] font-medium tabular-nums"
            style={{
              backgroundColor: 'var(--tv-bg-active)',
              color: 'var(--tv-text-secondary)',
            }}
          >
            {filteredSorted.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {updatedAt > 0 && (
            <span
              className="mr-0.5 text-[10px] tabular-nums"
              style={{ color: 'var(--tv-text-muted)' }}
              title="Lần cập nhật gần nhất"
            >
              {formatTimeHHMMSS(updatedAt)}
            </span>
          )}
          <button
            type="button"
            className="tv-btn h-[26px] gap-1 rounded-[5px] px-1.5 text-[10.5px] font-medium"
            style={{
              color: autoRefresh ? 'var(--tv-up)' : 'var(--tv-text-muted)',
              backgroundColor: autoRefresh ? 'rgba(8, 153, 129, 0.12)' : undefined,
            }}
            onClick={() => setAutoRefresh((v) => !v)}
            title={
              autoRefresh
                ? 'Tự động làm mới mỗi 15s (bấm để tắt)'
                : 'Đã tắt tự động làm mới (bấm để bật)'
            }
            data-testid="movers-autorefresh-btn"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: autoRefresh ? 'var(--tv-up)' : 'var(--tv-text-muted)',
              }}
            />
            Live
          </button>
          <button
            type="button"
            className="tv-btn h-[26px] w-[26px] rounded-[5px]"
            onClick={() => void loadData(market, true)}
            title="Làm mới ngay"
            disabled={loading}
            data-testid="movers-refresh-btn"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Market & Quote switcher */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 px-2.5 py-2"
        style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
      >
        <div
          className="flex rounded-[6px] p-[2px]"
          style={{
            backgroundColor: 'var(--tv-bg-elevated)',
            border: '1px solid var(--tv-border-subtle)',
          }}
        >
          <button
            type="button"
            className={pillCls(market === 'spot')}
            style={market === 'spot' ? { backgroundColor: 'var(--tv-accent)' } : undefined}
            onClick={() => setMarket('spot')}
            data-testid="movers-market-spot"
          >
            Spot
          </button>
          <button
            type="button"
            className={pillCls(market === 'futures')}
            style={market === 'futures' ? { backgroundColor: 'var(--tv-accent)' } : undefined}
            onClick={() => setMarket('futures')}
            data-testid="movers-market-futures"
          >
            Futures
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          {(['USDT', 'USDC', 'ALL'] as QuoteFilter[]).map((q) => {
            const active = quoteFilter === q;
            return (
              <button
                key={q}
                type="button"
                className={pillCls(active)}
                style={active ? { backgroundColor: 'var(--tv-bg-active)' } : undefined}
                onClick={() => setQuoteFilter(q)}
                data-testid={`movers-quote-${q}`}
              >
                {q === 'ALL' ? 'Tất cả' : q}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search + Sort + Filter controls */}
      <div
        className="flex shrink-0 flex-col gap-1.5 px-2.5 py-2"
        style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
      >
        {/* Search input */}
        <div
          className="flex h-[30px] items-center gap-1.5 rounded-[6px] px-2"
          style={{
            backgroundColor: 'var(--tv-bg-elevated)',
            border: '1px solid var(--tv-border)',
          }}
        >
          <Search size={13} style={{ color: 'var(--tv-text-muted)' }} className="shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm coin... VD: BTC, SOL, PEPE"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[var(--tv-text-muted)]"
            style={{ color: 'var(--tv-text-primary)' }}
            data-testid="movers-search-input"
          />
          {search && (
            <button
              type="button"
              className="flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--tv-bg-hover)]"
              style={{ color: 'var(--tv-text-muted)' }}
              onClick={() => setSearch('')}
              title="Xóa tìm kiếm"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Primary sort buttons */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            className="flex h-[27px] cursor-pointer items-center justify-center gap-1 rounded-[5px] text-[11.5px] font-medium transition-colors"
            style={{
              backgroundColor:
                sortBy === 'changePercent' ? 'var(--tv-bg-active)' : 'var(--tv-bg-elevated)',
              color:
                sortBy === 'changePercent'
                  ? 'var(--tv-text-white)'
                  : 'var(--tv-text-secondary)',
              border: `1px solid ${
                sortBy === 'changePercent' ? 'var(--tv-accent)' : 'var(--tv-border-subtle)'
              }`,
            }}
            onClick={() => handleSortToggle('changePercent')}
            data-testid="movers-sort-change"
          >
            <span>Tăng giá 24h</span>
            {renderSortArrow('changePercent')}
          </button>

          <button
            type="button"
            className="flex h-[27px] cursor-pointer items-center justify-center gap-1 rounded-[5px] text-[11.5px] font-medium transition-colors"
            style={{
              backgroundColor:
                sortBy === 'quoteVolume' ? 'var(--tv-bg-active)' : 'var(--tv-bg-elevated)',
              color:
                sortBy === 'quoteVolume'
                  ? 'var(--tv-text-white)'
                  : 'var(--tv-text-secondary)',
              border: `1px solid ${
                sortBy === 'quoteVolume' ? 'var(--tv-accent)' : 'var(--tv-border-subtle)'
              }`,
            }}
            onClick={() => handleSortToggle('quoteVolume')}
            data-testid="movers-sort-volume"
          >
            <span>Khối lượng</span>
            {renderSortArrow('quoteVolume')}
          </button>
        </div>

        {/* Direction + Min Volume quick filters */}
        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="flex items-center gap-0.5">
            {(
              [
                { key: 'all', label: 'Tất cả' },
                { key: 'gainers', label: 'Tăng' },
                { key: 'losers', label: 'Giảm' },
              ] as { key: DirectionFilter; label: string }[]
            ).map((opt) => {
              const active = directionFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  className="cursor-pointer rounded-[4px] px-1.5 py-[2px] text-[10.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: active
                      ? opt.key === 'gainers'
                        ? 'rgba(8, 153, 129, 0.18)'
                        : opt.key === 'losers'
                        ? 'rgba(242, 54, 69, 0.18)'
                        : 'var(--tv-bg-active)'
                      : 'transparent',
                    color: active
                      ? opt.key === 'gainers'
                        ? 'var(--tv-up)'
                        : opt.key === 'losers'
                        ? 'var(--tv-down)'
                        : 'var(--tv-text-white)'
                      : 'var(--tv-text-muted)',
                  }}
                  onClick={() => setDirectionFilter(opt.key)}
                  data-testid={`movers-dir-${opt.key}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-0.5">
            {MIN_VOL_OPTIONS.map((opt) => {
              const active = minVolUsd === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className="cursor-pointer rounded-[4px] px-1.5 py-[2px] text-[10.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--tv-bg-active)' : 'transparent',
                    color: active ? 'var(--tv-text-white)' : 'var(--tv-text-muted)',
                  }}
                  onClick={() => setMinVolUsd(opt.value)}
                  title={
                    opt.value === 0
                      ? 'Mọi mức khối lượng'
                      : `Lọc khối lượng 24h tối thiểu ${opt.label} USD`
                  }
                  data-testid={`movers-minvol-${opt.value}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Column headers */}
      <div
        className={`grid shrink-0 ${GRID_COLS} items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium`}
        style={{
          color: 'var(--tv-text-secondary)',
          borderBottom: '1px solid var(--tv-border-subtle)',
        }}
      >
        <button
          type="button"
          className="flex items-center gap-0.5 text-left hover:text-[var(--tv-text-primary)]"
          onClick={() => handleSortToggle('symbol')}
        >
          <span>Coin</span>
          {renderSortArrow('symbol')}
        </button>
        <button
          type="button"
          className="flex items-center justify-end gap-0.5 hover:text-[var(--tv-text-primary)]"
          onClick={() => handleSortToggle('price')}
        >
          <span>Giá</span>
          {renderSortArrow('price')}
        </button>
        <button
          type="button"
          className="flex items-center justify-end gap-0.5 hover:text-[var(--tv-text-primary)]"
          onClick={() => handleSortToggle('quoteVolume')}
        >
          <span>Vol 24h</span>
          {renderSortArrow('quoteVolume')}
        </button>
        <button
          type="button"
          className="flex items-center justify-end gap-0.5 hover:text-[var(--tv-text-primary)]"
          onClick={() => handleSortToggle('changePercent')}
        >
          <span>24h %</span>
          {renderSortArrow('changePercent')}
        </button>
      </div>

      {/* List content */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-12 text-center">
            <p className="text-[12px]" style={{ color: 'var(--tv-down)' }}>
              {error}
            </p>
            <button
              type="button"
              className="cursor-pointer rounded-[6px] px-3 py-1.5 text-[12px] font-medium text-white"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              onClick={() => void loadData(market, true)}
            >
              Thử lại
            </button>
          </div>
        ) : loading && items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12">
            <RefreshCw
              size={20}
              className="animate-spin"
              style={{ color: 'var(--tv-text-secondary)' }}
            />
            <span className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
              Đang tải dữ liệu Binance {market === 'spot' ? 'Spot' : 'Futures'}...
            </span>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <span className="text-[12px]" style={{ color: 'var(--tv-text-muted)' }}>
              Không tìm thấy coin phù hợp bộ lọc.
            </span>
            {(search || minVolUsd > 0 || directionFilter !== 'all') && (
              <button
                type="button"
                className="cursor-pointer rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium"
                style={{
                  backgroundColor: 'var(--tv-bg-active)',
                  color: 'var(--tv-text-primary)',
                }}
                onClick={() => {
                  setSearch('');
                  setMinVolUsd(0);
                  setDirectionFilter('all');
                }}
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        ) : (
          <>
            {error && (
              <div
                className="flex items-center justify-between gap-2 px-2.5 py-1 text-[10.5px]"
                style={{
                  backgroundColor: 'rgba(242, 54, 69, 0.12)',
                  color: 'var(--tv-down)',
                  borderBottom: '1px solid var(--tv-border-subtle)',
                }}
              >
                <span className="truncate">Lỗi cập nhật: {error}</span>
                <button
                  type="button"
                  className="shrink-0 underline"
                  onClick={() => void loadData(market, true)}
                >
                  Thử lại
                </button>
              </div>
            )}

            {visibleRows.map((item) => (
              <MoverRow
                key={item.symbol}
                item={item}
                isSelected={activeSymbol === item.symbol}
                inWatchlist={watchlistSet.has(item.symbol.toUpperCase())}
                showQuoteBadge={quoteFilter === 'ALL'}
                onSelect={setActiveSymbol}
                onAddToWatchlist={handleAddToWatchlist}
                onHoverPrefetch={handleHoverPrefetch}
                onHoverCancel={handleHoverCancel}
              />
            ))}

            {!showAll && !search.trim() && filteredSorted.length > INITIAL_VISIBLE_COUNT && (
              <button
                type="button"
                className="flex w-full cursor-pointer items-center justify-center py-2.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
                style={{
                  color: 'var(--tv-accent)',
                  borderBottom: '1px solid var(--tv-border-subtle)',
                }}
                onClick={() => setShowAll(true)}
                data-testid="movers-show-all-btn"
              >
                Hiển thị tất cả ({filteredSorted.length} coin)
              </button>
            )}
          </>
        )}
      </div>

      {/* Footer market breadth summary */}
      <div
        className="flex shrink-0 items-center justify-between px-2.5 py-1.5 text-[11px] tabular-nums"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          borderTop: '1px solid var(--tv-border)',
          color: 'var(--tv-text-secondary)',
        }}
      >
        <div className="flex items-center gap-2">
          <span>
            Tăng: <strong style={{ color: 'var(--tv-up)' }}>{breadth.gainers}</strong>
          </span>
          <span>
            Giảm: <strong style={{ color: 'var(--tv-down)' }}>{breadth.losers}</strong>
          </span>
        </div>
        <span className="truncate">
          Vol: <strong style={{ color: 'var(--tv-text-primary)' }}>${formatVolume(breadth.totalVol)}</strong>
        </span>
      </div>
    </div>
  );
};
