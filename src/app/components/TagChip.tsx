import { Tag } from '../../db/types';
import { useT } from '../i18n';

interface Props {
  tag: Tag;
  onRemove?: () => void;
}

/** شريحة وسم: نقطة اللون + الاسم (+ زر إزالة داخل نافذة الحركة). */
export function TagChip({ tag, onRemove }: Props) {
  const t = useT();
  return (
    <span className="tag-chip" style={{ borderColor: tag.color }}>
      <span
        className="tag-chip-dot"
        style={{ background: tag.color }}
        aria-hidden="true"
      />
      <span className="tag-chip-name">{tag.name}</span>
      {onRemove !== undefined && (
        <button
          type="button"
          className="tag-chip-remove"
          aria-label={t('tags.remove')}
          onClick={onRemove}
        >
          ×
        </button>
      )}
    </span>
  );
}
