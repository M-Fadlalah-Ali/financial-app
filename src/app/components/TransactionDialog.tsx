import {t, tParams, resolveServiceError} from '../i18n';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Wallet } from '../../db/types';
import { toDisplayAmount, toStoredAmount } from '../../domain/mathService';
import { splitRemainingStored } from '../../domain/splitInvoiceMath';
import { parseExchangeRate } from '../../domain/transferMath';
import { createStandardEvent } from '../../services/eventService';
import {
  createSplitTransaction,
  SPLIT_MAX_ITEMS,
} from '../../services/splitTransactionService';
import { setEventTags } from '../../services/tagService';
import { TagPicker } from './TagPicker';
import { useTagsEnabled } from '../hooks/useTagsEnabled';
import '../styles/tags.css';
import { createTransfer } from '../../services/transferService';
import { resolveInitialEventType } from '../../services/settingsService';
import {
  parseAmountInput,
  formatAmountInput,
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
import { AmountField } from './AmountField';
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
  // 2.20.0 §8.2 — وسوم الحركة الجديدة.
  const [tagIds, setTagIds] = useState<number[]>([]);
  const tagsEnabled = useTagsEnabled();

  // 2.22.0 §6 — وضع الفاتورة متعددة البنود (الإيراد/المصروف فقط).
  const [splitMode, setSplitMode] = useState(false);
  const [splitTotal, setSplitTotal] = useState('');
  interface SplitRow {
    amount: string;
    categoryId: number | null;
    notes: string;
  }
  const [splitRows, setSplitRows] = useState<SplitRow[]>([
    { amount: '', categoryId: null, notes: '' },
    { amount: '', categoryId: null, notes: '' },
  ]);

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

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (قراءة تجربة
  // المستخدم، العيب 2): لمسة خارج النافذة أو زر × تسألان قبل إضاعة
  // ما كُتب. المقارنة على حقول البيانات وحدها دون مفاتيح العرض
  // (التبويب ووضع الفاتورة)، وخط الأساس يُحدَّث بعد كل حفظ ناجح
  // وبعد الاختيار البرمجي للمحفظة الافتراضية.
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
      date,
      walletId,
      amount,
      categoryId,
      notes,
      tagIds,
      returnKind,
      splitTotal,
      splitRows,
      destWalletId,
      destAmount,
      rate,
      feeEnabled,
      feeAmount,
      feeCurrency,
      feeCategoryId,
    }) !== baseline;

  useEffect(() => {
    if (!open) return;
    const initial = {
      date: todayISO(),
      walletId: null as number | null,
      amount: '',
      categoryId: null as number | null,
      notes: '',
      // مع سائر الحقول: الوسوم تُصفَّر عند الفتح أيضاً (كانت تبقى من
      // جلسة سابقة أُغلقت بلا حفظ — ظاهرة مقاربة لعيب الحارس نفسه).
      tagIds: [] as number[],
      returnKind: 'EXPENSE' as ReturnKind,
      splitTotal: '',
      splitRows: [
        { amount: '', categoryId: null, notes: '' },
        { amount: '', categoryId: null, notes: '' },
      ] as SplitRow[],
      destWalletId: null as number | null,
      destAmount: '',
      rate: '',
      feeEnabled: false,
      feeAmount: '',
      feeCurrency: 'source' as 'source' | 'destination',
      feeCategoryId: null as number | null,
    };
    setDate(initial.date);
    setWalletId(initial.walletId);
    setAmount(initial.amount);
    setCategoryId(initial.categoryId);
    setNotes(initial.notes);
    setTagIds(initial.tagIds);
    setDestWalletId(initial.destWalletId);
    setDestAmount(initial.destAmount);
    setRate(initial.rate);
    setFeeEnabled(initial.feeEnabled);
    setFeeAmount(initial.feeAmount);
    setFeeCurrency(initial.feeCurrency);
    setFeeCategoryId(initial.feeCategoryId);
    setReturnKind(initial.returnKind);
    setSplitMode(false);
    setSplitTotal(initial.splitTotal);
    setSplitRows(initial.splitRows);
    setError(null);
    setBusy(false);
    setSuccess(null);
    setBaseline(JSON.stringify(initial));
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
      // اختيار برمجي للمحفظة الأولى — يُحدَّث الأساس معه.
      setBaseline(
        JSON.stringify({
          date: todayISO(),
          walletId: wallets[0].id,
          amount: '',
          categoryId: null,
          notes: '',
          tagIds: [],
          returnKind: 'EXPENSE',
          splitTotal: '',
          splitRows: [
            { amount: '', categoryId: null, notes: '' },
            { amount: '', categoryId: null, notes: '' },
          ],
          destWalletId: null,
          destAmount: '',
          rate: '',
          feeEnabled: false,
          feeAmount: '',
          feeCurrency: 'source',
          feeCategoryId: null,
        }),
      );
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
    if (tab === 'EXPENSE') return t('debt.payAmount');
    if (tab === 'INCOME') return t('debt.receiveAmount');
    if (tab === 'TRANSFER') return t('tx.outgoingAmount');
    if (returnKind === 'EXPENSE') return t('debt.reclaimAmount');
    return t('debt.returnAmount');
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
        throw new Error(t('tx.chooseWalletDot'));
      }
      // 2.22.0 §6 — وضع الفاتورة: حفظ مبكر قبل فحوص المسار المفرد
      // (حقل المبلغ المفرد مخفي هنا وفحصه يرفض بلا داعٍ).
      if (splitMode && (tab === 'EXPENSE' || tab === 'INCOME')) {
        if (parseAmountInput(splitTotal).trim() === '') {
          throw new Error(t('tx.enterAmountDot'));
        }
        await createSplitTransaction({
          type: tab,
          walletId,
          date,
          totalAmountStored: splitTotalStored,
          items: splitRows.map((r) => ({
            amountStored: toStoredAmount(
              parseAmountInput(r.amount).trim() || '0',
            ),
            categoryId: r.categoryId ?? undefined,
            notes: r.notes.trim() || undefined,
          })),
          notes: notes.trim() || undefined,
          tagIds: tagIds.length > 0 ? tagIds : undefined,
        });
        setSuccess(t('common.savedOkDot'));
        // 2.34.1 (ملاحظة المالك): بعد الحفظ تبدأ فاتورة جديدة بلا بقايا —
        // البنود والإجمالي والتصنيف والوضع كلها تُصفَّر (بقاؤها كان يعيد
        // توليد الإدخال نفسه عند ضغطة حفظ أخرى).
        setAmount('');
        setNotes('');
        setTagIds([]);
        setCategoryId(null);
        setSplitTotal('');
        setSplitRows([
          { amount: '', categoryId: null, notes: '' },
          { amount: '', categoryId: null, notes: '' },
        ]);
        setSplitMode(false);
        // حُفظ — يُحدَّث الأساس إلى ما بعد الحفظ فلا يسأل الإغلاق عنه.
        setBaseline(
          JSON.stringify({
            date,
            walletId,
            amount: '',
            categoryId: null,
            notes: '',
            tagIds: [],
            returnKind,
            splitTotal: '',
            splitRows: [
              { amount: '', categoryId: null, notes: '' },
              { amount: '', categoryId: null, notes: '' },
            ],
            destWalletId,
            destAmount,
            rate,
            feeEnabled,
            feeAmount,
            feeCurrency,
            feeCategoryId,
          }),
        );
        if (closeAfter) {
          setTimeout(() => onClose(), 400);
        } else {
          setTimeout(() => setSuccess(null), 1500);
        }
        return;
      }

      const cleanedAmount = parseAmountInput(amount).trim();
      if (cleanedAmount === '') {
        throw new Error(t('tx.enterAmountDot'));
      }
      const storedAmount = toStoredAmount(cleanedAmount);
      if (storedAmount <= 0) {
        throw new Error(t('svc.recurring.amountPositive'));
      }

      if (tab === 'TRANSFER') {
        if (destWalletId === null) {
          throw new Error(t('tx.chooseTargetDot'));
        }
        if (destWalletId === walletId) {
          throw new Error(t('tx.sameWalletsDot'));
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
            throw new Error(t('tx.enterReceivedDot'));
          }
          if (rate.trim() === '') {
            throw new Error(t('tx.enterRateDot'));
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
            throw new Error(t('tx.enterFeeDot'));
          }
          input.feeStored = toStoredAmount(cleanedFee);
          input.feeCurrency = feeCurrency;
          if (feeCategoryId === null) {
            throw new Error(t('tx.chooseFeeCategoryDot'));
          }
          input.feeCategoryId = feeCategoryId;
        }

        if (notes.trim() !== '') {
          input.notes = notes.trim();
        }

        const eventId = await createTransfer(input);
        if (tagIds.length > 0) {
          await setEventTags(eventId, tagIds);
        }
      } else {
        const type =
          tab === 'RETURN'
            ? returnKind === 'EXPENSE'
              ? 'RETURN_EXPENSE'
              : 'RETURN_INCOME'
            : tab === 'INCOME'
            ? 'INCOME'
            : 'EXPENSE';

        const eventId = await createStandardEvent({
            type,
            walletId,
            amountStored: storedAmount,
            date,
            categoryId: categoryId ?? undefined,
            notes: notes.trim() || undefined,
          });
        if (tagIds.length > 0) {
          await setEventTags(eventId, tagIds);
        }
      }

      setSuccess(t('common.savedOkDot'));
      // 2.34.1 (ملاحظة المالك): يبدأ إدخال جديد نظيفاً — تصفير التصنيف
      // مع سائر الحقول بعد الحفظ (بقاؤه من آخر استعمال لم يكن مطلوباً)،
      // والفاتورة أيضاً إن كانت مفتوحة.
      setAmount('');
      setNotes('');
      setTagIds([]);
      setCategoryId(null);
      setDestAmount('');
      setRate('');
      setFeeAmount('');
      setSplitTotal('');
      setSplitRows([
        { amount: '', categoryId: null, notes: '' },
        { amount: '', categoryId: null, notes: '' },
      ]);
      setSplitMode(false);
      // حُفظ — يُحدَّث الأساس إلى ما بعد الحفظ فلا يسأل الإغلاق عنه.
      setBaseline(
        JSON.stringify({
          date,
          walletId,
          amount: '',
          categoryId: null,
          notes: '',
          tagIds: [],
          returnKind,
          splitTotal: '',
          splitRows: [
            { amount: '', categoryId: null, notes: '' },
            { amount: '', categoryId: null, notes: '' },
          ],
          destWalletId,
          destAmount: '',
          rate: '',
          feeEnabled,
          feeAmount: '',
          feeCurrency,
          feeCategoryId,
        }),
      );
      if (closeAfter) {
        setTimeout(() => onClose(), 400);
      } else {
        setTimeout(() => setSuccess(null), 1500);
      }
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  // 2.22.0 §6 — مجموع البنود الحي مقابل إجمالي الفاتورة.
  const splitTotalStored = splitMode
    ? toStoredAmount(parseAmountInput(splitTotal).trim() || '0')
    : 0;
  const splitSumStored = splitRows.reduce(
    (acc, r) => acc + toStoredAmount(parseAmountInput(r.amount).trim() || '0'),
    0,
  );
  const splitBalanced =
    splitMode &&
    splitTotalStored > 0 &&
    splitSumStored === splitTotalStored &&
    splitRows.length >= 2 &&
    splitRows.every((r) => {
      const v = toStoredAmount(parseAmountInput(r.amount).trim() || '0');
      return v > 0;
    });

  // 2.34.1 — إصلاح عرض قيم الفاتورة: بمنازل عملة المحفظة، لا بقسمة
  // يدوية على ١٠٠ (التخزين بمقياس ١٠٬٠٠٠ فكانت القيم تنتفخ مئة ضعف —
  // ملاحظة المالك رقم 6 على تجربة 2.33.0).
  const walletDp = sourceCurrency?.decimalPlaces ?? 2;

  const isToday = date === todayISO();
  const toggleLabel = isToday ? t('common.yesterday') : t('common.todayShort');
  const handleToggleDate = () => {
    setDate(isToday ? addDays(todayISO(), -1) : todayISO());
  };

  return (
    <Modal open={open} onClose={onClose} dirty={dirty} title={t('events.recordTx')}>
      <div className="modal-body">
        <div className="tx-form">
          <div className="tx-tabs">
            <button
              type="button"
              className={`tx-tab${tab === 'EXPENSE' ? ' active' : ''}`}
              onClick={() => setTab('EXPENSE')}
            >
              {t('tx.type.expense')}
            </button>
            <button
              type="button"
              className={`tx-tab${tab === 'INCOME' ? ' active' : ''}`}
              onClick={() => setTab('INCOME')}
            >
              {t('tx.type.income')}
            </button>
            <button
              type="button"
              className={`tx-tab${tab === 'TRANSFER' ? ' active' : ''}`}
              onClick={() => setTab('TRANSFER')}
            >
              {t('tx.type.transfer')}
            </button>
            <button
              type="button"
              className={`tx-tab${tab === 'RETURN' ? ' active' : ''}`}
              onClick={() => setTab('RETURN')}
            >
              {t('tx.returnShort')}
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
                {t('tx.type.returnExpense')}
              </button>
              <button
                type="button"
                className={`tx-subtab${
                  returnKind === 'INCOME' ? ' active' : ''
                }`}
                onClick={() => setReturnKind('INCOME')}
              >
                {t('tx.type.returnIncome')}
              </button>
            </div>
          )}

          {success !== null && (
            <div className="tx-success">{success}</div>
          )}

          {(tab === 'EXPENSE' || tab === 'INCOME') && (
            <div className="tx-split-toggle">
              <label>
                <input
                  type="checkbox"
                  checked={splitMode}
                  onChange={(e) => setSplitMode(e.target.checked)}
                />
                <span>{t('tx.split.toggle')}</span>
              </label>
              {splitMode && (
                <span className="tx-split-hint">{t('tx.split.hint')}</span>
              )}
            </div>
          )}

          {splitMode && (tab === 'EXPENSE' || tab === 'INCOME') && (
            <div className="tx-split-section">
              <AmountField
                id="tx-split-total"
                label={t('tx.split.total')}
                value={splitTotal}
                onValueChange={setSplitTotal}
              />
              <div className="tx-split-rows">
                {splitRows.map((row, idx) => (
                  <div className="tx-split-row" key={idx}>
                    <AmountField
                      id={`tx-split-amount-${idx}`}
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
                    {splitRows.length > 2 && (
                      <button
                        type="button"
                        className="tx-split-remove"
                        onClick={() =>
                          setSplitRows((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                      >
                        {t('tx.split.remove')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="tx-split-actions">
                <button
                  type="button"
                  className="tx-split-add"
                  disabled={splitRows.length >= SPLIT_MAX_ITEMS}
                  onClick={() =>
                    setSplitRows((prev) => [
                      ...prev,
                      { amount: '', categoryId: null, notes: '' },
                    ])
                  }
                >
                  {t('tx.split.add')}
                </button>
                <button
                  type="button"
                  className="tx-split-balance"
                  onClick={() => {
                    const rest = splitRemainingStored(
                      splitTotalStored,
                      splitRows.map((r) =>
                        toStoredAmount(
                          parseAmountInput(r.amount).trim() || '0',
                        ),
                      ),
                    );
                    if (rest <= 0) return;
                    setSplitRows((prev) => {
                      const next = [...prev];
                      const last = next[next.length - 1];
                      next[next.length - 1] = {
                        ...last,
                        // 2.34.1: كان يقسم على ١٠٠ والتخزين بمقياس
                        // ١٠٬٠٠٠ — فكان يعبّئ قيمة منتفخة مئة ضعف.
                        amount: formatAmountInput(
                          String(toDisplayAmount(rest)),
                        ),
                      };
                      return next;
                    });
                  }}
                >
                  {t('tx.split.balanceLast')}
                </button>
              </div>
              <div
                className={`tx-split-sum${
                  splitBalanced ? ' ok' : splitSumStored !== splitTotalStored ? ' diff' : ''
                }`}
              >
                {splitBalanced
                  ? t('tx.split.matching')
                  : tParams('tx.split.sumOf', {
                      sum: formatAmount(splitSumStored, walletDp),
                      total: formatAmount(splitTotalStored, walletDp),
                    })}
              </div>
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
              {toggleLabel}
            </button>
          </div>

          <div className="form-select">
            <label className="form-select-label">
              {tab === 'TRANSFER' ? t('common.fromWalletShort') : t('common.wallet')}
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
              <label className="form-select-label">{t('common.toWallet')}</label>
              <select
                value={destWalletId ?? ''}
                onChange={(e) =>
                  setDestWalletId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">{t('common.chooseDash')}</option>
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

          {!splitMode && (
          <div className="tx-amount-row">
            <AmountField
              id="tx-amount"
              label={amountLabel}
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

          {exceedsBalance && sourceCurrency && (
            <InlineWarning>{t('tx.exceedsAvailableDot')}</InlineWarning>
          )}

          {tab === 'TRANSFER' && !sameCurrency && (
            <>
              <div className="tx-transfer-hint">
                {t('tx.fillComputed')}
              </div>
              <div className="tx-amount-row">
                <AmountField
                  id="tx-dest-amount"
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
                id="tx-rate"
                label={t('tx.exchangeRate')}
                value={rate}
                onValueChange={setRate}
              />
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
                <span style={{ fontSize: 14 }}>{t('tx.hasFee')}</span>
              </label>

              {feeEnabled && (
                <>
                  <div className="tx-amount-row">
                    <AmountField
                      id="tx-fee"
                      label={t('tx.feeAmount')}
                      value={feeAmount}
                      onValueChange={setFeeAmount}
                    />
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
                        {sourceCurrency?.symbol ?? t('tx.sourceCurrency')}
                      </option>
                      <option value="destination">
                        {destCurrency?.symbol ?? t('tx.targetCurrency')}
                      </option>
                    </select>
                  </div>

                  <div className="form-select">
                    <label className="form-select-label">{t('tx.feeCategory')}</label>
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
              <label className="form-select-label">{t('common.categoryOptional')}</label>
              <select
                value={categoryId ?? ''}
                onChange={(e) =>
                  setCategoryId(
                    e.target.value === '' ? null : Number(e.target.value),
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

          <div className="floating-input">
            <input
              id="tx-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder=" "
              autoComplete="off"
            />
            <label htmlFor="tx-notes">{t('common.notesOptional')}</label>
          </div>

          {tagsEnabled && (
            <div className="tx-tags-section">
              <span className="filter-label">{t('tags.section')}</span>
              <TagPicker selected={tagIds} onChange={setTagIds} />
            </div>
          )}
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
          disabled={busy || exceedsBalance || (splitMode && !splitBalanced)}
        >
          {busy ? '...' : t('common.saveContinue')}
        </button>
        <button
          type="button"
          className="modal-btn"
          onClick={() => handleSave(true)}
          disabled={busy || exceedsBalance || (splitMode && !splitBalanced)}
        >
          {t('common.saveExit')}
        </button>
      </div>
    </Modal>
  );
}