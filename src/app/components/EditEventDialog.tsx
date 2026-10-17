import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  AdjustmentDirection,
  Category,
  Currency,
  EventType,
  FinancialEvent,
  PlanPayment,
  Wallet,
} from '../../db/types';
import { toDisplayAmount, toStoredAmount } from '../../domain/mathService';
import {
  deleteEvent,
  updateAdjustment,
  updateStandardEvent,
} from '../../services/eventService';
import {
  deleteTransfer,
  updateTransfer,
} from '../../services/transferService';
import {
  formatAmountInput,
  parseAmountInput,
} from '../utils/amountInput';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import '../styles/transaction.css';

interface Props {
  open: boolean;
  eventId: number | null;
  onClose: () => void;
}

type Kind = 'standard' | 'adjustment' | 'transfer' | 'readonly';

const STANDARD_TYPES: EventType[] = [
  'INCOME',
  'EXPENSE',
  'RETURN_EXPENSE',
  'RETURN_INCOME',
];

function classify(type: EventType): Kind {
  if (STANDARD_TYPES.includes(type)) return 'standard';
  if (type === 'ADJUSTMENT') return 'adjustment';
  if (type === 'TRANSFER') return 'transfer';
  return 'readonly';
}

const TYPE_LABEL_AR: Record<EventType, string> = {
  INCOME: 'إيراد',
  EXPENSE: 'مصروف',
  TRANSFER: 'تحويل',
  TRANSFER_FEE: 'رسوم تحويل',
  DEBT_CREATION: 'دين',
  DEBT_PAYMENT: 'سداد دين',
  DEBT_RECEIPT: 'قبض دين',
  RETURN_EXPENSE: 'مرتجع مصروف',
  RETURN_INCOME: 'مرتجع إيراد',
  ADJUSTMENT: 'تسوية',
  INITIAL_BALANCE: 'رصيد بدئي',
};

