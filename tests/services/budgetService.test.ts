import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ArchivedEntityError, ValidationError } from '../../src/db/errors';
import { toStoredAmount } from '../../src/domain/mathService';
import {
  deleteBudget,
  getBudgetStatus,
  getMonthSummary,
  listBudgetsForMonth,
  setBudget,
  updateBudgetAmount,
} from '../../src/services/budgetService';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import { createWallet } from '../../src/services/walletService';
import { setPrimaryCurrencyId } from '../../src/services/settingsService';

const M = '2026-12';

/** يبذّر عملة ومحفظة وتصنيفاً (مصروف + مشترك) ويعيد المعرفات. */
async function seedBase() {
  const currencyId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  const walletId = await createWallet({ name: 'Main', currencyId });
  const catExpense = await createCategory({
    name: 'Food',
    type: 'EXPENSE',
  });
  const catBoth = await createCategory({ name: 'Mixed', type: 'BOTH' });
  return { currencyId, walletId, catExpense, catBoth };
}

/** يضيف حركة مالية مباشرة للجدول بعقد الحقول اللازمة. */
async function addEvent(input: {
  type: string;
  walletId: number;
  amount: number; // قيمة عرض — تُحوَّل مثل الواجهة
  date?: string;
  categoryId?: number;
}) {
  const now = Date.now();
  return db.table('financialEvents').add({
    type: input.type,
    sourceWalletId: input.walletId,
    amount: toStoredAmount(String(input.amount)),
    date: input.date,
    categoryId: input.categoryId,
    createdAt: now,
    updatedAt: now,
  } as never) as Promise<number>;
}

