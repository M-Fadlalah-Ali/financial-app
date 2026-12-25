import {t, resolveServiceError} from '../i18n';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { FinancialPlan, PlanPayment } from '../../db/types';
import {
  deferPayment,
  deletePlanPayment,
  undeferPayment,
  deleteExecutedPayment,
} from '../../services/planService';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import '../styles/plans.css';

interface Props {
  open: boolean;
  paymentId: number | null;
  onClose: () => void;
  onExecute: (paymentId: number) => void;
  onEdit: (paymentId: number) => void;
}

type Action =
  | 'idle'
  | 'deferring'
  | 'confirming-unexecute-delete'
  | 'confirming-manual-delete';

export function PlanPaymentActionsDialog({
  open,
  paymentId,
  onClose,
  onExecute,
  onEdit,
}: Props) {
  const payment: PlanPayment | undefined = useLiveQuery(
    async () => {
      if (paymentId === null) return undefined;
      return db.table('planPayments').get(paymentId);
    },
    [paymentId],
  );

  const plan: FinancialPlan | undefined = useLiveQuery(
    async () => {
      if (!payment) return undefined;
      return db.table('financialPlans').get(payment.planId);
    },
    [payment?.planId],
  );

  const [action, setAction] = useState<Action>('idle');
  const [deferUnit, setDeferUnit] = useState<
    'day' | 'week' | 'month' | 'quarter' | 'custom'
  >('day');
  const [deferCustomDate, setDeferCustomDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2): نموذج
  // التأجيل وحده فيه إدخال يُضيع بلمسة خارج النافذة (الوحدة والتاريخ
  // المخصص)، فالحراسة تخصّه دون قوائم الأزرار.
  const dirty =
    action === 'deferring' &&
    payment?.isDeferred === true &&
    (deferUnit !== 'day' || deferCustomDate !== '');

  if (!open || !payment || !plan) return null;

  const isExecuted = payment.financialEventId !== undefined;
  const isFrozen = plan.status === 'frozen' || plan.isArchived;

  const handleDefer = async () => {
    setBusy(true);
    setError(null);
    try {
      if (payment.isDeferred) {
        let newDate: string;
        if (deferUnit === 'custom') {
          if (deferCustomDate === '') {
            throw new Error(t('plan.chooseDateDot'));
          }
          newDate = deferCustomDate;
        } else {
          const days =
            deferUnit === 'day'
              ? 1
              : deferUnit === 'week'
              ? 7
              : deferUnit === 'month'
              ? 30
              : 90;
          const d = new Date();
          d.setDate(d.getDate() + days);
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          newDate = `${y}-${m}-${day}`;
        }
        await undeferPayment(payment.id, newDate);
      } else {
        await deferPayment(payment.id);
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExecuted = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteExecutedPayment(payment.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  // 2.14.0 (ع2) — حذف دفعة غير منفَّذة في خطة يدوية مع إعادة اشتقاق الإجمالي.
  const handleDeleteUnexecuted = async () => {
    setBusy(true);
    setError(null);
    try {
      await deletePlanPayment(payment.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} dirty={dirty} title={t('plan.paymentOptions')}>
      <div className="modal-body">
        {error !== null && <InlineWarning>{error}</InlineWarning>}

        {isFrozen && (
          <InlineWarning>
            {plan.isArchived
              ? t('plan.archivedLockedDot')
              : t('plan.frozenHintDot')}
          </InlineWarning>
        )}

        {!isFrozen && !isExecuted && action === 'idle' && (
          <div className="ppa-actions">
            <button
              type="button"
              className="modal-btn primary"
              onClick={() => onExecute(payment.id)}
            >
              {t('common.execute')}
            </button>
            <button
              type="button"
              className="modal-btn"
              onClick={() => setAction('deferring')}
            >
              {payment.isDeferred ? t('plan.undefer') : t('plan.defer')}
            </button>
            <button
              type="button"
              className="modal-btn"
              onClick={() => onEdit(payment.id)}
            >
              {t('common.edit')}
            </button>
            {/* 2.14.0 (ع2) — الحذف اليدوي للدفعات غير المنفَّذة
                في الخطط اليدوية حصراً؛ التلقائية تجدولها بإعادة الجدولة. */}
            {plan.scheduleMethod === 'manual' && (
              <button
                type="button"
                className="modal-btn"
                onClick={() => setAction('confirming-manual-delete')}
              >
                {t('plan.deletePayment')}
              </button>
            )}
          </div>
        )}

        {!isFrozen &&
          !isExecuted &&
          action === 'confirming-manual-delete' && (
            <>
              <InlineWarning>
                {t('plan.deleteUnexecutedLine')} {t('plan.deleteUnexecutedLine2')} {t('common.cannotUndo')}
              </InlineWarning>
              <div className="ppa-actions">
                <button
                  type="button"
                  className="modal-btn primary"
                  onClick={handleDeleteUnexecuted}
                  disabled={busy}
                >
                  {busy ? '...' : t('common.confirmDelete')}
                </button>
                <button
                  type="button"
                  className="modal-btn secondary"
                  onClick={() => {
                    setAction('idle');
                    setError(null);
                  }}
                  disabled={busy}
                >
                  {t('common.back')}
                </button>
              </div>
            </>
          )}

        {!isFrozen && !isExecuted && action === 'deferring' && (
          <>
            {!payment.isDeferred && (
              <InlineWarning>
                {t('plan.deferHintFull')}
              </InlineWarning>
            )}
            {payment.isDeferred && (
              <div className="form-select">
                <label className="form-select-label">
                  {t('plan.deferUnit')}
                </label>
                <select
                  value={deferUnit}
                  onChange={(e) =>
                    setDeferUnit(
                      e.target.value as
                        | 'day'
                        | 'week'
                        | 'month'
                        | 'quarter'
                        | 'custom',
                    )
                  }
                >
                  <option value="day">{t('common.day')}</option>
                  <option value="week">{t('common.week')}</option>
                  <option value="month">{t('common.month')}</option>
                  <option value="quarter">{t('common.quarter')}</option>
                  <option value="custom">{t('common.customDate')}</option>
                </select>
              </div>
            )}

            {payment.isDeferred && deferUnit === 'custom' && (
              <div className="form-select">
                <label className="form-select-label">
                  {t('common.customDate2')}
                </label>
                <input
                  type="date"
                  value={deferCustomDate}
                  onChange={(e) => setDeferCustomDate(e.target.value)}
                  style={{
                    padding: 12,
                    border: '1px solid var(--color-border)',
                    borderRadius: 6,
                    background: 'transparent',
                    color: 'inherit',
                    font: 'inherit',
                  }}
                />
              </div>
            )}

            <div className="ppa-actions">
              <button
                type="button"
                className="modal-btn primary"
                onClick={handleDefer}
                disabled={busy}
              >
                {busy ? '...' : t('common.execute')}
              </button>
              <button
                type="button"
                className="modal-btn secondary"
                onClick={() => {
                  setAction('idle');
                  setError(null);
                }}
                disabled={busy}
              >
                {t('common.back')}
              </button>
            </div>
          </>
        )}

        {!isFrozen && isExecuted && action === 'idle' && (
          <>
            <InlineWarning>
              {t('plan.executedEditLine')} {t('plan.executedEditLine2')}
            </InlineWarning>
            <div className="ppa-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={() => onEdit(payment.id)}
              >
                {t('common.edit')}
              </button>
              <button
                type="button"
                className="modal-btn"
                onClick={() =>
                  setAction('confirming-unexecute-delete')
                }
              >
                {t('plan.deletePayment')}
              </button>
            </div>
          </>
        )}

        {!isFrozen &&
          isExecuted &&
          action === 'confirming-unexecute-delete' && (
            <>
              <InlineWarning>
                {t('plan.paymentCancelledDot')}
              </InlineWarning>
              <div className="ppa-actions">
                <button
                  type="button"
                  className="modal-btn primary"
                  onClick={handleDeleteExecuted}
                  disabled={busy}
                >
                  {busy ? '...' : t('common.confirmDelete')}
                </button>
                <button
                  type="button"
                  className="modal-btn secondary"
                  onClick={() => {
                    setAction('idle');
                    setError(null);
                  }}
                  disabled={busy}
                >
                  {t('common.back')}
                </button>
              </div>
            </>
          )}
      </div>
    </Modal>
  );
}