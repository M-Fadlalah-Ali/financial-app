import { t } from '../i18n';
// src/app/utils/date.ts
//
// Unified date helpers.
// Reference: 02 §4.2.4 — display format is DAY_NAME: DD-MM-YYYY.
// Storage format stays YYYY-MM-DD (03 §6.5).
//
// Note (A2.1 implementation decision): the square brackets originally
// specified in 02 §4.2.4 are omitted, following the project owner's
// explicit decision. To be reflected in the next 02 update.

import type { AppLanguage } from '../../services/settingsService';
import { getCurrentLanguage, toDisplayDigits } from '../i18n';

const DAY_NAMES: Record<AppLanguage, string[]> = {
  ar: [t('common.daySun'), t('common.dayMon'), t('common.dayTue'), t('common.dayWed'), t('common.dayThu'), t('common.dayFri'), t('common.daySat')],
  en: [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ],
};

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Reference: 02 §4.2.4.
 * Display format: DAY_NAME: DD-MM-YYYY
 * Example: الثلاثاء: 06-10-2026
 * اسم اليوم يتبع لغة الواجهة، وأرقام العرض تتبع سياسة الأرقام (i18n).
 */
export function formatDateDisplay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES[getCurrentLanguage()][dt.getUTCDay()];
  const dd = toDisplayDigits(String(d).padStart(2, '0'));
  const mm = toDisplayDigits(String(m).padStart(2, '0'));
  const yy = toDisplayDigits(String(y));
  return `${dayName}: ${dd}-${mm}-${yy}`;
}

/**
 * تنسيق مختصر لسجل الحركات والتقارير.
 * Display format: DAY_NAME DD-MM
 * Example: الثلاثاء 06-10
 */
export function formatDateShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES[getCurrentLanguage()][dt.getUTCDay()];
  const dd = toDisplayDigits(String(d).padStart(2, '0'));
  const mm = toDisplayDigits(String(m).padStart(2, '0'));
  return `${dayName} ${dd}-${mm}`;
}