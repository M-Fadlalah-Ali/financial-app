import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App } from './App';
import { ErrorBoundary } from './app/components/ErrorBoundary';
import './app/styles/tokens.css';
import './app/styles/global.css';

// Service Worker في المتصفح فقط.
// داخل APK ملفات الأصول مُضمَّنة أصلاً، وتشغيله هناك قد يخدم نسخة قديمة
// بعد تحديث التطبيق، فلا فائدة منه مقابل هذا الخطر.
// R3 (2.23.0): كان التسجيل autoUpdate + immediate فالتحديث يُطبَّق بصمت —
// المستخدم قد يعمل على نسخة قديمة بلا علمه. الآن: immediate (التسجيل
// يبدأ فوراً) مع onNeedRefresh التي تُشعل لافتة «حدّث الآن» — القرار
// بيد المستخدم، والتطبيق الجديد لا يبدأ إلا بضغطته (registerType
// prompt في vite.config.ts).
if (!Capacitor.isNativePlatform()) {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({
      immediate: true,
      onNeedRefresh: () => {
        import('./app/updateSignal').then((m) => {
          m.notifyUpdateAvailable(() => {
            /* التحديث يُطبَّق عند القبول بإعادة تحميل الصفحة —
               العامل الجديد بانتظار السيطرة (وضع prompt). */
            window.location.reload();
          });
        });
      },
    });
  });
}

// التخزين الدائم (مغلق ع8): في المتصفح قد تُخلِي البيئة بيانات IndexedDB تحت
// ضغط التخزين، وهو إخلاء صامت يمسّ ذخيرة المستخدم. نطلب التصنيف «دائم» مرة
// واحدة عند الإقلاع؛ القبول والرفض كلاهما صامتان — التطبيق يعمل بعدها كالمعتاد.
if (!Capacitor.isNativePlatform() && typeof navigator !== 'undefined' && navigator.storage?.persist) {
  void navigator.storage.persist().catch(() => {
    /* رفض المتصفح أو عدم توفره — لا شيء يُفعل؛ التشغيل يستمر بلا تغيير */
  });
}

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    {/* R2 (2.23.0): حاجز أخطاء عام — أي انهيار غير متوقع يعرض رسالة
        مطمئنة (البيانات سليمة) وزر إعادة تحميل بدل الشاشة البيضاء. */}
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
