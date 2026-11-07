import { db } from '../db/database';
import { ArchivedEntityError, ValidationError } from '../db/errors';

/**
 * تحقق تصنيف حركة الرسوم (ج2/ج3، المواصفة 01 §11.2):
 * — إلزامي حين توجد رسوم (fee > 0).
 * — موجود وغير مؤرشف.
 * — من نوع مصروف أو مشترك (لا إيراد، فالرسوم تُخرج من المحفظة).
 *
 * مُستخرَج إلى ملف مشترك ليستخدَم من transferService ومن
 * planService (تنفيذ دفعة الخطة بمحفظتين) دون استيراد دائري.
 */
export async function validateFeeCategory(
  categoryId: number | undefined,
  required: boolean,
): Promise<void> {
  if (!required) return;
  if (categoryId === undefined) {
    throw new ValidationError('Fee category is required when fee > 0.');
  }
  const cat = await db.table('categories').get(categoryId);
  if (!cat) {
    throw new ValidationError(`Category ${categoryId} not found.`);
  }
  if (cat.type === 'INCOME') {
    throw new ValidationError('Fee category must be EXPENSE or BOTH.');
  }
  if (cat.isArchived) {
    throw new ArchivedEntityError('Fee category is archived.');
  }
}
