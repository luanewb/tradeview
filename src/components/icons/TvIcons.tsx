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

export const CrosshairIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M14 4.5V10.5M14 17.5V23.5M4.5 14H10.5M17.5 14H23.5" />
  </svg>
);

export const TrendLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M7.5 20.5L20.5 7.5" />
    <circle cx="6" cy="22" r="2.1" fill="none" />
    <circle cx="22" cy="6" r="2.1" fill="none" />
  </svg>
);

export const RayIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M7.5 20.5L12.5 15.5M15.5 12.5L23.5 4.5" />
    <circle cx="6" cy="22" r="2.1" fill="none" />
    <circle cx="14" cy="14" r="2.1" fill="none" />
  </svg>
);

export const ExtendedLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M3.5 24.5L8 20M11 17L17 11M20 8L24.5 3.5" />
    <circle cx="9.5" cy="18.5" r="2.1" fill="none" />
    <circle cx="18.5" cy="9.5" r="2.1" fill="none" />
  </svg>
);

export const HorizontalLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M3.5 14H11.9M16.1 14H24.5" />
    <circle cx="14" cy="14" r="2.1" fill="none" />
  </svg>
);

export const VerticalLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M14 3.5V11.9M14 16.1V24.5" />
    <circle cx="14" cy="14" r="2.1" fill="none" />
  </svg>
);

export const FibRetracementIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M4 6.5H24" />
    <path d="M4 11.5H19.4" />
    <path d="M4 16.5H24" />
    <path d="M8.6 21.5H24" />
    <circle cx="21.5" cy="11.5" r="2.1" fill="none" />
    <circle cx="6.5" cy="21.5" r="2.1" fill="none" />
  </svg>
);

export const RectangleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8.1 7.5H22V18.4" />
    <path d="M6 9.6V20.5H19.9" />
    <circle cx="6" cy="7.5" r="2.1" fill="none" />
    <circle cx="22" cy="20.5" r="2.1" fill="none" />
  </svg>
);

export const TextToolIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.5 8.5V6.5H20.5V8.5" />
    <path d="M14 6.5V21.5" />
    <path d="M11 21.5H17" />
  </svg>
);

export const MeasureIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(-45 14 14)">
      <rect x="3.5" y="10.5" width="21" height="7" rx="1.2" />
      <path d="M7 10.5V13.1M10.5 10.5V12.3M14 10.5V13.1M17.5 10.5V12.3M21 10.5V13.1" />
    </g>
  </svg>
);

export const MagnetIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.5 22V12.5a6.5 6.5 0 0 1 13 0V22h-4V12.5a2.5 2.5 0 0 0-5 0V22h-4z" />
    <path d="M7.5 17.5H11.5M16.5 17.5H20.5" />
  </svg>
);

export const StayInDrawingIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 18.8L6.2 14.3L14.3 6.2a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L9.7 17.8L5 18.8z" />
    <path d="M12.8 7.7L16.3 11.2" />
    <rect x="16.5" y="18.2" width="6.5" height="4.8" rx="1" />
    <path d="M18 18.2v-1.2a1.75 1.75 0 0 1 3.5 0v1.2" />
  </svg>
);

export const LockIcon: React.FC<IconProps & { locked?: boolean }> = ({ size = 28, className, locked }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14s3.8-6.2 10-6.2S24 14 24 14s-3.8 6.2-10 6.2S4 14 4 14z" />
    <circle cx="14" cy="14" r="3" />
    {hidden && <path d="M5 5l18 18" />}
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 8.5h17" />
    <path d="M10.5 8.5V6.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v2" />
    <path d="M8 8.5l1.1 13.2a1.3 1.3 0 0 0 1.3 1.2h7.2a1.3 1.3 0 0 0 1.3-1.2L20 8.5" />
  </svg>
);

export const CandlesIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <path d="M9.5 4.5v3.5M9.5 19v4.5" />
    <rect x="6.8" y="8" width="5.4" height="11" rx="0.6" fill="currentColor" fillOpacity="0.2" />
    <path d="M18.5 3.5v5.5M18.5 17.5v5" />
    <rect x="15.8" y="9" width="5.4" height="8.5" rx="0.6" fill="currentColor" />
  </svg>
);

