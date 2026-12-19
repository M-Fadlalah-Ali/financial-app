import { db } from './database';
import type { FinancialEvent } from './types';

/**
 * استعلامات مفهرسة لأحداث المحفظة (R4 — جولة إصلاح QC 2.23.0).
 *
 * قبل هذا: أربع نسخ مكررة من loadEventsForWallet في الخدمات، كلٌّ تسحب
 * جدول الحركات كاملاً ثم ترشّح في الذاكرة — O(كل الحركات) مع كل حفظ
 * وتعديل وتحقق رصيد، ويتفاقم مع نمو الذخيرة. الآن: قراءة على فهرس
 * sourceWalletId الموجود أصلاً في المخطط (إصدار 1)، والحدث «الوجهة»
 * نادرة فتُقرأ بمقارنة فهرس ثانية وتُدمج — كلاهما يقرأ فقط ما يلزم.
 *
 * ملاحظة تكافؤ مهمة (قاعدة صيانة): الترتيب هنا ليس ترتيب العرض —
 * الترتيب الزمني الحتمي (رصيد تراكمي وتاريخ) مسؤولية sortEventsChronologically
 * في balanceService كما كان؛ هذه الدوال ترجع مجموعة فقط.
 * المرساة الحاكمة: tests/db/walletEventsQuery.test.ts (تكافؤ مع المسح
 * الكامل عبر fake-indexeddb على مخطط حقيقي).
 */

/** كل الأحداث التي تمس محفظة (مصدراً أو وجهة). */
export async function listEventsTouchingWallet(
  walletId: number,
): Promise<FinancialEvent[]> {
  const [asSource, asDest] = await Promise.all([
    db.table('financialEvents').where('sourceWalletId').equals(walletId).toArray(),
    db
      .table('financialEvents')
      .where('destinationWalletId')
      .equals(walletId)
      .toArray(),
  ]);
  if (asDest.length === 0) return asSource;
  if (asSource.length === 0) return asDest;
  // دمج بلا تكرار: حدث مصدر=وجهة (نظرياً ممنوع، محكوم بالقواعد) لا يعود مرتين.
  const seen = new Set(asSource.map((e) => e.id));
  const merged = [...asSource];
  for (const e of asDest) {
    if (!seen.has(e.id)) merged.push(e);
  }
  return merged;
}

/** هل تمس محفظةً أيُّ حدث؟ (عدّ خفيف بلا قراءة الصفوف). */
export async function countEventsTouchingWallet(
  walletId: number,
): Promise<number> {
  const [srcCount, destCount] = await Promise.all([
    db.table('financialEvents').where('sourceWalletId').equals(walletId).count(),
    db
      .table('financialEvents')
      .where('destinationWalletId')
      .equals(walletId)
      .count(),
  ]);
  // تقاطع المصدر والوجهة نظرياً فارغ (التحويل لنفس المحفظة مرفوض) —
  // أي تقاطع فعلي لا يتجاوز العد الصحيح بتكرار، والقيمة صفر/موجب تكفي للحكم.
  return srcCount + destCount;
}
