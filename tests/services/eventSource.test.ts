import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import type { FinancialEvent } from '../../src/db/types';
import { eventSourceOf } from '../../src/domain/eventSource';
import { todayISO } from '../../src/app/utils/date';
import {
  exportBackup,
  importBackup,
} from '../../src/services/backupService';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import {
  addPayment,
  createDebt,
  updatePayment,
} from '../../src/services/debtService';
import {
  createAdjustment,
  createStandardEvent,
  updateStandardEvent,
} from '../../src/services/eventService';
import {
  createPlan,
  executePlanPayment,
  listPlanPayments,
} from '../../src/services/planService';
import {
  createRecurringTransaction,
  recordDueRecurring,
} from '../../src/services/recurringService';
import { createSplitTransaction } from '../../src/services/splitTransactionService';
import { createTransfer, updateTransfer } from '../../src/services/transferService';
import { createPerson } from '../../src/services/personService';
import { createWallet } from '../../src/services/walletService';

/**
 * مصدر الحركة (2.30.0 — بأمر المالك: «نعم أضفه»): حقل اختياري على
 * الحركة يقول هل أدخلها المستخدم بيده أم ولّدها التطبيق له. يُثبت أن كل
 * مسار إنشاء يكتب المصدر الصحيح، وأن ما قبل الحقل يُقرأ «يدوي»، وأن
 * التعديل والنسخ الاحتياطي لا يسقطانه.
 *
 * «مولّد» بتعريف شارة المصدر منذ الموجة 1: تسجيل قاعدة متكررة، ودفعة خطة
 * (برسمها إن وجد). وكل ما عداه «يدوي».
 */

