import React from 'react';

interface IconProps {
  className?: string;
  size?: number;
}

const baseProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 28 28',
  fill: 'none',
  xmlns: 'http://www.w3.org/2000/svg',
  className,
});

export const TvLogoIcon: React.FC<IconProps> = ({ size = 26, className }) => (
  <svg width={size} height={Math.round(size * 0.72)} viewBox="0 0 36 26" fill="none" className={className}>
    <path d="M14 22H7V11H2V5h12v17z" fill="currentColor" />
    <circle cx="19.5" cy="8.5" r="3.5" fill="currentColor" />
    <path d="M24 22h-6.2l7-17H31l-7 17z" fill="currentColor" />
  </svg>
);

export const TvSearchIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <circle cx="7.5" cy="7.5" r="4.8" />
    <path d="M11.1 11.1L15 15" />
  </svg>
);

export const TvUndoIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 8.5L6.5 13L11 17.5" />
    <path d="M7 13H15.5a5 5 0 0 1 0 10H14" />
  </svg>
);

export const TvRedoIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 8.5L21.5 13L17 17.5" />
    <path d="M21 13H12.5a5 5 0 0 0 0 10H14" />
  </svg>
);

export const TvCameraIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 10.5H8.8L10.3 8H17.7L19.2 10.5H21.5A1.5 1.5 0 0 1 23 12V20A1.5 1.5 0 0 1 21.5 21.5H6.5A1.5 1.5 0 0 1 5 20V12A1.5 1.5 0 0 1 6.5 10.5Z" />
    <circle cx="14" cy="15.5" r="3.4" />
  </svg>
);

export const TvFullscreenIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 11.5V7.5a1 1 0 0 1 1-1h4" />
    <path d="M21.5 11.5V7.5a1 1 0 0 0-1-1h-4" />
    <path d="M6.5 16.5v4a1 1 0 0 0 1 1h4" />
    <path d="M21.5 16.5v4a1 1 0 0 1-1 1h-4" />
  </svg>
);

export const TvExitFullscreenIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11.5 6.5v4a1 1 0 0 1-1 1h-4" />
    <path d="M16.5 6.5v4a1 1 0 0 0 1 1h4" />
    <path d="M11.5 21.5v-4a1 1 0 0 0-1-1h-4" />
    <path d="M16.5 21.5v-4a1 1 0 0 1 1-1h4" />
  </svg>
);

export const TvSunIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
    <circle cx="14" cy="14" r="4" />
    <path d="M14 5.5V7.5M14 20.5V22.5M5.5 14H7.5M20.5 14H22.5M8 8l1.4 1.4M18.6 18.6L20 20M20 8l-1.4 1.4M9.4 18.6L8 20" />
  </svg>
);

export const TvMoonIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.2 16.3A7.2 7.2 0 1 1 11.7 7.8a5.6 5.6 0 0 0 8.5 8.5Z" />
  </svg>
);

export const TvPlusIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
    <path d="M14 7.5v13M7.5 14h13" />
  </svg>
);

export const TvMoreIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} fill="currentColor">
    <circle cx="8" cy="14" r="1.45" />
    <circle cx="14" cy="14" r="1.45" />
    <circle cx="20" cy="14" r="1.45" />
  </svg>
);

export const TvChevronDownIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 6.5L8 10l3.5-3.5" />
  </svg>
);

export const TvChevronUpIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 9.5L8 6l3.5 3.5" />
  </svg>
);

export const TvChevronRightSmallIcon: React.FC<IconProps> = ({ size = 8, className }) => (
  <svg width={size} height={size} viewBox="0 0 6 10" fill="none" className={className} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1.2 1.2L4.8 5L1.2 8.8" />
  </svg>
);

export const TvMaximizePanelIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 18L18 10" />
    <path d="M13 10h5v5" />
    <path d="M15 18h-5v-5" />
  </svg>
);

export const TvCollapsePanelIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.5 16.5l4-4" />
    <path d="M8.5 12.5h3v3" />
    <path d="M20.5 11.5l-4 4" />
    <path d="M19.5 15.5h-3v-3" />
  </svg>
);

export const CrosshairIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M14 4.5V11M14 17V23.5M4.5 14H11M17 14H23.5" />
  </svg>
);

export const TrendLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M7.5 20.5L20.5 7.5" />
    <circle cx="6" cy="22" r="2.1" fill="none" />
    <circle cx="22" cy="6" r="2.1" fill="none" />
  </svg>
);

