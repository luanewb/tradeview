import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, X, XCircle } from 'lucide-react';
import {
  getTwelveDataApiKey,
  hasCustomTwelveDataKey,
  setTwelveDataApiKey,
  testTwelveDataConnection,
} from '../../services/marketData';
import { useTradeStore } from '../../store/useTradeStore';

export const ApiSettingsModal: React.FC = () => {
  const apiSettingsModalOpen = useTradeStore((s) => s.apiSettingsModalOpen);
  const setApiSettingsModalOpen = useTradeStore((s) => s.setApiSettingsModalOpen);
  const pushNotification = useTradeStore((s) => s.pushNotification);

  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [usingCustom, setUsingCustom] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!apiSettingsModalOpen) return;
    setApiKey(getTwelveDataApiKey());
    setShowKey(false);
    setTesting(false);
    setTestResult(null);
    setUsingCustom(hasCustomTwelveDataKey());
  }, [apiSettingsModalOpen]);

  if (!apiSettingsModalOpen) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testTwelveDataConnection(apiKey);
      if (res.ok) {
        setTestResult({
          ok: true,
          message:
            res.price !== undefined
              ? `Connected! XAU/USD latest close: ${res.price.toFixed(2)}`
              : 'Connected to Twelve Data successfully!',
        });
      } else {
        setTestResult({
          ok: false,
          message: res.error || 'Connection failed.',
        });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setTwelveDataApiKey(apiKey);
    const trimmed = apiKey.trim();
    pushNotification(
      'Data Feed API Key updated',
      trimmed
        ? 'Saved Twelve Data API key. Re-open chart to refresh Spot XAUUSD candles.'
        : 'Cleared custom key (falling back to env/default if configured).',
      'info'
    );
    setApiSettingsModalOpen(false);
  };

  const handleClear = () => {
    setApiKey('');
    setTwelveDataApiKey('');
    setUsingCustom(false);
    setTestResult(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--tv-modal-backdrop)' }}
      onMouseDown={() => setApiSettingsModalOpen(false)}
    >
      <form
        onSubmit={handleSave}
        className="tv-modal-enter w-[94vw] max-w-[460px] overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="api-settings-modal"
      >
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <div className="flex items-center gap-2">
            <KeyRound size={17} style={{ color: 'var(--tv-accent)' }} />
            <span className="text-[16px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
              Data Feed API Keys
            </span>
          </div>
          <button
            type="button"
            className="tv-btn h-7 w-7"
            onClick={() => setApiSettingsModalOpen(false)}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--tv-text-secondary)' }}>
            Spot <strong style={{ color: 'var(--tv-text-bright)' }}>XAUUSD</strong> uses{' '}
            <strong style={{ color: 'var(--tv-text-bright)' }}>Twelve Data</strong> for historical
            OHLC candles and{' '}
            <strong style={{ color: 'var(--tv-text-bright)' }}>FXCM RatesXML</strong> for free
            unlimited live ticks.
          </p>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="twelvedata-api-key-input"
                className="text-[12.5px] font-medium"
                style={{ color: 'var(--tv-text-primary)' }}
              >
                Twelve Data API Key
              </label>
              <span className="text-[11px]" style={{ color: 'var(--tv-text-muted)' }}>
                {usingCustom ? 'Stored in browser' : 'Using .env.local default'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  id="twelvedata-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="Paste Twelve Data API key..."
                  className="h-[36px] w-full rounded-md pl-3 pr-9 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--tv-bg-panel)',
                    color: 'var(--tv-text-bright)',
                    border: '1px solid var(--tv-border-strong)',
                  }}
                  data-testid="twelvedata-api-key-input"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--tv-bg-hover)]"
                  style={{ color: 'var(--tv-text-secondary)' }}
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? 'Hide key' : 'Show key'}
                  aria-label={showKey ? 'Hide key' : 'Show key'}
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <button
                type="button"
                className="flex h-[36px] shrink-0 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)] disabled:opacity-50"
                style={{
                  border: '1px solid var(--tv-border-strong)',
                  color: 'var(--tv-text-bright)',
                }}
                onClick={() => void handleTest()}
                disabled={testing || !apiKey.trim()}
                data-testid="twelvedata-test-btn"
              >
                {testing && <Loader2 size={14} className="animate-spin" />}
                Test
              </button>
            </div>
          </div>

          {testResult && (
            <div
              className="flex items-start gap-2 rounded-md px-3 py-2 text-[12.5px]"
              style={{
                backgroundColor: testResult.ok ? 'var(--tv-up-bg)' : 'var(--tv-down-bg)',
                color: testResult.ok ? 'var(--tv-up)' : 'var(--tv-down)',
              }}
            >
              {testResult.ok ? (
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              ) : (
                <XCircle size={16} className="mt-0.5 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-between px-5 py-3"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            className="rounded px-2.5 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-[var(--tv-bg-hover)]"
            style={{ color: 'var(--tv-text-secondary)' }}
            onClick={handleClear}
          >
            Clear custom key
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-md px-3.5 py-1.5 text-[12.5px] font-medium hover:bg-[var(--tv-bg-hover)]"
              style={{ border: '1px solid var(--tv-border-strong)' }}
              onClick={() => setApiSettingsModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90"
              style={{ backgroundColor: 'var(--tv-accent)' }}
              data-testid="twelvedata-save-btn"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
