import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { INDICATOR_CATALOG } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';

export const IndicatorsModal: React.FC = () => {
  const { indicatorsModalOpen, setIndicatorsModalOpen, addIndicator, activePaneId, panes } =
    useTradeStore();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | 'overlay' | 'oscillator'>('all');

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDICATOR_CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  if (!indicatorsModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh]"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setIndicatorsModalOpen(false)}
    >
      <div
        className="tv-modal-enter flex max-h-[72vh] w-[92vw] max-w-[560px] flex-col overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="indicators-modal"
      >
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Indicators, Metrics &amp; Strategies
          </span>
          <button
            className="tv-btn h-7 w-7"
            onClick={() => setIndicatorsModalOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="flex items-center gap-2 px-4 py-2.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <Search size={16} style={{ color: 'var(--tv-text-secondary)' }} />
          <input
            autoFocus
            type="text"
            placeholder="Search indicators (SMA, EMA, Bollinger, RSI, MACD)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-[13.5px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
          />
        </div>

        <div
          className="flex items-center gap-2 px-4 py-2 text-[12px]"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          {(['all', 'overlay', 'oscillator'] as const).map((cat) => (
            <button
              key={cat}
              className="rounded-full px-3 py-1 font-medium capitalize transition-colors"
              style={{
                backgroundColor:
                  category === cat ? 'var(--tv-accent)' : 'var(--tv-bg-hover)',
                color: category === cat ? '#FFFFFF' : 'var(--tv-text-secondary)',
              }}
              onClick={() => setCategory(cat)}
            >
              {cat === 'all' ? 'All' : cat === 'overlay' ? 'Overlays' : 'Oscillators'}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto py-1">
          {filtered.map((item) => {
            const count = activePane.indicators.filter((i) => i.type === item.type).length;
            return (
              <button
                key={item.type}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  addIndicator(item.type, activePane.id);
                }}
                data-testid={`add-indicator-${item.type}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[13.5px] font-medium"
                      style={{ color: 'var(--tv-text-bright)' }}
                    >
                      {item.name}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium uppercase"
                      style={{
                        backgroundColor: 'var(--tv-bg-hover)',
                        color: 'var(--tv-text-secondary)',
                      }}
                    >
                      {item.category}
                    </span>
                    {count > 0 && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--tv-bg-active)',
                          color: 'var(--tv-accent)',
                        }}
                      >
                        ×{count}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    {item.description}
                  </p>
                </div>
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded"
                  style={{
                    backgroundColor: 'var(--tv-bg-active)',
                    color: 'var(--tv-accent)',
                  }}
                >
                  <Plus size={15} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
