import { db } from '../db/database';

/* ---------- سجل أحداث الخلفية — مواصفة الموجة 4 المدمجة §3.4–§3.5 ---------- */

/**
 * سجل مذكرات التطبيق عن نفسه: ما فعله في الخلفية فقط، لا ما يفعله
 * المستخدم بيده (قرار د6). يُحفظ في مفتاح واحد بجدول الإعدادات
 * (قرار د5) فيصعد مع النسخة الاحتياطية تلقائياً ولا يغيّر رقم قاعدة
 * البيانات ولا صيغة الملف. النصوص تُخزن مفاتيح قاموس بنصين، والأسماء
 * والأعداد بيانات حدث تُركَّب وقت العرض بلغة العرض.
 */

const LOG_KEY = 'notifications_log_v1';
const MAX_EVENTS = 100;

/** أنواع الأحداث — مصدرها نقاط الخلفية وحدها (د6). */
export type BackgroundEventType =
  | 'debtRemindersScheduled'
  | 'notificationPermissionMissing';

/** شكل الحدث المخزَّن: كل ما يلزم لتركيب نصه وقت العرض. */
export interface StoredNotificationEvent {
  /** متسلسل صاعد داخل السجل — الأحدث أعلى رقماً. */
  seq: number;
  type: BackgroundEventType;
  /** بيانات الحدث: أسماء وأعداد. الأسماء بيانات مستخدم فلا تُترجم. */
  data: Record<string, string | number>;
  /** وقت الكتابة بصيغة ISO الكاملة (يُعرض بتاريخ اليوم ووقته). */
  at: string;
  /** وقت القراءة إن قُرئ — غائب ما دام غير مقروء. */
  readAt?: string;
}

/** الحدث كما يُعرض: النوع والبيانات والوقتان وعلم المقروءية. */
export interface NotificationEventView {
  seq: number;
  type: BackgroundEventType;
  data: Record<string, string | number>;
  at: string;
  readAt?: string;
  unread: boolean;
}

async function readLog(): Promise<StoredNotificationEvent[]> {
  const row = await db.table('settings').get(LOG_KEY);
  const raw = row === undefined ? undefined : (row.value as string);
  if (raw === undefined || raw === '') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const events: StoredNotificationEvent[] = [];
    for (const item of parsed) {
      if (item === null || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      if (typeof e.seq !== 'number' || typeof e.type !== 'string') continue;
      if (typeof e.at !== 'string') continue;
      events.push({
        seq: e.seq,
        type: e.type as BackgroundEventType,
        data:
          e.data !== null && typeof e.data === 'object' && !Array.isArray(e.data)
            ? (e.data as Record<string, string | number>)
            : {},
        at: e.at,
        readAt: typeof e.readAt === 'string' ? e.readAt : undefined,
      });
    }
    return events;
  } catch {
    // ملف تالف (تداخل كتابة نادر) — سجل فارغ أفضل من تعطيل الدرج.
    return [];
  }
}

async function writeLog(events: StoredNotificationEvent[]): Promise<void> {
  await db.table('settings').put({ key: LOG_KEY, value: JSON.stringify(events) });
}

/** قراءة السجل للعرض: الأحدث أولاً، مع علم المقروءية محسوباً. */
export async function listNotificationEvents(): Promise<
  NotificationEventView[]
> {
  const events = await readLog();
  return events
    .slice()
    .sort((a, b) => b.seq - a.seq)
    .map((e) => ({ ...e, unread: e.readAt === undefined }));
}

/** عدد الأحداث غير المقروءة — حصة السجل من رقم الشارة (د1). */
export async function countUnreadEvents(): Promise<number> {
  const events = await readLog();
  let n = 0;
  for (const e of events) if (e.readAt === undefined) n += 1;
  return n;
}

/**
 * كتابة حدث خلفي واحد. لا تُستدعى إلا من نقاط الخلفية (حارس الاختبار
 * يمنع غيرها)؛ الأحداث المتتالية في اليوم نفسه تُدمج بقاعدة لكل نوع:
 * الحدث الجديد يستبدل القديم من نوعه إن كانا من يوم واحد (خشية تكرار
 * «ذُكِّرت بديون…» كل فتح)، ويحتفظ بآخر متسلسل وبحالة «مقروء» القديمة
 * — فمن قرأ حدث اليوم لا يراه غير مقروء ثانيةً في اليوم نفسه، والغد
 * حدث جديد حقه كامل.
 */
export async function recordBackgroundEvent(
  type: BackgroundEventType,
  data: Record<string, string | number>,
  nowISO: string,
): Promise<void> {
  const events = await readLog();
  const day = nowISO.slice(0, 10);
  const lastSeq = events.length > 0 ? events[events.length - 1].seq : 0;
  const kept: StoredNotificationEvent[] = [];
  let inheritedReadAt: string | undefined;
  for (const e of events) {
    if (e.type === type && e.at.slice(0, 10) === day) {
      // الدمج اليومي يرث حالة القراءة من الحدث المستبدَل.
      inheritedReadAt = e.readAt;
      continue;
    }
    kept.push(e);
  }
  kept.push({ seq: lastSeq + 1, type, data, at: nowISO, readAt: inheritedReadAt });
  const trimmed =
    kept.length > MAX_EVENTS ? kept.slice(kept.length - MAX_EVENTS) : kept;
  await writeLog(trimmed);
}

/**
 * تعليم كل الأحداث غير المقروءة مقروءة — «تصفير السجل» عند فتح الدرج
 * (د4). إن لم يكن غير مقروء فلا تكتب شيئاً. تُرجع عدد ما عُلِّم.
 */
export async function markAllEventsRead(nowISO: string): Promise<number> {
  const events = await readLog();
  let marked = 0;
  for (const e of events) {
    if (e.readAt === undefined) {
      e.readAt = nowISO;
      marked += 1;
    }
  }
  if (marked > 0) await writeLog(events);
  return marked;
}

/** للااختبار والفحص الوظيفي: محو السجل كله. */
export async function clearNotificationEvents(): Promise<void> {
  await writeLog([]);
}

/** للفحص الوظيفي: بذر أحداث بأرقام متسلسلة محكومة. */
export async function seedNotificationEventsForTests(
  events: Array<Omit<StoredNotificationEvent, 'seq'>>,
): Promise<void> {
  const stored: StoredNotificationEvent[] = events.map((e, i) => ({
    ...e,
    seq: i + 1,
  }));
  await writeLog(stored);
}
