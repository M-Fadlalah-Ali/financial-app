import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  listNotifications,
  type NotificationsBundle,
} from '../../services/notificationsService';
import {
  listNotificationEvents,
  markAllEventsRead,
  type NotificationEventView,
} from '../../services/notificationLogService';
import { todayISO, formatDateDisplay } from '../utils/date';
import { getCurrentLanguage, t, tParams } from '../i18n';
import '../styles/notif-drawer.css';

interface Props {
  onClose: () => void;
  onOpenAll: () => void;
  onOpenRecurring?: () => void;
  onOpenDebt?: (debtId: number) => void;
  onOpenPlan?: (planId: number) => void;
  onOpenSettings?: () => void;
}

/** ثلاثة صفوف كحد أقصى من كل نوع مستحق داخل الدرج (د3). */
const PREVIEW_ROWS = 3;

/**
 * تركيب نص حدث واحد من بياناته — دالة نقية مفصولة عن الرسم فتُختبر
 * في بيئة node مباشرة (renderToString لا يشغّل التأثيرات فلا قراءة
 * للسجل هناك). الأسماء والأعداد بيانات الحدث، والنص بلغة العرض.
 */
export function eventText(
  e: NotificationEventView,
  lang: 'ar' | 'en',
): string {
  if (e.type === 'debtRemindersScheduled') {
    return tParams(
      'notifDrawer.event.debtRemindersScheduled',
      { names: String(e.data.names ?? '') },
      lang,
    );
  }
  return t('notifDrawer.event.notificationPermissionMissing', lang);
}

/**
 * درج التنبيهات (الموجة 4 — 2.28.0): لوحة من طرف السطر حيث الجرس تغطي
 * جزءاً من عرض الشاشة وتُبقي شريطاً من الرئيسية ظاهراً (د2). قسمان:
 *
 * — «يحتاج انتباهك»: القراءة الحية نفسها التي تحسب رقم الشارة (قراءة
 *   واحدة — الحزمة تُمرَّر من الرئيسية لا تُعاد)، ثلاثة صفوف من كل نوع
 *   مع عدده الكامل و«عرض الكل» إلى الشاشة الكاملة. زر «تسجيل» يبقى في
 *   الشاشة الكاملة وحده (د3).
 * — «سجل الأحداث»: مذكرات التطبيق عن الخلفية، الأحدث أولاً. فتح الدرج
 *   يعلّم غير المقروء مقروءاً بعملية واحدة (د4) فيُصفَّر في الشارة.
 *
 * الإغلاق ثلاث طرق: زر «×»، والضغط خارج الدرج (المشغّل من الرئيسية)،
 * وزر الرجوع في أندرويد (من App: يغلق الدرج أولاً ولا يخرج من التطبيق).
 * النصوص مركَّبة وقت العرض بلغة العرض — الأسماء والأعداد بيانات الحدث.
 */
