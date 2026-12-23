import React, { useMemo, useState } from 'react';
import { Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getWatchlistSymbols, useTradeStore } from '../../store/useTradeStore';
import { StarIcon } from '../icons/TvIcons';

export const WatchlistManagerModal: React.FC = () => {
  const {
    open,
    setOpen,
    watchlists,
    activeWatchlistId,
    selectWatchlist,
    createWatchlist,
    renameWatchlist,
    duplicateWatchlist,
    deleteWatchlist,
    toggleStarWatchlist,
  } = useTradeStore(
    useShallow((s) => ({
      open: s.watchlistManagerOpen,
      setOpen: s.setWatchlistManagerOpen,
      watchlists: s.watchlists,
      activeWatchlistId: s.activeWatchlistId,
      selectWatchlist: s.selectWatchlist,
      createWatchlist: s.createWatchlist,
      renameWatchlist: s.renameWatchlist,
      duplicateWatchlist: s.duplicateWatchlist,
      deleteWatchlist: s.deleteWatchlist,
      toggleStarWatchlist: s.toggleStarWatchlist,
    }))
  );

  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVal, setEditingVal] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...watchlists]
      .filter((w) => !q || w.name.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.starred !== b.starred) return a.starred ? -1 : 1;
        return b.lastUsedAt - a.lastUsedAt;
      });
  }, [watchlists, query]);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    createWatchlist(clean, []);
    setNewName('');
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh]"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setOpen(false)}
    >
      <div
        className="tv-modal-enter flex max-h-[70vh] w-[92vw] max-w-[500px] flex-col overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="watchlist-manager-modal"
      >
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Open list
          </span>
          <button className="tv-btn h-7 w-7" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>

        {/* Search */}
        <div
          className="flex items-center gap-2 px-4 py-2.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <Search size={16} style={{ color: 'var(--tv-text-secondary)' }} />
          <input
            autoFocus
            type="text"
            placeholder="Search watchlists..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-[13.5px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
          />
        </div>

        {/* List */}
        <div className="min-h-[180px] flex-1 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div
              className="py-10 text-center text-[13px]"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              No matching watchlists found.
            </div>
          ) : (
            filtered.map((wl) => {
              const isCur = wl.id === activeWatchlistId;
              const symCount = getWatchlistSymbols(wl).length;
              const isEditing = editingId === wl.id;
              return (
                <div
                  key={wl.id}
                  className="group flex cursor-pointer items-center gap-2.5 px-4 py-2.5 text-[13px] transition-colors hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    backgroundColor: isCur ? 'var(--tv-bg-active)' : undefined,
                  }}
                  onClick={() => {
                    if (isEditing) return;
                    selectWatchlist(wl.id);
                    setOpen(false);
                  }}
                >
                  <button
                    type="button"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[var(--tv-bg-panel)]"
                    style={{
                      color: wl.starred ? '#F2B705' : 'var(--tv-text-muted)',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleStarWatchlist(wl.id);
                    }}
                    title={wl.starred ? 'Unstar' : 'Star'}
                  >
                    <StarIcon size={15} filled={wl.starred} />
                  </button>

                  {isEditing ? (
                    <input
                      autoFocus
                      type="text"
                      value={editingVal}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingVal(e.target.value)}
                      onBlur={() => {
                        renameWatchlist(wl.id, editingVal);
                        setEditingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          renameWatchlist(wl.id, editingVal);
                          setEditingId(null);
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      className="h-[26px] flex-1 rounded px-2 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-accent)',
                      }}
                    />
                  ) : (
                    <span
                      className="flex-1 truncate font-medium"
                      style={{
                        color: isCur ? 'var(--tv-accent)' : 'var(--tv-text-bright)',
                      }}
                    >
                      {wl.name}
                    </span>
                  )}

                  <span
                    className="shrink-0 text-[11.5px] tabular-nums"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    {symCount} symbol{symCount === 1 ? '' : 's'}
                  </span>

                  <div className="flex items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      className="tv-btn h-6 w-6"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(wl.id);
                        setEditingVal(wl.name);
                      }}
                      title="Rename"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="tv-btn h-6 w-6"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateWatchlist(wl.id, `${wl.name} Copy`);
                      }}
                      title="Duplicate"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      className="tv-btn h-6 w-6 disabled:opacity-30"
                      style={{ color: 'var(--tv-down)' }}
                      disabled={watchlists.length <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteWatchlist(wl.id);
                      }}
                      title="Delete"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Quick create new list */}
        <form
          onSubmit={handleCreate}
          className="flex items-center gap-2 px-4 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <input
            type="text"
            placeholder="New watchlist name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="h-[32px] flex-1 rounded px-2.5 text-[13px] outline-none"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
          />
          <button
            type="submit"
            className="inline-flex h-[32px] items-center gap-1 rounded px-3 text-[12.5px] font-semibold text-white hover:opacity-90"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            <Plus size={14} />
            Create
          </button>
        </form>
      </div>
    </div>
  );
};
