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

export const FibExtensionIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <path d="M7 15.5L17.5 6.5" />
    <path d="M9.5 19L20.5 9.5" />
    <path d="M12 22.5L23.5 12.5" />
    <circle cx="5.5" cy="16.8" r="1.9" fill="none" />
    <circle cx="19" cy="5.2" r="1.9" fill="none" />
    <circle cx="8.2" cy="20.3" r="1.9" fill="none" />
  </svg>
);

export const FibTimeZoneIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <circle cx="13.5" cy="14.5" r="3" />
    <circle cx="13.5" cy="14.5" r="6" />
    <circle cx="13.5" cy="14.5" r="9.2" />
    <circle cx="19.5" cy="7.5" r="1.8" fill="none" />
  </svg>
);

export const FibSpiralIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 14.5c0-1.2 1-2.2 2.2-2.2 2 0 3.5 1.8 3.5 4 0 3.1-2.7 5.5-6 5.5-4.3 0-7.7-3.6-7.7-8.1 0-5.4 4.4-9.5 10-9.5 1.4 0 2.7.2 3.8.7" />
    <circle cx="14" cy="14.5" r="1.6" fill="none" />
    <circle cx="21.2" cy="5.8" r="1.8" fill="none" />
  </svg>
);

export const FibArcsIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
    <path d="M5 10a9 9 0 0 0 18 0" />
    <path d="M8.2 10a5.8 5.8 0 0 0 11.6 0" />
    <path d="M11.3 10a2.7 2.7 0 0 0 5.4 0" />
    <circle cx="14" cy="10" r="1.5" fill="none" />
    <circle cx="14" cy="19" r="1.7" fill="none" />
  </svg>
);

export const FibWedgeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="16" height="16" rx="0.5" />
    <path d="M11.3 6V22M16.7 6V22M6 11.3H22M6 16.7H22" />
    <circle cx="6" cy="22" r="1.9" fill="none" />
    <circle cx="22" cy="6" r="1.9" fill="none" />
  </svg>
);

export const GannSquareFixedIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="16" height="16" rx="0.5" />
    <path d="M6 22L22 6M6 6L22 22" strokeOpacity="0.7" />
    <path d="M14 6V22M6 14H22" strokeOpacity="0.7" />
    <path d="M6 22A16 16 0 0 1 22 6" strokeOpacity="0.65" />
    <circle cx="6" cy="22" r="1.9" fill="none" />
    <circle cx="22" cy="6" r="1.9" fill="none" />
  </svg>
);

export const GannSquareIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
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
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6.5" r="2.1" fill="none" />
    <path d="M8.1 6.5H23" />
    <path d="M5 14H23" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <path d="M8.1 21.5H23" />
    <path d="M12.6 9.3V12.5H15.4" strokeWidth="1.4" />
  </svg>
);

export const ShortPositionIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6.5" r="2.1" fill="none" />
    <path d="M8.1 6.5H23" />
    <path d="M5 14H23" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <path d="M8.1 21.5H23" />
    <path d="M15.4 16.5c0-.7-.6-1.1-1.4-1.1s-1.4.4-1.4 1c0 .7.6.9 1.4 1.1s1.4.4 1.4 1.1c0 .6-.6 1-1.4 1s-1.4-.4-1.4-1.1" strokeWidth="1.3" />
  </svg>
);

export const PriceRangeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 6.5H19.9" />
    <circle cx="22" cy="6.5" r="2.1" fill="none" />
    <circle cx="6" cy="21.5" r="2.1" fill="none" />
    <path d="M8.1 21.5H22" />
    <path d="M14 19.5V8.5" />
    <path d="M10.8 11.7L14 8.5L17.2 11.7" />
  </svg>
);

export const DateRangeIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 6V19.9" />
    <circle cx="6.5" cy="22" r="2.1" fill="none" />
    <circle cx="21.5" cy="6" r="2.1" fill="none" />
    <path d="M21.5 8.1V22" />
    <path d="M8.5 14H19.5" />
    <path d="M16.3 10.8L19.5 14L16.3 17.2" />
  </svg>
);

export const VolumeProfileIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg {...baseProps(size, className)} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6" r="1.9" fill="none" />
    <circle cx="6" cy="22" r="1.9" fill="none" />
    <path d="M6 7.9V20.1" />
    <path d="M8.5 8H15" strokeWidth="2.1" />
    <path d="M8.5 11.2H18.5" strokeWidth="2.1" />
    <path d="M8.5 14.4H23" strokeWidth="2.3" />
    <path d="M8.5 17.6H17" strokeWidth="2.1" />
    <path d="M8.5 20.8H13.5" strokeWidth="2.1" />
  </svg>
);
