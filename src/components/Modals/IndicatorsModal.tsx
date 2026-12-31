import React, { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  BarChart2,
  Bookmark,
  Code2,
  Flame,
  Plus,
  Search,
  Star,
  Trash2,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { INDICATOR_CATALOG, type IndicatorCatalogItem } from '../../constants/defaults';
import {
  COMMUNITY_PINE_SCRIPTS,
  DEFAULT_BLANK_INDICATOR_CODE,
  type CommunityPineScript,
} from '../../constants/pineTemplates';
import { useTradeStore } from '../../store/useTradeStore';
import type { IndicatorTabCategory, PineScriptItem } from '../../types/trading';
import { parsePineHeader } from '../../utils/pineEngine';

type SidebarSection =
  | 'favorites'
  | 'my_scripts'
  | 'technicals'
  | 'editors_picks'
  | 'top'
  | 'trending';

type UnifiedRow =
  | {
      kind: 'builtin';
      favKey: string;
      name: string;
      description: string;
      badge?: 'NEW' | 'UPDATED';
      activeCount: number;
      item: IndicatorCatalogItem;
    }
  | {
      kind: 'pine';
      favKey: string;
      name: string;
      description: string;
      badge?: 'NEW' | 'UPDATED';
      activeCount: number;
      script: PineScriptItem;
    }
  | {
      kind: 'community';
      favKey: string;
      name: string;
      author: string;
      likes: string;
      description: string;
      badge?: 'NEW' | 'UPDATED';
      activeCount: number;
      script: CommunityPineScript;
    };

const PILL_TABS: { id: IndicatorTabCategory; label: string }[] = [
  { id: 'indicators', label: 'Indicators' },
  { id: 'strategies', label: 'Strategies' },
  { id: 'profiles', label: 'Profiles' },
  { id: 'patterns', label: 'Patterns' },
];

const IndicatorsModalInner: React.FC = () => {
  const {
    indicatorsModalOpen,
    setIndicatorsModalOpen,
    addIndicator,
    addPineIndicatorToChart,
    activePaneId,
    panes,
    favoriteIndicators,
    toggleFavoriteIndicator,
    pineScripts,
    deletePineScript,
    openPineEditor,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => ({
      indicatorsModalOpen: s.indicatorsModalOpen,
      setIndicatorsModalOpen: s.setIndicatorsModalOpen,
      addIndicator: s.addIndicator,
      addPineIndicatorToChart: s.addPineIndicatorToChart,
      activePaneId: s.activePaneId,
      panes: s.panes,
      favoriteIndicators: s.favoriteIndicators,
      toggleFavoriteIndicator: s.toggleFavoriteIndicator,
      pineScripts: s.pineScripts,
      deletePineScript: s.deletePineScript,
      openPineEditor: s.openPineEditor,
      pushNotification: s.pushNotification,
    }))
  );

  const [query, setQuery] = useState('');
  const [section, setSection] = useState<SidebarSection>('technicals');
  const [tab, setTab] = useState<IndicatorTabCategory>('indicators');

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const allBuiltins = useMemo<UnifiedRow[]>(() => {
    return INDICATOR_CATALOG.map((item) => ({
      kind: 'builtin',
      favKey: item.type,
      name: item.name,
      description: item.description,
      badge: item.badge,
      activeCount: activePane.indicators.filter((i) => i.type === item.type).length,
      item,
    }));
  }, [activePane.indicators]);

  const allMyScripts = useMemo<UnifiedRow[]>(() => {
    return pineScripts.map((script) => ({
      kind: 'pine',
      favKey: `pine:${script.id}`,
      name: script.name,
      description: 'Custom Pine Script v5 indicator/strategy',
      activeCount: activePane.indicators.filter(
        (i) => i.type === 'PINE' && i.pineScriptId === script.id
      ).length,
      script,
    }));
  }, [pineScripts, activePane.indicators]);

  const allCommunity = useMemo<UnifiedRow[]>(() => {
    return COMMUNITY_PINE_SCRIPTS.map((script) => ({
      kind: 'community',
      favKey: `community:${script.id}`,
      name: script.name,
      author: script.author,
      likes: script.likes,
      description: script.description,
      badge: script.badge,
      activeCount: activePane.indicators.filter(
        (i) => i.type === 'PINE' && i.pineScriptId === `community:${script.id}`
      ).length,
      script,
    }));
  }, [activePane.indicators]);

  const validFavoriteCount = useMemo(() => {
    const allFavKeys = new Set([...allBuiltins, ...allMyScripts, ...allCommunity].map((r) => r.favKey));
    return favoriteIndicators.filter((key) => allFavKeys.has(key)).length;
  }, [allBuiltins, allMyScripts, allCommunity, favoriteIndicators]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list: UnifiedRow[] = [];

    if (q) {
      // Search across all categories when typing
      list = [...allBuiltins, ...allMyScripts, ...allCommunity].filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          (r.kind === 'builtin' && r.item.shortName.toLowerCase().includes(q)) ||
          (r.kind === 'community' && r.author.toLowerCase().includes(q))
      );
      return list;
    }

    switch (section) {
      case 'favorites':
        list = [...allBuiltins, ...allMyScripts, ...allCommunity].filter((r) =>
          favoriteIndicators.includes(r.favKey)
        );
        break;
      case 'my_scripts':
        list = allMyScripts;
        break;
      case 'technicals':
        list = allBuiltins
          .filter((r) => r.kind === 'builtin' && r.item.tab === tab)
          .sort((a, b) => {
            // Keep NEW / UPDATED highlighted items near the top just like TradingView
            const score = (x: UnifiedRow) => (x.badge === 'NEW' ? 0 : x.badge === 'UPDATED' ? 1 : 2);
            const ds = score(a) - score(b);
            if (ds !== 0) return ds;
            return a.name.localeCompare(b.name);
          });
        break;
      case 'editors_picks':
        list = allCommunity.filter(
          (r) => r.kind === 'community' && r.script.sections.includes('editors_picks')
        );
        break;
      case 'top':
        list = allCommunity.filter(
          (r) => r.kind === 'community' && r.script.sections.includes('top')
        );
        break;
      case 'trending':
        list = allCommunity.filter(
          (r) => r.kind === 'community' && r.script.sections.includes('trending')
        );
        break;
    }
    return list;
  }, [query, section, tab, allBuiltins, allMyScripts, allCommunity, favoriteIndicators]);

  if (!indicatorsModalOpen) return null;

  const handleAddRow = (row: UnifiedRow) => {
    if (row.kind === 'builtin') {
      addIndicator(row.item.type, activePane.id);
      return;
    }
    const code = row.script.code;
    const header = parsePineHeader(code);
    const scriptId = row.kind === 'community' ? `community:${row.script.id}` : row.script.id;
    addPineIndicatorToChart(
      {
        scriptId,
        name: row.name,
        code,
        overlay: header.overlay,
      },
      activePane.id
    );
    pushNotification('Indicator added', `Added "${row.name}" to ${activePane.symbol}`, 'info');
  };

  const handleOpenCode = (e: React.MouseEvent, row: UnifiedRow) => {
    e.stopPropagation();
    if (row.kind === 'pine') {
      openPineEditor({ scriptId: row.script.id });
    } else if (row.kind === 'community') {
      openPineEditor({
        scriptId: null,
        name: row.script.name,
        code: row.script.code,
      });
    }
    setIndicatorsModalOpen(false);
  };

  const handleNewScript = () => {
    openPineEditor({
      scriptId: null,
      name: 'My Indicator',
      code: DEFAULT_BLANK_INDICATOR_CODE,
    });
    setIndicatorsModalOpen(false);
  };

  const navBtn = (id: SidebarSection, label: string, icon: React.ReactNode, count?: number) => {
    const active = !query.trim() && section === id;
    return (
      <button
        type="button"
        key={id}
        onClick={() => {
          setSection(id);
          setQuery('');
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] font-medium transition-colors"
        style={{
          backgroundColor: active ? 'var(--tv-bg-hover)' : 'transparent',
          color: active ? 'var(--tv-text-bright)' : 'var(--tv-text-primary)',
        }}
      >
        <span style={{ color: active ? 'var(--tv-text-bright)' : 'var(--tv-text-secondary)' }}>
          {icon}
        </span>
        <span className="flex-1 truncate">{label}</span>
        {count !== undefined && count > 0 && (
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
            style={{
              backgroundColor: 'var(--tv-bg-active)',
              color: 'var(--tv-accent)',
            }}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  const showAuthorCol = section === 'editors_picks' || section === 'top' || section === 'trending';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setIndicatorsModalOpen(false)}
    >
      <div
        className="tv-modal-enter flex h-[76vh] max-h-[640px] w-[94vw] max-w-[820px] flex-col overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="indicators-modal"
      >
        {/* Title Row */}
        <div className="flex items-center justify-between px-5 pb-3 pt-4">
          <span className="text-[19px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Indicators, metrics, and strategies
          </span>
          <button
            type="button"
            className="tv-btn h-8 w-8 rounded-full"
            onClick={() => setIndicatorsModalOpen(false)}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Search Input Row */}
        <div className="px-5 pb-4" style={{ borderBottom: '1px solid var(--tv-border)' }}>
          <div
            className="flex h-[38px] items-center gap-2.5 rounded-lg px-3"
            style={{
              backgroundColor: 'var(--tv-bg-canvas)',
              border: '1px solid var(--tv-border-strong)',
            }}
          >
            <Search size={16} style={{ color: 'var(--tv-text-secondary)' }} />
            <input
              autoFocus
              type="text"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 bg-transparent text-[14px] outline-none"
              style={{ color: 'var(--tv-text-bright)' }}
            />
            {query && (
              <button
                type="button"
                className="tv-btn h-5 w-5"
                onClick={() => setQuery('')}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* 2-Column TradingView Body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Navigation Sidebar */}
          <aside
            className="flex w-[200px] shrink-0 flex-col gap-0.5 overflow-y-auto px-2.5 py-3 sm:w-[215px]"
            style={{ borderRight: '1px solid var(--tv-border)' }}
          >
            <div
              className="px-3 pb-1.5 pt-0.5 text-[10.5px] font-semibold tracking-wider"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              PERSONAL
            </div>
            {navBtn('favorites', 'Favorites', <Star size={17} />, validFavoriteCount || undefined)}
            {navBtn('my_scripts', 'My scripts', <User size={17} />, pineScripts.length || undefined)}

            <div
              className="px-3 pb-1.5 pt-4 text-[10.5px] font-semibold tracking-wider"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              BUILT-IN
            </div>
            {navBtn('technicals', 'Technicals', <BarChart2 size={17} />)}

            <div
              className="px-3 pb-1.5 pt-4 text-[10.5px] font-semibold tracking-wider"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              COMMUNITY
            </div>
            {navBtn('editors_picks', "Editors' picks", <Bookmark size={17} />)}
            {navBtn('top', 'Top', <TrendingUp size={17} />)}
            {navBtn('trending', 'Trending', <Flame size={17} />)}
          </aside>

          {/* Right Content Panel */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Pill tabs (Technicals) or My Scripts Action Header */}
            {!query.trim() && section === 'technicals' && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 px-5 pb-2 pt-3.5">
                {PILL_TABS.map((pt) => {
                  const active = tab === pt.id;
                  return (
                    <button
                      type="button"
                      key={pt.id}
                      onClick={() => setTab(pt.id)}
                      className="rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--tv-text-bright)' : 'var(--tv-bg-hover)',
                        color: active ? 'var(--tv-bg-canvas)' : 'var(--tv-text-primary)',
                      }}
                    >
                      {pt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {!query.trim() && section === 'my_scripts' && (
              <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-3.5">
                <span className="text-[12.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Write custom Pine Script v5 indicators &amp; strategies
                </span>
                <button
                  type="button"
                  onClick={handleNewScript}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--tv-accent)' }}
                  data-testid="new-pine-script-btn"
                >
                  <Plus size={14} />
                  New Pine Script
                </button>
              </div>
            )}

            {/* Column Headers */}
            <div
              className="flex shrink-0 items-center justify-between px-5 py-2 text-[10.5px] font-semibold uppercase tracking-wider"
              style={{
                color: 'var(--tv-text-muted)',
                borderBottom: '1px solid var(--tv-border)',
              }}
            >
              <span className="pl-7">
                {query.trim() ? `Search results (${rows.length})` : 'Script Name'}
              </span>
              {showAuthorCol && !query.trim() && (
                <div className="flex items-center gap-6 pr-2">
                  <span>Author</span>
                  <span className="w-[46px] text-right">Boosts</span>
                </div>
              )}
            </div>

            {/* Scrollable Rows */}
            <div className="min-h-0 flex-1 overflow-y-auto py-1">
              {rows.length === 0 ? (
                <div
                  className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-[13px]"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  <span>
                    {query.trim()
                      ? `No indicators found matching "${query.trim()}"`
                      : section === 'favorites'
                      ? 'Star any indicator to keep it in your Favorites.'
                      : section === 'my_scripts'
                      ? 'No saved Pine scripts yet. Click "New Pine Script" to write your first script.'
                      : 'No scripts in this section.'}
                  </span>
                </div>
              ) : (
                rows.map((row) => {
                  const isFav = favoriteIndicators.includes(row.favKey);
                  return (
                    <div
                      key={row.favKey}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleAddRow(row)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleAddRow(row);
                        }
                      }}
                      title={row.description}
                      className="group flex h-[38px] cursor-pointer items-center justify-between gap-3 px-4 transition-colors hover:bg-[var(--tv-bg-hover)]"
                      data-testid={
                        row.kind === 'builtin'
                          ? `add-indicator-${row.item.type}`
                          : `add-script-${row.favKey}`
                      }
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {/* Star toggle */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavoriteIndicator(row.favKey);
                          }}
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded transition-opacity ${
                            isFav ? 'opacity-100' : 'opacity-0 group-hover:opacity-80 hover:!opacity-100'
                          }`}
                          title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                        >
                          <Star
                            size={14}
                            fill={isFav ? '#F5B041' : 'none'}
                            style={{ color: isFav ? '#F5B041' : 'var(--tv-text-secondary)' }}
                          />
                        </button>

                        <span
                          className="truncate text-[13.5px]"
                          style={{ color: 'var(--tv-text-bright)' }}
                        >
                          {row.name}
                        </span>

                        {row.badge === 'NEW' && (
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide"
                            style={{
                              backgroundColor: 'rgba(255, 152, 0, 0.16)',
                              color: '#FFA726',
                            }}
                          >
                            NEW
                          </span>
                        )}
                        {row.badge === 'UPDATED' && (
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide"
                            style={{
                              backgroundColor: 'rgba(8, 153, 129, 0.18)',
                              color: '#26A69A',
                            }}
                          >
                            UPDATED
                          </span>
                        )}
                        {row.kind === 'pine' && (
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide"
                            style={{
                              backgroundColor: 'var(--tv-bg-active)',
                              color: 'var(--tv-accent)',
                            }}
                          >
                            PINE
                          </span>
                        )}
                        {row.activeCount > 0 && (
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: 'var(--tv-bg-active)',
                              color: 'var(--tv-accent)',
                            }}
                          >
                            ×{row.activeCount}
                          </span>
                        )}
                      </div>

                      {/* Right side metadata & actions */}
                      <div className="flex shrink-0 items-center gap-2">
                        {(row.kind === 'community' || row.kind === 'pine') && (
                          <button
                            type="button"
                            onClick={(e) => handleOpenCode(e, row)}
                            className="hidden h-6 items-center gap-1 rounded px-1.5 text-[11px] font-medium hover:bg-[var(--tv-bg-elevated)] group-hover:inline-flex"
                            style={{ color: 'var(--tv-text-secondary)' }}
                            title="Open source code in Pine Editor"
                          >
                            <Code2 size={14} />
                          </button>
                        )}
                        {row.kind === 'pine' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deletePineScript(row.script.id);
                            }}
                            className="hidden h-6 w-6 items-center justify-center rounded hover:bg-[var(--tv-down-bg)] group-hover:inline-flex"
                            style={{ color: 'var(--tv-down)' }}
                            title="Delete script"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                        {row.kind === 'community' && showAuthorCol && !query.trim() ? (
                          <div className="flex items-center gap-6 pr-2 text-[12px]">
                            <span style={{ color: 'var(--tv-accent)' }}>{row.author}</span>
                            <span
                              className="w-[46px] text-right tabular-nums"
                              style={{ color: 'var(--tv-text-secondary)' }}
                            >
                              {row.likes}
                            </span>
                          </div>
                        ) : (
                          <span
                            className="hidden text-[11px] font-medium group-hover:inline"
                            style={{ color: 'var(--tv-accent)' }}
                          >
                            + Add
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const IndicatorsModal: React.FC = () => {
  const open = useTradeStore((s) => s.indicatorsModalOpen);
  if (!open) return null;
  return <IndicatorsModalInner />;
};
