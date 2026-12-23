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

export const TvLogoIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg width={size} height={Math.round(size * 0.72)} viewBox="0 0 36 26" fill="none" className={className}>
    <path d="M14 22H7V11H2V5h12v17z" fill="currentColor" />
    <circle cx="19.5" cy="8.5" r="3.5" fill="currentColor" />
    <path d="M24 22h-6.2l7-17H31l-7 17z" fill="currentColor" />
  </svg>
);

export const CrosshairIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <path d="M14 4v7M14 17v7M4 14h7M17 14h7" strokeLinecap="round" strokeDasharray="1.5 2" />
    <circle cx="14" cy="14" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const TrendLineIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M7.5 20.5L20.5 7.5" strokeLinecap="round" />
    <circle cx="6.5" cy="21.5" r="2" fill="var(--tv-bg-panel)" />
    <circle cx="21.5" cy="6.5" r="2" fill="var(--tv-bg-panel)" />
  </svg>
);

export const RayIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M7.5 20.5L23 5" strokeLinecap="round" />
    <circle cx="6.5" cy="21.5" r="2" fill="var(--tv-bg-panel)" />
    <circle cx="15" cy="13" r="1.8" fill="var(--tv-bg-panel)" />
  </svg>
);

export const ExtendedLineIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M4 24L24 4" strokeLinecap="round" />
    <circle cx="10" cy="18" r="1.8" fill="var(--tv-bg-panel)" />
    <circle cx="18" cy="10" r="1.8" fill="var(--tv-bg-panel)" />
  </svg>
);

export const HorizontalLineIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M4 14h20" strokeLinecap="round" />
    <circle cx="14" cy="14" r="2" fill="var(--tv-bg-panel)" />
  </svg>
);

export const VerticalLineIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M14 4v20" strokeLinecap="round" />
    <circle cx="14" cy="14" r="2" fill="var(--tv-bg-panel)" />
  </svg>
);

export const FibRetracementIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <path d="M4 7h20M4 12h20M4 16.5h20M4 21h20" strokeLinecap="round" />
    <circle cx="7" cy="7" r="1.7" fill="var(--tv-bg-panel)" />
    <circle cx="21" cy="21" r="1.7" fill="var(--tv-bg-panel)" />
  </svg>
);

export const RectangleIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <rect x="6" y="8" width="16" height="12" rx="0.5" fill="currentColor" fillOpacity="0.1" />
    <circle cx="6" cy="8" r="1.8" fill="var(--tv-bg-panel)" />
    <circle cx="22" cy="20" r="1.8" fill="var(--tv-bg-panel)" />
  </svg>
);

export const TextToolIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M8 7h12v2.2h-4.8V21h-2.4V9.2H8V7z" fill="currentColor" />
  </svg>
);

export const MeasureIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <path d="M6.5 17.5L17.5 6.5l4 4L10.5 21.5l-4-4z" />
    <path d="M14.5 9.5l2 2M12 12l1.4 1.4M9.5 14.5l2 2" strokeLinecap="round" />
  </svg>
);

export const MagnetIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3">
    <path d="M9 7v6a5 5 0 0010 0V7" strokeLinecap="round" />
    <path d="M9 7h3v3H9V7zM16 7h3v3h-3V7z" fill="currentColor" stroke="none" />
  </svg>
);

export const StayInDrawingIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <path d="M6 19l1.2-4.2 8.6-8.6 3 3-8.6 8.6L6 19z" />
    <rect x="15" y="16" width="6" height="5" rx="1" fill="var(--tv-bg-panel)" />
    <path d="M16.5 16v-1.2a1.5 1.5 0 013 0V16" />
  </svg>
);

export const LockIcon: React.FC<IconProps & { locked?: boolean }> = ({ size = 22, className, locked }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <rect x="8" y="12.5" width="12" height="9" rx="1.5" fill={locked ? 'currentColor' : 'none'} fillOpacity={locked ? 0.18 : 0} />
    <path d={locked ? 'M10.5 12.5V10a3.5 3.5 0 017 0v2.5' : 'M10.5 12.5V10a3.5 3.5 0 016.6-1.6'} strokeLinecap="round" />
    <circle cx="14" cy="17" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

export const EyeIcon: React.FC<IconProps & { hidden?: boolean }> = ({ size = 22, className, hidden }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M4.5 14s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6z" />
    <circle cx="14" cy="14" r="2.6" />
    {hidden && <path d="M6 6l16 16" strokeLinecap="round" />}
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M6.5 8.5h15M11 6h6M8.5 8.5l.8 12.5h9.4l.8-12.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 11.5v6M16 11.5v6" strokeLinecap="round" />
  </svg>
);

export const CandlesIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <path d="M9.5 5v3M9.5 19v4" strokeLinecap="round" />
    <rect x="7" y="8" width="5" height="11" rx="0.5" fill="currentColor" fillOpacity="0.18" />
    <path d="M18.5 4v5M18.5 17v5" strokeLinecap="round" />
    <rect x="16" y="9" width="5" height="8" rx="0.5" fill="currentColor" />
  </svg>
);

