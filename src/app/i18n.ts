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

  /* النسخ الاحتياطية: التشفير والبصمة والتذكير (ع2، ع10، ع11 — 03 §2-§5) */
  'settings.backup.exportEncrypted': {
    ar: 'تصدير مشفّر',
    en: 'Export encrypted',
  },
  'backup.enc.title': {
    ar: 'تشفير النسخة الاحتياطية',
    en: 'Encrypt the backup',
  },
  'backup.enc.desc': {
    ar: 'يُشفَّر الملف بكلمة مرور تختارها (8 خانات على الأقل). إن نُسيت الكلمة فلا استرداد ولا سؤال أمان — النسخة تضيع نهائياً.',
    en: 'The file is encrypted with a password you choose (8+ characters). If forgotten there is no recovery and no security question — the backup is lost forever.',
  },
  'backup.enc.password': { ar: 'كلمة المرور', en: 'Password' },
  'backup.enc.confirm': { ar: 'تأكيد كلمة المرور', en: 'Confirm password' },
  'backup.enc.short': {
    ar: 'كلمة المرور أقصر من 8 خانات',
    en: 'Password is shorter than 8 characters',
  },
  'backup.enc.mismatch': {
    ar: 'كلمتا المرور غير متطابقتين',
    en: "Passwords don't match",
  },
  'backup.enc.exportBtn': {
    ar: 'تشفير وتصدير',
    en: 'Encrypt and export',
  },
  'backup.enc.encryptedFile': {
    ar: 'هذا الملف مشفّر — أدخل كلمة مروره لفك التشفير',
    en: 'This file is encrypted — enter its password to decrypt',
  },
  'backup.enc.wrongPassword': {
    ar: 'كلمة المرور غير صحيحة أو الملف تالف',
    en: 'Wrong password or the file is corrupted',
  },
  'backup.enc.decryptBtn': {
    ar: 'فك التشفير والمتابعة',
    en: 'Decrypt and continue',
  },
  'backup.fingerprint.title': { ar: 'بصمة الملف', en: 'File fingerprint' },
  'backup.fingerprint.desc': {
    ar: 'هذه بصمة SHA-256 للملف الذي نُزّل الآن. احفظها أو قارنها قبل الاستيراد للتأكد أن الملف لم يُبدَّل في طريقه.',
    en: "This is the SHA-256 fingerprint of the file just downloaded. Keep it or compare it before importing to verify the file wasn't altered.",
  },
  'backup.fingerprint.close': { ar: 'تم', en: 'Done' },
  'backup.integrity.mismatch': {
    ar: 'فحص السلامة فشل: الملف تالف أو عُدّل بعد التصدير',
    en: 'Integrity check failed: the file is corrupted or was modified after export',
  },
  'backup.reminder.old': {
    ar: 'آخر نسخة احتياطية قبل {n} يوماً — صدّر نسخة الآن',
    en: 'Last backup was {n} days ago — export one now',
  },
  'backup.reminder.never': {
    ar: 'لا توجد نسخة احتياطية بعد — صدّر نسخة من بياناتك الآن',
    en: 'No backup yet — export your data now',
  },
  'backup.reminder.action': { ar: 'تصدير', en: 'Export' },
  'backup.reminder.dismiss': { ar: 'لاحقاً', en: 'Later' },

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
  // ع7 (مواصفة 2.13.0 §4): تمييز الإنجليزية بصدق — تغطية جزئية
  // (نصوص كثيرة خارج الكتالوج تظهر بالعربية في كلا الوضعين).
  'settings.language.en': {
    ar: 'English — تغطية جزئية',
    en: 'English — partial coverage',
  },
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

  /* الميزانية الشهرية (ع5.3 — 02_ui_spec_2.11.0) */
  'budget.title': { ar: 'الميزانية الشهرية', en: 'Monthly budget' },
  'budget.card.hint': {
    ar: 'حدد ميزانية شهرك لكل تصنيف',
    en: 'Set a monthly ceiling for each category',
  },
  'budget.card.limits': { ar: 'الحدود', en: 'Ceilings' },
  'budget.card.spent': { ar: 'صُرف', en: 'Spent' },
  'budget.month.prev': { ar: 'الشهر السابق', en: 'Previous month' },
  'budget.month.next': { ar: 'الشهر التالي', en: 'Next month' },
  'budget.month.1': { ar: 'يناير', en: 'January' },
  'budget.month.2': { ar: 'فبراير', en: 'February' },
  'budget.month.3': { ar: 'مارس', en: 'March' },
  'budget.month.4': { ar: 'أبريل', en: 'April' },
  'budget.month.5': { ar: 'مايو', en: 'May' },
  'budget.month.6': { ar: 'يونيو', en: 'June' },
  'budget.month.7': { ar: 'يوليو', en: 'July' },
  'budget.month.8': { ar: 'أغسطس', en: 'August' },
  'budget.month.9': { ar: 'سبتمبر', en: 'September' },
  'budget.month.10': { ar: 'أكتوبر', en: 'October' },
  'budget.month.11': { ar: 'نوفمبر', en: 'November' },
  'budget.month.12': { ar: 'ديسمبر', en: 'December' },
  'budget.add': { ar: '+ إضافة ميزانية', en: '+ Add budget' },
  'budget.empty.title': { ar: 'لا ميزانيات لهذا الشهر', en: 'No budgets for this month' },
  'budget.empty.desc': {
    ar: 'حدد سقفاً شهرياً لكل تصنيف تصرف فيه',
    en: 'Set a monthly ceiling for each category you spend in',
  },
  'budget.row.spentOf': { ar: 'صُرف {s} من {b}', en: 'Spent {s} of {b}' },
  'budget.row.remaining': { ar: 'متبقٍ {r}', en: '{r} left' },
  'budget.row.over': { ar: 'تجاوز بـ {r}', en: 'Over by {r}' },
  'budget.row.otherCurrency': {
    ar: 'هناك مصروفات بهذا التصنيف بعملات أخرى غير محسوبة',
    en: 'This category has expenses in other currencies — not counted here',
  },
  'budget.archivedTag': { ar: '· مؤرشف', en: '· Archived' },
  'budget.dialog.create': { ar: 'إضافة ميزانية', en: 'Add budget' },
  'budget.dialog.edit': { ar: 'تعديل ميزانية', en: 'Edit budget' },
  'budget.dialog.save': { ar: 'حفظ', en: 'Save' },
  'budget.dialog.cancel': { ar: 'إلغاء', en: 'Cancel' },
  'budget.dialog.category': { ar: 'التصنيف', en: 'Category' },
  'budget.dialog.currency': { ar: 'العملة', en: 'Currency' },
  'budget.dialog.amount': { ar: 'المبلغ', en: 'Amount' },
  'budget.dialog.month': { ar: 'الشهر', en: 'Month' },
  'budget.dialog.delete': { ar: 'حذف الميزانية', en: 'Delete budget' },
  'budget.dialog.deleteConfirm': {
    ar: 'سيُحذف سقف الميزانية فقط، ولن تُمس أي حركة. متابعة؟',
    en: 'Only the budget ceiling will be deleted — no transactions are touched. Continue?',
  },
  'budget.dialog.invalidAmount': {
    ar: 'أدخل مبلغاً موجباً.',
    en: 'Enter a positive amount.',
  },
  'budget.dialog.upsertConfirm': {
    ar: 'يوجد سقف لهذا التصنيف في هذا الشهر — سيُستبدل بالمبلغ الجديد. متابعة؟',
    en: 'A ceiling already exists for this category this month — it will be replaced with the new amount. Continue?',
  },

  /* البحث بالكلمة (ع4.1 — 02_ui_spec_2.11.0) */
  'search.title': { ar: 'البحث', en: 'Search' },
  'search.opener': { ar: 'ابحث في بياناتك…', en: 'Search your data…' },
  'search.placeholder': { ar: 'اكتب كلمة أو أكثر…', en: 'Type one or more words…' },
  'search.hint.title': { ar: 'ابحث في كل ما كتبته', en: 'Search everything you wrote' },
  'search.hint.desc': {
    ar: 'ملاحظات الحركات، وأسماء المحافظ والأشخاص والتصنيفات والخطط وملاحظاتها — حتى المؤرشف منها. التطبيع عربي: «أحمد» تُجده بـ«احمد».',
    en: 'Transaction notes, wallet/person/category/plan names and their notes — archived included. Arabic-normalized matching.',
  },
  'search.section.events': { ar: 'الحركات', en: 'Transactions' },
  'search.section.wallets': { ar: 'المحافظ', en: 'Wallets' },
  'search.section.people': { ar: 'الأشخاص', en: 'People' },
  'search.section.categories': { ar: 'التصنيفات', en: 'Categories' },
  'search.section.plans': { ar: 'الخطط', en: 'Plans' },
  'search.section.debts': { ar: 'الديون', en: 'Debts' },
  'search.noResults': { ar: 'لا نتائج', en: 'No results' },
  'search.noResultsHint': {
    ar: 'جرّب كلمة أقصر أو جزءاً من الكلمة',
    en: 'Try a shorter word or part of the word',
  },
  'search.more': { ar: '+{n} إضافية — كوّن الاستعلام', en: '+{n} more — refine the query' },

  /* ركن التنبيهات (2.18.0) */
  'notifications.opener': { ar: 'التنبيهات', en: 'Alerts' },
  'notifications.title': { ar: 'التنبيهات', en: 'Alerts' },
  'notifications.empty': {
    ar: 'لا تنبيهات — كل شيء تحت السيطرة.',
    en: 'No alerts — everything is under control.',
  },
  'notifications.section.recurring': {
    ar: 'حركات متكررة مستحقة',
    en: 'Due recurring transactions',
  },
  'notifications.section.debts': {
    ar: 'ديون تجاوزت استحقاقها',
    en: 'Overdue debts',
  },
  'notifications.section.plans': {
    ar: 'دفعات خطط مطلوبة',
    en: 'Due plan payments',
  },
  'notifications.dueOn': {
    ar: 'مستحق بتاريخ {d}',
    en: 'Due on {d}',
  },
  'notifications.record': { ar: 'تسجيل', en: 'Record' },
  'notifications.manageRules': { ar: 'إدارة القواعد', en: 'Manage rules' },
  'notifications.overdueBy': { ar: 'متأخر {n} يوماً', en: '{n} day(s) overdue' },
  'notifications.dueToday': { ar: 'مستحق اليوم', en: 'Due today' },
  'notifications.paymentDue': { ar: 'موعدها: {d}', en: 'Expected: {d}' },
  'notifications.remaining': { ar: 'المتبقي', en: 'Remaining' },
  'notifications.expected': { ar: 'المتوقع', en: 'Expected' },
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
