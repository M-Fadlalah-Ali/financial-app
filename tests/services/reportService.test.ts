import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import { createPerson } from '../../src/services/personService';
import {
  getDebtsReport,
  getIncomeExpenseReport,
  getMonthExpenseTotals,
  getTransfersReport,
  getWalletMovementReport,
} from '../../src/services/reportService';
import { createTransfer } from '../../src/services/transferService';
import { createWallet } from '../../src/services/walletService';

/* ---------- Fixtures ---------- */

interface Fixture {
  usdId: number;
  walletA: number;
  walletB: number;
  incomeCat: number;
  expenseCat: number;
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
  const incomeCat = await createCategory({
    name: 'Salary',
    type: 'INCOME',
  });
  const expenseCat = await createCategory({
    name: 'Food',
    type: 'EXPENSE',
  });
  return { usdId, walletA, walletB, incomeCat, expenseCat };
}

/** Simple event insert helper (bypasses validation for report tests). */
async function addEvent(
  partial: Partial<{
    type: string;
    sourceWalletId: number;
    destinationWalletId: number;
    amount: number;
    destinationAmount: number;
    date: string;
    categoryId: number;
    notes: string;
    eventGroupId: number;
    debtId: number;
    debtType: string;
    adjustmentDirection: string;
    adjustmentNote: string;
  }>,
): Promise<number> {
  const now = Date.now();
  const id = (await db.table('financialEvents').add({
    type: partial.type,
    sourceWalletId: partial.sourceWalletId,
    destinationWalletId: partial.destinationWalletId,
    amount: partial.amount,
    destinationAmount: partial.destinationAmount,
    date: partial.date,
    categoryId: partial.categoryId,
    notes: partial.notes,
    eventGroupId: partial.eventGroupId,
    debtId: partial.debtId,
    debtType: partial.debtType,
    adjustmentDirection: partial.adjustmentDirection,
    adjustmentNote: partial.adjustmentNote,
    createdAt: now,
    updatedAt: now,
  })) as number;
  return id;
}

/* ---------- Income & Expense report ---------- */

