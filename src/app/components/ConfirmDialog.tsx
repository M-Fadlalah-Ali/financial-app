import { t } from '../i18n';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * زر التراجع الافتراضي «تراجع» (2.30.0 — بأمر المالك: «نعم للتوحيد»): كل
 * نافذة تأكيد تسأل «أنفّذ الأمر؟» فزرها الثاني يرجع عن الأمر. أما «إلغاء»
 * فتبقى لنوافذ النماذج (إغلاق النموذج) وحوار الخيار (لا خيار).
 */
export function ConfirmDialog({
  open,
  message,
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.revert'),
  danger = false,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal open={open} onClose={onCancel}>
      <div className="modal-body">
        <p style={{ margin: 0, fontSize: 15 }}>{message}</p>
      </div>
      <div className="modal-footer">
        <button
          type="button"
          className={`modal-btn${danger ? ' danger' : ' primary'}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          className="modal-btn secondary"
          onClick={onCancel}
        >
          {cancelLabel}
        </button>
      </div>
    </Modal>
  );
}