function readOnlyMessage(type: EventType): string {
  switch (type) {
    case 'INITIAL_BALANCE':
      return 'الرصيد البدئي يُعدَّل من شاشة إدارة المحفظة (الإعدادات ← محافظ).';
    case 'DEBT_CREATION':
    case 'DEBT_PAYMENT':
    case 'DEBT_RECEIPT':
      return 'حركات الديون تُعدَّل من شاشة الديون.';
    case 'TRANSFER_FEE':
      return 'رسوم التحويل تُعدَّل تلقائياً مع التحويل المرتبط بها.';
    default:
      return 'لا يمكن تعديل هذا النوع من هنا.';
  }
}

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function EditEventDialog({ open, eventId, onClose }: Props) {
  const event = useLiveQuery(
    async (): Promise<FinancialEvent | undefined> => {
      if (!open || eventId === null) return undefined;
      return db.table('financialEvents').get(eventId);
    },
    [open, eventId],
  );

  const wallets = useLiveQuery(
    async (): Promise<Wallet[]> => db.table('wallets').toArray(),
    [],
  );

  const currencies = useLiveQuery(
    async (): Promise<Currency[]> => db.table('currencies').toArray(),
    [],
  );

  const categories = useLiveQuery(
    async (): Promise<Category[]> => db.table('categories').toArray(),
    [],
  );

  // Check if this event is linked to a plan payment.
  const planPayment = useLiveQuery(
    async (): Promise<PlanPayment | undefined> => {
      if (!open || eventId === null) return undefined;
      return db
        .table('planPayments')
        .where('financialEventId')
        .equals(eventId)
        .first();
    },
    [open, eventId],
  );

  // Fee (for transfers).
  const transferFee = useLiveQuery(
    async (): Promise<FinancialEvent | undefined> => {
      if (!open || !event || event.type !== 'TRANSFER') return undefined;
      const group = event.eventGroupId ?? event.id;
      const events: FinancialEvent[] = await db
        .table('financialEvents')
        .where('eventGroupId')
        .equals(group)
        .toArray();
      return events.find((e) => e.type === 'TRANSFER_FEE');
    },
    [open, event?.id, event?.type, event?.eventGroupId],
  );

  // ---- Form state ----
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [walletId, setWalletId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [direction, setDirection] = useState<AdjustmentDirection>('INCREASE');
  const [adjustmentNote, setAdjustmentNote] = useState('');

  const [destWalletId, setDestWalletId] = useState<number | null>(null);
  const [destAmount, setDestAmount] = useState('');
  const [rate, setRate] = useState('');
  const [feeEnabled, setFeeEnabled] = useState(false);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeCategoryId, setFeeCategoryId] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Populate form when event loads.
  useEffect(() => {
    if (!open || !event) return;
    const e = event;
    setAmount(formatAmountInput(String(toDisplayAmount(e.amount))));
    setDate(e.date ?? todayISO());
    setWalletId(e.sourceWalletId);
    setCategoryId(e.categoryId ?? null);
    setNotes(e.notes ?? '');
    setDirection(e.adjustmentDirection ?? 'INCREASE');
    setAdjustmentNote(e.adjustmentNote ?? '');
    setDestWalletId(e.destinationWalletId ?? null);
    setDestAmount(
      e.destinationAmount !== undefined
        ? formatAmountInput(String(toDisplayAmount(e.destinationAmount)))
        : '',
    );
    if (
      e.exchangeRateValue !== undefined &&
      e.exchangeRateScale !== undefined
    ) {
      setRate(
        String(e.exchangeRateValue / 10 ** e.exchangeRateScale),
      );
    } else {
      setRate('');
    }
    setError(null);
  }, [open, event]);

  // Populate fee when loaded.
  useEffect(() => {
    if (!open || !event || event.type !== 'TRANSFER') return;
    if (transferFee === undefined) return;
    setFeeEnabled(true);
    setFeeAmount(
      formatAmountInput(String(toDisplayAmount(transferFee.amount))),
    );
    setFeeCategoryId(transferFee.categoryId ?? null);
  }, [open, event, transferFee]);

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

  const kind = event ? classify(event.type) : null;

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

  const walletLocked = planPayment !== undefined;

  const handleSave = async () => {
    if (!event) return;
    setBusy(true);
    setError(null);
    try {
      const cleanedAmount = parseAmountInput(amount).trim();
      if (cleanedAmount === '') {
        throw new Error('يجب إدخال المبلغ.');
      }
      const storedAmount = toStoredAmount(cleanedAmount);
      if (storedAmount <= 0) {
        throw new Error('المبلغ يجب أن يكون موجباً.');
      }

      if (kind === 'standard') {
        if (walletId === null) {
          throw new Error('يجب اختيار محفظة.');
        }
        await updateStandardEvent(event.id, {
          walletId,
          amountStored: storedAmount,
          date,
          categoryId: categoryId,
          notes: notes.trim() || undefined,
        });
      } else if (kind === 'adjustment') {
        if (walletId === null) {
          throw new Error('يجب اختيار محفظة.');
        }
        if (!adjustmentNote.trim()) {
          throw new Error('سبب التسوية مطلوب.');
        }
        await updateAdjustment(event.id, {
          walletId,
          amountStored: storedAmount,
          direction,
          adjustmentNote: adjustmentNote.trim(),
          date,
          notes: notes.trim() || undefined,
        });
      } else if (kind === 'transfer') {
        if (walletId === null || destWalletId === null) {
          throw new Error('يجب اختيار المحفظتين.');
        }
        if (walletId === destWalletId) {
          throw new Error('المصدر والهدف يجب أن يكونا مختلفين.');
        }

        const input: Parameters<typeof updateTransfer>[1] = {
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
          const r = Number(rate.trim());
          if (!Number.isFinite(r) || r <= 0) {
            throw new Error('سعر الصرف غير صالح.');
          }
          input.rateValue = Math.round(r * 100);
          input.rateScale = 2;
        } else {
          input.destinationAmountStored = storedAmount;
        }

        if (feeEnabled) {
          const cleanedFee = parseAmountInput(feeAmount).trim();
          if (cleanedFee === '') {
            throw new Error('يجب إدخال قيمة الرسوم.');
          }
          input.feeStored = toStoredAmount(cleanedFee);
          input.feeCurrency = 'source';
          input.feeCategoryId = feeCategoryId ?? undefined;
        }

        if (notes.trim() !== '') {
          input.notes = notes.trim();
        }

        await updateTransfer(event.id, input);
      }

      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    setBusy(true);
    setError(null);
    try {
      if (kind === 'transfer') {
        await deleteTransfer(event.id);
      } else if (kind === 'standard' || kind === 'adjustment') {
        await deleteEvent(event.id);
      }
      setConfirmDelete(false);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  if (!open || !event || !kind) return null;

  const titleMap: Record<Kind, string> = {
    standard: 'تعديل حركة',
    adjustment: 'تعديل تسوية',
    transfer: 'تعديل تحويل',
    readonly: 'تفاصيل الحركة',
  };

  const categoryFilter =
    event.type === 'INCOME' || event.type === 'RETURN_INCOME'
      ? 'INCOME'
      : 'EXPENSE';

  const filteredCategories = (categories ?? [])
    .filter(
      (c) =>
        !c.isArchived &&
        (c.type === categoryFilter || c.type === 'BOTH'),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const isEditable = kind !== 'readonly';

  return (
    <>
      <Modal open={open} onClose={onClose} title={titleMap[kind]}>
        <div className="modal-body">
          <div className="tx-form">
            {error !== null && <div className="form-error">{error}</div>}

            {kind === 'readonly' && (
              <div className="tx-success">{readOnlyMessage(event.type)}</div>
            )}

            {isEditable && (
              <>
                <div className="tx-tabs" style={{ pointerEvents: 'none' }}>
                  <button
                    type="button"
                    className="tx-tab active"
                    tabIndex={-1}
                  >
                    {TYPE_LABEL_AR[event.type]}
                  </button>
                </div>

                {/* Date */}
                <div className="tx-date-row">
                  <input
                    type="date"
                    className="tx-date-display"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>

                {/* Source wallet */}
                <div className="form-select">
                  <label className="form-select-label">
                    {kind === 'transfer' ? 'من محفظة' : 'المحفظة'}
                    {walletLocked && ' (مقفلة — مرتبطة بخطة)'}
                  </label>
                  <select
                    value={walletId ?? ''}
                    onChange={(e) =>
                      setWalletId(
                        e.target.value === '' ? null : Number(e.target.value),
                      )
                    }
                    disabled={walletLocked}
                  >
                    <option value="">— اختر —</option>
                    {(wallets ?? [])
                      .filter((w) => !w.isArchived)
                      .map((w) => (
                        <option key={w.id} value={String(w.id)}>
                          {w.name}
                        </option>
                      ))}
                  </select>
                </div>

                {/* Destination wallet (transfer only) */}
                {kind === 'transfer' && (
                  <div className="form-select">
                    <label className="form-select-label">إلى محفظة</label>
                    <select
                      value={destWalletId ?? ''}
                      onChange={(e) =>
                        setDestWalletId(
                          e.target.value === ''
                            ? null
                            : Number(e.target.value),
                        )
                      }
                    >
                      <option value="">— اختر —</option>
                      {(wallets ?? [])
                        .filter((w) => !w.isArchived && w.id !== walletId)
                        .map((w) => (
                          <option key={w.id} value={String(w.id)}>
                            {w.name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Amount */}
                <div className="tx-amount-row">
                  <div className="floating-input">
                    <input
                      id="edit-amount"
                      type="text"
                      inputMode="decimal"
                      value={amount}
                      onChange={(e) =>
                        setAmount(formatAmountInput(e.target.value))
                      }
                      placeholder=" "
                      autoComplete="off"
                    />
                    <label htmlFor="edit-amount">المبلغ</label>
                  </div>
                  {sourceCurrency && (
                    <span className="tx-currency-suffix">
                      {sourceCurrency.symbol ?? sourceCurrency.code}
                    </span>
                  )}
                </div>

                {/* Destination amount + rate (cross-currency transfer) */}
                {kind === 'transfer' && !sameCurrency && (
                  <>
                    <div className="tx-amount-row">
                      <div className="floating-input">
                        <input
                          id="edit-dest-amount"
                          type="text"
                          inputMode="decimal"
                          value={destAmount}
                          onChange={(e) =>
                            setDestAmount(formatAmountInput(e.target.value))
                          }
                          placeholder=" "
                          autoComplete="off"
                        />
                        <label htmlFor="edit-dest-amount">
                          المبلغ المستلم
                        </label>
                      </div>
                      {destCurrency && (
                        <span className="tx-currency-suffix">
                          {destCurrency.symbol ?? destCurrency.code}
                        </span>
                      )}
                    </div>

                    <div className="floating-input">
                      <input
                        id="edit-rate"
                        type="text"
                        inputMode="decimal"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        placeholder=" "
                        autoComplete="off"
                      />
                      <label htmlFor="edit-rate">سعر الصرف</label>
                    </div>
                  </>
                )}

                {/* Adjustment direction + note */}
                {kind === 'adjustment' && (
                  <>
                    <div className="tx-subtabs">
                      <button
                        type="button"
                        className={`tx-subtab${
                          direction === 'INCREASE' ? ' active' : ''
                        }`}
                        onClick={() => setDirection('INCREASE')}
                      >
                        زيادة
                      </button>
                      <button
                        type="button"
                        className={`tx-subtab${
                          direction === 'DECREASE' ? ' active' : ''
                        }`}
                        onClick={() => setDirection('DECREASE')}
                      >
                        نقصان
                      </button>
                    </div>

                    <div className="floating-input">
                      <input
                        id="edit-adj-note"
                        type="text"
                        value={adjustmentNote}
                        onChange={(e) => setAdjustmentNote(e.target.value)}
                        placeholder=" "
                        autoComplete="off"
                      />
                      <label htmlFor="edit-adj-note">سبب التسوية</label>
                    </div>
                  </>
                )}

                {/* Fee (transfer only) */}
                {kind === 'transfer' && (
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
                              id="edit-fee"
                              type="text"
                              inputMode="decimal"
                              value={feeAmount}
                              onChange={(e) =>
                                setFeeAmount(
                                  formatAmountInput(e.target.value),
                                )
                              }
                              placeholder=" "
                              autoComplete="off"
                            />
                            <label htmlFor="edit-fee">قيمة الرسوم</label>
                          </div>
                          {sourceCurrency && (
                            <span className="tx-currency-suffix">
                              {sourceCurrency.symbol ?? sourceCurrency.code}
                            </span>
                          )}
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
                                  !c.isArchived &&
                                  (c.type === 'EXPENSE' ||
                                    c.type === 'BOTH'),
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

                {/* Category */}
                {kind === 'standard' && (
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
                      {filteredCategories.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Notes */}
                <div className="floating-input">
                  <input
                    id="edit-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder=" "
                    autoComplete="off"
                  />
                  <label htmlFor="edit-notes">ملاحظات (اختياري)</label>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modal-footer">
          {isEditable && (
            <>
              <button
                type="button"
                className="modal-btn primary"
                onClick={handleSave}
                disabled={busy}
              >
                {busy ? '...' : 'حفظ'}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
              >
                حذف
              </button>
            </>
          )}
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            {isEditable ? 'إلغاء' : 'إغلاق'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        message="سيتم حذف هذه الحركة نهائياً. لا يمكن التراجع."
        confirmLabel="حذف"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}