import type { Debt } from '../db/types';
import { debtOverdueDays } from './debtReminderService';

/**
 * ملخص ديون عملة واحدة (الجولة 5 — 2.35.0): لبطاقتي «لي» و«عليّ»
 * والصافي أعلى شاشة الديون.
 */
export interface DebtCurrencySummary {
  currencyId: number;
  /** «لي» — مجموع المتبقي من الديون النشطة لك على الناس. */
  receivable: number;
  /** «عليّ» — مجموع المتبقي من الديون النشطة للناس عليك. */
  payable: number;
  /** الجزء المتأخر استحقاقه من «لي». */
  overdueReceivable: number;
  /** الجزء المتأخر استحقاقه من «عليّ». */
  overduePayable: number;
}

/**
 * تجميع الديون النشطة (غير المؤرشفة، غير المسددة، وبقي فيها مبلغ)
 * على العملة: بطاقتا «لي» و«عليّ» وحصتهما المتأخرة — الجولة 5 (2.35.0).
 *
 * دالة نقية بلا قاعدة بيانات: تستقبل الديون كما تُستقبل من الجدول،
 * فتُختبر مباشرة. حكم «المتأخر» نفس حساب تنبيهات الديون
 * (debtOverdueDays) فلا يختلف الرقمان بين الشاشة والتنبيه.
 */
export function summarizeActiveDebts(
  debts: Debt[],
  today: string,
): DebtCurrencySummary[] {
  const byCurrency = new Map<number, DebtCurrencySummary>();
  const ensure = (currencyId: number): DebtCurrencySummary => {
    let s = byCurrency.get(currencyId);
    if (!s) {
      s = {
        currencyId,
        receivable: 0,
        payable: 0,
        overdueReceivable: 0,
        overduePayable: 0,
      };
      byCurrency.set(currencyId, s);
    }
    return s;
  };

  for (const debt of debts) {
    if (debt.isArchived || debt.status !== 'active') continue;
    if (debt.remainingAmount <= 0) continue;

    const s = ensure(debt.currencyId);
    const overdue = debtOverdueDays(debt, today) > 0 ? debt.remainingAmount : 0;
    if (debt.type === 'RECEIVABLE') {
      s.receivable += debt.remainingAmount;
      s.overdueReceivable += overdue;
    } else {
      s.payable += debt.remainingAmount;
      s.overduePayable += overdue;
    }
  }

  return [...byCurrency.values()];
}
