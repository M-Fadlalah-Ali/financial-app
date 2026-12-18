import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  ValidationError,
} from '../../src/db/errors';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import {
  archivePlan,
  cancelClosure,
  cancelSettlement,
  closePlan,
  createPlan,
  deferPayment,
  deleteExecutedPayment,
  deletePlan,
  executePlanPayment,
  freezePlan,
  getPlan,
  listPlanPayments,
  regenerateAutoPayments,
  payPlanRemaining,
  settlePlan,
  undeferPayment,
  unfreezePlan,
  unarchivePlan,
  updatePlan,
  updatePlanPayment,
} from '../../src/services/planService';
import { createWallet } from '../../src/services/walletService';

/* ---------- Fixture ---------- */

interface Fixture {
  usdId: number;
  walletA: number;
  walletB: number;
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
  const walletB = await createWallet({
    name: 'B',
    currencyId: usdId,
    initialBalance: 1000,
  });
  const categoryId = await createCategory({
    name: 'Plans',
    type: 'EXPENSE',
  });
  return { usdId, walletA, walletB, categoryId };
}

/* ---------- Create plan ---------- */

describe('createPlan — 01 §9.4', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('creates an empty manual plan (2.15.0 §3.4 — قرار المالك)', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'Test',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 0,
      scheduleMethod: 'manual',
    });
    const plan = await getPlan(id);
    expect(plan?.name).toBe('Test');
    expect(plan?.status).toBe('active');
    expect(plan?.scheduleMethod).toBe('manual');
    expect(plan?.totalAmount).toBe(0);
    const payments = await listPlanPayments(id);
    expect(payments).toHaveLength(0);
  });

  it('creates an auto plan and generates payments', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'Monthly',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 1_200_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    expect(payments).toHaveLength(3);
    expect(payments[0].expectedAmount).toBe(400_000);
    expect(payments[2].expectedAmount).toBe(400_000);
  });

  it('distributes rounding remainder on the last payment', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'R',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    expect(payments.map((p) => p.expectedAmount)).toEqual([
      33_333, 33_333, 33_334,
    ]);
  });

  it('rejects empty name', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: '   ',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 1_000_000,
        scheduleMethod: 'manual',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects non-positive total (auto — 2.15.0 §3.4 حصر الموجب على التلقائية)', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: 'X',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 0,
        scheduleMethod: 'auto',
        scheduleFrequency: 'monthly',
        schedulePosition: 'first',
        scheduleCount: 3,
        scheduleStartDate: '2026-10-01',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects same source and target wallet', async () => {
    const f = await setupFixture();
    await expect(
      createPlan({
        name: 'X',
        type: 'installment',
        currencyId: f.usdId,
        totalAmountStored: 1_000_000,
        walletSourceId: f.walletA,
        walletTargetId: f.walletA,
        scheduleMethod: 'manual',
      }),
    ).rejects.toThrow(ValidationError);
  });
});

/* ---------- Update plan ---------- */

describe('updatePlan — 01 §9.8', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('updates name and notes', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'Old',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 1_000_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 1_000_000 },
      ],
    });
    await updatePlan(id, { name: 'New', notes: 'updated' });
    const plan = await getPlan(id);
    expect(plan?.name).toBe('New');
    expect(plan?.notes).toBe('updated');
  });

  it('distributes total change across unexecuted payments', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    await updatePlan(id, { totalAmountStored: 600_000 });
    const payments = await listPlanPayments(id);
    const sum = payments.reduce((acc, p) => acc + p.expectedAmount, 0);
    expect(sum).toBe(600_000);
    expect(payments.map((p) => p.expectedAmount)).toEqual([
      200_000, 200_000, 200_000,
    ]);
  });

  it('rejects total change with no unexecuted payments', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 300_000 },
      ],
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    await expect(
      updatePlan(id, { totalAmountStored: 500_000 }),
    ).rejects.toThrow(ValidationError);
  });

  it('archived plan allows only descriptive fields', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 300_000 },
      ],
    });
    await archivePlan(id);
    await updatePlan(id, {
      name: 'New',
      notes: 'note',
      totalAmountStored: 999_999,
    });
    const plan = await getPlan(id);
    expect(plan?.name).toBe('New');
    expect(plan?.notes).toBe('note');
    expect(plan?.totalAmount).toBe(300_000);
  });
});

