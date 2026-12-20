import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  createSplitTransaction,
  deleteSplitTransaction,
  getSplitGroup,
  isSplitGroupEvent,
  updateSplitTransaction,
} from '../../src/services/splitTransactionService';
import type { FinancialEvent } from '../../src/db/types';
import { addDays, todayISO } from '../../src/app/utils/date';

/* ---------- تقسيم المعاملات — مواصفة 2.22.0 §10 ---------- */

const NOW = Date.now();
// تواريخ محسوبة لا حرفية: تاريخ صالح = اليوم، ورفض المستقبل = الغد.
// القيم الحرفية السابقة («2026-12-19/20») انفجرت يوم صار «المستقبل»
// هو اليوم نفسه (قنبلة تاريخ — 2.24.0)؛ الحساب يجعل الاختبار خالداً.
const TODAY = todayISO();
const TOMORROW = addDays(TODAY, 1);

async function seedBase() {
  await db.table('currencies').bulkPut([
    {
      id: 1, name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س',
      fractionName: 'هللة', decimalPlaces: 2, isArchived: false,
      isPrimary: true, primaryMarker: 1, sortOrder: 0,
      createdAt: NOW, updatedAt: NOW,
    },
  ]);
  await db.table('wallets').bulkPut([
    {
      id: 1, name: 'الرئيسية', currencyId: 1, isArchived: false,
      sortOrder: 0, createdAt: NOW, updatedAt: NOW,
    },
  ]);
  // تصنيفات: إيراد واحد (راتب) ومصروفان (بقالة، أدوية).
  await db.table('categories').bulkPut([
    { id: 1, name: 'راتب', type: 'INCOME', isArchived: false, sortOrder: 0, createdAt: NOW, updatedAt: NOW },
    { id: 2, name: 'بقالة', type: 'EXPENSE', isArchived: false, sortOrder: 0, createdAt: NOW, updatedAt: NOW },
    { id: 3, name: 'أدوية', type: 'EXPENSE', isArchived: false, sortOrder: 0, createdAt: NOW, updatedAt: NOW },
  ]);
}

