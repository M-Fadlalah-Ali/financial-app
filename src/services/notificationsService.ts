import { db } from '../db/database';
import type {
  Currency,
  Debt,
  FinancialPlan,
  PlanPayment,
  RecurringTransaction,
  Wallet,
} from '../db/types';

/* ---------- منظور التنبيهات — مواصفة 2.18.0 §6.1 ---------- */

/**
 * فرق الأيام بالتقويم (بلا ساعات ولا مناطق): 2026-12-01 → 2026-12-18
 * = 17. نقيّة وخالية من new Date() كي تكون حتمية في الاختبار.
 */
export function daysBetweenISO(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const fromUTC = Date.UTC(fy, fm - 1, fd);
  const toUTC = Date.UTC(ty, tm - 1, td);
  return Math.round((toUTC - fromUTC) / 86_400_000);
}

export interface DueRecurringRow {
  rule: RecurringTransaction;
  walletName: string;
  currencySymbol: string;
  decimalPlaces: number;
}

export interface OverdueDebtRow {
  debt: Debt;
  personName: string;
  currencyCode: string;
  currencySymbol: string;
  decimalPlaces: number;
  overdueDays: number;
}

export interface DuePlanPaymentRow {
  payment: PlanPayment;
  planName: string;
  currencySymbol: string;
  decimalPlaces: number;
  daysOverdue: number;
}

export interface NotificationsBundle {
  dueRecurring: DueRecurringRow[];
  overdueDebts: OverdueDebtRow[];
  duePlanPayments: DuePlanPaymentRow[];
}

/**
 * منظور التنبيهات الحي — قراءة صرف من المصادر الأصلية فلا مخزن ثانٍ
 * يمكن أن يكذب أو يقَدَم (قرار المالك 2.18.0: عرض للتأكيد لا إدراج
 * صامت). القوائم الثلاث حصراً: قواعد متكررة مستحقة، ديون تجاوزت
 * استحقاقها، دفعات خطط مطلوبة.
 */
export async function listNotifications(
  todayISOValue: string,
): Promise<NotificationsBundle> {
  const [rules, debts, payments, plans, people, wallets, currencies] =
    await Promise.all([
      db.table('recurringTransactions').toArray(),
      db.table('debts').toArray(),
      db.table('planPayments').toArray(),
      db.table('financialPlans').toArray(),
      db.table('people').toArray(),
      db.table('wallets').toArray(),
      db.table('currencies').toArray(),
    ]);

  const personById = new Map(
    (people as Array<{ id: number; name: string }>).map((p) => [p.id, p.name]),
  );
  const walletById = new Map((wallets as Wallet[]).map((w) => [w.id, w]));
  const planById = new Map((plans as FinancialPlan[]).map((p) => [p.id, p]));
  const currencyById = new Map((currencies as Currency[]).map((c) => [c.id, c]));

  // §1 القواعد المتكررة المستحقة: نشطة و«التالي» ≤ اليوم.
  const dueRecurring: DueRecurringRow[] = (rules as RecurringTransaction[])
    .filter((r) => r.isActive && r.nextDate <= todayISOValue)
    .sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1))
    .map((rule) => {
      const wallet = walletById.get(rule.walletSourceId);
      const cur = currencyById.get(rule.currencyId);
      return {
        rule,
        walletName: wallet?.name ?? '—',
        currencySymbol: cur?.symbol ?? '',
        decimalPlaces: cur?.decimalPlaces ?? 2,
      };
    });

  // §2 الديون المتأخرة: نشطة غير مؤرشفة بمتبقي موجب واستحقاق بلغ اليوم.
  const overdueDebts: OverdueDebtRow[] = (debts as Debt[])
    .filter(
      (d) =>
        !d.isArchived &&
        d.status === 'active' &&
        d.remainingAmount > 0 &&
        d.dueDate !== undefined &&
        d.dueDate <= todayISOValue,
    )
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
    .map((debt) => {
      const cur = currencyById.get(debt.currencyId);
      return {
        debt,
        personName: personById.get(debt.personId) ?? '—',
        currencyCode: cur?.code ?? '—',
        currencySymbol: cur?.symbol ?? '',
        decimalPlaces: cur?.decimalPlaces ?? 2,
        overdueDays: daysBetweenISO(debt.dueDate!, todayISOValue),
      };
    });

  // §3 دفعات الخطط المطلوبة: غير منفَّذة وميعادها بلغ اليوم وخطتها نشطة.
  const duePlanPayments: DuePlanPaymentRow[] = (payments as PlanPayment[])
    .filter((p) => {
      if (p.financialEventId !== undefined) return false;
      if (p.expectedDate > todayISOValue) return false;
      const plan = planById.get(p.planId);
      return (
        plan !== undefined &&
        plan.status === 'active' &&
        !plan.isArchived
      );
    })
    .sort((a, b) => (a.expectedDate < b.expectedDate ? -1 : 1))
    .map((payment) => {
      const plan = planById.get(payment.planId);
      const cur =
        plan !== undefined ? currencyById.get(plan.currencyId) : undefined;
      return {
        payment,
        planName: plan?.name ?? '—',
        currencySymbol: cur?.symbol ?? '',
        decimalPlaces: cur?.decimalPlaces ?? 2,
        daysOverdue: daysBetweenISO(payment.expectedDate, todayISOValue),
      };
    });

  return { dueRecurring, overdueDebts, duePlanPayments };
}