/* ---------- Delete plan ---------- */

describe('deletePlan — 01 §9.9', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('deletes plan and its payments when none executed', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    await deletePlan(id);
    expect(await getPlan(id)).toBeUndefined();
    expect(await listPlanPayments(id)).toHaveLength(0);
  });

  it('rejects deletion when payments are executed', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    await expect(deletePlan(id)).rejects.toThrow(ValidationError);
  });
});

/* ---------- Archive ---------- */

describe('archivePlan / unarchivePlan — 01 §9.7', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('archiving active plan freezes it', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await archivePlan(id);
    const plan = await getPlan(id);
    expect(plan?.isArchived).toBe(true);
    expect(plan?.status).toBe('frozen');
  });

  it('archiving frozen plan does not change status', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await freezePlan(id);
    await archivePlan(id);
    const plan = await getPlan(id);
    expect(plan?.status).toBe('frozen');
  });

  it('unarchive restores visibility but keeps frozen status', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await archivePlan(id);
    await unarchivePlan(id);
    const plan = await getPlan(id);
    expect(plan?.isArchived).toBe(false);
    expect(plan?.status).toBe('frozen');
  });
});

/* ---------- Freeze / unfreeze ---------- */

describe('freezePlan / unfreezePlan — 01 §9.7', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('freeze active plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await freezePlan(id, 'paused');
    const plan = await getPlan(id);
    expect(plan?.status).toBe('frozen');
    expect(plan?.statusNote).toBe('paused');
  });

  it('rejects freezing a non-active plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await freezePlan(id);
    await expect(freezePlan(id)).rejects.toThrow(ValidationError);
  });

  it('unfreeze with keep-dates preserves dates', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const before = (await listPlanPayments(id)).map((p) => p.expectedDate);
    await freezePlan(id);
    await unfreezePlan(id, 'keep-dates');
    const after = (await listPlanPayments(id)).map((p) => p.expectedDate);
    expect(after).toEqual(before);
  });
});

/* ---------- Execute payment ---------- */

describe('executePlanPayment — 01 §9.5', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('executes a single-wallet payment and links the event', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    const eventId = await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    const event = await db.table('financialEvents').get(eventId);
    expect(event?.type).toBe('EXPENSE');
    expect(event?.amount).toBe(100_000);
    const updated = await listPlanPayments(id);
    expect(updated[0].financialEventId).toBe(eventId);
  });

  it('rejects executing a non-active plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await freezePlan(id);
    const payments = await listPlanPayments(id);
    await expect(
      executePlanPayment({
        planPaymentId: payments[0].id,
        walletId: f.walletA,
        date: '2026-10-07',
        direction: 'pay',
        accountingNature: 'expense',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects execution of an archived plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await archivePlan(id);
    const payments = await listPlanPayments(id);
    await expect(
      executePlanPayment({
        planPaymentId: payments[0].id,
        walletId: f.walletA,
        date: '2026-10-07',
        direction: 'pay',
        accountingNature: 'expense',
      }),
    ).rejects.toThrow(ArchivedEntityError);
  });
});

/* ---------- Delete executed payment ---------- */

describe('deleteExecutedPayment — 01 §9.9', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('deletes event and resets payment to unexecuted', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    const eventId = await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    await deleteExecutedPayment(payments[0].id);
    const after = await listPlanPayments(id);
    expect(after[0].financialEventId).toBeUndefined();
    expect(await db.table('financialEvents').get(eventId)).toBeUndefined();
  });

  it('reopens completed plan after deleting a payment', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    expect((await getPlan(id))?.status).toBe('completed');

    await deleteExecutedPayment(payments[0].id);
    expect((await getPlan(id))?.status).toBe('active');
  });
});

/* ---------- Defer ---------- */

