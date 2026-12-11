import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  computeExchangeRateScale,
  parseExchangeRate,
  resolveTransfer,
} from '../../src/domain/transferMath';

/**
 * البطارية الحدية لصيغة سعر الصرف — ع9.3 من قائمة الانتظار 2.7.5
 * (شرط الرفع: «قبل الإفراج للاستخدام»).
 *
 * المواصفة: الوثائق/2.10.0/03_technical_spec_2.10.0.md §2.
 * العقد (03 §6.3 بصيغة ج4): max(10, ⌈log10(amount_stored)⌉ + 1).
 *
 * ملاحظة التثبيت: حالات «المجاورة العليا للقوى» تثبّت سلوك تقريب الدقة
 * المزدوجة لـlog10 في محرك V8 (نفس تنفيذ ieee754::log10 بين node 22 في
 * CI وnode 24 في التطوير). إن تغيّر محرك الاختبار يوماً فأعد فحص هذه
 * الحالات أولاً وقارن بالقيم المطبوعة في مواصفة 2.10.0 §2.
 */

describe('computeExchangeRateScale — الحد الأدنى 10 (ع9.3)', () => {
  it('يرفع المبالغ الصغيرة إلى الحد الأدنى بالضبط', () => {
    expect(computeExchangeRateScale(1)).toBe(10);
    expect(computeExchangeRateScale(9)).toBe(10);
    expect(computeExchangeRateScale(10)).toBe(10);
    expect(computeExchangeRateScale(100)).toBe(10);
    expect(computeExchangeRateScale(50_000)).toBe(10);
  });

  it('نهاية الحد الأدنى بالضبط عند 1e9: ⌈9⌉+1 = 10 = الحد الأدنى', () => {
    expect(computeExchangeRateScale(1_000_000_000)).toBe(10);
  });

  it('القفزة الأولى فوق الحد الأدنى: 1e9 + 1 → 11 فوراً', () => {
    expect(computeExchangeRateScale(1_000_000_001)).toBe(11);
  });

  it('المثال المرجعي ج4: 1.3e9 → 11 لا 10', () => {
    // log10 ≈ 9.114 → ⌈·⌉ = 10 → +1 = 11 (كان floor يُسقط خانة إسناد).
    expect(computeExchangeRateScale(1_300_000_000)).toBe(11);
  });
});

describe('computeExchangeRateScale — قوى العشر والمجاورة', () => {
  it('القوى العشرية التامّة تعيد ⌈log10⌉ + 1 بالضبط حتى 1e15', () => {
    // قيم مبرهنة على المحرك: log10 للقوى التامّة يعاد صحيحاً بالضبط.
    expect(computeExchangeRateScale(10_000_000_000)).toBe(11); // 1e10
    expect(computeExchangeRateScale(100_000_000_000)).toBe(12); // 1e11
    expect(computeExchangeRateScale(1_000_000_000_000)).toBe(13); // 1e12
    expect(computeExchangeRateScale(1_000_000_000_000_000)).toBe(16); // 1e15
  });

  it('المجاورة السفلية لقوة: log10 قريب من قاع الصفحة ⌈·⌉ = الرتبة الأعلى', () => {
    // log10(99_999_999_999) = 10.9999… → ⌈·⌉ = 11 → 12.
    expect(computeExchangeRateScale(99_999_999_999)).toBe(12);
    // log10(999_999_999) = 8.9999… → ⌈·⌉ = 9 → 10 (الحد الأدنى يسود).
    expect(computeExchangeRateScale(999_999_999)).toBe(10);
  });

  it('المجاورة العليا لقوة — أخطر حالة دقة: +1 خانة فوق الرتبة', () => {
    // log10(100_000_000_001) = 11.000000000004343 → ⌈·⌉ = 12 → 13.
    expect(computeExchangeRateScale(100_000_000_001)).toBe(13);
  });

  it('السقف الآمن: MAX_SAFE_INTEGER → 17، وما قبله بقليل → 17', () => {
    // log10 ≈ 15.9546 → ⌈·⌉ = 16 → 17.
    expect(computeExchangeRateScale(Number.MAX_SAFE_INTEGER)).toBe(17);
    expect(computeExchangeRateScale(Number.MAX_SAFE_INTEGER - 1)).toBe(17);
  });
});

describe('computeExchangeRateScale — الرفض', () => {
  it('يرفض الصفر والسالبة (العقد: المبلغ يجب أن يكون موجباً)', () => {
    expect(() => computeExchangeRateScale(0)).toThrow(ValidationError);
    expect(() => computeExchangeRateScale(-1)).toThrow(ValidationError);
    expect(() => computeExchangeRateScale(-1_300_000)).toThrow(
      ValidationError,
    );
  });
});

describe('parseExchangeRate — الأسعار الأقل من 1 (ع9.3)', () => {
  it('يحفظ دقة النصف: 0.5 → {value: 5, scale: 1}', () => {
    expect(parseExchangeRate('0.5')).toEqual({ value: 5, scale: 1 });
  });

  it('يقصّ الأصفار الزائدة دون فقد الدقة: 0.005 → {5, 3} و0.10 → {1, 1}', () => {
    expect(parseExchangeRate('0.005')).toEqual({ value: 5, scale: 3 });
    expect(parseExchangeRate('0.10')).toEqual({ value: 1, scale: 1 });
  });

  it('يرفض الصفر والصيغ الناقصة', () => {
    expect(() => parseExchangeRate('0')).toThrow(ValidationError);
    expect(() => parseExchangeRate('.5')).toThrow(ValidationError); // بلا جزء صحيح
    expect(() => parseExchangeRate('0.5x')).toThrow(ValidationError);
  });
});

describe('التكامل عبر resolveTransfer — برهان الحالات الحدية', () => {
  it('عملتان بخانتين مختلفتين ومخزَّن متساوٍ → المقياس نفسه (الصيغة على الوحدات المخزنة)', () => {
    // 1_300_000 مخزَّن: سواء كان 130 ريالاً (2 خانة) أو 1.3 (3 خانات)
    // أو ما يقابله بلا خانات — المقياس المشتق واحد لأنه يقرأ المخزَّن.
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      amountStored: 1_300_000,
      destinationAmountStored: 650_000,
    });
    expect(r.rateScale).toBe(10);
    expect(r.rateValue).toBe(5_000_000_000); // 0.5 × 10^10 بالضبط
  });

  it('سعر أقل من 1 مع تقريب نصف لأعلى: 100_001 × 0.5 → 50_001 لا 50_000', () => {
    // 100_001 × 5 ÷ 10 = 50_000.5 → نصف لأعلى نحو +∞ (03 §6.11).
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      amountStored: 100_001,
      rateValue: 5,
      rateScale: 1,
    });
    expect(r.destinationAmountStored).toBe(50_001);
  });

  it('الاشتقاق من المبلغ والوجهة يستخدم المقياس المشتق فعلاً (ربط ج4 بالمُحلِّل)', () => {
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      amountStored: 1_300_000_000,
      destinationAmountStored: 650_000_000,
    });
    expect(r.rateScale).toBe(11); // مقياس المثال المرجعي، لا 10.
    // 650_000_000 × 10^11 ÷ 1_300_000_000 = 0.5 × 10^11 = 50 ملياراً
    // (متحقق منه بحساب BigInt دقيق — علّة مثبتة: كان التأكيد 5 مليارات).
    expect(r.rateValue).toBe(50_000_000_000);
  });
});
