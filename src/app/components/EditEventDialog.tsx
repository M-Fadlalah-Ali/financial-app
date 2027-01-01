import {t, tParams, resolveServiceError} from '../i18n';
import { setEventTags } from '../../services/tagService';
import { TagPicker } from './TagPicker';
import { useTagsEnabled } from '../hooks/useTagsEnabled';
import '../styles/tags.css';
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
import { parseExchangeRate } from '../../domain/transferMath';
import {
  deleteEvent,
  updateAdjustment,
  updateStandardEvent,
} from '../../services/eventService';
import {
  deleteSplitTransaction,
  getSplitGroup,
  updateSplitTransaction,
} from '../../services/splitTransactionService';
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
import { AmountField } from './AmountField';
import '../styles/transaction.css';

interface Props {
  open: boolean;
  eventId: number | null;
  onClose: () => void;
}

type Kind = 'standard' | 'adjustment' | 'transfer' | 'split' | 'readonly';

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

const TYPE_LABEL_AR = (key: EventType): string => ({
  INCOME: t('tx.type.income'),
  EXPENSE: t('tx.type.expense'),
  TRANSFER: t('tx.type.transfer'),
  TRANSFER_FEE: t('tx.type.transferFee'),
  DEBT_CREATION: t('tx.type.debt'),
  DEBT_PAYMENT: t('tx.type.debtPayment'),
  DEBT_RECEIPT: t('tx.type.debtReceipt'),
  RETURN_EXPENSE: t('tx.type.returnExpense'),
  RETURN_INCOME: t('tx.type.returnIncome'),
  ADJUSTMENT: t('tx.adjustment'),
  INITIAL_BALANCE: t('tx.type.initialBalance'),
})[key];