export const RayIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M7.5 20.5L12.5 15.5M15.5 12.5L23.5 4.5" />
    <circle cx="6" cy="22" r="2.1" fill="none" />
    <circle cx="14" cy="14" r="2.1" fill="none" />
  </svg>
);

export const ExtendedLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M3.5 24.5L8 20M11 17L17 11M20 8L24.5 3.5" />
    <circle cx="9.5" cy="18.5" r="2.1" fill="none" />
    <circle cx="18.5" cy="9.5" r="2.1" fill="none" />
  </svg>
);

export const HorizontalLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M3.5 14H11.9M16.1 14H24.5" />
    <circle cx="14" cy="14" r="2.1" fill="none" />
  </svg>
);

export const VerticalLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M14 3.5V11.9M14 16.1V24.5" />
    <circle cx="14" cy="14" r="2.1" fill="none" />
  </svg>
);

export const FibRetracementIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M4 6.5H24" />
    <path d="M4 11.5H19.4" />
    <path d="M4 16.5H24" />
    <path d="M8.6 21.5H24" />
    <circle cx="21.5" cy="11.5" r="2.1" fill="none" />
    <circle cx="6.5" cy="21.5" r="2.1" fill="none" />
  </svg>
);

export const RectangleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8.1 7H19.9M21.5 8.6V19.4M19.9 21H8.1M6.5 19.4V8.6" />
    <circle cx="6.5" cy="7" r="1.7" fill="none" />
    <circle cx="21.5" cy="7" r="1.7" fill="none" />
    <circle cx="21.5" cy="21" r="1.7" fill="none" />
    <circle cx="6.5" cy="21" r="1.7" fill="none" />
  </svg>
);

export const TextToolIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.5 8.5V6.5H20.5V8.5" />
    <path d="M14 6.5V21.5" />
    <path d="M11 21.5H17" />
  </svg>
);

export const MeasureIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(-45 14 14)">
      <rect x="3.5" y="10.5" width="21" height="7" rx="1.2" />
      <path d="M7 10.5V13.1M10.5 10.5V12.3M14 10.5V13.1M17.5 10.5V12.3M21 10.5V13.1" />
    </g>
  </svg>
);

export const MagnetIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.5 22V12.5a6.5 6.5 0 0 1 13 0V22h-4V12.5a2.5 2.5 0 0 0-5 0V22h-4z" />
    <path d="M7.5 17.5H11.5M16.5 17.5H20.5" />
  </svg>
);

export const StayInDrawingIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 18.8L6.2 14.3L14.3 6.2a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L9.7 17.8L5 18.8z" />
    <path d="M12.8 7.7L16.3 11.2" />
    <rect x="16.5" y="18.2" width="6.5" height="4.8" rx="1" />
    <path d="M18 18.2v-1.2a1.75 1.75 0 0 1 3.5 0v1.2" />
  </svg>
);

export const LockIcon: React.FC<IconProps & { locked?: boolean }> = ({ size = 28, className, locked }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <rect
      x="7"
      y="12.5"
      width="14"
      height="10"
      rx="2"
      fill={locked ? 'currentColor' : 'none'}
      fillOpacity={locked ? 0.14 : 0}
    />
    <path d={locked ? 'M10 12.5V9.5a4 4 0 0 1 8 0v3' : 'M10 12.5V9.5a4 4 0 0 1 7.3-2.2'} />
    <path d="M14 16.2v2.6" />
  </svg>
);

export const EyeIcon: React.FC<IconProps & { hidden?: boolean }> = ({ size = 28, className, hidden }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14s3.8-6.2 10-6.2S24 14 24 14s-3.8 6.2-10 6.2S4 14 4 14z" />
    <circle cx="14" cy="14" r="3" />
    {hidden && <path d="M5 5l18 18" />}
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 8.5h17" />
    <path d="M10.5 8.5V6.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v2" />
    <path d="M8 8.5l1.1 13.2a1.3 1.3 0 0 0 1.3 1.2h7.2a1.3 1.3 0 0 0 1.3-1.2L20 8.5" />
  </svg>
);

export const CandlesIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M10.5 4.5v3.5M10.5 19v4.5" />
    <rect x="8" y="8" width="5" height="11" rx="0.5" fill="none" />
    <path d="M17.5 3.5v5.5M17.5 17.5v5" />
    <rect x="15" y="9" width="5" height="8.5" rx="0.5" fill="currentColor" />
  </svg>
);

