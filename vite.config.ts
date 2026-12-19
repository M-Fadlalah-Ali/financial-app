import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

/*
 * 2.11.0 (علّة موثقة في 04_changelog_2.11.0) — وضع التطوير فقط:
 * Vite يحقن CSS بأنماط <style> مضمّنة، وCSP الصارمة (style-src 'self')
 * تحجبها فتُلتقط لقطات الشاشة وفحوص الواجهة في التطوير بلا أي أنماط
 * (كما حدث فعلاً للقطات 2.10.0). هذه الإضافة تخفف style-src في وضع
 * التطوير وحده — بناء الإنتاج والAPK يبقيان CSP كاملة كما كتبها
 * index.html دون أي تغيير (تحقق: dist/index.html يطابق المصدر).
 */
function devOnlyInlineStyles(): Plugin {
  return {
    name: 'dev-only-inline-styles',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        /(content=")([^"]*style-src\s)'self'([^"]*)(")/,
        (_m, head: string, before: string, after: string, tail: string) =>
          `${head}${before}'self' 'unsafe-inline'${after}${tail}`,
      );
    },
  };
};

export default defineConfig({
  // إصدار التطبيق من package.json في مصدر واحد، متاح للشيفرة عبر __APP_VERSION__.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    devOnlyInlineStyles(),
    react(),
    VitePWA({
      // التطبيق محلي بالكامل: نخزّن كل الأصول مسبقاً ليعمل بلا إنترنت.
      // R3 (2.23.0): prompt بدل autoUpdate — التحديث الجديد لا يطبَّق
      // إلا بضغطة المستخدم «حدّث الآن» (لافتة UpdateBanner)، فلا يعمل
      // أحد على نسخة قديمة بصمت ولا يتغير التطبيق تحت قدميه.
      registerType: 'prompt',
      // التسجيل يدوي في main.tsx، ومقيَّد بالويب فقط (انظر الملاحظة هناك).
      injectRegister: null,
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'التطبيق المالي',
        short_name: 'المالية',
        description: 'إدارة الأموال الشخصية محلياً على الجهاز',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#111111',
        theme_color: '#111111',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,ico,svg,woff,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html']
    }
  }
});