describe('deferPayment / undeferPayment — 01 §9.9', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('moves deferred payment to after the last unexecuted date', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    const sortedByDate = [...payments].sort((a, b) =>
      a.expectedDate.localeCompare(b.expectedDate),
    );
    const lastDate = sortedByDate[sortedByDate.length - 1].expectedDate;

    await deferPayment(sortedByDate[0].id);

    const updated = await db
      .table('planPayments')
      .get(sortedByDate[0].id);
    expect(updated?.isDeferred).toBe(true);
    expect(updated?.expectedDate > lastDate).toBe(true);
  });

  it('undeferPayment resets to unexecuted with new date', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await deferPayment(payments[0].id);
    await undeferPayment(payments[0].id, '2026-12-15');
    const updated = await db.table('planPayments').get(payments[0].id);
    expect(updated?.isDeferred).toBe(false);
    expect(updated?.expectedDate).toBe('2026-12-15');
  });

  it('monthly deferral moves by exactly one month — 03 §3.8', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    // Dates: 2026-11-01, 2026-12-01, 2027-01-01
    const sorted = [...payments].sort((a, b) =>
      a.expectedDate.localeCompare(b.expectedDate),
    );
    // Defer the first: reference = 2027-01-01, +1 month = 2027-02-01.
    await deferPayment(sorted[0].id);
    const updated = await db.table('planPayments').get(sorted[0].id);
    expect(updated?.expectedDate).toBe('2027-02-01');
  });

  it('weekly deferral moves by exactly seven days — 03 §3.8', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'weekly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-07',
      scheduleWeekStart: 6,
    });
    const payments = await listPlanPayments(id);
    // Dates: 2026-11-07, 2026-11-14, 2026-11-21
    const sorted = [...payments].sort((a, b) =>
      a.expectedDate.localeCompare(b.expectedDate),
    );
    // Defer the first: reference = 2026-11-21, +7 days = 2026-11-28.
    await deferPayment(sorted[0].id);
    const updated = await db.table('planPayments').get(sorted[0].id);
    expect(updated?.expectedDate).toBe('2026-11-28');
  });

  it('semi-monthly deferral toggles 1 → 16 — 03 §3.8', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'semi_monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    // Dates: 2026-11-01, 2026-11-16, 2026-12-01
    const sorted = [...payments].sort((a, b) =>
      a.expectedDate.localeCompare(b.expectedDate),
    );
    // Defer the first: reference = 2026-12-01 (day 1), toggle → 2026-12-16.
    await deferPayment(sorted[0].id);
    const updated = await db.table('planPayments').get(sorted[0].id);
    expect(updated?.expectedDate).toBe('2026-12-16');
  });
});

/* ---------- Regenerate ---------- */

describe('regenerateAutoPayments — 01 §9.9', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('regenerates unexecuted payments', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });

    await regenerateAutoPayments(id);

    const after = await listPlanPayments(id);
    const executed = after.filter((p) => p.financialEventId !== undefined);
    const unexecuted = after.filter((p) => p.financialEventId === undefined);
    expect(executed).toHaveLength(1);
    expect(unexecuted).toHaveLength(2);
    const sum = after.reduce(
      (acc, p) =>
        acc + (p.financialEventId !== undefined ? 0 : p.expectedAmount),
      0,
    );
    expect(sum).toBe(200_000);
  });

  it('rejects regeneration on a non-auto plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await expect(regenerateAutoPayments(id)).rejects.toThrow(
      ValidationError,
    );
  });
});

/* ---------- Update payment ---------- */

describe('updatePlanPayment — 01 §9.9', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('updates an unexecuted payment', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await updatePlanPayment(payments[0].id, {
      expectedAmount: 150_000,
      notes: 'increased',
    });
    const updated = await db.table('planPayments').get(payments[0].id);
    expect(updated?.expectedAmount).toBe(150_000);
    expect(updated?.notes).toBe('increased');
  });

  it('rejects updating an executed payment', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });
    await expect(
      updatePlanPayment(payments[0].id, { expectedAmount: 500 }),
    ).rejects.toThrow(ValidationError);
  });
});

/* ---------- Settle plan ---------- */

describe('settlePlan — 01 §9.9 (2.7.2)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('settles an active plan and records the settlement amount', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 300_000 },
      ],
    });
    await settlePlan(id, 50_000, 'partial');
    const plan = await getPlan(id);
    expect(plan?.status).toBe('completed');
    expect(plan?.settlementAmount).toBe(50_000);
    expect(plan?.settlementNote).toBe('partial');
  });

  it('rejects zero settlement amount', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await expect(settlePlan(id, 0)).rejects.toThrow(ValidationError);
  });

  it('rejects settling a non-active plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await freezePlan(id);
    await expect(settlePlan(id, 50_000)).rejects.toThrow(ValidationError);
  });

  it('rejects settling an archived plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await archivePlan(id);
    await expect(settlePlan(id, 50_000)).rejects.toThrow(
      ArchivedEntityError,
    );
  });
});

