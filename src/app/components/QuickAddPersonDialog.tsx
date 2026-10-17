import { useEffect, useState } from 'react';
import { createPerson } from '../../services/personService';
import { FloatingInput } from './FloatingInput';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  onCreated: (personId: number) => void;
  onClose: () => void;
}

export function QuickAddPersonDialog({ open, onCreated, onClose }: Props) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setError(null);
    setBusy(false);
  }, [open]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmed = name.trim();
      if (trimmed === '') throw new Error('الاسم مطلوب.');
      const id = await createPerson({ name: trimmed });
      onCreated(id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="إضافة شخص">
      <div className="modal-body">
        {error !== null && <div className="form-error">{error}</div>}

        <FloatingInput
          id="qa-person-name"
          label="الاسم"
          value={name}
          onChange={setName}
        />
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
  );
}