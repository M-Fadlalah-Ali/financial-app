import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Currency,
  PlanAccountingNature,
  PlanDirection,
  Wallet,
} from '../../db/types';
import {
  toDisplayAmount,
  toStoredAmount,
} from '../../domain/mathService';
import {
  parseExchangeRate,
  resolveTransfer,
} from '../../domain/transferMath';
import {
  executePlanPayment,
  getPlan,
} from '../../services/planService';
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
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import { QuickAddWalletDialog } from './QuickAddWalletDialog';
import '../styles/transaction.css';
import '../styles/plans.css';

interface Props {
  open: boolean;
  planPaymentId: number;
  onClose: () => void;
}

const ADD_WALLET_VALUE = '__ADD_WALLET__';

const NATURE_LABELS: Record<PlanAccountingNature, string> = {
  expense: 'مصروف',
  income: 'إيراد',
  transfer: 'تحويل',
};

export function PlanPaymentDialog({
  open,
  planPaymentId,
  onClose,
}: Props) {
  const payment = useLiveQuery(
    () => db.table('planPayments').get(planPaymentId),
    [planPaymentId],
  );

  const plan = useLiveQuery(
    async () => (payment ? getPlan(payment.planId) : undefined),
    [payment?.planId],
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

  const overview = useWalletsOverview();

  const [walletId, setWalletId] = useState<number | null>(null);
  const [nature, setNature] = useState<PlanAccountingNature>('expense');
  const [direction, setDirection] = useState<PlanDirection>('pay');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [destAmount, setDestAmount] = useState('');
  const [rate, setRate] = useState('');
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
  const [quickWalletOpen, setQuickWalletOpen] = useState(false);

  useEffect(() => {
    if (!open || !payment || !plan) return;
    setWalletId(
      plan.walletSourceId ?? plan.walletTargetId ?? null,
    );
    setNature(
      plan.accountingNature && plan.accountingNature !== 'transfer'
        ? plan.accountingNature
        : 'expense',
    );
    setDirection(plan.direction ?? 'pay');
    setCategoryId(null);
    setAmount(
      formatAmountInput(
        String(toDisplayAmount(payment.expectedAmount)),
      ),
    );
    setDestAmount('');
    setRate('');
    setFeeEnabled(false);
    setFeeAmount('');
    setFeeCurrency('source');
    setFeeCategoryId(null);
    setDate(todayISO());
    setNotes(payment.notes ?? '');
    setError(null);
    setBusy(false);
  }, [open, payment, plan]);

  // Auto-clear error when any field changes.
  useEffect(() => {
    if (error === null) return;
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    walletId,
    nature,
    direction,
    categoryId,
    amount,
    destAmount,
    rate,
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

  const selectedWallet: Wallet | undefined =
    walletId !== null && wallets
      ? wallets.find((w) => w.id === walletId)
      : undefined;

  const walletCurrency = selectedWallet
    ? currencyById.get(selectedWallet.currencyId)
    : undefined;

  const planCurrency = plan
    ? currencyById.get(plan.currencyId)
    : undefined;

  const walletSymbol =
    walletCurrency?.symbol ?? walletCurrency?.code ?? '';
  const planSymbol =
    planCurrency?.symbol ?? planCurrency?.code ?? '';
  const walletDp = walletCurrency?.decimalPlaces ?? 2;
  const planDp = planCurrency?.decimalPlaces ?? 2;

  const sameCurrency =
    selectedWallet !== undefined &&
    plan !== undefined &&
    selectedWallet.currencyId === plan.currencyId;

  const walletOptionLabel = (w: Wallet): string => {
    const cur = currencyById.get(w.currencyId);
    const bal = balanceById.get(w.id) ?? 0;
    if (!cur) return w.name;
    return formatWalletOption(w.name, bal, cur);
  };

  const isTwoWallet =
    plan !== undefined &&
    plan.walletSourceId !== undefined &&
    plan.walletTargetId !== undefined;

  const selectedBalance =
    walletId !== null ? balanceById.get(walletId) ?? 0 : 0;

  const amountStoredForCheck = useMemo(() => {
    try {
      const s = parseAmountInput(amount).trim();
      return s === '' ? 0 : toStoredAmount(s);
    } catch {
      return 0;
    }
  }, [amount]);

  const exceedsBalance =
    selectedWallet !== undefined &&
    !selectedWallet.allowNegative &&
    amountStoredForCheck > 0 &&
    amountStoredForCheck > selectedBalance;

  const cannotSave = busy || walletId === null || exceedsBalance;

  const preview = useMemo(() => {
    if (!plan || !selectedWallet) return null;
    try {
      const amountStr = parseAmountInput(amount).trim();
      if (amountStr === '') return null;
      const storedAmount = toStoredAmount(amountStr);

      if (sameCurrency) {
        return {
          walletAmount: storedAmount,
          planAmount: storedAmount,
          feeInSource: 0,
          feeEnabled: false,
        };
      }

      let rateValue: number | undefined;
      let rateScale: number | undefined;
      if (rate.trim() !== '') {
        const parsed = parseExchangeRate(
          parseAmountInput(rate).trim(),
        );
        rateValue = parsed.value;
        rateScale = parsed.scale;
      }
      const destStr = parseAmountInput(destAmount).trim();
      const destStored =
        destStr === '' ? undefined : toStoredAmount(destStr);

      let feeStored: number | undefined;
      if (feeEnabled) {
        const feeStr = parseAmountInput(feeAmount).trim();
        if (feeStr !== '') feeStored = toStoredAmount(feeStr);
      }

      const r = resolveTransfer({
        sameCurrency: false,
        feeEnabled,
        amountStored: storedAmount,
        destinationAmountStored: destStored,
        feeStored,
        feeCurrency,
        rateValue,
        rateScale,
      });
      return {
        walletAmount: r.amountStored,
        planAmount: r.destinationAmountStored,
        feeInSource: r.feeInSourceStored,
        feeEnabled: r.feeEnabled,
      };
    } catch {
      return null;
    }
  }, [
    plan,
    selectedWallet,
    sameCurrency,
    amount,
    destAmount,
    rate,
    feeEnabled,
    feeAmount,
    feeCurrency,
  ]);

  const handleSave = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!plan) throw new Error('الخطة غير موجودة.');
      if (walletId === null) throw new Error('يجب اختيار محفظة.');

      const amountStr = parseAmountInput(amount).trim();
      if (amountStr === '') throw new Error('يجب إدخال المبلغ.');
      const storedAmount = toStoredAmount(amountStr);
      if (storedAmount <= 0) {
        throw new Error('المبلغ يجب أن يكون موجباً.');
      }

      const input: Parameters<typeof executePlanPayment>[0] = {
        planPaymentId,
        walletId,
        date,
        notes: notes.trim() || undefined,
      };

      if (isTwoWallet) {
        input.amountStored = storedAmount;
        input.feeEnabled = feeEnabled;

        if (!sameCurrency) {
          const destStr = parseAmountInput(destAmount).trim();
          if (destStr === '') {
            throw new Error('يجب إدخال المبلغ المستلم.');
          }
          if (rate.trim() === '') {
            throw new Error('يجب إدخال سعر الصرف.');
          }
          input.destinationAmountStored = toStoredAmount(destStr);
          const parsed = parseExchangeRate(
            parseAmountInput(rate).trim(),
          );
          input.rateValue = parsed.value;
          input.rateScale = parsed.scale;
        } else {
          input.destinationAmountStored = storedAmount;
        }

        if (feeEnabled) {
          const feeStr = parseAmountInput(feeAmount).trim();
          if (feeStr === '') {
            throw new Error('يجب إدخال قيمة الرسوم.');
          }
          input.feeStored = toStoredAmount(feeStr);
          input.feeCurrency = feeCurrency;
          if (feeCategoryId === null) {
            throw new Error('يجب اختيار تصنيف للرسوم.');
          }
          input.feeCategoryId = feeCategoryId;
        }
      } else {
        input.direction = direction;
        input.accountingNature = nature;
        input.categoryId = categoryId ?? undefined;
        input.amountStored = storedAmount;

        if (!sameCurrency) {
          const destStr = parseAmountInput(destAmount).trim();
          if (destStr === '') {
            throw new Error('يجب إدخال المبلغ المستحق.');
          }
          if (rate.trim() === '') {
            throw new Error('يجب إدخال سعر الصرف.');
          }
          input.destinationAmountStored = toStoredAmount(destStr);
          const parsed = parseExchangeRate(
            parseAmountInput(rate).trim(),
          );
          input.rateValue = parsed.value;
          input.rateScale = parsed.scale;
        } else {
          input.destinationAmountStored = storedAmount;
        }
      }

      await executePlanPayment(input);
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

  if (!payment || !plan) return null;

  return (
    <>
      <Modal open={open} onClose={onClose} title="تنفيذ دفعة">
        <div className="modal-body">
          <div className="tx-form">
            <div className="pp-header">
              <div className="pp-header-left">
                <span className="pp-plan-name">{plan.name}</span>
                <span className="pp-payment-date">
                  {formatDateDisplay(payment.expectedDate)}
                </span>
              </div>
              <div className="pp-header-right">
                <span className="pp-expected-label">المتوقَّع</span>
                <span className="pp-expected-amount">
                  {formatAmount(payment.expectedAmount, planDp)}{' '}
                  {planSymbol}
                </span>
              </div>
            </div>

            {!isTwoWallet && (
              <div className="pp-nature-row">
                {(
                  ['expense', 'income', 'transfer'] as PlanAccountingNature[]
                ).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`pp-nature-btn${
                      nature === n ? ' active' : ''
                    }`}
                    onClick={() => setNature(n)}
                  >
                    {NATURE_LABELS[n]}
                  </button>
                ))}
              </div>
            )}

            {!isTwoWallet && nature === 'expense' && (
              <div className="form-select">
                <label className="form-select-label">الاتجاه</label>
                <select
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as PlanDirection)
                  }
                >
                  <option value="pay">دفع</option>
                  <option value="receive">قبض</option>
                </select>
              </div>
            )}

           <div className="form-select">
              <label className="form-select-label">المحفظة</label>
              <select
                value={walletId ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === ADD_WALLET_VALUE) {
                    setQuickWalletOpen(true);
                    return;
                  }
                  setWalletId(v === '' ? null : Number(v));
                }}
              >
                <option value="">— اختر —</option>
                {(wallets ?? []).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {walletOptionLabel(w)}
                  </option>
                ))}
                <option disabled>──────────</option>
                <option value={ADD_WALLET_VALUE}>
                  + إضافة محفظة جديدة
                </option>
              </select>
            </div>

            {walletId === null && (
              <InlineWarning>يجب اختيار محفظة.</InlineWarning>
            )}

            <div className="tx-amount-row">
              <div className="floating-input" style={{ flex: 1 }}>
                <input
                  id="pp-amount"
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) =>
                    setAmount(formatAmountInput(e.target.value))
                  }
                  onFocus={(e) => e.target.select()}
                  placeholder=" "
                  autoComplete="off"
                />
                <label htmlFor="pp-amount">
                  {isTwoWallet
                    ? 'المبلغ الصادر'
                    : nature === 'income'
                    ? 'المبلغ المقبوض'
                    : 'المبلغ المدفوع'}
                </label>
              </div>
              {walletSymbol && (
                <span className="tx-currency-suffix">
                  {walletSymbol}
                </span>
              )}
            </div>

            {exceedsBalance && (
              <InlineWarning>
                المبلغ يتجاوز رصيد المحفظة الحالي (
                {formatAmount(selectedBalance, walletDp)} {walletSymbol}).
              </InlineWarning>
            )}

            {!sameCurrency && (
              <>
                <div className="tx-amount-row">
                  <div className="floating-input" style={{ flex: 1 }}>
                    <input
                      id="pp-dest-amount"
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
                    <label htmlFor="pp-dest-amount">
                      {isTwoWallet
                        ? 'المبلغ المستلم'
                        : 'المبلغ المستحق للخطة'}
                    </label>
                  </div>
                  {planSymbol && (
                    <span className="tx-currency-suffix">
                      {planSymbol}
                    </span>
                  )}
                </div>

                <div className="floating-input">
                  <input
                    id="pp-rate"
                    type="text"
                    inputMode="decimal"
                    value={rate}
                    onChange={(e) =>
                      setRate(formatAmountInput(e.target.value))
                    }
                    onFocus={(e) => e.target.select()}
                    placeholder=" "
                    autoComplete="off"
                  />
                  <label htmlFor="pp-rate">سعر الصرف</label>
                </div>
              </>
            )}

            {isTwoWallet && (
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
                          id="pp-fee"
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
                        <label htmlFor="pp-fee">قيمة الرسوم</label>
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
                          {planSymbol || 'عملة الهدف'}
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
            )}

            {!isTwoWallet && (
              <div className="form-select">
                <label className="form-select-label">
                  التصنيف (اختياري)
                </label>
                <select
                  value={categoryId ?? ''}
                  onChange={(e) =>
                    setCategoryId(
                      e.target.value === ''
                        ? null
                        : Number(e.target.value),
                    )
                  }
                >
                  <option value="">— بدون —</option>
                  {(categories ?? []).map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {preview && (
              <div className="pp-summary">
                <span className="pp-summary-label">
                  {isTwoWallet
                    ? 'سيخرج من المحفظة:'
                    : nature === 'income'
                    ? 'سيُضاف للمحفظة:'
                    : 'سيخرج من المحفظة:'}
                </span>
                <span className="pp-summary-value">
                  {formatAmount(preview.walletAmount, walletDp)}{' '}
                  {walletSymbol}
                </span>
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
                id="pp-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder=" "
                autoComplete="off"
              />
              <label htmlFor="pp-notes">ملاحظات (اختياري)</label>
            </div>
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
            disabled={cannotSave}
          >
            {busy ? '...' : 'تنفيذ'}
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

      <QuickAddWalletDialog
        open={quickWalletOpen}
        onClose={() => setQuickWalletOpen(false)}
        onCreated={(id) => setWalletId(id)}
      />
    </>
  );
}