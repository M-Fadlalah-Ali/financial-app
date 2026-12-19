import { describe, expect, it, vi } from 'vitest';

import {
  acceptUpdate,
  isOfflineReady,
  isUpdatePending,
  notifyOfflineReady,
  notifyUpdateAvailable,
  resetUpdateSignalForTests,
  subscribeToUpdate,
} from '../../src/app/updateSignal';

/**
 * اختبار إشارة التحديث (R3 — جولة إصلاح QC 2.23.0).
 *
 * العقد: مصدر إشارة خارج React قابل للاشتراك — main.tsx يبلّغه عند توفر
 * نسخة جديدة، واللافتة تعرض زر التطبيق. يُختبر في node بلا DOM لأن
 * المنطق كله هنا والرسم طبقة عرض صرفة.
 */

describe('updateSignal — R3 (2.23.0)', () => {
  it('البداية: لا تحديث معلّق ولا جاهزية دون اتصال', () => {
    resetUpdateSignalForTests();
    expect(isUpdatePending()).toBe(false);
    expect(isOfflineReady()).toBe(false);
  });

  it('notifyUpdateAvailable يرفع الإشارة ويبلّغ المشتركين', () => {
    resetUpdateSignalForTests();
    const listener = vi.fn();
    const unsubscribe = subscribeToUpdate(listener);

    notifyUpdateAvailable(() => {});

    expect(isUpdatePending()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it('إلغاء الاشتراك يوقف التبليغ', () => {
    resetUpdateSignalForTests();
    const listener = vi.fn();
    const unsubscribe = subscribeToUpdate(listener);
    unsubscribe();

    notifyOfflineReady();

    expect(listener).not.toHaveBeenCalled();
  });

  it('acceptUpdate يستدعي مسار التحديث المسجَّل مرة واحدة', () => {
    resetUpdateSignalForTests();
    const reload = vi.fn();
    notifyUpdateAvailable(reload);

    acceptUpdate();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('acceptUpdate قبل أي تسجيل لا يفعل شيئاً (حماية العدّاد الصفري)', () => {
    resetUpdateSignalForTests();
    expect(() => acceptUpdate()).not.toThrow();
  });
});
