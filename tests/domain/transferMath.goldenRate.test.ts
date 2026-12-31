import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  parseExchangeRate,
} from '../../src/domain/transferMath';

/**
 * اختبار ذهبي لعطب R1 (جولة إصلاح QC 2.23.0):
 * «تعديل التحويل» كان يعيد ترميز سعر الصرف يدوياً (×100 بمقياس ثابت 2)
 * فيكسر الأسعار الصغيرة (0.0069 → 0.01، انحراف 44.9%) بصمت.
 * الإصلاح: توحيد مسار التعديل على parseExchangeRate المُحقَّن بالفعل
 * في الإضافة والدفعات ودفعات الخطة.
 *
 * هذه البطارية تُثبّت عقد المحوّل الذي يعتمد عليه الحواران معاً.
 */

describe('parseExchangeRate — عقد الترميز الدقيق (R1)', () => {
  it('يحفظ السعر الصغير بأربع منازل بلا كسر: 0.0069 → 69/10⁴', () => {
    const parsed = parseExchangeRate('0.0069');
    expect(parsed.value).toBe(69);
    expect(parsed.scale).toBe(4);
  });

  it('المثال المرجعي للانحراف المكتشف: 0.0069 لا يسقط أبداً إلى 0.01', () => {
    const { value, scale } = parseExchangeRate('0.0069');
    // عقد صريح: القيمة المعروضة من الترميز تساوي السعر المُدخل.
    expect(value / 10 ** scale).toBe(0.0069);
    // والترميز اليدوي القديم (Math.round(0.0069 * 100)/100) كان يعطي 0.01.
    expect(Math.round(0.0069 * 100) / 100).not.toBe(0.0069);
  });

  it('الأسعار المعتادة تبقى كما كانت: 5.5 → 55/10', () => {
    const parsed = parseExchangeRate('5.5');
    expect(parsed.value).toBe(55);
    expect(parsed.scale).toBe(1);
  });

  it('سعر صحيح بلا كسور: 6 → 6/1', () => {
    const parsed = parseExchangeRate('6');
    expect(parsed.value).toBe(6);
    expect(parsed.scale).toBe(0);
  });

  it('الأسعار الصغيرة جداً: 0.0001 → 1/10⁴', () =>      {
    const parsed = parseExchangeRate('0.0001');
    expect(parsed.value).toBe(1);
    ratesAreInts(parsed);
  });

  it('أكبر عدد منازل مقبول: 0.123456789 → 123456789/10⁹', () => {
    const parsed = parseExchangeRate('0.123456789');
    expect(parsed.value).toBe(123456789);
    expect(parsed.scale).toBe(9);
  });

  it('الأصفار اللاحقة تُقَص: 1.500 → 15/10', () => {
    const parsed = parseExchangeRate('1.500');
    expect(parsed.value).toBe(15);
    expect(parsed.scale).toBe(1);
  });

  it('يرفض قيماً ليست أرقاماً صحيحة موجبة (سلوك قائم محفوظ)', () => {
    expect(() => parseExchangeRate('abc')).toThrow(ValidationError);
    expect(() => parseExchangeRate('-5')).toThrow(ValidationError);
    expect(() => parseExchangeRate('')).toThrow(ValidationError);
    expect(() => parseExchangeRate('0')).toThrow(ValidationError);
  });

  it('يقبل فواصل الآلاف وأنظمة الأرقام (2.37.0 — توحيد تنسيق حقل السعر مع المبالغ)', () => {
    // الحقل صار يُنسَّق كالمبالغ (فواصل الآلاف)، فعلى المحلل قبولها بنفسه.
    expect(parseExchangeRate('1,234')).toEqual({ value: 1234, scale: 0 });
    expect(parseExchangeRate('1,234.50')).toEqual({ value: 12345, scale: 1 });
    expect(parseExchangeRate('١٬٢٣٤٫٥')).toEqual({ value: 12345, scale: 1 });
    expect(parseExchangeRate(1500.5)).toEqual({ value: 15005, scale: 1 });
  });
});

describe('ذهاب وعودة تهيئة حقول السعر (R1 — حوارا التعديل والدفعات)', () => {
  /**
   * العقد: حين يفتح الحوار تحويلاً/دفعة قائمة، يهيئ حقل السعر بصيغة
   * عشرية ثابتة (toFixed بالمقياس المخزن ثم قلع الأصفار الزائدة) ثم
   * يُعيد تحويله عند الحفظ عبر parseExchangeRate — فلا يتغير معنى
   * السعر بمرور التعديل. (العطب القديم المُصلَح: String() يعطي صيغة
   * علمية للأسعار الصغيرة — 6.9e-8 — تظهر خربشة في حقل التعديل،
   * ويحرفها formatAmountInput في حوار الدفعات إلى «6.98».)
   */
  const formatLikeDialogs = (value: number, scale: number): string =>
    (value / 10 ** scale)
      .toFixed(scale)
      .replace(/(\.\d*?)0+$/, '$1')
      .replace(/\.$/, '');

  const cases: Array<[value: number, scale: number]> = [
    [69, 4],              // 0.0069 (مثال السعر الصغير المُدخل)
    [1, 4],               // 0.0001
    [69, 10],             // مقياس محسوب آلياً ≥10: 0.0000000069
    [1_449_000_000_000, 10], // 144.9: السعر المشتق من المبلغين (§6.5)
    [55, 1],              // 5.5
    [6, 0],               // 6
    [123456789, 9],       // 0.123456789
  ];

  it('صيغة الحقل عشرية دائماً (لا صيغة علمية) ورحلة الذهاب والعودة تحفظ القيمة', () => {
    for (const [value, scale] of cases) {
      const init = formatLikeDialogs(value, scale);
      expect(init).not.toMatch(/e/i);
      const parsed = parseExchangeRate(init);
      expect(parsed.value / 10 ** parsed.scale).toBe(value / 10 ** scale);
    }
  });

  it('الأصفار الزائدة تُقلَم: 6.9000000000 → 6.9 (وإلا امتلأ الحقل ضجيجاً)', () => {
    expect(formatLikeDialogs(69_000_000_000, 10)).toBe('6.9');
    expect(formatLikeDialogs(1_449_000_000_000, 10)).toBe('144.9');
    expect(formatLikeDialogs(6, 0)).toBe('6');
  });

  it('توثيق العطب القديم: String() يعطي صيغة علمية وformatAmountInput يحرفها', () => {
    // حقل التعديل القديم كان يعرض: String(69/10^10) = "6.9e-9".
    expect(String(69 / 10 ** 10)).toMatch(/e/i);
    // وحقل الدفعات كان يمررها على formatAmountInput فتحذف «e-»
    // وتُبقي الأرقام: "6.9e-9" → "6.99"؟ لا: تنظيف غير الرقمية يعطي
    // "6.9" + "9" متلاصقة — قيمة مختلفة كلياً عن السعر الأصلي.
    const corrupted = String(69 / 10 ** 10).replace(/[^0-9.]/g, '');
    expect(Number(corrupted)).not.toBe(69 / 10 ** 10);
  });
});

function ratesAreInts(parsed: { value: number; scale: number }): void {
  expect(Number.isSafeInteger(parsed.value)).toBe(true);
  expect(Number.isInteger(parsed.scale)).toBe(true);
}
