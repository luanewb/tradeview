import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, LogIn, UserPlus, X } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';

export const AuthModal: React.FC = () => {
  const authModalOpen = useAuthStore((s) => s.authModalOpen);
  const authModalTab = useAuthStore((s) => s.authModalTab);
  const closeAuthModal = useAuthStore((s) => s.closeAuthModal);
  const setAuthModalTab = useAuthStore((s) => s.setAuthModalTab);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);

  const changePasswordModalOpen = useAuthStore((s) => s.changePasswordModalOpen);
  const setChangePasswordModalOpen = useAuthStore((s) => s.setChangePasswordModalOpen);
  const changePassword = useAuthStore((s) => s.changePassword);
  const user = useAuthStore((s) => s.user);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saveCurrentSettings, setSaveCurrentSettings] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) return;
    setError(null);
    setBusy(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setSaveCurrentSettings(true);
  }, [authModalOpen, authModalTab]);

  useEffect(() => {
    if (!changePasswordModalOpen) return;
    setCurrentPwd('');
    setNewPwd('');
    setConfirmNewPwd('');
    setShowChangePwd(false);
    setPwdBusy(false);
    setPwdError(null);
  }, [changePasswordModalOpen]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Please enter your username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    if (authModalTab === 'register') {
      if (cleanUser.length < 3 || cleanUser.length > 32 || !/^[a-zA-Z0-9._-]+$/.test(cleanUser)) {
        setError('Username must be 3–32 characters using letters, numbers, ".", "_", or "-".');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      const res =
        authModalTab === 'login'
          ? await login({ username: cleanUser, password })
          : await register({
              username: cleanUser,
              password,
              displayName: displayName.trim() || cleanUser,
              saveCurrentSettings,
            });
      if (!res.ok) {
        setError(res.error || 'Authentication failed.');
      } else {
        setPassword('');
        setConfirmPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (!currentPwd) {
      setPwdError('Enter your current password.');
      return;
    }
    if (newPwd.length < 6) {
      setPwdError('New password must be at least 6 characters.');
      return;
    }
    if (newPwd !== confirmNewPwd) {
      setPwdError('New passwords do not match.');
      return;
    }
    setPwdBusy(true);
    try {
      const res = await changePassword({
        currentPassword: currentPwd,
        newPassword: newPwd,
      });
      if (!res.ok) {
        setPwdError(res.error || 'Failed to update password.');
      }
    } finally {
      setPwdBusy(false);
    }
  };

  return (
    <>
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
          onMouseDown={() => !busy && closeAuthModal()}
          data-testid="auth-modal"
        >
          <div
            className="tv-modal-enter w-full max-w-[400px] overflow-hidden rounded-[8px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-5 py-3.5"
              style={{ borderBottom: '1px solid var(--tv-border)' }}
            >
              <div>
                <h2
                  className="text-[16px] font-semibold"
                  style={{ color: 'var(--tv-text-bright)' }}
                >
                  {authModalTab === 'login' ? 'Sign in to TradeView' : 'Create TradeView Account'}
                </h2>
                <p className="mt-0.5 text-[12px]" style={{ color: 'var(--tv-text-secondary)' }}>
                  Sync charts, indicators, drawings &amp; watchlists across browsers
                </p>
              </div>
              <button
                type="button"
                className="tv-btn h-[28px] w-[28px] shrink-0"
                onClick={closeAuthModal}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Tabs */}
            <div
              className="flex px-5 pt-3"
              style={{ borderBottom: '1px solid var(--tv-border)' }}
            >
              <button
                type="button"
                onClick={() => setAuthModalTab('login')}
                className="mr-5 cursor-pointer border-b-2 pb-2.5 text-[13.5px] font-medium transition-colors"
                style={{
                  borderColor: authModalTab === 'login' ? 'var(--tv-accent)' : 'transparent',
                  color:
                    authModalTab === 'login'
                      ? 'var(--tv-text-bright)'
                      : 'var(--tv-text-secondary)',
                }}
                data-testid="auth-tab-login"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => setAuthModalTab('register')}
                className="cursor-pointer border-b-2 pb-2.5 text-[13.5px] font-medium transition-colors"
                style={{
                  borderColor: authModalTab === 'register' ? 'var(--tv-accent)' : 'transparent',
                  color:
                    authModalTab === 'register'
                      ? 'var(--tv-text-bright)'
                      : 'var(--tv-text-secondary)',
                }}
                data-testid="auth-tab-register"
              >
                Create account
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleAuthSubmit} className="space-y-3.5 p-5">
              {error && (
                <div
                  className="rounded px-3 py-2 text-[12.5px]"
                  style={{
                    backgroundColor: 'rgba(242, 54, 69, 0.12)',
                    border: '1px solid rgba(242, 54, 69, 0.35)',
                    color: 'var(--tv-down)',
                  }}
                  data-testid="auth-error"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="tv-auth-username"
                  className="mb-1 block text-[12px] font-medium"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Username
                </label>
                <input
                  id="tv-auth-username"
                  autoFocus
                  type="text"
                  autoComplete="username"
                  placeholder="e.g. trader01"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="h-[36px] w-full rounded px-3 text-[13.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-bright)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                  data-testid="auth-username-input"
                />
              </div>

              {authModalTab === 'register' && (
                <div>
                  <label
                    htmlFor="tv-auth-displayname"
                    className="mb-1 block text-[12px] font-medium"
                    style={{ color: 'var(--tv-text-secondary)' }}
                  >
                    Display name <span className="opacity-65">(optional)</span>
                  </label>
                  <input
                    id="tv-auth-displayname"
                    type="text"
                    autoComplete="name"
                    placeholder="Shown in top bar"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="h-[36px] w-full rounded px-3 text-[13.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    data-testid="auth-displayname-input"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="tv-auth-password"
                  className="mb-1 block text-[12px] font-medium"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="tv-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authModalTab === 'login' ? 'current-password' : 'new-password'}
                    placeholder={authModalTab === 'login' ? 'Enter password' : 'At least 6 characters'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-[36px] w-full rounded pl-3 pr-9 text-[13.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                    data-testid="auth-password-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1 opacity-70 hover:opacity-100"
                    style={{ color: 'var(--tv-text-secondary)' }}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {authModalTab === 'register' && (
                <>
                  <div>
                    <label
                      htmlFor="tv-auth-confirm"
                      className="mb-1 block text-[12px] font-medium"
                      style={{ color: 'var(--tv-text-secondary)' }}
                    >
                      Confirm password
                    </label>
                    <input
                      id="tv-auth-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-[36px] w-full rounded px-3 text-[13.5px] outline-none"
                      style={{
                        backgroundColor: 'var(--tv-bg-panel)',
                        color: 'var(--tv-text-bright)',
                        border: '1px solid var(--tv-border-strong)',
                      }}
                      data-testid="auth-confirm-input"
                    />
                  </div>

                  <label className="flex cursor-pointer items-start gap-2.5 pt-0.5 text-[12.5px]">
                    <input
                      type="checkbox"
                      checked={saveCurrentSettings}
                      onChange={(e) => setSaveCurrentSettings(e.target.checked)}
                      className="mt-0.5 accent-[#2962FF]"
                      data-testid="auth-save-current-checkbox"
                    />
                    <span style={{ color: 'var(--tv-text-primary)' }}>
                      Save current chart settings to this account
                    </span>
                  </label>
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                className="mt-1 flex h-[38px] w-full cursor-pointer items-center justify-center gap-2 rounded text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-55"
                style={{ backgroundColor: 'var(--tv-accent)' }}
                data-testid="auth-submit-btn"
              >
                {busy ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>{authModalTab === 'login' ? 'Signing in...' : 'Creating account...'}</span>
                  </>
                ) : authModalTab === 'login' ? (
                  <>
                    <LogIn size={15} />
                    <span>Sign in</span>
                  </>
                ) : (
                  <>
                    <UserPlus size={15} />
                    <span>Create account</span>
                  </>
                )}
              </button>

              <p className="pt-1 text-center text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
                Stored locally on this server (`localhost:5173`) — works across all browsers on this machine and LAN.
              </p>
            </form>
          </div>
        </div>
      )}

      {changePasswordModalOpen && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
          onMouseDown={() => !pwdBusy && setChangePasswordModalOpen(false)}
          data-testid="change-password-modal"
        >
          <form
            onSubmit={handleChangePasswordSubmit}
            onMouseDown={(e) => e.stopPropagation()}
            className="tv-modal-enter w-full max-w-[380px] overflow-hidden rounded-[8px]"
            style={{
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border-strong)',
              boxShadow: 'var(--tv-shadow)',
            }}
          >
            <div
              className="flex items-center justify-between px-5 py-3.5"
              style={{ borderBottom: '1px solid var(--tv-border)' }}
            >
              <div className="flex items-center gap-2">
                <KeyRound size={16} style={{ color: 'var(--tv-accent)' }} />
                <h2
                  className="text-[15px] font-semibold"
                  style={{ color: 'var(--tv-text-bright)' }}
                >
                  Change password
                </h2>
              </div>
              <button
                type="button"
                className="tv-btn h-[28px] w-[28px]"
                onClick={() => setChangePasswordModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 p-5">
              {pwdError && (
                <div
                  className="rounded px-3 py-2 text-[12.5px]"
                  style={{
                    backgroundColor: 'rgba(242, 54, 69, 0.12)',
                    border: '1px solid rgba(242, 54, 69, 0.35)',
                    color: 'var(--tv-down)',
                  }}
                >
                  {pwdError}
                </div>
              )}

              <div>
                <label
                  htmlFor="tv-pwd-current"
                  className="mb-1 block text-[12px] font-medium"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Current password
                </label>
                <div className="relative">
                  <input
                    id="tv-pwd-current"
                    autoFocus
                    type={showChangePwd ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    className="h-[36px] w-full rounded pl-3 pr-9 text-[13.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--tv-bg-panel)',
                      color: 'var(--tv-text-bright)',
                      border: '1px solid var(--tv-border-strong)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowChangePwd((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1 opacity-70 hover:opacity-100"
                    style={{ color: 'var(--tv-text-secondary)' }}
                    aria-label={showChangePwd ? 'Hide password' : 'Show password'}
                  >
                    {showChangePwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="tv-pwd-new"
                  className="mb-1 block text-[12px] font-medium"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  New password
                </label>
                <input
                  id="tv-pwd-new"
                  type={showChangePwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="h-[36px] w-full rounded px-3 text-[13.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-bright)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="tv-pwd-confirm"
                  className="mb-1 block text-[12px] font-medium"
                  style={{ color: 'var(--tv-text-secondary)' }}
                >
                  Confirm new password
                </label>
                <input
                  id="tv-pwd-confirm"
                  type={showChangePwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmNewPwd}
                  onChange={(e) => setConfirmNewPwd(e.target.value)}
                  className="h-[36px] w-full rounded px-3 text-[13.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-bright)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setChangePasswordModalOpen(false)}
                  className="h-[34px] rounded px-3.5 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
                  style={{
                    color: 'var(--tv-text-primary)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="inline-flex h-[34px] items-center gap-1.5 rounded px-4 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-55"
                  style={{ backgroundColor: 'var(--tv-accent)' }}
                >
                  {pwdBusy && <Loader2 size={14} className="animate-spin" />}
                  <span>Update password</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
