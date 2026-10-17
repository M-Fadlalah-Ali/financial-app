import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  computeRegenerationStart,
  distributeAmount,
  generateScheduleDates,
} from '../../src/domain/scheduleService';

/* ---------- Daily ---------- */

describe('generateScheduleDates — daily — 01 §9.4', () => {
  it('generates consecutive days', () => {
    const dates = generateScheduleDates({
      frequency: 'daily',
      position: 'first',
      count: 3,
      startDate: '2026-10-07',
    });
    expect(dates).toEqual(['2026-10-07', '2026-10-08', '2026-10-09']);
  });

  it('crosses month boundaries', () => {
    const dates = generateScheduleDates({
      frequency: 'daily',
      position: 'first',
      count: 3,
      startDate: '2026-01-30',
    });
    expect(dates).toEqual(['2026-01-30', '2026-01-31', '2026-02-01']);
  });
});

/* ---------- Weekly ---------- */

describe('generateScheduleDates — weekly — 01 §9.4', () => {
  // 2026-01-01 = Thursday (dow = 4).
  it('first: first matching weekStart on or after startDate', () => {
    // weekStart = 6 (Saturday) → first Saturday is 2026-01-03.
    const dates = generateScheduleDates({
      frequency: 'weekly',
      position: 'first',
      count: 3,
      startDate: '2026-01-01',
      weekStart: 6,
    });
    expect(dates).toEqual(['2026-01-03', '2026-01-10', '2026-01-17']);
  });

  it('first: when startDate already matches weekStart', () => {
    // 2026-01-03 is Saturday (weekStart = 6).
    const dates = generateScheduleDates({
      frequency: 'weekly',
      position: 'first',
      count: 2,
      startDate: '2026-01-03',
      weekStart: 6,
    });
    expect(dates).toEqual(['2026-01-03', '2026-01-10']);
  });

  it('last: last day of containing week cycle on or after startDate', () => {
    // weekStart = 6 (Saturday) → last day = Friday.
    // startDate 2026-01-01 (Thu) → first Friday is 2026-01-02.
    const dates = generateScheduleDates({
      frequency: 'weekly',
      position: 'last',
      count: 3,
      startDate: '2026-01-01',
      weekStart: 6,
    });
    expect(dates).toEqual(['2026-01-02', '2026-01-09', '2026-01-16']);
  });

  it('rejects weekly without weekStart', () => {
    expect(() =>
      generateScheduleDates({
        frequency: 'weekly',
        position: 'first',
        count: 3,
        startDate: '2026-01-01',
      }),
    ).toThrow(ValidationError);
  });
});

/* ---------- Semi-monthly ---------- */

describe('generateScheduleDates — semi-monthly — 01 §9.4', () => {
  it('first: 1st and 16th', () => {
    const dates = generateScheduleDates({
      frequency: 'semi_monthly',
      position: 'first',
      count: 4,
      startDate: '2026-01-01',
    });
    expect(dates).toEqual([
      '2026-01-01',
      '2026-01-16',
      '2026-02-01',
      '2026-02-16',
    ]);
  });

  it('first: skips earlier dates in the first month', () => {
    const dates = generateScheduleDates({
      frequency: 'semi_monthly',
      position: 'first',
      count: 3,
      startDate: '2026-01-10',
    });
    expect(dates).toEqual(['2026-01-16', '2026-02-01', '2026-02-16']);
  });

  it('last: 15th and last day of month', () => {
    const dates = generateScheduleDates({
      frequency: 'semi_monthly',
      position: 'last',
      count: 4,
      startDate: '2026-01-01',
    });
    expect(dates).toEqual([
      '2026-01-15',
      '2026-01-31',
      '2026-02-15',
      '2026-02-28',
    ]);
  });

  it('last: uses Feb 29 in a leap year', () => {
    const dates = generateScheduleDates({
      frequency: 'semi_monthly',
      position: 'last',
      count: 4,
      startDate: '2024-02-01',
    });
    expect(dates).toEqual([
      '2024-02-15',
      '2024-02-29',
      '2024-03-15',
      '2024-03-31',
    ]);
  });
});

/* ---------- Monthly ---------- */

