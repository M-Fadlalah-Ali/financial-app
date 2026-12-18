import { useLiveQuery } from 'dexie-react-hooks';

import { getFirstDayOfWeek } from '../../services/settingsService';

/**
 * أول الأسبوع الاصطلاحي من إعداد المستخدم (ع2 — مواصفة 2.13.0 §3.2).
 * غياب الإعداد (مستخدم لم يكمل الدخول بعد أو قيمة تالفة) يعود إلى
 * السبت (6) — الافتراض القائم في PlanDialog وسلوك dateRange قبل
 * الربط، بلا تراجع لأحد.
 */
export function useFirstDayOfWeek(): number {
  return useLiveQuery(
    async () => {
      const day = await getFirstDayOfWeek();
      return day ?? 6;
    },
    [],
    6,
  );
}
