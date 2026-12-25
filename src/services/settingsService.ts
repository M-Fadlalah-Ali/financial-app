import { db } from '../db/database';
import type { EventType } from '../db/types';
import { ValidationError } from '../db/errors';

/**
 * Settings table keys.
 * Reference: 03 §3.4.1
 */
export const SETTINGS_KEYS = {
  DEFAULT_EVENT_TYPE: 'default_event_type',
  LAST_EVENT_TYPE: 'last_event_type',
  CATEGORY_REQUIRED: 'category_required',
  DEFAULT_TRANSFER_FEE_CATEGORY_ID: 'default_transfer_fee_category_id',
  PRIMARY_CURRENCY_ID: 'primary_currency_id',
  FIRST_DAY_OF_WEEK: 'first_day_of_week',
  THEME_MODE: 'theme_mode',
  LANGUAGE: 'app_language',
  APP_LOCK_ENABLED: 'app_lock_enabled',
  APP_LOCK_HASH: 'app_lock_hash',

  // الجولة 3 — 2.33.0: حالة محاولات الدخول الخاطئة (انتظار متصاعد).
  // محفوظة على الجهاز ولا تُصدَّر مع النسخة الاحتياطية.
  APP_LOCK_ATTEMPTS: 'app_lock_attempts',

  // 2.20.0 §8.3 — مفتاح تفعيل الوسوم (أمر المالك): إيقافه عرضي فقط
  // ولا يمس بيانات الوسوم إطلاقاً.
  TAGS_ENABLED: 'tags_enabled',

  // 2.21.0 §9.3 — تذكير الديون: تفعيل القناة النظامية ونافذة الأيام.
  DEBT_REMINDERS_ENABLED: 'debt_reminders_enabled',
  DEBT_REMINDER_DAYS: 'debt_reminder_days',
} as const;

export type SettingKey =
  (typeof SETTINGS_KEYS)[keyof typeof SETTINGS_KEYS];

export type DefaultEventType =
  | 'EXPENSE'
  | 'INCOME'
  | 'TRANSFER'
  | 'RETURN'
  | 'LAST_USED';

export type DialogEventType =
  | 'EXPENSE'
  | 'INCOME'
  | 'TRANSFER'
  | 'RETURN';

export type ThemeMode = 'light' | 'dark' | 'system';

const FALLBACK_DEFAULT_EVENT_TYPE: DefaultEventType = 'EXPENSE';
const FALLBACK_LAST_EVENT_TYPE: DialogEventType = 'EXPENSE';
const FALLBACK_THEME_MODE: ThemeMode = 'light';

async function readRaw(key: SettingKey): Promise<string | undefined> {
  const row = await db.table('settings').get(key);
  return row?.value;
}

async function writeRaw(key: SettingKey, value: string): Promise<void> {
  await db.table('settings').put({
    key,
    value,
    updatedAt: Date.now(),
  });
}

/* ---- default_event_type — 03 §3.4.1, 02 §4.6.6 ---- */

export async function getDefaultEventTypeSetting(): Promise<DefaultEventType> {
  const raw = await readRaw(SETTINGS_KEYS.DEFAULT_EVENT_TYPE);
  if (
    raw === 'EXPENSE' ||
    raw === 'INCOME' ||
    raw === 'TRANSFER' ||
    raw === 'RETURN' ||
    raw === 'LAST_USED'
  ) {
    return raw;
  }
  return FALLBACK_DEFAULT_EVENT_TYPE;
}

export async function setDefaultEventType(
  value: DefaultEventType,
): Promise<void> {
  await writeRaw(SETTINGS_KEYS.DEFAULT_EVENT_TYPE, value);
}

/* ---- last_event_type — 03 §3.4.1, 02 §4.6.6 ---- */

