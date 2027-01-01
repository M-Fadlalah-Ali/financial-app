import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  ConcurrencyError,
  HistoricalNegativeBalanceError,
  ValidationError,
} from '../../src/db/errors';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import {
  createAdjustment,
  createStandardEvent,
  deleteEvent,
  deleteInitialBalance,
  getEvent,
  listEventsForWallet,
  updateAdjustment,
  updateInitialBalance,
  updateStandardEvent,
} from '../../src/services/eventService';
import { setCategoryRequired } from '../../src/services/settingsService';
import { createWallet } from '../../src/services/walletService';
import {
  createPlan,
  executePlanPayment,
  listPlanPayments,
} from '../../src/services/planService';

/* ---------- Fixture ---------- */

interface Fixture {
  usdId: number;
  walletA: number;
  walletB: number;
  incomeCategoryId: number;
  expenseCategoryId: number;
  bothCategoryId: number;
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
    initialBalance: 500,
  });
  const incomeCategoryId = await createCategory({
    name: 'Salary',
    type: 'INCOME',
  });
  const expenseCategoryId = await createCategory({
    name: 'Food',
    type: 'EXPENSE',
  });
  const bothCategoryId = await createCategory({
    name: 'Gifts',
    type: 'BOTH',
  });
  return {
    usdId,
    walletA,
    walletB,
    incomeCategoryId,
    expenseCategoryId,
    bothCategoryId,
  };
}

const DATE = '2026-10-07';

/* ---------- Create standard event ---------- */

describe('createStandardEvent — 01 §4, §5', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('creates an INCOME event', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    const ev = await getEvent(id);
    expect(ev?.type).toBe('INCOME');
    expect(ev?.amount).toBe(100_000);
    expect(ev?.categoryId).toBe(f.incomeCategoryId);
  });

  it('creates an EXPENSE event', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });
    const ev = await getEvent(id);
    expect(ev?.type).toBe('EXPENSE');
  });

  it('creates RETURN_EXPENSE with EXPENSE category', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'RETURN_EXPENSE',
      walletId: f.walletA,
      amountStored: 20_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });
    expect((await getEvent(id))?.type).toBe('RETURN_EXPENSE');
  });

  it('creates RETURN_INCOME with INCOME category', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'RETURN_INCOME',
      walletId: f.walletA,
      amountStored: 20_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    expect((await getEvent(id))?.type).toBe('RETURN_INCOME');
  });

  it('allows BOTH category for EXPENSE', async () => {
    const f = await setupFixture();
    await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 10_000,
      date: DATE,
      categoryId: f.bothCategoryId,
    });
    expect(
      await db
        .table('financialEvents')
        .where('type')
        .equals('EXPENSE')
        .count(),
    ).toBe(1);
  });

  it('rejects INCOME category on EXPENSE', async () => {
    const f = await setupFixture();
    await expect(
      createStandardEvent({
        type: 'EXPENSE',
        walletId: f.walletA,
        amountStored: 10_000,
        date: DATE,
        categoryId: f.incomeCategoryId,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('allows omitting category when not required', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 10_000,
      date: DATE,
    });
    expect((await getEvent(id))?.categoryId).toBeUndefined();
  });

  it('rejects missing category when required', async () => {
    const f = await setupFixture();
    await setCategoryRequired(true);
    await expect(
      createStandardEvent({
        type: 'EXPENSE',
        walletId: f.walletA,
        amountStored: 10_000,
        date: DATE,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects non-positive amount', async () => {
    const f = await setupFixture();
    await expect(
      createStandardEvent({
        type: 'INCOME',
        walletId: f.walletA,
        amountStored: 0,
        date: DATE,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects future date', async () => {
    const f = await setupFixture();
    await expect(
      createStandardEvent({
        type: 'INCOME',
        walletId: f.walletA,
        amountStored: 10_000,
        date: '2099-01-01',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects archived wallet', async () => {
    const f = await setupFixture();
    await db.table('wallets').update(f.walletA, { isArchived: true });
    await expect(
      createStandardEvent({
        type: 'INCOME',
        walletId: f.walletA,
        amountStored: 10_000,
        date: DATE,
      }),
    ).rejects.toThrow(ArchivedEntityError);
  });

  it('rejects EXPENSE exceeding wallet balance', async () => {
    const f = await setupFixture();
    await expect(
      createStandardEvent({
        type: 'EXPENSE',
        walletId: f.walletB,
        amountStored: 100_000_000_000,
        date: DATE,
      }),
    ).rejects.toThrow(HistoricalNegativeBalanceError);
  });
});

/* ---------- Update standard event ---------- */

describe('updateStandardEvent — 01 §12.1', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('updates amount', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    await updateStandardEvent(id, { amountStored: 200_000 });
    expect((await getEvent(id))?.amount).toBe(200_000);
  });

  it('moves the event to another wallet', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    await updateStandardEvent(id, { walletId: f.walletB });
    const ev = await getEvent(id);
    expect(ev?.sourceWalletId).toBe(f.walletB);
  });

  it('clears category when patch.categoryId is null and not required', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });
    await updateStandardEvent(id, { categoryId: null });
    expect((await getEvent(id))?.categoryId).toBeUndefined();
  });

  it('changes type EXPENSE → INCOME and requires compatible category', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });
    // Changing type to INCOME while keeping EXPENSE category → reject.
    await expect(
      updateStandardEvent(id, { type: 'INCOME' }),
    ).rejects.toThrow(ValidationError);
  });

  it('changes type EXPENSE → INCOME with compatible category', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: DATE,
      categoryId: f.bothCategoryId,
    });
    await updateStandardEvent(id, { type: 'INCOME' });
    expect((await getEvent(id))?.type).toBe('INCOME');
  });

  it('rejects update that produces a negative historical balance', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletB,
      amountStored: 50_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });
    await expect(
      updateStandardEvent(id, { amountStored: 100_000_000 }),
    ).rejects.toThrow(HistoricalNegativeBalanceError);
  });

  it('rejects updating a TRANSFER via event service', async () => {
    const f = await setupFixture();
    const now = Date.now();
    const transferId = (await db.table('financialEvents').add({
      type: 'TRANSFER',
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      amount: 10_000,
      destinationAmount: 10_000,
      date: DATE,
      createdAt: now,
      updatedAt: now,
    })) as number;

    await expect(
      updateStandardEvent(transferId, { amountStored: 5_000 }),
    ).rejects.toThrow(ValidationError);
  });
});