describe('generateScheduleDates — monthly — 01 §9.4', () => {
  it('first: 1st of each month on or after startDate', () => {
    const dates = generateScheduleDates({
      frequency: 'monthly',
      position: 'first',
      count: 3,
      startDate: '2026-01-01',
    });
    expect(dates).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  });

  it('first: spec example — start 20 Feb → first payment 1 March', () => {
    const dates = generateScheduleDates({
      frequency: 'monthly',
      position: 'first',
      count: 2,
      startDate: '2026-02-20',
    });
    expect(dates).toEqual(['2026-03-01', '2026-04-01']);
  });

  it('last: last day of each month', () => {
    const dates = generateScheduleDates({
      frequency: 'monthly',
      position: 'last',
      count: 3,
      startDate: '2026-01-01',
    });
    expect(dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('last: uses Feb 29 in a leap year', () => {
    const dates = generateScheduleDates({
      frequency: 'monthly',
      position: 'last',
      count: 3,
      startDate: '2024-01-15',
    });
    expect(dates).toEqual(['2024-01-31', '2024-02-29', '2024-03-31']);
  });
});

/* ---------- Quarterly ---------- */

describe('generateScheduleDates — quarterly — 01 §9.4', () => {
  it('first: 1st of first month of each quarter', () => {
    const dates = generateScheduleDates({
      frequency: 'quarterly',
      position: 'first',
      count: 4,
      startDate: '2026-01-01',
    });
    expect(dates).toEqual([
      '2026-01-01',
      '2026-04-01',
      '2026-07-01',
      '2026-10-01',
    ]);
  });

  it('first: from mid-quarter advances to next quarter', () => {
    const dates = generateScheduleDates({
      frequency: 'quarterly',
      position: 'first',
      count: 3,
      startDate: '2026-02-15',
    });
    expect(dates).toEqual(['2026-04-01', '2026-07-01', '2026-10-01']);
  });

  it('last: last day of third month of each quarter', () => {
    const dates = generateScheduleDates({
      frequency: 'quarterly',
      position: 'last',
      count: 4,
      startDate: '2026-01-01',
    });
    expect(dates).toEqual([
      '2026-03-31',
      '2026-06-30',
      '2026-09-30',
      '2026-12-31',
    ]);
  });

  it('last: from Q4 advances to Q1 of next year', () => {
    const dates = generateScheduleDates({
      frequency: 'quarterly',
      position: 'last',
      count: 3,
      startDate: '2026-11-15',
    });
    expect(dates).toEqual(['2026-12-31', '2027-03-31', '2027-06-30']);
  });
});

/* ---------- General errors ---------- */

describe('generateScheduleDates — general', () => {
  it('rejects count = 0', () => {
    expect(() =>
      generateScheduleDates({
        frequency: 'daily',
        position: 'first',
        count: 0,
        startDate: '2026-01-01',
      }),
    ).toThrow(ValidationError);
  });

  it('rejects invalid weekStart', () => {
    expect(() =>
      generateScheduleDates({
        frequency: 'weekly',
        position: 'first',
        count: 3,
        startDate: '2026-01-01',
        weekStart: 9,
      }),
    ).toThrow(ValidationError);
  });
});

/* ---------- distributeAmount ---------- */

describe('distributeAmount — 01 §9.8', () => {
  it('distributes evenly when divisible', () => {
    expect(distributeAmount(300, 3)).toEqual([100, 100, 100]);
  });

  it('loads the remainder on the last item', () => {
    expect(distributeAmount(100, 3)).toEqual([33, 33, 34]);
  });

  it('works with a single part', () => {
    expect(distributeAmount(500, 1)).toEqual([500]);
  });

  it('rejects parts <= 0', () => {
    expect(() => distributeAmount(100, 0)).toThrow(ValidationError);
  });

  it('rejects total <= 0', () => {
    expect(() => distributeAmount(0, 3)).toThrow(ValidationError);
  });

  it('rejects distribution that produces a zero payment', () => {
    // total 2 across 5 parts → base = 0 → reject.
    expect(() => distributeAmount(2, 5)).toThrow(ValidationError);
  });
});

/* ---------- computeRegenerationStart ---------- */

describe('computeRegenerationStart — 01 §9.9', () => {
  it('returns reference date when no executed payments', () => {
    const result = computeRegenerationStart(
      '2026-01-01',
      undefined,
      { frequency: 'monthly', position: 'first' },
    );
    expect(result).toBe('2026-01-01');
  });

  it('returns the first matching position after the last executed date', () => {
    // Last executed = 2026-02-01 (monthly first). Next matching = 2026-03-01.
    const result = computeRegenerationStart(
      '2026-01-01',
      '2026-02-01',
      { frequency: 'monthly', position: 'first' },
    );
    expect(result).toBe('2026-03-01');
  });

  it('returns reference date when it is later than the candidate', () => {
    // Last executed = 2026-02-01, candidate = 2026-03-01,
    // but reference is 2026-05-01 → return 2026-05-01.
    const result = computeRegenerationStart(
      '2026-05-01',
      '2026-02-01',
      { frequency: 'monthly', position: 'first' },
    );
    expect(result).toBe('2026-05-01');
  });
});