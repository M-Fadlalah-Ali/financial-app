import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  validateManualPayments,
} from '../../src/domain/manualSchedule';

/* ---------- validateManualPayments — مواصفة 2.14.0 §3.1 ---------- */

describe('validateManualPayments — 2.14.0 §3.1', () => {
  it('returns the stored total and a date-sorted stable list', () => {
    const out = validateManualPayments([
      { expectedDate: '2026-03-01', expectedAmountStored: 100_000 },
      { expectedDate: '2026-01-10', expectedAmountStored: 150_000 },
      { expectedDate: '2026-02-01', expectedAmountStored: 50_000 },
    ]);
    expect(out.total).toBe(300_000);
    expect(out.sorted.map((p) => p.expectedDate)).toEqual([
      '2026-01-10',
      '2026-02-01',
      '2026-03-01',
    ]);
  });

  it('rejects an empty payment list', () => {
    expect(() => validateManualPayments([])).toThrow(ValidationError);
    expect(() => validateManualPayments([])).toThrow(
      'الخطة اليدوية تحتاج دفعة واحدة على الأقل.',
    );
  });

  it('rejects zero and negative amounts', () => {
    expect(() =>
      validateManualPayments([
        { expectedDate: '2026-01-10', expectedAmountStored: 0 },
      ]),
    ).toThrow('مبلغ الدفعة يجب أن يكون موجباً.');
    expect(() =>
      validateManualPayments([
        { expectedDate: '2026-01-10', expectedAmountStored: -5 },
      ]),
    ).toThrow('مبلغ الدفعة يجب أن يكون موجباً.');
  });

  it('rejects invalid dates', () => {
    expect(() =>
      validateManualPayments([
        { expectedDate: '2026-1-5', expectedAmountStored: 100 },
      ]),
    ).toThrow('تاريخ الدفعة غير صالح.');
    expect(() =>
      validateManualPayments([
        { expectedDate: '2026-13-40', expectedAmountStored: 100 },
      ]),
    ).toThrow('تاريخ الدفعة غير صالح.');
    expect(() =>
      validateManualPayments([
        { expectedDate: 'not-a-date', expectedAmountStored: 100 },
      ]),
    ).toThrow('تاريخ الدفعة غير صالح.');
  });

  it('keeps insertion order for payments on the same date', () => {
    const out = validateManualPayments([
      { expectedDate: '2026-01-10', expectedAmountStored: 10_000 },
      { expectedDate: '2026-01-10', expectedAmountStored: 20_000 },
      { expectedDate: '2026-01-09', expectedAmountStored: 30_000 },
    ]);
    expect(out.sorted.map((p) => p.expectedAmountStored)).toEqual([
      30_000, 10_000, 20_000,
    ]);
    expect(out.total).toBe(60_000);
  });
});
