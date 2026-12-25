import type { FinancialEvent } from '../db/types';

/**
 * تصنيف مجموعات الفواتير المقسّمة (الجولة 3 — 2.33.0).
 *
 * التحويلات ورسومها تشارك `eventGroupId` أيضاً (التحويل يحمل معرّف
 * المجموعة نفسه، والرسم يحمل معرّف التحويل)، فلا يكفي وجود المجموعة
 * لعرض شارة «فاتورة · ن بنود» ولا لأسلوب البنود الفرعية: تشترط
 * الدالتان نوعاً مالياً (مصروف أو إيراد) كما في قراءة تجربة
 * المستخدم (العيب 5: التحويل العادي ظهر بشارة فاتورة).
 */

export function isSplitInvoiceHead(
  ev: Pick<FinancialEvent, 'type' | 'eventGroupId'> & { id: number },
): boolean {
  return (
    ev.eventGroupId !== undefined &&
    ev.id === ev.eventGroupId &&
    (ev.type === 'EXPENSE' || ev.type === 'INCOME')
  );
}

export function isSplitInvoiceChild(
  ev: Pick<FinancialEvent, 'type' | 'eventGroupId'> & { id: number },
): boolean {
  return (
    ev.eventGroupId !== undefined &&
    ev.id !== ev.eventGroupId &&
    (ev.type === 'EXPENSE' || ev.type === 'INCOME')
  );
}
