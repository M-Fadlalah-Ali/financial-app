import {t, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Category,
  RecurringTransaction,
  ScheduleFrequency,
  SchedulePosition,
  Wallet,
} from '../../db/types';
import {
  createRecurringTransaction,
  deleteRecurringTransaction,
  setRecurringActive,
  updateRecurringTransaction,
  type RecurringInput,
} from '../../services/recurringService';
import {
  toStoredAmount,
  toDisplayAmount,
} from '../../domain/mathService';
import {
  formatAmountInput,
  parseAmountInput,
} from '../utils/amountInput';
import { todayISO } from '../utils/date';
import { AmountField } from './AmountField';
import { FloatingInput } from './FloatingInput';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import '../styles/recurring.css';

interface Props {
  open: boolean;
  /** محدد عند التعديل — undefined عند الإنشاء. */
  ruleId?: number;
  onClose: () => void;
}

export const FREQUENCY_LABELS = (key: ScheduleFrequency): string => ({
  daily: t('plan.daily'),
  weekly: t('plan.weekly'),
  semi_monthly: t('plan.semiMonthly'),
  monthly: t('plan.monthly'),
  quarterly: t('plan.quarterly'),
})[key];

export const POSITION_LABELS = (key: SchedulePosition): string => ({
  first: t('plan.positionFirst'),
  last: t('plan.positionLast'),
})[key];

// 2.31.0: مفاتيح صريحة — Object.keys على دالة يعيد قائمة فارغة منذ
// تحويل التسميات إلى دوال (2.19.0) فصارت قوائم النافذة بلا خيارات.
export const FREQUENCY_KEYS: ScheduleFrequency[] = ['daily', 'weekly', 'semi_monthly', 'monthly', 'quarterly'];
export const POSITION_KEYS: SchedulePosition[] = ['first', 'last'];

const DAY_NAMES_AR = [
  t('common.daySun'),
  t('common.dayMon'),
  t('common.dayTue'),
  t('common.dayWed'),
  t('common.dayThu'),
  t('common.dayFri'),
  t('common.daySat'),
];

const TYPE_LABELS = {
  INCOME: t('tx.type.income'),
  EXPENSE: t('tx.type.expense'),
} as const;

/**
 * نافذة إنشاء/تعديل قاعدة متكررة (2.17.0 — ع3): نفس حقول حوار الحركة
 * + الإيقاع، والعملة مأخوذة من المحفظة تلقائياً فلا تعارض ممكن.
 */
