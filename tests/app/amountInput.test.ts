import { describe, expect, it } from 'vitest';

import {
  exceedsSafeStorageLimit,
  formatAmountInput,
  normalizeDigits,
  parseAmountInput,
} from '../../src/app/utils/amountInput';

/**
 * ب3: تطبيع الأرقام — الإدخال يقبل أي نظام أرقام (إنكليزي/عربي
 * مشرقي/فارسي) والتخزين إنكليزي دائماً.
 */

describe('normalizeDigits — ب3', () => {
  it('يحوّل الأرقام العربية المشرقية إلى إنكليزية', () => {
    expect(normalizeDigits('١٢٣٤')).toBe('1234');
    expect(normalizeDigits('٠٥')).toBe('05');
  });

  it('يحوّل الأرقام الفارسية إلى إنكليزية', () => {
    expect(normalizeDigits('۱۲۳')).toBe('123');
  });

  it('يحوّل الفاصل العشري العربي «٫» إلى نقطة', () => {
    expect(normalizeDigits('٥٫٥')).toBe('5.5');
  });

  it('يحذف فاصل الآلاف العربي «٬»', () => {
    expect(normalizeDigits('١٬٢٣٤')).toBe('1234');
  });

  it('يترك الإدخال الإنجليزي كما هو', () => {
    expect(normalizeDigits('1234.56,789')).toBe('1234.56,789');
  });
});

describe('formatAmountInput مع الأرقام العربية — ب3', () => {
  it('يقبل أرقاماً مشرقية ويصيغها بالإنكليزية', () => {
    expect(formatAmountInput('١٬٢٣٤')).toBe('1,234');
    expect(formatAmountInput('١٢٣٤٫٥٦')).toBe('1,234.56');
  });

  it('يقبل أرقاماً فارسية وفاصلة عشرية عربية', () => {
    expect(formatAmountInput('۱۲۳٫۵')).toBe('123.5');
  });

  it('يبقى سلوكه مع الإنجليزي مطابقاً للسابق', () => {
    expect(formatAmountInput('1234567')).toBe('1,234,567');
    expect(formatAmountInput('1234.56')).toBe('1,234.56');
    expect(formatAmountInput('')).toBe('');
  });
});

describe('parseAmountInput مع الأرقام العربية — ب3', () => {
  it('يُحيل أي نظام أرقام إلى إنجليزية طبيعية للتخزين', () => {
    expect(parseAmountInput('١٬٢٣٤')).toBe('1234');
    expect(parseAmountInput('1,234')).toBe('1234');
    expect(parseAmountInput('١٢٫٥')).toBe('12.5');
  });
});

/**
 * تحذير سقف التخزين الحي (2.37.0): الحد هو حد التخزين نفسه —
 * 2^53 − 1 وحدة تخزين (03 §6.1) = 900,719,925,474.0991 وحدة عرض.
 * يُحسب بطريق toStoredAmount عينه، فيطابق ما سيُرفض عند الحفظ بالضبط.
 */
describe('exceedsSafeStorageLimit — تحذير سقف التخزين الحي (2.37.0)', () => {
  it('القيم المعتادة والفارغة وغير الرقمية لا تُحذَّر', () => {
    expect(exceedsSafeStorageLimit('')).toBe(false);
    expect(exceedsSafeStorageLimit('1,000')).toBe(false);
    expect(exceedsSafeStorageLimit('12.')).toBe(false);
    expect(exceedsSafeStorageLimit('.')).toBe(false);
  });

  it('آخر قيمة قابلة للتخزين لا تُحذَّر: 900,719,925,474.0991', () => {
    expect(exceedsSafeStorageLimit('900,719,925,474.0991')).toBe(false);
  });

  it('أول قيمة فوق السقف تُحذَّر: 900,719,925,474.0992', () => {
    expect(exceedsSafeStorageLimit('900,719,925,474.0992')).toBe(true);
  });

  it('يحسب بطريق الحفظ نفسه: ما يُقرَّب فوق السقف يُحذَّر، وأي نظام أرقام مقبول', () => {
    // .09915 يُقرَّب إلى .0992 (Half Up) فيتجاوز السقف بعد التقريب
    expect(exceedsSafeStorageLimit('900,719,925,474.09915')).toBe(true);
    // مليار بالأرقام العربية: تحت السقف
    expect(exceedsSafeStorageLimit('١٬٠٠٠٬٠٠٠٬٠٠٠')).toBe(false);
    // تريليون: فوق السقف
    expect(exceedsSafeStorageLimit('1,000,000,000,000')).toBe(true);
  });
});
