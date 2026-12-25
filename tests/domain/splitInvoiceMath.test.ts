import { describe, expect, it } from 'vitest';

import { splitRemainingStored } from '../../src/domain/splitInvoiceMath';

/* ---------- الجولة 4 (2.34.0): متبقي الفاتورة المقسّمة ---------- */

describe('splitRemainingStored — متبقي الفاتورة (الجولة 4 — 2.34.0)', () => {
  it('full remaining with no items', () => {
    expect(splitRemainingStored(1_000_000, [])).toBe(1_000_000);
  });

  it('subtracts the items sum from the total', () => {
    // إجمالي ١٠٠٫٠٠ وبندان ٣٠٫٠٠ و٤٥٫٥٠ → المتبقي ٢٤٫٥٠
    expect(
      splitRemainingStored(1_000_000, [300_000, 455_000]),
    ).toBe(245_000);
  });

  it('zero when the items complete the total exactly', () => {
    expect(splitRemainingStored(1_000_000, [400_000, 600_000])).toBe(0);
  });

  it('negative when the items exceed the total (over by)', () => {
    expect(splitRemainingStored(500_000, [300_000, 300_000])).toBe(-100_000);
  });
});