export const HollowCandlesIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <path d="M9.5 4.5v3.5M9.5 19v4.5" />
    <rect x="6.8" y="8" width="5.4" height="11" rx="0.6" />
    <path d="M18.5 3.5v5.5M18.5 17.5v5" />
    <rect x="15.8" y="9" width="5.4" height="8.5" rx="0.6" fill="currentColor" />
  </svg>
);

export const BarsIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
    <path d="M9 5.5v17M6 13H9M9 9.5h3" />
    <path d="M19 4.5v18M16 9.5H19M19 16.5h3" />
  </svg>
);

export const LineChartIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5l5.8-7.5 5 3.8 9.2-9.8" />
  </svg>
);

export const AreaChartIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 19.5l5.8-7.5 5 3.8 9.2-9.8V21.5H4v-2z" fill="currentColor" fillOpacity="0.22" />
    <path d="M4 19.5l5.8-7.5 5 3.8 9.2-9.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IndicatorsIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.5 17.5l4.8-6.5 4.2 4.8L18.5 6.5l6 5.5" />
    <path d="M4.5 22.5h19" strokeOpacity="0.45" />
  </svg>
);

export const AlertClockIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="14" cy="14.5" r="7.5" />
    <path d="M14 10.5V15l3 1.8" />
    <path d="M6.5 6L4 8.5M21.5 6L24 8.5" />
  </svg>
);

export const Layout1Icon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className={className}>
    <rect x="3" y="4" width="18" height="16" rx="1.8" />
  </svg>
);

export const Layout2VIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className={className}>
    <rect x="3" y="4" width="18" height="16" rx="1.8" />
    <path d="M12 4v16" />
  </svg>
);

export const Layout2HIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className={className}>
    <rect x="3" y="4" width="18" height="16" rx="1.8" />
    <path d="M3 12h18" />
  </svg>
);

export const Layout2x2Icon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className={className}>
    <rect x="3" y="4" width="18" height="16" rx="1.8" />
    <path d="M12 4v16M3 12h18" />
  </svg>
);

export const WatchlistRailIcon: React.FC<IconProps> = ({ size = 26, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
    <path d="M5.5 7.5h17M5.5 13.5h17M5.5 19.5h10.5" />
    <path d="M20.5 17v5.5M17.8 19.75h5.5" />
  </svg>
);

export const ObjectTreeIcon: React.FC<IconProps> = ({ size = 26, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 5l9.5 4.7-9.5 4.7-9.5-4.7L14 5z" />
    <path d="M4.5 14.3l9.5 4.7 9.5-4.7M4.5 18.8l9.5 4.7 9.5-4.7" />
  </svg>
);

export const OrderTicketIcon: React.FC<IconProps> = ({ size = 26, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 12l5-5.2 5 5.2M14 6.8v11.5" />
    <path d="M5.5 21.5h17" />
  </svg>
);

export const InfoLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.2 20.4L16.8 8.6" />
    <circle cx="5.8" cy="22" r="2" fill="none" />
    <circle cx="18.2" cy="7" r="2" fill="none" />
    <rect x="14.5" y="16" width="9" height="6.5" rx="1.5" />
    <path d="M16.8 18.4h4.4M16.8 20.3h2.8" strokeWidth="1.15" />
  </svg>
);

export const TrendAngleIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <path d="M8.1 21.5H23.5" />
    <path d="M7.5 20L19.5 8" />
    <path d="M14 21.5A8 8 0 0 0 11.7 15.8" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <circle cx="21" cy="6.5" r="2.1" fill="none" />
  </svg>
);

export const HorizontalRayIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
    <circle cx="6.5" cy="14" r="2.1" fill="none" />
    <path d="M8.6 14H24.5" />
  </svg>
);

export const CrossLineIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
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
    strokeWidth="1.65"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 3.2l2.68 5.43 6 .87-4.34 4.23 1.02 5.97L12 16.88l-5.36 2.82 1.02-5.97-4.34-4.23 6-.87L12 3.2z" />
  </svg>
);
