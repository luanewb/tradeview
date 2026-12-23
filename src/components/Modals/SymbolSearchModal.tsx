import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { COIN_COLORS, FALLBACK_SYMBOLS } from '../../constants/defaults';
import { fetchExchangeSymbols } from '../../services/binance';
import { useTradeStore } from '../../store/useTradeStore';
import type { SymbolInfo } from '../../types/trading';

export const SymbolSearchModal: React.FC = () => {
  const { symbolSearchOpen, setSymbolSearchOpen, setActiveSymbol, addToWatchlist } =
    useTradeStore();

  const [query, setQuery] = useState('');
  const [symbols, setSymbols] = useState<SymbolInfo[]>(FALLBACK_SYMBOLS);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!symbolSearchOpen) return;
    setQuery('');
    setSelectedIdx(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);
    fetchExchangeSymbols().then((list) => setSymbols(list));
  }, [symbolSearchOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return symbols.slice(0, 50);
    return symbols
      .filter(
        (s) =>
          s.symbol.includes(q) ||
          s.baseAsset.includes(q) ||
          (s.description?.toUpperCase().includes(q) ?? false)
      )
      .slice(0, 60);
  }, [query, symbols]);

  if (!symbolSearchOpen) return null;

  const choose = (sym: string) => {
    setActiveSymbol(sym);
    addToWatchlist(sym);
    setSymbolSearchOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh]"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setSymbolSearchOpen(false)}
    >
      <div
        className="tv-modal-enter flex max-h-[70vh] w-[92vw] max-w-[600px] flex-col overflow-hidden rounded-lg"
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
          <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Symbol Search
          </span>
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
            placeholder="Search symbol (e.g. BTCUSDT, SOL, PEPE)..."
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
                choose(filtered[selectedIdx].symbol);
              }
            }}
            className="flex-1 bg-transparent text-[14px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
            data-testid="symbol-search-input"
          />
        </div>

        <div className="min-h-[260px] flex-1 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div
              className="py-12 text-center text-[13px]"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              No matching USDT symbols found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              const badge = COIN_COLORS[item.baseAsset] ?? '#2962FF';
              return (
                <button
                  key={item.symbol}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--tv-bg-hover)' : 'transparent',
                  }}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => choose(item.symbol)}
                >
                  <span
                    className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                    style={{ backgroundColor: badge }}
                  >
                    {item.baseAsset.slice(0, 1)}
                  </span>
                  <span
                    className="w-[110px] shrink-0 text-[13.5px] font-semibold"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {item.symbol}
                  </span>
                  <span
                    className="flex-1 truncate text-[12px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {item.description ?? `${item.baseAsset} / ${item.quoteAsset}`}
                  </span>
                  <span
                    className="text-[10.5px] font-medium uppercase tracking-wide"
                    style={{ color: 'var(--tv-text-muted)' }}
                  >
                    crypto · BINANCE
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
