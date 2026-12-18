import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';

import { db } from '../../db/database';
import { TAG_COLORS, type Tag } from '../../db/types';
import { createTag } from '../../services/tagService';
import { useT } from '../i18n';
import { resolveServiceError } from '../i18n';
import { TagChip } from './TagChip';

interface Props {
  selected: number[];
  onChange: (ids: number[]) => void;
}

/**
 * منتقي الوسوم في نافذتَي الحركة (2.20.0 §8.2): شرائح النشطة للنقر
 * لإسنادها أو إزالتها، وسطر «+ وسم جديد» داخلي يُنشئ ويسند فوراً —
 * بلا نافذة ثانوية.
 */
export function TagPicker({ selected, onChange }: Props) {
  const t = useT();
  const tags = useLiveQuery(
    () => db.table('tags').toArray() as Promise<Tag[]>,
    [],
  );
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(TAG_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const active = (tags ?? []).filter((tg) => !tg.isArchived);
  const byId = new Map((tags ?? []).map((tg) => [tg.id, tg]));

  const toggle = (id: number) => {
    if (selected.includes(id)) {
      onChange(selected.filter((x) => x !== id));
    } else if (selected.length < 5) {
      onChange([...selected, id]);
    }
  };

  const handleCreate = async () => {
    setError(null);
    try {
      const id = await createTag({ name, color });
      onChange([...selected, id]);
      setName('');
      setAdding(false);
    } catch (e) {
      setError(
        e instanceof Error
          ? resolveServiceError(e.message)
          : t('common.unexpectedError'),
      );
    }
  };

  return (
    <div className="tag-picker">
      <div className="tag-picker-chips">
        {active.map((tg) => (
          <button
            key={tg.id}
            type="button"
            className={
              selected.includes(tg.id)
                ? 'tag-chip tag-chip-selected'
                : 'tag-chip'
            }
            style={{ borderColor: tg.color }}
            onClick={() => toggle(tg.id)}
          >
            <span
              className="tag-chip-dot"
              style={{ background: tg.color }}
              aria-hidden="true"
            />
            <span className="tag-chip-name">{tg.name}</span>
          </button>
        ))}
        {active.length === 0 && (
          <span className="tag-picker-empty">{t('tags.empty')}</span>
        )}
      </div>

      {adding ? (
        <div className="tag-picker-new">
          <input
            type="text"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('tags.nameLabel')}
            maxLength={40}
          />
          <div className="tag-color-row">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                className={
                  c === color ? 'tag-color-dot tag-color-picked' : 'tag-color-dot'
                }
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
          {error !== null && (
            <span className="tag-picker-error">{error}</span>
          )}
          <div className="tag-picker-new-actions">
            <button
              type="button"
              className="modal-btn primary"
              onClick={handleCreate}
            >
              {t('tags.create')}
            </button>
            <button
              type="button"
              className="modal-btn secondary"
              onClick={() => {
                setAdding(false);
                setError(null);
              }}
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="tag-picker-add"
          onClick={() => setAdding(true)}
        >
          {t('tags.newInline')}
        </button>
      )}

      <span className="tag-picker-hint">{t('tags.pickHint')}</span>
      {selected.length > 0 && (
        <div className="tag-picker-selected">
          {selected.map((id) => {
            const tg = byId.get(id);
            return tg === undefined ? null : (
              <TagChip
                key={id}
                tag={tg}
                onRemove={() => toggle(id)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
