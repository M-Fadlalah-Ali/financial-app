import { db } from '../db/database';
import { ValidationError } from '../db/errors';
import type { Currency, Debt, Person } from '../db/types';
import { roundStoredToDisplay } from '../domain/mathService';
import {
  getDebtReminderDays,
  getLanguage,
  isDebtRemindersEnabled,
} from './settingsService';
import { daysBetweenISO } from './notificationsService';
import { recordBackgroundEvent } from './notificationLogService';
import type { ReminderChannel, ReminderItem } from './reminderChannel';
import { t } from '../app/i18n';

/* ---------- أيام تأخر الدين (الجولة 3 — 2.33.0) ---------- */

/**
 * أيام تأخر الدين لعرضه في قائمة الديون: 0 = غير متأخر.
 * نفس شرط التنبيهات (نشط، غير مؤرشف، متبقٍّ موجب، استحقاق بلغ اليوم)،
 * فلا تتباين القائمة عن الجرس فيمن يعدّ متأخراً.
 */
export function debtOverdueDays(
  debt: Pick<
    Debt,
    'isArchived' | 'status' | 'remainingAmount' | 'dueDate'
  >,
  today: string,
): number {
  if (
    debt.isArchived ||
    debt.status !== 'active' ||
    debt.remainingAmount <= 0 ||
    debt.dueDate === undefined
  ) {
    return 0;
  }
  const days = daysBetweenISO(debt.dueDate, today);
  return days > 0 ? days : 0;
}

/* ---------- محرّك تذكير الديون — مواصفة 2.21.0 §9.2 ---------- */

/** مساعدات قراءة/كتابة الإعدادات — بنمط appLockService (كل خدمة primitives خاصة). */
async function readRaw(key: string): Promise<string | undefined> {
  const row = await db.table('settings').get(key);
  return row === undefined ? undefined : (row.value as string);
}

async function writeRaw(key: string, value: string): Promise<void> {
  await db.table('settings').put({ key, value });
}

/** مفاتيح دولة التذكير في جدول الإعدادات (تصعد مع النسخة الاحتياطية تلقائياً). */
const SENT_MAP_KEY = 'debt_reminder_sent_v1';
const LAST_RUN_KEY = 'debt_reminders_last_run';

/** معرّفات الإشعارات تبدأ من هنا لتثبت لكل دين (دين → معرف واحد ثابت). */
const NOTIFICATION_ID_BASE = 10_000;

export interface DebtReminderRow {
  debt: Debt;
  personName: string;
  currencySymbol: string;
  decimalPlaces: number;
  daysUntil: number;
}

/**
 * الديون المستحقّة للتذكير: نشطة غير مؤرشفة بمتبقٍ وباستحقاق داخل
 * النافذة [اليوم .. اليوم + daysBefore] — «يستحق اليوم» داخل أي
 * نافذة. المتأخرة خارجها عمداً: التأخر مسؤول ركن التنبيهات حصراً
 * فلا إزعاج مزدوج (قرار موثق 00 §3).
 */
export async function computeDebtReminders(
  todayISOValue: string,
  opts: { daysBefore: number },
): Promise<DebtReminderRow[]> {
  const [debts, currencies, people] = (await Promise.all([
    db.table('debts').toArray(),
    db.table('currencies').toArray(),
    db.table('people').toArray(),
  ])) as [Debt[], Currency[], Person[]];

  const personById = new Map<number, Person>();
  for (const pr of people) personById.set(pr.id, pr);
  const currencyById = new Map<number, Currency>();
  for (const c of currencies) currencyById.set(c.id, c);

  const rows: DebtReminderRow[] = [];
  for (const debt of debts) {
    if (debt.isArchived || debt.status !== 'active') continue;
    if (debt.remainingAmount <= 0 || debt.dueDate === undefined) continue;
    const diff = daysBetweenISO(todayISOValue, debt.dueDate);
    if (diff < 0 || diff > opts.daysBefore) continue;
    const cur = currencyById.get(debt.currencyId);
    rows.push({
      debt,
      personName: personById.get(debt.personId)?.name ?? '—',
      currencySymbol: cur?.symbol ?? '',
      decimalPlaces: cur?.decimalPlaces ?? 2,
      daysUntil: diff,
    });
  }
  return rows.sort((a, b) => a.daysUntil - b.daysUntil);
}

async function readSettingsJSON(key: string): Promise<Record<string, string>> {
  const raw = await readRaw(key);
  if (raw === undefined || raw === '') return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

/** خريطة «أُذكِر»: معرف الدين → تاريخ الاستحقاق عند آخر تذكير له. */
export async function getSentMap(): Promise<Record<string, string>> {
  return readSettingsJSON(SENT_MAP_KEY);
}

async function setSentMap(map: Record<string, string>): Promise<void> {
  await writeRaw(SENT_MAP_KEY, JSON.stringify(map));
}

/** يسجل تذكير دين واحد بتاريخ استحقاقه حينذاك. */
export async function markReminded(
  debtId: number,
  dueDateISO: string,
): Promise<void> {
  const map = await getSentMap();
  map[String(debtId)] = dueDateISO;
  await setSentMap(map);
}

async function getLastRunISO(): Promise<string | undefined> {
  const raw = await readRaw(LAST_RUN_KEY);
  return raw === undefined || raw === '' ? undefined : raw;
}

/**
 * أرقام النص تتبع لغة النص نفسها لا حالة واجهة عابرة — الإشعار يُبنى
 * الآن وقد يُعرض بعد أيام في حالة لغة أخرى، فالمنسق هنا مستقل بهدف
 * سياسة formatAmount نفسها (فواصل لاتينية، وأرقام عربية-هندية بالعربية).
 */
const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function digitsForLang(raw: string, lang: 'ar' | 'en'): string {
  return lang === 'ar'
    ? raw.replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)])
    : raw;
}

