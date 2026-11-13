import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  formatAmount,
  formatAmountWithSymbol,
} from '../../src/app/utils/format';
import {
  formatDateDisplay,
  formatDateShort,
} from '../../src/app/utils/date';
import {
  dirOf,
  setCurrentLanguage,
  STRINGS,
  t,
  tParams,
  toDisplayDigits,
} from '../../src/app/i18n';
import { setLanguage } from '../../src/services/settingsService';

/**
 * سياسة الأرقام (قرار صاحب المشروع، خطة-التعديلات-المرحلة-2 ن.2):
 * الإدخال يقبل أي نظام أرقام، والتخزين إنكليزي دائماً، وعرض الواجهة
 * يتبع اللغة — العربية ← ٠-٩، الإنجليزية ← 0-9.
 */
describe('أرقام العرض حسب لغة الواجهة — المرحلة 4', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    setCurrentLanguage('ar');
  });

  it('toDisplayDigits converts to Arabic-Indic in Arabic mode', () => {
    setCurrentLanguage('ar');
    expect(toDisplayDigits('1,234.56')).toBe('١,٢٣٤.٥٦');
    expect(toDisplayDigits('2026')).toBe('٢٠٢٦');
  });

  it('toDisplayDigits is a no-op in English mode', () => {
    setCurrentLanguage('en');
    expect(toDisplayDigits('1,234.56')).toBe('1,234.56');
  });

  it('formatAmount renders Arabic-Indic digits in Arabic mode', () => {
    setCurrentLanguage('ar');
    // 1,234.56 محفوظة بمنزلتين عشريتين.
    expect(formatAmount(1_234_560_0, 2)).toBe('١,٢٣٤.٥٦');
  });

  it('formatAmount renders Western digits in English mode', () => {
    setCurrentLanguage('en');
    expect(formatAmount(1_234_560_0, 2)).toBe('1,234.56');
  });

  it('formatAmountWithSymbol keeps the symbol as stored', () => {
    setCurrentLanguage('ar');
    expect(
      formatAmountWithSymbol(1_234_560_0, {
        decimalPlaces: 2,
        symbol: 'ل.س',
      } as never),
    ).toBe('١,٢٣٤.٥٦ ل.س');
  });

  it('formatDateDisplay follows the language for day name and digits', () => {
    setCurrentLanguage('ar');
    expect(formatDateDisplay('2026-11-10')).toBe('الثلاثاء: ١٠-١١-٢٠٢٦');
    setCurrentLanguage('en');
    expect(formatDateDisplay('2026-11-10')).toBe('Tuesday: 10-11-2026');
  });

  it('formatDateShort follows the language', () => {
    setCurrentLanguage('ar');
    expect(formatDateShort('2026-11-10')).toBe('الثلاثاء ١٠-١١');
    setCurrentLanguage('en');
    expect(formatDateShort('2026-11-10')).toBe('Tuesday 10-11');
  });
});

describe('كتالوج النصوص والاتجاه — المرحلة 4', () => {
  afterEach(() => {
    setCurrentLanguage('ar');
  });

  it('t returns the Arabic text for known keys', () => {
    setCurrentLanguage('ar');
    expect(t('bottombar.plans')).toBe('الخطط');
  });

  it('t returns the English text for known keys', () => {
    setCurrentLanguage('en');
    expect(t('bottombar.plans')).toBe('Plans');
    expect(t('common.exitHint')).toBe('Press back again to exit');
  });

  it('t returns the key itself when unknown', () => {
    expect(t('nonexistent.key')).toBe('nonexistent.key');
  });

  it('every catalog entry defines both ar and en', () => {
    for (const [key, entry] of Object.entries(STRINGS)) {
      expect(key.length > 0).toBe(true);
      expect(entry.ar.trim().length > 0).toBe(true);
      expect(entry.en.trim().length > 0).toBe(true);
    }
  });

  it('interpolates {n} and {v} placeholders via tParams', () => {
    setCurrentLanguage('ar');
    expect(
      tParams('currency.decimals', { n: 2 }),
    ).toBe('٢ خانات');
    setCurrentLanguage('en');
    expect(
      tParams('settings.backup.newerVersion', { v: '2.7.5' }),
    ).toBe('This backup is from a newer version (v2.7.5). Please update the app first.');
  });

  it('dirOf maps ar to rtl and en to ltr', () => {
    expect(dirOf('ar')).toBe('rtl');
    expect(dirOf('en')).toBe('ltr');
  });
});

describe('تخزين اللغة يبدّل أرقام العرض والنصوص', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    setCurrentLanguage('ar');
  });

  it('setLanguage(en) then reading via t yields English', async () => {
    await setLanguage('en');
    // محاكاة ما يفعله LanguageApplier بعد قراءة الإعداد.
    const stored = await db.table('settings').get('app_language');
    expect(stored?.value).toBe('en');
    setCurrentLanguage('en');
    expect(t('bottombar.settings')).toBe('Settings');
  });
});
