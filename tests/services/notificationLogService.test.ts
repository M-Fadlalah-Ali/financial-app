import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { db } from '../../src/db/database';
import {
  clearNotificationEvents,
  countUnreadEvents,
  listNotificationEvents,
  markAllEventsRead,
  recordBackgroundEvent,
  seedNotificationEventsForTests,
  type StoredNotificationEvent,
} from '../../src/services/notificationLogService';

/* ---------- سجل أحداث الخلفية — مواصفة الموجة 4 المدمجة §3.4 ---------- */

const T = (h: number, m = 0) => `2026-12-20T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;

describe('notificationLogService — سجل أحداث الخلفية (الموجة 4)', () => {
  beforeEach(async () => {
    await clearNotificationEvents();
  });

  afterEach(async () => {
    await clearNotificationEvents();
  });

  it('يبدأ فارغاً: لا أحداث ولا غير مقروء', async () => {
    expect(await listNotificationEvents()).toEqual([]);
    expect(await countUnreadEvents()).toBe(0);
  });

  it('يكتب حدثاً ويقرؤه الأحدث أولاً مع علم المقروءية', async () => {
    await recordBackgroundEvent(
      'debtRemindersScheduled',
      { names: 'أحمد، سارة', count: 2 },
      T(9),
    );
    await recordBackgroundEvent(
      'notificationPermissionMissing',
      {},
      T(10),
    );

    const events = await listNotificationEvents();
    expect(events).toHaveLength(2);
    // الأحدث أولاً: حدث الإذن (كُتب الثانية) قبل حدث التذكير.
    expect(events[0].type).toBe('notificationPermissionMissing');
    expect(events[1].type).toBe('debtRemindersScheduled');
    expect(events[1].data).toEqual({ names: 'أحمد، سارة', count: 2 });
    // كلاهما غير مقروء قبل فتح الدرج.
    expect(events.map((e) => e.unread)).toEqual([true, true]);
    expect(await countUnreadEvents()).toBe(2);
  });

  it('تصفير السجل بالفتح: يعلم الكل مقروءاً بعملية واحدة، والمرة الثانية بلا كتابة', async () => {
    await recordBackgroundEvent('debtRemindersScheduled', { count: 1 }, T(9));
    await recordBackgroundEvent('notificationPermissionMissing', {}, T(9, 30));

    expect(await markAllEventsRead(T(11))).toBe(2);
    expect(await countUnreadEvents()).toBe(0);

    const events = await listNotificationEvents();
    expect(events.every((e) => e.unread === false)).toBe(true);
    expect(events.every((e) => e.readAt === T(11))).toBe(true);

    // لا غير مقروء → صفر معلَّم وبلا كتابة (القيمة المرجعة صفر).
    expect(await markAllEventsRead(T(12))).toBe(0);
    expect((await listNotificationEvents())[0].readAt).toBe(T(11));
  });

  it('يحتفظ بأحدث 100 حدث ويحذف الأقدم عند الكتابة (د4)', async () => {
    const batch: Array<Omit<StoredNotificationEvent, 'seq'>> = [];
    for (let i = 0; i < 100; i += 1) {
      batch.push({
        type: 'debtRemindersScheduled',
        data: { count: i },
        at: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T09:00:00`,
      });
    }
    await seedNotificationEventsForTests(batch);
    expect(await countUnreadEvents()).toBe(100);

    // الحدث 101 يدفع الأقدم خارج السجل.
    await recordBackgroundEvent('notificationPermissionMissing', {}, T(9));
    const events = await listNotificationEvents();
    expect(events).toHaveLength(100);
    expect(events[0].type).toBe('notificationPermissionMissing');
    // أقدم حدث بقي هو الثاني من الدفعة (count = 1).
    expect(events[events.length - 1].data).toEqual({ count: 1 });
  });

  it('يدمج أحداث النوع الواحد في اليوم نفسه ويحفظ الأحدث (د6)', async () => {
    await recordBackgroundEvent(
      'debtRemindersScheduled',
      { names: 'أحمد', count: 1 },
      T(9),
    );
    await recordBackgroundEvent(
      'debtRemindersScheduled',
      { names: 'أحمد، سارة', count: 2 },
      T(15),
    );

    const events = await listNotificationEvents();
    expect(events).toHaveLength(1);
    expect(events[0].data).toEqual({ names: 'أحمد، سارة', count: 2 });
    expect(events[0].at).toBe(T(15));
  });

  it('الدمج اليومي يرث حالة «مقروء» — لا إزعاج متكرر في اليوم نفسه', async () => {
    await recordBackgroundEvent(
      'notificationPermissionMissing',
      {},
      '2026-12-20T09:00:00',
    );
    await markAllEventsRead('2026-12-20T10:00:00');
    expect(await countUnreadEvents()).toBe(0);

    // إقلاع جديد في اليوم نفسه يعيد التسجيل (الخدمة تفحص الإذن قبل
    // ترخيص اليوم) — لكن الحدث يرث «مقروء» فلا يعلو الرقم ثانية.
    await recordBackgroundEvent(
      'notificationPermissionMissing',
      {},
      '2026-12-20T11:00:00',
    );
    expect(await countUnreadEvents()).toBe(0);

    // والغد حدث جديد حقه كامل (غير مقروء).
    await recordBackgroundEvent(
      'notificationPermissionMissing',
      {},
      '2026-12-21T09:00:00',
    );
    expect(await countUnreadEvents()).toBe(1);
  });

  it('يحفظ حدثين من نوعين مختلفين في اليوم نفسه بلا دمج', async () => {
    await recordBackgroundEvent('debtRemindersScheduled', { count: 1 }, T(9));
    await recordBackgroundEvent('notificationPermissionMissing', {}, T(9, 5));
    expect(await countUnreadEvents()).toBe(2);
  });

  it('يقاوم الملف التالف: سجل فارغ بدل تعطيل الدرج', async () => {
    await db.table('settings').put({
      key: 'notifications_log_v1',
      value: '{{{ليس JSON}}}',
    });
    expect(await listNotificationEvents()).toEqual([]);
    expect(await countUnreadEvents()).toBe(0);
    // والكتابة بعده تعيد السجل سليماً.
    await recordBackgroundEvent('debtRemindersScheduled', { count: 1 }, T(9));
    expect(await countUnreadEvents()).toBe(1);
  });

  it('يصعد مع النسخة الاحتياطية تلقائياً: مفتاح في جدول الإعدادات (د5)', async () => {
    await recordBackgroundEvent('debtRemindersScheduled', { count: 1 }, T(9));
    const row = await db.table('settings').get('notifications_log_v1');
    expect(row).toBeDefined();
    const parsed = JSON.parse(row!.value as string) as Array<{ type: string }>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0].type).toBe('debtRemindersScheduled');
  });
});