describe('budgetService — 2.11.0 §3', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('setBudget', () => {
    it('creates a budget and stores the amount via the unified scale', async () => {
      const { currencyId, catExpense } = await seedBase();
      const id = await setBudget({
        categoryId: catExpense,
        month: M,
        amount: '500',
        currencyId,
      });

      const stored = await db.table('budgets').get(id);
      expect(stored?.month).toBe(M);
      expect(stored?.amount).toBe(toStoredAmount('500'));
      expect(stored?.currencyId).toBe(currencyId);
      expect(stored?.categoryId).toBe(catExpense);
    });

    it('upserts: a second set for the same (category, month) updates instead of duplicating', async () => {
      const { currencyId, catExpense } = await seedBase();
      const id1 = await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 500,
        currencyId,
      });
      const id2 = await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 700,
        currencyId,
      });

      expect(id2).toBe(id1);
      const rows = await listBudgetsForMonth(M);
      expect(rows).toHaveLength(1);
      expect(rows[0].amount).toBe(toStoredAmount('700'));
    });

    it('accepts a BOTH category', async () => {
      const { currencyId, catBoth } = await seedBase();
      const id = await setBudget({
        categoryId: catBoth,
        month: M,
        amount: 100,
        currencyId,
      });
      expect(id).toBeGreaterThan(0);
    });

    it('rejects a malformed month', async () => {
      const { currencyId, catExpense } = await seedBase();
      await expect(
        setBudget({
          categoryId: catExpense,
          month: '2026-13',
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);
      await expect(
        setBudget({
          categoryId: catExpense,
          month: '2026-1',
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);
      await expect(
        setBudget({
          categoryId: catExpense,
          month: 'not-a-month',
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects zero, negative and non-numeric amounts', async () => {
      const { currencyId, catExpense } = await seedBase();
      for (const bad of ['0', '-5', 'abc', '']) {
        await expect(
          setBudget({
            categoryId: catExpense,
            month: M,
            amount: bad,
            currencyId,
          }),
        ).rejects.toThrow(ValidationError);
      }
    });

    it('rejects an INCOME-only category', async () => {
      const { currencyId } = await seedBase();
      const incomeCat = await createCategory({
        name: 'Salary',
        type: 'INCOME',
      });
      await expect(
        setBudget({
          categoryId: incomeCat,
          month: M,
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects an archived category and an archived currency', async () => {
      const { currencyId, catExpense } = await seedBase();
      await db
        .table('categories')
        .update(catExpense, { isArchived: true });
      await expect(
        setBudget({
          categoryId: catExpense,
          month: M,
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);

      await db.table('currencies').update(currencyId, { isArchived: true });
      await expect(
        setBudget({
          categoryId: catExpense,
          month: M,
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects an unknown category', async () => {
      const { currencyId } = await seedBase();
      await expect(
        setBudget({
          categoryId: 999,
          month: M,
          amount: 100,
          currencyId,
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('updateBudgetAmount and deleteBudget', () => {
    it('updates the amount of an existing budget', async () => {
      const { currencyId, catExpense } = await seedBase();
      const id = await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 500,
        currencyId,
      });
      await updateBudgetAmount(id, '650');
      const stored = await db.table('budgets').get(id);
      expect(stored?.amount).toBe(toStoredAmount('650'));
    });

    it('rejects updating an unknown budget', async () => {
      await expect(updateBudgetAmount(999, '10')).rejects.toThrow(
        ValidationError,
      );
    });

    it('deletes only the budget row', async () => {
      const { walletId, currencyId, catExpense } = await seedBase();
      const id = await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 500,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 100,
        date: `${M}-05`,
        categoryId: catExpense,
      });

      await deleteBudget(id);
      expect(await db.table('budgets').get(id)).toBeUndefined();
      // الحركة لم تُمس.
      expect(await db.table('financialEvents').count()).toBe(1);
    });

    it('rejects deleting an unknown budget', async () => {
      await expect(deleteBudget(999)).rejects.toThrow(ValidationError);
    });
  });

  describe('getBudgetStatus — spending semantics (frozen contract)', () => {
    it('counts EXPENSE within the month and wallet currency', async () => {
      const { walletId, currencyId, catExpense } = await seedBase();
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 400,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 150,
        date: `${M}-10`,
        categoryId: catExpense,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 50,
        date: `${M}-31`, // آخر يوم بالشهر — داخل
        categoryId: catExpense,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 99,
        date: '2027-01-01', // أول يوم بالشهر التالي — خارج
        categoryId: catExpense,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 77,
        date: '2026-11-30', // الشهر السابق — خارج
        categoryId: catExpense,
      });
      // حركة بلا تاريخ — مستبعدة من حدود الشهر.
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 88,
        categoryId: catExpense,
      });

      const rows = await getBudgetStatus(M);
      expect(rows).toHaveLength(1);
      expect(rows[0].spent).toBe(toStoredAmount('200'));
      expect(rows[0].remaining).toBe(toStoredAmount('200'));
      expect(rows[0].percent).toBeCloseTo(50, 5);
      expect(rows[0].hasOtherCurrencySpending).toBe(false);
    });

    it('subtracts RETURN_EXPENSE and adds TRANSFER_FEE like netExpense (01 §10.1)', async () => {
      const { walletId, currencyId, catExpense } = await seedBase();
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 300,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 200,
        date: `${M}-02`,
        categoryId: catExpense,
      });
      await addEvent({
        type: 'RETURN_EXPENSE',
        walletId,
        amount: 50,
        date: `${M}-03`,
        categoryId: catExpense,
      });
      await addEvent({
        type: 'TRANSFER_FEE',
        walletId,
        amount: 5,
        date: `${M}-04`,
        categoryId: catExpense,
      });

      const rows = await getBudgetStatus(M);
      expect(rows[0].spent).toBe(toStoredAmount('155'));
    });

    it('excludes spending in other currencies but flags it', async () => {
      const { walletId, currencyId, catExpense } = await seedBase();
      const eurId = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const eurWalletId = await createWallet({
        name: 'Euro',
        currencyId: eurId,
      });
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 300,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 100,
        date: `${M}-05`,
        categoryId: catExpense,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId: eurWalletId,
        amount: 900,
        date: `${M}-06`,
        categoryId: catExpense,
      });

      const rows = await getBudgetStatus(M);
      expect(rows[0].spent).toBe(toStoredAmount('100'));
      expect(rows[0].hasOtherCurrencySpending).toBe(true);
    });

    it('ignores other categories and other event types', async () => {
      const { walletId, currencyId, catExpense, catBoth } = await seedBase();
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 300,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 100,
        date: `${M}-05`,
        categoryId: catBoth, // تصنيف آخر
      });
      await addEvent({
        type: 'INCOME',
        walletId,
        amount: 100,
        date: `${M}-05`,
        categoryId: catExpense, // إيراد لا يدخل
      });
      await addEvent({
        type: 'TRANSFER',
        walletId,
        amount: 100,
        date: `${M}-05`, // تحويل لا يدخل
      });

      const rows = await getBudgetStatus(M);
      expect(rows[0].spent).toBe(0);
    });

    it('reports negative remaining on over-budget', async () => {
      const { walletId, currencyId, catExpense } = await seedBase();
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 100,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 140,
        date: `${M}-05`,
        categoryId: catExpense,
      });

      const rows = await getBudgetStatus(M);
      expect(rows[0].remaining).toBe(toStoredAmount('-40'));
      expect(rows[0].percent).toBeCloseTo(140, 5);
    });

    it('keeps a budget of an archived category visible with its flag path intact', async () => {
      const { walletId, currencyId, catExpense } = await seedBase();
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 100,
        currencyId,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 20,
        date: `${M}-05`,
        categoryId: catExpense,
      });
      await db
        .table('categories')
        .update(catExpense, { isArchived: true });

      const rows = await getBudgetStatus(M);
      expect(rows).toHaveLength(1);
      expect(rows[0].category?.isArchived).toBe(true);
      expect(rows[0].spent).toBe(toStoredAmount('20'));
    });
  });

  describe('getMonthSummary', () => {
    it('aggregates per currency and orders primary first', async () => {
      const { walletId, currencyId, catExpense, catBoth } = await seedBase();
      await setPrimaryCurrencyId(currencyId);
      const eurId = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const eurWalletId = await createWallet({
        name: 'Euro',
        currencyId: eurId,
      });
      // عقد التفرد: تصنيف واحد لا يحمل ميزانيتين بعملتين في نفس الشهر —
      // لذلك العملة الثانية على تصنيف ثالث.
      const rentCat = await createCategory({
        name: 'Rent',
        type: 'EXPENSE',
      });

      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 300,
        currencyId,
      });
      await setBudget({
        categoryId: catBoth,
        month: M,
        amount: 100,
        currencyId,
      });
      await setBudget({
        categoryId: rentCat,
        month: M,
        amount: 200,
        currencyId: eurId,
      });

      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 120,
        date: `${M}-05`,
        categoryId: catExpense,
      });
      await addEvent({
        type: 'EXPENSE',
        walletId: eurWalletId,
        amount: 90,
        date: `${M}-07`,
        categoryId: rentCat,
      });

      const summary = await getMonthSummary(M);
      expect(summary).toHaveLength(2);
      // العملة الأساسية أولاً.
      expect(summary[0].currencyId).toBe(currencyId);
      expect(summary[0].totalBudget).toBe(toStoredAmount('400'));
      expect(summary[0].totalSpent).toBe(toStoredAmount('120'));
      expect(summary[1].currencyId).toBe(eurId);
      expect(summary[1].totalBudget).toBe(toStoredAmount('200'));
      expect(summary[1].totalSpent).toBe(toStoredAmount('90'));
    });

    it('returns an empty summary for a month without budgets', async () => {
      await seedBase();
      expect(await getMonthSummary('2025-01')).toEqual([]);
    });
  });

  describe('deleteCategory guard — 2.11.0 §2', () => {
    it('rejects deleting a category referenced by a budget', async () => {
      const { currencyId, catExpense } = await seedBase();
      await setBudget({
        categoryId: catExpense,
        month: M,
        amount: 100,
        currencyId,
      });

      const { deleteCategory } = await import(
        '../../src/services/categoryService'
      );
      await expect(deleteCategory(catExpense)).rejects.toThrow(
        ArchivedEntityError,
      );
    });
  });
});
