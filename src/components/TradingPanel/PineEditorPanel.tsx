import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  FolderOpen,
  Play,
  Save,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_BLANK_INDICATOR_CODE,
  DEFAULT_BLANK_STRATEGY_CODE,
  PINE_TEMPLATES,
} from '../../constants/pineTemplates';
import { useTradeStore } from '../../store/useTradeStore';
import type { Candle, Interval } from '../../types/trading';
import { getSymbolCandles } from '../../utils/activeCandlesRegistry';
import {
  extractRequestedTimeframes,
  parsePineHeader,
} from '../../utils/pineEngine';
import { runPineScriptsInWorker } from '../../utils/pineWorkerClient';

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const PINE_KEYWORDS = new Set([
  'indicator',
  'study',
  'strategy',
  'var',
  'varip',
  'if',
  'else',
  'switch',
  'for',
  'while',
  'import',
  'as',
  'and',
  'or',
  'not',
  'true',
  'false',
  'na',
  'int',
  'float',
  'bool',
  'string',
  'color',
  'series',
  'table',
  'line',
  'label',
  'box',
]);

const PINE_BUILTINS = new Set([
  'open',
  'high',
  'low',
  'close',
  'volume',
  'time',
  'bar_index',
  'hl2',
  'hlc3',
  'ohlc4',
  'hlcc4',
  'plot',
  'hline',
  'plotshape',
  'plotchar',
  'fill',
  'bgcolor',
  'barcolor',
  'alertcondition',
  'alert',
  'nz',
]);

