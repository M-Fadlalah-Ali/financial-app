import { useLiveQuery } from 'dexie-react-hooks';

import { db } from '../../db/database';

/**
 * حالة مفتاح تفعيل الوسوم (2.20.0 §8.3) — قراءة حية من الإعدادات:
 * الغياب يعني مفعّلاً (الافتراضي التشغيلي)، و'0' وحدها إيقاف.
 */
export function useTagsEnabled(): boolean {
  const raw = useLiveQuery(
    async () => {
      const row = await db.table('settings').get('tags_enabled');
      return row === undefined ? undefined : (row.value as string);
    },
    [],
  );
  return raw !== '0';
}
