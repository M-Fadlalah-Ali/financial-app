import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { buildAllReportsExport } from '../../src/services/reportExportService';

/* ---------- الحزمة الموحدة — مواصفة 2.16.0 §4.1 ---------- */

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

async function seed() {
  const now = Date.now();
  await db.table('currencies').bulkAdd([
    {
      id: 1, name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س',
      fractionName: 'هللة', decimalPlaces: 2, isArchived: false,
      isPrimary: true, primaryMarker: 1, sortOrder: 0,
      createdAt: now, updatedAt: now,
    },
    {
      id: 2, name: 'دولار', code: 'USD', symbol: '$',
      fractionName: 'cent', decimalPlaces: 2, isArchived: false,
      isPrimary: false, sortOrder: 1,
      createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('wallets').bulkAdd([
    {
      id: 1, name: 'المحفظة الرئيسية', currencyId: 1,
      allowNegative: false, isArchived: false, sortOrder: 0,
      notes: '', createdAt: now, updatedAt: now,
    },
    {
      id: 2, name: 'محفظة الدولار', currencyId: 2,
      allowNegative: false, isArchived: false, sortOrder: 1,
      notes: '', createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('categories').bulkAdd([
    {
      id: 1, name: 'راتب', icon: 'income', color: '', type: 'INCOME',
      isArchived: false, sortOrder: 0, createdAt: now, updatedAt: now,
    },
    {
      id: 2, name: 'أكل', icon: 'expense', color: '', type: 'EXPENSE',
      isArchived: false, sortOrder: 1, createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('people').bulkAdd([
    { id: 1, name: 'أحمد', isArchived: false, createdAt: now, updatedAt: now },
  ]);
  await db.table('financialEvents').bulkAdd([
    {
      id: 1, type: 'INCOME', sourceWalletId: 1, amount: 500_000,
      date: '2026-12-05', categoryId: 1, notes: 'راتب ديسمبر',
      createdAt: now, updatedAt: now,
    },
    {
      id: 2, type: 'EXPENSE', sourceWalletId: 1, amount: 100_000,
      date: '2026-12-10', categoryId: 2, notes: 'غداء',
      createdAt: now, updatedAt: now,
    },
    {
      id: 3, type: 'EXPENSE', sourceWalletId: 1, amount: 50_000,
      date: '2026-11-20', categoryId: 2, notes: 'خارج الفترة',
      createdAt: now, updatedAt: now,
    },
    {
      id: 4, type: 'TRANSFER', sourceWalletId: 1, destinationWalletId: 2,
      amount: 75_000, date: '2026-12-12', notes: 'تحويل توفير',
      createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('debts').bulkAdd([
    {
      id: 1, personId: 1, type: 'RECEIVABLE', direction: 'owed_to_me',
      originalAmount: 300_000, remainingAmount: 300_000, currencyId: 1,
      status: 'active', date: '2026-12-01', creationEventId: 1,
      dueDate: '2027-01-01', createdAt: now, updatedAt: now,
    },
  ]);
}

describe('reportExportService — 2.16.0 §4.1', () => {
  it('builds one bundle with all four sections from real data', async () => {
    await seed();
    const bundle = await buildAllReportsExport({
      from: '2026-12-01',
      to: '2026-12-18',
    });

    // الإيرادات والمصروفات: قسم لكل عملة نشطة.
    expect(bundle.incomeExpense.length).toBe(2);
    const sar = bundle.incomeExpense.find((s) => s.currencyCode === 'SAR');
    expect(sar?.report.incomeRows.length).toBe(1);
    expect(sar?.report.incomeRows[0].categoryName).toBe('راتب');
    // حدث نوفمبر خارج الفترة — لم يصعد.
    expect(sar?.report.totalIncome).toBe(500_000);

    // حركة المحافظ: قسم لكل محفظة غير مؤرشفة.
    expect(bundle.walletMovements.length).toBe(2);
    const w1 = bundle.walletMovements.find(
      (s) => s.walletName === 'المحفظة الرئيسية',
    );
    // داخل الفترة: إيراد + مصروف + تحويل (التحويل يلمس المحفظتين).
    expect(w1?.rows.length).toBe(3);

    // التحويلات: صف واحد برسومه، والديون: صف واحد بكل الحالات.
    expect(bundle.transfers.length).toBe(1);
    expect(bundle.debts.length).toBe(1);
    expect(bundle.debts[0].personName).toBe('أحمد');
  });

  it('period bounds events only — debts stay a momentary snapshot', async () => {
    await seed();
    const bundle = await buildAllReportsExport({
      from: '2026-12-15',
      to: '2026-12-18',
    });
    const sar = bundle.incomeExpense.find((s) => s.currencyCode === 'SAR');
    expect(sar?.report.totalIncome).toBe(0);
    expect(bundle.transfers.length).toBe(0);
    // الديون بلا فترة — تبقى كما هي في أي مدى.
    expect(bundle.debts.length).toBe(1);
  });

  it('exports every active currency even with no events for it', async () => {
    await seed();
    const bundle = await buildAllReportsExport({ from: '2026-12-01', to: '2026-12-18' });
    const usd = bundle.incomeExpense.find((s) => s.currencyCode === 'USD');
    expect(usd).toBeDefined();
    expect(usd?.report.incomeRows.length).toBe(0);
    expect(usd?.report.expenseRows.length).toBe(0);
  });
});
