import type { TickMarkType, Time } from 'lightweight-charts';
import type { ChartTimezone, SymbolInfo } from '../types/trading';

export interface TimezoneOption {
  id: ChartTimezone;
  label: string;
  offsetMinutes: number;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const TIMEZONE_CITIES: ReadonlyArray<{ id: string; city: string }> = [
  { id: 'Pacific/Honolulu', city: 'Honolulu' },
  { id: 'America/Anchorage', city: 'Anchorage' },
  { id: 'America/Juneau', city: 'Juneau' },
  { id: 'America/Los_Angeles', city: 'Los Angeles' },
  { id: 'America/Denver', city: 'Denver' },
  { id: 'America/Phoenix', city: 'Phoenix' },
  { id: 'America/Vancouver', city: 'Vancouver' },
  { id: 'America/Chicago', city: 'Chicago' },
  { id: 'America/Mexico_City', city: 'Mexico City' },
  { id: 'America/El_Salvador', city: 'San Salvador' },
  { id: 'America/Bogota', city: 'Bogota' },
  { id: 'America/Lima', city: 'Lima' },
  { id: 'America/New_York', city: 'New York' },
  { id: 'America/Toronto', city: 'Toronto' },
  { id: 'America/Caracas', city: 'Caracas' },
  { id: 'America/Halifax', city: 'Halifax' },
  { id: 'America/Argentina/Buenos_Aires', city: 'Buenos Aires' },
  { id: 'America/Santiago', city: 'Santiago' },
  { id: 'America/Sao_Paulo', city: 'Sao Paulo' },
  { id: 'Atlantic/Azores', city: 'Azores' },
  { id: 'Africa/Casablanca', city: 'Casablanca' },
  { id: 'Europe/Dublin', city: 'Dublin' },
  { id: 'Europe/Lisbon', city: 'Lisbon' },
  { id: 'Europe/London', city: 'London' },
  { id: 'Atlantic/Reykjavik', city: 'Reykjavik' },
  { id: 'Europe/Amsterdam', city: 'Amsterdam' },
  { id: 'Europe/Belgrade', city: 'Belgrade' },
  { id: 'Europe/Berlin', city: 'Berlin' },
  { id: 'Europe/Bratislava', city: 'Bratislava' },
  { id: 'Europe/Brussels', city: 'Brussels' },
  { id: 'Europe/Budapest', city: 'Budapest' },
  { id: 'Europe/Copenhagen', city: 'Copenhagen' },
  { id: 'Europe/Luxembourg', city: 'Luxembourg' },
  { id: 'Europe/Madrid', city: 'Madrid' },
  { id: 'Europe/Malta', city: 'Malta' },
  { id: 'Europe/Oslo', city: 'Oslo' },
  { id: 'Europe/Paris', city: 'Paris' },
  { id: 'Europe/Prague', city: 'Prague' },
  { id: 'Europe/Rome', city: 'Rome' },
  { id: 'Europe/Stockholm', city: 'Stockholm' },
  { id: 'Africa/Tunis', city: 'Tunis' },
  { id: 'Europe/Vienna', city: 'Vienna' },
  { id: 'Europe/Warsaw', city: 'Warsaw' },
  { id: 'Europe/Zurich', city: 'Zurich' },
  { id: 'Europe/Athens', city: 'Athens' },
  { id: 'Europe/Bucharest', city: 'Bucharest' },
  { id: 'Africa/Cairo', city: 'Cairo' },
  { id: 'Europe/Helsinki', city: 'Helsinki' },
  { id: 'Asia/Jerusalem', city: 'Jerusalem' },
  { id: 'Africa/Johannesburg', city: 'Johannesburg' },
  { id: 'Europe/Riga', city: 'Riga' },
  { id: 'Europe/Sofia', city: 'Sofia' },
  { id: 'Europe/Tallinn', city: 'Tallinn' },
  { id: 'Europe/Vilnius', city: 'Vilnius' },
  { id: 'Asia/Bahrain', city: 'Bahrain' },
  { id: 'Europe/Istanbul', city: 'Istanbul' },
  { id: 'Asia/Kuwait', city: 'Kuwait' },
  { id: 'Europe/Moscow', city: 'Moscow' },
  { id: 'Africa/Nairobi', city: 'Nairobi' },
  { id: 'Asia/Qatar', city: 'Qatar' },
  { id: 'Asia/Riyadh', city: 'Riyadh' },
  { id: 'Asia/Tehran', city: 'Tehran' },
  { id: 'Asia/Dubai', city: 'Dubai' },
  { id: 'Asia/Muscat', city: 'Muscat' },
  { id: 'Asia/Ashgabat', city: 'Ashgabat' },
  { id: 'Asia/Almaty', city: 'Almaty' },
  { id: 'Asia/Karachi', city: 'Karachi' },
  { id: 'Asia/Colombo', city: 'Colombo' },
  { id: 'Asia/Kolkata', city: 'Kolkata' },
  { id: 'Asia/Kathmandu', city: 'Kathmandu' },
  { id: 'Asia/Dhaka', city: 'Dhaka' },
  { id: 'Asia/Yangon', city: 'Yangon' },
  { id: 'Asia/Bangkok', city: 'Bangkok' },
  { id: 'Asia/Ho_Chi_Minh', city: 'Ho Chi Minh' },
  { id: 'Asia/Jakarta', city: 'Jakarta' },
  { id: 'Asia/Shanghai', city: 'Shanghai' },
  { id: 'Asia/Chongqing', city: 'Chongqing' },
  { id: 'Asia/Hong_Kong', city: 'Hong Kong' },
  { id: 'Asia/Kuala_Lumpur', city: 'Kuala Lumpur' },
  { id: 'Asia/Manila', city: 'Manila' },
  { id: 'Australia/Perth', city: 'Perth' },
  { id: 'Asia/Singapore', city: 'Singapore' },
  { id: 'Asia/Taipei', city: 'Taipei' },
  { id: 'Asia/Seoul', city: 'Seoul' },
  { id: 'Asia/Tokyo', city: 'Tokyo' },
  { id: 'Australia/Adelaide', city: 'Adelaide' },
  { id: 'Australia/Darwin', city: 'Darwin' },
  { id: 'Australia/Brisbane', city: 'Brisbane' },
  { id: 'Australia/Sydney', city: 'Sydney' },
  { id: 'Pacific/Norfolk', city: 'Norfolk' },
  { id: 'Pacific/Auckland', city: 'Auckland' },
  { id: 'Pacific/Chatham', city: 'Chatham' },
  { id: 'Pacific/Fakaofo', city: 'Fakaofo' },
];

const LEGACY_TIMEZONE_ALIASES: Record<string, string> = {
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();
const supportedCache = new Map<string, boolean>();

function isValidIanaTimezone(ianaTz: string): boolean {
  const cached = supportedCache.get(ianaTz);
  if (cached !== undefined) return cached;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: ianaTz });
    supportedCache.set(ianaTz, true);
    return true;
  } catch {
    supportedCache.set(ianaTz, false);
    return false;
  }
}

