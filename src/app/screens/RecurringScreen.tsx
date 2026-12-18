import { t } from '../i18n';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, RecurringTransaction, Wallet } from '../../db/types';
import { listRecurringTransactions } from '../../services/recurringService';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import {
  FREQUENCY_LABELS,
  POSITION_LABELS,
} from '../components/RecurringDialog';
import { RecurringDialog } from '../components/RecurringDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import '../styles/recurring.css';

interface Props {
  onBack?: () => void;
}

/**
 * شاشة التكرارات (2.17.0 — ع3): قائمة القواعد ب«التالي»، والإنشاء
 * والتعديل والتعطيل والحذف من نافذة واحدة.
 */
export function RecurringScreen({ onBack }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<number | undefined>(
    undefined,
  );

  const rules = useLiveQuery(() => listRecurringTransactions(), []);
  const wallets = useLiveQuery(
    async () =>
      (await db.table('wallets').toArray()).filter(
        (w) => !w.isArchived,
      ) as Wallet[],
    [],
  );
  const currencies = useLiveQuery(
    () => db.table('currencies').toArray() as Promise<Currency[]>,
    [],
  );

  const walletById = new Map((wallets ?? []).map((w) => [w.id, w]));
  const currencyById = new Map((currencies ?? []).map((c) => [c.id, c]));

  const openCreate = () => {
    setEditId(undefined);
    setDialogOpen(true);
  };
  const openEdit = (id: number) => {
    setEditId(id);
    setDialogOpen(true);
  };

  return (
    <div className="main-screen">
      <ScreenHeader title={t('recurring.title')} onBack={onBack} />

      <div className="main-body">
        <div className="rec-toolbar">
          <button
            type="button"
            className="modal-btn primary"
            onClick={openCreate}
          >
            {t('recurring.addPlus')}
          </button>
        </div>

        {(rules ?? []).length === 0 && (
          <div className="event-empty">
            {t('recurring.noneFull')}
          </div>
        )}

        <div className="rec-list">
          {(rules ?? []).map((r: RecurringTransaction) => {
            const wallet = walletById.get(r.walletSourceId);
            const cur =
              currencyById.get(r.currencyId) ??
              (wallet !== undefined
                ? currencyById.get(wallet.currencyId)
                : undefined);
            const dp = cur?.decimalPlaces ?? 2;
            const sym = cur?.symbol ?? '';
            return (
              <div
                key={r.id}
                className="rec-row"
                role="button"
                tabIndex={0}
                onClick={() => openEdit(r.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') openEdit(r.id);
                }}
              >
                <div className="rec-row-header">
                  <span className="rec-row-name">{r.name}</span>
                  <span
                    className={`plan-status-tag${
                      r.isActive ? '' : ' rec-inactive'
                    }`}
                  >
                    {r.isActive ? t('common.activeF') : t('recurring.suspendedF')}
                  </span>
                </div>
                <div className="rec-row-summary">
                  {formatAmount(r.amount, dp)} {sym} —{' '}
                  {FREQUENCY_LABELS(r.frequency)} —{' '}
                  {POSITION_LABELS(r.position)}
                </div>
                <div className="rec-row-summary">
                  {t('recurring.nextColon')}{formatDateDisplay(r.nextDate)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <RecurringDialog
        open={dialogOpen}
        ruleId={editId}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}
