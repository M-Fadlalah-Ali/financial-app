import { db } from '../db/database';
import type { CategoryType } from '../db/types';
import { ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { createCategory } from './categoryService';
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
  initialBalanceStored?: number | null;
  /** اصطلاح getDay الموحد: 0 = الأحد … 6 = السبت (ع1 — مواصفة 2.13.0 §3.1). */
  firstDayOfWeek: number;
  themeMode?: 'light' | 'dark' | 'system';
}

/** التصنيفات الافتراضية الـ18: 5 إيراد، 12 مصروف، 1 مشترك (01 §11.1). */
export const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: CategoryType;
  icon: string;
}> = [
  // إيراد
  { name: 'راتب', type: 'INCOME', icon: 'payments' },
  { name: 'بيع', type: 'INCOME', icon: 'storefront' },
  { name: 'مكافأة', type: 'INCOME', icon: 'emoji_events' },
  { name: 'استثمار', type: 'INCOME', icon: 'trending_up' },
  { name: 'إيرادات أخرى', type: 'INCOME', icon: 'add_circle_outline' },
  // مصروف
  { name: 'طعام', type: 'EXPENSE', icon: 'restaurant' },
  { name: 'مواصلات', type: 'EXPENSE', icon: 'directions_car' },
  { name: 'فواتير', type: 'EXPENSE', icon: 'receipt_long' },
  { name: 'إيجار', type: 'EXPENSE', icon: 'home' },
  { name: 'صحة', type: 'EXPENSE', icon: 'medical_services' },
  { name: 'تعليم', type: 'EXPENSE', icon: 'school' },
  { name: 'ترفيه', type: 'EXPENSE', icon: 'movie' },
  { name: 'ملابس', type: 'EXPENSE', icon: 'checkroom' },
  { name: 'صيانة', type: 'EXPENSE', icon: 'build' },
  { name: 'تبرعات وصدقات', type: 'EXPENSE', icon: 'volunteer_activism' },
  { name: 'رسوم تحويل/عمولات', type: 'EXPENSE', icon: 'swap_horiz' },
  { name: 'مصاريف أخرى', type: 'EXPENSE', icon: 'more_horiz' },
  // مشترك
  { name: 'هدايا', type: 'BOTH', icon: 'redeem' },
];

const FEE_CATEGORY_NAME = 'رسوم تحويل/عمولات';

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
      initialBalance: input.initialBalanceStored ?? undefined,
    });

    // 3) التصنيفات الافتراضية الـ18.
    let feeCategoryId: number | null = null;
    for (const cat of DEFAULT_CATEGORIES) {
      const id = await createCategory({
        name: cat.name,
        type: cat.type,
        icon: cat.icon,
      });
      if (cat.name === FEE_CATEGORY_NAME) feeCategoryId = id;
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