function getFormatter(ianaTz: string): Intl.DateTimeFormat {
  const safeTz = isValidIanaTimezone(ianaTz) ? ianaTz : 'UTC';
  const existing = formatterCache.get(safeTz);
  if (existing) return existing;
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  formatterCache.set(safeTz, fmt);
  return fmt;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  weekday: string;
  hour: number;
  minute: number;
  second: number;
}

export function getZonedParts(dateMs: number, ianaTz: string): ZonedParts {
  const parts = getFormatter(ianaTz).formatToParts(new Date(dateMs));
  let year = 1970;
  let month = 1;
  let day = 1;
  let weekday = '';
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const p of parts) {
    if (p.type === 'year') year = Number(p.value);
    else if (p.type === 'month') month = Number(p.value);
    else if (p.type === 'day') day = Number(p.value);
    else if (p.type === 'weekday') weekday = p.value;
    else if (p.type === 'hour') hour = Number(p.value);
    else if (p.type === 'minute') minute = Number(p.value);
    else if (p.type === 'second') second = Number(p.value);
  }
  if (hour === 24) hour = 0;
  return { year, month, day, weekday, hour, minute, second };
}

export function getTimezoneOffsetMinutes(ianaTz: string, now: Date = new Date()): number {
  const p = getZonedParts(now.getTime(), ianaTz);
  const zonedUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const actualUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    now.getUTCHours(),
    now.getUTCMinutes(),
    now.getUTCSeconds()
  );
  return Math.round((zonedUtc - actualUtc) / 60000);
}

export function formatUtcOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'UTC';
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (mins === 0) return `UTC${sign}${hours}`;
  return `UTC${sign}${hours}:${String(mins).padStart(2, '0')}`;
}

export function getTimezoneMenuOptions(now: Date = new Date()): TimezoneOption[] {
  const cityOptions: Array<TimezoneOption & { city: string }> = [];
  for (const entry of TIMEZONE_CITIES) {
    if (!isValidIanaTimezone(entry.id)) continue;
    const offsetMinutes = getTimezoneOffsetMinutes(entry.id, now);
    cityOptions.push({
      id: entry.id,
      label: `(${formatUtcOffsetLabel(offsetMinutes)}) ${entry.city}`,
      offsetMinutes,
      city: entry.city,
    });
  }
  cityOptions.sort((a, b) => a.offsetMinutes - b.offsetMinutes || a.city.localeCompare(b.city));
  return [
    { id: 'UTC', label: 'UTC', offsetMinutes: 0 },
    { id: 'exchange', label: 'Exchange', offsetMinutes: 0 },
    ...cityOptions.map(({ id, label, offsetMinutes }) => ({ id, label, offsetMinutes })),
  ];
}