export const HollowCandlesIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M10.5 4.5v3.5M10.5 19v4.5" />
    <rect x="8" y="8" width="5" height="11" rx="0.5" />
    <path d="M17.5 3.5v5.5M17.5 17.5v5" />
    <rect x="15" y="9" width="5" height="8.5" rx="0.5" fill="currentColor" fillOpacity="0.25" />
  </svg>
);

export const BarsIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
    <path d="M9.5 5.5v17M6.5 13H9.5M9.5 9.5h3" />
    <path d="M18.5 4.5v18M15.5 9.5H18.5M18.5 16.5h3" />
  </svg>
);

export const LineChartIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 19.5l5.5-7 4.8 3.5 8.7-9.5" />
  </svg>
);

export const AreaChartIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 19.5l5.5-7 4.8 3.5 8.7-9.5V21.5h-19v-2z" fill="currentColor" fillOpacity="0.18" />
    <path d="M4.5 19.5l5.5-7 4.8 3.5 8.7-9.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IndicatorsIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 19.5L10.5 12L15 16L22 7.5" />
    <path d="M6 21.5H22" strokeOpacity="0.45" />
    <circle cx="10.5" cy="12" r="1.35" fill="none" />
    <circle cx="15" cy="16" r="1.35" fill="none" />
  </svg>
);

export const AlertClockIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="14" cy="14.5" r="7.2" />
    <path d="M14 10.7V14.8l2.7 1.6" />
    <path d="M7.2 6.2L4.6 8.6M20.8 6.2l2.6 2.4" />
  </svg>
);

export const Layout1Icon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <rect x="6" y="6" width="16" height="16" rx="2" />
  </svg>
);

export const Layout2VIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <rect x="6" y="6" width="16" height="16" rx="2" />
    <path d="M14 6v16" />
  </svg>
);

export const Layout2HIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <rect x="6" y="6" width="16" height="16" rx="2" />
    <path d="M6 14h16" />
  </svg>
);

export const Layout2x2Icon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <rect x="6" y="6" width="16" height="16" rx="2" />
    <path d="M14 6v16M6 14h16" />
  </svg>
);

export const WatchlistRailIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
    <path d="M6 8h16M6 14h16M6 20h10" />
    <path d="M20.5 17.5v5M18 20h5" />
  </svg>
);

export const ObjectTreeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 5.5l9 4.5-9 4.5-9-4.5 9-4.5z" />
    <path d="M5 14.5l9 4.5 9-4.5M5 19l9 4.5 9-4.5" />
  </svg>
);

export const BinanceMoversIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 15.5l4.8-4.5 3.7 3.2L22 7" />
    <path d="M17.5 7H22v4.5" />
    <path d="M7.5 22v-3.5M12 22v-5M16.5 22v-3M21 22v-6.5" />
  </svg>
);

export const OrderTicketIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9.5 11.8l4.5-4.8 4.5 4.8M14 7v10.5" />
    <path d="M6 21h16" />
  </svg>
);

export const InfoLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.2 20.4L16.8 8.6" />
    <circle cx="5.8" cy="22" r="2" fill="none" />
    <circle cx="18.2" cy="7" r="2" fill="none" />
    <rect x="14.5" y="16" width="9" height="6.5" rx="1.5" />
    <path d="M16.8 18.4h4.4M16.8 20.3h2.8" strokeWidth="1.05" />
  </svg>
);

export const TrendAngleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M8.1 21.5H23.5" />
    <path d="M7.5 20L19.5 8" />
    <path d="M14 21.5A8 8 0 0 0 11.7 15.8" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <circle cx="21" cy="6.5" r="2.1" fill="none" />
  </svg>
);

export const HorizontalRayIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <circle cx="6.5" cy="14" r="2.1" fill="none" />
    <path d="M8.6 14H24.5" />
  </svg>
);

export const CrossLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M14 3.5V11.8M14 16.2V24.5M3.5 14H11.8M16.2 14H24.5" />
    <circle cx="14" cy="14" r="2.2" fill="none" />
  </svg>
);

