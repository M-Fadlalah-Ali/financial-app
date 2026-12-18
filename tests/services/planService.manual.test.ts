import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ArchivedEntityError } from '../../src/db/errors';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import {
  addPlanPayment,
  createPlan,
  deferPayment,
  deletePlanPayment,
  executePlanPayment,
  freezePlan,
  archivePlan,
  getPlan,
  listPlanPayments,
  updatePlan,
  updatePlanPayment,
} from '../../src/services/planService';
import { createWallet } from '../../src/services/walletService';

/* ---------- Fixture ---------- */

interface Fixture {
  usdId: number;
  walletA: number;
  categoryId: number;
}

async function setupFixture(): Promise<Fixture> {
  const usdId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  const walletA = await createWallet({
    name: 'A',
    currencyId: usdId,
    initialBalance: 1000,
  });
  const categoryId = await createCategory({
    name: 'Plans',
    type: 'EXPENSE',
  });
  return { usdId, walletA, categoryId };
}

const THREE_DATES = ['2026-10-10', '2026-11-10', '2026-12-10'];

/* ---------- createPlan manual — مواصفة 2.14.0 §3.2 ---------- */

describe('createPlan manual — 2.14.0 §3.2', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('creates a manual plan with its payments and derives the total', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'يدوية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: THREE_DATES[2], expectedAmountStored: 100_000 },
        { expectedDate: THREE_DATES[0], expectedAmountStored: 100_000 },
        { expectedDate: THREE_DATES[1], expectedAmountStored: 100_000 },
      ],
    });
    const plan = await getPlan(id);
    expect(plan?.scheduleMethod).toBe('manual');
    expect(plan?.totalAmount).toBe(300_000);
    // لا حقول توليد تلقائي في الخطة اليدوية.
    expect(plan?.scheduleFrequency).toBeUndefined();
    expect(plan?.schedulePosition).toBeUndefined();
    expect(plan?.scheduleCount).toBeUndefined();
    expect(plan?.scheduleStartDate).toBeUndefined();
    expect(plan?.scheduleWeekStart).toBeUndefined();
    // الدفعات مخزنة مرتبة بالتاريخ تصاعدياً.
    const payments = await listPlanPayments(id);
    expect(payments.map((p) => p.expectedDate)).toEqual(THREE_DATES);
    expect(payments.every((p) => p.financialEventId === undefined)).toBe(
      true,
    );
    expect(payments.every((p) => p.isDeferred === false)).toBe(true);
  });

  it('rejects an empty manual plan with a non-zero total (2.15.0 §3.4)', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: 'X',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 300_000,
        scheduleMethod: 'manual',
      }),
    ).rejects.toThrow('المبلغ الإجمالي لا يطابق مجموع الدفعات.');
  });

  it('rejects a non-positive payment amount', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: 'X',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 300_000,
        scheduleMethod: 'manual',
        initialPayments: [
          { expectedDate: THREE_DATES[0], expectedAmountStored: 0 },
        ],
      }),
    ).rejects.toThrow('مبلغ الدفعة يجب أن يكون موجباً.');
  });

  it('rejects an invalid payment date', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: 'X',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 100_000,
        scheduleMethod: 'manual',
        initialPayments: [
          { expectedDate: '2026-13-40', expectedAmountStored: 100_000 },
        ],
      }),
    ).rejects.toThrow('تاريخ الدفعة غير صالح.');
  });

  it('rejects a total that does not match the payments sum', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: 'X',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 400_000,
        scheduleMethod: 'manual',
        initialPayments: [
          { expectedDate: THREE_DATES[0], expectedAmountStored: 100_000 },
          { expectedDate: THREE_DATES[1], expectedAmountStored: 100_000 },
          { expectedDate: THREE_DATES[2], expectedAmountStored: 100_000 },
        ],
      }),
    ).rejects.toThrow('المبلغ الإجمالي لا يطابق مجموع الدفعات.');
  });
});

/* ---------- updatePlan conversion — مواصفة 2.14.0 §3.2 ---------- */

