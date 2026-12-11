import { db } from '../db/database';

/**
 * التذكير الدوري بالنسخ الاحتياطي (مغلق ع11 — المواصفة 03 §5).
 *
 * المنطق: تذكير فقط عندما (أ) توجد ذخيرة فعلية (حركة مالية واحدة على
 * الأقل) و(ب) مضى على آخر نسخة 30 يوماً أو لا توجد نسخة سابقة.
 * القرار 30 بدل مثال التحليل (14): إيقاع شهري يقلل إرهاق التنبيه —
 * موثق في 03 §5. مفتاح last_backup_at يُكتب بعد كل تصدير ناجح.
 */

/** بعد كم يوماً من آخر نسخة يظهر التذكير؟ (03 §5) */
export const BACKUP_REMINDER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_BACKUP_KEY = 'last_backup_at';

export interface BackupReminderState {
  /** هل يلزم إظهار التذكير؟ */
  remind: boolean;
  /** كم يوماً مضى على آخر نسخة؟ null = لا توجد نسخة سابقة إطلاقاً. */
  daysSince: number | null;
}

async function readLastBackupAt(): Promise<number | null> {
  const row = await db.table('settings').get(LAST_BACKUP_KEY);
  if (!row || typeof row.value !== 'string') return null;
  const n = Number(row.value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** يُستدعى بعد كل تصدير ناجح (يدوي أو نسخة أمان قبل الاستيراد). */
export async function recordBackupNow(now = Date.now()): Promise<void> {
  await db.table('settings').put({
    key: LAST_BACKUP_KEY,
    value: String(now),
    updatedAt: now,
  });
}

/** يزيل أثر آخر نسخة (اختبارات فقط). */
export async function clearBackupReminderForTests(): Promise<void> {
  await db.table('settings').delete(LAST_BACKUP_KEY);
}

/**
 * حالة التذكير الحالية. لا تقرأ آخر نسخة إلا إن وُجدت ذخيرة فعلية،
 * فتطبيق فارغ لا يستحق تنبيهاً (03 §5-أ).
 */
export async function getBackupReminderState(
  now = Date.now(),
): Promise<BackupReminderState> {
  const eventsCount = await db.table('financialEvents').count();
  if (eventsCount === 0) {
    return { remind: false, daysSince: null };
  }
  const last = await readLastBackupAt();
  if (last === null) {
    return { remind: true, daysSince: null };
  }
  const daysSince = Math.floor((now - last) / DAY_MS);
  return {
    remind: daysSince >= BACKUP_REMINDER_DAYS,
    daysSince,
  };
}
