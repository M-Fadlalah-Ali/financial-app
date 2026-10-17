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
  onClose: () => void;
}

type ConfirmKind = 'archive' | 'unarchive' | 'delete' | null;

export function CategoryDialog({ open, category, onClose }: Props) {
  const editing = category !== null;

  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>('EXPENSE');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);

  useEffect(() => {
    if (!open) return;
    if (category) {
      setName(category.name);
      setType(category.type);
      setIcon(category.icon ?? '');
      setColor(category.color ?? '');
    } else {
      setName('');
      setType('EXPENSE');
      setIcon('');
      setColor('');
    }
    setError(null);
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
          patch.type = type;
        }
        await updateCategory(category.id, patch);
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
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
        await archiveCategory(category.id);
      } else if (confirmKind === 'unarchive') {
        await unarchiveCategory(category.id);
      } else if (confirmKind === 'delete') {
        await deleteCategory(category.id);
      }
      setConfirmKind(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
      setConfirmKind(null);
    } finally {
      setBusy(false);
    }
  };

  const typeOptions: { value: CategoryType; label: string }[] = editing && category
    ? category.type === 'BOTH'
      ? [{ value: 'BOTH', label: 'مشترك (لا يمكن تغييره)' }]
      : [
          { value: category.type, label: category.type === 'INCOME' ? 'إيراد' : 'مصروف' },
          { value: 'BOTH', label: 'مشترك (توسيع)' },
        ]
    : [
        { value: 'EXPENSE', label: 'مصروف' },
        { value: 'INCOME', label: 'إيراد' },
        { value: 'BOTH', label: 'مشترك' },
      ];

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? 'تعديل تصنيف' : 'إضافة تصنيف'}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <FloatingInput
            id="cat-name"
            label="الاسم"
            value={name}
            onChange={setName}
          />

          <div className="form-select">
            <label className="form-select-label" htmlFor="cat-type">
              النوع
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
            label="الأيقونة (اسم Material Icons)"
            value={icon}
            onChange={setIcon}
          />

          <FloatingInput
            id="cat-color"
            label="اللون (hex, اختياري)"
            value={color}
            onChange={setColor}
          />

          {editing && category && (
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="modal-btn"
                style={{ flex: 1 }}
                onClick={() =>
                  setConfirmKind(category.isArchived ? 'unarchive' : 'archive')
                }
                disabled={busy}
              >
                {category.isArchived ? 'إلغاء الأرشفة' : 'أرشفة'}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                style={{ flex: 1 }}
                onClick={() => setConfirmKind('delete')}
                disabled={busy}
              >
                حذف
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
            {busy ? '...' : 'حفظ'}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            إلغاء
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmKind !== null}
        message={
          confirmKind === 'archive'
            ? 'سيُخفى هذا العنصر من العرض الافتراضي. يمكن استرجاعه لاحقاً.'
            : confirmKind === 'unarchive'
            ? 'سيعود هذا العنصر إلى العرض الافتراضي.'
            : 'سيتم حذف هذا العنصر نهائياً. لا يمكن التراجع.'
        }
        confirmLabel={
          confirmKind === 'archive'
            ? 'أرشفة'
            : confirmKind === 'unarchive'
            ? 'إلغاء الأرشفة'
            : 'حذف'
        }
        danger={confirmKind === 'delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}