describe('updatePlan auto → manual conversion — 2.14.0 §3.2', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  async function createAutoPlan(f: Fixture): Promise<number> {
    return createPlan({
      name: 'تلقائية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-10-01',
    });
  }

  it('converts to manual keeping payments and clearing auto fields', async () => {
    const f = await setupFixture();
    const id = await createAutoPlan(f);
    await updatePlan(id, { scheduleMethod: 'manual' });
    const plan = await getPlan(id);
    expect(plan?.scheduleMethod).toBe('manual');
    expect(plan?.totalAmount).toBe(300_000);
    expect(plan?.scheduleFrequency).toBeUndefined();
    expect(plan?.schedulePosition).toBeUndefined();
    expect(plan?.scheduleCount).toBeUndefined();
    expect(plan?.scheduleStartDate).toBeUndefined();
    expect(plan?.scheduleWeekStart).toBeUndefined();
    const payments = await listPlanPayments(id);
    expect(payments).toHaveLength(3);
  });

  it('preserves executed links and enables manual delete after conversion', async () => {
    const f = await setupFixture();
    const id = await createAutoPlan(f);
    const before = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: before[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    await updatePlan(id, { scheduleMethod: 'manual' });
    const after = await listPlanPayments(id);
    expect(after[0].financialEventId).toBeDefined();
    // غير المنفَّذة تصير قابلة للحذف اليدوي مع إعادة حساب الإجمالي:
    // المنفَّذة متوقعة 100_000 + الباقية 100_000 = 200_000.
    await deletePlanPayment(after[1].id);
    const plan = await getPlan(id);
    expect(plan?.totalAmount).toBe(200_000);
    expect(await listPlanPayments(id)).toHaveLength(2);
  });

  it('rejects converting a frozen plan', async () => {
    const f = await setupFixture();
    const id = await createAutoPlan(f);
    await freezePlan(id);
    await expect(
      updatePlan(id, { scheduleMethod: 'manual' }),
    ).rejects.toThrow('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
  });

  it('rejects manual → auto with the honest message', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'يدوية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: THREE_DATES[0], expectedAmountStored: 100_000 },
      ],
    });
    await expect(
      updatePlan(id, { scheduleMethod: 'auto' }),
    ).rejects.toThrow('الخطة اليدوية لا تتحول إلى جدولة تلقائية.');
  });

  it('rejects a direct total change on a manual plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'يدوية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: THREE_DATES[0], expectedAmountStored: 100_000 },
      ],
    });
    await expect(
      updatePlan(id, { totalAmountStored: 500_000 }),
    ).rejects.toThrow(
      'المبلغ الإجمالي للخطة اليدوية محسوب من دفعاتها؛ عدّل الدفعات.',
    );
  });
});

/* ---------- addPlanPayment / deletePlanPayment — مواصفة 2.14.0 §3.3 ---------- */

describe('addPlanPayment / deletePlanPayment — 2.14.0 §3.3', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  async function createManualPlan(
    f: Fixture,
    amounts: number[] = [100_000, 100_000, 100_000],
  ): Promise<number> {
    return createPlan({
      name: 'يدوية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: amounts.reduce((a, b) => a + b, 0),
      scheduleMethod: 'manual',
      initialPayments: amounts.map((a, i) => ({
        expectedDate: THREE_DATES[i],
        expectedAmountStored: a,
      })),
    });
  }

  it('adds a payment and recomputes the total', async () => {
    const f = await setupFixture();
    const id = await createManualPlan(f);
    await addPlanPayment(id, {
      expectedDate: '2027-01-10',
      expectedAmountStored: 50_000,
    });
    const plan = await getPlan(id);
    expect(plan?.totalAmount).toBe(350_000);
    const payments = await listPlanPayments(id);
    expect(payments).toHaveLength(4);
  });

  it('rejects adding a payment to an auto plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'تلقائية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-10-01',
    });
    await expect(
      addPlanPayment(id, {
        expectedDate: '2027-01-10',
        expectedAmountStored: 50_000,
      }),
    ).rejects.toThrow(
      'الإضافة اليدوية للدفعات متاحة للخطط اليدوية فقط؛ استخدم «إعادة الجدولة».',
    );
  });

  it('rejects adding a payment to frozen and archived plans', async () => {
    const f = await setupFixture();
    const frozenId = await createManualPlan(f);
    await freezePlan(frozenId);
    await expect(
      addPlanPayment(frozenId, {
        expectedDate: '2027-01-10',
        expectedAmountStored: 50_000,
      }),
    ).rejects.toThrow('الخطة مجمّدة؛ ألغِ التجميد أولاً.');

    const archivedId = await createManualPlan(f);
    await archivePlan(archivedId);
    await expect(
      addPlanPayment(archivedId, {
        expectedDate: '2027-01-10',
        expectedAmountStored: 50_000,
      }),
    ).rejects.toThrow(ArchivedEntityError);
  });

  it('deletes an unexecuted payment, recomputes, and guards executed/auto', async () => {
    const f = await setupFixture();
    const id = await createManualPlan(f);
    const payments = await listPlanPayments(id);
    await deletePlanPayment(payments[0].id);
    const plan = await getPlan(id);
    expect(plan?.totalAmount).toBe(200_000);
    expect(await listPlanPayments(id)).toHaveLength(2);

    // المنفَّذة تُحذف من المسار القائم حصراً.
    const executedId = await createManualPlan(f);
    const executedPayments = await listPlanPayments(executedId);
    await executePlanPayment({
      planPaymentId: executedPayments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    await expect(
      deletePlanPayment(executedPayments[0].id),
    ).rejects.toThrow('الدفعات المنفَّذة تُحذف من شاشة الخطة.');

    // الخطة التلقائية تجدولها «إعادة الجدولة» لا الحذف اليدوي.
    const autoId = await createPlan({
      name: 'تلقائية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-10-01',
    });
    const autoPayments = await listPlanPayments(autoId);
    await expect(
      deletePlanPayment(autoPayments[0].id),
    ).rejects.toThrow(
      'الحذف اليدوي للدفعات متاح للخطط اليدوية فقط؛ استخدم «إعادة الجدولة».',
    );
  });

  it('rejects deleting the last unexecuted payment below the executed total', async () => {
    const f = await setupFixture();
    const id = await createManualPlan(f, [100_000, 100_000]);
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    // بعد الحذف يصبح الإجمالي 100_000 = المنفَّذ فعلياً → رفض.
    await expect(
      deletePlanPayment(payments[1].id),
    ).rejects.toThrow(
      'المبلغ الإجمالي الجديد أقل من مجموع الدفعات المنفَّذة.',
    );
  });
});