/* ---------- Create adjustment ---------- */

describe('createAdjustment — 01 §8', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('creates INCREASE adjustment', async () => {
    const f = await setupFixture();
    const id = await createAdjustment({
      walletId: f.walletA,
      amountStored: 10_000,
      direction: 'INCREASE',
      adjustmentNote: 'تصحيح خطأ إدخال',
      date: DATE,
    });
    const ev = await getEvent(id);
    expect(ev?.type).toBe('ADJUSTMENT');
    expect(ev?.adjustmentDirection).toBe('INCREASE');
    expect(ev?.adjustmentNote).toBe('تصحيح خطأ إدخال');
  });

  it('creates DECREASE adjustment', async () => {
    const f = await setupFixture();
    const id = await createAdjustment({
      walletId: f.walletA,
      amountStored: 10_000,
      direction: 'DECREASE',
      adjustmentNote: 'فرق جرد المحفظة',
      date: DATE,
    });
    expect((await getEvent(id))?.adjustmentDirection).toBe('DECREASE');
  });

  it('rejects empty adjustment note', async () => {
    const f = await setupFixture();
    await expect(
      createAdjustment({
        walletId: f.walletA,
        amountStored: 10_000,
        direction: 'INCREASE',
        adjustmentNote: '   ',
        date: DATE,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects DECREASE that makes wallet negative', async () => {
    const f = await setupFixture();
    await expect(
      createAdjustment({
        walletId: f.walletB,
        amountStored: 100_000_000_000,
        direction: 'DECREASE',
        adjustmentNote: 'محاولة خصم كبير',
        date: DATE,
      }),
    ).rejects.toThrow(HistoricalNegativeBalanceError);
  });
});

/* ---------- Update adjustment ---------- */

describe('updateAdjustment — 01 §8.3', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('flips direction', async () => {
    const f = await setupFixture();
    const id = await createAdjustment({
      walletId: f.walletA,
      amountStored: 10_000,
      direction: 'INCREASE',
      adjustmentNote: 'سبب',
      date: DATE,
    });
    await updateAdjustment(id, { direction: 'DECREASE' });
    expect((await getEvent(id))?.adjustmentDirection).toBe('DECREASE');
  });

  it('rejects update that makes wallet negative', async () => {
    const f = await setupFixture();
    const id = await createAdjustment({
      walletId: f.walletB,
      amountStored: 10_000,
      direction: 'INCREASE',
      adjustmentNote: 'سبب',
      date: DATE,
    });
    await expect(
      updateAdjustment(id, {
        amountStored: 100_000_000_000,
        direction: 'DECREASE',
      }),
    ).rejects.toThrow(HistoricalNegativeBalanceError);
  });
});

/* ---------- Delete event ---------- */

describe('deleteEvent — 01 §12.2', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('deletes an INCOME event', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    await deleteEvent(id);
    expect(await getEvent(id)).toBeUndefined();
  });

  it('rejects deletion of a TRANSFER', async () => {
    const f = await setupFixture();
    const now = Date.now();
    const id = (await db.table('financialEvents').add({
      type: 'TRANSFER',
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      amount: 10_000,
      destinationAmount: 10_000,
      date: DATE,
      createdAt: now,
      updatedAt: now,
    })) as number;

    await expect(deleteEvent(id)).rejects.toThrow(ValidationError);
  });

  it('rejects deletion of a DEBT_CREATION', async () => {
    const f = await setupFixture();
    const now = Date.now();
    const id = (await db.table('financialEvents').add({
      type: 'DEBT_CREATION',
      sourceWalletId: f.walletA,
      amount: 10_000,
      debtType: 'PAYABLE',
      date: DATE,
      createdAt: now,
      updatedAt: now,
    })) as number;

    await expect(deleteEvent(id)).rejects.toThrow(ValidationError);
  });

  it('rejects deletion that produces a negative historical balance', async () => {
    const f = await setupFixture();
    // walletB starts at 500 USD (5_000_000 stored).
    // Add income 100 USD (1_000_000 stored) → 600 USD.
    // Add expense 550 USD (5_500_000 stored) → 50 USD.
    // Deleting the income would leave 500 - 550 = -50 USD → reject.
    await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletB,
      amountStored: 1_000_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    const expenseId = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletB,
      amountStored: 5_500_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });

    const income = (await listEventsForWallet(f.walletB)).find(
      (e) => e.type === 'INCOME',
    )!;

    await expect(deleteEvent(income.id)).rejects.toThrow(
      HistoricalNegativeBalanceError,
    );
    void expenseId;
  });
});