export function RecurringDialog({
  open,
  ruleId,
  onClose,
}: Props) {
  const wallets = useLiveQuery(
    async () =>
      (await db.table('wallets').toArray()).filter(
        (w) => !w.isArchived,
      ) as Wallet[],
    [],
  );
  const categories = useLiveQuery(
    () => db.table('categories').toArray() as Promise<Category[]>,
    [],
  );

  const [name, setName] = useState('');
  const [type, setType] =
    useState<RecurringTransaction['type']>('INCOME');
  const [walletId, setWalletId] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('monthly');
  const [position, setPosition] = useState<SchedulePosition>('first');
  const [startDate, setStartDate] = useState(todayISO());
  const [weekStart, setWeekStart] = useState(6);
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
      name,
      type,
      walletId,
      amount,
      categoryId,
      frequency,
      position,
      startDate,
      weekStart,
      notes,
      isActive,
    }) !== baseline;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setBusy(false);
    if (ruleId === undefined) {
      const initial = {
        name: '',
        type: 'INCOME' as RecurringTransaction['type'],
        walletId: '',
        amount: '',
        categoryId: '',
        frequency: 'monthly' as ScheduleFrequency,
        position: 'first' as SchedulePosition,
        startDate: todayISO(),
        weekStart: 6,
        notes: '',
        isActive: true,
      };
      setName(initial.name);
      setType(initial.type);
      setWalletId(initial.walletId);
      setAmount(initial.amount);
      setCategoryId(initial.categoryId);
      setFrequency(initial.frequency);
      setPosition(initial.position);
      setStartDate(initial.startDate);
      setWeekStart(initial.weekStart);
      setNotes(initial.notes);
      setIsActive(initial.isActive);
      setBaseline(JSON.stringify(initial));
      return;
    }
    void (async () => {
      const rule = (await db
        .table('recurringTransactions')
        .get(ruleId)) as RecurringTransaction | undefined;
      if (!rule) {
        setError(t('svc.recurring.notFound'));
        return;
      }
      const initial = {
        name: rule.name,
        type: rule.type,
        walletId: String(rule.walletSourceId),
        amount: formatAmountInput(String(toDisplayAmount(rule.amount))),
        categoryId: String(rule.categoryId),
        frequency: rule.frequency,
        position: rule.position,
        startDate: rule.startDate,
        weekStart: rule.weekStart ?? 6,
        notes: rule.notes ?? '',
        isActive: rule.isActive,
      };
      setName(initial.name);
      setType(initial.type);
      setWalletId(initial.walletId);
      setAmount(initial.amount);
      setCategoryId(initial.categoryId);
      setFrequency(initial.frequency);
      setPosition(initial.position);
      setStartDate(initial.startDate);
      setWeekStart(initial.weekStart);
      setNotes(initial.notes);
      setIsActive(initial.isActive);
      setBaseline(JSON.stringify(initial));
    })();
  }, [open, ruleId]);

  if (!open) return null;

  const selectedWallet = (wallets ?? []).find(
    (w) => String(w.id) === walletId,
  );

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      if (walletId === '') {
        throw new Error(t('recurring.chooseWalletDot'));
      }
      if (categoryId === '') {
        throw new Error(t('recurring.chooseCategoryDot'));
      }
      const input: RecurringInput = {
        name,
        type,
        amount: toStoredAmount(parseAmountInput(amount)),
        currencyId: selectedWallet!.currencyId,
        walletSourceId: Number(walletId),
        categoryId: Number(categoryId),
        frequency,
        position,
        startDate,
        weekStart: frequency === 'weekly' ? weekStart : undefined,
        notes: notes.trim() === '' ? undefined : notes.trim(),
      };
      if (ruleId === undefined) {
        await createRecurringTransaction(input);
      } else {
        await updateRecurringTransaction(ruleId, input);
        const existing = (await db
          .table('recurringTransactions')
          .get(ruleId)) as RecurringTransaction | undefined;
        if (existing !== undefined && existing.isActive !== isActive) {
          await setRecurringActive(ruleId, isActive);
        }
      }
      setBusy(false);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (ruleId === undefined) return;
    setBusy(true);
    setError(null);
    try {
      await deleteRecurringTransaction(ruleId);
      setBusy(false);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
      setBusy(false);
    }
  };

  const relevantCategories = (categories ?? []).filter(
    (c) => c.type === type && !c.isArchived,
  );

  return (
    <Modal open={open} onClose={onClose} dirty={dirty} title={ruleId === undefined ? t('recurring.add') : t('recurring.edit')}>
      <div className="modal-body">
        {error !== null && <InlineWarning>{error}</InlineWarning>}

        <div className="tx-form">
          <FloatingInput
            id="rec-name"
            label={t('recurring.nameLabel')}
            value={name}
            onChange={setName}
          />
          <div className="form-select">
            <label className="form-select-label">{t('common.type')}</label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as RecurringTransaction['type']);
                setCategoryId('');
              }}
            >
              {Object.entries(TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">{t('common.wallet')}</label>
            <select
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
            >
              <option value="">—</option>
              {(wallets ?? []).map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <AmountField
            id="rec-amount"
            label={
                selectedWallet !== undefined
                  ? t('common.amount')
                  : t('tx.amountChooseWalletFirst')
              }
            value={amount}
            onValueChange={setAmount}
            disabled={busy}
          />
          <div className="form-select">
            <label className="form-select-label">{t('common.category')}</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">—</option>
              {relevantCategories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">{t('plan.frequency')}</label>
            <select
              value={frequency}
              onChange={(e) =>
                setFrequency(e.target.value as ScheduleFrequency)
              }
            >
              {FREQUENCY_KEYS.map(
                (k) => (
                  <option key={k} value={k}>
                    {FREQUENCY_LABELS(k)}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">{t('plan.position')}</label>
            <select
              value={position}
              onChange={(e) =>
                setPosition(e.target.value as SchedulePosition)
              }
            >
              {POSITION_KEYS.map(
                (k) => (
                  <option key={k} value={k}>
                    {POSITION_LABELS(k)}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">{t('plan.startDate')}</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          {frequency === 'weekly' && (
            <div className="form-select">
              <label className="form-select-label">
                {t('common.weekStart')}
              </label>
              <select
                value={weekStart}
                onChange={(e) => setWeekStart(Number(e.target.value))}
              >
                {DAY_NAMES_AR.map((label, idx) => (
                  <option key={idx} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <FloatingInput
            id="rec-notes"
            label={t('recurring.notesOptionalLabel')}
            value={notes}
            onChange={setNotes}
          />
          {ruleId !== undefined && (
            <div className="form-select">
              <label className="form-select-label">{t('common.status')}</label>
              <select
                value={isActive ? '1' : '0'}
                onChange={(e) => setIsActive(e.target.value === '1')}
              >
                <option value="1">{t('recurring.activeOption')}</option>
                <option value="0">{t('recurring.suspendedOption')}</option>
              </select>
            </div>
          )}
        </div>

        {ruleId !== undefined && confirmDelete && (
          <InlineWarning>
            {t('recurring.deleteHintFull')}
          </InlineWarning>
        )}
      </div>

      <div className="modal-footer">
        {ruleId !== undefined && !confirmDelete && (
          <button
            type="button"
            className="modal-btn secondary"
            onClick={() => setConfirmDelete(true)}
            disabled={busy}
          >
            {t('recurring.deleteBtn')}
          </button>
        )}
        {ruleId !== undefined && confirmDelete && (
          <button
            type="button"
            className="modal-btn secondary"
            onClick={handleDelete}
            disabled={busy}
          >
            {busy ? '...' : t('common.confirmDelete')}
          </button>
        )}
        <button
          type="button"
          className="modal-btn primary"
          onClick={handleSave}
          disabled={busy}
        >
          {busy ? '...' : t('common.save')}
        </button>
      </div>
    </Modal>
  );
}
