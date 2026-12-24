import type { IntermediaSubHour } from './liturgyHoursParser';
import type { CanonicalHour } from '../types/liturgy';
import { formatIsoDate, getCanonicalHourForTime } from './liturgyEngine';

export const CLIENT_FRESHNESS_TTL_MS = {
  liturgy: 2 * 60 * 1000,
  readings: 2 * 60 * 1000,
  santoral: 10 * 60 * 1000,
  angelus: 5 * 60 * 1000,
  news: 2 * 60 * 1000,
  artwork: 30 * 60 * 1000,
} as const;

export const REVALIDATION_CHECK_INTERVAL_MS = 60 * 1000;
export const MAX_AUTO_RETRIES = 3;

const RETRY_BACKOFF_MS = [2_500, 6_000, 15_000] as const;

/**
 * Returns true when an entry has never been fetched or its age has exceeded ttlMs.
 */
export function isEntryStale(
  fetchedAt: number | null | undefined,
  ttlMs: number,
  now: number = Date.now()
): boolean {
  if (typeof fetchedAt !== 'number' || !Number.isFinite(fetchedAt) || fetchedAt <= 0) {
    return true;
  }
  return now - fetchedAt >= ttlMs;
}

/**
 * Bounded retry backoff delay in milliseconds, or null once retries are exhausted.
 */
export function getRetryDelayMs(attempt: number): number | null {
  if (!Number.isFinite(attempt) || attempt < 0 || attempt >= MAX_AUTO_RETRIES) {
    return null;
  }
  const index = Math.min(Math.floor(attempt), RETRY_BACKOFF_MS.length - 1);
  return RETRY_BACKOFF_MS[index];
}

/**
 * Computes the next liturgical date when the clock rolls past midnight.
 * Leaves the date unchanged when the user manually selected another date.
 */
export function resolveAutoDate(
  currentSelectedDate: string,
  hasManualDate: boolean,
  now: Date = new Date()
): string | null {
  if (hasManualDate) return null;
  const todayIso = formatIsoDate(now);
  return todayIso !== currentSelectedDate ? todayIso : null;
}

/**
 * Computes the next canonical hour/sub-hour when the time of day advances.
 * Leaves the hour unchanged when the user manually switched hours.
 */
export function resolveAutoHour(
  currentHour: CanonicalHour,
  currentSubHour: IntermediaSubHour,
  hasManualHour: boolean,
  now: Date = new Date()
): { hour: CanonicalHour; subHour: IntermediaSubHour } | null {
  if (hasManualHour) return null;
  const target = getCanonicalHourForTime(now);
  if (target.hour === currentHour && target.subHour === currentSubHour) {
    return null;
  }
  return target;
}

/**
 * Determines whether a live fetch failure or staleness should trigger a background refresh.
 */
export function shouldRevalidateEntry(params: {
  fetchedAt: number | null | undefined;
  ttlMs: number;
  isLoading: boolean;
  hasError: boolean;
  now?: number;
}): boolean {
  if (params.isLoading) return false;
  if (params.hasError) return true;
  return isEntryStale(params.fetchedAt, params.ttlMs, params.now);
}
