import {t, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import { settlePlan } from '../../services/planService';
import { FloatingInput } from './FloatingInput';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import { formatAmount } from '../utils/format';
import '../styles/transaction.css';

interface Props {
  open: boolean;
  planId: number;
  currencySymbol: string;
  currencyDecimalPlaces: number;
  /** signed: positive = shortfall (حسم), negative = surplus (زيادة). */
  settlementAmountStored: number;
  onClose: () => void;
}

export function PlanSettlementDialog({
  open,
  planId,
  currencySymbol,
  currencyDecimalPlaces,
  settlementAmountStored,
  onClose,
}: Props) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null && JSON.stringify({ note }) !== baseline;

  useEffect(() => {
    if (!open) return;
    setNote('');
    setError(null);
    setBusy(false);
    setBaseline(JSON.stringify({ note: '' }));
  }, [open]);

  const isShortfall = settlementAmountStored > 0;
  const absAmount = Math.abs(settlementAmountStored);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      await settlePlan(
        planId,
        settlementAmountStored,
        note.trim() || undefined,
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} dirty={dirty} title={t('plan.settle')}>
      <div className="modal-body">
        <div className="tx-form">
          <div className="pp-summary">
            <span className="pp-summary-label">
              {isShortfall ? t('plan.shortfallLabel') : t('plan.surplusLabel')}
            </span>
            <span className="pp-summary-value">
              {formatAmount(absAmount, currencyDecimalPlaces)}{' '}
              {currencySymbol}
            </span>
          </div>

          <FloatingInput
            id="settlement-note"
            label={t('common.noteOptional')}
            value={note}
            onChange={setNote}
          />
        </div>
      </div>

      {error !== null && (
        <div className="modal-error-bar">
          <InlineWarning>{error}</InlineWarning>
        </div>
      )}

      <div className="modal-footer">
        <button
          type="button"
          className="modal-btn primary"
          onClick={handleSave}
          disabled={busy}
        >
          {busy ? '...' : t('tx.adjustment')}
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