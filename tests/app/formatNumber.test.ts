import { afterEach, describe, expect, it } from 'vitest';

import {
  formatAmount,
  formatPercent,
  formatRate,
} from '../../src/app/utils/format';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * الاختبار الذهبي 3 (ع5 — مواصفة 2.13.0 §3.3):
 * أنبوب عرض واحد لكل الأرقام: فواصل لاتينية دائماً (, .) وأرقام
 * لغة الواجهة. الكود القائم فاشل هنا: النسب المئوية في تقرير
 * الإيراد والمصروف وسعر الصرف في تقرير التحويلات تخرج أرقاماً
 * لاتينية دائماً على شاشة مبالغها أرقام عربية-هندية.
 */

afterEach(() => {
  setCurrentLanguage('ar');
});

describe('الاختبار الذهبي: أنبوب الأرقام الموحد (ع5)', () => {
  it('النسب المئوية بالعربية: أرقام عربية بفاصل نقطة لاتيني', () => {
    setCurrentLanguage('ar');
    expect(formatPercent(12.5)).toBe('١٢.٥');
    expect(formatPercent(100)).toBe('١٠٠');
    expect(formatPercent(3.46)).toBe('٣.٥');
    expect(formatPercent(0)).toBe('٠');
  });

  it('أسعار الصرف بالعربية: تجميع آلاف بالفاصلة اللاتينية', () => {
    setCurrentLanguage('ar');
    expect(formatRate(15000.5, 1)).toBe('١٥,٠٠٠.٥');
    expect(formatRate(0.83, 2)).toBe('٠.٨٣');
    expect(formatRate(1250, 0)).toBe('١,٢٥٠');
  });

  it('حارس انحدار: المبالغ تبقى فواصلها لاتينية مع أرقام العربية', () => {
    setCurrentLanguage('ar');
    // البذخيرة بمقياس التخزين الثابت ×10^4: 12,345,678,900 → عرض 1,234,567.89
    expect(formatAmount(12_345_678_900, 2)).toBe('١,٢٣٤,٥٦٧.٨٩');
  });

  it('بالإنجليزية: الأرقام والفواصل كما هي', () => {
    setCurrentLanguage('en');
    expect(formatPercent(12.5)).toBe('12.5');
    expect(formatRate(15000.5, 1)).toBe('15,000.5');
    expect(formatAmount(12_345_678_900, 2)).toBe('1,234,567.89');
  });
});
