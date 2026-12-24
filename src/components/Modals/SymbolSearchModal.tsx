import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { FALLBACK_SYMBOLS } from '../../constants/defaults';
import {
  MARKET_CATEGORY_LABELS,
  STATIC_MARKET_SYMBOLS,
  getSymbolBadgeColor,
  getSymbolBadgeText,
  normalizeSearchText,
  registerSymbol,
} from '../../constants/markets';
import { fetchExchangeSymbols, searchYahooSymbols } from '../../services/marketData';
import { useTradeStore } from '../../store/useTradeStore';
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

const CATEGORY_SHORT_TAG: Record<MarketCategory, string> = {
  spot: 'spot',
  futures: 'futures',
  forex: 'forex',
  commodities: 'commodity',
  stocks: 'stock',
};

function scoreSymbolMatch(item: SymbolInfo, qNorm: string): number {
  const sym = normalizeSearchText(item.symbol);
  const prov = normalizeSearchText(item.providerSymbol);
  const base = normalizeSearchText(item.baseAsset);
  const desc = normalizeSearchText(item.description ?? '');
  const exch = normalizeSearchText(item.exchange);

  if (sym === qNorm || prov === qNorm) return 1000;
  if (base === qNorm) return 950;
  if (sym.startsWith(qNorm)) return 800;
  if (base.startsWith(qNorm)) return 750;
  if (item.keywords?.some((kw) => normalizeSearchText(kw) === qNorm)) return 720;
  if (item.keywords?.some((kw) => normalizeSearchText(kw).startsWith(qNorm))) return 640;
  if (sym.includes(qNorm)) return 500;
  if (desc.startsWith(qNorm)) return 420;
  if (item.keywords?.some((kw) => normalizeSearchText(kw).includes(qNorm))) return 380;
  if (desc.includes(qNorm)) return 300;
  if (exch.includes(qNorm)) return 200;
  return 0;
}

const INITIAL_SYMBOLS: SymbolInfo[] = [...FALLBACK_SYMBOLS, ...STATIC_MARKET_SYMBOLS];

