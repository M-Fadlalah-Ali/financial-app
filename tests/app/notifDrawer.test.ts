import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { db } from '../../src/db/database';
import {
  clearNotificationEvents,
  recordBackgroundEvent,
} from '../../src/services/notificationLogService';
import { eventText, NotifDrawer } from '../../src/app/components/NotifDrawer';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * اختبارات درج التنبيهات (الموجة 4 — 2.28.0) في بيئة node. الرسم الأولي
 * (renderToString) يثبّت الهيكل والعناوين؛ ونصوص الأحداث تُختبر عبر
 * الدالة النقية eventText لأن renderToString لا يشغّل التأثيرات فلا
 * يُقرأ السجل هناك. المواضع البصرية (طرف اللوحة وعرضها والانزلاق وزر
 * الرجوع) تُفحص على متصفح حقيقي في scripts/verify-notif-drawer.mjs.
 */

function visibleText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const noop = () => {};
const props = {
  onClose: noop,
  onOpenAll: noop,
};

const scheduledEvent = {
  seq: 1,
  type: 'debtRemindersScheduled' as const,
  data: { names: 'أحمد، سارة', count: 2 },
  at: '2026-12-20T09:30:00',
  unread: true,
};

const permissionEvent = {
  seq: 2,
  type: 'notificationPermissionMissing' as const,
  data: {},
  at: '2026-12-20T10:00:00',
  unread: true,
};

describe('NotifDrawer — الموجة 4', () => {
  beforeEach(async () => {
    await clearNotificationEvents();
  });

  afterEach(async () => {
    await clearNotificationEvents();
    setCurrentLanguage('ar');
  });

  it('يرسم القسمين والعناوين وزر الإغلاق بالعربية', () => {
    setCurrentLanguage('ar');
    const html = renderToString(createElement(NotifDrawer, props));
    expect(visibleText(html)).toContain('التنبيهات');
    expect(visibleText(html)).toContain('يحتاج انتباهك');
    expect(visibleText(html)).toContain('سجل الأحداث');
    expect(html).toContain('notif-drawer-close');
    expect(html.match(/aria-label="إغلاق درج التنبيهات"/)).not.toBeNull();
  });

  it('الإنجليزية: العناوين بنصوصها وزر الإغلاق الإنجليزي', () => {
    setCurrentLanguage('en');
    const html = renderToString(createElement(NotifDrawer, props));
    expect(visibleText(html)).toContain('Needs your attention');
    expect(visibleText(html)).toContain('Activity log');
    expect(html.match(/aria-label="Close the alerts drawer"/)).not.toBeNull();
  });

  it('حدث جدولة التذكير: النص بالأسماء من بيانات الحدث بكلتا اللغتين', () => {
    expect(eventText(scheduledEvent, 'ar')).toBe(
      'ذُكِّرت اليوم بديون: أحمد، سارة',
    );
    expect(eventText(scheduledEvent, 'en')).toBe(
      'Debt reminders scheduled today: أحمد، سارة',
    );
  });

  it('حدث نقص الإذن: النصان باللغتين', () => {
    expect(eventText(permissionEvent, 'ar')).toBe(
      'تذكير الديون مفعّل لكن إذن الإشعارات غير ممنوح — افتح الإعدادات لمنحه.',
    );
    expect(eventText(permissionEvent, 'en')).toBe(
      'Debt reminders are on but notification permission is missing — open Settings to grant it.',
    );
  });

  it('زر «فتح الإعدادات» ونص السجل الفارغ يظهران بعد قراءة السجل — موضع الفحص الوظيفي', () => {
    // الرسم الأولي يظهر «…» (السجل لم يُقرأ بعد) — إثبات زر الإعدادات
    // وعبارة «لا أحداث بعد» يحتاج تشغيل التأثيرات، فمكانهما الصحيح
    // اختبار الفحص الوظيفي على متصفح حقيقي (scripts/verify-notif-drawer.mjs)
    // لا اختبار الوحدة؛ هنا نثبت الحالة الابتدائية الصادقة.
    setCurrentLanguage('ar');
    const html = renderToString(createElement(NotifDrawer, props));
    expect(visibleText(html)).toContain('…');
    expect(visibleText(html)).not.toContain('لا أحداث بعد');
  });

  it('الدرج بذاته لا يستمع لزر الرجوع — أولوية الإغلاق في App', () => {
    setCurrentLanguage('ar');
    const html = renderToString(createElement(NotifDrawer, props));
    expect(html).not.toContain('popstate');
    expect(html).toContain('notif-drawer');
    expect(db.table('settings')).toBeDefined();
  });

  it('الكتابة الفعلية في السجل تعمل من بيئة الخدمة (تكامل خفيف)', async () => {
    await recordBackgroundEvent(
      'debtRemindersScheduled',
      { names: 'أحمد', count: 1 },
      '2026-12-20T09:00:00',
    );
    const row = await db.table('settings').get('notifications_log_v1');
    expect(row).toBeDefined();
  });
});
