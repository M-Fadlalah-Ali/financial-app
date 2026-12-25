import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Budget, Category } from '../../db/types';
import { toDisplayAmount } from '../../domain/mathService';
import {
  deleteBudget,
  setBudget,
} from '../../services/budgetService';
import { formatAmountInput, parseAmountInput } from '../utils/amountInput';
import {useT, resolveServiceError} from '../i18n';
import { ConfirmDialog } from './ConfirmDialog';
import { AmountField } from './AmountField';
import { Modal } from './Modal';

/*
 * نافذة الميزانية — 02_ui_spec_2.11.0 §3.
 * التصنيف والعملة يُضبطان عند الإنشاء فقط (الهوية لا تتغير — §2)،
 * والشهر يعرض نصاً للشهر المفتوح في الشاشة. الحفظ على تصنيف له سقف
 * في نفس الشهر يمر بتأكيد upsert نصي (§3).
 */

interface Props {
  open: boolean;
  /** الشهر المعروض في الشاشة — الميزانية تُنشأ له دائماً. */
  month: string;
  /** null = إنشاء، وإلا تعديل صف قائم. */
  budget: Budget | null;
  onClose: () => void;
}

type ConfirmKind = 'delete' | 'upsert' | null;

export function BudgetDialog({ open, month, budget, onClose }: Props) {
  const t = useT();
  const editing = budget !== null;

  // تصنيفات نشطة من نوع EXPENSE أو BOTH فقط (§3).
  const categories = useLiveQuery(
    () =>
      db
        .table('categories')
        .filter(
          (c) =>
            !c.isArchived && (c.type === 'EXPENSE' || c.type === 'BOTH'),
        )
        .toArray(),
    [],
  ) as Category[] | undefined;

  const currencies = useLiveQuery(
    () => db.table('currencies').filter((c) => !c.isArchived).toArray(),
    [],
  );

  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [currencyId, setCurrencyId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2).
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({ categoryId, currencyId, amount }) !== baseline;

  // العملة الأساسية هي الافتراض عند الإنشاء (§3).
  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmKind(null);
    if (budget) {
      const initial = {
        categoryId: budget.categoryId,
        currencyId: budget.currencyId,
        amount: formatAmountInput(String(toDisplayAmount(budget.amount))),
      };
      setCategoryId(initial.categoryId);
      setCurrencyId(initial.currencyId);
      setAmount(initial.amount);
      setBaseline(JSON.stringify(initial));
    } else {
      setCategoryId(null);
      setCurrencyId(null);
      setAmount('');
      setBaseline(
        JSON.stringify({ categoryId: null, currencyId: null, amount: '' }),
      );
      void db
        .table('currencies')
        .filter((c) => c.isPrimary === true && !c.isArchived)
        .first()
        .then((primary) => {
          if (!primary) return;
          // اختيار برمجي للعملة الأساسية — يُحدَّث الأساس معه.
          setCurrencyId(primary.id);
          setBaseline(
            JSON.stringify({
              categoryId: null,
              currencyId: primary.id,
              amount: '',
            }),
          );
        });
    }
  }, [open, budget]);

  const handleSave = async () => {
    if (categoryId === null) {
      setError(t('common.choose'));
      return;
    }
    if (currencyId === null) {
      setError(t('common.choose'));
      return;
    }
    const cleaned = parseAmountInput(amount).trim();
    if (cleaned === '' || Number(cleaned) <= 0 || Number.isNaN(Number(cleaned))) {
      setError(t('budget.dialog.invalidAmount'));
      return;
    }

    // upsert مؤكَّد نصياً عند وجود سقف للتصنيف في نفس الشهر (§3).
    if (!editing) {
      const existing = await db
        .table('budgets')
        .where('[categoryId+month]')
        .equals([categoryId, month])
        .first();
      if (existing) {
        setConfirmKind('upsert');
        return;
      }
    }

    await doSave();
  };

  const doSave = async () => {
    if (categoryId === null || currencyId === null) return;
    setBusy(true);
    setError(null);
    try {
      const cleaned = parseAmountInput(amount).trim();
      if (editing && budget) {
        await setBudget({
          categoryId: budget.categoryId,
          month: budget.month,
          amount: cleaned,
          currencyId: budget.currencyId,
        });
      } else {
        await setBudget({
          categoryId,
          month,
          amount: cleaned,
          currencyId,
        });
      }
      setConfirmKind(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (confirmKind === 'upsert') {
      await doSave();
      return;
    }
    if (confirmKind === 'delete' && budget) {
      setBusy(true);
      try {
        await deleteBudget(budget.id);
        setConfirmKind(null);
        onClose();
      } catch (e) {
        setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
        setConfirmKind(null);
      } finally {
        setBusy(false);
      }
    }
  };

  // «ديسمبر 2026» من 'YYYY-MM' — عرض فقط، لا حقل تحرير (§3).
  const monthLabel = (() => {
    const m = Number(month.slice(5, 7));
    const y = month.slice(0, 4);
    return `${t(`budget.month.${m}`)} ${y}`;
  })();

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        dirty={dirty}
        title={editing ? t('budget.dialog.edit') : t('budget.dialog.create')}
      >
        <div className="modal-body">
          {error !== null && <div className="form-error">{error}</div>}

          <div className="form-select">
            <label className="form-select-label" htmlFor="budget-category">
              {t('budget.dialog.category')}
            </label>
            <select
              id="budget-category"
              value={categoryId ?? ''}
              onChange={(e) =>
                setCategoryId(
                  e.target.value === '' ? null : Number(e.target.value),
                )
              }
              disabled={editing || busy}
            >
              <option value="">{t('common.choose')}</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-select">
            <label className="form-select-label" htmlFor="budget-currency">
              {t('budget.dialog.currency')}
            </label>
            <select
              id="budget-currency"
              value={currencyId ?? ''}
              onChange={(e) =>
                setCurrencyId(
                  e.target.value === '' ? null : Number(e.target.value),
                )
              }
              disabled={editing || busy}
            >
              <option value="">{t('common.choose')}</option>
              {(currencies ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <AmountField
            id="budget-amount"
            label={t('budget.dialog.amount')}
            value={amount}
            onValueChange={setAmount}
          />

          <div className="form-select">
            <span className="form-select-label">{t('budget.dialog.month')}</span>
            <span className="budget-month-static">{monthLabel}</span>
          </div>

          {editing && budget && (
            <div style={{ display: 'flex', marginTop: 16 }}>
              <button
                type="button"
                className="modal-btn danger"
                style={{ flex: 1 }}
                onClick={() => setConfirmKind('delete')}
                disabled={busy}
              >
                {t('budget.dialog.delete')}
              </button>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleSave}
            disabled={busy}
          >
            {busy ? '...' : t('budget.dialog.save')}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            {t('budget.dialog.cancel')}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmKind !== null}
        message={
          confirmKind === 'upsert'
            ? t('budget.dialog.upsertConfirm')
            : t('budget.dialog.deleteConfirm')
        }
        confirmLabel={
          confirmKind === 'upsert'
            ? t('budget.dialog.save')
            : t('budget.dialog.delete')
        }
        danger={confirmKind === 'delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}
