/* ---------- قناة التذكير — مواصفة 2.21.0 §9.1 ---------- */

/**
 * بند إشعار مجدول: معرف رقمي ثابت لكل دين (تعديل الاستحقاق يعيد
 * الجدولة بنفس المعرف فيستبدل النظام الإشعار القديم لا يكدّس فوقه)،
 * والعنوان والجسم مكتملان عند البناء.
 */
export interface ReminderItem {
  id: number;
  title: string;
  body: string;
}

/**
 * محوّل القناة: الجوهر القابل للاختبار (الحساب والدولة والنصوص) يفصل
 * عن التنفيذ بحقن — الاختبارات على قناة زائفة، والأصل عبر Capacitor،
 * والمتصفح عبر واجهة الإشعارات القياسية، وما بلا قناة يصمت بأمانة.
 */
export interface ReminderChannel {
  requestPermission(): Promise<'granted' | 'denied' | 'default'>;
  checkPermission(): Promise<'granted' | 'denied' | 'default'>;
  schedule(items: ReminderItem[]): Promise<void>;
  cancel(ids: number[]): Promise<void>;
  isAvailable(): Promise<boolean>;
}

/** الأصل الأصلي: Capacitor Local Notifications — استيراد ديناميكي دائماً كي لا تلمسه الاختبارات ولا خادم التطوير. */
export function createCapacitorChannel(): ReminderChannel {
  return {
    async requestPermission() {
      try {
        const mod = await import('@capacitor/local-notifications');
        const res = await mod.LocalNotifications.requestPermissions();
        return res.display as 'granted' | 'denied' | 'default';
      } catch {
        return 'denied';
      }
    },
    async checkPermission() {
      try {
        const mod = await import('@capacitor/local-notifications');
        const res = await mod.LocalNotifications.checkPermissions();
        return res.display as 'granted' | 'denied' | 'default';
      } catch {
        return 'denied';
      }
    },
    async schedule(items) {
      try {
        const mod = await import('@capacitor/local-notifications');
        await mod.LocalNotifications.schedule({
          notifications: items.map((it) => ({
            id: it.id,
            title: it.title,
            body: it.body,
          })),
        });
      } catch {
        // القناة فشلت في الجدولة — لا إسقاط لإقلاع التطبيق.
      }
    },
    async cancel(ids) {
      try {
        const mod = await import('@capacitor/local-notifications');
        await mod.LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
      } catch {
        // بلا قناة — لا شيء يلغى.
      }
    },
    async isAvailable() {
      try {
        const mod = await import('@capacitor/local-notifications');
        const res = await mod.LocalNotifications.checkPermissions();
        return res.display === 'granted';
      } catch {
        return false;
      }
    },
  };
}

/** المتصفح: واجهة Notification القياسية — طلب وإفصاح فوري عند فتح التطبيق، بلا جدولة مستقبلية. */
export function createWebChannel(): ReminderChannel {
  const available = () => typeof Notification !== 'undefined';
  return {
    async requestPermission() {
      if (!available()) return 'denied';
      try {
        return (await Notification.requestPermission()) as
          | 'granted'
          | 'denied'
          | 'default';
      } catch {
        return 'denied';
      }
    },
    async checkPermission() {
      if (!available()) return 'denied';
      return Notification.permission as 'granted' | 'denied' | 'default';
    },
    async schedule(items) {
      if (!available() || Notification.permission !== 'granted') return;
      for (const it of items) {
        try {
          new Notification(it.title, { body: it.body });
        } catch {
          // المتصفح رفض الإفصاح — لا إسقاط.
        }
      }
    },
    async cancel() {
      // واجهة المتصفح بلا إلغاء جدولة — القناة فورية فقط.
    },
    async isAvailable() {
      return available() && Notification.permission === 'granted';
    },
  };
}

/** البيئات بلا قناة (الاختبارات وما يشبهها) — يسجل النية ولا يفعل شيئاً. */
export function createNoopChannel(): ReminderChannel {
  return {
    async requestPermission() {
      return 'denied';
    },
    async checkPermission() {
      return 'denied';
    },
    async schedule() {},
    async cancel() {},
    async isAvailable() {
      return false;
    },
  };
}

/**
 * اختيار القناة حسب البيئة — نقطة واحدة يشاركها إقلاع التطبيق وصف
 * الإذن في الإعدادات (لا مسار ثانٍ). الأصل عبر Capacitor، المتصفح
 * ذو واجهة الإشعارات عبر القناة القياسية، وما عدا ذلك البديل الصامت.
 */
export async function createEnvironmentChannel(): Promise<ReminderChannel> {
  try {
    const core = await import('@capacitor/core');
    if (core.Capacitor?.isNativePlatform?.()) {
      return createCapacitorChannel();
    }
  } catch {
    // الحزمة الأصلية غير مثبتة — استمر للتقييم التالي.
  }
  if (typeof Notification !== 'undefined') {
    return createWebChannel();
  }
  return createNoopChannel();
}