export async function getLastEventType(): Promise<DialogEventType> {
  const raw = await readRaw(SETTINGS_KEYS.LAST_EVENT_TYPE);
  if (
    raw === 'EXPENSE' ||
    raw === 'INCOME' ||
    raw === 'TRANSFER' ||
    raw === 'RETURN'
  ) {
    return raw;
  }
  return FALLBACK_LAST_EVENT_TYPE;
}

/**
 * Records the dialog-level type of the last saved event.
 * Called inside the same transaction as the event save.
 * Reference: 02 §4.6.6
 */
export async function recordLastEventType(
  type: EventType,
): Promise<void> {
  const dialogType = toDialogEventType(type);
  if (dialogType === undefined) return;
  await writeRaw(SETTINGS_KEYS.LAST_EVENT_TYPE, dialogType);
}

function toDialogEventType(
  type: EventType,
): DialogEventType | undefined {
  switch (type) {
    case 'INCOME':
      return 'INCOME';
    case 'EXPENSE':
      return 'EXPENSE';
    case 'TRANSFER':
      return 'TRANSFER';
    case 'RETURN_EXPENSE':
    case 'RETURN_INCOME':
      return 'RETURN';
    default:
      return undefined;
  }
}

/**
 * Returns the tab on which the event dialog should open.
 * Reference: 02 §4.6.6
 */
export async function resolveInitialEventType(): Promise<DialogEventType> {
  const setting = await getDefaultEventTypeSetting();
  if (setting === 'LAST_USED') {
    return getLastEventType();
  }
  return setting;
}

/* ---- category_required — 03 §3.4.1, 02 §4.6.6 ---- */

export async function getCategoryRequired(): Promise<boolean> {
  const raw = await readRaw(SETTINGS_KEYS.CATEGORY_REQUIRED);
  return raw === '1';
}

export async function setCategoryRequired(
  required: boolean,
): Promise<void> {
  await writeRaw(
    SETTINGS_KEYS.CATEGORY_REQUIRED,
    required ? '1' : '0',
  );
}

/* ---- default_transfer_fee_category_id — 03 §3.4.1 ---- */

export async function getDefaultTransferFeeCategoryId(): Promise<
  number | undefined
> {
  const raw = await readRaw(
    SETTINGS_KEYS.DEFAULT_TRANSFER_FEE_CATEGORY_ID,
  );
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) ? parsed : undefined;
}

export async function setDefaultTransferFeeCategoryId(
  id: number | undefined,
): Promise<void> {
  await writeRaw(
    SETTINGS_KEYS.DEFAULT_TRANSFER_FEE_CATEGORY_ID,
    id === undefined ? '' : String(id),
  );
}

/* ---- primary_currency_id — 03 §3.4.1 ---- */

export async function getPrimaryCurrencyId(): Promise<
  number | undefined
> {
  const raw = await readRaw(SETTINGS_KEYS.PRIMARY_CURRENCY_ID);
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) ? parsed : undefined;
}

export async function setPrimaryCurrencyId(
  id: number,
): Promise<void> {
  await writeRaw(
    SETTINGS_KEYS.PRIMARY_CURRENCY_ID,
    String(id),
  );
}

/* ---- first_day_of_week — 03 §3.4.1 ---- */

export async function getFirstDayOfWeek(): Promise<
  number | undefined
> {
  const raw = await readRaw(SETTINGS_KEYS.FIRST_DAY_OF_WEEK);
  if (raw === undefined) return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (
    !Number.isInteger(parsed) ||
    parsed < 0 ||
    parsed > 6
  ) {
    return undefined;
  }
  return parsed;
}

export async function setFirstDayOfWeek(
  day: number,
): Promise<void> {
  if (!Number.isInteger(day) || day < 0 || day > 6) {
    throw new ValidationError(
      `Invalid first day of week: ${day}`,
    );
  }
  await writeRaw(
    SETTINGS_KEYS.FIRST_DAY_OF_WEEK,
    String(day),
  );
}

/* ---- theme_mode — 03 §3.4.1 ---- */

