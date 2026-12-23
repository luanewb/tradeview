import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('TradeView ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex h-screen w-screen items-center justify-center p-4"
          style={{ backgroundColor: '#131722', color: '#D1D4DC' }}
        >
          <div
            className="w-full max-w-[420px] rounded-lg p-6 text-center"
            style={{
              backgroundColor: '#1E222D',
              border: '1px solid #363A45',
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            }}
          >
            <h2 className="mb-2 text-[17px] font-semibold" style={{ color: '#F0F3FA' }}>
              TradeView encountered an error
            </h2>
            <p className="mb-5 text-[12.5px] leading-relaxed" style={{ color: '#787B86' }}>
              {this.state.message}
            </p>
            <div className="flex justify-center gap-2.5">
              <button
                type="button"
                className="rounded px-4 py-2 text-[12.5px] font-semibold text-white"
                style={{ backgroundColor: '#2962FF' }}
                onClick={() => window.location.reload()}
              >
                Reload Page
              </button>
              <button
                type="button"
                className="rounded px-4 py-2 text-[12.5px] font-medium"
                style={{
                  backgroundColor: 'transparent',
                  color: '#D1D4DC',
                  border: '1px solid #363A45',
                }}
                onClick={() => {
                  try {
                    window.localStorage.removeItem('tradeview-storage-v1');
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
              >
                Reset Cache &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
