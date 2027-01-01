import { db } from './database';
import { StorageFullError } from './errors';

/**
 * Executes a composite database operation atomically.
 * Reference: 03 §6.12, §6.16.
 *
 * Note: `db.transaction` has a complex overloaded signature that causes
 * TypeScript to fail with TS2589 (excessively deep type instantiation)
 * when the tables parameter is dynamic. We cast the method to a simple
 * callable signature to bypass this known Dexie typing limitation.
 * Runtime behavior is unchanged.
 */
type TransactionFn = <T>(
  mode: 'r' | 'rw',
  tables: unknown,
  fn: () => Promise<T>
) => Promise<T>;

/**
 * 2.38.0 — رسالة امتلاء التخزين (البند 4 من مراجعة الجودة، بأمر المالك).
 * تُرمى حيثما فشل الحفظ لامتلاء مساحة الجهاز، وتُترجم في الواجهة عبر
 * SERVICE_MESSAGES. الصياغة عمداً: (1) لم يُحفظ شيء — المعاملة ذرية فلا
 * نصف كتابة، (2) بياناتك القائمة سليمة، (3) صدّر نسخة احتياطية قبل
 * حذف أي شيء — لأن المستخدم الذي يحرر المساحة بحذف التطبيق يفقد كل
 * شيء (allowBackup=false لا شبكة أمان خلفه).
 */
export const STORAGE_FULL_MESSAGE =
  'Device storage is full — nothing was saved, existing data is intact. Export a backup before freeing space, then try again.';

/** التعرف على خطأ الحصة عبر الأسماء المعيارية أو نص الرسالة —
 *  المتصفحات ترمي DOMException بالاسم QuotaExceededError، وDexie قد
 *  يلفه في inner، وسفاري القديم يخفيه خلف رسالة نصية فقط. */
function isQuotaError(e: unknown): boolean {
  const err = e as
    | { name?: string; inner?: { name?: string }; message?: string }
    | undefined;
  const name = err?.name ?? err?.inner?.name ?? '';
  if (name === 'QuotaExceededError' || name === 'QuotaExceeded') {
    return true;
  }
  return /quota/i.test(String(err?.message ?? ''));
}

export async function runInTransaction<T>(
  fn: () => Promise<T>
): Promise<T> {
  const tx = db.transaction.bind(db) as unknown as TransactionFn;
  try {
    return await tx('rw', db.tables, fn);
  } catch (e) {
    // 2.38.0: كل حفظ مالي في التطبيق يمر من هنا — نقطة واحدة تلتقط
    // الامتلاء أياً كان مصدره (منطق المعاملة أو لحظة إثباتها) وتحوله
    // إلى رسالة واضحة بدل انفجار عام عبر حاجز الأخطاء. ما عدا ذلك
    // يُعاد كما هو حرفياً.
    if (isQuotaError(e)) {
      throw new StorageFullError(STORAGE_FULL_MESSAGE);
    }
    throw e;
  }
}

/**
 * معاملة قراءة فقط على كل الجداول (مغلق ع10 — 03_technical_spec_2.9.0 §3.1):
 * التصدير يجمع الجداول داخل لحظة تماسك واحدة بدل قراءات متفرقة.
 */
export async function runInReadTransaction<T>(
  fn: () => Promise<T>
): Promise<T> {
  const tx = db.transaction.bind(db) as unknown as TransactionFn;
  return tx('r', db.tables, fn);
}
