import {t, tParams, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import type { Person } from '../../db/types';
import {
  archivePerson,
  createPerson,
  deletePerson,
  unarchivePerson,
  updatePerson,
} from '../../services/personService';
import { ConfirmDialog } from './ConfirmDialog';
import { FloatingInput } from './FloatingInput';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  person: Person | null;
  onClose: () => void;
}

type ConfirmKind = 'archive' | 'unarchive' | 'delete' | null;

export function PersonDialog({ open, person, onClose }: Props) {
  const editing = person !== null;

  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);

  useEffect(() => {
    if (!open) return;
    setName(person ? person.name : '');
    setError(null);
  }, [open, person]);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      if (editing && person) {
        await updatePerson(person.id, { name: name.trim() });
      } else {
        await createPerson({ name: name.trim() });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!person || confirmKind === null) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmKind === 'archive') {
        await archivePerson(person.id);
      } else if (confirmKind === 'unarchive') {
        await unarchivePerson(person.id);
      } else if (confirmKind === 'delete') {
        await deletePerson(person.id);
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

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? t('people.edit') : t('people.add')}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <FloatingInput
            id="per-name"
            label={t('common.name')}
            value={name}
            onChange={setName}
          />

          {editing && person && (
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="modal-btn"
                style={{ flex: 1 }}
                onClick={() =>
                  setConfirmKind(person.isArchived ? 'unarchive' : 'archive')
                }
                disabled={busy}
              >
                {person.isArchived ? t('common.unarchive') : t('common.archive')}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                style={{ flex: 1 }}
                onClick={() => setConfirmKind('delete')}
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
            ? tParams('archive.confirmM', { name: person?.name ?? '' })
            : confirmKind === 'unarchive'
            ? t('common.restoreHint')
            : t('common.deleteForeverHint')
        }
        confirmLabel={
          confirmKind === 'archive'
            ? t('common.archive')
            : confirmKind === 'unarchive'
            ? t('common.unarchive')
            : t('common.delete')
        }
        cancelLabel={confirmKind === 'archive' ? t('common.revert') : undefined}
        danger={confirmKind === 'delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}