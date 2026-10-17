// src/app/utils/date.ts
//
// Unified date helpers.
// Reference: 02 §4.2.4 — display format is DAY_NAME: DD-MM-YYYY.
// Storage format stays YYYY-MM-DD (03 §6.5).
//
// Note (A2.1 implementation decision): the square brackets originally
// specified in 02 §4.2.4 are omitted, following the project owner's
// explicit decision. To be reflected in the next 02 update.

const DAY_NAMES_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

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
 */
export function formatDateDisplay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES_AR[dt.getUTCDay()];
  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  return `${dayName}: ${dd}-${mm}-${y}`;
}