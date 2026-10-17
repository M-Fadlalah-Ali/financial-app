import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Person, Wallet } from '../../db/types';
import {
  toDisplayAmount,
  toStoredAmount,
} from '../../domain/mathService';
import {
  parseExchangeRate,
  resolveTransfer,
} from '../../domain/transferMath';
import {
  addPayment,
  updatePayment,
  deletePayment,
} from '../../services/debtService';
import {
  formatAmountInput,
  parseAmountInput,
} from '../utils/amountInput';
import {
  formatAmount,
  formatWalletOption,
} from '../utils/format';
import {
  addDays,
  formatDateDisplay,
  todayISO,
} from '../utils/date';
import { useWalletsOverview } from '../hooks/useWalletsOverview';
import { useConfirm } from '../hooks/useConfirm';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import '../styles/transaction.css';
import '../styles/payment.css';

interface Props {
  open: boolean;
  debtId: number;
  paymentId?: number;
  onClose: () => void;
}

function warningLabel(code: string): string {
  switch (code) {
    case 'FEE_ROUNDED_TO_ZERO':
      return 'الرسوم قُرِّبت إلى صفر — سُجِّلت الحركة بلا رسوم.';
    case 'RATE_RECOMPUTED':
      return 'سعر الصرف أُعيد احتسابه لأن الأرقام لا تتفق تماماً.';
    default:
      return code;
  }
}

