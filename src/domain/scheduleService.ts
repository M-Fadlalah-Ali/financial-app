/**
 * Pure schedule generation for financial plans.
 * No database access. No side effects.
 *
 * References:
 *   01 §9.4 — scheduling rules.
 *   01 §9.9 — regeneration start date calculation.
 *   03 §3.8 (2.7.2) — deferral must move by one schedule interval.
 */

import { ValidationError } from '../db/errors';

/* ---------- Types ---------- */

export type ScheduleFrequency =
  | 'daily'
  | 'weekly'
  | 'semi_monthly'
  | 'monthly'
  | 'quarterly';

export type SchedulePosition = 'first' | 'last';

export interface ScheduleConfig {
  frequency: ScheduleFrequency;
  position: SchedulePosition;
  count: number;
  /** YYYY-MM-DD */
  startDate: string;
  /** 0 = Sunday … 6 = Saturday. Required for weekly. */
  weekStart?: number;
}

/* ---------- Date helpers ---------- */

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, monthIndex0: number): number {
  if (monthIndex0 === 1 && isLeapYear(year)) return 29;
  return MONTH_DAYS[monthIndex0];
}

function parseISO(s: string): { y: number; m: number; d: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new ValidationError(`Invalid date: ${s}`);
  return {
    y: Number(m[1]),
    m: Number(m[2]) - 1,
    d: Number(m[3]),
  };
}

