import type { CapacitorConfig } from '@capacitor/cli';

/**
 * إعدادات Capacitor (تطبيق أندرويد).
 *
 * appId: معرّف الحزمة داخل APK — لا يمكن تغييره بعد التثبيت أو النشر.
 * «دفّة» (2.39.0): المعرّف الجديد me.mfdlali.daffah بقرار المالك — وهو
 * الآن النهائي إلى الأبد؛ سابقه com.mfdla.financialapp انقضى قبل أول
 * نشر علني (نافذة التغيير الوحيدة في حياة التطبيق).
 */
const config: CapacitorConfig = {
  appId: 'me.mfdlali.daffah',
  appName: 'دفّة',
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