/** تاريخ ماضٍ نسبياً لليوم فيبقى الاختبار صالحاً مهما تقدم التقويم. */
function isoDaysAgo(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

const PAST = isoDaysAgo(10);
// الشهرية «أول الشهر» لا تستحق إلا بعد أن يمر أول شهر كامل: 35 يوماً تكفي.
const PAST_35 = isoDaysAgo(35);

interface Fixture {
  usdId: number;
  walletA: number;
  walletB: number;
  expenseCategoryId: number;
}

async function setupFixture(): Promise<Fixture> {
  const usdId = await createCurrency({ name: 'USD', code: 'USD', decimalPlaces: 2 });
  const walletA = await createWallet({ name: 'A', currencyId: usdId, initialBalance: 1000 });
  const walletB = await createWallet({ name: 'B', currencyId: usdId, initialBalance: 1000 });
  const expenseCategoryId = await createCategory({ name: 'Expenses', type: 'EXPENSE' });
  return { usdId, walletA, walletB, expenseCategoryId };
}

async function eventById(id: number): Promise<FinancialEvent | undefined> {
  return db.table('financialEvents').get(id);
}

/** يستبدل الحقل في السجل مباشرة ليحاكي صفّاً كُتب قبل 2.30.0. */
async function stripSource(id: number): Promise<void> {
  const row = (await eventById(id))!;
  delete row.source;
  await db.table('financialEvents').put(row);
}

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('eventSourceOf — قراءة واحدة للمصدر', () => {
  it('ما بلا الحقل (قبل 2.30.0) يُقرأ يدوياً، وقيمة مجهولة كذلك', () => {
    expect(eventSourceOf({})).toBe('manual');
    expect(eventSourceOf({ source: undefined })).toBe('manual');
    expect(eventSourceOf({ source: 'manual' })).toBe('manual');
    expect(eventSourceOf({ source: 'generated' })).toBe('generated');
  });
});

describe('المسارات اليدوية تكتب source = manual', () => {
  it('حركة قياسية من نافذة الإضافة، وتعديلها يُبقي المصدر', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: PAST,
      categoryId: f.expenseCategoryId,
    });
    expect((await eventById(id))?.source).toBe('manual');

    await updateStandardEvent(id, { amountStored: 60_000 });
    expect((await eventById(id))?.source).toBe('manual');
  });

  it('تسوية يدوية', async () => {
    const f = await setupFixture();
    const id = await createAdjustment({
      walletId: f.walletA,
      amountStored: 10_000,
      direction: 'INCREASE',
      adjustmentNote: 'تصحيح',
      date: PAST,
    });
    expect((await eventById(id))?.source).toBe('manual');
  });

  it('الرصيد الافتتاحي عند إنشاء المحفظة', async () => {
    const f = await setupFixture();
    const marker = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(f.walletA)
      .first();
    expect(marker?.type).toBe('INITIAL_BALANCE');
    expect(marker?.source).toBe('manual');
  });

  it('تحويل برسمه، وتحديثه الذي يستبدل الرسم يُبقي اليدوي', async () => {
    const f = await setupFixture();
    const transferId = await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      amountStored: 100_000,
      date: PAST,
      feeEnabled: true,
      feeStored: 5_000,
      feeCategoryId: f.expenseCategoryId,
    });
    expect((await eventById(transferId))?.source).toBe('manual');
    const feeBefore = (await db.table('financialEvents').toArray()).find(
      (e) => e.type === 'TRANSFER_FEE',
    );
    expect(feeBefore?.source).toBe('manual');

    await updateTransfer(transferId, {
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      amountStored: 120_000,
      date: PAST,
      feeEnabled: true,
      feeStored: 7_000,
      feeCategoryId: f.expenseCategoryId,
    });
    expect((await eventById(transferId))?.source).toBe('manual');
    const fees = (await db.table('financialEvents').toArray()).filter(
      (e) => e.type === 'TRANSFER_FEE',
    );
    expect(fees).toHaveLength(1);
    expect(fees[0].source).toBe('manual');
  });

  it('إنشاء دين وسداده ورسم سداده', async () => {
    const f = await setupFixture();
    const personId = await createPerson({ name: 'Ali' });
    const debtId = await createDebt({
      personId,
      type: 'PAYABLE',
      walletId: f.walletA,
      amountStored: 1_000_000,
      date: PAST,
    });
    const creation = (await db.table('financialEvents').toArray()).find(
      (e) => e.type === 'DEBT_CREATION',
    );
    expect(creation?.source).toBe('manual');

    const paymentId = await addPayment({
      debtId,
      walletId: f.walletA,
      date: PAST,
      destinationAmountStored: 200_000,
      feeEnabled: true,
      feeStored: 10_000,
      feeCategoryId: f.expenseCategoryId,
    });
    const payment = (await db.table('financialEvents').toArray()).find(
      (e) => e.type === 'DEBT_PAYMENT',
    );
    const fee = (await db.table('financialEvents').toArray()).find(
      (e) => e.type === 'TRANSFER_FEE',
    );
    expect(payment?.source).toBe('manual');
    expect(fee?.source).toBe('manual');

    await updatePayment(paymentId, {
      walletId: f.walletA,
      date: PAST,
      destinationAmountStored: 250_000,
      feeEnabled: true,
      feeStored: 12_000,
      feeCategoryId: f.expenseCategoryId,
    });
    const feeAfter = (await db.table('financialEvents').toArray()).find(
      (e) => e.type === 'TRANSFER_FEE',
    );
    expect(feeAfter?.source).toBe('manual');
  });

  it('بنود فاتورة مجمّعة', async () => {
    const f = await setupFixture();
    const second = await createCategory({ name: 'Groceries', type: 'EXPENSE' });
    await createSplitTransaction({
      type: 'EXPENSE',
      walletId: f.walletA,
      date: PAST,
      totalAmountStored: 15_000,
      items: [
        { amountStored: 10_000, categoryId: f.expenseCategoryId },
        { amountStored: 5_000, categoryId: second },
      ],
    });
    const rows = await db.table('financialEvents').toArray();
    const items = rows.filter((e) => e.type === 'EXPENSE');
    expect(items).toHaveLength(2); // بندان (الرصيد الافتتاحي للمحفظتين نوعه آخر)
    expect(items.map((e) => e.source)).toEqual(['manual', 'manual']);
  });
});