export const StarIcon: React.FC<IconProps & { filled?: boolean }> = ({
  size = 18,
  className,
  filled = false,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 3.2l2.68 5.43 6 .87-4.34 4.23 1.02 5.97L12 16.88l-5.36 2.82 1.02-5.97-4.34-4.23 6-.87L12 3.2z" />
  </svg>
);

export const FibExtensionIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.8 14.2L12.6 7.5" />
    <path d="M12.2 7.8L9 17.5" />
    <path d="M11 18.5H23.5" />
    <path d="M4.5 14H23.5" strokeOpacity="0.65" />
    <path d="M11 22.5H23.5" />
    <circle cx="5.5" cy="15.5" r="1.9" fill="none" />
    <circle cx="13.5" cy="6" r="1.9" fill="none" />
    <circle cx="8.5" cy="19" r="1.9" fill="none" />
  </svg>
);

export const FibChannelIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M7 15.5L17.5 6.5" />
    <path d="M9.5 19L20.5 9.5" />
    <path d="M12 22.5L23.5 12.5" />
    <circle cx="5.5" cy="16.8" r="1.9" fill="none" />
    <circle cx="19" cy="5.2" r="1.9" fill="none" />
    <circle cx="8.2" cy="20.3" r="1.9" fill="none" />
  </svg>
);

export const FibTimeZoneIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M5.5 5V23" />
    <path d="M10.5 5V23" />
    <path d="M16.5 5V23" />
    <path d="M22.5 5V23" />
    <path d="M6.8 10.5L15.2 17.5" strokeOpacity="0.7" />
    <circle cx="5.5" cy="9.5" r="1.8" fill="none" />
    <circle cx="16.5" cy="18.5" r="1.8" fill="none" />
  </svg>
);

export const FibSpeedFanIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 21.5H23" />
    <path d="M6.5 21.5V5.5" />
    <path d="M13 6V21.5" strokeOpacity="0.55" />
    <path d="M6.5 13H22" strokeOpacity="0.55" />
    <path d="M8 20L19.5 8.5" />
    <path d="M8 20.5L22.5 14" />
    <path d="M7.5 19.5L14 6.5" />
    <circle cx="6.5" cy="21.5" r="1.9" fill="none" />
    <circle cx="21" cy="7" r="1.9" fill="none" />
  </svg>
);

export const FibTrendTimeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 6.5L8.2 17.5" />
    <path d="M10.2 18.8L13.6 15.6" />
    <path d="M15.5 5.5V22.5" />
    <path d="M19 5.5V22.5" />
    <path d="M22.5 5.5V22.5" />
    <circle cx="5.2" cy="5.5" r="1.7" fill="none" />
    <circle cx="8.8" cy="19.5" r="1.7" fill="none" />
    <circle cx="15.2" cy="14.2" r="1.7" fill="none" />
  </svg>
);

export const FibCirclesIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <circle cx="13.5" cy="14.5" r="3" />
    <circle cx="13.5" cy="14.5" r="6" />
    <circle cx="13.5" cy="14.5" r="9.2" />
    <circle cx="19.5" cy="7.5" r="1.8" fill="none" />
  </svg>
);

export const FibSpiralIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 14.5c0-1.2 1-2.2 2.2-2.2 2 0 3.5 1.8 3.5 4 0 3.1-2.7 5.5-6 5.5-4.3 0-7.7-3.6-7.7-8.1 0-5.4 4.4-9.5 10-9.5 1.4 0 2.7.2 3.8.7" />
    <circle cx="14" cy="14.5" r="1.6" fill="none" />
    <circle cx="21.2" cy="5.8" r="1.8" fill="none" />
  </svg>
);

export const FibArcsIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M5 10a9 9 0 0 0 18 0" />
    <path d="M8.2 10a5.8 5.8 0 0 0 11.6 0" />
    <path d="M11.3 10a2.7 2.7 0 0 0 5.4 0" />
    <circle cx="14" cy="10" r="1.5" fill="none" />
    <circle cx="14" cy="19" r="1.7" fill="none" />
  </svg>
);

export const FibWedgeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M6.5 6.5V21.5" />
    <path d="M6.5 21.5H21.5" />
    <path d="M6.5 15.5a6 6 0 0 1 6 6" />
    <path d="M6.5 11.5a10 10 0 0 1 10 10" />
    <path d="M6.5 7.5a14 14 0 0 1 14 14" />
    <circle cx="6.5" cy="5.5" r="1.7" fill="none" />
    <circle cx="6.5" cy="21.5" r="1.7" fill="none" />
    <circle cx="22" cy="21.5" r="1.7" fill="none" />
  </svg>
);

