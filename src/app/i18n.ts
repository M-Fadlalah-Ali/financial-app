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

/** كتالوج النصوص. مُصدَّر للاختبار: كل مفتاح يجب أن يملك ar وen معاً. */
export const STRINGS: Record<string, Entry> = {
  /* أسطح عامة */
  'common.back': { ar: 'رجوع', en: 'Back' },
  'common.unexpectedError': { ar: 'خطأ غير متوقع.', en: 'Unexpected error.' },
  'common.none': { ar: '— بدون —', en: '— None —' },
  'common.choose': { ar: '— اختر —', en: '— Choose —' },
  'common.archive': { ar: 'أرشفة', en: 'Archive' },
  'common.restore': { ar: 'استرجاع', en: 'Restore' },
  'common.continue': { ar: 'متابعة', en: 'Continue' },
  'common.activeF': { ar: 'نشطة', en: 'Active' },
  'common.archivedF': { ar: 'مؤرشفة', en: 'Archived' },
  'common.archivedM': { ar: 'مؤرشف', en: 'Archived' },
  'common.exitHint': {
    ar: 'اضغط «رجوع» مرة أخرى للخروج',
    en: 'Press back again to exit',
  },

  /* قفل التطبيق (مغلق ع1 — 02_ui_spec_2.8.0 §4) */
  'lock.title': { ar: 'التطبيق المالي', en: 'Financial App' },
  'lock.subtitle': {
    ar: 'أدخل رقمك السري لفتح التطبيق',
    en: 'Enter your PIN to unlock',
  },
  'lock.wrongPin': { ar: 'الرقم غير صحيح', en: 'Wrong PIN' },
  'lock.attempts': {
    ar: 'محاولة خاطئة رقم {n}',
    en: 'Wrong attempt #{n}',
  },
  'lock.biometric': { ar: 'الدخول بالبصمة', en: 'Unlock with biometrics' },
  'lock.settingsToggle': {
    ar: 'قفل التطبيق برقم سري',
    en: 'Lock app with PIN',
  },
  'lock.settingsDesc': {
    ar: 'يُطلب الرقم عند كل تشغيل للتطبيق',
    en: 'PIN required on every app start',
  },
  'lock.setupTitle': { ar: 'تعيين الرقم السري', en: 'Set your PIN' },
  'lock.setupSubtitle': {
    ar: 'رقم من 4 إلى 8 خانات، أرقام فقط',
    en: '4–8 digits, numbers only',
  },
  'lock.pinMismatch': {
    ar: 'الرقمان غير متطابقين — أعد الإدخال',
    en: "PINs don't match — try again",
  },
  'lock.cryptoUnavailable': {
    ar: 'بيئة التشفير غير متاحة — لا يمكن تعيين القفل هنا',
    en: 'Crypto unavailable — cannot set up lock here',
  },
  'settings.appLock.on': { ar: 'مفعّل', en: 'Enabled' },
  'settings.appLock.off': { ar: 'معطّل', en: 'Disabled' },
  'lock.setup.save': { ar: 'حفظ وتفعيل', en: 'Save and enable' },
  'lock.setup.invalid': {
    ar: 'رقم غير صالح: 4 إلى 8 خانات، أرقام فقط',
    en: 'Invalid PIN: 4–8 digits, numbers only',
  },

  /* الشريط السفلي */
  'bottombar.settings': { ar: 'الإعدادات', en: 'Settings' },
  'bottombar.debts': { ar: 'الديون', en: 'Debts' },
  'bottombar.plans': { ar: 'الخطط', en: 'Plans' },
  'bottombar.reports': { ar: 'التقارير', en: 'Reports' },

  /* أيام الأسبوع (خيار اليوم الأول) */
  'day.saturday': { ar: 'السبت', en: 'Saturday' },
  'day.sunday': { ar: 'الأحد', en: 'Sunday' },
  'day.monday': { ar: 'الاثنين', en: 'Monday' },
  'day.tuesday': { ar: 'الثلاثاء', en: 'Tuesday' },
  'day.wednesday': { ar: 'الأربعاء', en: 'Wednesday' },
  'day.thursday': { ar: 'الخميس', en: 'Thursday' },
  'day.friday': { ar: 'الجمعة', en: 'Friday' },

  /* أنواع الحركة (الإعداد الافتراضي) */
  'eventtype.expense': { ar: 'مصروف', en: 'Expense' },
  'eventtype.income': { ar: 'إيراد', en: 'Income' },
  'eventtype.transfer': { ar: 'تحويل', en: 'Transfer' },
  'eventtype.return': { ar: 'مرتجع', en: 'Return' },
  'eventtype.lastUsed': { ar: 'آخر نوع مستخدم', en: 'Last used type' },

  /* الثيم */
  'theme.light': { ar: 'نهاري', en: 'Light' },
  'theme.dark': { ar: 'ليلي', en: 'Dark' },
  'theme.system': { ar: 'النظام', en: 'System' },

  /* حالة العرض */
  'status.active': { ar: 'نشط', en: 'Active' },
  'status.archived': { ar: 'مؤرشف', en: 'Archived' },
  'status.all': { ar: 'الكل', en: 'All' },

  /* الإعدادات */
  'settings.title': { ar: 'الإعدادات', en: 'Settings' },
  'settings.tab.general': { ar: 'عمومي', en: 'General' },
  'settings.tab.wallets': { ar: 'محافظ', en: 'Wallets' },
  'settings.tab.currencies': { ar: 'عملات', en: 'Currencies' },
  'settings.tab.categories': { ar: 'تصنيفات', en: 'Categories' },
  'settings.tab.people': { ar: 'أشخاص', en: 'People' },
  'settings.section.general': { ar: 'الإعدادات العامة', en: 'General' },
  'settings.section.wallets': { ar: 'المحافظ', en: 'Wallets' },
  'settings.section.currencies': { ar: 'العملات', en: 'Currencies' },
  'settings.section.categories': { ar: 'التصنيفات', en: 'Categories' },
  'settings.section.people': { ar: 'الأشخاص', en: 'People' },
  'settings.section.backup': { ar: 'النسخ الاحتياطي', en: 'Backup' },
  'settings.general.defaultEventType': {
    ar: 'نوع الحركة الافتراضي',
    en: 'Default event type',
  },
  'settings.general.defaultEventType.hint': {
    ar: 'يُفتح عليه تبويب نافذة تسجيل الحركة.',
    en: 'The transaction dialog opens on this tab.',
  },
  'settings.general.categoryRequired': {
    ar: 'التصنيف إلزامي',
    en: 'Category required',
  },
  'settings.general.categoryRequired.hint': {
    ar: 'سيُطلَب التصنيف في الإيرادات والمصروفات والمرتجعات.',
    en: 'A category will be required for income, expenses, and returns.',
  },
  'settings.general.feeCategory': {
    ar: 'التصنيف الافتراضي لرسوم التحويل',
    en: 'Default transfer fee category',
  },
  'settings.general.feeCategory.legacyWarning': {
    ar: 'يوجد {n} من حركات رسوم التحويل القديمة مصنَّفة تحت تصنيفات أخرى. هذه الحركات لن تتغير. هل تريد المتابعة؟',
    en: 'There are {n} older transfer fee events assigned to other categories. Those events will not change. Continue?',
  },
  'settings.general.firstDayOfWeek': {
    ar: 'اليوم الأول من الأسبوع',
    en: 'First day of week',
  },
  'settings.general.theme': { ar: 'الوضع الليلي', en: 'Night mode' },
  'settings.language.label': { ar: 'لغة الواجهة', en: 'Interface language' },
  'settings.language.hint': {
    ar: 'تتبعها أرقام العرض واتجاه الواجهة.',
    en: 'Display digits and layout direction follow it.',
  },
  'settings.language.ar': { ar: 'العربية', en: 'العربية' },
  'settings.language.en': { ar: 'English', en: 'English' },
  'settings.backup.hint': {
    ar: 'صدِّر بياناتك كملف نسخة احتياطية، أو استورد نسخة موجودة. الاستيراد يستبدل كل البيانات الحالية. الملف يُحفَظ بلا تشفير، فاحتفظ به في مكان آمن.',
    en: 'Export your data as a backup file, or import an existing one. Import replaces all current data. The file is stored unencrypted, so keep it safe.',
  },
  'settings.backup.export': { ar: 'تصدير نسخة', en: 'Export backup' },
  'settings.backup.import': { ar: 'استيراد نسخة', en: 'Import backup' },
  'settings.backup.fileTooLarge': {
    ar: 'حجم الملف يتجاوز 100 ميجابايت.',
    en: 'File size exceeds 100 MB.',
  },
  'settings.backup.invalidFile': {
    ar: 'ملف النسخة الاحتياطية غير صالح.',
    en: 'Invalid backup file.',
  },
  'settings.backup.newerVersion': {
    ar: 'هذه النسخة من إصدار أحدث (v{v}). يُرجى تحديث التطبيق أولاً.',
    en: 'This backup is from a newer version (v{v}). Please update the app first.',
  },
  'settings.backup.preRestoreSaved': {
    ar: 'تم حفظ نسخة أمان تلقائية من بياناتك الحالية قبل الاستعادة.',
    en: 'A safety backup of your current data was saved before the restore.',
  },
  'settings.backup.importSuccess': {
    ar: 'تم استيراد البيانات بنجاح. سيُعاد تحميل التطبيق.',
    en: 'Data imported successfully. The app will reload.',
  },

  /* تبويب المحافظ */
  'settings.empty.wallets': {
    ar: 'لا توجد محافظ في هذا التبويب.',
    en: 'No wallets in this tab.',
  },
  'wallet.allowNegative': { ar: '· تسمح بالسالب', en: '· Allows negative' },
  'wallet.add': { ar: '+ إضافة محفظة', en: '+ Add wallet' },

  /* تبويب العملات */
  'settings.empty.currencies': {
    ar: 'لا توجد عملات في هذا التبويب.',
    en: 'No currencies in this tab.',
  },
  'currency.decimals': { ar: '{n} خانات', en: '{n} decimals' },
  'currency.primary': { ar: '· رئيسية', en: '· Primary' },
  'currency.add': { ar: '+ إضافة عملة', en: '+ Add currency' },

  /* تبويب التصنيفات */
  'category.expense': { ar: 'مصروف', en: 'Expense' },
  'category.income': { ar: 'إيراد', en: 'Income' },
  'category.both': { ar: 'مشترك', en: 'Both' },
  'settings.empty.categories': {
    ar: 'لا توجد عناصر في هذا القسم.',
    en: 'No items in this section.',
  },
  'settings.categories.feeDefaultWarning': {
    ar: 'هذا التصنيف معيَّن كتصنيف افتراضي لرسوم التحويل. اختر تصنيفاً بديلاً من الإعدادات قبل الأرشفة.',
    en: 'This category is set as the default transfer fee category. Choose a replacement in Settings before archiving.',
  },
  'category.add': { ar: '+ إضافة تصنيف', en: '+ Add category' },

  /* تبويب الأشخاص */
  'settings.empty.people': {
    ar: 'لا يوجد أشخاص في هذا التبويب.',
    en: 'No people in this tab.',
  },
  'person.add': { ar: '+ إضافة شخص', en: '+ Add person' },
};

