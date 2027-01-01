import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ConcurrencyError } from '../../src/db/errors';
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

/* ---------- 2.32.0 — حارس التوازن على الفواتير ---------- */

/** معرف صف التمويل — ثابت كي يُستثنى من عدّ الصفوف المدروسة. */
const FUNDING_ID = 555_000;

/** تمويل المحفظة برصيد بدئي قبل التاريخ المدروس — حارس التوازن الجديد
 *  (2.32.0) يرفض إنشاء مصروف على محفظة غير ممولة. */
async function fundWallet(amountStored = 1_000_000): Promise<void> {
  await db.table('financialEvents').add({
    id: FUNDING_ID,
    type: 'INITIAL_BALANCE',
    sourceWalletId: 1,
    amount: amountStored,
    date: addDays(TODAY, -30),
    createdAt: NOW - 30 * 86_400_000,
    updatedAt: NOW - 30 * 86_400_000,
  } as FinancialEvent);
}

/** صفوف الاختبار بلا صف التمويل — الأعداد تبقى قابلة للمقارنة. */
async function nonFundingRows(): Promise<FinancialEvent[]> {
  const all = (await db
    .table('financialEvents')
    .toArray()) as FinancialEvent[];
  return all.filter((r) => r.id !== FUNDING_ID);
}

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
    await fundWallet();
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
    await fundWallet();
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
    // بندان جديدان فقط غير صف التمويل (2.32.0).
    expect(await nonFundingRows()).toHaveLength(2);
  });

  it('update refuses a bad sum without touching the original group', async () => {
    await fundWallet();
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
    await fundWallet();
    const groupId = await createSplitTransaction({ ...VALID });
    await db.table('financialEvents').add({
      id: 9_999, type: 'EXPENSE', sourceWalletId: 1, amount: 1,
      date: TODAY, createdAt: NOW, updatedAt: NOW,
    } as FinancialEvent);
    await deleteSplitTransaction(groupId);
    // حذف المجموعة وحدها — الحركة الأجنبية باقية (بلا صف التمويل).
    const remaining = await nonFundingRows();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(9_999);
  });
});

describe('2.32.0 — حارس التوازن وحفظ توقيت الإنشاء', () => {
  it('تعديل الملاحظة فقط لفاتورة إيراد، بعد مصروف لاحق في اليوم نفسه، ينجح', async () => {
    await fundWallet();
    const groupId = await createSplitTransaction({
      ...VALID,
      type: 'INCOME' as const,
      totalAmountStored: 50_000,
      items: [
        { amountStored: 30_000, categoryId: 1 },
        { amountStored: 20_000, categoryId: 1 },
      ],
      notes: 'قبل التعديل',
    });
    // مصروف لاحق في اليوم نفسه — الرصيد يبقى موجباً بعده.
    await new Promise((r) => setTimeout(r, 30));
    await db.table('financialEvents').add({
      type: 'EXPENSE', sourceWalletId: 1, amount: 20_000, categoryId: 2,
      date: TODAY, createdAt: Date.now(), updatedAt: Date.now(),
    } as FinancialEvent);
    await new Promise((r) => setTimeout(r, 30));
    // قبل 2.32.0 كان هذا التعديل البريء يُرفض برسالة رصيد لا صحة لها.
    const newGroup = await updateSplitTransaction(groupId, {
      ...VALID,
      type: 'INCOME' as const,
      totalAmountStored: 50_000,
      items: [
        { amountStored: 30_000, categoryId: 1 },
        { amountStored: 20_000, categoryId: 1 },
      ],
      notes: 'بعد التعديل',
    });
    const rows = await getSplitGroup(newGroup);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.notes === 'بعد التعديل')).toBe(true);
  });

  it('التعديل يُبقي توقيت إنشاء الفاتورة الأصلي فلا يتقدم ما بعده', async () => {
    await fundWallet();
    const groupId = await createSplitTransaction({ ...VALID });
    const before = await getSplitGroup(groupId);
    const originalCreatedAt = Math.min(...before.map((r) => r.createdAt));
    await new Promise((r) => setTimeout(r, 30));
    const newGroup = await updateSplitTransaction(groupId, {
      ...VALID,
      notes: 'تعديل بلا تغيير المبالغ',
    });
    const after = await getSplitGroup(newGroup);
    expect(after.every((r) => r.createdAt === originalCreatedAt)).toBe(true);
    expect(after.every((r) => r.updatedAt > originalCreatedAt)).toBe(true);
  });

  it('تحويل فاتورة مصروف إلى محفظة غير ممولة يُرفض والأصل باقٍ', async () => {
    await fundWallet();
    await db.table('wallets').add({
      id: 2, name: 'الثانية', currencyId: 1, isArchived: false,
      sortOrder: 1, createdAt: NOW, updatedAt: NOW,
    });
    const groupId = await createSplitTransaction({ ...VALID });
    await expect(
      updateSplitTransaction(groupId, { ...VALID, walletId: 2 }),
    ).rejects.toThrow();
    // الرفض داخل المعاملة — الأصل لم يُمسّ.
    const rows = await getSplitGroup(groupId);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.sourceWalletId === 1)).toBe(true);
  });

  it('حذف فاتورة إيراد كان الرصيد يعتمد عليها يُرفض — لا تاريخ مكسور', async () => {
    // بلا تمويل: إيراد 20.00 ثم مصروف 15.00 — حذف الإيراد يكسر التوازن.
    const groupId = await createSplitTransaction({
      ...VALID,
      type: 'INCOME' as const,
      totalAmountStored: 200_000,
      items: [
        { amountStored: 120_000, categoryId: 1 },
        { amountStored: 80_000, categoryId: 1 },
      ],
    });
    await new Promise((r) => setTimeout(r, 30));
    const groupId2 = await createSplitTransaction({
      ...VALID,
      totalAmountStored: 150_000,
      items: [
        { amountStored: 100_000, categoryId: 2 },
        { amountStored: 50_000, categoryId: 3 },
      ],
    });
    await expect(deleteSplitTransaction(groupId)).rejects.toThrow();
    expect(await getSplitGroup(groupId)).toHaveLength(2);
    expect(await getSplitGroup(groupId2)).toHaveLength(2);
  });

  it('التعديل والحذف على مجموعة ليست فاتورة يُرفضان برسالة مفهومة', async () => {
    await db.table('financialEvents').add({
      type: 'TRANSFER', sourceWalletId: 1, destinationWalletId: 2,
      amount: 10_000, destinationAmount: 10_000, eventGroupId: 7_777,
      date: TODAY, createdAt: NOW, updatedAt: NOW,
    } as FinancialEvent);
    await expect(
      updateSplitTransaction(7_777, { ...VALID }),
    ).rejects.toThrow('Not a split invoice group.');
    await expect(deleteSplitTransaction(7_777)).rejects.toThrow(
      'Not a split invoice group.',
    );
    // الحركة الأصلية لم تُمسّ.
    const rows = (await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(7_777)
      .toArray()) as FinancialEvent[];
    expect(rows).toHaveLength(1);
  });
});

