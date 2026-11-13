// src/app/i18n.ts
//
// بنية التوطين — المرحلة 4 (بدء الواجهة الإنجليزية).
// اللغة مخزَّنة في جدول settings (مفتاح app_language، خدمة settingsService).
//
// سياسة الأرقام (قرار صاحب المشروع): التخزين إنكليزي دائماً، والإدخال يقبل
// أي نظام أرقام، وعرض الواجهة يتبع اللغة: العربية ← أرقام عربية-هندية (٠-٩)،
// والإنجليزية ← أرقام إنكليزية (0-9).
//
// الكتالوج يبدأ بالأسطح الأساسية (الشريط السفلي، تلميح الخروج، قسم الإعدادات
// العامة) ويتوسع تدريجياً في الحزم التالية. النصوص غير المُترجَمة تظهر
// بالعربية في كلا الوضعين حتى تُترجَم.

import { useLiveQuery } from 'dexie-react-hooks';

import { getLanguage, type AppLanguage } from '../services/settingsService';

export type { AppLanguage };

/* ---------- أرقام العرض ---------- */

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** لغة العرض الحالية لمسارات التنسيق خارج React (formatAmount والتواريخ). */
let currentLanguage: AppLanguage = 'ar';

export function getCurrentLanguage(): AppLanguage {
  return currentLanguage;
}

/** مزامنة لغة العرض لمسارات التنسيق — يُستدعى من LanguageApplier. */
export function setCurrentLanguage(lang: AppLanguage): void {
  currentLanguage = lang;
}

/** اتجاه الواجهة حسب اللغة. */
export function dirOf(lang: AppLanguage): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

/**
 * تحويل أرقام العرض حسب اللغة الحالية: العربية ← ٠-٩، الإنجليزية ← كما هي.
 * يُطبَّق على نص جاهز للعرض فقط؛ الإدخال والتخزين لا يمرَّان من هنا.
 */
export function toDisplayDigits(text: string): string {
  if (currentLanguage !== 'ar') return text;
  return text.replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
}

/* ---------- كتالوج النصوص ---------- */

type Entry = { ar: string; en: string };

const STRINGS: Record<string, Entry> = {
  'bottombar.settings': { ar: 'الإعدادات', en: 'Settings' },
  'bottombar.debts': { ar: 'الديون', en: 'Debts' },
  'bottombar.plans': { ar: 'الخطط', en: 'Plans' },
  'bottombar.reports': { ar: 'التقارير', en: 'Reports' },
  'exit.hint': {
    ar: 'اضغط «رجوع» مرة أخرى للخروج',
    en: 'Press back again to exit',
  },
  'settings.title': { ar: 'الإعدادات', en: 'Settings' },
  'settings.section.general': { ar: 'الإعدادات العامة', en: 'General' },
  'settings.language.label': { ar: 'لغة الواجهة', en: 'Interface language' },
  'settings.language.hint': {
    ar: 'تتبعها أرقام العرض واتجاه الواجهة.',
    en: 'Display digits and layout direction follow it.',
  },
  'settings.language.ar': { ar: 'العربية', en: 'العربية' },
  'settings.language.en': { ar: 'English', en: 'English' },
};

/** ترجمة مفتاح بلغة معيّنة؛ المفتاح المجهول يُعاد كما هو. */
export function t(key: string, lang?: AppLanguage): string {
  const l = lang ?? currentLanguage;
  const entry = STRINGS[key];
  if (!entry) return key;
  return entry[l];
}

/* ---------- Hooks ---------- */

/** اللغة من جدول الإعدادات مباشرة (تفاعلية مع التغيير). */
export function useLanguage(): AppLanguage {
  return useLiveQuery(async () => getLanguage(), [], 'ar');
}

/** دالة ترجمة مربوطة بلغة الرسم الحالية. */
export function useT(): (key: string) => string {
  const lang = useLanguage();
  return (key: string) => t(key, lang);
}
