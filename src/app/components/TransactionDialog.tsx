import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Wallet } from '../../db/types';
import { toStoredAmount } from '../../domain/mathService';
import { parseExchangeRate } from '../../domain/transferMath';
import { createStandardEvent } from '../../services/eventService';
import { createTransfer } from '../../services/transferService';
import { resolveInitialEventType } from '../../services/settingsService';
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
import '../styles/transaction.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Tab = 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'RETURN';
type ReturnKind = 'EXPENSE' | 'INCOME';

export function TransactionDialog({ open, onClose }: Props) {
  const wallets = useLiveQuery(
    () => db.table('wallets').filter((w) => !w.isArchived).toArray(),
    [],
  );

  const currencies = useLiveQuery(
    () => db.table('currencies').toArray(),
    [],
  );

  const categories = useLiveQuery(
    () => db.table('categories').filter((c) => !c.isArchived).toArray(),
    [],
  );

  const initialTab = useLiveQuery(
    async () => resolveInitialEventType(),
    [],
  );

  const overview = useWalletsOverview();

  const [tab, setTab] = useState<Tab>('EXPENSE');
  const [returnKind, setReturnKind] = useState<ReturnKind>('EXPENSE');

  const [date, setDate] = useState(todayISO());
  const [walletId, setWalletId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [destWalletId, setDestWalletId] = useState<number | null>(null);
  const [destAmount, setDestAmount] = useState('');
  const [rate, setRate] = useState('');
  const [feeEnabled, setFeeEnabled] = useState(false);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeCurrency, setFeeCurrency] = useState<'source' | 'destination'>(
    'source',
  );
  const [feeCategoryId, setFeeCategoryId] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(todayISO());
    setWalletId(null);
    setAmount('');
    setCategoryId(null);
    setNotes('');
    setDestWalletId(null);
    setDestAmount('');
    setRate('');
    setFeeEnabled(false);
    setFeeAmount('');
    setFeeCurrency('source');
    setFeeCategoryId(null);
    setReturnKind('EXPENSE');
    setError(null);
    setBusy(false);
    setSuccess(null);
  }, [open]);

  useEffect(() => {
    if (!open || !initialTab) return;
    switch (initialTab) {
      case 'INCOME':
        setTab('INCOME');
        break;
      case 'TRANSFER':
        setTab('TRANSFER');
        break;
      case 'RETURN':
        setTab('RETURN');
        break;
      case 'EXPENSE':
      default:
        setTab('EXPENSE');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !wallets) return;
    if (walletId === null && wallets.length > 0) {
      setWalletId(wallets[0].id);
    }
  }, [open, wallets, walletId]);

  useEffect(() => {
    if (!open || !categories) return;
    if (tab === 'TRANSFER') return;
    setCategoryId(null);
  }, [open, tab, categories]);

  // Auto-clear error when any field changes.
  useEffect(() => {
    if (error === null) return;
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tab,
    returnKind,
    date,
    walletId,
    amount,
    categoryId,
    notes,
    destWalletId,
    destAmount,
    rate,
    feeEnabled,
    feeAmount,
    feeCurrency,
    feeCategoryId,
  ]);

  const walletById = useMemo(() => {
    const m = new Map<number, Wallet>();
    if (wallets) for (const w of wallets) m.set(w.id, w);
    return m;
  }, [wallets]);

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

  const currentType: 'INCOME' | 'EXPENSE' =
    tab === 'RETURN' ? returnKind : tab === 'INCOME' ? 'INCOME' : 'EXPENSE';

  const filteredCategories = useMemo(() => {
    if (!categories) return [];
    if (tab === 'TRANSFER') return [];
    const want = currentType === 'INCOME' ? 'INCOME' : 'EXPENSE';
    return categories
      .filter((c) => c.type === want || c.type === 'BOTH')
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories, tab, currentType]);

  const amountLabel = (() => {
    if (tab === 'EXPENSE') return 'دفع مبلغ';
    if (tab === 'INCOME') return 'قبض مبلغ';
    if (tab === 'TRANSFER') return 'المبلغ الصادر';
    if (returnKind === 'EXPENSE') return 'استرداد مبلغ';
    return 'ردّ مبلغ';
  })();

  const sourceWallet = walletId !== null ? walletById.get(walletId) : undefined;
  const destWallet =
    destWalletId !== null ? walletById.get(destWalletId) : undefined;

  const sourceCurrency = sourceWallet
    ? currencyById.get(sourceWallet.currencyId)
    : undefined;
  const destCurrency = destWallet
    ? currencyById.get(destWallet.currencyId)
    : undefined;

  const sameCurrency =
    sourceWallet && destWallet
      ? sourceWallet.currencyId === destWallet.currencyId
      : true;

  const walletOptionLabel = (w: Wallet): string => {
    const cur = currencyById.get(w.currencyId);
    const bal = balanceById.get(w.id) ?? 0;
    if (!cur) return w.name;
    return formatWalletOption(w.name, bal, cur);
  };

  const sourceBalance =
    walletId !== null ? balanceById.get(walletId) ?? 0 : 0;

  const amountStoredForCheck = useMemo(() => {
    try {
      const s = parseAmountInput(amount).trim();
      return s === '' ? 0 : toStoredAmount(s);
    } catch {
      return 0;
    }
  }, [amount]);

  const isOutgoing =
    tab === 'EXPENSE' ||
    tab === 'TRANSFER' ||
    (tab === 'RETURN' && returnKind === 'INCOME');

  const exceedsBalance =
    isOutgoing &&
    sourceWallet !== undefined &&
    !sourceWallet.allowNegative &&
    amountStoredForCheck > 0 &&
    amountStoredForCheck > sourceBalance;

  const handleSave = async (closeAfter: boolean) => {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      if (walletId === null) {
        throw new Error('يجب اختيار محفظة.');
      }
      const cleanedAmount = parseAmountInput(amount).trim();
      if (cleanedAmount === '') {
        throw new Error('يجب إدخال المبلغ.');
      }
      const storedAmount = toStoredAmount(cleanedAmount);
      if (storedAmount <= 0) {
        throw new Error('المبلغ يجب أن يكون موجباً.');
      }

      if (tab === 'TRANSFER') {
        if (destWalletId === null) {
          throw new Error('يجب اختيار محفظة الهدف.');
        }
        if (destWalletId === walletId) {
          throw new Error('المصدر والهدف يجب أن يكونا مختلفين.');
        }

        const input: Parameters<typeof createTransfer>[0] = {
          sourceWalletId: walletId,
          destinationWalletId: destWalletId,
          date,
          amountStored: storedAmount,
          feeEnabled,
        };

        if (!sameCurrency) {
          const cleanedDest = parseAmountInput(destAmount).trim();
          if (cleanedDest === '') {
            throw new Error('يجب إدخال المبلغ المستلم.');
          }
          if (rate.trim() === '') {
            throw new Error('يجب إدخال سعر الصرف.');
          }
          input.destinationAmountStored = toStoredAmount(cleanedDest);
          const parsed = parseExchangeRate(
            parseAmountInput(rate).trim(),
          );
          input.rateValue = parsed.value;
          input.rateScale = parsed.scale;
        } else {
          input.destinationAmountStored = storedAmount;
        }

        if (feeEnabled) {
          const cleanedFee = parseAmountInput(feeAmount).trim();
          if (cleanedFee === '') {
            throw new Error('يجب إدخال قيمة الرسوم.');
          }
          input.feeStored = toStoredAmount(cleanedFee);
          input.feeCurrency = feeCurrency;
          if (feeCategoryId === null) {
            throw new Error('يجب اختيار تصنيف للرسوم.');
          }
          input.feeCategoryId = feeCategoryId;
        }

        if (notes.trim() !== '') {
          input.notes = notes.trim();
        }

        await createTransfer(input);
      } else {
        const type =
          tab === 'RETURN'
            ? returnKind === 'EXPENSE'
              ? 'RETURN_EXPENSE'
              : 'RETURN_INCOME'
            : tab === 'INCOME'
            ? 'INCOME'
            : 'EXPENSE';

        await createStandardEvent({
          type,
          walletId,
          amountStored: storedAmount,
          date,
          categoryId: categoryId ?? undefined,
          notes: notes.trim() || undefined,
        });
      }

      setSuccess('تم الحفظ بنجاح.');
      setAmount('');
      setNotes('');
      setDestAmount('');
      setRate('');
      setFeeAmount('');
      if (closeAfter) {
        setTimeout(() => onClose(), 400);
      } else {
        setTimeout(() => setSuccess(null), 1500);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const isToday = date === todayISO();
  const toggleLabel = isToday ? 'أمس' : 'اليوم';
  const handleToggleDate = () => {
    setDate(isToday ? addDays(todayISO(), -1) : todayISO());
  };

  return (
    <Modal open={open} onClose={onClose} title="تسجيل حركة">
      <div className="modal-body">
        <div className="tx-form">
          <div className="tx-tabs">
            <button
              type="button"
              className={`tx-tab${tab === 'EXPENSE' ? ' active' : ''}`}
              onClick={() => setTab('EXPENSE')}
            >
              مصروف
            </button>
            <button
              type="button"
              className={`tx-tab${tab === 'INCOME' ? ' active' : ''}`}
              onClick={() => setTab('INCOME')}
            >
              إيراد
            </button>
            <button
              type="button"
              className={`tx-tab${tab === 'TRANSFER' ? ' active' : ''}`}
              onClick={() => setTab('TRANSFER')}
            >
              تحويل
            </button>
            <button
              type="button"
              className={`tx-tab${tab === 'RETURN' ? ' active' : ''}`}
              onClick={() => setTab('RETURN')}
            >
              مرتجع
            </button>
          </div>

          {tab === 'RETURN' && (
            <div className="tx-subtabs">
              <button
                type="button"
                className={`tx-subtab${
                  returnKind === 'EXPENSE' ? ' active' : ''
                }`}
                onClick={() => setReturnKind('EXPENSE')}
              >
                مرتجع مصروف
              </button>
              <button
                type="button"
                className={`tx-subtab${
                  returnKind === 'INCOME' ? ' active' : ''
                }`}
                onClick={() => setReturnKind('INCOME')}
              >
                مرتجع إيراد
              </button>
            </div>
          )}

          {success !== null && (
            <div className="tx-success">{success}</div>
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
              {toggleLabel}
            </button>
          </div>

          <div className="form-select">
            <label className="form-select-label">
              {tab === 'TRANSFER' ? 'من محفظة' : 'المحفظة'}
            </label>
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

          {tab === 'TRANSFER' && (
            <div className="form-select">
              <label className="form-select-label">إلى محفظة</label>
              <select
                value={destWalletId ?? ''}
                onChange={(e) =>
                  setDestWalletId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">— اختر —</option>
                {(wallets ?? [])
                  .filter((w) => w.id !== walletId)
                  .map((w) => (
                    <option key={w.id} value={String(w.id)}>
                      {walletOptionLabel(w)}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="tx-amount-row">
            <div className="floating-input">
              <input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(formatAmountInput(e.target.value))}
                onFocus={(e) => e.target.select()}
                placeholder=" "
                autoComplete="off"
              />
              <label htmlFor="tx-amount">{amountLabel}</label>
            </div>
            {sourceCurrency && (
              <span className="tx-currency-suffix">
                {sourceCurrency.symbol ?? sourceCurrency.code}
              </span>
            )}
          </div>

          {exceedsBalance && sourceCurrency && (
            <InlineWarning>
              المبلغ يتجاوز رصيد المحفظة الحالي (
              {formatAmount(
                sourceBalance,
                sourceCurrency.decimalPlaces,
              )}{' '}
              {sourceCurrency.symbol ?? sourceCurrency.code}).
            </InlineWarning>
          )}

          {tab === 'TRANSFER' && !sameCurrency && (
            <>
              <div className="tx-amount-row">
                <div className="floating-input">
                  <input
                    id="tx-dest-amount"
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
                  <label htmlFor="tx-dest-amount">المبلغ المستلم</label>
                </div>
                {destCurrency && (
                  <span className="tx-currency-suffix">
                    {destCurrency.symbol ?? destCurrency.code}
                  </span>
                )}
              </div>

              <div className="floating-input">
                <input
                  id="tx-rate"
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
                <label htmlFor="tx-rate">سعر الصرف</label>
              </div>
            </>
          )}

          {tab === 'TRANSFER' && (
            <div className="tx-fee-section">
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={feeEnabled}
                  onChange={(e) => setFeeEnabled(e.target.checked)}
                />
                <span style={{ fontSize: 14 }}>توجد رسوم تحويل</span>
              </label>

              {feeEnabled && (
                <>
                  <div className="tx-amount-row">
                    <div className="floating-input">
                      <input
                        id="tx-fee"
                        type="text"
                        inputMode="decimal"
                        value={feeAmount}
                        onChange={(e) =>
                          setFeeAmount(formatAmountInput(e.target.value))
                        }
                        onFocus={(e) => e.target.select()}
                        placeholder=" "
                        autoComplete="off"
                      />
                      <label htmlFor="tx-fee">قيمة الرسوم</label>
                    </div>
                    <select
                      value={feeCurrency}
                      onChange={(e) =>
                        setFeeCurrency(
                          e.target.value as 'source' | 'destination',
                        )
                      }
                      style={{
                        padding: 12,
                        border: '1px solid var(--color-border)',
                        borderRadius: 6,
                        background: 'transparent',
                        color: 'inherit',
                        font: 'inherit',
                      }}
                    >
                      <option value="source">
                        {sourceCurrency?.symbol ?? 'عملة المصدر'}
                      </option>
                      <option value="destination">
                        {destCurrency?.symbol ?? 'عملة الهدف'}
                      </option>
                    </select>
                  </div>

                  <div className="form-select">
                    <label className="form-select-label">تصنيف الرسوم</label>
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
                          (c) => c.type === 'EXPENSE' || c.type === 'BOTH',
                        )
                        .map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          )}

          {tab !== 'TRANSFER' && (
            <div className="form-select">
              <label className="form-select-label">التصنيف (اختياري)</label>
              <select
                value={categoryId ?? ''}
                onChange={(e) =>
                  setCategoryId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">— بدون —</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="floating-input">
            <input
              id="tx-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder=" "
              autoComplete="off"
            />
            <label htmlFor="tx-notes">ملاحظات (اختياري)</label>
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
          onClick={() => handleSave(false)}
          disabled={busy || exceedsBalance}
        >
          {busy ? '...' : 'حفظ ومتابعة'}
        </button>
        <button
          type="button"
          className="modal-btn"
          onClick={() => handleSave(true)}
          disabled={busy || exceedsBalance}
        >
          حفظ وخروج
        </button>
      </div>
    </Modal>
  );
}