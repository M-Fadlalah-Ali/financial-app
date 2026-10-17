import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Currency,
  FinancialEvent,
  Person,
  Wallet,
} from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { PaymentDialog } from '../components/PaymentDialog';
import { DebtDialog } from '../components/DebtDialog';
import {
  archiveDebt,
  unarchiveDebt,
  deleteDebt,
} from '../../services/debtService';
import { useConfirm } from '../hooks/useConfirm';
import { useAlert } from '../hooks/useAlert';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import '../styles/debts.css';

interface Props {
  debtId: number;
  onBack?: () => void;
}

export function DebtDetailsScreen({ debtId, onBack }: Props) {
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<
    number | undefined
  >(undefined);
  const [debtDialogOpen, setDebtDialogOpen] = useState(false);

  const { confirm, confirmElement } = useConfirm();
  const { alert, alertElement } = useAlert();

  const data = useLiveQuery(async () => {
    const [debt, payments, currencies, people, wallets] =
      await Promise.all([
        db.table('debts').get(debtId),
        db
          .table('debtPayments')
          .where('debtId')
          .equals(debtId)
          .toArray(),
        db.table('currencies').toArray(),
        db.table('people').toArray(),
        db.table('wallets').toArray(),
      ]);
    const eventIds = payments.map((p) => p.financialEventId);
    const events =
      eventIds.length > 0
        ? await db
            .table('financialEvents')
            .where('id')
            .anyOf(eventIds)
            .toArray()
        : [];
    return { debt, payments, events, currencies, people, wallets };
  }, [debtId]);

  const currencyById = useMemo(() => {
    const m = new Map<number, Currency>();
    if (data) for (const c of data.currencies) m.set(c.id, c);
    return m;
  }, [data]);

  const personById = useMemo(() => {
    const m = new Map<number, Person>();
    if (data) for (const p of data.people) m.set(p.id, p);
    return m;
  }, [data]);

  const walletById = useMemo(() => {
    const m = new Map<number, Wallet>();
    if (data) for (const w of data.wallets) m.set(w.id, w);
    return m;
  }, [data]);

  const eventById = useMemo(() => {
    const m = new Map<number, FinancialEvent>();
    if (data) for (const e of data.events) m.set(e.id, e);
    return m;
  }, [data]);

  const handleOpenAddPayment = () => {
    setEditingPaymentId(undefined);
    setPaymentDialogOpen(true);
  };

  const handleOpenEditPayment = (id: number) => {
    setEditingPaymentId(id);
    setPaymentDialogOpen(true);
  };

  const handleClosePayment = () => {
    setPaymentDialogOpen(false);
    setEditingPaymentId(undefined);
  };

  const handleArchive = async () => {
    const ok = await confirm({
      message:
        'سيُوضع هذا الدين في الأرشيف، يمكنك مراجعته هناك.',
      confirmLabel: 'أرشفة',
    });
    if (!ok) return;
    try {
      await archiveDebt(debtId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? e.message : 'خطأ غير متوقع.',
      });
    }
  };

  const handleUnarchive = async () => {
    try {
      await unarchiveDebt(debtId);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? e.message : 'خطأ غير متوقع.',
      });
    }
  };

  const handleDelete = async () => {
    if (!data) return;

    if (data.payments.length > 0) {
      await alert({
        message:
          'لا يمكن حذف دين مرتبط بدفعات. يمكنك أرشفته بدلاً من ذلك، أو حذف الدفعات أولًا.',
      });
      return;
    }

    const ok = await confirm({
      message: 'سيُحذف هذا الدين نهائياً، هل تريد المتابعة؟',
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteDebt(debtId);
      onBack?.();
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? e.message : 'خطأ غير متوقع.',
      });
    }
  };

  if (!data || !data.debt) {
    return (
      <div className="main-screen">
        <ScreenHeader title="تفاصيل الدين" onBack={onBack} />
        <div className="main-body">
          <div className="event-empty">الدين غير موجود.</div>
        </div>
      </div>
    );
  }

  const { debt, payments } = data;
  const currency = currencyById.get(debt.currencyId);
  const person = personById.get(debt.personId);
  const paid = debt.originalAmount - debt.remainingAmount;
  const dp = currency?.decimalPlaces ?? 2;
  const symbol = currency?.symbol ?? currency?.code ?? '';

  const sortedPayments = [...payments].sort((a, b) => {
    const ea = eventById.get(a.financialEventId);
    const eb = eventById.get(b.financialEventId);
    const da = ea?.date ?? '';
    const dbb = eb?.date ?? '';
    if (da !== dbb) return dbb.localeCompare(da);
    return b.createdAt - a.createdAt;
  });

  return (
    <>
      <div className="main-screen">
        <ScreenHeader title="تفاصيل الدين" onBack={onBack} />

        <div className="main-body">
          <div className="debt-details-card">
            <div className="debt-details-header">
              <span className="debt-person-name">
                {person?.name ?? '—'}
              </span>
              <span className="debt-type-badge">
                {debt.type === 'PAYABLE' ? 'عليّ' : 'لي'}
              </span>
              {debt.isArchived && (
                <span className="debt-status-tag">مؤرشف</span>
              )}
              {debt.status === 'settled' && !debt.isArchived && (
                <span className="debt-status-tag">مسدَّد</span>
              )}
            </div>

            <div className="debt-details-row">
              <span className="debt-details-label">أصل الدين</span>
              <span className="debt-details-value">
                {formatAmount(debt.originalAmount, dp)} {symbol}
              </span>
            </div>

            <div className="debt-details-row">
              <span className="debt-details-label">المسدَّد</span>
              <span className="debt-details-value">
                {formatAmount(paid, dp)} {symbol}
              </span>
            </div>

            <div className="debt-details-row debt-details-row-emphasis">
              <span className="debt-details-label">المتبقي</span>
              <span className="debt-details-value">
                {formatAmount(debt.remainingAmount, dp)} {symbol}
              </span>
            </div>

            <div className="debt-details-row">
              <span className="debt-details-label">
                تاريخ الاستحقاق
              </span>
              <span className="debt-details-value">
                {debt.dueDate ? formatDateDisplay(debt.dueDate) : '—'}
              </span>
            </div>

            {debt.notes && (
              <div className="debt-details-row">
                <span className="debt-details-label">ملاحظات</span>
                <span className="debt-details-value debt-details-notes">
                  {debt.notes}
                </span>
              </div>
            )}
          </div>

          <div className="settings-section-title">الدفعات</div>

          {sortedPayments.length === 0 ? (
            <div className="event-empty">لا توجد دفعات بعد.</div>
          ) : (
            <div className="payments-list">
              {sortedPayments.map((p) => {
                const ev = eventById.get(p.financialEventId);
                if (!ev) return null;

                const walletAmount = ev.amount;
                const debtAmount = ev.destinationAmount ?? ev.amount;
                const dateStr = ev.date
                  ? formatDateDisplay(ev.date)
                  : '—';

                const wallet = walletById.get(ev.sourceWalletId);
                const walletCur = wallet
                  ? currencyById.get(wallet.currencyId)
                  : undefined;
                const walletDp = walletCur?.decimalPlaces ?? 2;
                const walletSymbol =
                  walletCur?.symbol ?? walletCur?.code ?? '';

                const showWalletLine =
                  walletAmount !== debtAmount ||
                  walletCur?.id !== debt.currencyId;

                return (
                  <div
                    key={p.id}
                    className="payment-row"
                    onClick={() => {
                      if (!debt.isArchived) handleOpenEditPayment(p.id);
                    }}
                    style={{
                      cursor: debt.isArchived ? 'default' : 'pointer',
                    }}
                  >
                    <div className="payment-row-main">
                      <div className="payment-row-date">{dateStr}</div>
                      <div className="payment-row-amount">
                        {formatAmount(debtAmount, dp)} {symbol}
                      </div>
                    </div>
                    {showWalletLine && (
                      <div className="payment-row-sub">
                        من المحفظة: {formatAmount(walletAmount, walletDp)}{' '}
                        {walletSymbol}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!debt.isArchived && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn primary"
                disabled={debt.status === 'settled'}
                onClick={handleOpenAddPayment}
              >
                + إضافة دفعة
              </button>
            </div>
          )}

          {!debt.isArchived && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={() => setDebtDialogOpen(true)}
              >
                تعديل الدين
              </button>
              <button
                type="button"
                className="modal-btn"
                onClick={handleArchive}
              >
                أرشفة
              </button>
            </div>
          )}

          {debt.isArchived && (
            <div className="debt-actions">
              <button
                type="button"
                className="modal-btn"
                onClick={handleUnarchive}
              >
                إلغاء الأرشفة
              </button>
            </div>
          )}

          <div className="debt-actions">
            <button
              type="button"
              className="modal-btn"
              onClick={handleDelete}
            >
              حذف الدين
            </button>
          </div>
        </div>
      </div>

      <PaymentDialog
        open={paymentDialogOpen}
        debtId={debtId}
        paymentId={editingPaymentId}
        onClose={handleClosePayment}
      />

      <DebtDialog
        open={debtDialogOpen}
        debt={debt}
        onClose={() => setDebtDialogOpen(false)}
      />

      {confirmElement}
      {alertElement}
    </>
  );
}