import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import { listNotificationEvents } from '../../src/services/notificationLogService';
import type { ReminderChannel } from '../../src/services/reminderChannel';
import {
  composeReminderText,
  computeDebtReminders,
  debtOverdueDays,
  getSentMap,
  markReminded,
  runDailyCheck,
} from '../../src/services/debtReminderService';
import {
  getDebtReminderDays,
  setDebtReminderDays,
  isDebtRemindersEnabled,
  setDebtRemindersEnabled,
} from '../../src/services/settingsService';

/* ---------- تذكير الديون والإشعارات — مواصفة 2.21.0 §9 ---------- */

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

async function seedDebt(input: {
  dueDate?: string;
  status?: 'active' | 'settled';
  remaining?: number;
  isArchived?: boolean;
  personName?: string;
}): Promise<number> {
  const now = Date.now();
  await db.table('currencies').bulkPut([
    {
      id: 1, name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س',
      fractionName: 'هللة', decimalPlaces: 2, isArchived: false,
      isPrimary: true, primaryMarker: 1, sortOrder: 0,
      createdAt: now, updatedAt: now,
    },
  ]);
  await db.table('people').bulkPut([
    {
      id: 1, name: input.personName ?? 'أحمد', color: '',
      isArchived: false, sortOrder: 0, notes: '',
      createdAt: now, updatedAt: now,
    },
  ]);
  const id = (await db.table('debts').add({
    personId: 1,
    direction: 'I_OWE',
    originalAmount: 100_000,
    remainingAmount: input.remaining ?? 100_000,
    status: input.status ?? 'active',
    isArchived: input.isArchived ?? false,
    dueDate: input.dueDate,
    currencyId: 1,
    notes: '',
    createdAt: now,
    updatedAt: now,
  } as never)) as number;
  return id;
}

/** قناة زائفة في الذاكرة — الجوهر يُختبَر منفصلاً عن القناة (§9.1). */
function fakeChannel(
  permission: 'granted' | 'denied' | 'default',
): ReminderChannel & { scheduled: { id: number; title: string; body: string }[] } {
  const scheduled: { id: number; title: string; body: string }[] = [];
  return {
    scheduled,
    async requestPermission() {
      return permission;
    },
    async checkPermission() {
      return permission;
    },
    async schedule(items) {
      scheduled.push(...items);
    },
    async cancel() {},
    async isAvailable() {
      return permission === 'granted';
    },
  };
}

