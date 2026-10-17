import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef } from 'react';

/**
 * زر الرجوع في أندرويد.
 *
 * التطبيق صفحة واحدة تُدار حالتها داخل App ولا تستعمل history المتصفح،
 * وزر الرجوع الافتراضي في Capacitor يُغلق التطبيق فوراً. لذلك نُدير هنا
 * مكدّساً صغيراً من المعالِجات:
 *
 *  - النوافذ (Modal) تُسجّل معالِجاً ما دامت مفتوحة، فيُغلقها زر الرجوع أولاً
 *    (آخر نافذة فُتحت تُغلق أولاً).
 *  - إن لم تكن هناك نافذة مفتوحة، يُنفَّذ المعالِج الاحتياطي الذي يضبطه App
 *    (الانتقال إلى الشاشة الأب، ثم الخروج بضغطتين).
 *  - في المتصفح لا يُسجَّل أي مستمع، فيبقى السلوك كما هو.
 */

type Handler = () => void;

const handlers: Handler[] = [];
let fallback: Handler | null = null;
let installed = false;

function ensureListener(): void {
  if (installed || !Capacitor.isNativePlatform()) return;
  installed = true;
  void NativeApp.addListener('backButton', () => {
    const top = handlers[handlers.length - 1];
    if (top) {
      top();
      return;
    }
    fallback?.();
  });
}

/** يُسجّل معالِجاً مؤقتاً (نافذة مفتوحة مثلاً). القيمة المُعادة تُلغي التسجيل. */
export function pushBackHandler(handler: Handler): () => void {
  ensureListener();
  handlers.push(handler);
  return () => {
    const index = handlers.indexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
  };
}

/** هوك للنوافذ: يُسجّل الإغلاق ما دامت النافذة مفتوحة. */
export function useBackHandler(handler: Handler, active = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!active) return undefined;
    return pushBackHandler(() => handlerRef.current());
  }, [active]);
}

/** هوك للشاشات: معالِج احتياطي يُنفَّذ إن لم يكن في المكدّس شيء. */
export function useBackFallback(handler: Handler): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    ensureListener();
    const previous = fallback;
    fallback = () => handlerRef.current();
    return () => {
      fallback = previous;
    };
  }, []);
}

/** يُغلق التطبيق (أندرويد فقط). */
export async function exitApp(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeApp.exitApp();
  } catch {
    // لا شيء: قد يكون المنفّذ غير متاح في بيئة الاختبار.
  }
}
