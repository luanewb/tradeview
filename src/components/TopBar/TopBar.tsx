import React, { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Check,
  CloudUpload,
  DownloadCloud,
  KeyRound,
  LogOut,
  Pencil,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import {
  ALL_INTERVAL_GROUPS,
  CHART_STYLES,
  FAVORITE_INTERVALS,
  INTERVAL_FULL_LABELS,
  INTERVAL_LABELS,
} from '../../constants/defaults';
import { APP_VERSION } from '../../constants/version';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import type { ChartStyle } from '../../types/trading';
import { isAdminUser } from '../../utils/adminAuth';
import {
  AlertClockIcon,
  AreaChartIcon,
  BarsIcon,
  CandlesIcon,
  HollowCandlesIcon,
  IndicatorsIcon,
  LineChartIcon,
  TvCameraIcon,
  TvChevronDownIcon,
  TvExitFullscreenIcon,
  TvFullscreenIcon,
  TvLogoIcon,
  TvMoonIcon,
  TvRedoIcon,
  TvSearchIcon,
  TvSunIcon,
  TvUndoIcon,
} from '../icons/TvIcons';
import { LayoutControls } from './LayoutControls';

function getStyleIcon(style: ChartStyle) {
  switch (style) {
    case 'bars':
      return <BarsIcon size={28} />;
    case 'candles':
      return <CandlesIcon size={28} />;
    case 'hollow':
      return <HollowCandlesIcon size={28} />;
    case 'line':
      return <LineChartIcon size={28} />;
    case 'area':
      return <AreaChartIcon size={28} />;
    case 'heikinAshi':
      return <CandlesIcon size={28} />;
  }
}

interface TopBarProps {
  onScreenshot: () => void;
  snapshotBusy?: boolean;
  mobileDrawingsOpen?: boolean;
  onToggleMobileDrawings?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onScreenshot,
  snapshotBusy = false,
  mobileDrawingsOpen = false,
  onToggleMobileDrawings,
}) => {
  const {
    theme,
    toggleTheme,
    activePaneId,
    panes,
    setActiveInterval,
    setActiveChartStyle,
    setSymbolSearchOpen,
    setIndicatorsModalOpen,
    setApiSettingsModalOpen,
    openAlertModal,
    undoDrawing,
    redoDrawing,
    undoCount,
    redoCount,
    showBuySellButtons,
    setShowBuySellButtons,
    resetPaperAccount,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      toggleTheme: s.toggleTheme,
      activePaneId: s.activePaneId,
      panes: s.panes,
      setActiveInterval: s.setActiveInterval,
      setActiveChartStyle: s.setActiveChartStyle,
      setSymbolSearchOpen: s.setSymbolSearchOpen,
      setIndicatorsModalOpen: s.setIndicatorsModalOpen,
      setApiSettingsModalOpen: s.setApiSettingsModalOpen,
      openAlertModal: s.openAlertModal,
      undoDrawing: s.undoDrawing,
      redoDrawing: s.redoDrawing,
      undoCount: s.undoStack.length,
      redoCount: s.redoStack.length,
      showBuySellButtons: s.showBuySellButtons,
      setShowBuySellButtons: s.setShowBuySellButtons,
      resetPaperAccount: s.resetPaperAccount,
    }))
  );

  const {
    user,
    syncStatus,
    lastSyncedAt,
    lastError,
    openAuthModal,
    setChangePasswordModalOpen,
    syncNow,
    pullFromAccount,
    logout,
  } = useAuthStore(
    useShallow((s) => ({
      user: s.user,
      syncStatus: s.syncStatus,
      lastSyncedAt: s.lastSyncedAt,
      lastError: s.lastError,
      openAuthModal: s.openAuthModal,
      setChangePasswordModalOpen: s.setChangePasswordModalOpen,
      syncNow: s.syncNow,
      pullFromAccount: s.pullFromAccount,
      logout: s.logout,
    }))
  );
  const isAdmin = isAdminUser(user);

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const [openMenu, setOpenMenu] = useState<
    'app' | 'tf' | 'style' | 'layout' | 'layouts' | 'account' | null
  >(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  const divider = (
    <div
      className="mx-1 hidden h-[22px] w-px shrink-0 md:block"
      style={{ backgroundColor: 'var(--tv-border-strong)' }}
    />
  );

  const isCustomTf = !FAVORITE_INTERVALS.includes(activePane.interval);

  return (
    <header
      ref={menuRef}
      className="relative z-[45] flex h-[38px] w-full shrink-0 items-center justify-between pr-1"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        borderRadius: '4px',
      }}
    >
      {/* Left group */}
      <div className="flex min-w-0 items-center gap-0">
        {/* App / Profile Menu — 52px wide on desktop to align with left drawing toolbar */}
        <div className="relative flex h-[38px] w-[38px] shrink-0 items-center justify-center md:w-[52px]">
          <button
            className="tv-btn h-[34px] w-[42px] px-1"
            onClick={() => setOpenMenu(openMenu === 'app' ? null : 'app')}
            title="TradeView Menu"
            aria-label="TradeView Menu"
          >
            <TvLogoIcon size={26} />
          </button>
          {openMenu === 'app' && (
            <div
              className="tv-modal-enter absolute left-1 top-[38px] z-50 w-[238px] rounded-[6px] py-1.5 text-[14px]"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              <div
                className="flex items-center justify-between px-3 py-1.5 text-[13px]"
                style={{ color: 'var(--tv-text-secondary)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
                  TradeView Supercharts
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                  style={{ backgroundColor: 'var(--tv-bg-active-blue)', color: 'var(--tv-accent)' }}
                >
                  v{APP_VERSION}
                </span>
              </div>
              <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <button
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  toggleTheme();
                  setOpenMenu(null);
                }}
              >
                <span className="flex items-center gap-2">
                  {theme === 'dark' ? <TvSunIcon size={18} /> : <TvMoonIcon size={18} />}
                  {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                </span>
              </button>
              <button
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                onClick={() => setShowBuySellButtons(!showBuySellButtons)}
              >
                <span>Buy/Sell buttons</span>
                {showBuySellButtons && <Check size={14} style={{ color: 'var(--tv-accent)' }} />}
              </button>
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                onClick={() => {
                  setApiSettingsModalOpen(true);
                  setOpenMenu(null);
                }}
                data-testid="topbar-api-settings-btn"
              >
                {isAdmin ? (
                  <KeyRound size={15} style={{ color: 'var(--tv-text-secondary)' }} />
                ) : (
                  <Send size={15} style={{ color: '#26A5E4' }} />
                )}
                <span>{isAdmin ? 'Data Feed API Key' : 'Telegram Alerts'}</span>
              </button>
              <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--tv-bg-hover)]"
                style={{ color: 'var(--tv-down)' }}
                onClick={() => {
                  resetPaperAccount();
                  setOpenMenu(null);
                }}
              >
                <RotateCcw size={14} />
                Reset Paper Account
              </button>
            </div>
          )}
        </div>

        {/* Symbol Search — TradingView capsule pill */}
        <button
          className="ml-0.5 mr-1 inline-flex h-[28px] min-w-[88px] max-w-[128px] cursor-pointer items-center gap-1.5 rounded-[14px] border-none px-2 text-[13px] font-normal leading-[18px] uppercase tracking-tight transition-colors hover:brightness-110 sm:min-w-[116px] sm:max-w-none sm:px-3 sm:text-[14px]"
          style={{
            backgroundColor: 'var(--tv-bg-pill)',
            color: 'var(--tv-text-bright)',
          }}
          onClick={() => setSymbolSearchOpen(true, 'chart')}
          title="Symbol Search ( / )"
          data-testid="topbar-symbol-btn"
        >
          <TvSearchIcon size={16} className="shrink-0 opacity-85" />
          <span className="truncate">{activePane.symbol}</span>
        </button>

        {divider}

        {/* Timeframe buttons */}
        <div className="flex items-center gap-[2px]">
          <div className="hidden items-center gap-[2px] md:flex">
            {FAVORITE_INTERVALS.map((tf) => {
              const active = activePane.interval === tf;
              return (
                <button
                  key={tf}
                  className={`tv-btn h-[34px] px-[7px] text-[14px] font-normal leading-[18px] ${active ? 'tv-btn-active' : ''}`}
                  onClick={() => setActiveInterval(tf)}
                  title={INTERVAL_FULL_LABELS[tf]}
                >
                  {INTERVAL_LABELS[tf]}
                </button>
              );
            })}
          </div>
          <div className="relative">
            <button
              className={`tv-btn h-[34px] px-1 text-[14px] font-normal leading-[18px] ${
                isCustomTf ? 'tv-btn-active' : 'md:w-[22px]'
              }`}
              onClick={() => setOpenMenu(openMenu === 'tf' ? null : 'tf')}
              title="More intervals"
            >
              <span className={isCustomTf ? 'mr-0.5' : 'mr-0.5 md:hidden'}>
                {INTERVAL_LABELS[activePane.interval]}
              </span>
              <TvChevronDownIcon size={14} />
            </button>
            {openMenu === 'tf' && (
              <div
                className="tv-modal-enter absolute left-0 top-[38px] z-50 w-[188px] rounded-[6px] py-1.5"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border)',
                  boxShadow: 'var(--tv-shadow)',
                }}
              >
                {ALL_INTERVAL_GROUPS.map((group) => (
                  <div key={group.label} className="mb-1 last:mb-0">
                    <div
                      className="px-3 py-1 text-[11px] font-normal uppercase tracking-wider"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      {group.label}
                    </div>
                    {group.items.map((tf) => (
                      <button
                        key={tf}
                        className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[14px] hover:bg-[var(--tv-bg-hover)] ${
                          activePane.interval === tf ? 'font-medium' : 'font-normal'
                        }`}
                        style={{
                          backgroundColor:
                            activePane.interval === tf ? 'var(--tv-bg-active)' : undefined,
                          color:
                            activePane.interval === tf
                              ? 'var(--tv-text-white)'
                              : 'var(--tv-text-primary)',
                        }}
                        onClick={() => {
                          setActiveInterval(tf);
                          setOpenMenu(null);
                        }}
                      >
                        <span>{INTERVAL_FULL_LABELS[tf]}</span>
                        {activePane.interval === tf && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {divider}

        {/* Chart Style */}
        <div className="relative">
          <button
            className={`tv-btn h-[34px] gap-0.5 px-1 ${openMenu === 'style' ? 'tv-btn-active' : ''}`}
            onClick={() => setOpenMenu(openMenu === 'style' ? null : 'style')}
            title="Chart style"
          >
            {getStyleIcon(activePane.style)}
            <TvChevronDownIcon size={12} className="opacity-75" />
          </button>
          {openMenu === 'style' && (
            <div
              className="tv-modal-enter absolute left-0 top-[38px] z-50 w-[190px] rounded-[6px] py-1"
              style={{
                backgroundColor: 'var(--tv-bg-elevated)',
                border: '1px solid var(--tv-border)',
                boxShadow: 'var(--tv-shadow)',
              }}
            >
              {CHART_STYLES.map((cs) => (
                <button
                  key={cs.id}
                  className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[14px] hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    backgroundColor:
                      activePane.style === cs.id ? 'var(--tv-bg-active)' : undefined,
                    color:
                      activePane.style === cs.id
                        ? 'var(--tv-text-white)'
                        : 'var(--tv-text-primary)',
                  }}
                  onClick={() => {
                    setActiveChartStyle(cs.id);
                    setOpenMenu(null);
                  }}
                >
                  {getStyleIcon(cs.id)}
                  <span className="flex-1">{cs.label}</span>
                  {activePane.style === cs.id && <Check size={13} />}
                </button>
              ))}
            </div>
          )}
        </div>

        {divider}

        {/* Indicators */}
        <button
          className="tv-btn h-[34px] gap-1 px-1 text-[14px] font-normal leading-[18px] sm:pl-1 sm:pr-2.5"
          onClick={() => setIndicatorsModalOpen(true)}
          title="Indicators, Metrics & Strategies"
          data-testid="topbar-indicators-btn"
        >
          <IndicatorsIcon size={28} />
          <span className="hidden sm:inline">Indicators</span>
        </button>

        {/* Alert */}
        <button
          className="tv-btn h-[34px] gap-1 px-1 text-[14px] font-normal leading-[18px] md:pl-1 md:pr-2.5"
          onClick={() =>
            openAlertModal(useTradeStore.getState().tickers[activePane.symbol]?.price ?? null, {
              symbol: activePane.symbol,
              interval: activePane.interval,
              sourcePaneId: activePane.id,
            })
          }
          title="Create Alert ( Alt+A )"
          data-testid="topbar-alert-btn"
        >
          <AlertClockIcon size={28} />
          <span className="hidden md:inline">Alert</span>
        </button>

        {/* Mobile Drawing Toolbar toggle */}
        {onToggleMobileDrawings && (
          <button
            type="button"
            className={`tv-btn h-[34px] w-[34px] md:hidden ${mobileDrawingsOpen ? 'tv-btn-active' : ''}`}
            onClick={onToggleMobileDrawings}
            title="Drawing tools"
            aria-label="Toggle drawing tools"
            data-testid="topbar-mobile-drawings-btn"
          >
            <Pencil size={18} />
          </button>
        )}

        {divider}

        {/* Undo / Redo */}
        <button
          className="tv-btn hidden h-[34px] w-[34px] disabled:opacity-35 md:inline-flex"
          disabled={undoCount === 0}
          onClick={undoDrawing}
          title="Undo drawing ( Ctrl+Z )"
        >
          <TvUndoIcon size={24} />
        </button>
        <button
          className="tv-btn hidden h-[34px] w-[34px] disabled:opacity-35 md:inline-flex"
          disabled={redoCount === 0}
          onClick={redoDrawing}
          title="Redo drawing ( Ctrl+Y )"
        >
          <TvRedoIcon size={24} />
        </button>
      </div>

      {/* Right group */}
      <div className="flex shrink-0 items-center gap-[2px]">
        <div className="hidden items-center gap-[2px] sm:flex">
          <LayoutControls
            isGridOpen={openMenu === 'layout'}
            isLayoutsOpen={openMenu === 'layouts'}
            onToggleGrid={() => setOpenMenu(openMenu === 'layout' ? null : 'layout')}
            onToggleLayouts={() => setOpenMenu(openMenu === 'layouts' ? null : 'layouts')}
            onCloseMenus={() => setOpenMenu(null)}
          />
        </div>

        {divider}

        {/* Theme toggle */}
        <button
          className="tv-btn hidden h-[34px] w-[34px] sm:inline-flex"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          data-testid="topbar-theme-btn"
        >
          {theme === 'dark' ? <TvSunIcon size={24} /> : <TvMoonIcon size={24} />}
        </button>

        {/* Fullscreen */}
        <button
          className="tv-btn hidden h-[34px] w-[34px] md:inline-flex"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}
        >
          {isFullscreen ? <TvExitFullscreenIcon size={26} /> : <TvFullscreenIcon size={26} />}
        </button>

        {/* Screenshot */}
        <button
          className={`tv-btn hidden h-[34px] w-[34px] md:inline-flex ${
            snapshotBusy ? 'animate-pulse opacity-60' : ''
          }`}
          onClick={onScreenshot}
          disabled={snapshotBusy}
          title="Take a snapshot & copy link ( Alt+S )"
          data-testid="topbar-screenshot-btn"
        >
          <TvCameraIcon size={26} />
        </button>

        {divider}

        {/* Account / Sync */}
        {!user ? (
          <button
            className="tv-btn h-[30px] gap-1.5 rounded-[14px] px-2.5 text-[13px] font-medium"
            style={{
              backgroundColor: 'var(--tv-bg-pill)',
              color: 'var(--tv-text-bright)',
            }}
            onClick={() => openAuthModal('login')}
            title="Sign in to sync your chart settings across browsers"
            data-testid="topbar-signin-btn"
          >
            <User size={14} />
            <span className="hidden sm:inline">Sign in</span>
          </button>
        ) : (
          <div className="relative">
            <button
              className="relative flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-full text-[12px] font-semibold transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--tv-accent)',
                color: '#ffffff',
              }}
              onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
              title={`${user.displayName} (@${user.username}) • ${
                syncStatus === 'syncing'
                  ? 'Syncing...'
                  : syncStatus === 'error'
                  ? 'Sync error'
                  : 'Synced'
              }`}
              aria-label="Account menu"
              data-testid="topbar-account-btn"
            >
              {(user.displayName || user.username).trim().charAt(0).toUpperCase() || 'U'}
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-[9px] w-[9px] rounded-full ${
                  syncStatus === 'syncing' ? 'animate-pulse' : ''
                }`}
                style={{
                  backgroundColor:
                    syncStatus === 'error'
                      ? '#f23645'
                      : syncStatus === 'syncing'
                      ? '#2962ff'
                      : '#089981',
                  border: '1.5px solid var(--tv-bg-panel)',
                }}
              />
            </button>

            {openMenu === 'account' && (
              <div
                className="tv-modal-enter absolute right-0 top-[36px] z-50 w-[238px] rounded-[6px] py-1.5 text-[13.5px]"
                style={{
                  backgroundColor: 'var(--tv-bg-elevated)',
                  border: '1px solid var(--tv-border)',
                  boxShadow: 'var(--tv-shadow)',
                }}
                data-testid="account-dropdown-menu"
              >
                <div className="px-3.5 py-2">
                  <div
                    className="truncate text-[13.5px] font-semibold"
                    style={{ color: 'var(--tv-text-bright)' }}
                  >
                    {user.displayName}
                  </div>
                  <div
                    className="truncate text-[11.5px]"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    @{user.username}
                  </div>
                  <div
                    className="mt-1.5 flex items-center gap-1.5 text-[11px]"
                    style={{
                      color:
                        syncStatus === 'error'
                          ? 'var(--tv-down)'
                          : 'var(--tv-text-secondary)',
                    }}
                  >
                    <span
                      className={`inline-block h-1.5 w-1.5 rounded-full ${
                        syncStatus === 'syncing' ? 'animate-pulse' : ''
                      }`}
                      style={{
                        backgroundColor:
                          syncStatus === 'error'
                            ? '#f23645'
                            : syncStatus === 'syncing'
                            ? '#2962ff'
                            : '#089981',
                      }}
                    />
                    <span className="truncate">
                      {syncStatus === 'syncing'
                        ? 'Syncing...'
                        : syncStatus === 'error'
                        ? lastError || 'Sync failed'
                        : lastSyncedAt
                        ? `Synced • ${new Date(lastSyncedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : 'Synced'}
                    </span>
                  </div>
                </div>

                <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    void syncNow(false);
                    setOpenMenu(null);
                  }}
                >
                  <CloudUpload size={15} style={{ color: 'var(--tv-text-secondary)' }} />
                  <span>Sync now</span>
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    void pullFromAccount();
                    setOpenMenu(null);
                  }}
                >
                  <DownloadCloud size={15} style={{ color: 'var(--tv-text-secondary)' }} />
                  <span>Reload from account</span>
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-[var(--tv-bg-hover)]"
                  onClick={() => {
                    setChangePasswordModalOpen(true);
                    setOpenMenu(null);
                  }}
                >
                  <KeyRound size={15} style={{ color: 'var(--tv-text-secondary)' }} />
                  <span>Change password</span>
                </button>

                <div className="my-1 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-[var(--tv-bg-hover)]"
                  style={{ color: 'var(--tv-down)' }}
                  onClick={() => {
                    void logout();
                    setOpenMenu(null);
                  }}
                  data-testid="account-signout-btn"
                >
                  <LogOut size={15} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Version badge */}
        <span
          className="ml-1 hidden rounded px-1.5 py-0.5 text-[10.5px] font-normal tabular-nums lg:inline-block"
          style={{
            color: 'var(--tv-text-secondary)',
            border: '1px solid var(--tv-border)',
          }}
        >
          v{APP_VERSION}
        </span>
      </div>
    </header>
  );
};
