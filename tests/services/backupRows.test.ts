import { describe, expect, it } from 'vitest';

import type { BackupData } from '../../src/services/backupService';
import { assertBackupRows } from '../../src/services/backupRows';
import { ValidationError } from '../../src/db/errors';

/* ---------- فحص صفوف النسخة قبل أي مسح — 2.32.0 (جولة سلامة
   البيانات والتصدير): أي صف مالي فاسد يُرفض قبل الاستعادة ---------- */

function baseData(): BackupData {
  return {
    currencies: [
      {
        id: 1, name: 'ريال', code: 'SAR', fractionName: 'هللة',
        decimalPlaces: 2, isArchived: false, isPrimary: true,
        primaryMarker: 1, sortOrder: 0, createdAt: 1, updatedAt: 1,
      },
    ],
    wallets: [
      {
        id: 1, name: 'الرئيسية', currencyId: 1, isArchived: false,
        allowNegative: false, sortOrder: 0, createdAt: 1, updatedAt: 1,
      },
    ],
    categories: [],
    people: [],
    settings: [],
    financialEvents: [],
    debts: [],
    debtPayments: [],
    financialPlans: [],
    planPayments: [],
    budgets: [],
    planTemplates: [],
    tags: [],
    recurringTransactions: [],
  };
}

describe('assertBackupRows — 2.32.0', () => {
  it('النسخة السليمة تمر بلا استثناء', () => {
    expect(() => assertBackupRows(baseData())).not.toThrow();
  });

  it('محفظة تشير إلى عملة غير موجودة تُرفض برسالة عربية مفهومة', () => {
    const d = baseData();
    (d.wallets[0] as { currencyId: number }).currencyId = 99;
    expect(() => assertBackupRows(d)).toThrow('فحص سلامة النسخة');
  });

  it('حركة بنوع غير معروف أو مبلغ غير صالح تُرفض', () => {
    const d = baseData();
    d.financialEvents.push({
      type: 'MAGIC' as never, sourceWalletId: 1, amount: 1_000,
      date: '2026-01-01', createdAt: 1, updatedAt: 1,
    } as never);
    expect(() => assertBackupRows(d)).toThrow('فحص سلامة النسخة');

    const d2 = baseData();
    d2.financialEvents.push({
      type: 'EXPENSE', sourceWalletId: 1, amount: 0,
      date: '2026-01-01', createdAt: 1, updatedAt: 1,
    } as never);
    expect(() => assertBackupRows(d2)).toThrow('فحص سلامة النسخة');
  });

  it('حركة على محفظة غير موجودة تُرفض', () => {
    const d = baseData();
    d.financialEvents.push({
      type: 'EXPENSE', sourceWalletId: 42, amount: 1_000,
      date: '2026-01-01', createdAt: 1, updatedAt: 1,
    } as never);
    expect(() => assertBackupRows(d)).toThrow('فحص سلامة النسخة');
  });

  it('تحويل إلى محفظة غير موجودة أو بمبلغ وجهة غير صالح يُرفض', () => {
    const d = baseData();
    d.financialEvents.push({
      type: 'TRANSFER', sourceWalletId: 1, destinationWalletId: 42,
      amount: 1_000, destinationAmount: 1_000,
      date: '2026-01-01', createdAt: 1, updatedAt: 1,
    } as never);
    expect(() => assertBackupRows(d)).toThrow('فحص سلامة النسخة');

    const d2 = baseData();
    d2.wallets.push({
      id: 2, name: 'الثانية', currencyId: 1, isArchived: false,
      allowNegative: false, sortOrder: 1, createdAt: 1, updatedAt: 1,
    });
    d2.financialEvents.push({
      type: 'TRANSFER', sourceWalletId: 1, destinationWalletId: 2,
      amount: 1_000, destinationAmount: 0,
      date: '2026-01-01', createdAt: 1, updatedAt: 1,
    } as never);
    expect(() => assertBackupRows(d2)).toThrow('فحص سلامة النسخة');
  });

  it('دين بمبلغ أصلي غير صالح يُرفض', () => {
    const d = baseData();
    d.debts.push({ originalAmount: 0, remainingAmount: 0 } as never);
    expect(() => assertBackupRows(d)).toThrow('فحص سلامة النسخة');
  });

  it('الخطأ من نوع ValidationError — عقد العرض الموحد للخدمات', () => {
    const d = baseData();
    (d.wallets[0] as { currencyId: number }).currencyId = 99;
    let caught: unknown;
    try {
      assertBackupRows(d);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ValidationError);
  });
});
