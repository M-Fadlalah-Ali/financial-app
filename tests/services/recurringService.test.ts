import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import {
  exportBackup,
  importBackup,
} from '../../src/services/backupService';
import { generateScheduleDates } from '../../src/domain/scheduleService';
import { todayISO } from '../../src/app/utils/date';
import {
  createRecurringTransaction,
  deleteRecurringTransaction,
  listRecurringTransactions,
  materializeDueRecurring,
  setRecurringActive,
  updateRecurringTransaction,
} from '../../src/services/recurringService';

/* ---------- Fixture ---------- */

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

function d(daysFromToday: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysFromToday);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysISO(iso: string, days: number): string {
  const [y, m, dd] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const out = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${out}`;
}

async function seed() {
  const now = Date.now();
  await db.table('currencies').bulkAdd([
    {
      id: 1, name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س',
      fractionName: 'هللة', decimalPlaces: 2, isArchived: false,
      isPrimary: true, primaryMarker: 1, sortOrder: 0,
      createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('wallets').bulkAdd([
    {
      id: 1, name: 'المحفظة الرئيسية', currencyId: 1,
      allowNegative: false, isArchived: false, sortOrder: 0,
      notes: '', createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('categories').bulkAdd([
    {
      id: 1, name: 'راتب', icon: 'income', color: '', type: 'INCOME',
      isArchived: false, sortOrder: 0, createdAt: now, updatedAt: now,
    },
    {
      id: 2, name: 'إيجار', icon: 'expense', color: '', type: 'EXPENSE',
      isArchived: false, sortOrder: 1, createdAt: now, updatedAt: now,
    },
  ]);
}

const VALID_INPUT = {
  name: 'راتب شهري',
  type: 'INCOME' as const,
  amount: 800_000,
  currencyId: 1,
  walletSourceId: 1,
  categoryId: 1,
  frequency: 'monthly' as const,
  position: 'first' as const,
  startDate: d(-3),
};

/* ---------- القواعد المتكررة — مواصفة 2.17.0 §5.1-§5.2 ---------- */

describe('recurringService — 2.17.0', () => {
  beforeEach(seed);

  it('creates a rule and derives the initial nextDate from the existing generator', async () => {
    const id = await createRecurringTransaction(VALID_INPUT);
    const rules = await listRecurringTransactions();
    expect(rules).toHaveLength(1);
    const rule = rules[0];
    expect(rule.id).toBe(id);
    expect(rule.isActive).toBe(true);
    expect(rule.nextDate).toBe(
      generateScheduleDates({
        frequency: 'monthly',
        position: 'first',
        count: 1,
        startDate: VALID_INPUT.startDate,
      })[0],
    );
  });

  it('rejects an empty or overlong name and a non-positive amount', async () => {
    await expect(
      createRecurringTransaction({ ...VALID_INPUT, name: '   ' }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createRecurringTransaction({
        ...VALID_INPUT,
        name: 'ا'.repeat(41),
      }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createRecurringTransaction({ ...VALID_INPUT, amount: 0 }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createRecurringTransaction({ ...VALID_INPUT, amount: -100 }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects a category that does not match the rule type and weekStart misuse', async () => {
    await expect(
      createRecurringTransaction({ ...VALID_INPUT, categoryId: 2 }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createRecurringTransaction({ ...VALID_INPUT, weekStart: 6 }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createRecurringTransaction({
        ...VALID_INPUT,
        frequency: 'weekly',
        weekStart: 9,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('update recalculates the next date when the schedule changes', async () => {
    const id = await createRecurringTransaction(VALID_INPUT);
    await updateRecurringTransaction(id, {
      name: 'إيجار شهري',
      type: 'EXPENSE',
      amount: 400_000,
      currencyId: 1,
      walletSourceId: 1,
      categoryId: 2,
      frequency: 'weekly',
      position: 'first',
      weekStart: 6,
      startDate: d(-3),
    });
    const rule = (await listRecurringTransactions())[0];
    expect(rule.type).toBe('EXPENSE');
    expect(rule.nextDate).toBe(
      generateScheduleDates({
        frequency: 'weekly',
        position: 'first',
        count: 1,
        startDate: d(-3),
        weekStart: 6,
      })[0],
    );
  });

  it('deactivation stops materialization; reactivation resumes it', async () => {
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: d(-40),
    });
    await setRecurringActive(id, false);
    await materializeDueRecurring(todayISO());
    const eventsAfterOff = await db
      .table('financialEvents')
      .toArray();
    expect(eventsAfterOff).toHaveLength(0);

    await setRecurringActive(id, true);
    await materializeDueRecurring(todayISO());
    const events = await db.table('financialEvents').toArray();
    expect(events.length).toBeGreaterThan(0);
  });

  it('deleting a rule leaves its previously materialized events untouched', async () => {
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: d(-40),
    });
    await materializeDueRecurring(todayISO());
    const eventsBefore = await db.table('financialEvents').toArray();
    expect(eventsBefore.length).toBeGreaterThan(0);

    await deleteRecurringTransaction(id);
    expect(await listRecurringTransactions()).toHaveLength(0);
    const eventsAfter = await db.table('financialEvents').toArray();
    expect(eventsAfter).toHaveLength(eventsBefore.length);
  });

  it('materializes every due occurrence and advances the next date', async () => {
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: d(-70),
    });
    await materializeDueRecurring(todayISO());

    const rules = await listRecurringTransactions();
    const rule = rules.find((r) => r.id === id);
    expect(rule?.lastCreatedDate).toBeDefined();
    expect(rule!.nextDate > todayISO()).toBe(true);
    expect(rule!.nextDate).toBe(
      generateScheduleDates({
        frequency: 'monthly',
        position: 'first',
        count: 1,
        startDate: addDaysISO(rule!.lastCreatedDate!, 1),
      })[0],
    );

    const events = await db.table('financialEvents').toArray();
    // كل استحقاق ≤ اليوم أنشأ حركته بتاريخه، وبلا حركة مستقبلية.
    expect(events.length).toBeGreaterThanOrEqual(2);
    for (const e of events) {
      expect(e.date! <= todayISO()).toBe(true);
      expect(e.amount).toBe(800_000);
      expect(e.categoryId).toBe(1);
      expect(e.notes).toBeUndefined();
    }
    const dueCount = events.length;
    // التمويل مرة ثانية لا يكرر شيئاً.
    await materializeDueRecurring(todayISO());
    const eventsAgain = await db.table('financialEvents').toArray();
    expect(eventsAgain).toHaveLength(dueCount);
  });

  it('round-trips a rule through backup export and import', async () => {
    const id = await createRecurringTransaction(VALID_INPUT);
    const backup = await exportBackup();
    await importBackup(backup);
    const rules = await listRecurringTransactions();
    expect(rules).toHaveLength(1);
    expect(rules[0].id).toBe(id);
    expect(rules[0].name).toBe('راتب شهري');
    expect(rules[0].nextDate).toBeDefined();
  });

  it('accepts an old backup without recurringTransactions (normalized to empty)', async () => {
    // الملف القديم (≤ 2.16.0) لا يحمل المفتاح أصلاً وقائمة التصدير
    // عنده فارغة — حذف قائمة غير فارغة من ملف = تعديل للبيانات
    // وترفضه البصمة عمداً (نمط budgets نفسه).
    const backup = await exportBackup();
    const legacy = { ...backup, data: { ...backup.data } };
    delete (legacy.data as Record<string, unknown>).recurringTransactions;
    await importBackup(legacy);
    expect(await listRecurringTransactions()).toHaveLength(0);
  });
});