export function getDefaultTimezone(): ChartTimezone {
  try {
    const raw = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const mapped = LEGACY_TIMEZONE_ALIASES[raw] ?? raw;
    if (TIMEZONE_CITIES.some((c) => c.id === mapped) && isValidIanaTimezone(mapped)) {
      return mapped;
    }
    const localOffset = getTimezoneOffsetMinutes(mapped);
    if (localOffset === 420 && isValidIanaTimezone('Asia/Ho_Chi_Minh')) {
      return 'Asia/Ho_Chi_Minh';
    }
    const now = new Date();
    for (const c of TIMEZONE_CITIES) {
      if (isValidIanaTimezone(c.id) && getTimezoneOffsetMinutes(c.id, now) === localOffset) {
        return c.id;
      }
    }
  } catch {
    // ignore
  }
  return 'UTC';
}

export function resolveEffectiveTimezone(
  timezone: ChartTimezone,
  symbolInfo?: Pick<SymbolInfo, 'exchange' | 'category'>
): string {
  if (timezone === 'UTC') return 'UTC';
  if (timezone === 'exchange') {
    const ex = (symbolInfo?.exchange ?? '').toUpperCase();
    if (ex === 'CME' || ex === 'CBOT' || ex === 'FUTURES') return 'America/Chicago';
    if (
      ex === 'US' ||
      ex === 'NASDAQ' ||
      ex === 'NYSE' ||
      ex === 'AMEX' ||
      ex === 'INDEX' ||
      ex === 'COMEX' ||
      ex === 'NYMEX' ||
      ex === 'ICE' ||
      ex === 'FX'
    ) {
      return 'America/New_York';
    }
    return 'UTC';
  }
  return isValidIanaTimezone(timezone) ? timezone : 'UTC';
}

export function formatClockWithOffset(ianaTz: string, now: Date = new Date()): string {
  const p = getZonedParts(now.getTime(), ianaTz);
  const offset = getTimezoneOffsetMinutes(ianaTz, now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)} ${formatUtcOffsetLabel(offset)}`;
}

export function formatSnapshotTimestamp(ianaTz: string, now: Date = new Date()): string {
  const p = getZonedParts(now.getTime(), ianaTz);
  const offset = getTimezoneOffsetMinutes(ianaTz, now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${MONTH_SHORT[p.month - 1]} ${p.day}, ${p.year} ${pad(p.hour)}:${pad(p.minute)} ${formatUtcOffsetLabel(offset)}`;
}

function timeToMs(time: Time): number | null {
  if (typeof time === 'number') return time * 1000;
  if (typeof time === 'string') {
    const ms = new Date(time).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return Date.UTC(time.year, time.month - 1, time.day);
}

export function formatChartCrosshairTime(
  time: Time,
  includeTime: boolean,
  ianaTz: string
): string {
  const ms = timeToMs(time);
  if (ms === null) return '';
  const effectiveTz = includeTime ? ianaTz : 'UTC';
  const p = getZonedParts(ms, effectiveTz);
  const datePart = `${p.weekday} ${p.day} ${MONTH_SHORT[p.month - 1]} ${p.year}`;
  if (!includeTime) return datePart;
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  return `${datePart}  ${hh}:${mm}`;
}

export function formatChartTickMark(
  time: Time,
  tickMarkType: TickMarkType,
  isIntraday: boolean,
  ianaTz: string
): string {
  const ms = timeToMs(time);
  if (ms === null) return '';
  const effectiveTz = isIntraday ? ianaTz : 'UTC';
  const p = getZonedParts(ms, effectiveTz);
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  const ss = String(p.second).padStart(2, '0');
  switch (tickMarkType) {
    case 0: // TickMarkType.Year
      return String(p.year);
    case 1: // TickMarkType.Month
      return MONTH_SHORT[p.month - 1] ?? '';
    case 2: // TickMarkType.DayOfMonth
      if (!isIntraday || (p.hour === 0 && p.minute === 0)) {
        return String(p.day);
      }
      return `${p.day} ${hh}:${mm}`;
    case 3: // TickMarkType.Time
      return `${hh}:${mm}`;
    case 4: // TickMarkType.TimeWithSeconds
      return `${hh}:${mm}:${ss}`;
    default:
      return `${hh}:${mm}`;
  }
}
