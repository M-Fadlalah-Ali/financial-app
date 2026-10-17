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
      return 'هذا اليوم';
    case 'week':
      return 'هذا الأسبوع';
    case 'month':
      return 'هذا الشهر';
    case 'year':
      return 'هذا العام';
    case 'custom':
      return 'مخصص';
    default:
      return 'الكل';
  }
}

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeDateRange(
  range: QuickDateRange,
  customFrom?: string,
  customTo?: string,
): DateRange {
  const today = new Date();
  const iso = toISO(today);

  switch (range) {
    case 'today':
      return { from: iso, to: iso };
    case 'week': {
      const d = new Date(today);
      const dow = d.getDay();
      const daysSinceSat = (dow + 1) % 7;
      d.setDate(d.getDate() - daysSinceSat);
      return { from: toISO(d), to: iso };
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