export function NotifDrawer({
  onClose,
  onOpenAll,
  onOpenRecurring,
  onOpenDebt,
  onOpenPlan,
  onOpenSettings,
}: Props) {
  // النصوص من لغة العرض مباشرة (getCurrentLanguage لا useT) كالشريطين:
  // شجرة التطبيق تُعاد تركيبها بتغيّر اللغة (key في App) فيُرسم الدرج
  // بلغتها الجديدة، ويبقى قابلاً للاختبار بكلتا اللغتين في بيئة node
  // حيث لا استعلام حي. نقرأها عند الرسم لا في حالة، فتُعاد قراءتها مع
  // كل تركيب جديد.
  const lang = getCurrentLanguage();
  const tr = (key: string) => t(key, lang);
  const trParams = (
    key: string,
    params: Record<string, string | number>,
  ) => tParams(key, params, lang);
  const [events, setEvents] = useState<NotificationEventView[] | null>(null);

  const bundle = useLiveQuery<NotificationsBundle | undefined>(
    () => listNotifications(todayISO()),
    [],
  );

  // القراءة الحية للسجل مرة عند الفتح، ثم التصفير (د4). لا نعيد القراءة
  // بعدها داخل الدرج: التصفير هو أثر الفتح، والحدث الجديد يُرى في الفتح
  // القادم — أبسط وأصدق من عدّاد يتقلص أمام عين المستخدم.
  useEffect(() => {
    let alive = true;
    void listNotificationEvents().then((rows) => {
      if (!alive) return;
      setEvents(rows);
      void markAllEventsRead(new Date().toISOString()).then(() => {
        if (alive) setEvents((prev) =>
          prev === null ? prev : prev.map((e) => ({ ...e, unread: false })),
        );
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  const renderEvent = (e: NotificationEventView) => {
    // النص مركّب بالدالة النقية نفسها التي تُختبر في node.
    const text = eventText(e, lang);
    const day = e.at.slice(0, 10);
    const time = e.at.slice(11, 16);
    return (
      <div key={e.seq} className={`notif-log-row${e.unread ? ' unread' : ''}`}>
        <div className="notif-log-text">
          {text}
          {e.type === 'notificationPermissionMissing' && onOpenSettings && (
            <button
              type="button"
              className="notif-log-link"
              onClick={onOpenSettings}
            >
              {tr('notifDrawer.openSettings')}
            </button>
          )}
        </div>
        <div className="notif-log-time">
          {formatDateDisplay(day)} · {time}
        </div>
      </div>
    );
  };

  const section = <T,>(
    key: string,
    rows: T[] | undefined,
    render: (row: T) => React.ReactNode,
    onOpen?: () => void,
    openLabel?: string,
  ) => {
    if (rows === undefined || rows.length === 0) return null;
    return (
      <div className="notif-preview" key={key}>
        <div className="notif-preview-head">
          <span className="notif-preview-title">
            {tr(`notifications.section.${key}`)}
            <span className="notif-count">{toDigitsLocal(rows.length, lang)}</span>
          </span>
          {onOpen !== undefined && openLabel !== undefined && (
            <button type="button" className="notif-link" onClick={onOpen}>
              {openLabel}
            </button>
          )}
        </div>
        {rows.slice(0, PREVIEW_ROWS).map((row, i) => (
          <div
            key={i}
            className="notif-preview-row"
            onClick={() => {
              if (key === 'debts' && onOpenDebt && 'debt' in (row as object)) {
                onOpenDebt((row as { debt: { id: number } }).debt.id);
              } else if (key === 'plans' && onOpenPlan && 'payment' in (row as object)) {
                onOpenPlan((row as { payment: { planId: number } }).payment.planId);
              }
            }}
          >
            {render(row)}
          </div>
        ))}
        {rows.length > PREVIEW_ROWS && (
          <button type="button" className="notif-link" onClick={onOpenAll}>
            {tr('notifDrawer.viewAll')}
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className="notif-drawer"
      role="dialog"
      aria-modal="false"
      aria-label={tr('notifDrawer.title')}
    >
      <div className="notif-drawer-head">
        <span className="notif-drawer-title">{tr('notifDrawer.title')}</span>
        <button
          type="button"
          className="notif-drawer-close"
          onClick={onClose}
          aria-label={tr('notifDrawer.close')}
        >
          ×
        </button>
      </div>

      <div className="notif-drawer-body">
        <div className="notif-now-head">{tr('notifDrawer.now')}</div>
        {bundle === undefined && (
          <div className="notif-preview-empty">…</div>
        )}
        {bundle !== undefined &&
          bundle.dueRecurring.length === 0 &&
          bundle.overdueDebts.length === 0 &&
          bundle.duePlanPayments.length === 0 && (
            <div className="notif-preview-empty">
              {tr('notifications.empty')}
            </div>
          )}
        {section(
          'recurring',
          bundle?.dueRecurring,
          (row) => (
            <>
              <div className="notif-preview-name">{row.rule.name}</div>
              <div className="notif-preview-sub">
                {trParams('notifications.dueOn', {
                  d: formatDateDisplay(row.rule.nextDate),
                })}
              </div>
            </>
          ),
          onOpenRecurring,
          tr('notifications.manageRules'),
        )}
        {section('debts', bundle?.overdueDebts, (row) => (
          <>
            <div className="notif-preview-name">{row.personName}</div>
            <div className="notif-preview-sub">
              {trParams('notifications.overdueBy', {
                n: String(row.overdueDays),
              })}
            </div>
          </>
        ))}
        {section('plans', bundle?.duePlanPayments, (row) => (
          <>
            <div className="notif-preview-name">{row.planName}</div>
            <div className="notif-preview-sub">
              {trParams('notifications.paymentDue', {
                d: formatDateDisplay(row.payment.expectedDate),
              })}
            </div>
          </>
        ))}

        <div className="notif-log-head">
          {tr('notifDrawer.logTitle')}
        </div>
        {events !== null && events.length === 0 && (
          <div className="notif-preview-empty">{tr('notifDrawer.logEmpty')}</div>
        )}
        {events !== null && events.map(renderEvent)}
      </div>
    </div>
  );
}

/** أرقام العرض داخل الدرج تتبع لغة العرض ككل التطبيق. */
function toDigitsLocal(n: number, lang: 'ar' | 'en'): string {
  const raw = String(n);
  if (lang !== 'ar') return raw;
  return raw.replace(/[0-9]/g, (d) =>
    ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'][Number(d)],
  );
}