describe('debtReminderService — 2.21.0 §9.2', () => {
  it('includes upcoming debts within the window, nearest first', async () => {
    await seedDebt({ dueDate: '2026-12-20' });
    await seedDebt({ dueDate: '2026-12-19' });
    const rows = await computeDebtReminders('2026-12-18', { daysBefore: 3 });
    expect(rows.map((r) => r.debt.dueDate)).toEqual([
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(rows[0].personName).toBe('أحمد');
    expect(rows[0].currencySymbol).toBe('ر.س');
  });

  it('excludes settled, archived, no-due-date, overdue and beyond-window debts', async () => {
    await seedDebt({ dueDate: '2026-12-19', status: 'settled', remaining: 0 });
    await seedDebt({ dueDate: '2026-12-19', isArchived: true });
    await seedDebt({ dueDate: undefined });
    await seedDebt({ dueDate: '2026-12-17' }); // متأخر — الركن مسؤوله
    await seedDebt({ dueDate: '2026-12-22' }); // خارج نافذة 3
    const rows = await computeDebtReminders('2026-12-18', { daysBefore: 3 });
    expect(rows).toHaveLength(0);
  });

  it('always includes debts due today inside any window', async () => {
    await seedDebt({ dueDate: '2026-12-18' });
    const rows = await computeDebtReminders('2026-12-18', { daysBefore: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0].daysUntil).toBe(0);
  });

  it('composes bilingual texts with person, amount and due phrasing', async () => {
    await seedDebt({ dueDate: '2026-12-18' });
    await seedDebt({ dueDate: '2026-12-20' });
    const rows = await computeDebtReminders('2026-12-18', { daysBefore: 3 });
    const todayAr = composeReminderText(rows[0], 'ar');
    expect(todayAr.title).toContain('تذكير');
    expect(todayAr.body).toContain('أحمد');
    expect(todayAr.body).toContain('ر.س');
    expect(todayAr.body).toContain('يستحق اليوم');
    const futureEn = composeReminderText(rows[1], 'en');
    // اسم الشخص بيانات مستخدم لا تُترجَم — المؤعد الزمني وحده يترجم.
    expect(futureEn.body).toContain('due in 2 day(s)');
  });

  it('settings: toggle defaults on and persists', async () => {
    expect(await isDebtRemindersEnabled()).toBe(true);
    await setDebtRemindersEnabled(false);
    expect(await isDebtRemindersEnabled()).toBe(false);
  });

  it('settings: days window is a strict 1/3/7 trio with legacy normalization', async () => {
    expect(await getDebtReminderDays()).toBe(3);
    await setDebtReminderDays(7);
    expect(await getDebtReminderDays()).toBe(7);
    await expect(setDebtReminderDays(5)).rejects.toThrow(ValidationError);
  });

  it('sent map bookkeeping persists debtId → dueDate', async () => {
    expect(await getSentMap()).toEqual({});
    await markReminded(7, '2026-12-19');
    expect(await getSentMap()).toEqual({ '7': '2026-12-19' });
  });
});

describe('runDailyCheck — 2.21.0 §9.2 (التنسيق النهاضي)', () => {
  it('schedules unsent reminders and records the day and the sent map', async () => {
    // معرفات ديناميكية: عدادات الجدول لا تُصفَّر بين الاختبارات.
    const id1 = await seedDebt({ dueDate: '2026-12-19' });
    const id2 = await seedDebt({ dueDate: '2026-12-20' });
    const channel = fakeChannel('granted');
    const result = await runDailyCheck(channel, '2026-12-18');
    expect(result.blocked).toBeUndefined();
    expect(result.scheduled).toBe(2);
    expect(channel.scheduled).toHaveLength(2);
    expect(await getSentMap()).toEqual({
      [String(id1)]: '2026-12-19',
      [String(id2)]: '2026-12-20',
    });
  });

  it('stops when the toggle is off or permission is not granted', async () => {
    await seedDebt({ dueDate: '2026-12-19' });
    await setDebtRemindersEnabled(false);
    const off = await runDailyCheck(fakeChannel('granted'), '2026-12-18');
    expect(off.blocked).toBe('disabled');
    expect(off.scheduled).toBe(0);

    await setDebtRemindersEnabled(true);
    const denied = await runDailyCheck(fakeChannel('denied'), '2026-12-18');
    expect(denied.blocked).toBe('permission');
    expect(denied.scheduled).toBe(0);
  });

  it('runs once per calendar day and does not repeat the same due date', async () => {
    await seedDebt({ dueDate: '2026-12-19' });
    const channel = fakeChannel('granted');
    const first = await runDailyCheck(channel, '2026-12-18');
    expect(first.scheduled).toBe(1);
    const sameDay = await runDailyCheck(channel, '2026-12-18');
    expect(sameDay.blocked).toBe('alreadyRun');

    const nextDay = await runDailyCheck(channel, '2026-12-19');
    expect(nextDay.blocked).toBeUndefined();
    expect(nextDay.scheduled).toBe(0); // الاستحقاق نفسه: لا إزعاج مكرر
    expect(nextDay.skippedBySentMap).toBe(1);
  });

  it('re-reminds a debt only when its due date changes', async () => {
    const id = await seedDebt({ dueDate: '2026-12-19' });
    const channel = fakeChannel('granted');
    await runDailyCheck(channel, '2026-12-18');

    // تأجيل الاستحقاق — يُذكَّر من جديد.
    await db.table('debts').update(id, {
      dueDate: '2026-12-20',
      updatedAt: Date.now(),
    });
    const nextDay = await runDailyCheck(channel, '2026-12-19');
    expect(nextDay.scheduled).toBe(1);
    expect((await getSentMap())[String(id)]).toBe('2026-12-20');
  });

  it('respects the days window from settings at run time', async () => {
    await seedDebt({ dueDate: '2026-12-19' }); // غدًا
    await setDebtReminderDays(7);
    const channel = fakeChannel('granted');
    const result = await runDailyCheck(channel, '2026-12-18');
    expect(result.scheduled).toBe(1);
    // ونافذة 1 تُخرج دين الـ3 أيام.
    await seedDebt({ dueDate: '2026-12-21' });
    await db.table('settings').clear(); // إعادة الفحص اليومي بجولة جديدة
    await setDebtReminderDays(1);
    const second = await runDailyCheck(channel, '2026-12-18');
    expect(second.scheduled).toBe(1); // غدًا فقط — الـ3 أيام خارج النافذة
  });
});

describe('runDailyCheck — الموجة 4 §3.5: كتابة أحداث الخلفية في السجل', () => {
  /** بذر يشبه seedDebt لكنه يضيف شخصاً جديداً لكل دين — أسماء مستقلة. */
  async function seedDebtWithFreshPerson(input: {
    dueDate: string;
    personName: string;
  }): Promise<void> {
    const now = Date.now();
    const personId = (await db.table('people').add({
      name: input.personName, color: '', isArchived: false,
      sortOrder: 0, notes: '', createdAt: now, updatedAt: now,
    } as never)) as number;
    await db.table('debts').add({
      personId,
      direction: 'I_OWE',
      originalAmount: 100_000,
      remainingAmount: 100_000,
      status: 'active',
      isArchived: false,
      dueDate: input.dueDate,
      currencyId: 1,
      notes: '',
      createdAt: now,
      updatedAt: now,
    } as never);
  }

  it('writes one event with names and count when reminders are scheduled', async () => {
    await seedDebtWithFreshPerson({ dueDate: '2026-12-19', personName: 'أحمد' });
    await seedDebtWithFreshPerson({ dueDate: '2026-12-20', personName: 'سارة' });
    await runDailyCheck(fakeChannel('granted'), '2026-12-18');

    const events = await listNotificationEvents();
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('debtRemindersScheduled');
    expect(events[0].unread).toBe(true);
    expect(String(events[0].data.names)).toContain('أحمد');
    expect(String(events[0].data.names)).toContain('سارة');
    expect(events[0].data.count).toBe(2);
  });

  it('caps names at three with (+n) and keeps the true count', async () => {
    for (const name of ['أحمد', 'سارة', 'ليلى', 'نورة', 'هند']) {
      await seedDebtWithFreshPerson({ dueDate: '2026-12-19', personName: name });
    }
    await runDailyCheck(fakeChannel('granted'), '2026-12-18');

    const [event] = await listNotificationEvents();
    expect(event.type).toBe('debtRemindersScheduled');
    expect(event.data.count).toBe(5);
    expect(String(event.data.names)).not.toContain('هند');
    expect(String(event.data.names)).toContain('(+2)');
  });

  it('writes a permission-missing event once per day when enabled but unauthorized', async () => {
    await seedDebt({ dueDate: '2026-12-19' });
    const denied = await runDailyCheck(fakeChannel('denied'), '2026-12-18');
    expect(denied.blocked).toBe('permission');

    let events = await listNotificationEvents();
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('notificationPermissionMissing');

    // إعادة الفحص في اليوم نفسه: الحدث يُدمج (مرة واحدة يومياً).
    await runDailyCheck(fakeChannel('denied'), '2026-12-18');
    events = await listNotificationEvents();
    expect(events).toHaveLength(1);
  });

  it('writes nothing when disabled or already run or nothing is due', async () => {
    await setDebtRemindersEnabled(false);
    await runDailyCheck(fakeChannel('granted'), '2026-12-18');
    expect(await listNotificationEvents()).toEqual([]);

    await setDebtRemindersEnabled(true);
    // لا دين في النافذة → جدولة صفر → لا حدث.
    await runDailyCheck(fakeChannel('granted'), '2026-12-18');
    expect(await listNotificationEvents()).toEqual([]);

    // واليوم نفسه مرة ثانية → alreadyRun → لا حدث جديد.
    await runDailyCheck(fakeChannel('granted'), '2026-12-18');
    expect(await listNotificationEvents()).toEqual([]);
  });
});

describe('debtOverdueDays — شارة المتأخر في قائمة الديون (الجولة 3 — 2.33.0)', () => {
  const base = {
    isArchived: false,
    status: 'active' as const,
    remainingAmount: 100,
    dueDate: '2026-12-01',
  };

  it('overdue active debt counts its days late', () => {
    expect(debtOverdueDays(base, '2026-12-13')).toBe(12);
  });

  it('due today is not overdue yet', () => {
    expect(debtOverdueDays(base, '2026-12-01')).toBe(0);
  });

  it('a future due date is not overdue', () => {
    expect(debtOverdueDays(base, '2026-11-20')).toBe(0);
  });

  it('settled, archived, settled-remaining, or dateless debts are never overdue', () => {
    expect(
      debtOverdueDays({ ...base, status: 'settled' }, '2026-12-13'),
    ).toBe(0);
    expect(
      debtOverdueDays({ ...base, isArchived: true }, '2026-12-13'),
    ).toBe(0);
    expect(
      debtOverdueDays({ ...base, remainingAmount: 0 }, '2026-12-13'),
    ).toBe(0);
    expect(
      debtOverdueDays({ ...base, dueDate: undefined }, '2026-12-13'),
    ).toBe(0);
  });
});