export const PitchfanIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M7 20.5L13.5 6.5" />
    <path d="M7 20.5L18.5 8.5" />
    <path d="M7 20.5L22.5 13" />
    <path d="M7 20.5L22.5 19" />
    <path d="M12.5 10L20.5 16" strokeOpacity="0.65" />
    <circle cx="5.8" cy="21.2" r="1.8" fill="none" />
    <circle cx="11.5" cy="9" r="1.8" fill="none" />
    <circle cx="21.5" cy="17" r="1.8" fill="none" />
  </svg>
);

export const GannBoxIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="16" height="16" rx="0.5" />
    <path d="M11.3 6V22M16.7 6V22M6 11.3H22M6 16.7H22" />
    <circle cx="6" cy="22" r="1.9" fill="none" />
    <circle cx="22" cy="6" r="1.9" fill="none" />
  </svg>
);

export const GannSquareFixedIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="16" height="16" rx="0.5" />
    <path d="M6 22L22 6M6 6L22 22" strokeOpacity="0.7" />
    <path d="M14 6V22M6 14H22" strokeOpacity="0.7" />
    <path d="M6 22A16 16 0 0 1 22 6" strokeOpacity="0.65" />
    <circle cx="6" cy="22" r="1.9" fill="none" />
    <circle cx="22" cy="6" r="1.9" fill="none" />
  </svg>
);

export const GannSquareIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
    <rect x="5.5" y="6.5" width="17" height="15" rx="0.5" />
    <path d="M5.5 21.5L22.5 6.5" />
    <path d="M5.5 21.5L14 6.5M5.5 21.5L22.5 14" strokeOpacity="0.7" />
    <path d="M5.5 14H22.5M14 6.5V21.5" strokeOpacity="0.6" />
    <path d="M5.5 11.5A12 10 0 0 1 18 21.5" strokeOpacity="0.6" />
    <circle cx="5.5" cy="21.5" r="1.9" fill="none" />
    <circle cx="22.5" cy="6.5" r="1.9" fill="none" />
  </svg>
);

export const GannFanIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round">
    <path d="M6.8 20.5L10.5 5.5" />
    <path d="M7.2 20.5L15 6" />
    <path d="M7.5 20.2L20.2 7.5" />
    <path d="M7.5 20.8L22.5 13" />
    <path d="M7.8 21.2L22.5 18.2" />
    <circle cx="6" cy="21.5" r="1.9" fill="none" />
    <circle cx="21.2" cy="6.5" r="1.9" fill="none" />
  </svg>
);

export const LongPositionIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6.5" r="2.1" fill="none" />
    <path d="M8.1 6.5H23" />
    <path d="M5 14H23" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <path d="M8.1 21.5H23" />
    <path d="M12.6 9.3V12.5H15.4" strokeWidth="1.25" />
  </svg>
);

export const ShortPositionIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6.5" r="2.1" fill="none" />
    <path d="M8.1 6.5H23" />
    <path d="M5 14H23" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <path d="M8.1 21.5H23" />
    <path d="M15.4 16.5c0-.7-.6-1.1-1.4-1.1s-1.4.4-1.4 1c0 .7.6.9 1.4 1.1s1.4.4 1.4 1.1c0 .6-.6 1-1.4 1s-1.4-.4-1.4-1.1" strokeWidth="1.15" />
  </svg>
);

export const PriceRangeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 6.5H19.9" />
    <circle cx="22" cy="6.5" r="2.1" fill="none" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <path d="M8.1 21.5H22" />
    <path d="M14 19.5V8.5" />
    <path d="M10.8 11.7L14 8.5L17.2 11.7" />
  </svg>
);

export const DateRangeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 6V19.9" />
    <circle cx="6.5" cy="22" r="2.1" fill="none" />
    <circle cx="21.5" cy="6" r="2.1" fill="none" />
    <path d="M21.5 8.1V22" />
    <path d="M8.5 14H19.5" />
    <path d="M16.3 10.8L19.5 14L16.3 17.2" />
  </svg>
);

export const VolumeProfileIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6" r="1.9" fill="none" />
    <circle cx="6" cy="22" r="1.9" fill="none" />
    <path d="M6 7.9V20.1" />
    <path d="M8.5 8H15" strokeWidth="2" />
    <path d="M8.5 11.2H18.5" strokeWidth="2" />
    <path d="M8.5 14.4H23" strokeWidth="2.1" />
    <path d="M8.5 17.6H17" strokeWidth="2" />
    <path d="M8.5 20.8H13.5" strokeWidth="2" />
  </svg>
);