function readOnlyMessage(type: EventType): string {
  switch (type) {
    case 'INITIAL_BALANCE':
      return t('wallet.openingReadOnlyDot');
    case 'DEBT_CREATION':
    case 'DEBT_PAYMENT':
    case 'DEBT_RECEIPT':
      return t('tx.debtTxsDot');
    case 'TRANSFER_FEE':
      return t('tx.feeAutoAdjustedDot');
    default:
      return t('plan.typeLockedHereDot');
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

  // 2.22.0 §7 — صفوف مجموعة الفاتورة عند فتح صف منها (التعديل كامل المجموعة).
  const splitGroupRows = useLiveQuery(
    async (): Promise<FinancialEvent[] | undefined> => {
      if (!open || !event || event.eventGroupId === undefined) return undefined;
      return getSplitGroup(event.eventGroupId);
    },
    [open, event],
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
  // 2.22.0 §7 — محرر الفاتورة: بنود المجموعة قابلة للتحرير.
  const [splitRows, setSplitRows] = useState<
    { amount: string; categoryId: number | null; notes: string }[]
  >([]);
  const [splitLoadedFor, setSplitLoadedFor] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [walletId, setWalletId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  // 2.20.0 §8.2 — وسوم الحركة قيد التحرير.
  const [tagIds, setTagIds] = useState<number[]>([]);
  const tagsEnabled = useTagsEnabled();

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

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2): خط
  // الأساس يُبنى من الحركة المحمَّلة، ويُكمَّل عند وصول الرسوم وبنود
  // الفاتورة (تحميل برمجي، لا تعديلاً من المستخدم).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
      amount,
      date,
      walletId,
      categoryId,
      notes,
      tagIds,
      direction,
      adjustmentNote,
      destWalletId,
      destAmount,
      rate,
      feeEnabled,
      feeAmount,
      feeCategoryId,
      splitRows,
    }) !== baseline;

  // Populate form when event loads.
  useEffect(() => {
    if (!open || !event || event.id !== eventId) return;
    const e = event;
    let loadedRate = '';
    if (
      e.exchangeRateValue !== undefined &&
      e.exchangeRateScale !== undefined
    ) {
      // R1 (2.23.0): toFixed يضمن صيغة عشرية ثابتة — String() قد يعطي
      // صيغة علمية للأسعار الصغيرة (6.9e-9) فتظهر خربشة في الحقل،
      // ثم تُقلَّم الأصفار الزائدة (144.9000000000 → 144.9).
      loadedRate = (e.exchangeRateValue / 10 ** e.exchangeRateScale)
        .toFixed(e.exchangeRateScale)
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, '');
    }
    const initial = {
      amount: formatAmountInput(String(toDisplayAmount(e.amount))),
      date: e.date ?? todayISO(),
      walletId: e.sourceWalletId,
      categoryId: e.categoryId ?? null,
      notes: e.notes ?? '',
      tagIds: e.tagIds ?? [],
      direction: e.adjustmentDirection ?? 'INCREASE',
      adjustmentNote: e.adjustmentNote ?? '',
      destWalletId: e.destinationWalletId ?? null,
      destAmount:
        e.destinationAmount !== undefined
          ? formatAmountInput(String(toDisplayAmount(e.destinationAmount)))
          : '',
      rate: loadedRate,
      feeEnabled: false,
      feeAmount: '',
      feeCategoryId: null,
      splitRows: [] as { amount: string; categoryId: number | null; notes: string }[],
    };
    setFeeEnabled(initial.feeEnabled);
    setFeeAmount(initial.feeAmount);
    setFeeCategoryId(initial.feeCategoryId);
    setAmount(initial.amount);
    setDate(initial.date);
    setWalletId(initial.walletId);
    setCategoryId(initial.categoryId);
    setNotes(initial.notes);
    setTagIds(initial.tagIds);
    setDirection(initial.direction);
    setAdjustmentNote(initial.adjustmentNote);
    setDestWalletId(initial.destWalletId);
    setDestAmount(initial.destAmount);
    setRate(initial.rate);
    setError(null);
    setBaseline(JSON.stringify(initial));
  }, [open, event, eventId]);

  // Populate fee when loaded.
  useEffect(() => {
    if (!open || !event || event.type !== 'TRANSFER') return;
    if (transferFee === undefined) return;
    if (transferFee.eventGroupId !== (event.eventGroupId ?? event.id)) return;
    const loadedFee = formatAmountInput(
      String(toDisplayAmount(transferFee.amount)),
    );
    const loadedFeeCategory = transferFee.categoryId ?? null;
    setFeeEnabled(true);
    setFeeAmount(loadedFee);
    setFeeCategoryId(loadedFeeCategory);
    // تحميل برمجي للرسوم — يُكمَّل الأساس بها.
    setBaseline((b) =>
      b === null
        ? b
        : JSON.stringify({
            ...JSON.parse(b),
            feeEnabled: true,
            feeAmount: loadedFee,
            feeCategoryId: loadedFeeCategory,
          }),
    );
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

  const kind: Kind | null = event
    ? event.eventGroupId !== undefined &&
      (event.type === 'INCOME' || event.type === 'EXPENSE')
      ? 'split'
      : classify(event.type)
    : null;
  useEffect(() => {
    if (!open) setSplitLoadedFor(null);
  }, [open]);
  // 2.22.0 §7 — تعبئة بنود الفاتورة عند التحميل (مرة لكل مجموعة).
  useEffect(() => {
    if (!open || kind !== 'split') return;
    if (splitGroupRows === undefined || splitGroupRows.length === 0) return;
    if (splitLoadedFor === splitGroupRows[0].eventGroupId) return;
    const loadedRows = splitGroupRows.map((r) => ({
      amount: formatAmountInput(String(toDisplayAmount(r.amount))),
      categoryId: r.categoryId ?? null,
      notes: r.notes ?? '',
    }));
    setSplitRows(loadedRows);
    setSplitLoadedFor(splitGroupRows[0].eventGroupId ?? null);
    // تحميل برمجي لبنود الفاتورة — يُكمَّل الأساس بها.
    setBaseline((b) =>
      b === null
        ? b
        : JSON.stringify({ ...JSON.parse(b), splitRows: loadedRows }),
    );
  }, [open, kind, splitGroupRows, splitLoadedFor]);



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
        throw new Error(t('tx.enterAmountDot'));
      }
      const storedAmount = toStoredAmount(cleanedAmount);
      if (storedAmount <= 0) {
        throw new Error(t('svc.recurring.amountPositive'));
      }

      if (kind === 'split') {
        if (walletId === null) {
          throw new Error(t('tx.chooseWalletDot'));
        }
        if (splitRows.length < 2) {
          throw new Error(t('svc.split.itemsRange'));
        }
        await updateSplitTransaction(event.eventGroupId as number, {
          type: event.type as 'INCOME' | 'EXPENSE',
          walletId,
          date,
          totalAmountStored: splitRows.reduce(
            (acc, r) =>
              acc +
              toStoredAmount(parseAmountInput(r.amount).trim() || '0'),
            0,
          ),
          items: splitRows.map((r) => ({
            amountStored: toStoredAmount(
              parseAmountInput(r.amount).trim() || '0',
            ),
            categoryId: r.categoryId ?? undefined,
            notes: r.notes.trim() || undefined,
          })),
          notes: notes.trim() || undefined,
          tagIds,
        }, event.updatedAt);
      } else if (kind === 'standard') {
        if (walletId === null) {
          throw new Error(t('tx.chooseWalletDot'));
        }
        await updateStandardEvent(event.id, {
          walletId,
          amountStored: storedAmount,
          date,
          categoryId: categoryId,
          notes: notes.trim(),
          // 2.38.0 — حارس التعديل المتزامن: توقيت الصف كما فُتح.
          expectedUpdatedAt: event.updatedAt,
        });
      } else if (kind === 'adjustment') {
        if (walletId === null) {
          throw new Error(t('tx.chooseWalletDot'));
        }
        if (!adjustmentNote.trim()) {
          throw new Error(t('tx.adjustReasonRequiredDot'));
        }
        await updateAdjustment(event.id, {
          walletId,
          amountStored: storedAmount,
          direction,
          adjustmentNote: adjustmentNote.trim(),
          date,
          notes: notes.trim(),
          // 2.38.0 — حارس التعديل المتزامن: توقيت الصف كما فُتح.
          expectedUpdatedAt: event.updatedAt,
        });
      } else if (kind === 'transfer') {
        if (walletId === null || destWalletId === null) {
          throw new Error(t('tx.chooseBothWalletsDot'));
        }
        if (walletId === destWalletId) {
          throw new Error(t('tx.sameWalletsDot'));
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
            throw new Error(t('tx.enterReceivedDot'));
          }
          if (rate.trim() === '') {
            throw new Error(t('tx.enterRateDot'));
          }
          input.destinationAmountStored = toStoredAmount(cleanedDest);
          // R1 (جولة إصلاح QC 2.23.0): الترميز اليدوي القديم
          // (Math.round(r * 100) بمقياس ثابت 2) كان يكسر الأسعار الصغيرة
          // بصمت — 0.0069 تُخزَّن 0.01 (انحراف 44.9%) — بينما نافذة الإضافة
          // تحوّل الدقيق نفسه منذ 2.10.0. نوحّد المسارين على parseExchangeRate.
          const parsed = parseExchangeRate(
            parseAmountInput(rate).trim(),
          );
          input.rateValue = parsed.value;
          input.rateScale = parsed.scale;
        } else if (!feeEnabled) {
          input.destinationAmountStored = storedAmount;
        }

        if (feeEnabled) {
          const cleanedFee = parseAmountInput(feeAmount).trim();
          if (cleanedFee === '') {
            throw new Error(t('tx.enterFeeDot'));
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

      if (kind !== 'split') {
        await setEventTags(event.id, tagIds);
      }

      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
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
      } else if (kind === 'split') {
        await deleteSplitTransaction(event.eventGroupId as number);
      } else if (kind === 'standard' || kind === 'adjustment') {
        await deleteEvent(event.id);
      }
      setConfirmDelete(false);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  if (!open || !event || !kind) return null;

  const titleMap: Record<Kind, string> = {
    split:
      splitGroupRows !== undefined && splitGroupRows.length > 0
        ? tParams('tx.split.editTitle', { n: splitGroupRows.length })
        : t('events.editTx'),
    standard: t('events.editTx'),
    adjustment: t('plan.editSettlement'),
    transfer: t('events.editTransfer'),
    readonly: t('events.txDetails'),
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
      <Modal open={open} onClose={onClose} dirty={dirty} title={titleMap[kind]}>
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
                    {TYPE_LABEL_AR(event.type)}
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
                    {kind === 'transfer' ? t('common.fromWalletShort') : t('common.wallet')}
                    {walletLocked && t('wallet.lockedLinkedParen')}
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
                    <option value="">{t('common.chooseDash')}</option>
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
                    <label className="form-select-label">{t('common.toWallet')}</label>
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
                      <option value="">{t('common.chooseDash')}</option>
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
                {kind === 'split' ? (
                  <div className="tx-split-section">
                    <div className="tx-split-rows">
                      {splitRows.map((row, idx) => (
                        <div className="tx-split-row" key={idx}>
                          <AmountField
                            id={`edit-split-amount-${idx}`}
                            label={t('tx.split.itemAmount')}
                            value={row.amount}
                            onValueChange={(v) =>
                              setSplitRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, amount: v } : r,
                                ),
                              )
                            }
                          />
                          <select
                            value={row.categoryId ?? ''}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? {
                                        ...r,
                                        categoryId:
                                          e.target.value === ''
                                            ? null
                                            : Number(e.target.value),
                                      }
                                    : r,
                                ),
                              )
                            }
                          >
                            <option value="">{t('common.none')}</option>
                            {filteredCategories.map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, notes: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            placeholder={t('tx.split.itemNotes')}
                            className="tx-split-notes"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="tx-amount-row">
                    <AmountField
                      id="edit-amount"
                      label={t('common.amount')}
                      value={amount}
                      onValueChange={setAmount}
                    />
                    {sourceCurrency && (
                      <span className="tx-currency-suffix">
                        {sourceCurrency.symbol ?? sourceCurrency.code}
                      </span>
                    )}
                  </div>
                )}

                {/* Destination amount + rate (cross-currency transfer) */}
                {kind === 'transfer' && !sameCurrency && (
                  <>
                    <div className="tx-amount-row">
                      <AmountField
                        id="edit-dest-amount"
                        label={t('tx.receivedAmount')}
                        value={destAmount}
                        onValueChange={setDestAmount}
                      />
                      {destCurrency && (
                        <span className="tx-currency-suffix">
                          {destCurrency.symbol ?? destCurrency.code}
                        </span>
                      )}
                    </div>

                    <AmountField
                      id="edit-rate"
                      label={t('tx.exchangeRate')}
                      value={rate}
                      onValueChange={setRate}
                    />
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
                        {t('tx.increase')}
                      </button>
                      <button
                        type="button"
                        className={`tx-subtab${
                          direction === 'DECREASE' ? ' active' : ''
                        }`}
                        onClick={() => setDirection('DECREASE')}
                      >
                        {t('tx.decrease')}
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
                      <label htmlFor="edit-adj-note">{t('tx.adjustReason')}</label>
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
                      <span style={{ fontSize: 14 }}>{t('tx.hasFee')}</span>
                    </label>

                    {feeEnabled && (
                      <>
                        <div className="tx-amount-row">
                          <AmountField
                            id="edit-fee"
                            label={t('tx.feeAmount')}
                            value={feeAmount}
                            onValueChange={setFeeAmount}
                          />
                          {sourceCurrency && (
                            <span className="tx-currency-suffix">
                              {sourceCurrency.symbol ?? sourceCurrency.code}
                            </span>
                          )}
                        </div>

                        <div className="form-select">
                          <label className="form-select-label">
                            {t('tx.feeCategory')}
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
                            <option value="">{t('common.chooseDash')}</option>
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
                      {t('common.categoryOptional')}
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
                      <option value="">{t('common.none')}</option>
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
                  <label htmlFor="edit-notes">{t('common.notesOptional')}</label>
                </div>

                {tagsEnabled && (
                  <div className="tx-tags-section">
                    <span className="filter-label">{t('tags.section')}</span>
                    <TagPicker selected={tagIds} onChange={setTagIds} />
                  </div>
                )}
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
                {busy ? '...' : t('common.save')}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
              >
                {t('common.delete')}
              </button>
            </>
          )}
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            {isEditable ? t('common.cancel') : t('common.close')}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        message={
          kind === 'split' && splitGroupRows !== undefined
            ? tParams('tx.split.deleteConfirm', { n: splitGroupRows.length })
            : t('tx.deleteForeverDot2')
        }
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}