import {t, tParams, resolveServiceError} from '../i18n';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Currency,
  FinancialEvent,
  FinancialPlan,
  Person,
  PlanPayment,
  Wallet,
} from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { AmountField } from '../components/AmountField';
import { InlineWarning } from '../components/InlineWarning';
import { Modal } from '../components/Modal';
import { PlanDialog } from '../components/PlanDialog';
import { PlanPaymentActionsDialog } from '../components/PlanPaymentActionsDialog';
import { PlanPaymentDialog } from '../components/PlanPaymentDialog';
import { PlanSettlementDialog } from '../components/PlanSettlementDialog';
import {
  addPlanPayment,
  archivePlan,
  cancelClosure,
  cancelSettlement,
  closePlan,
  deletePlan,
  freezePlan,
  getPlan,
  payPlanRemaining,
  regenerateAutoPayments,
  unarchivePlan,
  unfreezePlan,
} from '../../services/planService';
import { toStoredAmount } from '../../domain/mathService';
import { useConfirm } from '../hooks/useConfirm';
import { useChoice } from '../hooks/useChoice';
import { useAlert } from '../hooks/useAlert';
import { parseAmountInput } from '../utils/amountInput';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import '../styles/plans.css';

interface Props {
  planId: number;
  onBack?: () => void;
}

const TYPE_LABELS = (key: FinancialPlan['type']): string => ({
  installment: t('templates.installment'),
  association: t('templates.association'),
  project: t('templates.project'),
  rent: t('templates.rent'),
  saving: t('templates.saving'),
})[key];

const STATUS_LABELS = (
  key: 'active' | 'frozen' | 'completed',
): string => ({
  active: t('common.activeF'),
  frozen: t('plan.frozenF'),
  completed: t('plan.completedF'),
})[key];

type PaymentDisplayStatus =
  | 'executed'
  | 'deferred'
  | 'overdue'
  | 'expected';

function paymentStatus(
  p: PlanPayment,
  today: string,
): PaymentDisplayStatus {
  if (p.financialEventId !== undefined) return 'executed';
  if (p.isDeferred) return 'deferred';
  if (p.expectedDate < today) return 'overdue';
  return 'expected';
}