describe('getIncomeExpenseReport — 01 §10.1', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('aggregates income and expense by category', async () => {
    const f = await setupFixture();
    const salaryCat2 = await createCategory({
      name: 'Bonus',
      type: 'INCOME',
    });

    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 1_000_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 500_000,
      date: '2026-09-02',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 200_000,
      date: '2026-09-03',
      categoryId: salaryCat2,
    });
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 300_000,
      date: '2026-09-04',
      categoryId: f.expenseCat,
    });

    const report = await getIncomeExpenseReport({});

    expect(report.totalIncome).toBe(1_700_000);
    expect(report.netIncome).toBe(1_700_000);
    expect(report.totalExpense).toBe(300_000);
    expect(report.netExpense).toBe(300_000);
    // الجولة 5 (2.35.0): الصافي الختامي = صافي الإيراد − صافي المصروف.
    expect(report.net).toBe(1_400_000);

    const salaryRow = report.incomeRows.find(
      (r) => r.categoryId === f.incomeCat,
    );
    expect(salaryRow?.amount).toBe(1_500_000);

    const bonusRow = report.incomeRows.find(
      (r) => r.categoryId === salaryCat2,
    );
    expect(bonusRow?.amount).toBe(200_000);

    const foodRow = report.expenseRows.find(
      (r) => r.categoryId === f.expenseCat,
    );
    expect(foodRow?.amount).toBe(300_000);
    expect(foodRow?.percentage).toBeCloseTo(100, 5);
  });

  it('groups uncategorized events under "غير مصنف"', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
    });

    const report = await getIncomeExpenseReport({});
    const uncategorized = report.expenseRows.find(
      (r) => r.categoryId === null,
    );
    expect(uncategorized).toBeDefined();
    expect(uncategorized?.categoryName).toBe('غير مصنف');
    expect(uncategorized?.amount).toBe(100_000);
  });

  it('subtracts RETURN_EXPENSE from expenses', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 500_000,
      date: '2026-09-01',
      categoryId: f.expenseCat,
    });
    await addEvent({
      type: 'RETURN_EXPENSE',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-02',
      categoryId: f.expenseCat,
    });

    const report = await getIncomeExpenseReport({});
    expect(report.totalExpense).toBe(500_000);
    expect(report.totalReturnExpense).toBe(100_000);
    expect(report.netExpense).toBe(400_000);
    expect(report.net).toBe(-400_000);

    const row = report.expenseRows.find((r) => r.categoryId === f.expenseCat);
    expect(row?.amount).toBe(400_000);
    expect(row?.percentage).toBeCloseTo(100, 5);
  });

  it('subtracts RETURN_INCOME from income', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 1_000_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'RETURN_INCOME',
      sourceWalletId: f.walletA,
      amount: 200_000,
      date: '2026-09-02',
      categoryId: f.incomeCat,
    });

    const report = await getIncomeExpenseReport({});
    expect(report.totalIncome).toBe(1_000_000);
    expect(report.totalReturnIncome).toBe(200_000);
    expect(report.netIncome).toBe(800_000);
  });

  it('includes TRANSFER_FEE as an expense', async () => {
    const f = await setupFixture();
    const feeCat = await createCategory({
      name: 'Fees',
      type: 'EXPENSE',
    });
    await addEvent({
      type: 'TRANSFER_FEE',
      sourceWalletId: f.walletA,
      amount: 5_000,
      date: '2026-09-01',
      categoryId: feeCat,
    });

    const report = await getIncomeExpenseReport({});
    expect(report.totalExpense).toBe(5_000);
    const row = report.expenseRows.find((r) => r.categoryId === feeCat);
    expect(row?.amount).toBe(5_000);
  });

  it('filters by date range', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 200_000,
      date: '2026-09-15',
      categoryId: f.incomeCat,
    });

    const report = await getIncomeExpenseReport({
      dateRange: { from: '2026-09-10', to: '2026-09-20' },
    });
    expect(report.totalIncome).toBe(200_000);
  });

  it('filters by wallet', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletB,
      amount: 200_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });

    const report = await getIncomeExpenseReport({
      walletId: f.walletA,
    });
    expect(report.totalIncome).toBe(100_000);
  });

  it('filters by category', async () => {
    const f = await setupFixture();
    const otherCat = await createCategory({
      name: 'Bonus',
      type: 'INCOME',
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 200_000,
      date: '2026-09-01',
      categoryId: otherCat,
    });

    const report = await getIncomeExpenseReport({
      categoryId: f.incomeCat,
    });
    expect(report.totalIncome).toBe(100_000);
  });

  it('returns empty rows when no events match', async () => {
    await setupFixture();
    const report = await getIncomeExpenseReport({});
    expect(report.incomeRows).toEqual([]);
    expect(report.expenseRows).toEqual([]);
    expect(report.netIncome).toBe(0);
    expect(report.netExpense).toBe(0);
  });

  it('computes expense percentages against net expense', async () => {
    const f = await setupFixture();
    const other = await createCategory({ name: 'Transport', type: 'EXPENSE' });
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 300_000,
      date: '2026-09-01',
      categoryId: f.expenseCat,
    });
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
      categoryId: other,
    });

    const report = await getIncomeExpenseReport({});
    const food = report.expenseRows.find((r) => r.categoryId === f.expenseCat);
    const transport = report.expenseRows.find((r) => r.categoryId === other);
    expect(food?.percentage).toBeCloseTo(75, 5);
    expect(transport?.percentage).toBeCloseTo(25, 5);
  });
});

/* ---------- Wallet movement report ---------- */

describe('getWalletMovementReport — 01 §10.2', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('returns running balance for each event', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 30_000,
      date: '2026-09-02',
      categoryId: f.expenseCat,
    });

    const rows = await getWalletMovementReport(f.walletA);
    expect(rows).toHaveLength(3); // includes INITIAL_BALANCE
    const last = rows[0];
    expect(last.event.type).toBe('EXPENSE');
    expect(last.runningBalance).toBe(10_070_000);
  });

  it('excludes TRANSFER_FEE from the movement report', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'TRANSFER_FEE',
      sourceWalletId: f.walletA,
      amount: 5_000,
      date: '2026-09-01',
      categoryId: f.expenseCat,
    });

    const rows = await getWalletMovementReport(f.walletA);
    const types = rows.map((r) => r.event.type);
    expect(types).not.toContain('TRANSFER_FEE');
  });

  it('filters by date range without altering running balance', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-09-01',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 200_000,
      date: '2026-09-15',
      categoryId: f.incomeCat,
    });

    const rows = await getWalletMovementReport(f.walletA, {
      dateRange: { from: '2026-09-10', to: '2026-09-20' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].runningBalance).toBe(10_300_000);
  });

  it('throws when the wallet does not exist', async () => {
    await db.open();
    await expect(getWalletMovementReport(9999)).rejects.toThrow(
      ValidationError,
    );
  });
});

/* ---------- Transfers report ---------- */

