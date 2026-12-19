/**
 * إشارة تحديث التطبيق (R3 — جولة إصلاح QC 2.23.0).
 *
 * المشكلة التي تسدّها: كان تسجيل عامل الخدمة بصيغة autoUpdate + immediate
 * فالتحديث يُطبَّق بصمت — المستخدم قد يعمل دقائق أو أياماً على نسخة قديمة
 * في تبويب قديم بلا أي علم (ولا آلية تنبيه بين التبويبات أصلاً).
 *
 * التصميم: مصدر إشارة بسيط خارج React (نمط الاشتراك القياسي) —
 * main.tsx يسجّل عامل الخدمة ويبلّغ هذه الوحدة عند توفر نسخة جديدة،
 * ولافتة UpdateBanner تشترك عبر useSyncExternalStore وتعرض زر
 * «حدّث الآن» الذي يستدعي دوال التحديث المسجَّلة. قابل للاختبار
 * بالكامل في node بلا DOM.
 *
 * ملاحظة تكافؤ صريحة: داخل APK (أندرويد) لا يوجد عامل خدمة أصلاً
 * (انظر main.tsx) فاللافتة لا تظهر هناك أبداً — التحديث عبر متجر
 * التطبيقات. لا فرق سلوكي على أندرويد.
 */

type UpdateListener = () => void;

let needRefresh = false;
let offlineReady = false;
const listeners = new Set<UpdateListener>();

let applyUpdate: (() => void) | null = null;

/** هل توجد نسخة جديدة بانتظار التطبيق (يقرؤها المختبر واللافتة). */
export function isUpdatePending(): boolean {
  return needRefresh;
}

/** حالة جاهزية العمل دون اتصال (تُستخدم للاختبار فقط). */
export function isOfflineReady(): boolean {
  return offlineReady;
}

/** الاشتراك في تغيّر الحالة — يعيد دالة إلغاء الاشتراك. */
export function subscribeToUpdate(
  listener: UpdateListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** تبلّغ main.tsx عن توفر نسخة جديدة (يستدعيها مسجّل عامل الخدمة). */
export function notifyUpdateAvailable(
  reload: () => void,
): void {
  applyUpdate = reload;
  needRefresh = true;
  for (const l of listeners) l();
}

/** تبلّغ main.tsx عن جاهزية العمل دون اتصال (معلوماتية). */
export function notifyOfflineReady(): void {
  offlineReady = true;
  for (const l of listeners) l();
}

/**
 * يطبّق التحديث: يستدعي مسار إعادة التحميل المسجَّل. لا شيء إن لم
 * يُسجَّل مسار (حماية من النقر قبل التسجيل).
 */
export function acceptUpdate(): void {
  if (applyUpdate !== null) {
    applyUpdate();
  }
}

/** إعادة الضبط للاختبارات فقط (لا تُستدعى من التطبيق). */
export function resetUpdateSignalForTests(): void {
  needRefresh = false;
  offlineReady = false;
  applyUpdate = null;
  listeners.clear();
}
