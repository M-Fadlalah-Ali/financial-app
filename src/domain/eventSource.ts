import type { EventSource, FinancialEvent } from '../db/types';

export type { EventSource };

/**
 * قراءة واحدة لمصدر الحركة (2.30.0). الحقل `source` اختياري على السجل:
 * ما كُتب قبل 2.30.0 لا يحمله، فيُقرأ «يدوي» — لا دليل في السجل القديم
 * على أن حركة وُلّدت من قاعدة متكررة أو خطة، فلا يُخمَّن له مصدر.
 * كل من يعرض المصدر أو يرشّح به يمرّ من هنا فلا تتباين القراءات.
 */
export function eventSourceOf(
  event: Pick<FinancialEvent, 'source'>,
): EventSource {
  return event.source === 'generated' ? 'generated' : 'manual';
}
