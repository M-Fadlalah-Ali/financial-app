import { t } from '../i18n';
import { Modal } from './Modal';

export interface ChoiceOption {
  label: string;
  value: string;
  danger?: boolean;
}

interface Props {
  open: boolean;
  message?: string;
  options: ChoiceOption[];
  cancelLabel?: string;
  onChoose: (value: string) => void;
  onCancel: () => void;
}

export function ChoiceDialog({
  open,
  message,
  options,
  cancelLabel = t('common.cancel'),
  onChoose,
  onCancel,
}: Props) {
  return (
    <Modal open={open} onClose={onCancel}>
      <div className="modal-body">
        {message !== undefined && (
          <p style={{ margin: 0, fontSize: 15 }}>{message}</p>
        )}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            marginTop: message !== undefined ? 16 : 0,
          }}
        >
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`modal-btn${opt.danger ? ' danger' : ' primary'}`}
              onClick={() => onChoose(opt.value)}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}