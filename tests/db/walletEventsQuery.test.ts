import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  countEventsTouchingWallet,
  listEventsTouchingWallet,
} from '../../src/db/walletEventsQuery';
import type { FinancialEvent } from '../../src/db/types';

/**
 * اختبار تكافؤ الاستعلام المفهرس (R4 — جولة إصلاح QC 2.23.0).
 *
 * العقد: listEventsTouchingWallet / countEventsTouchingWallet يعيدان
 * «مجموعة أحداث تمس المحفظة» مطابقة تماماً للمسح الكامل القديم
 * (toArray + filter) الذي كان في الخدمات الأربع — بلا تكرار وبلا فقدان،
 * على مخطط Dexie حقيقي عبر fake-indexeddb.
 *
 * (لا نختبر الترتيب: ترتيب العرض مسؤولية sortEventsChronologies —
 * انظر تعليق walletEventsQuery.)
 */

/** بذر أحداث مباشرة في الجدول — الصفوف كما تخدمها الخدمات فعلاً. */
async function seedEvents(rows: Partial<FinancialEvent>[]): Promise<void> {
  await db.table('financialEvents').bulkAdd(rows as never[]);
}

/** المرجع القديم: المسح الكامل والترشيح (الشيفرة المستبدلة). */
async function legacyScan(walletId: number): Promise<FinancialEvent[]> {
  const all = await db.table('financialEvents').toArray();
  return all.filter(
    (e) => e.sourceWalletId === walletId || e.destinationWalletId === walletId,
  );
}

function idsSorted(events: FinancialEvent[]): number[] {
  return events.map((e) => e.id).sort((a, b) => a - b);
}

describe('walletEventsQuery — تكافؤ الاستعلام المفهرس (R4)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('مجموعة فارغة: محفظة لا يمسها حدث', async () => {
    await seedEvents([
      { type: 'EXPENSE', sourceWalletId: 1, amount: 100, date: '2026-01-01' },
    ]);
    const result = await listEventsTouchingWallet(99);
    expect(result).toEqual([]);
    expect(await countEventsTouchingWallet(99)).toBe(0);
  });

  it('حدث مصدر فقط', async () => {
    await seedEvents([
      { type: 'EXPENSE', sourceWalletId: 7, amount: 100, date: '2026-01-01' },
    ]);
    const result = await listEventsTouchingWallet(7);
    expect(result).toHaveLength(1);
    expect(result[0].sourceWalletId).toBe(7);
    expect(await countEventsTouchingWallet(7)).toBe(1);
  });

  it('حدث وجهة فقط (تحويل وارد)', async () => {
    await seedEvents([
      {
        type: 'TRANSFER',
        sourceWalletId: 1,
        destinationWalletId: 9,
        amount: 100,
        date: '2026-01-01',
      },
    ]);
    const forDest = await listEventsTouchingWallet(9);
    const forSource = await listEventsTouchingWallet(1);
    expect(forDest).toHaveLength(1);
    expect(forSource).toHaveLength(1);
    expect(forDest[0].id).toBe(forSource[0].id);
    expect(await countEventsTouchingWallet(9)).toBe(1);
  });

  it('خليط مصادر ووجهات: تطابق تام مع المسح الكامل القديم', async () => {
    await seedEvents([
      { type: 'EXPENSE', sourceWalletId: 1, amount: 100, date: '2026-01-01' },
      { type: 'INCOME', sourceWalletId: 1, amount: 200, date: '2026-01-02' },
      {
        type: 'TRANSFER',
        sourceWalletId: 1,
        destinationWalletId: 2,
        amount: 50,
        date: '2026-01-03',
      },
      { type: 'EXPENSE', sourceWalletId: 2, amount: 30, date: '2026-01-04' },
      { type: 'EXPENSE', sourceWalletId: 3, amount: 10, date: '2026-01-05' },
      {
        type: 'TRANSFER',
        sourceWalletId: 3,
        destinationWalletId: 1,
        amount: 5,
        date: '2026-01-06',
      },
    ]);

    for (const walletId of [1, 2, 3, 4]) {
      const indexed = await listEventsTouchingWallet(walletId);
      const legacy = await legacyScan(walletId);
      expect(idsSorted(indexed)).toEqual(idsSorted(legacy));
      // لا تكرار أبداً (دمج المصدر/الوجهة سليم).
      expect(new Set(indexed.map((e) => e.id)).size).toBe(indexed.length);
      // العدّ متسق مع القائمة.
      expect(await countEventsTouchingWallet(walletId)).toBe(legacy.length);
    }
  });

  it('الصفوف المعادة هي الصفوف نفسها بلا تحويل (نفس الكائنات من الجدول)', async () => {
    await seedEvents([
      { type: 'INCOME', sourceWalletId: 5, amount: 123, date: '2026-02-02' },
    ]);
    const [row] = await listEventsTouchingWallet(5);
    const [legacyRow] = await legacyScan(5);
    expect(row.id).toBe(legacyRow.id);
    expect(row.type).toBe('INCOME');
    expect(row.amount).toBe(123);
  });
});
