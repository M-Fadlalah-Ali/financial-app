import { describe, expect, it } from 'vitest';

import {
  CURRENCY_CATALOG,
  PINNED_CURRENCIES,
  searchCatalogCurrencies,
} from '../../src/domain/currencyCatalog';

/**
 * ب5: كتالوج العملات المضبوطة مسبقاً.
 * الاتفاق: 6 خيارات أعلى القائمة (سوري/دولار/يورو/تركية/ذهب/فضة)،
 * ثم العربية، ثم المتبقية — والبحث باسم العملة أو الدولة أو الرمز.
 */

describe('ترتيب الكتالوج — ب5', () => {
  it('الأربع عملات والمعادن الست مثبتة أعلى القائمة بهذا الترتيب', () => {
    expect(CURRENCY_CATALOG.slice(0, 6).map((c) => c.code)).toEqual([
      'SYP',
      'USD',
      'EUR',
      'TRY',
      'XAU',
      'XAG',
    ]);
    expect(PINNED_CURRENCIES).toHaveLength(6);
  });

  it('كل عنصر يتبع مجموعته بالترتيب: مثبّثة ثم عربية ثم علم', () => {
    const groups = CURRENCY_CATALOG.map((c) => c.group);
    const lastPinned = groups.lastIndexOf('pinned');
    const firstArabic = groups.indexOf('arabic');
    const lastArabic = groups.lastIndexOf('arabic');
    const firstWorld = groups.indexOf('world');
    expect(lastPinned).toBeLessThan(firstArabic);
    expect(lastArabic).toBeLessThan(firstWorld);
  });
});

describe('بحث الكتالوج — ب5', () => {
  it('بحث باسم العملة', () => {
    const q = searchCatalogCurrencies('الريال السعودي');
    expect(q.some((c) => c.code === 'SAR')).toBe(true);
  });

  it('بحث باسم الدولة', () => {
    const q = searchCatalogCurrencies('السعودية');
    expect(q.some((c) => c.code === 'SAR')).toBe(true);
  });

  it('بحث بالرمز اللاتيني', () => {
    const q = searchCatalogCurrencies('TRY');
    expect(q).toHaveLength(1);
    expect(q[0].code).toBe('TRY');
  });

  it('بحث بالرمز؟ يتصل فقط المعادن في عناصرها المثبّثة', () => {
    const q = searchCatalogCurrencies('معدن نفيس');
    expect(q.map((c) => c.code).sort()).toEqual(['XAG', 'XAU']);
  });

  it('بالفراغ يعيد القائمة كاملاً بالترتيب', () => {
    expect(searchCatalogCurrencies('')).toEqual(CURRENCY_CATALOG);
  });

  it('لا نتائج لبعض الإدخالات', () => {
    expect(searchCatalogCurrencies('زدزفس')).toHaveLength(0);
  });
});

describe('أسماء العملات بالإنجليزية — 2.31.0', () => {
  it('لكل عملة اسم إنجليزي ودولة إنجليزية غير فارغين', () => {
    for (const c of CURRENCY_CATALOG) {
      expect(c.nameEn.trim(), c.code).not.toBe('');
      expect(c.countryEn.trim(), c.code).not.toBe('');
    }
  });

  it('البحث يقبل الاسم الإنجليزي والدولة الإنجليزية كما العربي', () => {
    expect(searchCatalogCurrencies('Saudi riyal').map((c) => c.code)).toContain('SAR');
    expect(searchCatalogCurrencies('Saudi Arabia').map((c) => c.code)).toContain('SAR');
    expect(searchCatalogCurrencies('الريال السعودي').map((c) => c.code)).toContain('SAR');
  });

  it('البحث الإنجليزي يميز العملة عن غيرها (دقة النتائج)', () => {
    expect(searchCatalogCurrencies('Kuwaiti dinar').map((c) => c.code)).toEqual(['KWD']);
    expect(searchCatalogCurrencies('Precious metal').map((c) => c.code).sort()).toEqual(['XAG', 'XAU']);
  });
});