function highlightPineLine(line: string, isDark: boolean): string {
  const cComment = isDark ? '#6A737D' : '#8C959F';
  const cDirective = isDark ? '#26A69A' : '#00796B';
  const cString = isDark ? '#7EC699' : '#0A7E3C';
  const cNumber = isDark ? '#F78C6C' : '#D9531E';
  const cKeyword = isDark ? '#C792EA' : '#7B1FA2';
  const cFunc = isDark ? '#82AAFF' : '#1565C0';
  const cBuiltin = isDark ? '#FFCB6B' : '#B26A00';
  const cColor = isDark ? '#4DD0E1' : '#00838F';

  // Full comment line
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//@')) {
    return `<span style="color:${cDirective};font-style:italic">${escapeHtml(line)}</span>`;
  }

  let out = '';
  let i = 0;
  const n = line.length;
  while (i < n) {
    const ch = line[i];
    if (ch === '/' && line[i + 1] === '/') {
      out += `<span style="color:${cComment};font-style:italic">${escapeHtml(line.slice(i))}</span>`;
      break;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      while (j < n && line[j] !== q) {
        if (line[j] === '\\' && j + 1 < n) j += 2;
        else j++;
      }
      if (j < n) j++;
      out += `<span style="color:${cString}">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (ch === '#') {
      let j = i + 1;
      while (j < n && /[0-9a-fA-F]/.test(line[j])) j++;
      if (j > i + 1) {
        out += `<span style="color:${cColor}">${escapeHtml(line.slice(i, j))}</span>`;
        i = j;
        continue;
      }
    }
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < n && /[0-9.]/.test(line[j])) j++;
      out += `<span style="color:${cNumber}">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < n && /[a-zA-Z0-9_.]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (PINE_KEYWORDS.has(word)) {
        out += `<span style="color:${cKeyword};font-weight:500">${escapeHtml(word)}</span>`;
      } else if (
        word.startsWith('ta.') ||
        word.startsWith('math.') ||
        word.startsWith('input.') ||
        word.startsWith('strategy.') ||
        word.startsWith('plot.') ||
        word.startsWith('hline.') ||
        word.startsWith('shape.') ||
        word.startsWith('location.') ||
        word.startsWith('format.') ||
        word.startsWith('display.') ||
        word.startsWith('barstate.') ||
        word.startsWith('position.') ||
        word.startsWith('str.') ||
        word.startsWith('currency.') ||
        word.startsWith('size.') ||
        word.startsWith('table.') ||
        word.startsWith('timeframe.') ||
        word.startsWith('syminfo.') ||
        word.startsWith('request.') ||
        word.startsWith('runtime.') ||
        word.startsWith('array.')
      ) {
        out += `<span style="color:${cFunc}">${escapeHtml(word)}</span>`;
      } else if (word.startsWith('color.')) {
        out += `<span style="color:${cColor}">${escapeHtml(word)}</span>`;
      } else if (PINE_BUILTINS.has(word)) {
        out += `<span style="color:${cBuiltin}">${escapeHtml(word)}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }
    out += escapeHtml(ch);
    i++;
  }
  return out;
}

export const PineEditorPanel: React.FC = () => {
  const {
    theme,
    activePaneId,
    panes,
    pineScripts,
    activePineScriptId,
    pineDraftName,
    pineDraftCode,
    setPineDraft,
    savePineScript,
    deletePineScript,
    addPineIndicatorToChart,
    setBottomPanelTab,
    pushNotification,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      activePaneId: s.activePaneId,
      panes: s.panes,
      pineScripts: s.pineScripts,
      activePineScriptId: s.activePineScriptId,
      pineDraftName: s.pineDraftName,
      pineDraftCode: s.pineDraftCode,
      setPineDraft: s.setPineDraft,
      savePineScript: s.savePineScript,
      deletePineScript: s.deletePineScript,
      addPineIndicatorToChart: s.addPineIndicatorToChart,
      setBottomPanelTab: s.setBottomPanelTab,
      pushNotification: s.pushNotification,
    }))
  );

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const isDark = theme === 'dark';

  const [localCode, setLocalCode] = useState(pineDraftCode);
  const localCodeRef = useRef(localCode);
  localCodeRef.current = localCode;
  const lastPushedCodeRef = useRef(pineDraftCode);
  const draftSyncTimerRef = useRef<number | null>(null);
  const [compiling, setCompiling] = useState(false);

  // Sync store -> local when switching scripts/templates externally
  useEffect(() => {
    if (pineDraftCode !== lastPushedCodeRef.current) {
      lastPushedCodeRef.current = pineDraftCode;
      setLocalCode(pineDraftCode);
    }
  }, [pineDraftCode]);

  const flushDraftCode = () => {
    if (draftSyncTimerRef.current !== null) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }
    const cur = localCodeRef.current;
    if (cur !== lastPushedCodeRef.current) {
      lastPushedCodeRef.current = cur;
      setPineDraft({ code: cur });
    }
  };

  const updateLocalCode = (next: string) => {
    setLocalCode(next);
    localCodeRef.current = next;
    if (draftSyncTimerRef.current !== null) {
      window.clearTimeout(draftSyncTimerRef.current);
    }
    draftSyncTimerRef.current = window.setTimeout(() => {
      draftSyncTimerRef.current = null;
      const cur = localCodeRef.current;
      if (cur !== lastPushedCodeRef.current) {
        lastPushedCodeRef.current = cur;
        setPineDraft({ code: cur });
      }
    }, 250);
  };

  useEffect(() => {
    return () => {
      if (draftSyncTimerRef.current !== null) {
        window.clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = null;
      }
      const cur = localCodeRef.current;
      if (cur !== lastPushedCodeRef.current) {
        lastPushedCodeRef.current = cur;
        useTradeStore.getState().setPineDraft({ code: cur });
      }
    };
  }, []);

  const [menuOpen, setMenuOpen] = useState(false);
  const [lastCompiledIsStrategy, setLastCompiledIsStrategy] = useState(false);
  const [status, setStatus] = useState<{
    kind: 'idle' | 'ok' | 'error';
    message: string;
    errorLine?: number;
  }>({
    kind: 'idle',
    message:
      'Pine Script v5 · indicator(), strategy(), input.*, ta.*, plot(), hline(), plotshape() · Ctrl+Enter to Add to chart',
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const deferredCode = useDeferredValue(localCode);
  const lineCount = useMemo(() => deferredCode.split(/\r?\n/).length, [deferredCode]);

  const highlightedHtml = useMemo(() => {
    return (
      deferredCode
        .split(/\r?\n/)
        .map((ln) => highlightPineLine(ln, isDark))
        .join('\n') + '\n'
    );
  }, [deferredCode, isDark]);

  const isOnActiveChart = useMemo(() => {
    if (!activePineScriptId) return false;
    return activePane.indicators.some(
      (ind) => ind.type === 'PINE' && ind.pineScriptId === activePineScriptId
    );
  }, [activePane.indicators, activePineScriptId]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleSave = () => {
    flushDraftCode();
    const codeToSave = localCodeRef.current;
    const header = parsePineHeader(codeToSave);
    const nameToSave = pineDraftName.trim() || header.title || 'Untitled Script';
    const saved = savePineScript(nameToSave, codeToSave, activePineScriptId);
    lastPushedCodeRef.current = codeToSave;
    setStatus({
      kind: 'ok',
      message: `Saved "${saved.name}" to My scripts.`,
    });
    pushNotification('Pine Script saved', `Saved "${saved.name}" to My scripts`, 'info');
    return saved;
  };

  const handleAddToChart = async () => {
    if (compiling) return;
    flushDraftCode();
    const codeToCompile = localCodeRef.current;
    const candles = getSymbolCandles(activePane.symbol, activePane.interval)?.candles ?? [];
    const reqTfs = extractRequestedTimeframes(codeToCompile);
    const mtfCandles: Record<string, Candle[]> = {};
    for (const tf of reqTfs) {
      const cached = getSymbolCandles(activePane.symbol, tf as Interval)?.candles;
      if (cached && cached.length > 0) mtfCandles[tf] = cached;
    }
    setCompiling(true);
    let result;
    try {
      const out = await runPineScriptsInWorker({
        paneId: '__pine_editor__',
        symbol: activePane.symbol,
        interval: activePane.interval,
        theme: isDark ? 'dark' : 'light',
        lastBarConfirmed: true,
        responseMode: 'full',
        candles,
        mtfCandles: Object.keys(mtfCandles).length > 0 ? mtfCandles : undefined,
        scripts: [{ indicatorId: 'editor-compile', code: codeToCompile, skipStrategyReport: true }],
      });
      result = out?.results.get('editor-compile') ?? null;
    } finally {
      setCompiling(false);
    }
    if (!result) return;
    if (!result.ok) {
      setLastCompiledIsStrategy(false);
      setStatus({
        kind: 'error',
        message: `${result.errorLine ? `Line ${result.errorLine}: ` : ''}${result.error}`,
        errorLine: result.errorLine,
      });
      return;
    }

    const header = parsePineHeader(codeToCompile);
    const scriptName = pineDraftName.trim() || result.title || header.title || 'Pine Script';
    const saved = savePineScript(scriptName, codeToCompile, activePineScriptId);
    lastPushedCodeRef.current = codeToCompile;

    addPineIndicatorToChart(
      {
        scriptId: saved.id,
        name: saved.name,
        code: codeToCompile,
        overlay: result.overlay,
      },
      activePane.id
    );

    const summaryParts: string[] = [];
    if (result.plots.length > 0) summaryParts.push(`${result.plots.length} plot(s)`);
    if (result.hlines.length > 0) summaryParts.push(`${result.hlines.length} hline(s)`);
    if (result.markers.length > 0) summaryParts.push(`${result.markers.length} marker(s)`);
    if (result.bgcolors.length > 0) summaryParts.push(`${result.bgcolors.length} bgcolor(s)`);
    if (result.lines.length > 0) summaryParts.push(`${result.lines.length} line(s)`);
    if (result.labels.length > 0) summaryParts.push(`${result.labels.length} label(s)`);
    if (result.boxes.length > 0) summaryParts.push(`${result.boxes.length} box(es)`);
    const paneNote = result.overlay ? 'Overlay' : 'Sub-pane';

    let msg = `Compiled "${saved.name}" — ${summaryParts.join(', ') || '0 outputs'} · ${paneNote}`;
    if (result.strategySummary) {
      const { trades, wins, netPct } = result.strategySummary;
      const wr = trades > 0 ? ((wins / trades) * 100).toFixed(1) : '0.0';
      msg += ` · ${trades} trades (${wr}% win, ${netPct >= 0 ? '+' : ''}${netPct.toFixed(2)}%)`;
    }

    setLastCompiledIsStrategy(result.isStrategy);
    setStatus({ kind: 'ok', message: msg });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      handleSave();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleAddToChart();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = localCodeRef.current.slice(0, start) + '    ' + localCodeRef.current.slice(end);
      updateLocalCode(next);
      window.requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 4;
      });
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="pine-editor-panel">
      {/* Editor Toolbar */}
      <div
        className="flex h-[36px] shrink-0 items-center justify-between gap-2 px-3"
        style={{
          backgroundColor: 'var(--tv-bg-panel)',
          borderBottom: '1px solid var(--tv-border)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <FileCode2 size={15} style={{ color: 'var(--tv-accent)' }} />
          <input
            type="text"
            value={pineDraftName}
            onChange={(e) => setPineDraft({ name: e.target.value })}
            placeholder="Script name..."
            className="h-[24px] w-[170px] rounded px-2 text-[12px] font-medium outline-none sm:w-[210px]"
            style={{
              backgroundColor: 'var(--tv-bg-canvas)',
              color: 'var(--tv-text-bright)',
              border: '1px solid var(--tv-border-strong)',
            }}
            data-testid="pine-script-name-input"
          />

          {/* Open / Templates Dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="tv-btn h-[26px] gap-1 px-2 text-[12px]"
              style={{ border: '1px solid var(--tv-border-strong)' }}
            >
              <FolderOpen size={13} />
              <span className="hidden sm:inline">Open</span>
              <ChevronDown size={12} />
            </button>

            {menuOpen && (
              <div
                className="tv-modal-enter absolute left-0 top-[30px] z-50 max-h-[300px] w-[260px] overflow-y-auto rounded-md py-1.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border-strong)',
                  boxShadow: 'var(--tv-shadow)',
                }}
              >
                <div
                  className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  New
                </div>
                <button
                  type="button"
                  className="flex w-full items-center px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    setPineDraft({
                      scriptId: null,
                      name: 'My Indicator',
                      code: DEFAULT_BLANK_INDICATOR_CODE,
                    });
                    setMenuOpen(false);
                  }}
                >
                  New blank indicator
                </button>
                <button
                  type="button"
                  className="flex w-full items-center px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    setPineDraft({
                      scriptId: null,
                      name: 'My Strategy',
                      code: DEFAULT_BLANK_STRATEGY_CODE,
                    });
                    setMenuOpen(false);
                  }}
                >
                  New blank strategy
                </button>

                <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
                <div
                  className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--tv-text-muted)' }}
                >
                  Templates
                </div>
                {PINE_TEMPLATES.map((tpl) => (
                  <button
                    type="button"
                    key={tpl.id}
                    className="flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                    onClick={() => {
                      setPineDraft({
                        scriptId: null,
                        name: tpl.name,
                        code: tpl.code,
                      });
                      setStatus({ kind: 'idle', message: `Loaded template "${tpl.name}".` });
                      setMenuOpen(false);
                    }}
                  >
                    <span className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                      {tpl.name}
                    </span>
                    <span className="truncate text-[10.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                      {tpl.description}
                    </span>
                  </button>
                ))}

                {pineScripts.length > 0 && (
                  <>
                    <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
                    <div
                      className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--tv-text-muted)' }}
                    >
                      My scripts ({pineScripts.length})
                    </div>
                    {pineScripts.map((ps) => (
                      <button
                        type="button"
                        key={ps.id}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                        onClick={() => {
                          setPineDraft({
                            scriptId: ps.id,
                            name: ps.name,
                            code: ps.code,
                          });
                          setStatus({ kind: 'idle', message: `Opened "${ps.name}".` });
                          setMenuOpen(false);
                        }}
                      >
                        <span
                          className="truncate"
                          style={{
                            color:
                              ps.id === activePineScriptId
                                ? 'var(--tv-accent)'
                                : 'var(--tv-text-primary)',
                          }}
                        >
                          {ps.name}
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activePineScriptId && (
            <button
              type="button"
              onClick={() => {
                deletePineScript(activePineScriptId);
                setStatus({ kind: 'idle', message: 'Script deleted.' });
              }}
              className="tv-btn h-[26px] w-[26px]"
              style={{ color: 'var(--tv-down)' }}
              title="Delete script"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="tv-btn h-[26px] gap-1 px-2.5 text-[12px] font-medium"
            style={{ border: '1px solid var(--tv-border-strong)' }}
            title="Save script (Ctrl+S)"
            data-testid="pine-save-btn"
          >
            <Save size={13} />
            <span className="hidden sm:inline">Save</span>
          </button>
          <button
            type="button"
            onClick={() => void handleAddToChart()}
            disabled={compiling}
            className="inline-flex h-[26px] items-center gap-1.5 rounded px-3 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--tv-accent)' }}
            title="Compile & Add to chart (Ctrl+Enter)"
            data-testid="pine-add-to-chart-btn"
          >
            <Play size={12} fill="currentColor" />
            <span>{compiling ? 'Compiling...' : isOnActiveChart ? 'Update on chart' : 'Add to chart'}</span>
          </button>
        </div>
      </div>

      {/* Code Editor Canvas */}
      <div
        className="relative flex min-h-0 flex-1 overflow-hidden"
        style={{ backgroundColor: isDark ? '#0F131C' : '#FAFBFC' }}
      >
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          className="w-[42px] shrink-0 overflow-hidden py-2.5 pr-2 text-right font-mono text-[12px] tabular-nums select-none"
          style={{
            lineHeight: '1.55',
            color: 'var(--tv-text-muted)',
            borderRight: '1px solid var(--tv-border)',
            backgroundColor: isDark ? '#111520' : '#F3F5F8',
          }}
        >
          {Array.from({ length: lineCount }, (_, idx) => {
            const ln = idx + 1;
            const isErr = status.kind === 'error' && status.errorLine === ln;
            return (
              <div
                key={ln}
                style={{
                  color: isErr ? '#F23645' : undefined,
                  fontWeight: isErr ? 700 : undefined,
                  backgroundColor: isErr ? 'rgba(242, 54, 69, 0.14)' : undefined,
                }}
              >
                {ln}
              </div>
            );
          })}
        </div>

        {/* Highlighted <pre> + Editable transparent <textarea> */}
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-2.5 font-mono text-[12.5px]"
            style={{
              lineHeight: '1.55',
              tabSize: 4,
              color: isDark ? '#D1D4DC' : '#131722',
            }}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
          <textarea
            ref={textareaRef}
            data-pine-editor="true"
            value={localCode}
            onChange={(e) => updateLocalCode(e.target.value)}
            onBlur={flushDraftCode}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="relative h-full w-full resize-none overflow-auto whitespace-pre border-0 bg-transparent p-2.5 font-mono text-[12.5px] outline-none"
            style={{
              lineHeight: '1.55',
              tabSize: 4,
              color: 'transparent',
              caretColor: isDark ? '#F0F3FA' : '#131722',
              WebkitTextFillColor: 'transparent',
            }}
            data-testid="pine-editor-textarea"
          />
        </div>
      </div>

      {/* Console / Status Footer */}
      <div
        className="flex h-[26px] shrink-0 items-center gap-2 px-3 text-[11.5px]"
        style={{
          backgroundColor: 'var(--tv-bg-panel)',
          borderTop: '1px solid var(--tv-border)',
          color:
            status.kind === 'error'
              ? 'var(--tv-down)'
              : status.kind === 'ok'
              ? 'var(--tv-up)'
              : 'var(--tv-text-secondary)',
        }}
        data-testid="pine-editor-status"
      >
        {status.kind === 'error' && <AlertCircle size={13} className="shrink-0" />}
        {status.kind === 'ok' && <CheckCircle2 size={13} className="shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{status.message}</span>
        {status.kind === 'ok' && lastCompiledIsStrategy && (
          <button
            type="button"
            className="shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--tv-accent)' }}
            onClick={() => setBottomPanelTab('strategy')}
            data-testid="open-strategy-tester-btn"
          >
            Open Strategy Tester →
          </button>
        )}
      </div>
    </div>
  );
};
