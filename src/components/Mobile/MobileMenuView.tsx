import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  CloudUpload,
  DownloadCloud,
  FolderOpen,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Moon,
  RotateCcw,
  Send,
  Smartphone,
  Star,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { APP_VERSION } from '../../constants/version';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import { isAdminUser } from '../../utils/adminAuth';
import { ObjectTreePanel } from '../RightPanel/ObjectTreePanel';

export const MobileMenuView: React.FC = () => {
  const {
    theme,
    toggleTheme,
    showBuySellButtons,
    setShowBuySellButtons,
    showFavoritesToolbar,
    toggleShowFavoritesToolbar,
    setLayoutManagerOpen,
    setWatchlistManagerOpen,
    setApiSettingsModalOpen,
    resetPaperAccount,
  } = useTradeStore(
    useShallow((s) => ({
      theme: s.theme,
      toggleTheme: s.toggleTheme,
      showBuySellButtons: s.showBuySellButtons,
      setShowBuySellButtons: s.setShowBuySellButtons,
      showFavoritesToolbar: s.showFavoritesToolbar,
      toggleShowFavoritesToolbar: s.toggleShowFavoritesToolbar,
      setLayoutManagerOpen: s.setLayoutManagerOpen,
      setWatchlistManagerOpen: s.setWatchlistManagerOpen,
      setApiSettingsModalOpen: s.setApiSettingsModalOpen,
      resetPaperAccount: s.resetPaperAccount,
    }))
  );

  const {
    user,
    syncStatus,
    lastSyncedAt,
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
      openAuthModal: s.openAuthModal,
      setChangePasswordModalOpen: s.setChangePasswordModalOpen,
      syncNow: s.syncNow,
      pullFromAccount: s.pullFromAccount,
      logout: s.logout,
    }))
  );

  const [objectsOpen, setObjectsOpen] = useState(false);
  const isAdmin = isAdminUser(user);

  const isStandalone = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return Boolean(nav.standalone) || window.matchMedia?.('(display-mode: standalone)').matches;
  }, []);

  if (objectsOpen) {
    return (
      <div
        className="absolute inset-0 z-30 flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--tv-bg-panel)', paddingTop: 'var(--sat)' }}
      >
        <div
          className="flex h-[48px] shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: 'var(--tv-border-subtle)' }}
        >
          <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
            Object Tree
          </span>
          <button
            type="button"
            onClick={() => setObjectsOpen(false)}
            className="tv-btn h-8 w-8 rounded-full"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <ObjectTreePanel />
        </div>
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        paddingTop: 'var(--sat)',
      }}
      data-testid="mobile-menu-view"
    >
      <div
        className="flex h-[48px] shrink-0 items-center justify-between border-b px-4"
        style={{ borderColor: 'var(--tv-border-subtle)' }}
      >
        <h2 className="text-[17px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
          Menu
        </h2>
        <span
          className="rounded px-2 py-0.5 text-[11px] font-medium tabular-nums"
          style={{ backgroundColor: 'var(--tv-bg-active-blue)', color: 'var(--tv-accent)' }}
        >
          v{APP_VERSION}
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-8">
        {/* Account Card */}
        <div
          className="rounded-[12px] p-3.5"
          style={{ backgroundColor: 'var(--tv-bg-elevated)', border: '1px solid var(--tv-border)' }}
        >
          {!user ? (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="flex w-full items-center gap-3 text-left"
            >
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: 'var(--tv-bg-active)' }}
              >
                <User size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
                  Đăng nhập / Đồng bộ
                </div>
                <div className="text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Đồng bộ biểu đồ & nét vẽ giữa PC và điện thoại
                </div>
              </div>
              <ChevronRight size={18} style={{ color: 'var(--tv-text-muted)' }} />
            </button>
          ) : (
            <div>
              <div className="flex items-center gap-3">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[16px] font-bold text-white"
                  style={{ backgroundColor: 'var(--tv-accent)' }}
                >
                  {(user.displayName || user.username).trim().charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold" style={{ color: 'var(--tv-text-white)' }}>
                    {user.displayName}
                  </div>
                  <div className="truncate text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
                    @{user.username} ·{' '}
                    {syncStatus === 'syncing'
                      ? 'Đang đồng bộ...'
                      : syncStatus === 'error'
                      ? 'Lỗi đồng bộ'
                      : lastSyncedAt
                      ? `Đã đồng bộ ${new Date(lastSyncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : 'Đã đồng bộ'}
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => void syncNow(false)}
                  className="flex items-center justify-center gap-1 rounded-[8px] py-2 text-[12px]"
                  style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-text-bright)' }}
                >
                  <CloudUpload size={14} /> Đồng bộ
                </button>
                <button
                  type="button"
                  onClick={() => void pullFromAccount()}
                  className="flex items-center justify-center gap-1 rounded-[8px] py-2 text-[12px]"
                  style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-text-bright)' }}
                >
                  <DownloadCloud size={14} /> Tải lại
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex items-center justify-center gap-1 rounded-[8px] py-2 text-[12px]"
                  style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-down)' }}
                >
                  <LogOut size={14} /> Thoát
                </button>
              </div>
              <button
                type="button"
                onClick={() => setChangePasswordModalOpen(true)}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[8px] py-2 text-[12px]"
                style={{ backgroundColor: 'var(--tv-bg-panel)', color: 'var(--tv-text-secondary)' }}
              >
                <KeyRound size={13} /> Đổi mật khẩu
              </button>
            </div>
          )}
        </div>

        {/* PWA Fullscreen tip when running inside Safari/Chrome browser bar */}
        {!isStandalone && (
          <div
            className="flex items-start gap-2.5 rounded-[12px] p-3 text-[12.5px] leading-[18px]"
            style={{
              backgroundColor: 'var(--tv-bg-active-blue)',
              border: '1px solid rgba(41,98,255,0.35)',
              color: 'var(--tv-text-bright)',
            }}
          >
            <Smartphone size={18} className="mt-0.5 shrink-0" style={{ color: 'var(--tv-accent)' }} />
            <div>
              <div className="font-semibold" style={{ color: 'var(--tv-text-white)' }}>
                Ẩn thanh địa chỉ giống app
              </div>
              <div className="mt-0.5 opacity-90">
                Xóa icon cũ ngoài màn hình chính (nếu có), mở lại bằng Safari → nút{' '}
                <strong>Chia sẻ</strong> → <strong>Thêm vào màn hình chính</strong> (bật{' '}
                <em>Mở như ứng dụng web</em>).
              </div>
            </div>
          </div>
        )}

        {/* Workspace */}
        <div
          className="overflow-hidden rounded-[12px]"
          style={{ backgroundColor: 'var(--tv-bg-elevated)', border: '1px solid var(--tv-border)' }}
        >
          {[
            {
              icon: <LayoutGrid size={18} />,
              label: 'Quản lý Layouts',
              onClick: () => setLayoutManagerOpen(true),
            },
            {
              icon: <FolderOpen size={18} />,
              label: 'Quản lý Watchlists',
              onClick: () => setWatchlistManagerOpen(true),
            },
            {
              icon: <Layers size={18} />,
              label: 'Object Tree (Nét vẽ & Chỉ báo)',
              onClick: () => setObjectsOpen(true),
            },
            {
              icon: isAdmin ? <KeyRound size={18} /> : <Send size={18} style={{ color: '#26A5E4' }} />,
              label: isAdmin ? 'Data Feed / Binance API & Telegram' : 'Cảnh báo Telegram',
              onClick: () => setApiSettingsModalOpen(true),
            },
          ].map((row, idx, arr) => (
            <button
              key={row.label}
              type="button"
              onClick={row.onClick}
              className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left text-[14px] active:bg-[var(--tv-bg-hover)]"
              style={{
                color: 'var(--tv-text-white)',
                borderBottom: idx < arr.length - 1 ? '1px solid var(--tv-border)' : 'none',
              }}
            >
              <span style={{ color: 'var(--tv-text-secondary)' }}>{row.icon}</span>
              <span className="flex-1">{row.label}</span>
              <ChevronRight size={17} style={{ color: 'var(--tv-text-muted)' }} />
            </button>
          ))}
        </div>

        {/* Preferences */}
        <div
          className="overflow-hidden rounded-[12px]"
          style={{ backgroundColor: 'var(--tv-bg-elevated)', border: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between border-b px-3.5 py-3.5 text-[14px]"
            style={{ color: 'var(--tv-text-white)', borderColor: 'var(--tv-border)' }}
          >
            <span className="flex items-center gap-3">
              <span style={{ color: 'var(--tv-text-secondary)' }}>
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </span>
              <span>Giao diện</span>
            </span>
            <span className="text-[13px]" style={{ color: 'var(--tv-text-secondary)' }}>
              {theme === 'dark' ? 'Tối' : 'Sáng'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleShowFavoritesToolbar}
            className="flex w-full items-center justify-between border-b px-3.5 py-3.5 text-[14px]"
            style={{ color: 'var(--tv-text-white)', borderColor: 'var(--tv-border)' }}
          >
            <span className="flex items-center gap-3">
              <span style={{ color: 'var(--tv-text-secondary)' }}>
                <Star size={18} />
              </span>
              <span>Thanh vẽ yêu thích nổi dọc</span>
            </span>
            <span
              className="text-[13px] font-medium"
              style={{ color: showFavoritesToolbar ? 'var(--tv-up)' : 'var(--tv-text-secondary)' }}
            >
              {showFavoritesToolbar ? 'Bật' : 'Tắt'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowBuySellButtons(!showBuySellButtons)}
            className="flex w-full items-center justify-between border-b px-3.5 py-3.5 text-[14px]"
            style={{ color: 'var(--tv-text-white)', borderColor: 'var(--tv-border)' }}
          >
            <span>Nút Mua / Bán nhanh trên biểu đồ</span>
            <span
              className="text-[13px] font-medium"
              style={{ color: showBuySellButtons ? 'var(--tv-up)' : 'var(--tv-text-secondary)' }}
            >
              {showBuySellButtons ? 'Bật' : 'Tắt'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.confirm('Đặt lại tài khoản Paper Trading về $100,000?')) {
                resetPaperAccount();
              }
            }}
            className="flex w-full items-center gap-3 px-3.5 py-3.5 text-[14px]"
            style={{ color: 'var(--tv-down)' }}
          >
            <RotateCcw size={17} />
            <span>Reset Paper Account</span>
          </button>
        </div>

        <div className="pt-2 text-center text-[11.5px]" style={{ color: 'var(--tv-text-muted)' }}>
          TradeView Supercharts · v{APP_VERSION}
        </div>
      </div>
    </div>
  );
};
