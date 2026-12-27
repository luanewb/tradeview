import React, { useState } from 'react';
import { QuickOrderPanel } from '../RightPanel/QuickOrderPanel';
import { TradingPanel } from '../TradingPanel/TradingPanel';

export const MobileTradeView: React.FC = () => {
  const [subTab, setSubTab] = useState<'order' | 'positions'>('positions');

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--tv-bg-panel)',
        paddingTop: 'var(--sat)',
      }}
      data-testid="mobile-trade-view"
    >
      {/* Header segmented control */}
      <div
        className="flex shrink-0 items-center justify-between border-b px-3 py-2"
        style={{ borderColor: 'var(--tv-border-subtle)' }}
      >
        <div
          className="grid w-full grid-cols-2 rounded-[10px] p-0.5 text-[13px] font-medium"
          style={{ backgroundColor: 'var(--tv-bg-elevated)' }}
        >
          <button
            type="button"
            onClick={() => setSubTab('positions')}
            className="rounded-[8px] py-1.5 transition-colors"
            style={{
              backgroundColor: subTab === 'positions' ? 'var(--tv-bg-panel)' : 'transparent',
              color: subTab === 'positions' ? 'var(--tv-text-white)' : 'var(--tv-text-secondary)',
            }}
          >
            Lệnh / Auto-Trade / Pine
          </button>
          <button
            type="button"
            onClick={() => setSubTab('order')}
            className="rounded-[8px] py-1.5 transition-colors"
            style={{
              backgroundColor: subTab === 'order' ? 'var(--tv-bg-panel)' : 'transparent',
              color: subTab === 'order' ? 'var(--tv-text-white)' : 'var(--tv-text-secondary)',
            }}
          >
            Đặt lệnh nhanh
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {subTab === 'order' ? (
          <div className="h-full overflow-y-auto">
            <QuickOrderPanel />
          </div>
        ) : (
          <TradingPanel mobileFullHeight />
        )}
      </div>
    </div>
  );
};
