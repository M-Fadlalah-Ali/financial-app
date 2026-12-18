import {t, resolveServiceError} from '../i18n';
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
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setError(null);
    setBusy(false);
    setSuccess(null);
  }, [open]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmed = name.trim();
      if (trimmed === '') throw new Error(t('common.nameRequiredDot'));
      const id = await createPerson({ name: trimmed });
      onCreated(id);
      setSuccess(
        t('common.addedEditLater'),
      );
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('people.add')}>
      <div className="modal-body">
        {success !== null && <div className="tx-success">{success}</div>}
        {error !== null && <div className="form-error">{error}</div>}

        <FloatingInput
          id="qa-person-name"
          label={t('common.name')}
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
  );
}