export const SymbolSearchModal: React.FC = () => {
  const { symbolSearchOpen, setSymbolSearchOpen, setActiveSymbol, addToWatchlist } =
    useTradeStore();

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [symbols, setSymbols] = useState<SymbolInfo[]>(INITIAL_SYMBOLS);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [remoteSymbols, setRemoteSymbols] = useState<SymbolInfo[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!symbolSearchOpen) return;
    setQuery('');
    setActiveTab('all');
    setRemoteSymbols([]);
    setSelectedIdx(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);
    setLoadingCatalog(true);
    fetchExchangeSymbols()
      .then((list) => setSymbols(list))
      .finally(() => setLoadingCatalog(false));
  }, [symbolSearchOpen]);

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

  const counts = useMemo(() => {
    const map: Record<FilterTab, number> = {
      all: symbols.length,
      spot: 0,
      futures: 0,
      forex: 0,
      commodities: 0,
      stocks: 0,
    };
    for (const s of symbols) {
      map[s.category] += 1;
    }
    return map;
  }, [symbols]);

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
        // Show curated blend across every market when search is empty
        const topSpot = symbols.filter((s) => s.category === 'spot').slice(0, 12);
        const topFut = symbols.filter((s) => s.category === 'futures').slice(0, 10);
        const topCom = symbols.filter((s) => s.category === 'commodities').slice(0, 6);
        const topFx = symbols.filter((s) => s.category === 'forex').slice(0, 10);
        const topStk = symbols.filter((s) => s.category === 'stocks').slice(0, 22);
        const blend: SymbolInfo[] = [];
        const bSeen = new Set<string>();
        for (const item of [...topSpot, ...topFut, ...topCom, ...topFx, ...topStk]) {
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
        // Keep Yahoo remote matches returned by server-side search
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

  const choose = (item: SymbolInfo) => {
    registerSymbol(item, item.source === 'yahoo');
    setActiveSymbol(item.symbol);
    addToWatchlist(item.symbol);
    setSymbolSearchOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh]"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setSymbolSearchOpen(false)}
    >
      <div
        className="tv-modal-enter flex max-h-[78vh] w-[94vw] max-w-[740px] flex-col overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="symbol-search-modal"
      >
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex items-center gap-2">
            <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
              Symbol Search
            </span>
            {(loadingCatalog || loadingRemote) && (
              <Loader2
                size={14}
                className="animate-spin"
                style={{ color: 'var(--tv-accent)' }}
              />
            )}
          </div>
          <button
            className="tv-btn h-7 w-7"
            onClick={() => setSymbolSearchOpen(false)}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="flex items-center gap-2 px-4 py-2.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <Search size={17} style={{ color: 'var(--tv-text-secondary)' }} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search BTC, BTCUSDT.P, EURUSD, XAUUSD (vàng), USOIL (dầu), NQ, ES, AAPL..."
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
                choose(filtered[selectedIdx]);
              }
            }}
            className="flex-1 bg-transparent text-[14px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="symbol-search-input"
          />
          {query && (
            <button
              className="rounded p-0.5 hover:bg-[var(--tv-bg-hover)]"
              style={{ color: 'var(--tv-text-secondary)' }}
              onClick={() => {
                setQuery('');
                setSelectedIdx(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Category filter tabs */}
        <div
          className="flex items-center gap-1 overflow-x-auto px-3 py-2"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          {FILTER_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSelectedIdx(0);
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--tv-accent)' : 'var(--tv-bg-panel)',
                  color: active ? '#FFFFFF' : 'var(--tv-text-secondary)',
                  border: active ? '1px solid var(--tv-accent)' : '1px solid var(--tv-border)',
                }}
                data-testid={`symbol-tab-${tab.id}`}
              >
                <span>{tab.label}</span>
                <span
                  className="text-[10.5px] tabular-nums opacity-80"
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="min-h-[300px] flex-1 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div
              className="py-12 text-center text-[13px]"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              {loadingRemote ? 'Searching markets...' : 'No matching symbols found.'}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              const badgeColor = getSymbolBadgeColor(item);
              const badgeText = getSymbolBadgeText(item);
              const isPerp = item.symbol.endsWith('.P');
              const isIdxFut = item.symbol.endsWith('1!');
              return (
                <button
                  key={`${item.source}-${item.symbol}`}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--tv-bg-hover)' : 'transparent',
                  }}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => choose(item)}
                  data-testid={`symbol-option-${item.symbol}`}
                >
                  <span
                    className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[9.5px] font-bold text-white"
                    style={{ backgroundColor: badgeColor }}
                  >
                    {badgeText}
                  </span>
                  <div className="flex w-[148px] shrink-0 items-center gap-1.5 overflow-hidden">
                    <span
                      className="truncate text-[13.5px] font-semibold"
                      style={{ color: 'var(--tv-text-bright)' }}
                    >
                      {item.symbol}
                    </span>
                    {isPerp && (
                      <span
                        className="shrink-0 rounded px-1 py-[1px] text-[9px] font-bold uppercase"
                        style={{
                          backgroundColor: 'rgba(242, 169, 0, 0.16)',
                          color: '#F2A900',
                        }}
                      >
                        PERP
                      </span>
                    )}
                    {isIdxFut && (
                      <span
                        className="shrink-0 rounded px-1 py-[1px] text-[9px] font-bold uppercase"
                        style={{
                          backgroundColor: 'rgba(126, 87, 194, 0.2)',
                          color: '#B39DDB',
                        }}
                      >
                        FUT
                      </span>
                    )}
                  </div>
                  <span
                    className="flex-1 truncate text-[12px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {item.description ?? `${item.baseAsset} / ${item.quoteAsset}`}
                  </span>
                  <span
                    className="shrink-0 text-[10.5px] font-medium uppercase tracking-wide"
                    style={{ color: 'var(--tv-text-muted)' }}
                  >
                    {CATEGORY_SHORT_TAG[item.category]} · {item.exchange}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