export const HollowCandlesIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.2">
    <path d="M9.5 5v3M9.5 19v4" strokeLinecap="round" />
    <rect x="7" y="8" width="5" height="11" rx="0.5" />
    <path d="M18.5 4v5M18.5 17v5" strokeLinecap="round" />
    <rect x="16" y="9" width="5" height="8" rx="0.5" fill="currentColor" />
  </svg>
);

export const BarsIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <path d="M9 6v16M6.5 13H9M9 10h2.5" />
    <path d="M19 5v17M16.5 10H19M19 16h2.5" />
  </svg>
);

export const LineChartIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 19l5.5-7 5 3.5 8.5-9" />
  </svg>
);

export const AreaChartIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4.5 19l5.5-7 5 3.5 8.5-9V21h-19v-2z" fill="currentColor" fillOpacity="0.2" />
    <path d="M4.5 19l5.5-7 5 3.5 8.5-9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IndicatorsIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M4 17l4.5-6 4 4.5L18.5 7 24 12" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5 22h18" strokeOpacity="0.4" strokeLinecap="round" />
  </svg>
);

export const AlertClockIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <circle cx="14" cy="14.5" r="7.5" />
    <path d="M14 10.5V15l3 1.8" />
    <path d="M6.5 6.5L4.5 8.5M21.5 6.5l2 2" />
  </svg>
);

export const Layout1Icon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.3" className={className}>
    <rect x="3" y="4" width="16" height="14" rx="1.5" />
  </svg>
);

export const Layout2VIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.3" className={className}>
    <rect x="3" y="4" width="16" height="14" rx="1.5" />
    <path d="M11 4v14" />
  </svg>
);

export const Layout2HIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.3" className={className}>
    <rect x="3" y="4" width="16" height="14" rx="1.5" />
    <path d="M3 11h16" />
  </svg>
);

export const Layout2x2Icon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.3" className={className}>
    <rect x="3" y="4" width="16" height="14" rx="1.5" />
    <path d="M11 4v14M3 11h16" />
  </svg>
);

export const WatchlistRailIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <path d="M6 8h16M6 14h16M6 20h10" />
    <path d="M20 18v5M17.5 20.5h5" strokeOpacity="0.9" />
  </svg>
);

export const ObjectTreeIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
    <path d="M14 5l9 4.5-9 4.5-9-4.5L14 5z" />
    <path d="M5 14l9 4.5 9-4.5M5 18.5L14 23l9-4.5" strokeLinecap="round" />
  </svg>
);

export const OrderTicketIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
    <path d="M9 12l5-5 5 5M14 7v11" />
    <path d="M6 21h16" />
  </svg>
);

export const InfoLineIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M6.5 19.5L17.5 6.5" strokeLinecap="round" />
    <circle cx="5.5" cy="20.5" r="1.9" fill="var(--tv-bg-panel)" />
    <circle cx="18.5" cy="5.5" r="1.9" fill="var(--tv-bg-panel)" />
    <rect x="14.5" y="15.5" width="8.5" height="6.5" rx="1.6" fill="var(--tv-bg-panel)" />
  </svg>
);

export const TrendAngleIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M5.5 20.5H23" strokeLinecap="round" />
    <path d="M6.5 19.5L19.5 6.5" strokeLinecap="round" />
    <path d="M13 20.5a7.5 7.5 0 00-2.2-5.3" strokeLinecap="round" />
    <circle cx="5.5" cy="20.5" r="1.9" fill="var(--tv-bg-panel)" />
    <circle cx="20.5" cy="5.5" r="1.9" fill="var(--tv-bg-panel)" />
  </svg>
);

export const HorizontalRayIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M8.5 14H23.5" strokeLinecap="round" />
    <circle cx="6.5" cy="14" r="2" fill="var(--tv-bg-panel)" />
  </svg>
);

export const CrossLineIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25">
    <path d="M14 4v7.8M14 16.2V24M4 14h7.8M16.2 14H24" strokeLinecap="round" />
    <circle cx="14" cy="14" r="2.1" fill="var(--tv-bg-panel)" />
  </svg>
);

export const StarIcon: React.FC<IconProps & { filled?: boolean }> = ({
  size = 15,
  className,
  filled = false,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 3.2l2.68 5.43 6 .87-4.34 4.23 1.02 5.97L12 16.88l-5.36 2.82 1.02-5.97-4.34-4.23 6-.87L12 3.2z" />
  </svg>
);

