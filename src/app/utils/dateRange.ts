import { t } from '../i18n';
export type QuickDateRange =
  | 'all'
  | 'today'
  | 'week'
  | 'month'
  | 'year'
  | 'custom';

export interface DateRange {
  from?: string;
  to?: string;
}

export const QUICK_DATE_RANGE_ORDER: QuickDateRange[] = [
  'all',
  'today',
  'week',
  'month',
  'year',
  'custom',
];

export function quickRangeFullLabel(r: QuickDateRange): string {
  switch (r) {
    case 'today':
      return t('common.today');
    case 'week':
      return t('common.thisWeek');
    case 'month':
      return t('common.thisMonth');
    case 'year':
      return t('common.thisYear');
    case 'custom':
      return t('common.custom');
    default:
      return t('common.all');
  }
}

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * حدود الأسبوع من تاريخ مرجعي وأول أسبوع اصطلاحي (ع2 — مواصفة
 * 2.13.0 §3.2): البداية آخر يوم مطابق لـweekStartDow قبل اليوم
 * المرجعي أو مطابق له، والنهاية اليوم المرجعي نفسه (نمط القائم).
 * نية وخالية من new Date() الداخلية كي يكون اختبارها حتمياً.
 * القيم خارج 0..6 تعود إلى سلوك السبت القائم (6) كافتراض آمن.
 */
export function weekBoundsFrom(
  iso: string,
  weekStartDow: number,
): DateRange {
  const start =
    Number.isInteger(weekStartDow) &&
    weekStartDow >= 0 &&
    weekStartDow <= 6
      ? weekStartDow
      : 6;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const delta = (dt.getDay() - start + 7) % 7;
  dt.setDate(dt.getDate() - delta);
  return { from: toISO(dt), to: iso };
}

export function computeDateRange(
  range: QuickDateRange,
  customFrom?: string,
  customTo?: string,
  weekStartDow?: number,
): DateRange {
  const today = new Date();
  const iso = toISO(today);

  switch (range) {
    case 'today':
      return { from: iso, to: iso };
    case 'week': {
      // ع2: بداية الأسبوع من إعداد المستخدم (0..6)؛ غياب المعطى
      // يحفظ سلوك السبت القائم بلا تراجع.
      return weekBoundsFrom(iso, weekStartDow ?? 6);
    }
    case 'month': {
      const d = new Date(today.getFullYear(), today.getMonth(), 1);
      return { from: toISO(d), to: iso };
    }
    case 'year': {
      const d = new Date(today.getFullYear(), 0, 1);
      return { from: toISO(d), to: iso };
    }
    case 'custom':
      return {
        from: customFrom || undefined,
        to: customTo || undefined,
      };
    case 'all':
    default:
      return {};
  }
}