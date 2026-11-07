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
          // النص 24: لا يُسمح بتغيير نوع تصنيف الرسوم الافتراضي إلى إيراد.
          if (type === 'INCOME' && isDefaultFeeCategory) {
            setError(
              'لا يمكن تغيير نوع التصنيف الافتراضي للرسوم إلى إيراد. غيِّر التصنيف الافتراضي من الإعدادات أولاً.',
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
        // النص 25: تصنيف رسوم افتراضي لا يُحذف/يُحذف من الواجهة.
        if (isDefaultFeeCategory) {
          setError(
            'هذا التصنيف معيَّن كتصنيف افتراضي لرسوم التحويل. اختر تصنيفاً بديلاً من الإعدادات قبل الأرشفة.',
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
                onClick={() => {
                  // النص 25: تصنيف الرسوم الافتراضي لا يُرشف قبل تحديد بديل.
                  if (isDefaultFeeCategory) {
                    setError(
                      'هذا التصنيف معيَّن كتصنيف افتراضي لرسوم التحويل. اختر تصنيفاً بديلاً من الإعدادات قبل الأرشفة.',
                    );
                    return;
                  }
                  setConfirmKind(
                    category.isArchived ? 'unarchive' : 'archive',
                  );
                }}
                disabled={busy}
              >
                {category.isArchived ? 'إلغاء الأرشفة' : 'أرشفة'}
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
            : confirmKind === 'fee-rename'
            ? 'هذا التصنيف معيَّن كتصنيف افتراضي لرسوم التحويل. إذا غيَّرت اسمه، سيظهر تحت الاسم الجديد في التقارير. هل تريد المتابعة؟'
            : confirmKind === 'fee-delete'
            ? 'هذا التصنيف معيَّن كتصنيف افتراضي لرسوم التحويل. إن حذفته، يجب عليك تحديد بديل من الإعدادات.'
            : 'سيتم حذف هذا العنصر نهائياً. لا يمكن التراجع.'
        }
        confirmLabel={
          confirmKind === 'archive'
            ? 'أرشفة'
            : confirmKind === 'unarchive'
            ? 'إلغاء الأرشفة'
            : confirmKind === 'fee-rename'
            ? 'متابعة'
            : confirmKind === 'fee-delete'
            ? 'حذف'
            : 'حذف'
        }
        danger={confirmKind === 'delete' || confirmKind === 'fee-delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}