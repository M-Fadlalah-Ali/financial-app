import {t, tParams, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import type { Category, CategoryType } from '../../db/types';
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  unarchiveCategory,
  updateCategory,
} from '../../services/categoryService';
import { ConfirmDialog } from './ConfirmDialog';
import { FloatingInput } from './FloatingInput';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  category: Category | null;
  isDefaultFeeCategory?: boolean;
  onClose: () => void;
}

type ConfirmKind =
  | 'archive'
  | 'unarchive'
  | 'delete'
  | null
  | 'fee-rename'
  | 'fee-delete';

export function CategoryDialog({
  open,
  category,
  isDefaultFeeCategory,
  onClose,
}: Props) {
  const editing = category !== null;

  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>('EXPENSE');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({ name, type, icon, color }) !== baseline;

  useEffect(() => {
    if (!open) return;
    const initial = category
      ? {
          name: category.name,
          type: category.type,
          icon: category.icon ?? '',
          color: category.color ?? '',
        }
      : { name: '', type: 'EXPENSE' as CategoryType, icon: '', color: '' };
    setName(initial.name);
    setType(initial.type);
    setIcon(initial.icon);
    setColor(initial.color);
    setError(null);
    setBaseline(JSON.stringify(initial));
  }, [open, category]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      if (editing && category) {
        const patch: {
          name: string;
          icon?: string;
          color?: string;
          type?: CategoryType;
        } = {
          name: name.trim(),
          icon: icon.trim() || undefined,
          color: color.trim() || undefined,
        };
        if (type !== category.type) {
          // النص 24: لا يُسمح بتغيير نوع تصنيف الرسوم الافتراضي إلى إيراد.
          if (type === 'INCOME' && isDefaultFeeCategory) {
            setError(
              t('category.feeDefaultTypeDot'),
            );
            return;
          }
          patch.type = type;
        }
        if (name.trim() !== category.name) {
          // النص 23: عند تعديل اسم تصنيف الرسوم الافتراضي نلزم المستخدم بالتحذير.
          if (isDefaultFeeCategory) {
            setConfirmKind('fee-rename');
            return;
          }
        }
        if (name.trim() !== category.name) {
          await updateCategory(category.id, patch);
        }
      } else {
        await createCategory({
          name: name.trim(),
          type,
          icon: icon.trim() || undefined,
          color: color.trim() || undefined,
        });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!category || confirmKind === null) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmKind === 'archive') {
        // النص 25: تصنيف رسوم افتراضي لا يُحذف/يُحذف من الواجهة.
        if (isDefaultFeeCategory) {
          setError(
            t('category.feeDefaultArchiveDot'),
          );
          setConfirmKind(null);
          return;
        }
        await archiveCategory(category.id);
      } else if (confirmKind === 'unarchive') {
        await unarchiveCategory(category.id);
      } else if (confirmKind === 'delete') {
        if (isDefaultFeeCategory) {
          setConfirmKind('fee-delete');
          return;
        }
        await deleteCategory(category.id);
      } else if (confirmKind === 'fee-rename') {
        await updateCategory(category.id, {
          name: name.trim(),
          icon: icon.trim() || undefined,
          color: color.trim() || undefined,
        });
      } else if (confirmKind === 'fee-delete') {
        await deleteCategory(category.id);
      }
      setConfirmKind(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
      setConfirmKind(null);
    } finally {
      setBusy(false);
    }
  };

  const typeOptions: { value: CategoryType; label: string }[] = editing && category
    ? category.type === 'BOTH'
      ? [{ value: 'BOTH', label: t('category.sharedLocked') }]
      : [
          { value: category.type, label: category.type === 'INCOME' ? t('tx.type.income') : t('tx.type.expense') },
          { value: 'BOTH', label: t('category.sharedExpand') },
        ]
    : [
        { value: 'EXPENSE', label: t('tx.type.expense') },
        { value: 'INCOME', label: t('tx.type.income') },
        { value: 'BOTH', label: t('category.shared') },
      ];

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        dirty={dirty}
        title={editing ? t('category.edit') : t('category.add')}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <FloatingInput
            id="cat-name"
            label={t('common.name')}
            value={name}
            onChange={setName}
          />

          <div className="form-select">
            <label className="form-select-label" htmlFor="cat-type">
              {t('common.type')}
            </label>
            <select
              id="cat-type"
              value={type}
              onChange={(e) => setType(e.target.value as CategoryType)}
              disabled={editing && category?.type === 'BOTH'}
            >
              {typeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <FloatingInput
            id="cat-icon"
            label={t('category.iconLabel')}
            value={icon}
            onChange={setIcon}
          />

          <FloatingInput
            id="cat-color"
            label={t('category.colorLabel')}
            value={color}
            onChange={setColor}
          />

          {editing && category && (
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="modal-btn"
                style={{ flex: 1 }}
                onClick={() => {
                  // النص 25: تصنيف الرسوم الافتراضي لا يُرشف قبل تحديد بديل.
                  if (isDefaultFeeCategory) {
                    setError(
                      t('category.feeDefaultArchiveDot'),
                    );
                    return;
                  }
                  setConfirmKind(
                    category.isArchived ? 'unarchive' : 'archive',
                  );
                }}
                disabled={busy}
              >
                {category.isArchived ? t('common.unarchive') : t('common.archive')}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                style={{ flex: 1 }}
                onClick={() =>
                  setConfirmKind(
                    isDefaultFeeCategory ? 'fee-delete' : 'delete',
                  )
                }
                disabled={busy}
              >
                {t('common.delete')}
              </button>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleSave}
            disabled={busy}
          >
            {busy ? '...' : t('common.save')}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmKind !== null}
        message={
          confirmKind === 'archive'
            ? tParams('archive.confirmF', { name: category?.name ?? '' })
            : confirmKind === 'unarchive'
            ? t('common.restoreHint')
            : confirmKind === 'fee-rename'
            ? t('category.feeDefaultRename')
            : confirmKind === 'fee-delete'
            ? t('category.feeDefaultDeleteDot')
            : t('common.deleteForeverHint')
        }
        confirmLabel={
          confirmKind === 'archive'
            ? t('common.archive')
            : confirmKind === 'unarchive'
            ? t('common.unarchive')
            : confirmKind === 'fee-rename'
            ? t('common.continue')
            : confirmKind === 'fee-delete'
            ? t('common.delete')
            : t('common.delete')
        }
        danger={confirmKind === 'delete' || confirmKind === 'fee-delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}