import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileJson,
  FolderOpen,
  Info,
  Link2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { INTERVAL_TV_SUBTITLE_LABELS } from '../../constants/defaults';
import { useTradeStore } from '../../store/useTradeStore';
import type { LayoutMode, SavedChartLayout } from '../../types/trading';
import { getSymbolCandles } from '../../utils/activeCandlesRegistry';
import {
  encodeLayoutToHash,
  exportCandlesCsv,
  exportLayoutJsonFile,
} from '../../utils/layoutShare';
import {
  Layout1Icon,
  Layout2HIcon,
  Layout2VIcon,
  Layout2x2Icon,
  StarIcon,
  TvChevronDownIcon,
  TvChevronUpIcon,
} from '../icons/TvIcons';

function getLayoutIcon(layout: LayoutMode) {
  switch (layout) {
    case '1':
      return <Layout1Icon size={24} />;
    case '2v':
      return <Layout2VIcon size={24} />;
    case '2h':
      return <Layout2HIcon size={24} />;
    case '2x2':
      return <Layout2x2Icon size={24} />;
  }
}

function getLayoutBadgeChar(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  return trimmed.charAt(0).toUpperCase();
}

function getLayoutSubtitle(entry: SavedChartLayout): string {
  const primary = entry.panes.find((p) => p.id === entry.activePaneId) ?? entry.panes[0];
  if (!primary) return '';
  return `${primary.symbol}, ${INTERVAL_TV_SUBTITLE_LABELS[primary.interval]}`;
}

type PromptMode = 'create' | 'rename' | 'copy' | null;

interface LayoutControlsProps {
  isGridOpen: boolean;
  isLayoutsOpen: boolean;
  onToggleGrid: () => void;
  onToggleLayouts: () => void;
  onCloseMenus: () => void;
}