/* ---------- Close plan ---------- */

describe('closePlan — 01 §9.9 (2.7.2)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('closes an active plan without a settlement amount', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await closePlan(id);
    const plan = await getPlan(id);
    expect(plan?.status).toBe('completed');
    expect(plan?.settlementAmount).toBeUndefined();
  });

  it('rejects closing a non-active plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await freezePlan(id);
    await expect(closePlan(id)).rejects.toThrow(ValidationError);
  });
});

/* ---------- Cancel settlement / closure ---------- */

describe('cancelSettlement / cancelClosure — 01 §9.9 (2.7.2)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('cancelSettlement returns plan to active and clears fields', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await settlePlan(id, 30_000, 'note');
    await cancelSettlement(id);
    const plan = await getPlan(id);
    expect(plan?.status).toBe('active');
    expect(plan?.settlementAmount).toBeUndefined();
    expect(plan?.settlementNote).toBeUndefined();
  });

  it('cancelSettlement rejects a plan that is not settled', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await expect(cancelSettlement(id)).rejects.toThrow(ValidationError);
  });

  it('cancelClosure returns plan to active', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await closePlan(id);
    await cancelClosure(id);
    const plan = await getPlan(id);
    expect(plan?.status).toBe('active');
  });

  it('cancelClosure rejects a plan that has a settlement', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    await settlePlan(id, 20_000);
    await expect(cancelClosure(id)).rejects.toThrow(ValidationError);
  });
});

/* ---------- Two-wallet execution: ج1/ج2 — 01 §510, §356 ---------- */

interface TwoCurrencyFixture {
  usdId: number;
  eurId: number;
  tryId: number;
  walletUsd: number;
  walletTry: number;
  walletEur: number;
  categoryId: number;
  incomeCategoryId: number;
}

async function setupTwoCurrencyFixture(): Promise<TwoCurrencyFixture> {
  const usdId = await createCurrency({
    name: 'USD-x',
    code: 'USD-x',
    decimalPlaces: 2,
  });
  const eurId = await createCurrency({
    name: 'EUR-x',
    code: 'EUR-x',
    decimalPlaces: 2,
  });
  const tryId = await createCurrency({
    name: 'TRY-x',
    code: 'TRY-x',
    decimalPlaces: 2,
  });
  const walletUsd = await createWallet({
    name: 'W-USD',
    currencyId: usdId,
    initialBalance: 1000,
  });
  const walletTry = await createWallet({
    name: 'W-TRY',
    currencyId: tryId,
    initialBalance: 1000,
  });
  const walletEur = await createWallet({
    name: 'W-EUR',
    currencyId: eurId,
    initialBalance: 1000,
  });
  const categoryId = await createCategory({
    name: 'Plans-j',
    type: 'EXPENSE',
  });
  const incomeCategoryId = await createCategory({
    name: 'Fee income-j',
    type: 'INCOME',
  });
  return {
    usdId,
    eurId,
    tryId,
    walletUsd,
    walletTry,
    walletEur,
    categoryId,
    incomeCategoryId,
  };
}

