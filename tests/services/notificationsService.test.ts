import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  daysBetweenISO,
  listNotifications,
} from '../../src/services/notificationsService';

/* ---------- المنظور الحي — مواصفة 2.18.0 §6.1 ---------- */

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

function d(daysFromToday: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysFromToday);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const now = Date.now();

async function seed() {
  await db.table('currencies').bulkAdd([
    {
      id: 1, name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س',
      fractionName: 'هللة', decimalPlaces: 2, isArchived: false,
      isPrimary: true, primaryMarker: 1, sortOrder: 0,
      createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('wallets').bulkAdd([
    {
      id: 1, name: 'المحفظة الرئيسية', currencyId: 1,
      allowNegative: false, isArchived: false, sortOrder: 0,
      notes: '', createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('categories').bulkAdd([
    {
      id: 1, name: 'راتب', icon: 'income', color: '', type: 'INCOME',
      isArchived: false, sortOrder: 0, createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('people').bulkAdd([
    { id: 1, name: 'أحمد', isArchived: false, createdAt: now, updatedAt: now },
    { id: 2, name: 'سعيد', isArchived: false, createdAt: now, updatedAt: now },
  ]);

  // قاعدة مستحقة (فائتة شهرين) + قاعدة مستقبلية + قاعدة موقوفة مستحقة.
  await db.table('recurringTransactions').bulkAdd([
    {
      id: 1, name: 'راتب شهري', type: 'INCOME', amount: 800_000,
      currencyId: 1, walletSourceId: 1, categoryId: 1,
      frequency: 'monthly', position: 'first', startDate: d(-70),
      nextDate: d(-35), isActive: true, createdAt: now, updatedAt: now,
    },
    {
      id: 2, name: 'اشتراك مستقبلي', type: 'EXPENSE', amount: 50_000,
      currencyId: 1, walletSourceId: 1, categoryId: 1,
      frequency: 'monthly', position: 'first', startDate: d(10),
      nextDate: d(10), isActive: true, createdAt: now, updatedAt: now,
    },
    {
      id: 3, name: 'إيجار موقوف', type: 'EXPENSE', amount: 400_000,
      currencyId: 1, walletSourceId: 1, categoryId: 1,
      frequency: 'monthly', position: 'first', startDate: d(-10),
      nextDate: d(-10), isActive: false, createdAt: now, updatedAt: now,
    },
  ]);

  // دين متأخر (استحقاق فات 10 أيام) + دين مستحق اليوم + دين مسدَّد متأخر
  // + دين مؤرشف متأخر + دين بلا تاريخ استحقاق.
  await db.table('debts').bulkAdd([
    {
      id: 1, personId: 1, type: 'RECEIVABLE', originalAmount: 300_000,
      remainingAmount: 200_000, currencyId: 1, status: 'active',
      date: d(-40), creationEventId: 1, dueDate: d(-10),
      createdAt: now, updatedAt: now,
    },
    {
      id: 2, personId: 2, type: 'PAYABLE', originalAmount: 150_000,
      remainingAmount: 150_000, currencyId: 1, status: 'active',
      date: d(-30), creationEventId: 2, dueDate: d(0),
      createdAt: now, updatedAt: now,
    },
    {
      id: 3, personId: 1, type: 'RECEIVABLE', originalAmount: 100_000,
      remainingAmount: 0, currencyId: 1, status: 'settled',
      date: d(-40), creationEventId: 3, dueDate: d(-5),
      createdAt: now, updatedAt: now,
    },
    {
      id: 4, personId: 2, type: 'RECEIVABLE', originalAmount: 90_000,
      remainingAmount: 90_000, currencyId: 1, status: 'active',
      isArchived: true, date: d(-40), creationEventId: 4, dueDate: d(-3),
      createdAt: now, updatedAt: now,
    },
    {
      id: 5, personId: 2, type: 'PAYABLE', originalAmount: 70_000,
      remainingAmount: 70_000, currencyId: 1, status: 'active',
      date: d(-20), creationEventId: 5, dueDate: undefined,
      createdAt: now, updatedAt: now,
    },
  ]);

  // خطة نشطة بدفعة مستحقة + خطة مجمّدة بدفعة مستحقة + دفعة منفَّذة.
  await db.table('financialPlans').bulkAdd([
    {
      id: 1, name: 'خطة التوفير', type: 'saving', totalAmount: 1_200_000,
      currencyId: 1, status: 'active', isArchived: false,
      scheduleMethod: 'auto', createdAt: now, updatedAt: now,
    },
    {
      id: 2, name: 'خطة مجمّدة', type: 'saving', totalAmount: 600_000,
      currencyId: 1, status: 'frozen', isArchived: false,
      scheduleMethod: 'auto', createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('planPayments').bulkAdd([
    {
      id: 1, planId: 1, expectedDate: d(-7), expectedAmount: 100_000,
      isDeferred: false, createdAt: now, updatedAt: now,
    },
    {
      id: 2, planId: 2, expectedDate: d(-2), expectedAmount: 50_000,
      isDeferred: false, createdAt: now, updatedAt: now,
    },
    {
      id: 3, planId: 1, expectedDate: d(-1), expectedAmount: 100_000,
      financialEventId: 999, isDeferred: false,
      createdAt: now, updatedAt: now,
    },
    {
      id: 4, planId: 1, expectedDate: d(6), expectedAmount: 100_000,
      isDeferred: false, createdAt: now, updatedAt: now,
    },
  ]);
}

describe('daysBetweenISO — 2.18.0 §6.1', () => {
  it('counts calendar days across month ends and leap years', () => {
    expect(daysBetweenISO('2026-12-17', '2026-12-18')).toBe(1);
    expect(daysBetweenISO('2026-11-30', '2026-12-01')).toBe(1);
    expect(daysBetweenISO('2026-12-01', '2026-12-18')).toBe(17);
    expect(daysBetweenISO('2024-02-28', '2024-03-01')).toBe(2); // سنة كبيسة
    expect(daysBetweenISO('2026-12-18', '2026-12-18')).toBe(0);
  });
});

describe('listNotifications — 2.18.0 §6.1', () => {
  beforeEach(seed);

  it('returns the three sections joined with names, currencies and overdue days', async () => {
    const bundle = await listNotifications(d(0));

    expect(bundle.dueRecurring).toHaveLength(1);
    expect(bundle.dueRecurring[0].rule.name).toBe('راتب شهري');
    expect(bundle.dueRecurring[0].walletName).toBe('المحفظة الرئيسية');
    expect(bundle.dueRecurring[0].currencySymbol).toBe('ر.س');
    expect(bundle.dueRecurring[0].decimalPlaces).toBe(2);

    expect(bundle.overdueDebts).toHaveLength(2);
    const late = bundle.overdueDebts.find((r) => r.debt.id === 1);
    expect(late?.personName).toBe('أحمد');
    expect(late?.overdueDays).toBe(10);
    const today = bundle.overdueDebts.find((r) => r.debt.id === 2);
    expect(today?.personName).toBe('سعيد');
    expect(today?.overdueDays).toBe(0);

    expect(bundle.duePlanPayments).toHaveLength(1);
    expect(bundle.duePlanPayments[0].planName).toBe('خطة التوفير');
    expect(bundle.duePlanPayments[0].daysOverdue).toBe(7);
  });

  it('excludes future, inactive, settled, archived and executed items', async () => {
    const bundle = await listNotifications(d(0));
    const ruleIds = bundle.dueRecurring.map((r) => r.rule.id);
    expect(ruleIds).not.toContain(2); // مستقبلية
    expect(ruleIds).not.toContain(3); // موقوفة
    const debtIds = bundle.overdueDebts.map((r) => r.debt.id);
    expect(debtIds).not.toContain(3); // مسدَّد
    expect(debtIds).not.toContain(4); // مؤرشف
    expect(debtIds).not.toContain(5); // بلا استحقاق
    const paymentIds = bundle.duePlanPayments.map((r) => r.payment.id);
    expect(paymentIds).not.toContain(2); // خطة مجمّدة
    expect(paymentIds).not.toContain(3); // منفَّذة
    expect(paymentIds).not.toContain(4); // موعدها قادم
  });

  it('total count equals the sum of the three sections', async () => {
    const bundle = await listNotifications(d(0));
    const total =
      bundle.dueRecurring.length +
      bundle.overdueDebts.length +
      bundle.duePlanPayments.length;
    expect(total).toBe(4);
  });
});
