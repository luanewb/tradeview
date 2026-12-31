import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Check, Loader2, Plus, Search, X } from 'lucide-react';
import {
  MARKET_CATEGORY_LABELS,
  normalizeSearchText,
  registerSymbol,
} from '../../constants/markets';
import { ExchangeLogo, SymbolLogo } from '../Common/SymbolLogo';
import { prefetchTvLogosForSearch } from '../../utils/symbolLogos';
import {
  fetchExchangeSymbols,
  getCachedExchangeSymbols,
  isSymbolServedByMt5,
  searchYahooSymbols,
} from '../../services/marketData';
import { getWatchlistSymbols, useTradeStore } from '../../store/useTradeStore';
import type { MarketCategory, SymbolInfo } from '../../types/trading';

type FilterTab = 'all' | MarketCategory;

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: MARKET_CATEGORY_LABELS.all },
  { id: 'spot', label: MARKET_CATEGORY_LABELS.spot },
  { id: 'futures', label: MARKET_CATEGORY_LABELS.futures },
  { id: 'forex', label: MARKET_CATEGORY_LABELS.forex },
  { id: 'commodities', label: MARKET_CATEGORY_LABELS.commodities },
  { id: 'stocks', label: MARKET_CATEGORY_LABELS.stocks },
];

function getTypeBadgeLabel(item: SymbolInfo): string {
  if (item.source === 'mt5') {
    if (item.category === 'forex') return 'FOREX';
    if (item.category === 'commodities') return 'MT5 CFD';
    return 'INDICES';
  }
  if (item.source === 'twelvedata_fxcm') return 'COMMODITY CFD';
  if (item.category === 'commodities') return 'FUTURES';
  if (item.category === 'futures') return item.symbol.endsWith('.P') ? 'SWAP CRYPTO' : 'FUTURES';
  if (item.category === 'spot') return 'SPOT CRYPTO';
  if (item.category === 'forex') return 'FOREX';
  if (item.symbol.endsWith('1!')) return 'FUTURES';
  if (item.exchange === 'INDEX') return 'INDEX';
  return 'STOCK';
}

function getExchangeBadgeStyle(item: SymbolInfo, isMt5Active = false): { bg: string; color: string; label: string } {
  const ex = item.exchange.toUpperCase();
  if (isMt5Active || ex === 'MT5') return { bg: '#089981', color: '#FFFFFF', label: 'M5' };
  if (ex.includes('BINANCE')) return { bg: '#F3BA2F', color: '#131722', label: 'B' };
  if (ex === 'FX' || ex === 'FXCM') return { bg: '#1976D2', color: '#FFFFFF', label: 'FX' };
  if (ex === 'COMEX' || ex === 'NYMEX' || ex === 'CME' || ex === 'CBOT' || ex === 'ICE') {
    return { bg: '#0288D1', color: '#FFFFFF', label: ex.slice(0, 1) };
  }
  if (ex === 'NASDAQ' || ex === 'NYSE') return { bg: '#2962FF', color: '#FFFFFF', label: ex.slice(0, 1) };
  if (ex === 'INDEX') return { bg: '#5C6BC0', color: '#FFFFFF', label: 'IX' };
  return { bg: '#455A64', color: '#FFFFFF', label: ex.slice(0, 1) || 'M' };
}

