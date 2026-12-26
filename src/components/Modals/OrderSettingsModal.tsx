import React from 'react';
import { X } from 'lucide-react';
import { useTradeStore } from '../../store/useTradeStore';
import { PositionOrderSettingsTab } from './PositionOrderSettingsTab';

export const OrderSettingsModal: React.FC = () => {
  const open = useTradeStore((s) => s.orderSettingsModalOpen);
  const setOpen = useTradeStore((s) => s.setOrderSettingsModalOpen);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
      onMouseDown={() => setOpen(false)}
      data-testid="order-settings-modal"
    >
      <div
        className="tv-modal-enter flex w-full max-w-[440px] flex-col overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--tv-bg-elevated)',
          border: '1px solid var(--tv-border-strong)',
          boxShadow: 'var(--tv-shadow)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div
          className="flex h-[46px] shrink-0 items-center justify-between px-4"
          style={{ borderBottom: '1px solid var(--tv-border)' }}
        >
          <span className="text-[14px] font-semibold" style={{ color: 'var(--tv-text-bright)' }}>
            Order & Risk Settings
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="tv-btn h-[28px] w-[28px] rounded"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[80vh] overflow-y-auto p-4">
          <PositionOrderSettingsTab drawing={null} />
        </div>

        <div
          className="flex justify-end px-4 py-2.5"
          style={{ borderTop: '1px solid var(--tv-border)' }}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md px-4 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90"
            style={{ backgroundColor: 'var(--tv-accent)' }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
