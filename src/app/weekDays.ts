// src/app/weekDays.ts
//
// المصدر الوحيد لخريطة أول أيام الأسبوع (ع1 — مواصفة 2.13.0 §3.1).
//
// الاصطلاح الموحد: اصطلاح getDay الجافاسكربت — 0 = الأحد … 6 = السبت —
// نفسه الذي تلتزم به خدمة الجدولة (scheduleService) والإعدادات وتنسيق
// التواريخ (date.ts). قبل هذه الوحدة كانت شاشة الدخول تخزن بخرائط
// معكوسة (0 = السبت) فانحرف يوم كل من اختاره انحراف يوم كامل — علّة
// مثبتة في مواصفة 2.13.0، أصلحتها بلا ترحيل بقرار صاحب المشروع
// (لا مستخدمين قدماء، 18 ديسمبر 2026).
//
// الترتيب البصري للخيارات يبدأ بالسبت لملاءمة المستخدم العربي، والقيم
// الاصطلاحية هي ما يُخزَّن ويُستهلك في كل المواضع.

import { t, type AppLanguage } from './i18n';

export interface WeekStartOption {
  value: number;
  labelKey: string;
}

export const WEEK_START_OPTIONS: WeekStartOption[] = [
  { value: 6, labelKey: 'day.saturday' },
  { value: 0, labelKey: 'day.sunday' },
  { value: 1, labelKey: 'day.monday' },
  { value: 2, labelKey: 'day.tuesday' },
  { value: 3, labelKey: 'day.wednesday' },
  { value: 4, labelKey: 'day.thursday' },
  { value: 5, labelKey: 'day.friday' },
];

/** اسم اليوم الاصطلاحي بلغة معينة — مُصدَّر للاختبار الذهبي وللشاشتين. */
export function firstDayOfWeekLabel(
  value: number,
  lang: AppLanguage,
): string {
  const option = WEEK_START_OPTIONS.find((o) => o.value === value);
  return option ? t(option.labelKey, lang) : '';
}
