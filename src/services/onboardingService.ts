import { db } from '../db/database';
import type { CategoryType } from '../db/types';
import { ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { createCategory } from './categoryService';
import { getCurrentLanguage } from '../app/i18n';
import { createCurrency } from './currencyService';
import { createWallet } from './walletService';
import { SETTINGS_KEYS } from './settingsService';

/**
 * شاشة الدخول الأولى (المواصفة 02 §4.0 و01 §11.1، مع طلب صاحب
 * المشروع في ب5): تُنشأ في معاملة ذرية واحدة:
 *   العملة الرئيسية ← المحفظة الأولى (ورصيدها البدئي إن وُجد) ←
 *   18 تصنيفاً افتراضياً ← الإعدادات (أول الأسبوع، الوضع، العملة
 *   الرئيسية، تصنيف رسوم التحويل الافتراضي، وسم إتمام الإعداد).
 */

export const ONBOARDED_KEY = 'onboarded';

export interface OnboardingCurrencyInput {
  name: string;
  code: string;
  symbol?: string;
  decimalPlaces: number;
}

export interface CompleteOnboardingInput {
  currency: OnboardingCurrencyInput;
  walletName: string;
  /**
   * الرصيد البدئي كما يكتبه المستخدم (وحدات العرض، مثل 500 تعني 500.00).
   * تحوّله createWallet إلى وحدات التخزين (×10^4) — لا تُمرَّر وحدات مخزّنة.
   */
  initialBalance?: number | null;
  /** اصطلاح getDay الموحد: 0 = الأحد … 6 = السبت (ع1 — مواصفة 2.13.0 §3.1). */
  firstDayOfWeek: number;
  themeMode?: 'light' | 'dark' | 'system';
}

/** التصنيفات الافتراضية الـ18: 5 إيراد، 12 مصروف، 1 مشترك (01 §11.1). */
export const DEFAULT_CATEGORIES: Array<{
  name: { ar: string; en: string };
  type: CategoryType;
  icon: string;
  fee?: boolean;
}> = [
  // إيراد
  { name: { ar: 'راتب', en: 'Salary' }, type: 'INCOME', icon: 'payments' },
  { name: { ar: 'بيع', en: 'Sales' }, type: 'INCOME', icon: 'storefront' },
  { name: { ar: 'مكافأة', en: 'Bonus' }, type: 'INCOME', icon: 'emoji_events' },
  { name: { ar: 'استثمار', en: 'Investment' }, type: 'INCOME', icon: 'trending_up' },
  { name: { ar: 'إيرادات أخرى', en: 'Other income' }, type: 'INCOME', icon: 'add_circle_outline' },
  // مصروف
  { name: { ar: 'طعام', en: 'Food' }, type: 'EXPENSE', icon: 'restaurant' },
  { name: { ar: 'مواصلات', en: 'Transport' }, type: 'EXPENSE', icon: 'directions_car' },
  { name: { ar: 'فواتير', en: 'Bills' }, type: 'EXPENSE', icon: 'receipt_long' },
  { name: { ar: 'إيجار', en: 'Rent' }, type: 'EXPENSE', icon: 'home' },
  { name: { ar: 'صحة', en: 'Health' }, type: 'EXPENSE', icon: 'medical_services' },
  { name: { ar: 'تعليم', en: 'Education' }, type: 'EXPENSE', icon: 'school' },
  { name: { ar: 'ترفيه', en: 'Entertainment' }, type: 'EXPENSE', icon: 'movie' },
  { name: { ar: 'ملابس', en: 'Clothing' }, type: 'EXPENSE', icon: 'checkroom' },
  { name: { ar: 'صيانة', en: 'Maintenance' }, type: 'EXPENSE', icon: 'build' },
  { name: { ar: 'تبرعات وصدقات', en: 'Donations' }, type: 'EXPENSE', icon: 'volunteer_activism' },
  { name: { ar: 'رسوم تحويل/عمولات', en: 'Transfer fees' }, type: 'EXPENSE', icon: 'swap_horiz', fee: true },
  { name: { ar: 'مصاريف أخرى', en: 'Other expenses' }, type: 'EXPENSE', icon: 'more_horiz' },
  // مشترك
  { name: { ar: 'هدايا', en: 'Gifts' }, type: 'BOTH', icon: 'redeem' },
];

function putSetting(key: string, value: string, now: number): void {
  void db.table('settings').put({ key, value, updatedAt: now });
}

/**
 * هل اكتمل الإعداد الأول؟
 * — علم «onboarded» من إتمام الشاشة الأولى، أو
 * — وجودعملات جاهزة سابقاً (جهاز مستعمل بك:اسم من قبل الإعداد
 *   لم يتوفر له علم). هذا يحمي المستخدمين التف قاعدة بيانات سابق
 *   من رؤية شاشة الدخول من جديد.
 */
export async function isOnboardingDone(): Promise<boolean> {
  const flag = await db.table('settings').get(ONBOARDED_KEY);
  if (flag?.value === 'true') return true;
  const currenciesCount = await db.table('currencies').count();
  return currenciesCount > 0;
}

/**
 * إنشاء بيانات أول التشغيل — معاملة ذرية واحدة (02 §4.0).
 * لا تُنشأ أي كيانات أخرى (لا أشخاص، لا ديون، لا خطط).
 */
export async function completeOnboarding(
  input: CompleteOnboardingInput,
): Promise<number> {
  if (!input.walletName.trim()) {
    throw new ValidationError('اسم المحفظة الأولى إلزامي.');
  }
  if (
    !Number.isInteger(input.firstDayOfWeek) ||
    input.firstDayOfWeek < 0 ||
    input.firstDayOfWeek > 6
  ) {
    throw new ValidationError(
      'اليوم الأول من الأسبوع إلزامي (اختر يوماً من السبعة).',
    );
  }
  if (!input.currency.code.trim() || !input.currency.name.trim()) {
    throw new ValidationError('العملة الرئيسية إلزامية.');
  }

  if (await isOnboardingDone()) {
    throw new ValidationError('تم إتمام الإعداد الأول سابقاً.');
  }

  return runInTransaction(async () => {
    const now = Date.now();

    // 1) العملة الرئيسية.
    const currencyId = await createCurrency({
      name: input.currency.name,
      code: input.currency.code,
      symbol: input.currency.symbol,
      decimalPlaces: input.currency.decimalPlaces,
    });

    // 2) المحفظة الأولى ورصيدها البدئي (حركة INITIAL_BALANCE تصنع
    //    داخل createWallet عند وجود الرصيد).
    await createWallet({
      name: input.walletName,
      currencyId,
      initialBalance: input.initialBalance ?? undefined,
    });

    // 3) التصنيفات الافتراضية الـ18.
    let feeCategoryId: number | null = null;
    // أسماء البذر تتبع لغة الواجهة لحظة الإعداد (استثناء طبقي موثق:
    // الخدمة تقرأ اللغة الحالية لإنشاء بيانات بلغة المستخدم).
    const lang = getCurrentLanguage();
    for (const cat of DEFAULT_CATEGORIES) {
      const id = await createCategory({
        name: cat.name[lang],
        type: cat.type,
        icon: cat.icon,
      });
      if (cat.fee === true) feeCategoryId = id;
    }

    // 4) الإعدادات.
    putSetting(
      SETTINGS_KEYS.FIRST_DAY_OF_WEEK,
      String(input.firstDayOfWeek),
      now,
    );
    putSetting(SETTINGS_KEYS.PRIMARY_CURRENCY_ID, String(currencyId), now);
    if (input.themeMode) {
      putSetting(SETTINGS_KEYS.THEME_MODE, input.themeMode, now);
    }
    if (feeCategoryId !== null) {
      putSetting(
        SETTINGS_KEYS.DEFAULT_TRANSFER_FEE_CATEGORY_ID,
        String(feeCategoryId),
        now,
      );
    }
    putSetting(ONBOARDED_KEY, 'true', now);

    return currencyId;
  });
}