export async function getThemeMode(): Promise<ThemeMode> {
  const raw = await readRaw(SETTINGS_KEYS.THEME_MODE);
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return FALLBACK_THEME_MODE;
}

export async function setThemeMode(
  mode: ThemeMode,
): Promise<void> {
  await writeRaw(SETTINGS_KEYS.THEME_MODE, mode);
}

/* ---- app_language — التوطين (المرحلة 4) ---- */

/** العربية افتراضياً؛ الإنجليزية خيار معلن منذ المرحلة 4. */
export type AppLanguage = 'ar' | 'en';

const FALLBACK_APP_LANGUAGE: AppLanguage = 'ar';

export async function getLanguage(): Promise<AppLanguage> {
  const raw = await readRaw(SETTINGS_KEYS.LANGUAGE);
  if (raw === 'ar' || raw === 'en') {
    return raw;
  }
  return FALLBACK_APP_LANGUAGE;
}

export async function setLanguage(lang: AppLanguage): Promise<void> {
  await writeRaw(SETTINGS_KEYS.LANGUAGE, lang);
}

/* ---- tags_enabled — 2.20.0 §8.3 ---- */

/**
 * الوسوم مفعّلة افتراضياً: غياب المفتاح يعني مفعّلاً (الملفات والجهاز
 * القديمان قبل 2.20.0 لا يكتبان المفتاح أصلاً) — القيمة '0' وحدها
 * تعني الإيقاف.
 */
export async function isTagsEnabled(): Promise<boolean> {
  const raw = await readRaw(SETTINGS_KEYS.TAGS_ENABLED);
  return raw !== '0';
}

/** يثبت حالة المفتاح — الإيقاف عرضي بلا مساس صفوف tags إطلاقاً. */
export async function setTagsEnabled(enabled: boolean): Promise<void> {
  await writeRaw(SETTINGS_KEYS.TAGS_ENABLED, enabled ? '1' : '0');
}

/* ---- debt reminders — 2.21.0 §9.3 ---- */

/**
 * تذكير الديون مفعّل افتراضياً: غياب المفتاح يعني مفعّلاً بنمط
 * الوسوم نفسه — و'0' وحدها تعني الإيقاف.
 */
export async function isDebtRemindersEnabled(): Promise<boolean> {
  const raw = await readRaw(SETTINGS_KEYS.DEBT_REMINDERS_ENABLED);
  return raw !== '0';
}

/** يثبت حالة مفتاح التذكير — الإيقاف يمنع الجدولة كلياً في الفحص اليومي. */
export async function setDebtRemindersEnabled(enabled: boolean): Promise<void> {
  await writeRaw(
    SETTINGS_KEYS.DEBT_REMINDERS_ENABLED,
    enabled ? '1' : '0',
  );
}

/** نافذة الأيام الثلاثية المعتمدة قبل الاستحقاق. */
const DEBT_REMINDER_DAYS_SET = [1, 3, 7] as const;

/**
 * نافذة التذكير بالأيام — الغياب يعني 3 (الافتراضي)، وقيمة قديمة
 * تالفة غير معروفة تُطبَّع إلى 3 عند القراءة (أمان خلفي بعقد ع12).
 */
export async function getDebtReminderDays(): Promise<number> {
  const raw = await readRaw(SETTINGS_KEYS.DEBT_REMINDER_DAYS);
  const n = raw === undefined || raw === null ? NaN : Number(raw);
  return (DEBT_REMINDER_DAYS_SET as readonly number[]).includes(n) ? n : 3;
}

/** يقبل الثلاثية فقط — ما عداه رفض صريح. */
export async function setDebtReminderDays(days: number): Promise<void> {
  if (!(DEBT_REMINDER_DAYS_SET as readonly number[]).includes(days)) {
    throw new ValidationError('نافذة التذكير يجب أن تكون 1 أو 3 أو 7 أيام.');
  }
  await writeRaw(SETTINGS_KEYS.DEBT_REMINDER_DAYS, String(days));
}
