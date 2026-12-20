import { t } from '../i18n';

export type EventSource = 'manual' | 'generated';

interface Props {
  /** مصدر الحركة: يدوي أدخلها المستخدم أم مولّدة آلياً. */
  source: EventSource;
}

/**
 * شارة مصدر الحركة (الموجة 1 — المكوّنات المشتركة): وسم صغير يفرّق
 * في السجل بين حركة أدخلها المستخدم بيده وحركة مولّدة آلياً (تسجيل
 * قاعدة متكررة بضغطة من ركن التنبيهات — 2.18.0، أو دفعة خطة).
 * الحكم على المصدر مسؤولية المستدعي؛ الشارة عرض خالص بهذا الحكم.
 *
 * الشكل: نقطة + كلمة قصيرة بلون باهت من لوح الوثائق — لا تنافس
 * المبلغ ولا التصنيف، والمعلومات نفسها متاحة للقارئ الشاشة.
 */
export function SourceBadge({ source }: Props) {
  const isManual = source === 'manual';
  return (
    <span
      className={`source-badge${isManual ? ' source-badge-manual' : ' source-badge-generated'}`}
      title={t(isManual ? 'sourceBadge.manual' : 'sourceBadge.generated')}
    >
      <span className="source-badge-dot" aria-hidden="true" />
      <span className="source-badge-text">
        {t(isManual ? 'sourceBadge.manual' : 'sourceBadge.generated')}
      </span>
    </span>
  );
}