describe('المسارات المولّدة تكتب source = generated', () => {
  it('تسجيل قاعدة متكررة', async () => {
    const f = await setupFixture();
    const ruleId = await createRecurringTransaction({
      name: 'إيجار شهري',
      type: 'EXPENSE',
      amount: 300_000,
      currencyId: f.usdId,
      walletSourceId: f.walletA,
      categoryId: f.expenseCategoryId,
      frequency: 'monthly',
      position: 'first',
      startDate: PAST_35,
    });
    const eventId = await recordDueRecurring(ruleId, todayISO());
    expect((await eventById(eventId))?.source).toBe('generated');
  });

  it('دفعة خطة عادية', async () => {
    const f = await setupFixture();
    const planId = await createPlan({
      name: 'قسط',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      scheduleMethod: 'manual',
      initialPayments: [{ expectedDate: PAST, expectedAmountStored: 300_000 }],
    });
    const payments = await listPlanPayments(planId);
    const eventId = await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      date: PAST,
      direction: 'pay',
      accountingNature: 'expense',
      categoryId: f.expenseCategoryId,
    });
    expect((await eventById(eventId))?.source).toBe('generated');
  });

  it('دفعة خطة تحويلية برسمها: الحركة والرسم مولّدان', async () => {
    const f = await setupFixture();
    const planId = await createPlan({
      name: 'ادخار',
      type: 'installment',
      currencyId: f.usdId,
      totalAmountStored: 300_000,
      walletSourceId: f.walletA,
      walletTargetId: f.walletB,
      scheduleMethod: 'manual',
      initialPayments: [{ expectedDate: PAST, expectedAmountStored: 300_000 }],
    });
    const payments = await listPlanPayments(planId);
    const transferId = await executePlanPayment({
      planPaymentId: payments[0].id,
      walletId: f.walletA,
      amountStored: 300_000,
      date: PAST,
      direction: 'pay',
      accountingNature: 'transfer',
      categoryId: f.expenseCategoryId,
      feeEnabled: true,
      feeStored: 5_000,
      feeCategoryId: f.expenseCategoryId,
    });
    expect((await eventById(transferId))?.source).toBe('generated');
    const fee = (await db.table('financialEvents').toArray()).find(
      (e) => e.type === 'TRANSFER_FEE',
    );
    expect(fee?.source).toBe('generated');
  });

  it('تعديل المستخدم لحركة مولّدة يُبقيها مولّدة', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: PAST,
      categoryId: f.expenseCategoryId,
      source: 'generated',
    });
    await updateStandardEvent(id, { amountStored: 70_000, notes: 'تعديل' });
    expect((await eventById(id))?.source).toBe('generated');
  });
});

describe('الصف القديم والنسخة الاحتياطية', () => {
  it('صف بلا الحقل يُقرأ يدوياً ويُعدَّل ولا يُختلق له مصدر', async () => {
    const f = await setupFixture();
    const id = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: PAST,
      categoryId: f.expenseCategoryId,
    });
    await stripSource(id);
    const legacy = (await eventById(id))!;
    expect('source' in legacy).toBe(false);
    expect(eventSourceOf(legacy)).toBe('manual');

    await updateStandardEvent(id, { amountStored: 60_000 });
    expect('source' in (await eventById(id))!).toBe(false);
    expect(eventSourceOf((await eventById(id))!)).toBe('manual');
  });

  it('التصدير ثم الاسترجاع يُبقيان المصدر (يدوي ومولّد)', async () => {
    const f = await setupFixture();
    const manualId = await createStandardEvent({
      type: 'EXPENSE',
      walletId: f.walletA,
      amountStored: 50_000,
      date: PAST,
      categoryId: f.expenseCategoryId,
    });
    const generatedId = await createStandardEvent({
      type: 'INCOME',
      walletId: f.walletA,
      amountStored: 80_000,
      date: PAST,
      source: 'generated',
    });
    const backup = await exportBackup();
    const exported = backup.data.financialEvents.filter((e) => e.type !== 'INITIAL_BALANCE');
    expect(exported.find((e) => e.id === manualId)?.source).toBe('manual');
    expect(exported.find((e) => e.id === generatedId)?.source).toBe('generated');

    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(backup);
    expect((await eventById(manualId))?.source).toBe('manual');
    expect((await eventById(generatedId))?.source).toBe('generated');
  });
});