export const TvSectionChevronRightIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 18 18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    stroke="currentColor"
    strokeWidth="1.45"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M7 4.5L11.5 9L7 13.5" />
  </svg>
);

export const TvSectionChevronDownIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 18 18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    stroke="currentColor"
    strokeWidth="1.45"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4.5 7L9 11.5L13.5 7" />
  </svg>
);

export const TvWatchlistTrashIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 7h14" />
    <path d="M9.5 7V5.4a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7" />
    <path d="M7.2 7l.9 12.1a1.5 1.5 0 0 0 1.5 1.4h4.8a1.5 1.5 0 0 0 1.5-1.4L16.8 7" />
  </svg>
);

export const BrushIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M13.5 13.5L21.6 5.4a1.6 1.6 0 0 1 2.2 2.2l-8.1 8.1" />
    <path d="M12.3 12.3l3.4 3.4" />
    <path d="M14.7 16.7c.7 2.4-.3 4.8-3.2 5.4-2.1.4-4.7-.1-6.5-1.1 1.6-.9 2.3-2.2 2.6-3.9.4-2.4 2.3-4.2 4.7-3.8" />
  </svg>
);

export const HighlighterIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16.2 4.8l7 7-8.4 8.4-7-7 8.4-8.4z" />
    <path d="M9.2 14.6l-3.4 3.4v2.6l2.4 1.6 1.8-.4 2.6-2.6" />
    <path d="M5.8 20.6l-1.8 1.8h6" />
    <path d="M11.6 9.4l7 7" strokeOpacity="0.7" />
  </svg>
);

export const ArrowMarkerIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 20.5l10.2-10.2-2.4-2.4 9.2-2.4-2.4 9.2-2.4-2.4L7.5 22.5l-2-2z" />
  </svg>
);

export const ArrowToolIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6.2" cy="21.8" r="1.7" fill="none" />
    <circle cx="21.8" cy="6.2" r="1.7" fill="none" />
    <path d="M7.5 20.5L20.5 7.5" />
    <path d="M14.2 8.2L20.5 7.5L19.8 13.8" />
  </svg>
);

export const ArrowMarkUpIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 5.5l7.5 8h-4.3v8.5h-6.4v-8.5H6.5L14 5.5z" />
  </svg>
);

export const ArrowMarkDownIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 22.5l7.5-8h-4.3V6h-6.4v8.5H6.5l7.5 8z" />
  </svg>
);

export const RotatedRectangleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15.8 7.2L6.8 16.2" />
    <path d="M18.2 7.2L21.8 10.8" />
    <path d="M21.8 13.2L12.8 22.2" />
    <path d="M10.4 22.2L6.8 18.6" />
    <circle cx="17" cy="6" r="1.65" fill="none" />
    <circle cx="23" cy="12" r="1.65" fill="none" />
    <circle cx="11.6" cy="23.4" r="1.65" fill="none" />
    <circle cx="5.6" cy="17.4" r="1.65" fill="none" />
    <circle cx="11.3" cy="11.7" r="1.35" fill="none" />
    <circle cx="17.3" cy="17.7" r="1.35" fill="none" />
  </svg>
);

export const PathIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.4 19.3L9.8 13.9" />
    <path d="M12 13.9L14.8 16.7" />
    <path d="M17.2 16.4L21.8 9.2" />
    <path d="M18.4 9.5L22.2 8.5L22.6 12.4" />
    <circle cx="5.5" cy="20.7" r="1.65" fill="none" />
    <circle cx="10.8" cy="12.6" r="1.65" fill="none" />
    <circle cx="16.1" cy="17.8" r="1.65" fill="none" />
  </svg>
);

export const CircleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <circle cx="13.5" cy="14" r="8.2" />
    <circle cx="13.5" cy="14" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="21.7" cy="14" r="1.7" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const EllipseIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <ellipse cx="14" cy="14" rx="8.6" ry="5.6" />
    <circle cx="14" cy="8.4" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="14" cy="19.6" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="5.4" cy="14" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.6" cy="14" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const PolylineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.8 18.6L8.2 12.2" />
    <path d="M10.1 10.7L15.6 11.4" />
    <path d="M17.2 10.1L19.4 6.9" />
    <path d="M21 7.6L21.9 13.8" />
    <path d="M20.4 16.4L15.9 18.1" />
    <path d="M15.4 20.1L17.4 22.1" />
    <circle cx="6.4" cy="20.2" r="1.55" fill="none" />
    <circle cx="8.5" cy="10.6" r="1.55" fill="none" />
    <circle cx="17.1" cy="11.6" r="1.55" fill="none" />
    <circle cx="20.2" cy="5.7" r="1.55" fill="none" />
    <circle cx="22.1" cy="15.4" r="1.55" fill="none" />
    <circle cx="14.4" cy="18.8" r="1.55" fill="none" />
    <circle cx="18.5" cy="23.2" r="1.55" fill="none" />
  </svg>
);

