import { DEFAULT_TIMEZONE } from './constants';

export function getLocalTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function toLocalDate(date: Date = new Date(), timeZone?: string): string {
  const tz = timeZone ?? getLocalTimeZone();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getTodayLocalDate(timeZone?: string): string {
  return toLocalDate(new Date(), timeZone);
}

export function getCurrentLocalTime(timeZone?: string): string {
  const tz = timeZone ?? getLocalTimeZone();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const hour = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  // Intl can occasionally return '24' for midnight in some engines
  const normalizedHour = hour === '24' ? '00' : hour;
  return `${normalizedHour}:${minute}`;
}

export function extractLocalTime(iso: string, timeZone?: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '12:00';
  const tz = timeZone ?? getLocalTimeZone();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(parsed);

  const hour = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const normalizedHour = hour === '24' ? '00' : hour;
  return `${normalizedHour}:${minute}`;
}

function parseYMD(localDate: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function formatYMD(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Builds an ISO timestamp from a local_date (YYYY-MM-DD) and HH:mm string,
 * preserving the user's local calendar date & clock time.
 */
export function buildConsumedAtISO(localDate: string, timeHHmm: string): string {
  const ymd = parseYMD(localDate);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeHHmm.trim());
  const hour = timeMatch ? Number(timeMatch[1]) : 12;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;
  if (!ymd) return new Date().toISOString();
  const dt = new Date(ymd.y, ymd.m - 1, ymd.d, hour, minute, 0, 0);
  return dt.toISOString();
}

export function addDaysLocalDate(localDate: string, deltaDays: number): string {
  const ymd = parseYMD(localDate);
  if (!ymd) return localDate;
  const utc = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + deltaDays));
  return formatYMD(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

/**
 * Enumerates every YYYY-MM-DD from startDate to endDate inclusive using
 * pure UTC calendar day arithmetic (completely immune to DST/UTC drift).
 */
export function enumerateLocalDates(startDate: string, endDate: string): string[] {
  const start = parseYMD(startDate);
  const end = parseYMD(endDate);
  if (!start || !end) return [];

  const cursor = new Date(Date.UTC(start.y, start.m - 1, start.d));
  const limit = new Date(Date.UTC(end.y, end.m - 1, end.d));
  if (cursor.getTime() > limit.getTime()) return [];

  const result: string[] = [];
  let safety = 0;
  while (cursor.getTime() <= limit.getTime() && safety < 3660) {
    result.push(
      formatYMD(
        cursor.getUTCFullYear(),
        cursor.getUTCMonth() + 1,
        cursor.getUTCDate(),
      ),
    );
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety += 1;
  }
  return result;
}

export function formatFrenchLongDate(localDate: string): string {
  const ymd = parseYMD(localDate);
  if (!ymd) return localDate;
  const dt = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12, 0, 0));
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatFrenchShortDate(localDate: string): string {
  const ymd = parseYMD(localDate);
  if (!ymd) return localDate;
  const dt = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12, 0, 0));
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function formatFrenchSummaryDate(
  localDate: string,
  todayLocalDate: string,
): string {
  const ymd = parseYMD(localDate);
  if (!ymd) return localDate;
  const dt = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12, 0, 0));

  if (localDate === todayLocalDate) {
    const short = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(dt);
    return `Aujourd'hui · ${short}`;
  }

  if (localDate === addDaysLocalDate(todayLocalDate, -1)) {
    const short = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(dt);
    return `Hier · ${short}`;
  }

  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatFrenchNumericDate(localDate: string): string {
  const ymd = parseYMD(localDate);
  if (!ymd) return localDate;
  return `${String(ymd.d).padStart(2, '0')}/${String(ymd.m).padStart(2, '0')}/${ymd.y}`;
}

export function calculateAgeFromBirthDate(
  birthDate: string | null | undefined,
  todayLocalDate?: string,
): number | null {
  if (!birthDate) return null;
  const birth = parseYMD(birthDate);
  const today = parseYMD(todayLocalDate ?? getTodayLocalDate());
  if (!birth || !today) return null;

  let age = today.y - birth.y;
  const hasHadBirthday =
    today.m > birth.m || (today.m === birth.m && today.d >= birth.d);
  if (!hasHadBirthday) {
    age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}
