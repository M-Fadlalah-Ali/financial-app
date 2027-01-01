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
  listDueRecurring,
  listRecurringTransactions,
  recordDueRecurring,
  setRecurringActive,
  updateRecurringTransaction,
} from '../../src/services/recurringService';

/* ---------- القواعد المتكررة — مواصفة 2.18.0 §6.2 ---------- */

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

describe('recurringService — 2.18.0 §6.2', () => {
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

  it('lists only active rules whose next date is due or past', async () => {
    await createRecurringTransaction({
      ...VALID_INPUT,
      name: 'مستحقة',
      startDate: d(-35),
    });
    await createRecurringTransaction({
      ...VALID_INPUT,
      name: 'مستقبلية',
      startDate: d(10),
    });
    const future = (await listRecurringTransactions()).find(
      (r) => r.name === 'مستقبلية',
    );
    await setRecurringActive(future!.id, false);
    await createRecurringTransaction({
      ...VALID_INPUT,
      name: 'موقوفة مستحقة',
      startDate: d(-20),
    });
    const suspended = (await listRecurringTransactions()).find(
      (r) => r.name === 'موقوفة مستحقة',
    );
    await setRecurringActive(suspended!.id, false);

    const due = await listDueRecurring(todayISO());
    expect(due).toHaveLength(1);
    expect(due[0].name).toBe('مستحقة');
  });

  it('records one occurrence at its due date and advances the next date', async () => {
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: d(-35),
    });
    const before = (await listRecurringTransactions())[0];
    expect(before.nextDate <= todayISO()).toBe(true);

    const eventId = await recordDueRecurring(id, todayISO());
    expect(Number.isInteger(eventId)).toBe(true);

    const events = await db.table('financialEvents').toArray();
    expect(events).toHaveLength(1);
    // التاريخ هو الاستحقاق المستحق نفسه لا اليوم.
    expect(events[0].date).toBe(before.nextDate);
    expect(events[0].amount).toBe(800_000);
    expect(events[0].type).toBe('INCOME');

    const after = (await listRecurringTransactions())[0];
    expect(after.lastCreatedDate).toBe(before.nextDate);
    expect(after.nextDate).toBe(
      generateScheduleDates({
        frequency: 'monthly',
        position: 'first',
        count: 1,
        startDate: addDaysISO(before.nextDate, 1),
      })[0],
    );
  });

  it('catch-up records month by month — review before every entry', async () => {
    // تاريخ مرجعي ثابت لا يتبع ساعة الجهاز: قراءة «اليوم» الحقيقي كانت
    // تجعل الاختبار ينفجر في مطالع الشهور، لأن نافذة السبعين يوماً
    // تحوي عندها أولات ثلاثة لا اثنين. الخدمة تستقبل «اليوم» معطىً،
    // فتثبيته في المعطيات وحدها يكفي — بلا ساعة وهمية عامة.
    const TODAY = '2026-06-15';

    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: addDaysISO(TODAY, -70),
    });

    // استحقاقان فائتان (1 مايو و1 يونيو): كل تسجيل يسجل واحداً بقراءة واحدة.
    await recordDueRecurring(id, TODAY);
    const afterFirst = (await listRecurringTransactions())[0];
    expect(afterFirst.nextDate <= TODAY).toBe(true);

    await recordDueRecurring(id, TODAY);
    const afterSecond = (await listRecurringTransactions())[0];
    expect(afterSecond.nextDate > TODAY).toBe(true);

    const events = await db.table('financialEvents').toArray();
    expect(events).toHaveLength(2);
    for (const e of events) {
      expect(e.date! <= TODAY).toBe(true);
    }

    // لم يعد مستحقة — التسجيل الثالث يرفض صراحة.
    await expect(recordDueRecurring(id, TODAY)).rejects.toThrow(
      ValidationError,
    );
  });

  it('rejects recording a missing, inactive or not-yet-due rule', async () => {
    // تاريخ مرجعي ثابت كالاختبار السابق: قاعدة تبدأ قبل ثلاثة أيام من
    // منتصف شهر مضمونة «غير مستحقة بعد» مهما كان يوم تشغيل الاختبار.
    const TODAY = '2026-06-15';
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: addDaysISO(TODAY, -3),
    });
    await expect(recordDueRecurring(999, TODAY)).rejects.toThrow(
      ValidationError,
    );
    await expect(recordDueRecurring(id, TODAY)).rejects.toThrow(
      ValidationError,
    );
    await setRecurringActive(id, false);
    await expect(recordDueRecurring(id, TODAY)).rejects.toThrow(
      ValidationError,
    );
  });

  it('surfaces the wallet failure from the standard creation path', async () => {
    // السيناريو الحقيقي: القاعدة أُنشئت على محفظة سليمة ثم أُرشفت —
    // فالتسجيل يفشل برسالة الخدمة القائمة نفسها والقاعدة لا تتقدم.
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      name: 'قاعدة أرشفت محفظتها',
      startDate: d(-35),
    });
    await db.table('wallets').update(1, { isArchived: true });

    await expect(recordDueRecurring(id, todayISO())).rejects.toThrow();
    const rule = (await listRecurringTransactions())[0];
    expect(rule.lastCreatedDate).toBeUndefined();
    expect(await db.table('financialEvents').toArray()).toHaveLength(0);
  });

  it('deleting a rule leaves its previously recorded events untouched', async () => {
    const id = await createRecurringTransaction({
      ...VALID_INPUT,
      startDate: d(-40),
    });
    await recordDueRecurring(id, todayISO());
    const eventsBefore = await db.table('financialEvents').toArray();
    expect(eventsBefore.length).toBeGreaterThan(0);

    await deleteRecurringTransaction(id);
    expect(await listRecurringTransactions()).toHaveLength(0);
    const eventsAfter = await db.table('financialEvents').toArray();
    expect(eventsAfter).toHaveLength(eventsBefore.length);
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
