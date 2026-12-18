import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db';

describe('database schema', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('contains the thirteen tables defined by version 8 — 03 §3.1–§3.9, §6.17 + 2.11.0 §1 + 2.15.0 §3.2 + 2.17.0 §5.1', async () => {
    const expectedTables = [
      'currencies',
      'wallets',
      'categories',
      'people',
      'settings',
      'financialEvents',
      'debts',
      'debtPayments',
      'financialPlans',
      'planPayments',
      'budgets',
      'planTemplates',
      'recurringTransactions',
    ];

    expect(db.verno).toBe(8);
    expect(db.tables.map((table) => table.name)).toEqual(
      expect.arrayContaining(expectedTables),
    );
    expect(db.tables).toHaveLength(13);
  });

  it('keeps version 8 additive: recurringTransactions joins without touching existing tables — 2.17.0 §5.1', async () => {
    // الإضافة الصرفة: الجدول الجديد بجدوله والجداول القائمة بمخططها
    // نفسه — بيانات الإصدارات السابقة قائمة كما هي.
    const names = db.tables.map((table) => table.name);
    expect(names).toContain('recurringTransactions');
    expect(db.verno).toBe(8);
    const now = Date.now();
    const id = await db.table('recurringTransactions').add({
      name: 'راتب شهري',
      type: 'INCOME',
      amount: 800000,
      currencyId: 1,
      walletSourceId: 1,
      categoryId: 1,
      frequency: 'monthly',
      position: 'first',
      startDate: '2026-12-01',
      nextDate: '2026-12-01',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    expect(Number.isInteger(id)).toBe(true);
  });

  it('enforces the unique (categoryId, month) constraint on budgets — 2.11.0 §1', async () => {
    const now = Date.now();
    await db.table('budgets').add({
      categoryId: 1,
      month: '2026-12',
      currencyId: 1,
      amount: 1000000,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      db.table('budgets').add({
        categoryId: 1,
        month: '2026-12',
        currencyId: 1,
        amount: 2000000,
        createdAt: now,
        updatedAt: now,
      }),
    ).rejects.toThrow();
  });

  it('rejects duplicate primaryMarker values — 03 §3.1, §5, §6.17', async () => {
    const now = Date.now();

    await db.table('currencies').add({
      name: 'Currency A',
      code: 'AAA',
      symbol: 'A',
      fractionName: 'unit',
      decimalPlaces: 2,
      isArchived: false,
      isPrimary: true,
      primaryMarker: 1,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      db.table('currencies').add({
        name: 'Currency B',
        code: 'BBB',
        symbol: 'B',
        fractionName: 'unit',
        decimalPlaces: 2,
        isArchived: false,
        isPrimary: true,
        primaryMarker: 1,
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      }),
    ).rejects.toThrow();
  });

  it('rejects duplicate initialBalanceMarker values for the same wallet — 03 §3.5, §5, §6.17', async () => {
    const now = Date.now();

    const walletId = await db.table('wallets').add({
      name: 'Wallet',
      currencyId: 1,
      allowNegative: false,
      isArchived: false,
      sortOrder: 0,
      notes: '',
      createdAt: now,
      updatedAt: now,
    });

    await db.table('financialEvents').add({
      type: 'INITIAL_BALANCE',
      sourceWalletId: walletId,
      amount: 10000,
      initialBalanceMarker: walletId,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      db.table('financialEvents').add({
        type: 'INITIAL_BALANCE',
        sourceWalletId: walletId,
        amount: 20000,
        initialBalanceMarker: walletId,
        createdAt: now + 1,
        updatedAt: now + 1,
      }),
    ).rejects.toThrow();
  });

  it('supports the compound [type+sortOrder] index — 03 §3.3, §5, §6.17', async () => {
    const now = Date.now();

    await db.table('categories').add({
      name: 'Income A',
      icon: 'income',
      color: '',
      type: 'INCOME',
      isArchived: false,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    });

    await db.table('categories').add({
      name: 'Income B',
      icon: 'income',
      color: '',
      type: 'INCOME',
      isArchived: false,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    });

    const category = await db
      .table('categories')
      .where('[type+sortOrder]')
      .equals(['INCOME', 1])
      .first();

    expect(category).toBeDefined();
    expect(category.name).toBe('Income B');
  });
});