/* ---------- updatePlanPayment / الاكتمال / التأجيل — مواصفة 2.14.0 §3.3-§3.4 ---------- */

describe('manual plan lifecycle — 2.14.0 §3.3-§3.4', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  async function createManualPlan(
    f: Fixture,
    amounts: number[] = [100_000, 100_000, 100_000],
  ): Promise<number> {
    return createPlan({
      name: 'يدوية',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: amounts.reduce((a, b) => a + b, 0),
      scheduleMethod: 'manual',
      initialPayments: amounts.map((a, i) => ({
        expectedDate: THREE_DATES[i],
        expectedAmountStored: a,
      })),
    });
  }

  it('recomputes the total when editing an unexecuted payment amount', async () => {
    const f = await setupFixture();
    const id = await createManualPlan(f);
    const payments = await listPlanPayments(id);
    await updatePlanPayment(payments[1].id, { expectedAmount: 150_000 });
    const plan = await getPlan(id);
    expect(plan?.totalAmount).toBe(350_000);
  });

  it('completes a manual plan when all payments are executed', async () => {
    const f = await setupFixture();
    const id = await createManualPlan(f);
    const payments = await listPlanPayments(id);
    for (let i = 0; i < payments.length; i += 1) {
      await executePlanPayment({
        planPaymentId: payments[i].id,
        walletId: f.walletA,
        date: ['2026-10-10', '2026-11-10', '2026-12-10'][i],
        direction: 'pay',
        accountingNature: 'expense',
        categoryId: f.categoryId,
      });
    }
    const plan = await getPlan(id);
    expect(plan?.status).toBe('completed');
  });

  it('defers a manual payment by one day (no frequency stored)', async () => {
    const f = await setupFixture();
    const id = await createManualPlan(f, [100_000]);
    const payments = await listPlanPayments(id);
    await deferPayment(payments[0].id);
    const after = await listPlanPayments(id);
    expect(after[0].expectedDate).toBe('2026-10-11');
    expect(after[0].isDeferred).toBe(true);
  });
});

/* ---------- الخطة اليدوية الفارغة — مواصفة 2.15.0 §3.4 (قرار المالك) ---------- */

describe('empty manual plans — 2.15.0 §3.4 (قرار المالك)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('creates an empty manual plan with a zero total', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'تبدأ فارغة',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 0,
      scheduleMethod: 'manual',
    });
    const plan = await getPlan(id);
    expect(plan?.scheduleMethod).toBe('manual');
    expect(plan?.totalAmount).toBe(0);
    expect(plan?.status).toBe('active');
    expect(await listPlanPayments(id)).toHaveLength(0);
  });

  it('moves from empty to execution: add payments, then back to empty', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'تبدأ فارغة',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 0,
      scheduleMethod: 'manual',
    });

    await addPlanPayment(id, {
      expectedDate: '2026-10-10',
      expectedAmountStored: 100_000,
    });
    await addPlanPayment(id, {
      expectedDate: '2026-11-10',
      expectedAmountStored: 150_000,
    });
    let plan = await getPlan(id);
    expect(plan?.totalAmount).toBe(250_000);

    // العودة إلى الفارغة بقانونية: لا منفَّذ فعلياً بعد.
    const payments = await listPlanPayments(id);
    await deletePlanPayment(payments[0].id);
    await deletePlanPayment(payments[1].id);
    plan = await getPlan(id);
    expect(plan?.totalAmount).toBe(0);
    expect(await listPlanPayments(id)).toHaveLength(0);
  });
});
