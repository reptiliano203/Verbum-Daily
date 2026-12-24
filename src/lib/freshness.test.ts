import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_FRESHNESS_TTL_MS,
  MAX_AUTO_RETRIES,
  getRetryDelayMs,
  isEntryStale,
  resolveAutoDate,
  resolveAutoHour,
  shouldRevalidateEntry,
} from './freshness';

describe('isEntryStale', () => {
  it('treats missing or invalid timestamps as stale', () => {
    assert.equal(isEntryStale(null, 60_000, 100_000), true);
    assert.equal(isEntryStale(undefined, 60_000, 100_000), true);
    assert.equal(isEntryStale(0, 60_000, 100_000), true);
    assert.equal(isEntryStale(Number.NaN, 60_000, 100_000), true);
  });

  it('returns false before TTL expires and true at or after TTL', () => {
    const now = 500_000;
    const ttl = CLIENT_FRESHNESS_TTL_MS.liturgy;
    assert.equal(isEntryStale(now - ttl + 1, ttl, now), false);
    assert.equal(isEntryStale(now - ttl, ttl, now), true);
    assert.equal(isEntryStale(now - ttl - 10_000, ttl, now), true);
  });
});

describe('getRetryDelayMs', () => {
  it('returns bounded exponential backoff delays up to MAX_AUTO_RETRIES', () => {
    assert.equal(getRetryDelayMs(0), 2_500);
    assert.equal(getRetryDelayMs(1), 6_000);
    assert.equal(getRetryDelayMs(2), 15_000);
    assert.equal(getRetryDelayMs(MAX_AUTO_RETRIES), null);
    assert.equal(getRetryDelayMs(10), null);
    assert.equal(getRetryDelayMs(-1), null);
  });
});

describe('resolveAutoDate', () => {
  it('rolls over when clock moves to a new calendar day and date is automatic', () => {
    const nextDay = new Date(2026, 11, 25, 0, 1, 0);
    assert.equal(resolveAutoDate('2026-12-24', false, nextDay), '2026-12-25');
  });

  it('returns null when still on the same day or when user picked a manual date', () => {
    const sameDay = new Date(2026, 11, 24, 15, 30, 0);
    const nextDay = new Date(2026, 11, 25, 0, 5, 0);
    assert.equal(resolveAutoDate('2026-12-24', false, sameDay), null);
    assert.equal(resolveAutoDate('2026-12-20', true, nextDay), null);
  });
});

describe('resolveAutoHour', () => {
  it('advances canonical hour automatically when not manually overridden', () => {
    const evening = new Date(2026, 11, 24, 18, 30, 0);
    assert.deepEqual(resolveAutoHour('laudes', 'tercia', false, evening), {
      hour: 'visperas',
      subHour: 'nona',
    });
  });

  it('returns null when hour already matches or user manually switched hours', () => {
    const morning = new Date(2026, 11, 24, 7, 30, 0);
    const night = new Date(2026, 11, 24, 22, 15, 0);
    assert.equal(resolveAutoHour('laudes', 'tercia', false, morning), null);
    assert.equal(resolveAutoHour('laudes', 'tercia', true, night), null);
  });
});

describe('shouldRevalidateEntry', () => {
  it('skips when already loading', () => {
    assert.equal(
      shouldRevalidateEntry({
        fetchedAt: null,
        ttlMs: 60_000,
        isLoading: true,
        hasError: true,
        now: 100_000,
      }),
      false
    );
  });

  it('revalidates on error even when fetched recently', () => {
    assert.equal(
      shouldRevalidateEntry({
        fetchedAt: 99_000,
        ttlMs: 60_000,
        isLoading: false,
        hasError: true,
        now: 100_000,
      }),
      true
    );
  });

  it('revalidates only when stale if healthy and idle', () => {
    assert.equal(
      shouldRevalidateEntry({
        fetchedAt: 80_000,
        ttlMs: 60_000,
        isLoading: false,
        hasError: false,
        now: 100_000,
      }),
      false
    );
    assert.equal(
      shouldRevalidateEntry({
        fetchedAt: 30_000,
        ttlMs: 60_000,
        isLoading: false,
        hasError: false,
        now: 100_000,
      }),
      true
    );
  });
});