describe('getTransfersReport — 01 §10.3', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('lists transfers with their fee', async () => {
    const f = await setupFixture();
    const feeCat = await createCategory({
      name: 'Fees',
      type: 'EXPENSE',
    });
    await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      date: '2026-09-01',
      amountStored: 100_000,
      destinationAmountStored: 95_000,
      feeEnabled: true,
      feeCategoryId: feeCat,
    });

    const rows = await getTransfersReport({});
    expect(rows).toHaveLength(1);
    expect(rows[0].feeAmount).toBe(5_000);
    expect(rows[0].transfer.amount).toBe(100_000);
  });

  it('returns zero fee when the transfer has no fee', async () => {
    const f = await setupFixture();
    await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      date: '2026-09-01',
      amountStored: 100_000,
      feeEnabled: false,
    });

    const rows = await getTransfersReport({});
    expect(rows[0].feeAmount).toBe(0);
  });

  it('filters by source wallet', async () => {
    const f = await setupFixture();
    await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      date: '2026-09-01',
      amountStored: 100_000,
      feeEnabled: false,
    });
    await createTransfer({
      sourceWalletId: f.walletB,
      destinationWalletId: f.walletA,
      date: '2026-09-02',
      amountStored: 50_000,
      feeEnabled: false,
    });

    const rows = await getTransfersReport({ walletId: f.walletA });
    expect(rows).toHaveLength(2);
  });

  it('filters by date range', async () => {
    const f = await setupFixture();
    await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      date: '2026-09-01',
      amountStored: 100_000,
      feeEnabled: false,
    });
    await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      date: '2026-09-15',
      amountStored: 200_000,
      feeEnabled: false,
    });

    const rows = await getTransfersReport({
      dateRange: { from: '2026-09-10', to: '2026-09-20' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].transfer.amount).toBe(200_000);
  });

  it('filters by currency matching either wallet', async () => {
    const f = await setupFixture();
    await createTransfer({
      sourceWalletId: f.walletA,
      destinationWalletId: f.walletB,
      date: '2026-09-01',
      amountStored: 100_000,
      feeEnabled: false,
    });

    const rows = await getTransfersReport({ currencyId: f.usdId });
    expect(rows).toHaveLength(1);

    const other = await createCurrency({
      name: 'EUR',
      code: 'EUR',
      decimalPlaces: 2,
    });
    const rowsOther = await getTransfersReport({ currencyId: other });
    expect(rowsOther).toHaveLength(0);
  });
});

/* ---------- Debts report ---------- */

describe('getDebtsReport — 01 §10.4', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('lists active debts by default', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 1_000_000,
      currencyId: f.usdId,
      remainingAmount: 1_000_000,
      status: 'active',
      isArchived: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const rows = await getDebtsReport({});
    expect(rows).toHaveLength(1);
    expect(rows[0].personName).toBe('Ali');
    expect(rows[0].debt.type).toBe('PAYABLE');
    expect(rows[0].paid).toBe(0);
    expect(rows[0].currencyCode).toBe('USD');
  });

  it('computes paid = originalAmount - remainingAmount', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 1_000_000,
      currencyId: f.usdId,
      remainingAmount: 400_000,
      status: 'active',
      isArchived: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const rows = await getDebtsReport({});
    expect(rows[0].paid).toBe(600_000);
  });

  it('excludes archived debts by default', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });
    const now = Date.now();

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });
    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: true,
      createdAt: now,
      updatedAt: now,
    });

    const rows = await getDebtsReport({});
    expect(rows).toHaveLength(1);
    expect(rows[0].debt.isArchived).toBe(false);
  });

  it('returns archived debts when status = "archived"', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });
    const now = Date.now();

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: true,
      createdAt: now,
      updatedAt: now,
    });

    const rows = await getDebtsReport({ status: 'archived' });
    expect(rows).toHaveLength(1);
    expect(rows[0].debt.isArchived).toBe(true);
  });

  it('filters by person', async () => {
    const f = await setupFixture();
    const ali = await createPerson({ name: 'Ali' });
    const sara = await createPerson({ name: 'Sara' });
    const now = Date.now();

    await db.table('debts').add({
      personId: ali,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });
    await db.table('debts').add({
      personId: sara,
      type: 'PAYABLE',
      originalAmount: 200_000,
      currencyId: f.usdId,
      remainingAmount: 200_000,
      status: 'active',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });

    const rows = await getDebtsReport({ personId: ali });
    expect(rows).toHaveLength(1);
    expect(rows[0].personName).toBe('Ali');
  });

  it('filters by type', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });
    const now = Date.now();

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });
    await db.table('debts').add({
      personId: person,
      type: 'RECEIVABLE',
      originalAmount: 200_000,
      currencyId: f.usdId,
      remainingAmount: 200_000,
      status: 'active',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });

    const payableRows = await getDebtsReport({ type: 'PAYABLE' });
    expect(payableRows).toHaveLength(1);
    expect(payableRows[0].debt.type).toBe('PAYABLE');

    const receivableRows = await getDebtsReport({ type: 'RECEIVABLE' });
    expect(receivableRows).toHaveLength(1);
    expect(receivableRows[0].debt.type).toBe('RECEIVABLE');

    const allRows = await getDebtsReport({ type: 'all' });
    expect(allRows).toHaveLength(2);
  });

  it('filters by due date range', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });
    const now = Date.now();

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: false,
      dueDate: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    });
    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: false,
      dueDate: '2026-12-01',
      createdAt: now,
      updatedAt: now,
    });

    const rows = await getDebtsReport({
      dueDateRange: { from: '2026-10-15', to: '2026-11-15' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].debt.dueDate).toBe('2026-11-01');
  });

  it('shows settled debts when status = "settled"', async () => {
    const f = await setupFixture();
    const person = await createPerson({ name: 'Ali' });
    const now = Date.now();

    await db.table('debts').add({
      personId: person,
      type: 'PAYABLE',
      originalAmount: 100_000,
      currencyId: f.usdId,
      remainingAmount: 0,
      status: 'settled',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });

    const rows = await getDebtsReport({ status: 'settled' });
    expect(rows).toHaveLength(1);
    expect(rows[0].debt.status).toBe('settled');
    expect(rows[0].paid).toBe(100_000);
  });

  it('returns empty array when nothing matches', async () => {
    await setupFixture();
    const rows = await getDebtsReport({});
    expect(rows).toEqual([]);
  });
});
/* ---------- الجولة 5 (2.35.0): مصروف الشهر لكل عملة ---------- */

