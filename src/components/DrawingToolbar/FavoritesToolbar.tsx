import React, { useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTradeStore } from '../../store/useTradeStore';
import type { FavoriteDrawingTool } from '../../types/trading';
import {
  CrossLineIcon,
  DateRangeIcon,
  ExtendedLineIcon,
  FibArcsIcon,
  FibChannelIcon,
  FibCirclesIcon,
  FibExtensionIcon,
  FibRetracementIcon,
  FibSpeedFanIcon,
  FibSpiralIcon,
  FibTimeZoneIcon,
  FibTrendTimeIcon,
  FibWedgeIcon,
  GannBoxIcon,
  GannFanIcon,
  GannSquareFixedIcon,
  GannSquareIcon,
  HorizontalLineIcon,
  HorizontalRayIcon,
  InfoLineIcon,
  LongPositionIcon,
  MeasureIcon,
  PitchfanIcon,
  PriceRangeIcon,
  RayIcon,
  RectangleIcon,
  ShortPositionIcon,
  TextToolIcon,
  TrendAngleIcon,
  TrendLineIcon,
  VerticalLineIcon,
  VolumeProfileIcon,
} from '../icons/TvIcons';

const TOOL_META: Record<FavoriteDrawingTool, { label: string; icon: React.ReactNode }> = {
  trendline: { label: 'Trendline (Alt + T)', icon: <TrendLineIcon size={24} /> },
  ray: { label: 'Ray', icon: <RayIcon size={24} /> },
  infoline: { label: 'Info line', icon: <InfoLineIcon size={24} /> },
  extended: { label: 'Extended line', icon: <ExtendedLineIcon size={24} /> },
  trendangle: { label: 'Trend angle', icon: <TrendAngleIcon size={24} /> },
  hline: { label: 'Horizontal line (Alt + H)', icon: <HorizontalLineIcon size={24} /> },
  hray: { label: 'Horizontal ray (Alt + J)', icon: <HorizontalRayIcon size={24} /> },
  vline: { label: 'Vertical line (Alt + V)', icon: <VerticalLineIcon size={24} /> },
  crossline: { label: 'Crossline (Alt + C)', icon: <CrossLineIcon size={24} /> },
  fibonacci: { label: 'Fib retracement (Alt + F)', icon: <FibRetracementIcon size={24} /> },
  fib_extension: { label: 'Trend-based fib extension', icon: <FibExtensionIcon size={24} /> },
  fib_channel: { label: 'Fib channel', icon: <FibChannelIcon size={24} /> },
  fib_timezone: { label: 'Fib time zone', icon: <FibTimeZoneIcon size={24} /> },
  fib_speed_fan: { label: 'Fib speed resistance fan', icon: <FibSpeedFanIcon size={24} /> },
  fib_trend_time: { label: 'Trend-based fib time', icon: <FibTrendTimeIcon size={24} /> },
  fib_circles: { label: 'Fib circles', icon: <FibCirclesIcon size={24} /> },
  fib_spiral: { label: 'Fib spiral', icon: <FibSpiralIcon size={24} /> },
  fib_arcs: { label: 'Fib speed resistance arcs', icon: <FibArcsIcon size={24} /> },
  fib_wedge: { label: 'Fib wedge', icon: <FibWedgeIcon size={24} /> },
  pitchfan: { label: 'Pitchfan', icon: <PitchfanIcon size={24} /> },
  gann_box: { label: 'Gann box', icon: <GannBoxIcon size={24} /> },
  gann_square_fixed: { label: 'Gann square fixed', icon: <GannSquareFixedIcon size={24} /> },
  gann_square: { label: 'Gann square', icon: <GannSquareIcon size={24} /> },
  gann_fan: { label: 'Gann fan', icon: <GannFanIcon size={24} /> },
  long_position: { label: 'Long position', icon: <LongPositionIcon size={24} /> },
  short_position: { label: 'Short position', icon: <ShortPositionIcon size={24} /> },
  price_range: { label: 'Price range', icon: <PriceRangeIcon size={24} /> },
  date_range: { label: 'Date range', icon: <DateRangeIcon size={24} /> },
  volume_profile: { label: 'Fixed range volume profile', icon: <VolumeProfileIcon size={24} /> },
  rectangle: { label: 'Rectangle', icon: <RectangleIcon size={24} /> },
  text: { label: 'Text', icon: <TextToolIcon size={24} /> },
  measure: { label: 'Measure', icon: <MeasureIcon size={24} /> },
};

export const FavoritesToolbar: React.FC = () => {
  const {
    favoriteTools,
    showFavoritesToolbar,
    favoritesToolbarPos,
    setFavoritesToolbarPos,
    activeTool,
    setActiveTool,
  } = useTradeStore(
    useShallow((s) => ({
      favoriteTools: s.favoriteTools,
      showFavoritesToolbar: s.showFavoritesToolbar,
      favoritesToolbarPos: s.favoritesToolbarPos,
      setFavoritesToolbarPos: s.setFavoritesToolbarPos,
      activeTool: s.activeTool,
      setActiveTool: s.setActiveTool,
    }))
  );

  const [dragging, setDragging] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  if (!showFavoritesToolbar || favoriteTools.length === 0) return null;

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    setDragging(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = favoritesToolbarPos.x;
    const originY = favoritesToolbarPos.y;
    const rect = barRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 160;
    const h = rect?.height ?? 38;

    const onMove = (ev: MouseEvent) => {
      const maxX = Math.max(8, window.innerWidth - w - 8);
      const maxY = Math.max(8, window.innerHeight - h - 8);
      const nextX = Math.max(8, Math.min(maxX, originX + (ev.clientX - startX)));
      const nextY = Math.max(8, Math.min(maxY, originY + (ev.clientY - startY)));
      setFavoritesToolbarPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={barRef}
      className="fixed z-20 flex items-center gap-0.5 rounded-md px-1 py-1"
      style={{
        left: `${favoritesToolbarPos.x}px`,
        top: `${favoritesToolbarPos.y}px`,
        backgroundColor: 'var(--tv-bg-elevated)',
        border: '1px solid var(--tv-border-strong)',
        boxShadow: 'var(--tv-shadow)',
      }}
      data-testid="favorites-toolbar"
    >
      <button
        type="button"
        onMouseDown={startDrag}
        className={`flex h-[32px] w-[20px] items-center justify-center rounded ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ color: 'var(--tv-text-muted)' }}
        title="Drag Favorites toolbar"
      >
        <GripVertical size={16} />
      </button>

      {favoriteTools.map((tool) => {
        const meta = TOOL_META[tool];
        if (!meta) return null;
        const active = activeTool === tool;
        return (
          <button
            key={tool}
            type="button"
            className={`tv-btn h-[34px] w-[34px] rounded-[6px] ${active ? 'tv-tool-active' : ''}`}
            onClick={() => setActiveTool(active ? 'cursor' : tool)}
            title={meta.label}
            data-testid={`fav-tool-${tool}`}
          >
            {meta.icon}
          </button>
        );
      })}
    </div>
  );
};