/* ---------- Initial balance ---------- */

describe('initial balance — 01 §3.1', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('updates the initial balance', async () => {
    const f = await setupFixture();
    await updateInitialBalance(f.walletA, 2_000_000, 'زيادة');
    const initial = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(f.walletA)
      .first();
    expect(initial?.amount).toBe(2_000_000);
    expect(initial?.notes).toBe('زيادة');
  });

  it('rejects deleting initial balance that makes wallet negative', async () => {
    const f = await setupFixture();
    // walletB has 500 initial. Add expense 100 → 400. Now delete initial → -100.
    await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletB,
      amountStored: 10_000,
      date: DATE,
      categoryId: f.expenseCategoryId,
    });
    await expect(
      deleteInitialBalance(f.walletB),
    ).rejects.toThrow(HistoricalNegativeBalanceError);
  });

  it('deletes initial balance when safe', async () => {
    const f = await setupFixture();
    await deleteInitialBalance(f.walletA);
    const initial = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(f.walletA)
      .first();
    expect(initial).toBeUndefined();
  });
});

/* ---------- ج7: wallet change on plan-linked executed events ---------- */

describe('updateStandardEvent — ج7 (01 §559, §927)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('rejects moving a plan-linked executed event to another wallet', async () => {
    const f = await setupFixture();
    const planId = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: DATE, expectedAmountStored: 100_000 },
      ],
    });
    const payments = await listPlanPayments(planId);
    const eventId = await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: DATE,
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.expenseCategoryId,
    });

    await expect(
      updateStandardEvent(eventId, { walletId: f.walletB }),
    ).rejects.toThrow(ValidationError);
  });

  it('still allows non-wallet edits of a plan-linked executed event', async () => {
    const f = await setupFixture();
    const planId = await createPlan({
      name: 'P',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 100_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [
        { expectedDate: DATE, expectedAmountStored: 100_000 },
      ],
    });
    const payments = await listPlanPayments(planId);
    const eventId = await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: DATE,
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.expenseCategoryId,
    });

    await updateStandardEvent(eventId, { notes: 'معدَّلة' });
    const e = await getEvent(eventId);
    expect(e?.notes).toBe('معدَّلة');
  });
});
/* ---------- حارس التعديل المتزامن — 2.38.0 (03 §6.16) ---------- */