export const LayoutControls: React.FC<LayoutControlsProps> = ({
  isGridOpen,
  isLayoutsOpen,
  onToggleGrid,
  onToggleLayouts,
  onCloseMenus,
}) => {
  const {
    theme,
    layout,
    setLayout,
    syncCrosshair,
    setSyncCrosshair,
    activePaneId,
    panes,
    drawings,
    savedLayouts,
    activeLayoutId,
    layoutAutosave,
    layoutHasUnsavedChanges,
    setLayoutAutosave,
    saveCurrentLayout,
    selectSavedLayout,
    createSavedLayout,
    duplicateSavedLayout,
    renameSavedLayout,
    toggleStarSavedLayout,
    toggleShareSavedLayout,
    setLayoutManagerOpen,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      layout: s.layout,
      setLayout: s.setLayout,
      syncCrosshair: s.syncCrosshair,
      setSyncCrosshair: s.setSyncCrosshair,
      activePaneId: s.activePaneId,
      panes: s.panes,
      drawings: s.drawings,
      savedLayouts: s.savedLayouts,
      activeLayoutId: s.activeLayoutId,
      layoutAutosave: s.layoutAutosave,
      layoutHasUnsavedChanges: s.layoutHasUnsavedChanges,
      setLayoutAutosave: s.setLayoutAutosave,
      saveCurrentLayout: s.saveCurrentLayout,
      selectSavedLayout: s.selectSavedLayout,
      createSavedLayout: s.createSavedLayout,
      duplicateSavedLayout: s.duplicateSavedLayout,
      renameSavedLayout: s.renameSavedLayout,
      toggleStarSavedLayout: s.toggleStarSavedLayout,
      toggleShareSavedLayout: s.toggleShareSavedLayout,
      setLayoutManagerOpen: s.setLayoutManagerOpen,
      pushNotification: s.pushNotification,
    }))
  );

  const [promptMode, setPromptMode] = useState<PromptMode>(null);
  const [promptName, setPromptName] = useState('');
  const [copyCurrentOnCreate, setCopyCurrentOnCreate] = useState(false);

  const activeLayout = savedLayouts.find((l) => l.id === activeLayoutId) ?? savedLayouts[0];
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const favoriteLayouts = useMemo(
    () => savedLayouts.filter((l) => l.starred),
    [savedLayouts]
  );

  const recentLayouts = useMemo(
    () => [...savedLayouts].sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 6),
    [savedLayouts]
  );

  const liveActiveSnapshot: SavedChartLayout = useMemo(
    () => ({
      ...activeLayout,
      layout,
      syncCrosshair,
      activePaneId,
      panes,
      drawings,
    }),
    [activeLayout, layout, syncCrosshair, activePaneId, panes, drawings]
  );

  const isDark = theme === 'dark';

  const openPrompt = (mode: Exclude<PromptMode, null>) => {
    onCloseMenus();
    setPromptMode(mode);
    if (mode === 'create') {
      setPromptName('');
      setCopyCurrentOnCreate(false);
    } else if (mode === 'rename') {
      setPromptName(activeLayout.name);
    } else {
      setPromptName(`${activeLayout.name} Copy`);
    }
  };

  const submitPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promptName.trim();
    if (!clean) return;
    if (promptMode === 'create') {
      createSavedLayout(clean, { copyCurrent: copyCurrentOnCreate });
      pushNotification('Layout created', `Switched to "${clean}"`, 'info');
    } else if (promptMode === 'rename') {
      renameSavedLayout(activeLayout.id, clean);
      pushNotification('Layout renamed', `Renamed to "${clean}"`, 'info');
    } else if (promptMode === 'copy') {
      duplicateSavedLayout(activeLayout.id, clean);
      pushNotification('Layout copied', `Created "${clean}"`, 'info');
    }
    setPromptMode(null);
    setPromptName('');
  };

  const handleCopyShareLink = async () => {
    const hash = encodeLayoutToHash(liveActiveSnapshot);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      pushNotification('Share link copied', `"${activeLayout.name}" link copied to clipboard`, 'info');
    } catch {
      pushNotification('Copy failed', 'Unable to access clipboard — try Export JSON', 'alert');
    }
  };

  const handleExportJson = () => {
    exportLayoutJsonFile(liveActiveSnapshot);
    pushNotification('Layout exported', `${activeLayout.name}.layout.json downloaded`, 'info');
    onCloseMenus();
  };

  const handleDownloadCsv = () => {
    const entry = getSymbolCandles(activePane.symbol, activePane.interval);
    if (!entry || entry.candles.length === 0) {
      pushNotification(
        'No chart data yet',
        `Wait for ${activePane.symbol} (${activePane.interval}) candles to finish loading`,
        'alert'
      );
      return;
    }
    exportCandlesCsv(activePane.symbol, entry.interval, entry.candles);
    pushNotification(
      'Chart data downloaded',
      `${entry.candles.length} candles saved as ${activePane.symbol}_${entry.interval}.csv`,
      'info'
    );
    onCloseMenus();
  };

  const toggleSwitch = (checked: boolean, onToggle: () => void, label: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="relative inline-flex h-[20px] w-[36px] shrink-0 cursor-pointer items-center rounded-full border-none p-[2px] transition-colors duration-150"
      style={{
        backgroundColor: checked
          ? isDark
            ? '#f0f3fa'
            : '#131722'
          : isDark
          ? '#434651'
          : '#d1d4dc',
      }}
    >
      <span
        className="inline-block h-[16px] w-[16px] rounded-full transition-transform duration-150"
        style={{
          backgroundColor: checked
            ? isDark
              ? '#1e222d'
              : '#ffffff'
            : isDark
            ? '#787b86'
            : '#ffffff',
          transform: checked ? 'translateX(16px)' : 'translateX(0)',
        }}
      />
    </button>
  );

  return (
    <>
      <div className="flex min-w-0 items-center gap-0.5">
        {/* Multi-chart grid layout picker */}
        <div className="relative">
          <button
            className={`tv-btn h-[34px] w-[34px] px-1 ${isGridOpen ? 'tv-btn-active' : ''}`}
            onClick={onToggleGrid}
            title="Select layout grid"
            data-testid="topbar-layout-btn"
          >
            {getLayoutIcon(layout)}
          </button>
          {isGridOpen && (
            <div
              className="tv-modal-enter absolute right-0 top-[38px] z-50 w-[196px] rounded-[6px] p-2"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              <div
                className="mb-1.5 px-1 text-[11px] font-normal uppercase tracking-wider"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                LAYOUT
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['1', '2v', '2h', '2x2'] as LayoutMode[]).map((mode) => (
                  <button
                    key={mode}
                    className={`tv-btn h-[34px] flex-col ${layout === mode ? 'tv-btn-active' : ''}`}
                    style={{
                      border: `1px solid ${layout === mode ? 'var(--tv-accent)' : 'var(--tv-border)'}`,
                    }}
                    onClick={() => {
                      setLayout(mode);
                      onCloseMenus();
                    }}
                    title={`Layout ${mode}`}
                    data-testid={`layout-option-${mode}`}
                  >
                    {getLayoutIcon(mode)}
                  </button>
                ))}
              </div>
              <div className="my-2 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <label className="flex cursor-pointer items-center justify-between px-1 py-1 text-[12px]">
                <span>Sync crosshair</span>
                <input
                  type="checkbox"
                  checked={syncCrosshair}
                  onChange={(e) => setSyncCrosshair(e.target.checked)}
                  className="accent-[#2962FF]"
                />
              </label>
            </div>
          )}
        </div>

        {/* Active layout name + chevron dropdown */}
        <div className="relative flex items-center">
          <button
            className="tv-btn h-[34px] max-w-[106px] gap-1 px-2 text-[14px] font-normal leading-[18px]"
            onClick={() => {
              if (!layoutAutosave && layoutHasUnsavedChanges) {
                saveCurrentLayout();
              } else {
                onToggleLayouts();
              }
            }}
            title={
              !layoutAutosave && layoutHasUnsavedChanges
                ? `Unsaved changes — click to save "${activeLayout.name}" (Ctrl+S)`
                : `Layout: ${activeLayout.name}`
            }
            data-testid="topbar-layout-name-btn"
          >
            <span className="truncate" style={{ color: 'var(--tv-text-bright)' }}>
              {activeLayout.name}
            </span>
            {!layoutAutosave && layoutHasUnsavedChanges && (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--tv-accent)' }}
              />
            )}
          </button>

          <button
            className={`tv-btn h-[34px] w-[22px] rounded-[6px] px-0 ${isLayoutsOpen ? 'tv-tool-active' : ''}`}
            onClick={onToggleLayouts}
            title="Manage layouts"
            aria-label="Manage layouts"
            data-testid="topbar-layouts-menu-btn"
          >
            {isLayoutsOpen ? <TvChevronUpIcon size={14} /> : <TvChevronDownIcon size={14} />}
          </button>

          {/* TradingView-style Layout Dropdown Menu */}
          {isLayoutsOpen && (
            <div
              className="tv-modal-enter absolute right-0 top-[38px] z-50 w-[274px] rounded-[6px] py-1.5 text-[14px]"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border)',
                boxShadow: 'var(--tv-shadow)',
              }}
              data-testid="layout-dropdown-menu"
            >
              {/* Save layout */}
              <button
                type="button"
                disabled={!layoutHasUnsavedChanges}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)] disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent"
                onClick={() => {
                  saveCurrentLayout();
                  onCloseMenus();
                }}
                data-testid="layout-save-btn"
              >
                <span className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                  Save layout
                </span>
                <span className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Ctrl + S
                </span>
              </button>

              {/* Autosave toggle */}
              <div className="flex items-center justify-between px-3.5 py-2">
                <span style={{ color: 'var(--tv-text-bright)' }}>Autosave</span>
                {toggleSwitch(
                  layoutAutosave,
                  () => setLayoutAutosave(!layoutAutosave),
                  'Autosave layout'
                )}
              </div>

              {/* Share layout toggle */}
              <div className="px-3.5 py-2">
                <div className="flex items-center justify-between">
                  <span
                    className="flex items-center gap-1.5"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    Share layout
                    <span
                      title="Enable to copy a shareable link (#layout=...) or export this layout as JSON"
                      className="inline-flex cursor-help items-center"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      <Info size={14} />
                    </span>
                  </span>
                  {toggleSwitch(
                    activeLayout.shared,
                    () => {
                      const next = toggleShareSavedLayout(activeLayout.id);
                      pushNotification(
                        next ? 'Sharing enabled' : 'Sharing disabled',
                        next
                          ? `"${activeLayout.name}" can now be shared via link or JSON`
                          : `"${activeLayout.name}" is now private`,
                        'info'
                      );
                    },
                    'Share layout'
                  )}
                </div>
                {activeLayout.shared && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      className="inline-flex h-[26px] flex-1 items-center justify-center gap-1 rounded px-2 text-[11.5px] font-medium transition-colors hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--tv-bg-active)',
                        color: 'var(--tv-accent)',
                      }}
                      onClick={handleCopyShareLink}
                    >
                      <Link2 size={12} />
                      Copy link
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-[26px] flex-1 items-center justify-center gap-1 rounded px-2 text-[11.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
                      style={{
                        color: 'var(--tv-text-primary)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                      onClick={handleExportJson}
                    >
                      <FileJson size={12} />
                      Export JSON
                    </button>
                  </div>
                )}
              </div>

              {/* Make a copy / Rename / Download chart data */}
              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-bright)' }}
                onClick={() => openPrompt('copy')}
              >
                <Copy size={16} strokeWidth={1.7} />
                <span>Make a copy...</span>
              </button>

              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-bright)' }}
                onClick={() => openPrompt('rename')}
              >
                <Pencil size={16} strokeWidth={1.7} />
                <span>Rename...</span>
              </button>

              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-bright)' }}
                onClick={handleDownloadCsv}
              >
                <Download size={16} strokeWidth={1.7} />
                <span>Download chart data...</span>
              </button>

              <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

              {/* Create new layout */}
              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-bright)' }}
                onClick={() => openPrompt('create')}
                data-testid="layout-create-btn"
              >
                <Plus size={17} strokeWidth={1.8} />
                <span>Create new layout...</span>
              </button>

              <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

              {/* Recently used */}
              <div
                className="px-3.5 pb-1 pt-1 text-[10.5px] font-semibold tracking-wider"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                RECENTLY USED
              </div>
              <div className="px-1.5">
                {recentLayouts.map((entry) => {
                  const isActive = entry.id === activeLayout.id;
                  const subtitle = getLayoutSubtitle(entry);
                  return (
                    <div
                      key={entry.id}
                      className={`group flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                        isActive ? '' : 'hover:bg-[var(--tv-bg-hover)]'
                      }`}
                      style={
                        isActive
                          ? {
                              backgroundColor: isDark ? '#f0f3fa' : '#131722',
                              color: isDark ? '#131722' : '#ffffff',
                            }
                          : undefined
                      }
                      onClick={() => {
                        selectSavedLayout(entry.id);
                        onCloseMenus();
                      }}
                      data-testid={`layout-recent-item-${entry.id}`}
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <div
                          className="truncate text-[13px] font-medium leading-tight"
                          style={{
                            color: isActive
                              ? isDark
                                ? '#131722'
                                : '#ffffff'
                              : 'var(--tv-text-bright)',
                          }}
                        >
                          {entry.name}
                        </div>
                        <div
                          className="mt-0.5 truncate text-[11.5px] leading-tight"
                          style={{
                            color: isActive
                              ? isDark
                                ? '#434651'
                                : '#b2b5be'
                              : 'var(--tv-text-secondary)',
                          }}
                        >
                          {subtitle}
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded transition-opacity ${
                          entry.starred ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                        }`}
                        style={{
                          color: isActive
                            ? isDark
                              ? '#131722'
                              : '#ffffff'
                            : entry.starred
                            ? isDark
                              ? '#f0f3fa'
                              : '#131722'
                            : 'var(--tv-text-secondary)',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStarSavedLayout(entry.id);
                        }}
                        title={entry.starred ? 'Remove from quick bar' : 'Pin to quick bar'}
                      >
                        <StarIcon size={16} filled={entry.starred} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

              {/* Open layout... */}
              <button
                type="button"
                className="flex w-full items-center justify-between px-3.5 py-2 text-left transition-colors hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-text-bright)' }}
                onClick={() => {
                  onCloseMenus();
                  setLayoutManagerOpen(true);
                }}
                data-testid="layout-open-manager-btn"
              >
                <span className="flex items-center gap-2.5">
                  <FolderOpen size={16} strokeWidth={1.7} />
                  <span>Open layout...</span>
                </span>
                <span className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Dot
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Favorite layout quick-switch circular badges */}
        {favoriteLayouts.length > 0 && (
          <div className="ml-0.5 hidden max-w-[260px] items-center gap-1 overflow-x-auto md:flex">
            {favoriteLayouts.map((entry) => {
              const isActive = entry.id === activeLayout.id;
              const char = getLayoutBadgeChar(entry.name);
              const subtitle = getLayoutSubtitle(entry);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => selectSavedLayout(entry.id)}
                  title={`${entry.name} — ${subtitle}`}
                  className="flex h-[24px] w-[24px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[11px] font-semibold transition-colors"
                  style={{
                    backgroundColor: isActive
                      ? isDark
                        ? '#f2f2f2'
                        : '#131722'
                      : 'transparent',
                    color: isActive
                      ? isDark
                        ? '#000000'
                        : '#ffffff'
                      : 'var(--tv-text-primary)',
                    border: `1px solid ${
                      isActive
                        ? isDark
                          ? '#f2f2f2'
                          : '#131722'
                        : isDark
                        ? '#464646'
                        : '#b2b5be'
                    }`,
                  }}
                  data-testid={`layout-badge-${entry.id}`}
                >
                  {char}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Rename / Copy Layout Prompt Modal */}
      {promptMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
          onMouseDown={() => setPromptMode(null)}
        >
          <form
            onSubmit={submitPrompt}
            onMouseDown={(e) => e.stopPropagation()}
            className="tv-modal-enter w-[92vw] max-w-[380px] rounded-lg p-4"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
            data-testid="layout-prompt-modal"
          >
            <div
              className="mb-3 text-[15px] font-semibold"
              style={{ color: 'var(--tv-text-bright)' }}
            >
              {promptMode === 'create'
                ? 'Create new layout'
                : promptMode === 'rename'
                ? 'Rename layout'
                : 'Make a copy'}
            </div>
            <label
              className="mb-1.5 block text-[12px]"
              style={{ color: 'var(--tv-text-secondary)' }}
            >
              Layout name
            </label>
            <input
              autoFocus
              type="text"
              placeholder="e.g. h4, Scalping, Swing D1..."
              value={promptName}
              onChange={(e) => setPromptName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setPromptMode(null);
              }}
              className="h-[34px] w-full rounded px-2.5 text-[13.5px] outline-none"
              style={{
                backgroundColor: 'var(--tv-bg-panel)',
                color: 'var(--tv-text-bright)',
                border: '1px solid var(--tv-border-strong)',
              }}
            />

            {promptMode === 'create' && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-[12.5px]">
                <input
                  type="checkbox"
                  checked={copyCurrentOnCreate}
                  onChange={(e) => setCopyCurrentOnCreate(e.target.checked)}
                  className="accent-[#2962FF]"
                />
                <span style={{ color: 'var(--tv-text-primary)' }}>
                  Copy current chart settings &amp; indicators
                </span>
              </label>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPromptMode(null)}
                className="h-[32px] rounded px-3 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                style={{
                  color: 'var(--tv-text-primary)',
                  border: '1px solid var(--tv-border-strong)',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!promptName.trim()}
                className="h-[32px] rounded px-3.5 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-45"
                style={{ backgroundColor: 'var(--tv-accent)' }}
              >
                {promptMode === 'create' ? 'Create' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