export const TriangleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8.8 8.3L20.3 19.8" />
    <path d="M7.6 8.9V19.3" />
    <path d="M9.3 21H19.8" />
    <circle cx="7.6" cy="7.2" r="1.7" fill="none" />
    <circle cx="7.6" cy="21" r="1.7" fill="none" />
    <circle cx="21.5" cy="21" r="1.7" fill="none" />
  </svg>
);

export const ArcIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8.1 19.9L19.9 8.1" />
    <path d="M7.6 19.5C6.8 13.8 10.6 9.3 16.2 8.2" />
    <path d="M18.6 7.8L19.6 7.6" />
    <circle cx="6.8" cy="21.1" r="1.65" fill="none" />
    <circle cx="21.1" cy="6.8" r="1.65" fill="none" />
    <circle cx="11.2" cy="11.2" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const CurveIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <path d="M6.6 19.8C7.4 13.6 11.4 9.2 19.7 8.1" />
    <circle cx="6.4" cy="21.5" r="1.65" fill="none" />
    <circle cx="21.4" cy="7.8" r="1.65" fill="none" />
    <circle cx="11.2" cy="11.4" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const DoubleCurveIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <path d="M7 11.5C6.2 5.4 14.5 5 14 14C13.5 23 21.8 22.6 21 16.5" />
    <circle cx="7.4" cy="13.2" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="20.6" cy="14.8" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="14" cy="14" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const XabcdPatternIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.4 18.6L9.4 9.6L14 15.2L19.6 7.4L22.2 19.6" />
    <path d="M7 19.6L13 16.4M10.8 8.8L18.4 7.3M15.4 16.5L20.8 19.8" strokeDasharray="1.6 1.5" opacity="0.7" />
    <circle cx="5.8" cy="20" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="9.6" cy="8.2" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="14" cy="16.2" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.8" cy="6.6" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.4" cy="20.8" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const CypherPatternIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.4 18.6L9.4 9.6L14 15.2L19.6 6.8L22.2 18.2" />
    <path d="M7.2 19.1L12.6 16M10.8 8.8L18.2 6.8M6.9 19.6L20.9 19.1" strokeDasharray="1.6 1.5" opacity="0.7" />
    <circle cx="5.8" cy="20" r="1.55" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="9.6" cy="8.2" r="1.55" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="14" cy="16.1" r="1.55" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.8" cy="6.2" r="1.55" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.4" cy="19.6" r="1.55" fill="var(--tv-bg-elevated, #131722)" />
    <text x="14" y="24.2" textAnchor="middle" fontSize="6.4" fontWeight="700" fill="currentColor" stroke="none" fontFamily="sans-serif">C</text>
  </svg>
);

export const HeadAndShouldersIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.8 18.2L8.4 11.4L11.2 17.8L14 6.8L16.8 17.8L19.6 11.4L23.2 18.2" />
    <path d="M4.2 18.2L23.8 18.2" strokeDasharray="1.8 1.5" opacity="0.75" />
    <circle cx="4.8" cy="18.2" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="8.4" cy="11.2" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="11.2" cy="18.2" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="14" cy="6.6" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="16.8" cy="18.2" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.6" cy="11.2" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="23.2" cy="18.2" r="1.45" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const AbcdPatternIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.8 18.8L10.8 7.8L16.8 19.6L21.4 8.6" />
    <path d="M7.8 19.2L15.6 19.6M12.2 7.8L20 8.5" strokeDasharray="1.7 1.5" opacity="0.7" />
    <circle cx="6.5" cy="19.8" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="10.8" cy="7.2" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="17" cy="20.4" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="21.6" cy="8" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const TrianglePatternIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.2 7.4L22.2 13.8L6.2 20.6Z" opacity="0.55" />
    <path d="M6.2 7.4L10.2 18.8L15.2 11.2L22.2 13.8" />
    <circle cx="6.2" cy="7.4" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="6.2" cy="20.6" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="15.2" cy="11.2" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.2" cy="13.8" r="1.6" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const ThreeDrivesPatternIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.8 17.8L7.4 10.6L10.2 16.4L13.4 8.2L16.2 15.2L19.4 6.6L22.8 19.6" />
    <path d="M5.6 17.6L9.4 16.6M8.2 10.2L12.6 8.4M11.2 16.2L15.4 15.4M14.2 8L18.4 6.8" strokeDasharray="1.4 1.3" opacity="0.7" />
    <circle cx="4.8" cy="18.4" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="7.4" cy="10.2" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="10.2" cy="16.8" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="13.4" cy="7.8" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="16.2" cy="15.4" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.4" cy="6.2" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.8" cy="20.2" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const ElliottImpulseIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 21L9.5 14.2L12.5 17.4L17 9.8L19.5 12.6L22.8 7.6" />
    <circle cx="5.2" cy="21.4" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="9.5" cy="14" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="12.5" cy="17.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="17" cy="9.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.5" cy="12.8" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.8" cy="7.4" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <text x="8.8" y="9.5" fontSize="6.5" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">1</text>
    <text x="16" y="7.2" fontSize="6.5" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">5</text>
  </svg>
);