describe('concurrency guard — 2.38.0', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('passes silently when the row is unchanged since the screen opened it', async () => {
    const f = await setupFixture();
    const eventId = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    const loaded = await getEvent(eventId);

    // التعديل الطبيعي: الشاشة فتحت الصف وعدّلته ولم يلمسه أحد — لا رفض.
    await updateStandardEvent(eventId, {
      notes: 'تعديل طبيعي',
      expectedUpdatedAt: loaded!.updatedAt,
    });
    const after = await getEvent(eventId);
    expect(after?.notes).toBe('تعديل طبيعي');
  });

  it('rejects a stale edit and keeps the newer version intact', async () => {
    const f = await setupFixture();
    const eventId = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    // الشاشة الأولى فتحت الصف (نسختها القديمة).
    const staleLoaded = await getEvent(eventId);

    // «شاشة أخرى» حفظت تعديلها قبل الشاشة الأولى — فاصل زمني يضمن
    // توقيتاً أحدث فعلاً (بدونه قد يتطابق التوقيتان في الميلي ثانية
    // نفسها فينطفي الحارس بحق — لا تغيير لا تعارض).
    await new Promise((r) => setTimeout(r, 30));
    await updateStandardEvent(eventId, { notes: 'الأحدث' });

    // حفظ الشاشة الأولى يُرفض — لا كتابة فوق النسخة الأحدث بصمت.
    await expect(
      updateStandardEvent(eventId, {
        notes: 'الأقدم',
        expectedUpdatedAt: staleLoaded!.updatedAt,
      }),
    ).rejects.toThrow(ConcurrencyError);

    const after = await getEvent(eventId);
    expect(after?.notes).toBe('الأحدث');
  });

  it('leaves callers that do not pass the reference untouched', async () => {
    const f = await setupFixture();
    const eventId = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 100_000,
      date: DATE,
      categoryId: f.incomeCategoryId,
    });
    await updateStandardEvent(eventId, { notes: 'ملاحظة' });
    const e = await getEvent(eventId);
    expect(e?.notes).toBe('ملاحظة');
  });

  it('guards adjustments the same way', async () => {
    const f = await setupFixture();
    const eventId = await createAdjustment({
      walletId: f.walletA,
      amountStored: 50_000,
      direction: 'INCREASE',
      adjustmentNote: 'تسوية',
      date: DATE,
    });
    const staleLoaded = await getEvent(eventId);
    // فاصل زمني كالاختبار أعلاه — توقيت «حفظ الآخر» أحدث قطعاً.
    await new Promise((r) => setTimeout(r, 30));
    await updateAdjustment(eventId, { adjustmentNote: 'الأحدث' });

    await expect(
      updateAdjustment(eventId, {
        adjustmentNote: 'الأقدم',
        expectedUpdatedAt: staleLoaded!.updatedAt,
      }),
    ).rejects.toThrow(ConcurrencyError);

    const after = await getEvent(eventId);
    expect(after?.adjustmentNote).toBe('الأحدث');
  });
});
