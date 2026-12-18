import { t } from '../i18n';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

export function AlertDialog({
  open,
  message,
  confirmLabel = t('common.ok'),
  onConfirm,
}: Props) {
  return (
    <Modal open={open} onClose={onConfirm}>
      <div className="modal-body">
        <p style={{ margin: 0, fontSize: 15 }}>{message}</p>
      </div>
      <div className="modal-footer">
        <button
          type="button"
          className="modal-btn primary"
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}