export const ElliottCorrectionIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.8 18.8L10.8 12.8L15.4 17.8L21.8 9.2" />
    <circle cx="5.5" cy="19.2" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="10.8" cy="12.6" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="15.4" cy="18.2" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22" cy="9" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <text x="8.2" y="9.2" fontSize="6.5" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">A</text>
    <text x="16.2" y="9.2" fontSize="6.5" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">C</text>
  </svg>
);

export const ElliottTriangleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.8 19.6L9.4 12.2L13.2 18.4L16.6 13L19.6 16.4L22.4 13.8" />
    <path d="M9.4 12.2L22.4 13.8M13.2 18.4L19.6 16.4" strokeDasharray="1.5 1.4" opacity="0.65" />
    <circle cx="5.5" cy="20" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="9.4" cy="12" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="13.2" cy="18.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="16.6" cy="12.8" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.6" cy="16.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.4" cy="13.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <text x="7.8" y="9.2" fontSize="6.5" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">A</text>
    <text x="16" y="9.2" fontSize="6.5" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">E</text>
  </svg>
);

export const ElliottDoubleComboIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.8 18.8L10.8 12.8L15.4 17.8L21.8 9.2" />
    <circle cx="5.5" cy="19.2" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="10.8" cy="12.6" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="15.4" cy="18.2" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22" cy="9" r="1.5" fill="var(--tv-bg-elevated, #131722)" />
    <text x="6.8" y="9.2" fontSize="6.4" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">W</text>
    <text x="16" y="9.2" fontSize="6.4" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">Y</text>
  </svg>
);

export const ElliottTripleComboIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 21L9.5 14.2L12.5 17.4L17 9.8L19.5 12.6L22.8 7.6" />
    <circle cx="5.2" cy="21.4" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="9.5" cy="14" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="12.5" cy="17.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="17" cy="9.6" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="19.5" cy="12.8" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="22.8" cy="7.4" r="1.4" fill="var(--tv-bg-elevated, #131722)" />
    <text x="6.8" y="9.2" fontSize="6.4" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">W</text>
    <text x="16.2" y="7.4" fontSize="6.4" fontWeight="600" fill="currentColor" stroke="none" fontFamily="sans-serif">Z</text>
  </svg>
);

export const CyclicLinesIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <path d="M6.5 6V22" />
    <path d="M11.5 6V22" />
    <path d="M16.5 6V22" />
    <path d="M21.5 6V22" />
    <circle cx="6.5" cy="15.5" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="11.5" cy="11.5" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const TimeCyclesIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <path d="M4.5 11.5C6.5 11.5 9.2 13.6 9.2 17.5C9.2 13.6 11.9 11.5 14 11.5C16.1 11.5 18.8 13.6 18.8 17.5C18.8 13.6 21.5 11.5 23.5 11.5" />
    <circle cx="9.2" cy="18.2" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="18.8" cy="18.2" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);

export const SineLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <path d="M5.5 16.5C7 9.5 10.5 6 12.2 6C14 6 14 22 17.8 22C20.2 22 21.8 16.5 22.8 12" />
    <circle cx="10.4" cy="6.8" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
    <circle cx="17.6" cy="21.2" r="1.65" fill="var(--tv-bg-elevated, #131722)" />
  </svg>
);