describe('getMonthExpenseTotals — 2.35.0', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('groups EXPENSE and TRANSFER_FEE by wallet currency within the month only', async () => {
    const f = await setupFixture();
    const eurId = await createCurrency({
      name: 'EUR',
      code: 'EUR',
      decimalPlaces: 2,
    });
    const eurWallet = await createWallet({
      name: 'Cash EUR',
      currencyId: eurId,
      initialBalance: 0,
    });

    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 300_000,
      date: '2026-12-01',
      categoryId: f.expenseCat,
    });
    // آخر يوم في الشهر داخل، وأول يوم من الشهر التالي خارج.
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 100_000,
      date: '2026-12-31',
      categoryId: f.expenseCat,
    });
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 50_000,
      date: '2027-01-01',
      categoryId: f.expenseCat,
    });
    await addEvent({
      type: 'TRANSFER_FEE',
      sourceWalletId: f.walletA,
      amount: 10_000,
      date: '2026-12-15',
    });
    await addEvent({
      type: 'INCOME',
      sourceWalletId: f.walletA,
      amount: 900_000,
      date: '2026-12-15',
      categoryId: f.incomeCat,
    });
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: eurWallet,
      amount: 250_000,
      date: '2026-12-10',
      categoryId: f.expenseCat,
    });

    const totals = await getMonthExpenseTotals('2026-12');

    expect(totals).toHaveLength(2);
    const usd = totals.find((x) => x.currency.id === f.usdId);
    const eur = totals.find((x) => x.currency.id === eurId);
    // ٣٠٠٬٠٠٠ + ١٠٠٬٠٠٠ (حد الشهر) + ١٠٬٠٠٠ رسوم = ٤١٠٬٠٠٠؛
    // الإيراد وصرف يناير خارجا.
    expect(usd?.total).toBe(410_000);
    expect(eur?.total).toBe(250_000);
  });

  it('excludes archived currencies', async () => {
    const f = await setupFixture();
    await addEvent({
      type: 'EXPENSE',
      sourceWalletId: f.walletA,
      amount: 120_000,
      date: '2026-12-05',
      categoryId: f.expenseCat,
    });
    await db
      .table('currencies')
      .update(f.usdId, { isArchived: true });

    const totals = await getMonthExpenseTotals('2026-12');
    expect(totals).toEqual([]);
  });

  it('returns empty for a month with no expenses', async () => {
    await setupFixture();
    const totals = await getMonthExpenseTotals('2026-12');
    expect(totals).toEqual([]);
  });
});