function formatAmountForLang(
  stored: number,
  decimalPlaces: number,
  lang: 'ar' | 'en',
): string {
  const display = roundStoredToDisplay(stored, decimalPlaces);
  const fixed = display.toFixed(decimalPlaces);
  const [intPart, decPart] = fixed.split('.');
  const withSeparators = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return digitsForLang(
    decPart !== undefined ? `${withSeparators}.${decPart}` : withSeparators,
    lang,
  );
}

/** نص العنوان والجسم بكلتا اللغتين — اسم الشخص بيانات مستخدم لا تُترجَم. */
export function composeReminderText(
  row: DebtReminderRow,
  lang: 'ar' | 'en',
): ReminderItem {
  const amount = formatAmountForLang(
    row.debt.remainingAmount,
    row.decimalPlaces,
    lang,
  );
  const duePhrase =
    row.daysUntil === 0
      ? t('debtReminder.dueToday', lang)
      : t('debtReminder.dueIn', lang).replace(
          '{n}',
          digitsForLang(String(row.daysUntil), lang),
        );
  return {
    id: NOTIFICATION_ID_BASE + row.debt.id,
    title: t('debtReminder.title', lang),
    body: `${row.personName} — ${amount} ${row.currencySymbol} · ${duePhrase}`,
  };
}

export interface ReminderRunResult {
  scheduled: number;
  skippedBySentMap: number;
  blocked?: 'disabled' | 'permission' | 'alreadyRun';
}

/**
 * الفحص اليومي النهاضي المُحقَن: موقوف أو بلا إذن → قف بأمانة؛
 * شُغِّل اليوم سابقاً → قف (عديم الازدواج)؛ وإلا احسب، استبعد
 * المذكَّرَين بتاريخ استحقاقه نفسه، جدول عبر القناة، وسجل المذكَّرين
 * واليوم — الإخفاق الأخير قفلة إما-كلا في سباق الفتح المتكرر.
 *
 * الموجة 4 §3.5: النتيجة تكتب حدثاً في سجل الخلفية — حدث جدولة عند
 * التذكير الفعلي، وحدث نقص الإذن عند التوقف بسببه (مرة واحدة يومياً
 * بقاعدة الدمج) — ولا يُكتب شيء في بقية الحالات.
 */
export async function runDailyCheck(
  channel: ReminderChannel,
  todayISOValue: string,
): Promise<ReminderRunResult> {
  const zero = { scheduled: 0, skippedBySentMap: 0 };
  if (!(await isDebtRemindersEnabled())) {
    return { ...zero, blocked: 'disabled' };
  }
  if ((await channel.checkPermission()) !== 'granted') {
    const nowFull = new Date().toISOString();
    await recordBackgroundEvent('notificationPermissionMissing', {}, nowFull);
    return { ...zero, blocked: 'permission' };
  }
  if ((await getLastRunISO()) === todayISOValue) {
    return { ...zero, blocked: 'alreadyRun' };
  }

  const days = await getDebtReminderDays();
  const rows = await computeDebtReminders(todayISOValue, {
    daysBefore: days,
  });
  const sent = await getSentMap();
  const due = rows.filter(
    (r) => sent[String(r.debt.id)] !== r.debt.dueDate,
  );

  const lang = await getLanguage();
  const items = due.map((r) => composeReminderText(r, lang));
  await channel.schedule(items);

  const map = { ...sent };
  for (const r of due) map[String(r.debt.id)] = r.debt.dueDate as string;
  await setSentMap(map);
  await writeRaw(LAST_RUN_KEY, todayISOValue);

  if (items.length > 0) {
    // ثلاثة أسماء ثم «وأخرى» — سطر واحد للحدث لا قائمة كاملة.
    const names = due
      .slice(0, 3)
      .map((r) => r.personName)
      .join('، ');
    const suffix = due.length > 3 ? ` (+${due.length - 3})` : '';
    const nowFull = new Date().toISOString();
    await recordBackgroundEvent(
      'debtRemindersScheduled',
      { names: names + suffix, count: due.length },
      nowFull,
    );
  }

  return {
    scheduled: items.length,
    skippedBySentMap: rows.length - due.length,
  };
}

/**
 * نقطة الإطلاق الموحدة (App): تبني القناة المناسبة للبيئة بنفسها
 * وتشغل الفحص اليومي — كل أخطائها تُلتقط صامتة وموثقة فلا يسقط
 * إقلاع التطبيق إن غابت القناة.
 */
export async function bootstrapDebtReminders(todayISOValue: string): Promise<void> {
  try {
    const { createEnvironmentChannel } = await import('./reminderChannel');
    const channel = await createEnvironmentChannel();
    await runDailyCheck(channel, todayISOValue);
  } catch {
    // بلا قناة أو بلا إذن — الركن يبقى ورشة المراجعة، والحياة تكمل.
  }
}

/** إسقاط تذكيرات ديون محذوفة/مسوّاة من خريطة «أُذكِر» — نظافة دورية بلا سلوك مرئي. */
export async function pruneSentMap(): Promise<void> {
  const [map, debts] = await Promise.all([
    getSentMap(),
    db.table('debts').toArray() as Promise<Debt[]>,
  ]);
  const alive = new Set(debts.map((d) => String(d.id)));
  const next: Record<string, string> = {};
  for (const [id, due] of Object.entries(map)) {
    if (alive.has(id)) next[id] = due;
  }
  await setSentMap(next);
}

/** حارس الاستيراد: ValidationError مستخدمة في رسائل هذا الملف المستقبلية. */
void ValidationError;
