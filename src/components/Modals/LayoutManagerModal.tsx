import React, { useMemo, useRef, useState } from 'react';
import { Copy, FileJson, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_TV_SUBTITLE_LABELS } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import type { SavedChartLayout } from '../../types/trading';
import { exportLayoutJsonFile, openLayoutInNewTab } from '../../utils/layoutShare';
import { useIsMobile } from '../../utils/useIsMobile';
import { StarIcon } from '../icons/TvIcons';

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

function getLayoutSubtitle(entry: SavedChartLayout): string {
  const primary = entry.panes.find((p) => p.id === entry.activePaneId) ?? entry.panes[0];
  const symTf = primary
    ? `${primary.symbol}, ${INTERVAL_TV_SUBTITLE_LABELS[primary.interval]}`
    : 'BTCUSDT, 15';
  const gridLabel = entry.layout === '1' ? '1 chart' : entry.layout === '2x2' ? '4 charts' : '2 charts';
  const drwCount = entry.drawings.length;
  const drwLabel = `${drwCount} drawing${drwCount === 1 ? '' : 's'}`;
  return `${symTf} · ${gridLabel} · ${drwLabel} · ${formatRelativeTime(entry.updatedAt)}`;
}

interface LayoutManagerModalProps {
  onLayoutSelected?: () => void;
}