function scoreSymbolMatch(item: SymbolInfo, qNorm: string): number {
  const sym = normalizeSearchText(item.symbol);
  const prov = normalizeSearchText(item.providerSymbol);
  const base = normalizeSearchText(item.baseAsset);
  const desc = normalizeSearchText(item.description ?? '');
  const exch = normalizeSearchText(item.exchange);

  let score = 0;
  if (sym === qNorm || prov === qNorm) score = 1000;
  else if (base === qNorm) score = 950;
  else if (sym.startsWith(qNorm)) score = 800;
  else if (base.startsWith(qNorm)) score = 750;
  else if (item.keywords?.some((kw) => normalizeSearchText(kw) === qNorm)) score = 720;
  else if (item.keywords?.some((kw) => normalizeSearchText(kw).startsWith(qNorm))) score = 640;
  else if (sym.includes(qNorm)) score = 500;
  else if (desc.startsWith(qNorm)) score = 420;
  else if (item.keywords?.some((kw) => normalizeSearchText(kw).includes(qNorm))) score = 380;
  else if (desc.includes(qNorm)) score = 300;
  else if (exch.includes(qNorm)) score = 200;

  // Tie-break priority for Spot Gold XAUUSD (MT5) and XAUUSD.FXCM (FXCM) over Futures/Perp
  if (score > 0 && (qNorm.includes('xau') || qNorm.includes('gold') || qNorm.includes('vang'))) {
    if (item.symbol === 'XAUUSD') score += 50;
    else if (item.source === 'twelvedata_fxcm') score += 40;
  }

  return score;
}

