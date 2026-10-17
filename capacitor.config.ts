import type { CapacitorConfig } from '@capacitor/cli';

/**
 * إعدادات Capacitor (تطبيق أندرويد).
 *
 * appId: معرّف الحزمة داخل APK — لا يمكن تغييره بعد التثبيت أو النشر.
 */
const config: CapacitorConfig = {
  appId: 'com.mfdla.financialapp',
  appName: 'التطبيق المالي',
  webDir: 'dist',
  plugins: {
    SystemBars: {
      // نُمرّر مناطق الأمان إلى طبقة الويب (تُحقن كمتغيّرات --safe-area-inset-*)
      // لأن #root في global.css مُزاح بمقدارها، وخلفية الصفحة تمتد خلف الشريطين.
      insetsHandling: 'css',
      // القيمة الابتدائية قبل أن يضبط ThemeApplier الوضع الفعلي (نهاري/ليلي).
      style: 'DEFAULT',
      // يمنع قفزة التخطيط في أول رسم قبل قراءة وسم viewport في index.html.
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