export const LayoutManagerModal: React.FC<LayoutManagerModalProps> = ({ onLayoutSelected }) => {
  const isMobile = useIsMobile();
  const {
    open,
    setOpen,
    savedLayouts,
    activeLayoutId,
    selectSavedLayout,
    touchSavedLayout,
    createSavedLayout,
    renameSavedLayout,
    duplicateSavedLayout,
    deleteSavedLayout,
    toggleStarSavedLayout,
    importSavedLayout,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => ({
      open: s.layoutManagerOpen,
      setOpen: s.setLayoutManagerOpen,
      savedLayouts: s.savedLayouts,
      activeLayoutId: s.activeLayoutId,
      selectSavedLayout: s.selectSavedLayout,
      touchSavedLayout: s.touchSavedLayout,
      createSavedLayout: s.createSavedLayout,
      renameSavedLayout: s.renameSavedLayout,
      duplicateSavedLayout: s.duplicateSavedLayout,
      deleteSavedLayout: s.deleteSavedLayout,
      toggleStarSavedLayout: s.toggleStarSavedLayout,
      importSavedLayout: s.importSavedLayout,
      pushNotification: s.pushNotification,
    }))
  );

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVal, setEditingVal] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...savedLayouts]
      .filter((l) => {
        if (filter === 'favorites' && !l.starred) return false;
        if (!q) return true;
        if (l.name.toLowerCase().includes(q)) return true;
        return l.panes.some((p) => p.symbol.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (a.starred !== b.starred) return a.starred ? -1 : 1;
        return b.lastUsedAt - a.lastUsedAt;
      });
  }, [savedLayouts, query, filter]);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    createSavedLayout(clean);
    pushNotification('Layout created', `Switched to "${clean}"`, 'info');
    setNewName('');
    setOpen(false);
    if (isMobile) onLayoutSelected?.();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '')) as Partial<SavedChartLayout>;
        const importedId = importSavedLayout(parsed);
        if (importedId) {
          pushNotification('Layout imported', `Opened "${parsed.name || 'Imported Layout'}"`, 'info');
          setOpen(false);
          if (isMobile) onLayoutSelected?.();
        } else {
          pushNotification('Import failed', 'Invalid layout JSON format', 'alert');
        }
      } catch {
        pushNotification('Import failed', 'Could not parse JSON file', 'alert');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[9vh]"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setOpen(false)}
    >
      <div
        className="tv-modal-enter flex max-h-[74vh] w-[92vw] max-w-[560px] flex-col overflow-hidden rounded-lg"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="layout-manager-modal"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleImportFile}
        />

        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Open layout
          </span>
          <button className="tv-btn h-7 w-7" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>

        {/* Search + Filter Tabs */}
        <div
          className="flex items-center gap-2 px-4 py-2.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <Search size={16} style={{ color: 'var(--tv-text-secondary)' }} />
          <input
            autoFocus
            type="text"
            placeholder="Search layouts by name or symbol..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-[13.5px] outline-none"
            style={{ color: 'var(--tv-text-bright)' }}
          />
          <div className="flex items-center gap-1">
            {(['all', 'favorites'] as const).map((tab) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`h-[26px] rounded px-2.5 text-[12px] font-medium transition-colors ${
                    active ? 'tv-btn-active' : 'hover:bg-[var(--tv-bg-hover)]'
                  }`}
                  style={{
                    color: active ? 'var(--tv-accent)' : 'var(--tv-text-secondary)',
                  }}
                >
                  {tab === 'all' ? 'All' : 'Favorites'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Layouts list */}
        <div className="min-h-[200px] flex-1 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div
              className="py-10 text-center text-[13px]"
              style={{ color: 'var(--tv-text-muted)' }}
            >
              No matching layouts found.
            </div>
          ) : (
            filtered.map((entry) => {
              const isCur = entry.id === activeLayoutId;
              const isEditing = editingId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="group flex cursor-pointer items-center gap-2.5 px-4 py-2.5 text-[13px] transition-colors hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    backgroundColor: isCur ? 'var(--tv-bg-active)' : undefined,
                  }}
                  onClick={() => {
                    if (isEditing) return;
                    if (isMobile) {
                      selectSavedLayout(entry.id);
                      setOpen(false);
                      onLayoutSelected?.();
                      return;
                    }
                    useTradeStore.getState().flushPaneViewports();
                    touchSavedLayout(entry.id);
                    const opened = openLayoutInNewTab(entry.id);
                    if (!opened) {
                      selectSavedLayout(entry.id);
                      pushNotification(
                        'Popup blocked',
                        `Opened "${entry.name}" in current tab (allow popups to open in a new tab)`,
                        'info'
                      );
                    }
                    setOpen(false);
                  }}
                >
                  <button
                    type="button"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-[var(--tv-bg-panel)]"
                    style={{
                      color: entry.starred ? '#F2B705' : 'var(--tv-text-muted)',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleStarSavedLayout(entry.id);
                    }}
                    title={entry.starred ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    <StarIcon size={15} filled={entry.starred} />
                  </button>

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <input
                        autoFocus
                        type="text"
                        value={editingVal}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setEditingVal(e.target.value)}
                        onBlur={() => {
                          renameSavedLayout(entry.id, editingVal);
                          setEditingId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            renameSavedLayout(entry.id, editingVal);
                            setEditingId(null);
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        className="h-[26px] w-full rounded px-2 text-[13px] outline-none"
                        style={{
                          backgroundColor: 'var(--tv-bg-panel)',
                          color: 'var(--tv-text-bright)',
                          border: '1px solid var(--tv-accent)',
                        }}
                      />
                    ) : (
                      <div
                        className="truncate font-medium"
                        style={{
                          color: isCur ? 'var(--tv-accent)' : 'var(--tv-text-bright)',
                        }}
                      >
                        {entry.name}
                      </div>
                    )}
                    <div
                      className="mt-0.5 truncate text-[11.5px]"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {getLayoutSubtitle(entry)}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      className="tv-btn h-7 w-7"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(entry.id);
                        setEditingVal(entry.name);
                      }}
                      title="Rename"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="tv-btn h-7 w-7"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateSavedLayout(entry.id, `${entry.name} Copy`);
                        pushNotification('Layout copied', `Created "${entry.name} Copy"`, 'info');
                      }}
                      title="Make a copy"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      className="tv-btn h-7 w-7"
                      onClick={(e) => {
                        e.stopPropagation();
                        exportLayoutJsonFile(entry);
                        pushNotification('Layout exported', `${entry.name}.layout.json downloaded`, 'info');
                      }}
                      title="Export JSON"
                    >
                      <FileJson size={13} />
                    </button>
                    <button
                      type="button"
                      className="tv-btn h-7 w-7 disabled:opacity-30"
                      style={{ color: 'var(--tv-down)' }}
                      disabled={savedLayouts.length <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteSavedLayout(entry.id);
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

        {/* Footer: Import JSON + Quick create */}
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap items-center gap-2 px-4 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-[32px] shrink-0 items-center gap-1.5 rounded px-2.5 text-[12px] font-medium hover:bg-[var(--tv-bg-hover)]"
            style={{
              color: 'var(--tv-text-primary)',
              border: '1px solid var(--tv-border-strong)',
            }}
            title="Import layout JSON file"
          >
            <Upload size={13} />
            Import JSON
          </button>
          <input
            type="text"
            placeholder="New layout name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="h-[32px] min-w-[140px] flex-1 rounded px-2.5 text-[13px] outline-none"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded px-3 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-45"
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