const PAYMENT_STATUS_LABELS = (key: PaymentDisplayStatus): string => ({
  executed: t('plan.executedF'),
  deferred: t('plan.deferredF'),
  overdue: t('plan.overdueF'),
  expected: t('plan.expectedF'),
})[key];

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function PlanDetailsScreen({ planId, onBack }: Props) {
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [actionsPaymentId, setActionsPaymentId] = useState<number | null>(
    null,
  );
  const [execOpen, setExecOpen] = useState(false);
  const [execPaymentId, setExecPaymentId] = useState<number | null>(null);
  const [settlementOpen, setSettlementOpen] = useState(false);

  // 2.14.0 (ع2) — إضافة دفعة في الخطة اليدوية.
  const [addPayOpen, setAddPayOpen] = useState(false);
  const [addPayDate, setAddPayDate] = useState(todayISO());
  const [addPayAmount, setAddPayAmount] = useState('');
  const [addPayBusy, setAddPayBusy] = useState(false);
  const [addPayError, setAddPayError] = useState<string | null>(null);

  const { confirm, confirmElement } = useConfirm();
  const { choose, choiceElement } = useChoice();
  const { alert, alertElement } = useAlert();

  const data = useLiveQuery(async () => {
    const [plan, payments, currencies, wallets, people, events] =
      await Promise.all([
        db.table('financialPlans').get(planId) as Promise<
          FinancialPlan | undefined
        >,
        db
          .table('planPayments')
          .where('planId')
          .equals(planId)
          .toArray() as Promise<PlanPayment[]>,
        db.table('currencies').toArray() as Promise<Currency[]>,
        db.table('wallets').toArray() as Promise<Wallet[]>,
        db.table('people').toArray() as Promise<Person[]>,
        db.table('financialEvents').toArray() as Promise<
          FinancialEvent[]
        >,
      ]);
    return { plan, payments, currencies, wallets, people, events };
  }, [planId]);

  const currencyById = useMemo(() => {
    const m = new Map<number, Currency>();
    if (data) for (const c of data.currencies) m.set(c.id, c);
    return m;
  }, [data]);

  const walletById = useMemo(() => {
    const m = new Map<number, Wallet>();
    if (data) for (const w of data.wallets) m.set(w.id, w);
    return m;
  }, [data]);

  const personById = useMemo(() => {
    const m = new Map<number, Person>();
    if (data) for (const p of data.people) m.set(p.id, p);
    return m;
  }, [data]);

  const eventById = useMemo(() => {
    const m = new Map<number, FinancialEvent>();
    if (data) for (const e of data.events) m.set(e.id, e);
    return m;
  }, [data]);

  const openActions = (paymentId: number) => {
    setActionsPaymentId(paymentId);
    setActionsOpen(true);
  };

  const closeActions = () => {
    setActionsOpen(false);
    setActionsPaymentId(null);
  };

  const openExecute = (paymentId: number) => {
    setActionsOpen(false);
    setActionsPaymentId(null);
    setExecPaymentId(paymentId);
    setExecOpen(true);
  };

  const closeExecute = () => {
    setExecOpen(false);
    setExecPaymentId(null);
  };

  const handleArchive = async () => {
    if (!data?.plan) return;
    // 2.30.0 (رفع الحجر بأمر المالك «نعم»): تأكيد باسم الخطة بنص موحّد،
    // وزر «تراجع» هو افتراضي نافذة التأكيد. الخطة النشطة يُذكَّر بأنها
    // ستُجمَّد تلقائياً (archivePlan يفعل ذلك).
    const ok = await confirm({
      message: tParams(
        data.plan.status === 'active' ? 'plan.archiveConfirmActive' : 'plan.archiveConfirmF',
        { name: data.plan.name },
      ),
      confirmLabel: t('common.archive'),
    });
    if (!ok) return;
    try {
      await archivePlan(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleUnarchive = async () => {
    try {
      await unarchivePlan(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleFreeze = async () => {
    try {
      await freezePlan(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleUnfreeze = async () => {
    const choice = await choose({
      message: t('plan.choosePaymentAction'),
      options: [
        {
          label: t('plan.keepDates'),
          value: 'keep-dates',
        },
        {
          label: t('plan.dateShift'),
          value: 'shift-dates',
        },
      ],
    });
    if (choice === null) return;
    try {
      await unfreezePlan(
        planId,
        choice === 'keep-dates' ? 'keep-dates' : 'shift-dates',
      );
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleRegenerate = async () => {
    if (!data?.plan) return;
    const ok = await confirm({
      message:
        t('plan.rescheduleConfirmQ'),
      confirmLabel: t('plan.reschedule'),
      danger: true,
    });
    if (!ok) return;
    try {
      await regenerateAutoPayments(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  // 2.14.0 (ع2) — إلحاق دفعة بالخطة اليدوية مع اشتقاق الإجمالي من المجموع.
  const handleAddPayment = async () => {
    setAddPayBusy(true);
    setAddPayError(null);
    try {
      const cleaned = parseAmountInput(addPayAmount).trim();
      if (addPayDate === '' || cleaned === '') {
        throw new Error(t('plan.eachNeedsDot'));
      }
      const stored = toStoredAmount(cleaned);
      if (stored <= 0) {
        throw new Error(t('plan.paymentAmountPositiveDot'));
      }
      await addPlanPayment(planId, {
        expectedDate: addPayDate,
        expectedAmountStored: stored,
      });
      setAddPayOpen(false);
      setAddPayAmount('');
      setAddPayDate(todayISO());
    } catch (e) {
      setAddPayError(
        e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      );
    } finally {
      setAddPayBusy(false);
    }
  };

  const handleClose = async () => {
    const ok = await confirm({
      message:
        t('plan.closeConfirm'),
      confirmLabel: t('plan.close'),
    });
    if (!ok) return;
    try {
      await closePlan(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleCancelSettlement = async () => {
    const ok = await confirm({
      message:
        t('plan.unsettleConfirm'),
      confirmLabel: t('plan.unsettle'),
    });
    if (!ok) return;
    try {
      await cancelSettlement(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleCancelClosure = async () => {
    const ok = await confirm({
      message:
        t('plan.reopenConfirm'),
      confirmLabel: t('plan.reopen'),
    });
    if (!ok) return;
    try {
      await cancelClosure(planId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      message: t('plan.deleteConfirm'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await deletePlan(planId);
      onBack?.();
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  if (!data || !data.plan) {
    return (
      <div className="main-screen">
        <ScreenHeader title={t('plan.details')} onBack={onBack} />
        <div className="main-body">
          <div className="event-empty">{t('plan.notFoundDot')}</div>
        </div>
      </div>
    );
  }

  const { plan, payments } = data;
  const currency = currencyById.get(plan.currencyId);
  const dp = currency?.decimalPlaces ?? 2;
  const sym = currency?.symbol ?? currency?.code ?? '';

  const executedAmount = payments.reduce((acc, p) => {
    if (p.financialEventId === undefined) return acc;
    const ev = eventById.get(p.financialEventId);
    if (!ev) return acc;
    const src = ev.sourceWalletId
      ? walletById.get(ev.sourceWalletId)
      : undefined;
    const dst = ev.destinationWalletId
      ? walletById.get(ev.destinationWalletId)
      : undefined;
    if (src && src.currencyId === plan.currencyId) return acc + ev.amount;
    if (dst && dst.currencyId === plan.currencyId) {
      return acc + (ev.destinationAmount ?? ev.amount);
    }
    return acc + (ev.destinationAmount ?? ev.amount);
  }, 0);

  const progressRatio =
    plan.totalAmount > 0
      ? Math.min(1, executedAmount / plan.totalAmount)
      : 0;
  const progressPct = Math.round(progressRatio * 100);

  const today = todayISO();
  const sortedPayments = [...payments].sort((a, b) => {
    const d = a.expectedDate.localeCompare(b.expectedDate);
    if (d !== 0) return d;
    return a.id - b.id;
  });

  const executedCount = payments.filter(
    (p) => p.financialEventId !== undefined,
  ).length;

  const srcWallet =
    plan.walletSourceId !== undefined
      ? walletById.get(plan.walletSourceId)
      : undefined;
  const dstWallet =
    plan.walletTargetId !== undefined
      ? walletById.get(plan.walletTargetId)
      : undefined;
  const person =
    plan.personId !== undefined
      ? personById.get(plan.personId)
      : undefined;

  const canDelete = executedCount === 0;
  const isFrozen = plan.status === 'frozen';
  const isArchived = plan.isArchived;

  const allPaymentsExecuted =
    payments.length > 0 && executedCount === payments.length;

  const hasDeviation =
    plan.status === 'active' &&
    payments.length > 0 &&
    (executedAmount > plan.totalAmount ||
      (allPaymentsExecuted && executedAmount < plan.totalAmount));

  const showSettlementButton =
    !isArchived && plan.status === 'active' && hasDeviation;

  const pendingPayments = payments.filter(
    (p) => p.financialEventId === undefined,
  );
  const pendingCount = pendingPayments.length;
  const pendingSum = pendingPayments.reduce(
    (acc, p) => acc + p.expectedAmount,
    0,
  );

  // ب7: زر «سداد المتبقي وإتمام الخطة» — يظهر بعد تنفيذ بعض الدفعات
  // مع وجود دفعات متبقية، وما لم يتجاوز المنفَّذ الإجمالي (حالتها التسوية).
  const showPayRemaining =
    !isArchived &&
    plan.status === 'active' &&
    executedCount > 0 &&
    pendingCount > 0 &&
    executedAmount <= plan.totalAmount;

  const handlePayRemaining = async () => {
    const ok = await confirm({
      message: tParams('plan.payRestConfirm', {
                count: pendingCount,
                sum: formatAmount(pendingSum, dp),
                sym,
              }),
      confirmLabel: t('plan.payRest'),
    });
    if (!ok) return;
    try {
      await payPlanRemaining(planId);
      const updated = await getPlan(planId);
      await alert({
        message:
          updated?.status === 'completed'
            ? t('plan.restPaidCompletedDot')
            : t('plan.restPaidDot'),
      });
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    }
  };

  const hasSettlement =
    plan.status === 'completed' && plan.settlementAmount !== undefined;
  const hasClosure =
    plan.status === 'completed' && plan.settlementAmount === undefined;

  return (
    <>
      <div className="main-screen">
        <ScreenHeader title={t('plan.details')} onBack={onBack} />

        <div className="main-body">
          <div className="debt-details-card">
            <div className="debt-details-header">
              <span className="debt-person-name">{plan.name}</span>
              <span className="debt-type-badge">
                {TYPE_LABELS(plan.type)}
              </span>
              {plan.isArchived ? (
                <span className="debt-status-tag">{t('common.archivedM')}</span>
              ) : (
                <span className="debt-status-tag">
                  {STATUS_LABELS(plan.status)}
                </span>
              )}
              {hasDeviation && (
                <span className="plan-settlement-badge">
                  {t('plan.needsSettlement')}
                </span>
              )}
            </div>

            {plan.scheduleMethod === 'manual' && (
              <div className="plan-manual-hint">
                {t('plan.manualFull2')}
              </div>
            )}

            <div className="debt-details-row">
              <span className="debt-details-label">{t('common.totalAmount')}</span>
              <span className="debt-details-value">
                {formatAmount(plan.totalAmount, dp)} {sym}
              </span>
            </div>

            <div className="debt-details-row">
              <span className="debt-details-label">{t('plan.executed')}</span>
              <span className="debt-details-value">
                {formatAmount(executedAmount, dp)} {sym}
              </span>
            </div>

            <div className="plan-progress">
              <div className="plan-progress-bar">
                <div
                  className="plan-progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="plan-progress-text">
                {tParams('common.xOfY', { x: executedCount, y: payments.length })}
              </span>
            </div>

            {hasSettlement && plan.settlementAmount !== undefined && (
              <div className="debt-details-row">
                <span className="debt-details-label">
                  {t('tx.adjustAmount')}
                </span>
                <span className="debt-details-value">
                  {formatAmount(
                    Math.abs(plan.settlementAmount),
                    dp,
                  )}{' '}
                  {sym}
                  {plan.settlementAmount > 0 ? t('plan.writeOffSuffix') : t('plan.surplusSuffix')}
                </span>
              </div>
            )}

            {hasSettlement && plan.settlementNote && (
              <div className="debt-details-row">
                <span className="debt-details-label">
                  {t('tx.adjustNote')}
                </span>
                <span className="debt-details-value debt-details-notes">
                  {plan.settlementNote}
                </span>
              </div>
            )}

            {srcWallet && (
              <div className="debt-details-row">
                <span className="debt-details-label">
                  {t('tx.sourceWallet')}
                </span>
                <span className="debt-details-value">
                  {srcWallet.name}
                </span>
              </div>
            )}

            {dstWallet && (
              <div className="debt-details-row">
                <span className="debt-details-label">
                  {t('tx.targetWallet')}
                </span>
                <span className="debt-details-value">
                  {dstWallet.name}
                </span>
              </div>
            )}

            {person && (
              <div className="debt-details-row">
                <span className="debt-details-label">
                  {t('common.personOrEntity')}
                </span>
                <span className="debt-details-value">{person.name}</span>
              </div>
            )}

            {plan.notes && (
              <div className="debt-details-row">
                <span className="debt-details-label">{t('common.notes')}</span>
                <span className="debt-details-value debt-details-notes">
                  {plan.notes}
                </span>
              </div>
            )}
          </div>

          <div className="settings-section-title">{t('plan.payments')}</div>

          {sortedPayments.length === 0 ? (
            <div className="event-empty">{t('plan.noPaymentsDot')}</div>
          ) : (
            <div className="payments-list">
              {sortedPayments.map((p) => {
                const status = paymentStatus(p, today);
                const ev =
                  p.financialEventId !== undefined
                    ? eventById.get(p.financialEventId)
                    : undefined;
                const actualAmount = ev
                  ? (ev.destinationAmount ?? ev.amount)
                  : undefined;

                return (
                  <div
                    key={p.id}
                    className="payment-row"
                    onClick={() => openActions(p.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="payment-row-main">
                      <div className="payment-row-date">
                        {formatDateDisplay(p.expectedDate)}
                      </div>
                      <div className="payment-row-amount">
                        {formatAmount(p.expectedAmount, dp)} {sym}
                      </div>
                    </div>
                    <div className="payment-row-sub">
                      <span>{PAYMENT_STATUS_LABELS(status)}</span>
                      {ev && actualAmount !== undefined && (
                        <span>
                          {' '}
                          — {formatAmount(actualAmount, dp)} {sym}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!isArchived && !isFrozen && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={() => setPlanDialogOpen(true)}
              >
                {t('plan.editThe')}
              </button>
            </div>
          )}

          {!isArchived &&
            !isFrozen &&
            plan.status === 'active' &&
            plan.scheduleMethod === 'auto' && (
              <div className="debt-actions">
                <button
                  type="button"
                  className="modal-btn"
                  onClick={handleRegenerate}
                >
                  {t('plan.reschedule')}
                </button>
              </div>
            )}

          {/* 2.14.0 (ع2) — إدارة الدفعات اليدوية من شاشة التفاصيل. */}
          {!isArchived &&
            !isFrozen &&
            plan.status === 'active' &&
            plan.scheduleMethod === 'manual' && (
              <div className="debt-actions">
                <button
                  type="button"
                  className="modal-btn"
                  onClick={() => setAddPayOpen(true)}
                >
                  {t('plan.addPayment')}
                </button>
              </div>
            )}

          {showSettlementButton && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={() => setSettlementOpen(true)}
              >
                {t('tx.adjustment')}
              </button>
              <button
                type="button"
                className="modal-btn"
                onClick={handleClose}
              >
                {t('common.close')}
              </button>
            </div>
          )}

          {showPayRemaining && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handlePayRemaining}
              >
                {t('plan.payRestComplete')}
              </button>
            </div>
          )}

          {!isArchived && plan.status === 'active' && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handleFreeze}
              >
                {t('plan.freeze')}
              </button>
              <button
                type="button"
                className="modal-btn"
                onClick={handleArchive}
              >
                {t('common.archive')}
              </button>
            </div>
          )}

          {!isArchived && plan.status === 'frozen' && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handleUnfreeze}
              >
                {t('plan.unfreeze')}
              </button>
              <button
                type="button"
                className="modal-btn"
                onClick={handleArchive}
              >
                {t('common.archive')}
              </button>
            </div>
          )}

          {!isArchived && plan.status === 'completed' && (
            <div className="debt-actions">
              {hasSettlement && (
                <button
                  type="button"
                  className="modal-btn"
                  onClick={handleCancelSettlement}
                >
                  {t('plan.unsettle')}
                </button>
              )}
              {hasClosure && (
                <button
                  type="button"
                  className="modal-btn"
                  onClick={handleCancelClosure}
                >
                  {t('plan.reopen')}
                </button>
              )}
            </div>
          )}

          {!isArchived && plan.status === 'completed' && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handleArchive}
              >
                {t('common.archive')}
              </button>
            </div>
          )}

          {isArchived && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handleUnarchive}
              >
                {t('common.unarchive')}
              </button>
            </div>
          )}

          {canDelete && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handleDelete}
              >
                {t('plan.deleteThe')}
              </button>
            </div>
          )}
        </div>
      </div>

      <PlanDialog
        open={planDialogOpen}
        planId={planId}
        onClose={() => setPlanDialogOpen(false)}
      />

     <PlanSettlementDialog
        open={settlementOpen}
        planId={planId}
        currencySymbol={sym}
        currencyDecimalPlaces={dp}
        settlementAmountStored={plan.totalAmount - executedAmount}
        onClose={() => setSettlementOpen(false)}
      />

      <PlanPaymentActionsDialog
        open={actionsOpen}
        paymentId={actionsPaymentId}
        onClose={closeActions}
        onExecute={openExecute}
        onEdit={openExecute}
      />

      {execPaymentId !== null && (
        <PlanPaymentDialog
          open={execOpen}
          planPaymentId={execPaymentId}
          onClose={closeExecute}
        />
      )}

      {/* 2.14.0 (ع2) — نافذة إضافة دفعة للخطة اليدوية. */}
      <Modal
        open={addPayOpen}
        onClose={() => setAddPayOpen(false)}
        title={t('plan.addPayment')}
      >
        <div className="modal-body">
          <div className="tx-form">
            {addPayError !== null && (
              <InlineWarning>{addPayError}</InlineWarning>
            )}
            <InlineWarning>
              {t('plan.appendLine')} {t('plan.appendLine2')}
            </InlineWarning>
            <div className="tx-date-row">
              <div className="tx-date-input-wrapper">
                <input
                  type="date"
                  value={addPayDate}
                  onChange={(e) =>
                    e.target.value && setAddPayDate(e.target.value)
                  }
                  className="tx-date-input"
                  onClick={(e) => {
                    const input = e.currentTarget;
                    if ('showPicker' in input) {
                      try {
                        input.showPicker();
                      } catch {
                        // بعض المتصفحات ترفض showPicker قبل تفاعل المستخدم
                      }
                    }
                  }}
                />
                <span className="tx-date-input-label">
                  {formatDateDisplay(addPayDate)}
                </span>
              </div>
            </div>
            <div className="tx-amount-row">
              <AmountField
                id="plan-add-payment-amount"
                label={t('plan.paymentAmount')}
                value={addPayAmount}
                onValueChange={setAddPayAmount}
              />
              {sym && <span className="tx-currency-suffix">{sym}</span>}
            </div>
          </div>
        </div>

        {addPayError !== null && (
          <div className="modal-error-bar">
            <InlineWarning>{addPayError}</InlineWarning>
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleAddPayment}
            disabled={addPayBusy}
          >
            {addPayBusy ? '...' : t('common.save')}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={() => setAddPayOpen(false)}
            disabled={addPayBusy}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Modal>

      {confirmElement}
      {choiceElement}
      {alertElement}
    </>
  );
}