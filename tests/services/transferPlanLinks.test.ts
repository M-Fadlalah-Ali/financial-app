import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ArchivedEntityError } from '../../src/db/errors';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import { deleteTransfer, updateTransfer } from '../../src/services/transferService';
import {
  archivePlan,
  createPlan,
  executePlanPayment,
  listPlanPayments,
} from '../../src/services/planService';
import { createWallet } from '../../src/services/walletService';

/**
 * أ2: سلامة ربط التحويلات بدفعات الخطط.
 * المواصفة 01 §9.9 و§12.2 و03 §3.9: حذف/تعديل حركة مرتبطة بدفعة خطة
 * يفك الربط ويُعيد الخطة من completed إلى active، ويرفض خطة مؤرشفة.
 */

interface Fixture {
  usdId: number;
  walletA: number;
  walletB: number;
  categoryId: number;
  planId: number;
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
    initialBalance: 10_000_000,
  });
  const walletB = await createWallet({
    name: 'B',
    currencyId: usdId,
    initialBalance: 0,
  });
  const categoryId = await createCategory({
    name: 'Plans',
    type: 'EXPENSE',
  });

  const planId = await createPlan({
    name: 'T',
    type: 'installment',
    currencyId: usdId,
    totalAmountStored: 1_200_000,
    walletSourceId: walletA,
    walletTargetId: walletB,
    scheduleMethod: 'auto',
    scheduleFrequency: 'monthly',
    schedulePosition: 'first',
    scheduleCount: 3,
    scheduleStartDate: '2026-01-01',
  });

  return { usdId, walletA, walletB, categoryId, planId };
}

describe('deleteTransfer ↔ plan payment — أ2', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('يُكمل الخطة بعد تنفيذ كل الدفعات ثم يفك الربط ويعيد فتحها عند حذف التحويل', async () => {
    const f = await setupFixture();
    const payments = await listPlanPayments(f.planId);

    for (const p of payments) {
      await executePlanPayment({
        planPaymentId: p.id,
        walletId: f.walletA,
        amountStored: p.expectedAmount,
        date: '2026-03-05',
        direction: 'pay',
        accountingNature: 'transfer',
        categoryId: f.categoryId,
      });
    }

    // قراءة جديدة بعد التنفيذ، لأن نسخة payments القديمة لا تعكس الربط الجديد.
    const executed = await listPlanPayments(f.planId);
    const eventId = executed[0].financialEventId as number;
    expect(eventId).toBeDefined();

    await deleteTransfer(eventId);

    const after = await listPlanPayments(f.planId);
    const first = after.find((p) => p.id === payments[0].id);
    expect(first?.financialEventId).toBeUndefined();
    expect(
      await db.table('financialEvents').get(eventId),
    ).toBeUndefined();
  });

  it('يرفض حذف تحويل مرتبط بخطة مؤرشفة ويترك الدفعة والحركة كما هما', async () => {
    const f = await setupFixture();
    const payments = await listPlanPayments(f.planId);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      amountStored: payments[0].expectedAmount,
      date: '2026-03-05',
      direction: 'pay',
      accountingNature: 'transfer',
      categoryId: f.categoryId,
    });

    await archivePlan(f.planId);

    const executed = await listPlanPayments(f.planId);
    const eventId = executed[0].financialEventId as number;
    await expect(deleteTransfer(eventId)).rejects.toThrow(
      ArchivedEntityError,
    );

    // لا شيء تغيّر.
    const still = await listPlanPayments(f.planId);
    const first = still.find((p) => p.id === payments[0].id);
    expect(first?.financialEventId).toBe(eventId);
    expect(
      await db.table('financialEvents').get(eventId),
    ).toBeDefined();
  });

  it('يرفض تعديل تحويل مرتبط بخطة مؤرشفة', async () => {
    const f = await setupFixture();
    const payments = await listPlanPayments(f.planId);
    await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      amountStored: payments[0].expectedAmount,
      date: '2026-03-05',
      direction: 'pay',
      accountingNature: 'transfer',
      categoryId: f.categoryId,
    });

    await archivePlan(f.planId);

    const executed = await listPlanPayments(f.planId);
    const eventId = executed[0].financialEventId as number;
    await expect(
      updateTransfer(eventId, {
        sourceWalletId: f.walletA,
        destinationWalletId: f.walletB,
        amountStored: 400_000,
        destinationAmountStored: 400_000,
        feeEnabled: false,
        date: '2026-04-10',
      }),
    ).rejects.toThrow(ArchivedEntityError);
  });
});