describe('executePlanPayment two-wallet — ج1/ج2 (01 §510, §356)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('ج1: rejects when the plan currency differs from both wallets', async () => {
    const f = await setupTwoCurrencyFixture();
    // خطة بعملة EUR مع محفظتي USD و TRY — يُرفض التنفيذ.
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.eurId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletUsd,
      walletTargetId: f.walletTry,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const paymentId = (await listPlanPayments(id))[0].id;
    await expect(
      executePlanPayment({
        planPaymentId: paymentId,
        walletId: f.walletUsd,
        date: '2026-10-07',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('ج1: allows execution when the plan currency matches one of the two wallets', async () => {
    const f = await setupTwoCurrencyFixture();
    // خطة بعملة USD مع محفظتي USD و TRY — قاعدة §510 تسمح.
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletUsd,
      walletTargetId: f.walletTry,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const paymentId = (await listPlanPayments(id))[0].id;
    const eventId = await executePlanPayment({
      planPaymentId: paymentId,
      walletId: f.walletUsd,
      date: '2026-10-07',
      amountStored: 100_000,
      rateValue: 13000,
      rateScale: 0,
    });
    const event = await db.table('financialEvents').get(eventId);
    expect(event?.type).toBe('TRANSFER');
    expect(event?.amount).toBe(100_000);
    expect(event?.destinationAmount).toBe(1_300_000_000);
    const payments = await listPlanPayments(id);
    expect(payments[0].financialEventId).toBe(eventId);
  });

  it('ج2: rejects an INCOME fee category when fees apply', async () => {
    const f = await setupTwoCurrencyFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletUsd,
      walletTargetId: f.walletTry,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const paymentId = (await listPlanPayments(id))[0].id;
    await expect(
      executePlanPayment({
        planPaymentId: paymentId,
        walletId: f.walletUsd,
        date: '2026-10-07',
        amountStored: 100_000,
        destinationAmountStored: 1_300_000_000,
        feeEnabled: true,
        feeStored: 5000,
        feeCurrency: 'source',
        feeCategoryId: f.incomeCategoryId,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('ج2: rejects a missing fee category when fees apply', async () => {
    const f = await setupTwoCurrencyFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletUsd,
      walletTargetId: f.walletTry,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const paymentId = (await listPlanPayments(id))[0].id;
    await expect(
      executePlanPayment({
        planPaymentId: paymentId,
        walletId: f.walletUsd,
        date: '2026-10-07',
        amountStored: 100_000,
        destinationAmountStored: 1_300_000_000,
        feeEnabled: true,
        feeStored: 5000,
        feeCurrency: 'source',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('ج2: accepts an EXPENSE fee category and stores the fee event', async () => {
    const f = await setupTwoCurrencyFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletUsd,
      walletTargetId: f.walletTry,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const paymentId = (await listPlanPayments(id))[0].id;
    const eventId = await executePlanPayment({
      planPaymentId: paymentId,
      walletId: f.walletUsd,
      date: '2026-10-07',
      amountStored: 100_000,
      destinationAmountStored: 1_300_000_000,
      feeEnabled: true,
      feeStored: 5000,
      feeCurrency: 'source',
      feeCategoryId: f.categoryId,
    });
    const group = await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(eventId)
      .toArray();
    const fee = group.find((e) => e.type === 'TRANSFER_FEE');
    expect(fee).toBeDefined();
    expect(fee?.categoryId).toBe(f.categoryId);
  });

  it('ج2: rejects an archived fee category when fees apply', async () => {
    const f = await setupTwoCurrencyFixture();
    await db
      .table('categories')
      .update(f.categoryId, { isArchived: true });
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletUsd,
      walletTargetId: f.walletTry,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: '2026-10-07', expectedAmountStored: 100_000 },
      ],
    });
    const paymentId = (await listPlanPayments(id))[0].id;
    await expect(
      executePlanPayment({
        planPaymentId: paymentId,
        walletId: f.walletUsd,
        date: '2026-10-07',
        amountStored: 100_000,
        destinationAmountStored: 1_300_000_000,
        feeEnabled: true,
        feeStored: 5000,
        feeCurrency: 'source',
        feeCategoryId: f.categoryId,
      }),
    ).rejects.toThrow(ArchivedEntityError);
  });
});

/* ---------- Frozen plan guards — ج6 (01 §594-596) ---------- */

describe('frozen plan guards — ج6 (01 §594-596)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('rejects deferPayment on a frozen plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    await freezePlan(id);
    const payments = await listPlanPayments(id);
    await expect(deferPayment(payments[0].id)).rejects.toThrow(
      ValidationError,
    );
  });

  it('rejects undeferPayment on a frozen plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await deferPayment(payments[0].id);
    await freezePlan(id);
    await expect(
      undeferPayment(payments[0].id, '2026-10-07'),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects updatePlanPayment on a frozen plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    await freezePlan(id);
    const payments = await listPlanPayments(id);
    await expect(
      updatePlanPayment(payments[0].id, { expectedAmount: 150_000 }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects regenerateAutoPayments on a frozen plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    await freezePlan(id);
    await expect(regenerateAutoPayments(id)).rejects.toThrow(
      ValidationError,
    );
  });

  it('unfreezing re-enables payment interaction', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await freezePlan(id);
    await expect(
      updatePlanPayment(payments[0].id, { expectedAmount: 150_000 }),
    ).rejects.toThrow(ValidationError);
    await unfreezePlan(id, 'keep-dates');
    await updatePlanPayment(payments[0].id, { expectedAmount: 150_000 });
    const updated = await db.table('planPayments').get(payments[0].id);
    expect(updated?.expectedAmount).toBe(150_000);
  });
});
/* ---------- Pay remaining & complete (ب7 «سداد المتبقي وإتمام الخطة») ---------- */

describe('payPlanRemaining — ب7 «سداد المتبقي وإتمام الخطة»', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('executes all pending payments and completes the plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.categoryId,
    });

    const result = await payPlanRemaining(id);
    expect(result.executedCount).toBe(2);

    const updated = await listPlanPayments(id);
    expect(
      updated.every((p) => p.financialEventId !== undefined),
    ).toBe(true);
    const plan = await getPlan(id);
    expect(plan?.status).toBe('completed');

    const events = await db.table('financialEvents').toArray();
    const expenseEvents = events.filter((ev) => ev.type === 'EXPENSE');
    expect(expenseEvents).toHaveLength(3);
    // دفعتا السداد من حزمة «سداد المتبقي» بتاريخ اليوم؛ التنفيذ اليدوي السابق بتاريخه.
    const todayEvents = expenseEvents.filter(
      (ev) => ev.date === todayLocalISOForTest(),
    );
    expect(todayEvents).toHaveLength(2);
    for (const ev of todayEvents) {
      expect(ev.amount).toBe(100_000);
    }
  });

  it('rejects when no payments have been executed yet', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    await expect(payPlanRemaining(id)).rejects.toThrow(
      'سداد المتبقي متاح بعد تنفيذ بعض الدفعات.',
    );
  });

  it('rejects a frozen plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
    });
    await freezePlan(id);
    await expect(payPlanRemaining(id)).rejects.toThrow(
      ValidationError,
    );
  });

  it('rejects an archived plan', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
    });
    await archivePlan(id);
    await expect(payPlanRemaining(id)).rejects.toThrow(
      ArchivedEntityError,
    );
  });

  it('rejects a second run after completion', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
    });
    await payPlanRemaining(id);
    await expect(payPlanRemaining(id)).rejects.toThrow(
      ValidationError,
    );
  });

  it('rejects a wallet whose currency differs from the plan currency', async () => {
    const f = await setupFixture();
    const eurId = await createCurrency({
      name: 'EUR',
      code: 'EUR',
      decimalPlaces: 2,
    });
    const walletEur = await createWallet({
      name: 'EUR-W',
      currencyId: eurId,
      initialBalance: 10_000_000,
    });
    const id = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      direction: 'pay',
      accountingNature: 'expense',
    });

    // استبدال محفظة الخطة بمحفظة EUR عبر تحديث مباشر لاختبار شرط العملة.
    await db.table('financialPlans').update(id, {
      walletSourceId: walletEur,
    });
    await expect(payPlanRemaining(id)).rejects.toThrow(
      'سداد المتبقي يتطلب محفظة بعملة الخطة.',
    );
  });

  it('two-wallet plan pays remaining as transfers from the source wallet', async () => {
    const f = await setupFixture();
    const id = await createPlan({
      name: 'Two',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      walletTargetId: f.walletB,
      scheduleMethod: 'auto',
      scheduleFrequency: 'monthly',
      schedulePosition: 'first',
      scheduleCount: 3,
      scheduleStartDate: '2026-11-01',
    });
    const payments = await listPlanPayments(id);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: '2026-10-07',
      amountStored: 100_000,
      destinationAmountStored: 100_000,
    });

    const result = await payPlanRemaining(id);
    expect(result.executedCount).toBe(2);

    const updated = await listPlanPayments(id);
    expect(
      updated.every((p) => p.financialEventId !== undefined),
    ).toBe(true);
    const plan = await getPlan(id);
    expect(plan?.status).toBe('completed');

    const events = await db.table('financialEvents').toArray();
    const transfers = events.filter(
      (ev) => ev.type !== 'INITIAL_BALANCE',
    );
    expect(transfers).toHaveLength(3);
    for (const ev of transfers) {
      expect(ev.type).toBe('TRANSFER');
      expect(ev.sourceWalletId).toBe(f.walletA);
      expect(ev.destinationWalletId).toBe(f.walletB);
      expect(ev.amount).toBe(100_000);
    }
  });
});

function todayLocalISOForTest(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
