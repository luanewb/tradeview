import React, { useRef } from 'react';
import { Plus } from 'lucide-react';
import { useTradeStore } from '../../store/useTradeStore';

// Authentic 10x8 TradingView Color Picker Matrix
const TV_COLOR_MATRIX: string[][] = [
  // Row 1: Grayscale
  ['#FFFFFF', '#E0E3EB', '#B2B5BE', '#9598A1', '#787B86', '#5D606B', '#434651', '#2A2E39', '#131722', '#000000'],
  // Row 2: Vivid primaries
  ['#F23645', '#FF9800', '#FFEB3B', '#4CAF50', '#089981', '#00BCD4', '#2962FF', '#673AB7', '#9C27B0', '#E91E63'],
  // Row 3: Pastel
  ['#FCCBCD', '#FFE0B2', '#FFF9C4', '#C8E6C9', '#B2DFDB', '#B2EBF2', '#BBDEFB', '#D1C4E9', '#E1BEE7', '#F8BBD0'],
  // Row 4
  ['#FAA1A4', '#FFCC80', '#FFF59D', '#A5D6A7', '#80CBC4', '#80DEEA', '#90CAF9', '#B39DDB', '#CE93D8', '#F48FB1'],
  // Row 5
  ['#F77C80', '#FFB74D', '#FFF176', '#81C784', '#4DB6AC', '#4DD0E1', '#64B5F6', '#9575CD', '#BA68C8', '#F06292'],
  // Row 6
  ['#F7525F', '#FFA726', '#FFEE58', '#66BB6A', '#26A69A', '#26C6DA', '#42A5F5', '#7E57C2', '#AB47BC', '#EC407A'],
  // Row 7
  ['#B22833', '#F57C00', '#FBC02D', '#388E3C', '#00796B', '#0097A7', '#1E53E5', '#512DA8', '#7B1FA2', '#C2185B'],
  // Row 8: Deep shades
  ['#801922', '#E65100', '#F57F17', '#1B5E20', '#004D40', '#006064', '#0D47A1', '#311B92', '#4A148C', '#880E4F'],
];

interface TvColorPickerProps {
  color: string;
  opacity: number;
  onChangeColor: (hex: string) => void;
  onChangeOpacity: (opacity: number) => void;
  testId?: string;
}

export const TvColorPicker: React.FC<TvColorPickerProps> = ({
  color,
  opacity,
  onChangeColor,
  onChangeOpacity,
  testId,
}) => {
  const customColors = useTradeStore((s) => s.customColors);
  const addCustomColor = useTradeStore((s) => s.addCustomColor);
  const nativeInputRef = useRef<HTMLInputElement>(null);

  const normalized = color.toUpperCase();

  return (
    <div
      className="tv-modal-enter w-[246px] rounded-lg p-3"
      style={{
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border-strong)',
        boxShadow: 'var(--tv-shadow)',
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      data-testid={testId ?? 'tv-color-picker'}
    >
      {/* 10 x 8 grid */}
      <div className="flex flex-col gap-[3px]">
        {TV_COLOR_MATRIX.map((row, rIdx) => (
          <div key={rIdx} className="grid grid-cols-10 gap-[3px]">
            {row.map((hex) => {
              const selected = hex.toUpperCase() === normalized;
              return (
                <button
                  key={hex}
                  type="button"
                  className="h-[19px] w-[19px] rounded-[3px] transition-transform hover:scale-110"
                  style={{
                    backgroundColor: hex,
                    outline: selected ? '2px solid #FFFFFF' : 'none',
                    outlineOffset: '1px',
                    boxShadow:
                      hex === '#FFFFFF' ? 'inset 0 0 0 1px rgba(120,123,134,0.35)' : undefined,
                    zIndex: selected ? 2 : 1,
                  }}
                  onClick={() => onChangeColor(hex)}
                  title={hex}
                />
              );
            })}
          </div>
        ))}
      </div>

      {/* Divider */}
      <div className="my-2.5 h-px" style={{ backgroundColor: 'var(--tv-border)' }} />

      {/* Custom colors + add button */}
      <div className="flex flex-wrap items-center gap-1.5">
        {customColors.map((hex) => {
          const selected = hex.toUpperCase() === normalized;
          return (
            <button
              key={hex}
              type="button"
              className="h-[22px] w-[22px] rounded-[3px] transition-transform hover:scale-110"
              style={{
                backgroundColor: hex,
                outline: selected ? '2px solid #FFFFFF' : 'none',
                outlineOffset: '1px',
              }}
              onClick={() => onChangeColor(hex)}
              title={hex}
            />
          );
        })}
        <button
          type="button"
          className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] hover:bg-[var(--tv-bg-hover)]"
          style={{
            border: '1px solid var(--tv-border-strong)',
            color: 'var(--tv-text-primary)',
          }}
          onClick={() => nativeInputRef.current?.click()}
          title="Add custom color"
        >
          <Plus size={14} />
        </button>
        <input
          ref={nativeInputRef}
          type="color"
          value={/^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#2962FF'}
          onChange={(e) => {
            const val = e.target.value.toUpperCase();
            addCustomColor(val);
            onChangeColor(val);
          }}
          className="hidden"
        />
      </div>

      {/* Opacity slider */}
      <div className="mt-3">
        <div className="mb-1.5 text-[11.5px]" style={{ color: 'var(--tv-text-secondary)' }}>
          Opacity
        </div>
        <div className="flex items-center gap-2.5">
          <div className="relative flex flex-1 items-center">
            <div
              className="h-[10px] w-full overflow-hidden rounded-full"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #434651 25%, transparent 25%), linear-gradient(-45deg, #434651 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #434651 75%), linear-gradient(-45deg, transparent 75%, #434651 75%)',
                backgroundSize: '8px 8px',
                backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                border: '1px solid var(--tv-border-strong)',
              }}
            >
              <div
                className="h-full w-full"
                style={{
                  background: `linear-gradient(to right, transparent, ${color})`,
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={opacity}
              onChange={(e) => onChangeOpacity(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label="Opacity"
            />
            <div
              className="pointer-events-none absolute top-1/2 h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{
                left: `${opacity}%`,
                backgroundColor: '#131722',
              }}
            />
          </div>
          <div
            className="flex h-[26px] w-[48px] shrink-0 items-center justify-center rounded text-[11.5px] tabular-nums"
            style={{
              backgroundColor: 'var(--tv-bg-panel)',
              border: '1px solid var(--tv-border-strong)',
              color: 'var(--tv-text-bright)',
            }}
          >
            {Math.round(opacity)}%
          </div>
        </div>
      </div>
    </div>
  );
};