function toISO(y: number, m: number, d: number): string {
  const mm = String(m + 1).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

function dayOfWeek(y: number, m: number, d: number): number {
  const dt = new Date(Date.UTC(y, m, d));
  return dt.getUTCDay();
}

function addDaysISO(iso: string, days: number): string {
  const { y, m, d } = parseISO(iso);
  const dt = new Date(Date.UTC(y, m, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

/* ---------- Generators ---------- */

function generateDaily(startDate: string, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(addDaysISO(startDate, i));
  }
  return out;
}

/**
 * Weekly — first: first day matching `weekStart`, on or after startDate.
 * Weekly — last: the last day of the containing week cycle (i.e. the
 *   day before weekStart), on or after startDate.
 *
 * Reference: 01 §9.4
 */
function generateWeekly(
  startDate: string,
  count: number,
  weekStart: number,
  position: SchedulePosition,
): string[] {
  if (weekStart < 0 || weekStart > 6) {
    throw new ValidationError(`Invalid weekStart: ${weekStart}`);
  }

  const { y, m, d } = parseISO(startDate);
  const currentDow = dayOfWeek(y, m, d);

  let firstDate: string;
  if (position === 'first') {
    const delta = (weekStart - currentDow + 7) % 7;
    firstDate = addDaysISO(startDate, delta);
  } else {
    const lastDow = (weekStart + 6) % 7;
    let delta = (lastDow - currentDow + 7) % 7;
    if (delta === 0 && currentDow !== lastDow) delta = 7;
    firstDate = addDaysISO(startDate, delta);
  }

  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(addDaysISO(firstDate, i * 7));
  }
  return out;
}

function generateSemiMonthly(
  startDate: string,
  count: number,
  position: SchedulePosition,
): string[] {
  const start = parseISO(startDate);
  const out: string[] = [];

  let y = start.y;
  let m = start.m;
  let cursor = 0;

  while (out.length < count) {
    const dates: [string, string] =
      position === 'first'
        ? [toISO(y, m, 1), toISO(y, m, 16)]
        : [toISO(y, m, 15), toISO(y, m, daysInMonth(y, m))];

    for (let i = cursor; i < dates.length; i += 1) {
      const iso = dates[i];
      if (iso >= startDate) {
        out.push(iso);
        if (out.length === count) return out;
      }
    }

    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    cursor = 0;
  }

  return out;
}

function generateMonthly(
  startDate: string,
  count: number,
  position: SchedulePosition,
): string[] {
  const start = parseISO(startDate);
  const out: string[] = [];

  let y = start.y;
  let m = start.m;

  while (out.length < count) {
    const iso =
      position === 'first'
        ? toISO(y, m, 1)
        : toISO(y, m, daysInMonth(y, m));
    if (iso >= startDate) {
      out.push(iso);
      if (out.length === count) return out;
    }
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }

  return out;
}

function generateQuarterly(
  startDate: string,
  count: number,
  position: SchedulePosition,
): string[] {
  const start = parseISO(startDate);
  const out: string[] = [];

  let q = Math.floor(start.m / 3);
  let y = start.y;

  while (out.length < count) {
    const firstMonth = q * 3;
    const thirdMonth = firstMonth + 2;
    const iso =
      position === 'first'
        ? toISO(y, firstMonth, 1)
        : toISO(y, thirdMonth, daysInMonth(y, thirdMonth));
    if (iso >= startDate) {
      out.push(iso);
      if (out.length === count) return out;
    }
    q += 1;
    if (q > 3) {
      q = 0;
      y += 1;
    }
  }

  return out;
}

/* ---------- Public API ---------- */

export function generateScheduleDates(config: ScheduleConfig): string[] {
  if (config.count <= 0) {
    throw new ValidationError('count must be positive.');
  }

  switch (config.frequency) {
    case 'daily':
      return generateDaily(config.startDate, config.count);
    case 'weekly':
      if (config.weekStart === undefined) {
        throw new ValidationError(
          'weekStart is required for weekly frequency.',
        );
      }
      return generateWeekly(
        config.startDate,
        config.count,
        config.weekStart,
        config.position,
      );
    case 'semi_monthly':
      return generateSemiMonthly(
        config.startDate,
        config.count,
        config.position,
      );
    case 'monthly':
      return generateMonthly(
        config.startDate,
        config.count,
        config.position,
      );
    case 'quarterly':
      return generateQuarterly(
        config.startDate,
        config.count,
        config.position,
      );
    default: {
      const _exhaustive: never = config.frequency;
      throw new ValidationError(
        `Unsupported frequency: ${_exhaustive as string}`,
      );
    }
  }
}

/**
 * Distribute a total amount evenly across `parts` items, loading any
 * rounding remainder on the last item.
 *
 * Reference: 01 §9.8
 */
export function distributeAmount(
  totalStored: number,
  parts: number,
): number[] {
  if (parts <= 0) {
    throw new ValidationError('parts must be positive.');
  }
  if (totalStored <= 0) {
    throw new ValidationError('total must be positive.');
  }

  const base = Math.floor(totalStored / parts);
  if (base <= 0) {
    throw new ValidationError(
      'Distribution would produce a payment of value ≤ 0.',
    );
  }
  const remainder = totalStored - base * parts;

  const out = new Array<number>(parts).fill(base);
  out[parts - 1] = base + remainder;

  for (const v of out) {
    if (v <= 0) {
      throw new ValidationError(
        'Distribution would produce a payment of value ≤ 0.',
      );
    }
  }
  return out;
}

/**
 * Compute the next schedule start date for plan regeneration.
 *
 * - No executed payments → reference date.
 * - Otherwise: first matching position date strictly after the last
 *   executed payment, but at least the reference date.
 *
 * Reference: 01 §9.9
 */
export function computeRegenerationStart(
  referenceDate: string,
  lastExecutedDate: string | undefined,
  config: Omit<ScheduleConfig, 'count' | 'startDate'>,
): string {
  if (lastExecutedDate === undefined) {
    return referenceDate;
  }

  const probe = addDaysISO(lastExecutedDate, 1);
  const candidate = generateScheduleDates({
    ...config,
    count: 1,
    startDate: probe,
  })[0];

  return candidate > referenceDate ? candidate : referenceDate;
}

/**
 * Move a date forward by one schedule interval, according to the plan's
 * schedule frequency. Used by planService.deferPayment.
 *
 * Reference: 03 §3.8 (2.7.2), deferral table:
 *   daily         → +1 day
 *   weekly        → +7 days
 *   semi_monthly  → toggle between 1 and 16
 *   monthly       → +1 month
 *   quarterly     → +3 months
 *   manual        → +1 day
 */
export function deferOneInterval(
  lastDate: string,
  frequency: ScheduleFrequency | undefined,
): string {
  if (frequency === undefined) {
    return addDaysISO(lastDate, 1);
  }

  switch (frequency) {
    case 'daily':
      return addDaysISO(lastDate, 1);

    case 'weekly':
      return addDaysISO(lastDate, 7);

    case 'semi_monthly': {
      const { y, m, d } = parseISO(lastDate);
      if (d === 1) return toISO(y, m, 16);
      if (d === 16) {
        let nm = m + 1;
        let ny = y;
        if (nm > 11) {
          nm = 0;
          ny += 1;
        }
        return toISO(ny, nm, 1);
      }
      let nm = m + 1;
      let ny = y;
      if (nm > 11) {
        nm = 0;
        ny += 1;
      }
      return toISO(ny, nm, 15);
    }

    case 'monthly': {
      const { y, m, d } = parseISO(lastDate);
      let nm = m + 1;
      let ny = y;
      if (nm > 11) {
        nm = 0;
        ny += 1;
      }
      const dayLimit = daysInMonth(ny, nm);
      return toISO(ny, nm, Math.min(d, dayLimit));
    }

    case 'quarterly': {
      const { y, m, d } = parseISO(lastDate);
      let nm = m + 3;
      let ny = y;
      while (nm > 11) {
        nm -= 12;
        ny += 1;
      }
      const dayLimit = daysInMonth(ny, nm);
      return toISO(ny, nm, Math.min(d, dayLimit));
    }

    default: {
      const _exhaustive: never = frequency;
      throw new ValidationError(
        `Unsupported frequency: ${_exhaustive as string}`,
      );
    }
  }
}