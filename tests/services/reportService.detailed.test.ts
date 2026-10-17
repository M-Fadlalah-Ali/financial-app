import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../src/db/database';
import { getIncomeExpenseDetailedReport } from '../../src/services/reportService';
import type { FinancialEvent } from '../../src/db/types';

const NOW = Date.now();

async function seedCurrency(
  overrides: Partial<Record<string, unknown>> = {},
): Promise<number> {
  return (await db.table('currencies').add({
    name: 'ليرة سورية',
    code: 'SYP',
    symbol: 'ل.س',
    decimalPlaces: 0,
    isArchived: false,
    isPrimary: true,
    primaryMarker: 1,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  })) as number;
}

async function seedWallet(
  currencyId: number,
  overrides: Partial<Record<string, unknown>> = {},
): Promise<number> {
  return (await db.table('wallets').add({
    name: 'الصندوق',
    currencyId,
    allowNegative: false,
    isArchived: false,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  })) as number;
}

async function seedCategory(
  name: string,
  type: 'INCOME' | 'EXPENSE' | 'BOTH',
): Promise<number> {
  return (await db.table('categories').add({
    name,
    type,
    isArchived: false,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
  })) as number;
}

async function seedEvent(
  overrides: Partial<FinancialEvent> & {
    sourceWalletId: number;
  },
): Promise<number> {
  return (await db.table('financialEvents').add({
    type: 'INCOME',
    amount: 1000000,
    date: '2026-10-01',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  })) as number;
}

beforeEach(async () => {
  await db.table('currencies').clear();
  await db.table('wallets').clear();
  await db.table('categories').clear();
  await db.table('financialEvents').clear();
});

afterEach(async () => {
  await db.table('currencies').clear();
  await db.table('wallets').clear();
  await db.table('categories').clear();
  await db.table('financialEvents').clear();
});

describe('getIncomeExpenseDetailedReport', () => {
  it('returns empty rows and zero totals on empty database', async () => {
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows).toEqual([]);
    expect(r.totalIncome).toBe(0);
    expect(r.totalExpense).toBe(0);
    expect(r.netIncome).toBe(0);
    expect(r.netExpense).toBe(0);
  });

  it('includes a single INCOME event', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      amount: 5000000,
      date: '2026-10-05',
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows).toHaveLength(1);
    expect(r.totalIncome).toBe(5000000);
  });

  it('includes a single EXPENSE event', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'EXPENSE',
      sourceWalletId: wid,
      amount: 2500000,
      date: '2026-10-05',
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows).toHaveLength(1);
    expect(r.totalExpense).toBe(2500000);
  });

  it('counts RETURN_INCOME in totalReturnIncome and reduces netIncome', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      amount: 10000000,
    });
    await seedEvent({
      type: 'RETURN_INCOME',
      sourceWalletId: wid,
      amount: 3000000,
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.totalIncome).toBe(10000000);
    expect(r.totalReturnIncome).toBe(3000000);
    expect(r.netIncome).toBe(7000000);
  });

  it('counts RETURN_EXPENSE in totalReturnExpense and reduces netExpense', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'EXPENSE',
      sourceWalletId: wid,
      amount: 8000000,
    });
    await seedEvent({
      type: 'RETURN_EXPENSE',
      sourceWalletId: wid,
      amount: 2000000,
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.totalExpense).toBe(8000000);
    expect(r.totalReturnExpense).toBe(2000000);
    expect(r.netExpense).toBe(6000000);
  });

  it('counts TRANSFER_FEE in totalExpense', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'TRANSFER_FEE',
      sourceWalletId: wid,
      amount: 500000,
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows).toHaveLength(1);
    expect(r.totalExpense).toBe(500000);
  });

  it('excludes TRANSFER, DEBT_*, ADJUSTMENT, INITIAL_BALANCE', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({ type: 'TRANSFER', sourceWalletId: wid });
    await seedEvent({ type: 'DEBT_CREATION', sourceWalletId: wid });
    await seedEvent({ type: 'DEBT_PAYMENT', sourceWalletId: wid });
    await seedEvent({ type: 'DEBT_RECEIPT', sourceWalletId: wid });
    await seedEvent({ type: 'ADJUSTMENT', sourceWalletId: wid });
    await seedEvent({ type: 'INITIAL_BALANCE', sourceWalletId: wid });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows).toHaveLength(0);
  });

  it('filters by date range', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      date: '2026-09-15',
    });
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      date: '2026-10-15',
    });
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      date: '2026-11-15',
    });
    const r = await getIncomeExpenseDetailedReport({
      dateRange: { from: '2026-10-01', to: '2026-10-31' },
    });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].event.date).toBe('2026-10-15');
  });

  it('filters by wallet', async () => {
    const cid = await seedCurrency();
    const w1 = await seedWallet(cid);
    const w2 = await seedWallet(cid, { name: 'الثاني' });
    await seedEvent({ type: 'INCOME', sourceWalletId: w1 });
    await seedEvent({ type: 'INCOME', sourceWalletId: w2 });
    const r = await getIncomeExpenseDetailedReport({ walletId: w1 });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].event.sourceWalletId).toBe(w1);
  });

  it('filters by category', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    const cat1 = await seedCategory('طعام', 'EXPENSE');
    const cat2 = await seedCategory('مواصلات', 'EXPENSE');
    await seedEvent({
      type: 'EXPENSE',
      sourceWalletId: wid,
      categoryId: cat1,
    });
    await seedEvent({
      type: 'EXPENSE',
      sourceWalletId: wid,
      categoryId: cat2,
    });
    const r = await getIncomeExpenseDetailedReport({ categoryId: cat1 });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].event.categoryId).toBe(cat1);
  });

  it('filters by currency', async () => {
    const c1 = await seedCurrency();
    const c2 = await seedCurrency({
      code: 'USD',
      name: 'دولار أمريكي',
      symbol: '$',
      decimalPlaces: 2,
      isPrimary: false,
      primaryMarker: undefined,
    });
    const w1 = await seedWallet(c1);
    const w2 = await seedWallet(c2, { name: 'دولار' });
    await seedEvent({ type: 'INCOME', sourceWalletId: w1 });
    await seedEvent({ type: 'INCOME', sourceWalletId: w2 });
    const r = await getIncomeExpenseDetailedReport({ currencyId: c1 });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].event.sourceWalletId).toBe(w1);
  });

  it('sorts rows newest first', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      date: '2026-10-01',
    });
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      date: '2026-10-15',
    });
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      date: '2026-10-08',
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows.map((x) => x.event.date)).toEqual([
      '2026-10-15',
      '2026-10-08',
      '2026-10-01',
    ]);
  });

  it('labels rows without category as غير مصنف', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    await seedEvent({ type: 'INCOME', sourceWalletId: wid });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows[0].categoryName).toBe('غير مصنف');
  });

  it('uses category name when categoryId is defined', async () => {
    const cid = await seedCurrency();
    const wid = await seedWallet(cid);
    const catId = await seedCategory('راتب', 'INCOME');
    await seedEvent({
      type: 'INCOME',
      sourceWalletId: wid,
      categoryId: catId,
    });
    const r = await getIncomeExpenseDetailedReport({});
    expect(r.rows[0].categoryName).toBe('راتب');
  });
});