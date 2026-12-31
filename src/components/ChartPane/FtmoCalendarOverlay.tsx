import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { IChartApi } from 'lightweight-charts';
import { INTERVAL_SECONDS } from '../../constants/defaults';
import type { FtmoEventItem } from '../../services/marketIntel';
import type { Candle, Interval, ThemeMode } from '../../types/trading';
import { findFirstCandleAtOrAfter, findLastCandleAtOrBefore, timeToXCoord } from './drawingGeometry';

interface FtmoCalendarOverlayProps {
  chart: IChartApi | null;
  candlesRef: React.MutableRefObject<Candle[]>;
  events: FtmoEventItem[];
  interval: Interval;
  theme: ThemeMode;
  effectiveTimezone: string;
  chartInsets: { right: number; bottom: number };
  paneWidth: number;
  enabled: boolean;
}

interface EventCluster {
  key: string;
  x: number;
  time: number;
  events: FtmoEventItem[];
  currencies: string[];
}

export const CurrencyFlagIcon: React.FC<{ currency: string; size?: number }> = React.memo(({
  currency,
  size = 18,
}) => {
  const cur = currency.toUpperCase();
  const rawId = useId();
  const id = `flag-${cur}-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="block shrink-0 rounded-full"
      aria-label={cur}
    >
      <defs>
        <clipPath id={id}>
          <circle cx="12" cy="12" r="12" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        {cur === 'USD' && (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <rect y="0" width="24" height="2.4" fill="#B22234" />
            <rect y="4.8" width="24" height="2.4" fill="#B22234" />
            <rect y="9.6" width="24" height="2.4" fill="#B22234" />
            <rect y="14.4" width="24" height="2.4" fill="#B22234" />
            <rect y="19.2" width="24" height="2.4" fill="#B22234" />
            <rect width="11.5" height="12" fill="#3C3B6E" />
            <circle cx="3" cy="3" r="0.9" fill="#FFFFFF" />
            <circle cx="6.2" cy="3" r="0.9" fill="#FFFFFF" />
            <circle cx="9.2" cy="3" r="0.9" fill="#FFFFFF" />
            <circle cx="4.6" cy="6" r="0.9" fill="#FFFFFF" />
            <circle cx="7.8" cy="6" r="0.9" fill="#FFFFFF" />
            <circle cx="3" cy="9" r="0.9" fill="#FFFFFF" />
            <circle cx="6.2" cy="9" r="0.9" fill="#FFFFFF" />
            <circle cx="9.2" cy="9" r="0.9" fill="#FFFFFF" />
          </>
        )}
        {cur === 'EUR' && (
          <>
            <rect width="24" height="24" fill="#003399" />
            <circle cx="12" cy="5.5" r="1" fill="#FFCC00" />
            <circle cx="16.6" cy="7.4" r="1" fill="#FFCC00" />
            <circle cx="18.5" cy="12" r="1" fill="#FFCC00" />
            <circle cx="16.6" cy="16.6" r="1" fill="#FFCC00" />
            <circle cx="12" cy="18.5" r="1" fill="#FFCC00" />
            <circle cx="7.4" cy="16.6" r="1" fill="#FFCC00" />
            <circle cx="5.5" cy="12" r="1" fill="#FFCC00" />
            <circle cx="7.4" cy="7.4" r="1" fill="#FFCC00" />
          </>
        )}
        {cur === 'GBP' && (
          <>
            <rect width="24" height="24" fill="#012169" />
            <path d="M0 0L24 24M24 0L0 24" stroke="#FFFFFF" strokeWidth="4.2" />
            <path d="M0 0L24 24M24 0L0 24" stroke="#C8102E" strokeWidth="2" />
            <path d="M12 0V24M0 12H24" stroke="#FFFFFF" strokeWidth="6" />
            <path d="M12 0V24M0 12H24" stroke="#C8102E" strokeWidth="3.2" />
          </>
        )}
        {cur === 'CAD' && (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <rect width="6" height="24" fill="#FF0000" />
            <rect x="18" width="6" height="24" fill="#FF0000" />
            <path d="M12 6l1.1 2.7 2.4-.7-.8 2.4 2.2 1.1-1.9 1.6.5 1.8-2.8-.4V17h-1.4v-2.5l-2.8.4.5-1.8-1.9-1.6 2.2-1.1-.8-2.4 2.4.7z" fill="#FF0000" />
          </>
        )}
        {cur === 'AUD' && (
          <>
            <rect width="24" height="24" fill="#00008B" />
            <rect width="12" height="11" fill="#012169" />
            <path d="M0 0L12 11M12 0L0 11" stroke="#FFFFFF" strokeWidth="2" />
            <path d="M6 0V11M0 5.5H12" stroke="#FFFFFF" strokeWidth="3" />
            <path d="M6 0V11M0 5.5H12" stroke="#C8102E" strokeWidth="1.5" />
            <circle cx="17.5" cy="7" r="1.1" fill="#FFFFFF" />
            <circle cx="19.5" cy="12" r="1.1" fill="#FFFFFF" />
            <circle cx="16.5" cy="16.5" r="1.3" fill="#FFFFFF" />
            <circle cx="6.5" cy="17" r="1.6" fill="#FFFFFF" />
          </>
        )}
        {cur === 'NZD' && (
          <>
            <rect width="24" height="24" fill="#00247D" />
            <rect width="12" height="11" fill="#012169" />
            <path d="M0 0L12 11M12 0L0 11" stroke="#FFFFFF" strokeWidth="2" />
            <path d="M6 0V11M0 5.5H12" stroke="#FFFFFF" strokeWidth="3" />
            <path d="M6 0V11M0 5.5H12" stroke="#C8102E" strokeWidth="1.5" />
            <circle cx="17.5" cy="7" r="1.3" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
            <circle cx="20" cy="11.5" r="1.2" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
            <circle cx="15.5" cy="11.5" r="1.1" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
            <circle cx="17.5" cy="17" r="1.4" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          </>
        )}
        {cur === 'JPY' && (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <circle cx="12" cy="12" r="5.5" fill="#BC002D" />
          </>
        )}
        {cur === 'CHF' && (
          <>
            <rect width="24" height="24" fill="#D52B1E" />
            <rect x="10" y="5" width="4" height="14" fill="#FFFFFF" />
            <rect x="5" y="10" width="14" height="4" fill="#FFFFFF" />
          </>
        )}
      </g>
    </svg>
  );
});

const eventTimeFmtCache = new Map<string, Intl.DateTimeFormat>();
const clockFmtCache = new Map<string, Intl.DateTimeFormat>();

function getEventTimeFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = eventTimeFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('vi-VN', {
      timeZone: tz,
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    if (eventTimeFmtCache.size >= 32) eventTimeFmtCache.clear();
    eventTimeFmtCache.set(tz, fmt);
  }
  return fmt;
}

function getClockFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = clockFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    if (clockFmtCache.size >= 32) clockFmtCache.clear();
    clockFmtCache.set(tz, fmt);
  }
  return fmt;
}

export function formatEventTimeInTz(unixSec: number, timezone: string): string {
  try {
    const tz = timezone === 'exchange' ? 'UTC' : timezone;
    return getEventTimeFormatter(tz).format(new Date(unixSec * 1000));
  } catch {
    return new Date(unixSec * 1000).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatClockInTz(unixSec: number, timezone: string): string {
  try {
    const tz = timezone === 'exchange' ? 'UTC' : timezone;
    return getClockFormatter(tz).format(new Date(unixSec * 1000));
  } catch {
    return new Date(unixSec * 1000).toISOString().slice(11, 16);
  }
}

export function formatCountdownVi(targetSec: number, nowSec: number): { text: string; isBlackout: boolean; isPast: boolean } {
  if (nowSec >= targetSec - 120 && nowSec <= targetSec + 120) {
    return { text: 'ĐANG TRONG KHUNG CẤM ±2P!', isBlackout: true, isPast: false };
  }
  const diff = targetSec - nowSec;
  if (diff < 0) {
    const abs = Math.abs(diff);
    if (abs < 3600) return { text: `Đã ra ${Math.floor(abs / 60)}p trước`, isBlackout: false, isPast: true };
    if (abs < 86400) return { text: `Đã ra ${Math.floor(abs / 3600)}g trước`, isBlackout: false, isPast: true };
    return { text: `Đã ra ${Math.floor(abs / 86400)} ngày trước`, isBlackout: false, isPast: true };
  }
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return { text: `Còn ${days}d ${hours}g`, isBlackout: false, isPast: false };
  if (hours > 0) return { text: `Còn ${hours}g ${mins}p`, isBlackout: false, isPast: false };
  return { text: `Còn ${Math.max(1, mins)}p`, isBlackout: false, isPast: false };
}

export const FtmoCalendarOverlay = React.memo<FtmoCalendarOverlayProps>(({
  chart,
  candlesRef,
  events,
  interval,
  theme,
  effectiveTimezone,
  chartInsets,
  paneWidth,
  enabled,
}) => {
  const [renderTick, setRenderTick] = useState(0);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Recompute positions smoothly on pan/zoom/resize
  useEffect(() => {
    if (!chart || !enabled || events.length === 0) return;

    const schedule = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        setRenderTick((t) => t + 1);
      });
    };

    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(schedule);
    ts.subscribeSizeChange(schedule);
    schedule();

    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(schedule);
      ts.unsubscribeSizeChange(schedule);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [chart, enabled, events, interval, paneWidth]);

  // Close pinned popover on outside click
  useEffect(() => {
    if (!pinnedKey) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinnedKey(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [pinnedKey]);

  const sortedEvents = useMemo<FtmoEventItem[]>(() => {
    if (events.length <= 1) return events;
    let sorted = true;
    for (let i = 1; i < events.length; i++) {
      if (events[i].time < events[i - 1].time) {
        sorted = false;
        break;
      }
    }
    return sorted ? events : [...events].sort((a, b) => a.time - b.time);
  }, [events]);

  const clusters = useMemo<EventCluster[]>(() => {
    void renderTick;
    if (!chart || !enabled || sortedEvents.length === 0) return [];
    const candles = candlesRef.current;
    if (!candles || candles.length === 0) return [];

    const stepSec = INTERVAL_SECONDS[interval] || 3600;
    const maxRight = Math.max(40, paneWidth - (chartInsets.right || 56) - 14);
    const visRange = chart.timeScale().getVisibleRange();
    let startIdx = 0;
    let endIdx = sortedEvents.length - 1;
    if (
      visRange &&
      typeof visRange.from === 'number' &&
      typeof visRange.to === 'number' &&
      Number.isFinite(visRange.from) &&
      Number.isFinite(visRange.to)
    ) {
      const pad = stepSec * 4;
      startIdx = findFirstCandleAtOrAfter(sortedEvents as unknown as Candle[], visRange.from - pad);
      endIdx = findLastCandleAtOrBefore(sortedEvents as unknown as Candle[], visRange.to + pad);
      if (endIdx < startIdx) return [];
    }

    const placed: EventCluster[] = [];
    for (let i = startIdx; i <= endIdx; i++) {
      const ev = sortedEvents[i];
      const x = timeToXCoord(ev.time, chart, candles, stepSec, false);
      if (x === null || !Number.isFinite(x)) continue;
      if (x < 14 || x > maxRight) continue;

      const prev = placed.length > 0 ? placed[placed.length - 1] : null;
      if (prev && Math.abs(prev.x - x) <= 22) {
        prev.events.push(ev);
        if (!prev.currencies.includes(ev.currency)) {
          prev.currencies.push(ev.currency);
        }
      } else {
        placed.push({
          key: `${ev.time}-${ev.currency}`,
          x,
          time: ev.time,
          events: [ev],
          currencies: [ev.currency],
        });
      }
    }
    return placed;
  }, [chart, candlesRef, sortedEvents, interval, enabled, paneWidth, chartInsets.right, renderTick]);

  if (!enabled || events.length === 0) return null;

  const activeKey = pinnedKey ?? hoveredKey;
  const activeCluster = activeKey ? clusters.find((c) => c.key === activeKey) ?? null : null;
  const nowSec = Math.floor(Date.now() / 1000);
  const bottomOffset = (chartInsets.bottom || 26) + 5;
  const rightSafe = chartInsets.right || 56;

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      data-testid="ftmo-calendar-overlay"
    >
      {/* Vertical dashed guide line on hover/pin */}
      {activeCluster && (
        <div
          className="pointer-events-none absolute left-0 top-0 w-px"
          style={{
            transform: `translate3d(${Math.round(activeCluster.x)}px, 0, 0)`,
            bottom: `${chartInsets.bottom || 26}px`,
            borderLeft: '1px dashed rgba(242, 54, 69, 0.72)',
          }}
        />
      )}

      {/* Event Badges sitting above time scale */}
      {clusters.map((cluster) => {
        const isActive = activeCluster?.key === cluster.key;
        const primaryCur = cluster.currencies[0];
        const secondaryCur = cluster.currencies[1];
        const isUpcoming = cluster.events.some((e) => e.time >= nowSec - 120);
        const badgeW = secondaryCur ? 32 : 22;
        return (
          <div
            key={cluster.key}
            className="pointer-events-none absolute left-0"
            style={{
              bottom: `${bottomOffset}px`,
              transform: `translate3d(${Math.round(cluster.x - badgeW / 2)}px, 0, 0)`,
              zIndex: isActive ? 25 : 12,
            }}
          >
            <button
              type="button"
              className="pointer-events-auto relative flex items-center justify-center rounded-full transition-transform duration-100 hover:scale-110"
              style={{
                width: `${badgeW}px`,
                height: '22px',
                backgroundColor: theme === 'dark' ? '#131722' : '#FFFFFF',
                border: `2px solid ${isActive ? '#FF5263' : '#F23645'}`,
                boxShadow: isActive
                  ? '0 0 0 3px rgba(242, 54, 69, 0.28)'
                  : isUpcoming
                    ? '0 1px 6px rgba(0, 0, 0, 0.45)'
                    : 'none',
                opacity: isUpcoming || isActive ? 1 : 0.78,
              }}
              onMouseEnter={() => setHoveredKey(cluster.key)}
              onMouseLeave={() => setHoveredKey((k) => (k === cluster.key ? null : k))}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setPinnedKey((prev) => (prev === cluster.key ? null : cluster.key));
              }}
              title={`FTMO Restricted Event (${cluster.currencies.join('/')}) — Nhấn để xem chi tiết`}
              data-testid="ftmo-event-badge"
            >
              <span className="flex items-center -space-x-1.5">
                <CurrencyFlagIcon currency={primaryCur} size={18} />
                {secondaryCur && <CurrencyFlagIcon currency={secondaryCur} size={18} />}
              </span>
              {cluster.events.length > 1 && (
                <span
                  className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-[13px] min-w-[13px] items-center justify-center rounded-full px-[2px] text-[8.5px] font-bold leading-none text-white"
                  style={{
                    backgroundColor: '#F23645',
                    border: `1px solid ${theme === 'dark' ? '#131722' : '#FFFFFF'}`,
                  }}
                >
                  {cluster.events.length}
                </span>
              )}
            </button>
          </div>
        );
      })}

      {/* Floating Event Detail Card */}
      {activeCluster && (() => {
        const cardWidth = 304;
        const maxLeft = Math.max(8, paneWidth - rightSafe - cardWidth - 8);
        const cardLeft = Math.max(8, Math.min(maxLeft, activeCluster.x - cardWidth / 2));
        const countdown = formatCountdownVi(activeCluster.time, nowSec);
        const blackoutStart = formatClockInTz(activeCluster.time - 120, effectiveTimezone);
        const blackoutEnd = formatClockInTz(activeCluster.time + 120, effectiveTimezone);
        const releaseTimeStr = formatEventTimeInTz(activeCluster.time, effectiveTimezone);

        return (
          <div
            className="pointer-events-auto absolute z-30 w-[304px] overflow-hidden rounded-[8px]"
            style={{
              left: `${Math.round(cardLeft)}px`,
              bottom: `${bottomOffset + 30}px`,
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid rgba(242, 54, 69, 0.5)',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
              color: 'var(--tv-text-primary)',
            }}
            onMouseEnter={() => setHoveredKey(activeCluster.key)}
            onMouseLeave={() => {
              if (!pinnedKey) setHoveredKey(null);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            data-testid="ftmo-event-card"
          >
            {/* Header */}
            <div
              className="flex items-center justify-between gap-2 px-3 py-2"
              style={{
                backgroundColor: 'rgba(242, 54, 69, 0.12)',
                borderBottom: '1px solid rgba(242, 54, 69, 0.25)',
              }}
            >
              <div className="flex items-center gap-1.5">
                {activeCluster.currencies.map((cur) => (
                  <span key={cur} className="inline-flex items-center gap-1">
                    <CurrencyFlagIcon currency={cur} size={15} />
                    <span className="text-[11.5px] font-bold" style={{ color: 'var(--tv-text-bright)' }}>
                      {cur}
                    </span>
                  </span>
                ))}
              </div>
              <span className="rounded bg-[#F23645] px-1.5 py-0.5 text-[9.5px] font-bold tracking-wide text-white">
                FTMO RESTRICTED
              </span>
            </div>

            {/* Blackout & Time */}
            <div
              className="flex flex-col gap-1 px-3 py-2 text-[11px]"
              style={{ borderBottom: '1px solid var(--tv-border-subtle)' }}
            >
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--tv-text-secondary)' }}>Giờ công bố:</span>
                <span className="font-medium tabular-nums" style={{ color: 'var(--tv-text-bright)' }}>
                  {releaseTimeStr}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F23645]">Cấm mở/đóng (±2p):</span>
                <span className="font-bold tabular-nums text-[#F23645]">
                  {blackoutStart} – {blackoutEnd}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--tv-text-secondary)' }}>Trạng thái:</span>
                <span
                  className="font-semibold tabular-nums"
                  style={{
                    color: countdown.isBlackout
                      ? '#F23645'
                      : countdown.isPast
                        ? 'var(--tv-text-secondary)'
                        : '#FF9800',
                  }}
                >
                  {countdown.text}
                </span>
              </div>
            </div>

            {/* Events list */}
            <div className="max-h-[210px] divide-y overflow-y-auto" style={{ borderColor: 'var(--tv-border-subtle)' }}>
              {activeCluster.events.map((ev) => (
                <div key={ev.id} className="px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <CurrencyFlagIcon currency={ev.currency} size={13} />
                    <span
                      className="text-[12px] font-semibold leading-snug"
                      style={{ color: 'var(--tv-text-bright)' }}
                    >
                      {ev.title}
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1 text-[10.5px] tabular-nums">
                    <div>
                      <div style={{ color: 'var(--tv-text-secondary)' }}>Actual</div>
                      <div className="font-medium" style={{ color: 'var(--tv-text-bright)' }}>
                        {ev.actual ?? '—'}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--tv-text-secondary)' }}>Forecast</div>
                      <div className="font-medium" style={{ color: 'var(--tv-text-primary)' }}>
                        {ev.forecast ?? '—'}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--tv-text-secondary)' }}>Previous</div>
                      <div className="font-medium" style={{ color: 'var(--tv-text-secondary)' }}>
                        {ev.previous ?? '—'}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
});
