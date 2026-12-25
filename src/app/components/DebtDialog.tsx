import {t, resolveServiceError} from '../i18n';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Debt, DebtType, Wallet } from '../../db/types';
import { toDisplayAmount, toStoredAmount } from '../../domain/mathService';
import { createDebt, updateDebt } from '../../services/debtService';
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
import { FloatingInput } from './FloatingInput';
import { AmountField } from './AmountField';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import { QuickAddPersonDialog } from './QuickAddPersonDialog';
import '../styles/transaction.css';

interface Props {
  open: boolean;
  debt: Debt | null;
  onClose: () => void;
}

const ADD_PERSON_VALUE = '__ADD_PERSON__';

export function DebtDialog({ open, debt, onClose }: Props) {
  const editing = debt !== null;

  const people = useLiveQuery(
    () => db.table('people').filter((p) => !p.isArchived).toArray(),
    [],
  );

  const wallets = useLiveQuery(
    () => db.table('wallets').filter((w) => !w.isArchived).toArray(),
    [],
  );

  const currencies = useLiveQuery(
    () => db.table('currencies').toArray(),
    [],
  );

  const overview = useWalletsOverview();

  const hasPayments = useLiveQuery(
    async () => {
      if (!open || !debt) return false;
      const count = await db
        .table('debtPayments')
        .where('debtId')
        .equals(debt.id)
        .count();
      return count > 0;
    },
    [open, debt?.id],
  );

  const [personId, setPersonId] = useState<number | null>(null);
  const [type, setType] = useState<DebtType>('PAYABLE');
  const [walletId, setWalletId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [quickPersonOpen, setQuickPersonOpen] = useState(false);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2). خط
  // الأساس يُلتقط عند الفتح، ويُحدَّث مع كل تحميل برمجي لاحق
  // (محفظة الدين وتاريخه، أو المحفظة الافتراضية عند الإنشاء).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
      personId,
      type,
      walletId,
      amount,
      date,
      dueDate,
      notes,
    }) !== baseline;

  useEffect(() => {
    if (!open) return;
    if (debt) {
      const initial = {
        personId: debt.personId,
        type: debt.type,
        walletId: null as number | null,
        amount: formatAmountInput(
          String(toDisplayAmount(debt.originalAmount)),
        ),
        date: todayISO(),
        dueDate: debt.dueDate ?? '',
        notes: debt.notes ?? '',
      };
      setPersonId(initial.personId);
      setType(initial.type);
      setAmount(initial.amount);
      setDueDate(initial.dueDate);
      setNotes(initial.notes);
      setBaseline(JSON.stringify(initial));
    } else {
      const initial = {
        personId: null as number | null,
        type: 'PAYABLE' as DebtType,
        walletId: null as number | null,
        amount: '',
        date: todayISO(),
        dueDate: '',
        notes: '',
      };
      setPersonId(initial.personId);
      setType(initial.type);
      setWalletId(initial.walletId);
      setAmount(initial.amount);
      setDate(initial.date);
      setDueDate(initial.dueDate);
      setNotes(initial.notes);
      setBaseline(JSON.stringify(initial));
    }
    setError(null);
  }, [open, debt]);

  useEffect(() => {
    if (!open || !debt || !debt.creationEventId) return;
    let mounted = true;
    (async () => {
      const ev = await db
        .table('financialEvents')
        .get(debt.creationEventId!);
      if (!mounted || !ev) return;
      const loadedWalletId = ev.sourceWalletId ?? null;
      const loadedDate = ev.date ?? todayISO();
      setWalletId(loadedWalletId);
      setDate(loadedDate);
      // تحميل برمجي للمحفظة والتاريخ — يُحدَّث الأساس معه.
      setBaseline(
        JSON.stringify({
          personId: debt.personId,
          type: debt.type,
          walletId: loadedWalletId,
          amount: formatAmountInput(
            String(toDisplayAmount(debt.originalAmount)),
          ),
          date: loadedDate,
          dueDate: debt.dueDate ?? '',
          notes: debt.notes ?? '',
        }),
      );
    })();
    return () => {
      mounted = false;
    };
  }, [open, debt]);

  useEffect(() => {
    if (!open || debt || !wallets) return;
    if (walletId === null && wallets.length > 0) {
      setWalletId(wallets[0].id);
      // المحفظة الأولى اختيار برمجي عند الإنشاء — يُحدَّث الأساس معه.
      setBaseline(
        JSON.stringify({
          personId: null,
          type: 'PAYABLE',
          walletId: wallets[0].id,
          amount: '',
          date: todayISO(),
          dueDate: '',
          notes: '',
        }),
      );
    }
  }, [open, debt, wallets, walletId]);

  // Auto-clear error when any field changes.
  useEffect(() => {
    if (error === null) return;
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, type, walletId, amount, date, dueDate, notes]);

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

  const selectedWallet =
    walletId !== null ? walletById.get(walletId) : undefined;

  const selectedCurrency = selectedWallet
    ? currencyById.get(selectedWallet.currencyId)
    : undefined;

  const locked = editing && hasPayments === true;

  const amountLabel =
    type === 'PAYABLE' ? t('tx.receivedAmount2') : t('tx.paidAmount');

  const walletOptionLabel = (w: Wallet): string => {
    const cur = currencyById.get(w.currencyId);
    const bal = balanceById.get(w.id) ?? 0;
    if (!cur) return w.name;
    return formatWalletOption(w.name, bal, cur);
  };

  const amountStoredForCheck = useMemo(() => {
    try {
      const s = parseAmountInput(amount).trim();
      return s === '' ? 0 : toStoredAmount(s);
    } catch {
      return 0;
    }
  }, [amount]);

  const walletBalance =
    walletId !== null ? balanceById.get(walletId) ?? 0 : 0;

  const exceedsBalance =
    type === 'RECEIVABLE' &&
    selectedWallet !== undefined &&
    !selectedWallet.allowNegative &&
    amountStoredForCheck > 0 &&
    amountStoredForCheck > walletBalance;

  const handlePersonChange = (value: string) => {
    if (value === ADD_PERSON_VALUE) {
      setQuickPersonOpen(true);
      return;
    }
    setPersonId(value === '' ? null : Number(value));
  };

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      if (personId === null) throw new Error(t('tx.choosePersonDot'));
      if (walletId === null) throw new Error(t('tx.chooseWalletDot'));

      const cleanedAmount = parseAmountInput(amount).trim();
      if (cleanedAmount === '') throw new Error(t('tx.enterAmountDot'));
      const storedAmount = toStoredAmount(cleanedAmount);
      if (storedAmount <= 0) {
        throw new Error(t('svc.recurring.amountPositive'));
      }

      if (editing && debt) {
        await updateDebt(debt.id, {
          personId,
          walletId: locked ? undefined : walletId,
          type: locked ? undefined : type,
          amountStored: storedAmount,
          date,
          dueDate: dueDate.trim() || undefined,
          notes: notes.trim() || undefined,
        });
      } else {
        await createDebt({
          personId,
          type,
          walletId,
          amountStored: storedAmount,
          date,
          dueDate: dueDate.trim() || undefined,
          notes: notes.trim() || undefined,
        });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  const isToday = date === todayISO();
  const toggleLabel = isToday ? t('common.yesterday') : t('common.todayShort');
  const handleToggleDate = () => {
    setDate(isToday ? addDays(todayISO(), -1) : todayISO());
  };

  const cannotSave = busy || exceedsBalance;

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        dirty={dirty}
        title={editing ? t('debt.edit') : t('debt.add')}
      >
        <div className="modal-body">
          <div className="tx-form">
            <div className="tx-subtabs">
              <button
                type="button"
                className={`tx-subtab${type === 'PAYABLE' ? ' active' : ''}`}
                onClick={() => setType('PAYABLE')}
                disabled={locked}
              >
                {t('debt.payableBorrow')}
              </button>
              <button
                type="button"
                className={`tx-subtab${
                  type === 'RECEIVABLE' ? ' active' : ''
                }`}
                onClick={() => setType('RECEIVABLE')}
                disabled={locked}
              >
                {t('debt.receivableLend')}
              </button>
            </div>

            <div className="form-select">
              <label className="form-select-label">{t('common.person')}</label>
              <select
                value={personId ?? ''}
                onChange={(e) => handlePersonChange(e.target.value)}
              >
                <option value="">{t('common.chooseDash')}</option>
                {(people ?? []).map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
                <option disabled>──────────</option>
                <option value={ADD_PERSON_VALUE}>{t('people.addNewPlus')}</option>
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">
{t('common.wallet')}
$1{locked && t('wallet.lockedHasPaymentsParen')}
              </label>
              <select
                value={walletId ?? ''}
                onChange={(e) =>
                  setWalletId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
                disabled={locked}
              >
                {(wallets ?? []).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {walletOptionLabel(w)}
                  </option>
                ))}
              </select>
            </div>

            {walletId === null && (
              <InlineWarning>{t('tx.chooseWalletDot')}</InlineWarning>
            )}

            <div className="tx-amount-row">
              <AmountField
                id="debt-amount"
                label={amountLabel}
                value={amount}
                onValueChange={setAmount}
              />
              {selectedCurrency && (
                <span className="tx-currency-suffix">
                  {selectedCurrency.symbol ?? selectedCurrency.code}
                </span>
              )}
            </div>

            {exceedsBalance && selectedCurrency && (
              <InlineWarning>
                {t('tx.exceedsBalanceParen')}
                {formatAmount(
                  walletBalance,
                  selectedCurrency.decimalPlaces,
                )}{' '}
                {selectedCurrency.symbol ?? selectedCurrency.code}).
              </InlineWarning>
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

            <FloatingInput
              id="debt-due"
              label={t('debt.dueDateOptional')}
              value={dueDate}
              onChange={setDueDate}
            />

            <FloatingInput
              id="debt-notes"
              label={t('common.notesOptional')}
              value={notes}
              onChange={setNotes}
            />

            {locked && (
              <div className="tx-success">
                {t('plan.walletTypeLockedDot')}
              </div>
            )}

            {selectedWallet === undefined && walletId !== null && (
              <InlineWarning>{t('wallet.notFoundDot')}</InlineWarning>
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
            onClick={handleSave}
            disabled={cannotSave}
          >
            {busy ? '...' : t('common.save')}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Modal>

      <QuickAddPersonDialog
        open={quickPersonOpen}
        onClose={() => setQuickPersonOpen(false)}
        onCreated={(id) => setPersonId(id)}
      />
    </>
  );
}