export function PaymentDialog({
  open,
  debtId,
  paymentId,
  onClose,
}: Props) {
  const editing = paymentId !== undefined;
  const { confirm, confirmElement } = useConfirm();

  const debt = useLiveQuery(
    () => db.table('debts').get(debtId),
    [debtId],
  );

  const wallets = useLiveQuery(
    () => db.table('wallets').filter((w) => !w.isArchived).toArray(),
    [],
  );

  const currencies = useLiveQuery(
    () => db.table('currencies').toArray(),
    [],
  );

  const categories = useLiveQuery(
    () =>
      db.table('categories').filter((c) => !c.isArchived).toArray(),
    [],
  );

  const people = useLiveQuery(
    () => db.table('people').toArray(),
    [],
  );

  const overview = useWalletsOverview();

  const existing = useLiveQuery(async () => {
    if (!editing || paymentId === undefined || !open) return undefined;
    const row = await db.table('debtPayments').get(paymentId);
    if (!row) return undefined;
    const ev = await db
      .table('financialEvents')
      .get(row.financialEventId);
    if (!ev) return undefined;
    const groupEvents = await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(ev.id)
      .toArray();
    const fee = groupEvents.find((e) => e.type === 'TRANSFER_FEE');
    return { ev, fee };
  }, [editing, paymentId, open]);

  const [walletId, setWalletId] = useState<number | null>(null);
  const [destAmount, setDestAmount] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [feeEnabled, setFeeEnabled] = useState(false);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeCurrency, setFeeCurrency] = useState<'source' | 'destination'>(
    'source',
  );
  const [feeCategoryId, setFeeCategoryId] = useState<number | null>(null);
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;

    if (editing) {
      if (!existing) return;
      setWalletId(existing.ev.sourceWalletId);
      setDestAmount(
        formatAmountInput(
          String(toDisplayAmount(existing.ev.destinationAmount ?? 0)),
        ),
      );
      setDate(existing.ev.date ?? todayISO());
      setNotes(existing.ev.notes ?? '');
      if (existing.fee) {
        setFeeEnabled(true);
        setFeeAmount(
          formatAmountInput(
            String(toDisplayAmount(existing.fee.amount)),
          ),
        );
        setFeeCurrency('source');
        setFeeCategoryId(existing.fee.categoryId ?? null);
      } else {
        setFeeEnabled(false);
        setFeeAmount('');
        setFeeCategoryId(null);
      }
      if (
        existing.ev.exchangeRateValue !== undefined &&
        existing.ev.exchangeRateScale !== undefined
      ) {
        const displayVal =
          Number(existing.ev.exchangeRateValue) /
          Math.pow(10, existing.ev.exchangeRateScale);
        setRateInput(formatAmountInput(String(displayVal)));
      } else {
        setRateInput('');
      }
    } else {
      setWalletId(null);
      setDestAmount('');
      setRateInput('');
      setFeeEnabled(false);
      setFeeAmount('');
      setFeeCurrency('source');
      setFeeCategoryId(null);
      setDate(todayISO());
      setNotes('');
    }
    setError(null);
    setBusy(false);
  }, [open, editing, existing]);

  useEffect(() => {
    if (!open || editing) return;
    if (walletId === null && wallets && wallets.length > 0) {
      setWalletId(wallets[0].id);
    }
  }, [open, editing, wallets, walletId]);

  // Auto-clear error when any field changes.
  useEffect(() => {
    if (error === null) return;
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    walletId,
    destAmount,
    rateInput,
    feeEnabled,
    feeAmount,
    feeCurrency,
    feeCategoryId,
    date,
    notes,
  ]);

  const currencyById = useMemo(() => {
    const m = new Map<number, Currency>();
    if (currencies) for (const c of currencies) m.set(c.id, c);
    return m;
  }, [currencies]);

  const balanceById = useMemo(() => {
    const m = new Map<number, number>();
    if (overview) {
      for (const { wallet, balance } of overview.wallets) {
        m.set(wallet.id, balance);
      }
    }
    return m;
  }, [overview]);

  const person: Person | undefined = useMemo(() => {
    if (!debt || !people) return undefined;
    return people.find((p) => p.id === debt.personId);
  }, [debt, people]);

  const wallet: Wallet | undefined =
    walletId !== null && wallets
      ? wallets.find((w) => w.id === walletId)
      : undefined;

  const walletCurrency = wallet
    ? currencyById.get(wallet.currencyId)
    : undefined;
  const debtCurrency = debt
    ? currencyById.get(debt.currencyId)
    : undefined;

  const sameCurrency =
    wallet !== undefined &&
    debt !== undefined &&
    wallet.currencyId === debt.currencyId;

  const debtSymbol =
    debtCurrency?.symbol ?? debtCurrency?.code ?? '';
  const walletSymbol =
    walletCurrency?.symbol ?? walletCurrency?.code ?? '';
  const debtDp = debtCurrency?.decimalPlaces ?? 2;
  const walletDp = walletCurrency?.decimalPlaces ?? 2;

  const walletBalance =
    walletId !== null ? balanceById.get(walletId) ?? 0 : 0;

  const resolvedPreview = useMemo(() => {
    if (!debt || !wallet) return null;
    try {
      const destStr = parseAmountInput(destAmount).trim();
      const destStored =
        destStr === '' ? undefined : toStoredAmount(destStr);

      let rateValue: number | undefined;
      let rateScale: number | undefined;
      if (!sameCurrency && rateInput.trim() !== '') {
        const parsed = parseExchangeRate(
          parseAmountInput(rateInput).trim(),
        );
        rateValue = parsed.value;
        rateScale = parsed.scale;
      }

      let feeStored: number | undefined;
      if (feeEnabled) {
        const feeStr = parseAmountInput(feeAmount).trim();
        if (feeStr !== '') feeStored = toStoredAmount(feeStr);
      }

      return resolveTransfer({
        sameCurrency,
        feeEnabled,
        amountStored: undefined,
        destinationAmountStored: destStored,
        feeStored,
        feeCurrency,
        rateValue,
        rateScale,
      });
    } catch {
      return null;
    }
  }, [
    debt,
    wallet,
    sameCurrency,
    destAmount,
    rateInput,
    feeEnabled,
    feeAmount,
    feeCurrency,
  ]);

  // Live balance check: only for PAYABLE debts (money leaves the wallet).
  const exceedsBalance =
    debt?.type === 'PAYABLE' &&
    wallet !== undefined &&
    !wallet.allowNegative &&
    resolvedPreview !== null &&
    resolvedPreview.amountStored > walletBalance;

  const walletOptionLabel = (w: Wallet): string => {
    const cur = currencyById.get(w.currencyId);
    const bal = balanceById.get(w.id) ?? 0;
    if (!cur) return w.name;
    return formatWalletOption(w.name, bal, cur);
  };

  const handleSave = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!debt) throw new Error('الدين غير موجود.');
      if (walletId === null) throw new Error('يجب اختيار محفظة.');
      if (!wallet) throw new Error('المحفظة غير موجودة.');

      const destStr = parseAmountInput(destAmount).trim();
      if (destStr === '') throw new Error('يجب إدخال المبلغ.');
      const destStored = toStoredAmount(destStr);
      if (destStored <= 0) {
        throw new Error('المبلغ يجب أن يكون موجباً.');
      }

      let rateValue: number | undefined;
      let rateScale: number | undefined;
      if (!sameCurrency) {
        if (rateInput.trim() === '') {
          throw new Error('يجب إدخال سعر الصرف.');
        }
        const parsed = parseExchangeRate(
          parseAmountInput(rateInput).trim(),
        );
        rateValue = parsed.value;
        rateScale = parsed.scale;
      }

      let feeStored: number | undefined;
      if (feeEnabled) {
        const feeStr = parseAmountInput(feeAmount).trim();
        if (feeStr === '') throw new Error('يجب إدخال قيمة الرسوم.');
        feeStored = toStoredAmount(feeStr);
        if (feeStored < 0) {
          throw new Error('الرسوم لا تكون سالبة.');
        }
        if (feeCategoryId === null) {
          throw new Error('يجب اختيار تصنيف للرسوم.');
        }
      }

      if (editing && paymentId !== undefined) {
        await updatePayment(paymentId, {
          walletId,
          date,
          notes: notes.trim() || undefined,
          destinationAmountStored: destStored,
          amountStored: undefined,
          rateValue,
          rateScale,
          feeEnabled,
          feeStored,
          feeCurrency,
          feeCategoryId:
            feeEnabled && feeCategoryId !== null
              ? feeCategoryId
              : undefined,
        });
      } else {
        await addPayment({
          debtId,
          walletId,
          date,
          notes: notes.trim() || undefined,
          destinationAmountStored: destStored,
          amountStored: undefined,
          rateValue,
          rateScale,
          feeEnabled,
          feeStored,
          feeCurrency,
          feeCategoryId:
            feeEnabled && feeCategoryId !== null
              ? feeCategoryId
              : undefined,
        });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!editing || paymentId === undefined) return;
    const ok = await confirm({
      message: 'ستُحذف هذه الدفعة وحركتها المالية. لا يمكن التراجع.',
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deletePayment(paymentId);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const isToday = date === todayISO();
  const handleToggleDate = () => {
    setDate(isToday ? addDays(todayISO(), -1) : todayISO());
  };

  if (!debt) return null;

  const personName = person?.name ?? '—';
  const amountLabel =
    debt.type === 'PAYABLE'
      ? `المبلغ الذي سيصل إلى ${personName}`
      : `المبلغ الذي سيصل من ${personName}`;

  const cannotSave = busy || exceedsBalance;

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? 'تعديل دفعة' : 'إضافة دفعة'}
      >
        <div className="modal-body">
          <div className="tx-form payment-form">
            <div className="payment-header">
              <span className="payment-person">{personName}</span>
              <span className="payment-remaining">
                المتبقي: {formatAmount(debt.remainingAmount, debtDp)}{' '}
                {debtSymbol}
              </span>
            </div>

            <div className="form-select">
              <label className="form-select-label">المحفظة</label>
              <select
                value={walletId ?? ''}
                onChange={(e) =>
                  setWalletId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                {(wallets ?? []).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {walletOptionLabel(w)}
                  </option>
                ))}
              </select>
            </div>

            <div className="tx-amount-row">
              <div className="floating-input" style={{ flex: 1 }}>
                <input
                  id="payment-dest"
                  type="text"
                  inputMode="decimal"
                  value={destAmount}
                  onChange={(e) =>
                    setDestAmount(formatAmountInput(e.target.value))
                  }
                  onFocus={(e) => e.target.select()}
                  placeholder=" "
                  autoComplete="off"
                />
                <label htmlFor="payment-dest">{amountLabel}</label>
              </div>
              {debtSymbol && (
                <span className="tx-currency-suffix">{debtSymbol}</span>
              )}
            </div>

            {exceedsBalance && (
              <InlineWarning>
                المبلغ يتجاوز رصيد المحفظة الحالي (
                {formatAmount(walletBalance, walletDp)} {walletSymbol}).
              </InlineWarning>
            )}

            {!sameCurrency && (
              <div className="floating-input">
                <input
                  id="payment-rate"
                  type="text"
                  inputMode="decimal"
                  value={rateInput}
                  onChange={(e) =>
                    setRateInput(formatAmountInput(e.target.value))
                  }
                  onFocus={(e) => e.target.select()}
                  placeholder=" "
                  autoComplete="off"
                />
                <label htmlFor="payment-rate">سعر الصرف</label>
              </div>
            )}

            <div className="tx-fee-section">
              <label className="payment-fee-toggle">
                <input
                  type="checkbox"
                  checked={feeEnabled}
                  onChange={(e) => setFeeEnabled(e.target.checked)}
                />
                <span>توجد رسوم تحويل</span>
              </label>

              {feeEnabled && (
                <div className="payment-fee-fields">
                  <div className="tx-amount-row">
                    <div className="floating-input" style={{ flex: 1 }}>
                      <input
                        id="payment-fee"
                        type="text"
                        inputMode="decimal"
                        value={feeAmount}
                        onChange={(e) =>
                          setFeeAmount(
                            formatAmountInput(e.target.value),
                          )
                        }
                        onFocus={(e) => e.target.select()}
                        placeholder=" "
                        autoComplete="off"
                      />
                      <label htmlFor="payment-fee">قيمة الرسوم</label>
                    </div>
                    <select
                      value={feeCurrency}
                      onChange={(e) =>
                        setFeeCurrency(
                          e.target.value as 'source' | 'destination',
                        )
                      }
                      className="payment-fee-currency"
                    >
                      <option value="source">
                        {walletSymbol || 'عملة المصدر'}
                      </option>
                      <option value="destination">
                        {debtSymbol || 'عملة الهدف'}
                      </option>
                    </select>
                  </div>

                  <div className="form-select">
                    <label className="form-select-label">
                      تصنيف الرسوم
                    </label>
                    <select
                      value={feeCategoryId ?? ''}
                      onChange={(e) =>
                        setFeeCategoryId(
                          e.target.value === ''
                            ? null
                            : Number(e.target.value),
                        )
                      }
                    >
                      <option value="">— اختر —</option>
                      {(categories ?? [])
                        .filter(
                          (c) =>
                            c.type === 'EXPENSE' || c.type === 'BOTH',
                        )
                        .map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {resolvedPreview && (
              <div className="payment-total-out">
                <span className="payment-total-out-label">
                  سيخرج من المحفظة:
                </span>
                <span className="payment-total-out-value">
                  {formatAmount(
                    resolvedPreview.amountStored,
                    walletDp,
                  )}{' '}
                  {walletSymbol}
                </span>
              </div>
            )}

            {resolvedPreview &&
              resolvedPreview.warnings.length > 0 && (
                <div className="payment-warnings">
                  {resolvedPreview.warnings.map((w, i) => (
                    <InlineWarning key={i}>
                      {warningLabel(w)}
                    </InlineWarning>
                  ))}
                </div>
              )}

            <div className="tx-date-row">
              <div className="tx-date-input-wrapper">
                <input
                  type="date"
                  value={date}
                  onChange={(e) =>
                    e.target.value && setDate(e.target.value)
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
                  {formatDateDisplay(date)}
                </span>
              </div>
              <button
                type="button"
                className="tx-date-toggle"
                onClick={handleToggleDate}
              >
                {isToday ? 'أمس' : 'اليوم'}
              </button>
            </div>

            <div className="floating-input">
              <input
                id="payment-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder=" "
                autoComplete="off"
              />
              <label htmlFor="payment-notes">ملاحظات (اختياري)</label>
            </div>
          </div>
        </div>

        {error !== null && (
          <div className="modal-error-bar">
            <InlineWarning>{error}</InlineWarning>
          </div>
        )}

        <div className="modal-footer">
          {editing && (
            <button
              type="button"
              className="modal-btn"
              onClick={handleDelete}
              disabled={busy}
            >
              حذف
            </button>
          )}
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleSave}
            disabled={cannotSave}
          >
            {busy ? '...' : 'حفظ'}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            إلغاء
          </button>
        </div>
      </Modal>

      {confirmElement}
    </>
  );
}