describe('isSplitGroupEvent — مساعد العرض', () => {
  it('flags only events carrying a groupId', () => {
    expect(isSplitGroupEvent({ eventGroupId: 5 } as FinancialEvent)).toBe(true);
    expect(isSplitGroupEvent({} as FinancialEvent)).toBe(false);
    expect(isSplitGroupEvent({ eventGroupId: undefined } as FinancialEvent)).toBe(false);
  });
});

describe('2.38.0 — حارس التعديل المتزامن للفاتورة المقسمة', () => {
  // بنود بلا ملاحظات خاصة كي تحمل الصفوف ملاحظة الفاتورة نفسها —
  // النمط نفسه الذي أثبتته جولة 2.32.0 في هذا الملف.
  const input = (notes: string) => ({
    type: 'EXPENSE' as const,
    walletId: 1,
    date: TODAY,
    totalAmountStored: 15_000,
    items: [
      { amountStored: 10_000, categoryId: 2 },
      { amountStored: 5_000, categoryId: 3 },
    ],
    notes,
  });

  it('التعديل بتوقيت المجموعة كما فُتحت ينجح بصمت', async () => {
    await fundWallet();
    const groupId = await createSplitTransaction(input('قبل'));
    const loaded = await getSplitGroup(groupId);

    const newGroup = await updateSplitTransaction(
      groupId,
      input('تعديل طبيعي'),
      loaded[0].updatedAt,
    );
    const rows = await getSplitGroup(newGroup);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.notes === 'تعديل طبيعي')).toBe(true);
  });

  it('حفظ نسخة قديمة بعد حفظ أحدث يُرفض والأحدث يبقى سليماً', async () => {
    await fundWallet();
    const groupId = await createSplitTransaction(input('قبل'));
    const staleUpdatedAt = (await getSplitGroup(groupId))[0].updatedAt;

    // «شاشة أخرى» حفظت تعديلها أولاً — المجموعة استُبدلت بمجموعة أحدث.
    await new Promise((r) => setTimeout(r, 30));
    const newerGroup = await updateSplitTransaction(
      groupId,
      input('الأحدث'),
    );

    // حفظ الشاشة القديمة يُرفض قبل مسح أي صف أو إحياء مجموعة قديمة.
    await expect(
      updateSplitTransaction(groupId, input('الأقدم'), staleUpdatedAt),
    ).rejects.toThrow(ConcurrencyError);

    // المجموعة الأحدث باقية كما حفظها الآخر — لا كتابة فوقها.
    const rows = await getSplitGroup(newerGroup);
    expect(rows.every((r) => r.notes === 'الأحدث')).toBe(true);
  });

  it('تعديل مجموعة حُذفت من مكان آخر يُرفض بدل إحيائها', async () => {
    await fundWallet();
    const groupId = await createSplitTransaction(input('قبل'));
    const loaded = await getSplitGroup(groupId);
    await deleteSplitTransaction(groupId);

    await expect(
      updateSplitTransaction(groupId, input('بعد'), loaded[0].updatedAt),
    ).rejects.toThrow(ConcurrencyError);
    expect(await getSplitGroup(groupId)).toHaveLength(0);
  });
});