beforeEach(async () => {
  await db.open();
  await seedBase();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const VALID = {
  type: 'EXPENSE' as const,
  walletId: 1,
  date: TODAY,
  totalAmountStored: 15_000, // 150.00 ر.س
  items: [
    { amountStored: 10_000, categoryId: 2, notes: 'خضار وفواكه' },
    { amountStored: 5_000, categoryId: 3, notes: 'مسكن' },
  ],
  notes: 'فاتورة السوبرماركت',
  tagIds: [4],
};

describe('createSplitTransaction — 2.22.0 §10.1', () => {
  it('creates a linked group of full-fledged events sharing one groupId', async () => {
    const groupId = await createSplitTransaction({ ...VALID });
    expect(typeof groupId).toBe('number');

    const rows = await getSplitGroup(groupId);
    expect(rows).toHaveLength(2);
    // كل بند صف كامل الأهلية: تصنيفه وملاحظته ومجموعته.
    expect(rows[0].type).toBe('EXPENSE');
    expect(rows[0].categoryId).toBe(2);
    expect(rows[0].notes).toBe('خضار وفواكه');
    expect(rows[0].eventGroupId).toBe(groupId);
    expect(rows[1].eventGroupId).toBe(groupId);
    // المحفظة والتاريخ ينسخان لكل البنود.
    expect(rows.every((r) => r.sourceWalletId === 1)).toBe(true);
    expect(rows.every((r) => r.date === TODAY)).toBe(true);
    // الوسوم على رأس الفاتورة تصل لكل البنود.
    expect(rows.every((r) => r.tagIds?.[0] === 4)).toBe(true);
  });

  it('rejects when items sum does not equal the total exactly', async () => {
    await expect(
      createSplitTransaction({
        ...VALID,
        items: [
          { amountStored: 9_999, categoryId: 2 },
          { amountStored: 5_000, categoryId: 3 },
        ],
      }),
    ).rejects.toThrow();
    // ولا صف يتيم بعد فشل المعاملة — الذرية.
    expect(await db.table('financialEvents').count()).toBe(0);
  });

  it('rejects single item, zero/negative amounts, and over-limit items', async () => {
    await expect(
      createSplitTransaction({
        ...VALID,
        items: [{ amountStored: 15_000, categoryId: 2 }],
      }),
    ).rejects.toThrow();

    await expect(
      createSplitTransaction({
        ...VALID,
        items: [
          { amountStored: 0, categoryId: 2 },
          { amountStored: 15_000, categoryId: 3 },
        ],
      }),
    ).rejects.toThrow();

    const tooMany = Array.from({ length: 11 }, (_, i) => ({
      amountStored: 1_000 + i,
      categoryId: 2,
    }));
    await expect(
      createSplitTransaction({ ...VALID, items: tooMany }),
    ).rejects.toThrow();
  });

  it('rejects a category whose type contradicts the invoice type', async () => {
    await expect(
      createSplitTransaction({
        ...VALID,
        items: [
          { amountStored: 10_000, categoryId: 1 }, // راتب: تصنيف إيراد في فاتورة مصروف
          { amountStored: 5_000, categoryId: 2 },
        ],
      }),
    ).rejects.toThrow();
  });

  it('rejects future dates (the standing rule) and archived wallets', async () => {
    await expect(
      createSplitTransaction({ ...VALID, date: TOMORROW }),
    ).rejects.toThrow();

    await db.table('wallets').update(1, { isArchived: true });
    await expect(createSplitTransaction({ ...VALID })).rejects.toThrow();
  });
});

describe('update/delete — 2.22.0 §10.1 (استبدال كامل)', () => {
  it('replaces the group wholesale and returns the new groupId', async () => {
    const oldGroup = await createSplitTransaction({ ...VALID });
    const newGroup = await updateSplitTransaction(oldGroup, {
      ...VALID,
      totalAmountStored: 20_000,
      items: [
        { amountStored: 12_000, categoryId: 2 },
        { amountStored: 8_000, categoryId: 3 },
      ],
      notes: 'فاتورة معدلة',
    });
    expect(newGroup).not.toBe(oldGroup);
    // القديمة ذهبت كاملة، والجديدة بثلاث حقائقها.
    expect(await getSplitGroup(oldGroup)).toHaveLength(0);
    const rows = await getSplitGroup(newGroup);
    expect(rows).toHaveLength(2);
    expect(rows[0].amount).toBe(12_000);
    expect(rows.every((r) => r.eventGroupId === newGroup)).toBe(true);
    expect(await db.table('financialEvents').count()).toBe(2);
  });

  it('update refuses a bad sum without touching the original group', async () => {
    const groupId = await createSplitTransaction({ ...VALID });
    await expect(
      updateSplitTransaction(groupId, {
        ...VALID,
        items: [
          { amountStored: 1_000, categoryId: 2 },
          { amountStored: 5_000, categoryId: 3 },
        ],
      }),
    ).rejects.toThrow();
    // الأصل سليم — لا حالات وسيطة.
    const rows = await getSplitGroup(groupId);
    expect(rows).toHaveLength(2);
    expect(rows[0].amount).toBe(10_000);
  });

  it('deletes the whole group atomically', async () => {
    const groupId = await createSplitTransaction({ ...VALID });
    await db.table('financialEvents').add({
      id: 9_999, type: 'EXPENSE', sourceWalletId: 1, amount: 1,
      date: TODAY, createdAt: NOW, updatedAt: NOW,
    } as FinancialEvent);
    await deleteSplitTransaction(groupId);
    // حذف المجموعة وحدها — الحركة الأجنبية باقية.
    const remaining = await db.table('financialEvents').toArray();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(9_999);
  });
});

describe('isSplitGroupEvent — مساعد العرض', () => {
  it('flags only events carrying a groupId', () => {
    expect(isSplitGroupEvent({ eventGroupId: 5 } as FinancialEvent)).toBe(true);
    expect(isSplitGroupEvent({} as FinancialEvent)).toBe(false);
    expect(isSplitGroupEvent({ eventGroupId: undefined } as FinancialEvent)).toBe(false);
  });
});