/**
 * استبدال معاملات النص: '{n}' → القيمة. القيم المستوفاة تمرّ أيضاً
 * بسياسة أرقام العرض فتُصاغ أرقامها بلغة الواجهة.
 */
function interpolate(
  text: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value !== undefined
      ? toDisplayDigits(String(value))
      : match;
  });
}

/** ترجمة مفتاح بلغة معيّنة؛ المفتاح المجهول يُعاد كما هو. */
export function t(key: string, lang?: AppLanguage): string {
  const l = lang ?? currentLanguage;
  const entry = STRINGS[key];
  if (!entry) return key;
  return entry[l];
}

/** ترجمة مع استيفاء معاملات؛ لغة العرض الحالية. */
export function tParams(
  key: string,
  params: Record<string, string | number>,
  lang?: AppLanguage,
): string {
  return interpolate(t(key, lang), params);
}

/* ---------- Hooks ---------- */

/** اللغة من جدول الإعدادات مباشرة (تفاعلية مع التغيير). */
export function useLanguage(): AppLanguage {
  return useLiveQuery(async () => getLanguage(), [], 'ar');
}

/** دالة ترجمة مربوطة بلغة الرسم الحالية، مع دعم الاستيفاء. */
export function useT(): (
  key: string,
  params?: Record<string, string | number>,
) => string {
  const lang = useLanguage();
  return (key: string, params?: Record<string, string | number>) =>
    tParams(key, params ?? {}, lang);
}
