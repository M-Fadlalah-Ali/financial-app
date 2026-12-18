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
            throw new Error('يجب اختيار تاريخ.');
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="خيارات الدفعة">
      <div className="modal-body">
        {error !== null && <InlineWarning>{error}</InlineWarning>}

        {isFrozen && (
          <InlineWarning>
            {plan.isArchived
              ? 'الخطة مؤرشفة. لا يمكن إجراء أي عملية.'
              : 'هذه الخطة مجمَّدة. للتعامل مع الدفعات، يُرجى إلغاء التجميد أولاً.'}
          </InlineWarning>
        )}

        {!isFrozen && !isExecuted && action === 'idle' && (
          <div className="ppa-actions">
            <button
              type="button"
              className="modal-btn primary"
              onClick={() => onExecute(payment.id)}
            >
              تنفيذ
            </button>
            <button
              type="button"
              className="modal-btn"
              onClick={() => setAction('deferring')}
            >
              {payment.isDeferred ? 'إلغاء التأجيل' : 'تأجيل'}
            </button>
            <button
              type="button"
              className="modal-btn"
              onClick={() => onEdit(payment.id)}
            >
              تعديل
            </button>
            {/* 2.14.0 (ع2) — الحذف اليدوي للدفعات غير المنفَّذة
                في الخطط اليدوية حصراً؛ التلقائية تجدولها بإعادة الجدولة. */}
            {plan.scheduleMethod === 'manual' && (
              <button
                type="button"
                className="modal-btn"
                onClick={() => setAction('confirming-manual-delete')}
              >
                حذف الدفعة
              </button>
            )}
          </div>
        )}

        {!isFrozen &&
          !isExecuted &&
          action === 'confirming-manual-delete' && (
            <>
              <InlineWarning>
                ستُحذف الدفعة غير المنفَّذة من الجدولة اليدوية،
                ويصبح المبلغ الإجمالي مجموع الدفعات الباقية.
                لا يمكن التراجع.
              </InlineWarning>
              <div className="ppa-actions">
                <button
                  type="button"
                  className="modal-btn primary"
                  onClick={handleDeleteUnexecuted}
                  disabled={busy}
                >
                  {busy ? '...' : 'تأكيد الحذف'}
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
                  رجوع
                </button>
              </div>
            </>
          )}

        {!isFrozen && !isExecuted && action === 'deferring' && (
          <>
            {!payment.isDeferred && (
              <InlineWarning>
                {`التأجيل ينقل الدفعة إلى ما بعد آخر دفعة في الجدول، بمقدار إيقاع الخطة.`}
              </InlineWarning>
            )}
            {payment.isDeferred && (
              <div className="form-select">
                <label className="form-select-label">
                  وحدة التأجيل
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
                  <option value="day">يوم</option>
                  <option value="week">أسبوع</option>
                  <option value="month">شهر</option>
                  <option value="quarter">ربع سنة</option>
                  <option value="custom">تاريخ مخصص</option>
                </select>
              </div>
            )}

            {payment.isDeferred && deferUnit === 'custom' && (
              <div className="form-select">
                <label className="form-select-label">
                  التاريخ المخصص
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
                {busy ? '...' : 'تنفيذ'}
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
                رجوع
              </button>
            </div>
          </>
        )}

        {!isFrozen && isExecuted && action === 'idle' && (
          <>
            <InlineWarning>
              الدفعة منفَّذة. يمكنك تعديلها من شاشة الخطة، أو التراجع
              عن التنفيذ بحذفها.
            </InlineWarning>
            <div className="ppa-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={() => onEdit(payment.id)}
              >
                تعديل
              </button>
              <button
                type="button"
                className="modal-btn"
                onClick={() =>
                  setAction('confirming-unexecute-delete')
                }
              >
                حذف الدفعة
              </button>
            </div>
          </>
        )}

        {!isFrozen &&
          isExecuted &&
          action === 'confirming-unexecute-delete' && (
            <>
              <InlineWarning>
                ستُلغى دفعة الخطة المرتبطة. لا يمكن التراجع.
              </InlineWarning>
              <div className="ppa-actions">
                <button
                  type="button"
                  className="modal-btn primary"
                  onClick={handleDeleteExecuted}
                  disabled={busy}
                >
                  {busy ? '...' : 'تأكيد الحذف'}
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
                  رجوع
                </button>
              </div>
            </>
          )}
      </div>
    </Modal>
  );
}