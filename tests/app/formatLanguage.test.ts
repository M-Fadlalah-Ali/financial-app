import { afterEach, describe, expect, it } from 'vitest';

import { setCurrentLanguage } from '../../src/app/i18n';
import { formatAmount } from '../../src/app/utils/format';
import {
  formatDateDisplay,
  formatDateShort,
} from '../../src/app/utils/date';

/* ---------- قفل تنسيقات اللغة — مواصفة 2.19.0 §7.3 ---------- */

afterEach(() => {
  setCurrentLanguage('ar');
});

describe('formatLanguage — 2.19.0 §7.3', () => {
  it('formats numbers and dates in English when language is en', () => {
    setCurrentLanguage('en');
    expect(formatAmount(12_345_000, 2)).toBe('1,234.50');
    expect(formatDateDisplay('2026-12-18')).not.toMatch(/[\u0600-\u06FF]/);
    expect(formatDateShort('2026-12-18')).not.toMatch(/[\u0600-\u06FF]/);
  });

  it('formats numbers and dates with Arabic-Indic digits when language is ar', () => {
    setCurrentLanguage('ar');
    expect(formatAmount(1_234_500, 2)).toMatch(/[\u0660-\u0669]/);
    expect(formatDateDisplay('2026-12-18')).toMatch(/[\u0660-\u0669]/);
    expect(formatDateShort('2026-12-18')).toMatch(/[\u0660-\u0669]/);
  });
});
