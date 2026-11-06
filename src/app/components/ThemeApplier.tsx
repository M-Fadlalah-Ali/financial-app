import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { db } from '../../db/database';
import type { Setting } from '../../db/types';

type ThemeMode = 'light' | 'dark' | 'system';

/**
 * يضبط لون أيقونات أشرطة النظام في أندرويد لتُرى فوق خلفية التطبيق.
 * Style.Dark يعني «نص فاتح على خلفية داكنة».
 */
function applySystemBars(effective: 'light' | 'dark'): void {
  if (!Capacitor.isNativePlatform()) return;
  void SystemBars.setStyle({
    style: effective === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
  }).catch(() => {
    // لا شيء: الإضافة غير متاحة (مثلاً داخل المتصفح).
  });
}

/**
 * Reads the user-selected theme mode from settings and applies it to
 * the document root. Falls back to 'light' — الافتراض المعتمد في
 * المواصفة 03 §3.4.1 (مثل getThemeMode في settingsService). سابقاً
 * كان السقوط إلى 'system' فتفتح الجهاز الداكن بالليلي بينما تُظهر
 * الإعدادات «النهاري» فيختل الاتساق (ملاحظة صاحب المشروع ⑥).
 *
 * When mode is 'system', listens to OS color-scheme changes and
 * re-applies automatically.
 */
export function ThemeApplier() {
  const themeMode = useLiveQuery(
    async (): Promise<ThemeMode> => {
      const row = (await db
        .table('settings')
        .get('theme_mode')) as Setting | undefined;
      if (
        row?.value === 'light' ||
        row?.value === 'dark' ||
        row?.value === 'system'
      ) {
        return row.value;
      }
      return 'light';
    },
    [],
  );

  useEffect(() => {
    if (!themeMode) return;

    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const effective: 'light' | 'dark' =
        themeMode === 'system'
          ? mql.matches
            ? 'dark'
            : 'light'
          : themeMode;
      document.documentElement.dataset.theme = effective;
      applySystemBars(effective);
    };

    apply();

    if (themeMode === 'system') {
      mql.addEventListener('change', apply);
      return () => mql.removeEventListener('change', apply);
    }
    return undefined;
  }, [themeMode]);

  return null;
}