import { describe, expect, it } from 'vitest';

import {
  firstDayOfWeekLabel,
  WEEK_START_OPTIONS,
} from '../../src/app/weekDays';
import { STRINGS } from '../../src/app/i18n';

/**
 * الاختبار الذهبي 1 (ع1 — مواصفة 2.13.0 §3.1):
 * خريطة أول أيام الأسبوع موحدة على اصطلاح getDay الجافاسكربت
 * (0 = الأحد … 6 = السبت) في مصدر واحد تشترك فيه شاشة الدخول
 * والإعدادات. الكود القائم فاشل هنا: شاشة الدخول تخزن بخرائط
 * معكوسة (0 = السبت) فانحرف يوم كل من اختاره انحراف يوم كامل.
 */

const GOLDEN_AR: Record<number, string> = {
  0: 'الأحد',
  1: 'الاثنين',
  2: 'الثلاثاء',
  3: 'الأربعاء',
  4: 'الخميس',
  5: 'الجمعة',
  6: 'السبت',
};

const GOLDEN_EN: Record<number, string> = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

describe('الاختبار الذهبي: خريطة أول أيام الأسبوع (ع1)', () => {
  it('كل يوم من السبعة قيمته الاصطلاحية صحيحة بالعربية والإنجليزية', () => {
    for (const value of [0, 1, 2, 3, 4, 5, 6]) {
      expect(firstDayOfWeekLabel(value, 'ar')).toBe(GOLDEN_AR[value]);
      expect(firstDayOfWeekLabel(value, 'en')).toBe(GOLDEN_EN[value]);
    }
  });

  it('القائمة السبعة مكتملة بلا تكرار وتبدأ بصرياً بالسبت', () => {
    expect(WEEK_START_OPTIONS).toHaveLength(7);
    const values = WEEK_START_OPTIONS.map((o) => o.value);
    expect(new Set(values).size).toBe(7);
    expect([...values].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(values[0]).toBe(6);
    expect(WEEK_START_OPTIONS[0].labelKey).toBe('day.saturday');
  });

  it('كل مفتاح يوم موجود في الكتالوج بالعربية والإنجليزية', () => {
    for (const option of WEEK_START_OPTIONS) {
      const entry = STRINGS[option.labelKey];
      expect(entry, `مفتاح مفقود: ${option.labelKey}`).toBeDefined();
      expect(entry.ar).toBe(GOLDEN_AR[option.value]);
      expect(entry.en).toBe(GOLDEN_EN[option.value]);
    }
  });
});