const SymbolSearchModalInner: React.FC = () => {
  const {
    theme,
    symbolSearchOpen,
    symbolSearchMode,
    setSymbolSearchOpen,
    setActiveSymbol,
    addToWatchlist,
    removeFromWatchlist,
    watchlists,
    activeWatchlistId,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      symbolSearchOpen: s.symbolSearchOpen,
      symbolSearchMode: s.symbolSearchMode,
      setSymbolSearchOpen: s.setSymbolSearchOpen,
      setActiveSymbol: s.setActiveSymbol,
      addToWatchlist: s.addToWatchlist,
      removeFromWatchlist: s.removeFromWatchlist,
      watchlists: s.watchlists,
      activeWatchlistId: s.activeWatchlistId,
    }))
  );

  const activeWatchlist = watchlists.find((w) => w.id === activeWatchlistId) ?? watchlists[0];
  const watchlistSet = useMemo(
    () => new Set(getWatchlistSymbols(activeWatchlist).map((s) => s.toUpperCase())),
    [activeWatchlist]
  );

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [symbols, setSymbols] = useState<SymbolInfo[]>(() => getCachedExchangeSymbols());
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [remoteSymbols, setRemoteSymbols] = useState<SymbolInfo[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!symbolSearchOpen) return;
    let cancelled = false;
    setQuery('');
    setActiveTab('all');
    setRemoteSymbols([]);
    setSelectedIdx(0);
    setSymbols(getCachedExchangeSymbols());
    window.setTimeout(() => inputRef.current?.focus(), 20);
    prefetchTvLogosForSearch('', 'spot');
    setLoadingCatalog(true);
    fetchExchangeSymbols((partial) => {
      if (!cancelled) setSymbols(partial);
    })
      .then((list) => {
        if (!cancelled) setSymbols(list);
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbolSearchOpen]);

  // Prefetch exact TradingView logoids for current search query
  useEffect(() => {
    if (!symbolSearchOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 1) return;
    const timer = window.setTimeout(() => {
      prefetchTvLogosForSearch(trimmed, activeTab);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [symbolSearchOpen, query, activeTab]);

  // Debounced live Yahoo Finance search for ANY US Stock / ETF / Forex / Commodity
  useEffect(() => {
    if (!symbolSearchOpen) return;
    const trimmed = query.trim();
    const allowRemote =
      trimmed.length >= 1 &&
      (activeTab === 'all' ||
        activeTab === 'stocks' ||
        activeTab === 'forex' ||
        activeTab === 'commodities');

    if (!allowRemote) {
      setRemoteSymbols([]);
      setLoadingRemote(false);
      return;
    }

    let cancelled = false;
    setLoadingRemote(true);
    const timer = window.setTimeout(() => {
      searchYahooSymbols(trimmed)
        .then((res) => {
          if (!cancelled) setRemoteSymbols(res);
        })
        .finally(() => {
          if (!cancelled) setLoadingRemote(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, activeTab, symbolSearchOpen]);

  const filtered = useMemo(() => {
    const qNorm = normalizeSearchText(query);
    const pool: SymbolInfo[] = [];
    const seen = new Set<string>();

    for (const s of symbols) {
      if (activeTab !== 'all' && s.category !== activeTab) continue;
      const key = s.symbol.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        pool.push(s);
      }
    }

    for (const s of remoteSymbols) {
      if (activeTab !== 'all' && s.category !== activeTab) continue;
      const key = s.symbol.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        pool.push(s);
      }
    }

    if (!qNorm) {
      if (activeTab === 'all') {
        const topCom = symbols.filter((s) => s.category === 'commodities').slice(0, 6);
        const topSpot = symbols.filter((s) => s.category === 'spot').slice(0, 12);
        const topFut = symbols.filter((s) => s.category === 'futures').slice(0, 10);
        const topFx = symbols.filter((s) => s.category === 'forex').slice(0, 10);
        const topStk = symbols.filter((s) => s.category === 'stocks').slice(0, 22);
        const blend: SymbolInfo[] = [];
        const bSeen = new Set<string>();
        for (const item of [...topCom, ...topSpot, ...topFut, ...topFx, ...topStk]) {
          if (!bSeen.has(item.symbol)) {
            bSeen.add(item.symbol);
            blend.push(item);
          }
        }
        return blend;
      }
      return pool.slice(0, 120);
    }

    const scored: { item: SymbolInfo; score: number }[] = [];
    for (const item of pool) {
      const score = scoreSymbolMatch(item, qNorm);
      if (score > 0) {
        scored.push({ item, score });
      } else if (remoteSymbols.includes(item)) {
        scored.push({ item, score: 100 });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.symbol.localeCompare(b.item.symbol);
    });

    return scored.slice(0, 100).map((x) => x.item);
  }, [query, activeTab, symbols, remoteSymbols]);

  if (!symbolSearchOpen) return null;

  const isWatchlistMode = symbolSearchMode === 'watchlist';

  const openChartOnly = (item: SymbolInfo) => {
    registerSymbol(item, item.source === 'yahoo');
    setActiveSymbol(item.symbol);
    setSymbolSearchOpen(false);
  };

  const toggleWatchlist = (item: SymbolInfo) => {
    registerSymbol(item, item.source === 'yahoo');
    if (watchlistSet.has(item.symbol.toUpperCase())) {
      removeFromWatchlist(item.symbol);
    } else {
      addToWatchlist(item.symbol);
    }
  };

  const handleRowAction = (item: SymbolInfo) => {
    if (isWatchlistMode) {
      toggleWatchlist(item);
    } else {
      openChartOnly(item);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[7vh]"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setSymbolSearchOpen(false)}
    >
      <div
        className="tv-modal-enter flex max-h-[82vh] w-[94vw] max-w-[820px] flex-col overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="symbol-search-modal"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="text-[18px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
              {isWatchlistMode ? 'Add symbol' : 'Symbol Search'}
            </span>
            {(loadingCatalog || loadingRemote) && (
              <Loader2
                size={16}
                className="animate-spin"
                style={{ color: 'var(--tv-accent)' }}
              />
            )}
          </div>
          <button
            className="tv-btn h-8 w-8"
            onClick={() => setSymbolSearchOpen(false)}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Search input */}
        <div
          className="flex items-center gap-3 px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <Search size={20} style={{ color: 'var(--tv-text-secondary)' }} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Symbol, description, or exchange"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSymbolSearchOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[selectedIdx]) {
                handleRowAction(filtered[selectedIdx]);
              }
            }}
            className="flex-1 bg-transparent text-[16px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="symbol-search-input"
          />
          {query && (
            <button
              className="rounded p-1 hover:bg-[var(--tv-bg-hover)]"
              style={{ color: 'var(--tv-text-secondary)' }}
              onClick={() => {
                setQuery('');
                setSelectedIdx(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Category filter pills */}
        <div
          className="flex items-center gap-2 overflow-x-auto px-5 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          {FILTER_TABS.map((tab) => {
            const active = activeTab === tab.id;
            const pillBg = active
              ? theme === 'dark'
                ? '#FFFFFF'
                : '#131722'
              : theme === 'dark'
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(19, 23, 34, 0.06)';
            const pillFg = active
              ? theme === 'dark'
                ? '#131722'
                : '#FFFFFF'
              : 'var(--tv-text-primary)';
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSelectedIdx(0);
                }}
                className="shrink-0 rounded-full px-4 py-1.5 text-[14px] font-medium transition-colors"
                style={{
                  backgroundColor: pillBg,
                  color: pillFg,
                }}
                data-testid={`symbol-tab-${tab.id}`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Results list */}
        <div className="min-h-[340px] flex-1 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div
              className="py-14 text-center text-[14.5px]"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              {loadingRemote || loadingCatalog ? 'Loading symbols...' : 'No matching symbols found.'}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              const inWatchlist = watchlistSet.has(item.symbol.toUpperCase());
              const isMt5Active = item.source === 'mt5' || isSymbolServedByMt5(item.symbol);
              const exchBadge = getExchangeBadgeStyle(item, isMt5Active);
              const exchangeLabel = isMt5Active ? 'MT5' : item.exchange;
              const typeBadge = getTypeBadgeLabel(item);

              return (
                <div
                  key={`${item.source}-${item.symbol}`}
                  role="button"
                  tabIndex={0}
                  className="mx-2.5 flex cursor-pointer items-center gap-3.5 rounded-lg px-3.5 py-2.5 transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--tv-bg-hover)' : 'transparent',
                  }}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => handleRowAction(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleRowAction(item);
                    }
                  }}
                  data-testid={`symbol-option-${item.symbol}`}
                >
                  {/* Left emblem */}
                  <SymbolLogo info={item} size={36} ringColor="var(--tv-bg-elevated)" />

                  {/* Middle: 2-line TradingView layout */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="truncate text-[16px] font-semibold leading-snug"
                        style={{ color: 'var(--tv-text-bright)' }}
                      >
                        {item.symbol}
                      </span>
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-2">
                      <span
                        className="truncate text-[13.5px] leading-snug"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {item.description ?? `${item.baseAsset} / ${item.quoteAsset}`}
                      </span>
                      <span
                        className="shrink-0 rounded-[4px] px-1.5 py-[2px] text-[10px] font-semibold uppercase tracking-wider"
                        style={{
                          backgroundColor: 'rgba(120, 123, 134, 0.2)',
                          color: 'var(--tv-text-secondary)',
                        }}
                      >
                        {typeBadge}
                      </span>
                    </div>
                  </div>

                  {/* Right: Exchange label + icon + watchlist toggle (+ / ✓) */}
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[13px] font-medium uppercase tracking-wide"
                        style={{ color: 'var(--tv-text-secondary)' }}
                      >
                        {exchangeLabel}
                      </span>
                      <ExchangeLogo
                        exchange={item.exchange}
                        isMt5Active={isMt5Active}
                        size={22}
                        fallbackBg={exchBadge.bg}
                        fallbackColor={exchBadge.color}
                        fallbackLabel={exchBadge.label}
                      />
                    </div>

                    <button
                      type="button"
                      className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[var(--tv-bg-active)]"
                      style={{
                        color: inWatchlist ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleWatchlist(item);
                      }}
                      title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      data-testid={`symbol-watchlist-toggle-${item.symbol}`}
                    >
                      {inWatchlist ? <Check size={19} /> : <Plus size={19} />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export const SymbolSearchModal: React.FC = () => {
  const open = useTradeStore((s) => s.symbolSearchOpen);
  if (!open) return null;
  return <SymbolSearchModalInner />;
};
