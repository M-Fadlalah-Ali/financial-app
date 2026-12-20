import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Category, Currency, EventType, FinancialEvent, Wallet } from '../../db/types';
import { BottomBar, type BottomBarTab } from '../components/BottomBar';
import { TopBar } from '../components/TopBar';
import { EditEventDialog } from '../components/EditEventDialog';
import { formatAmount, formatAmountWithSymbol } from '../utils/format';
import { useWalletsOverview } from '../hooks/useWalletsOverview';
import {t, useT, tParams} from '../i18n';
import { toDisplayDigits } from '../i18n';
import { listNotifications } from '../../services/notificationsService';
import {
  getBackupReminderState,
  type BackupReminderState,
} from '../../services/backupReminderService';
import '../styles/main.css';

interface Props {
  onNavigate?: (tab: BottomBarTab) => void;
  onOpenEventLog?: () => void;
  onOpenWallets?: () => void;
  onOpenSettings?: () => void;
  onOpenSearch?: () => void;
  onOpenAdd?: () => void;
  /** 2.18.0 — مدخل ركن التنبيهات؛ منذ 2.25.0 جرس الشريط العلوي. */
  onOpenNotifications?: () => void;
}

const TYPE_LABELS = (key: EventType): string => ({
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

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function signedAmount(
  type: EventType,
  amount: number,
  event: FinancialEvent,
): { sign: string; value: number } {
  switch (type) {
    case 'INCOME':
    case 'RETURN_EXPENSE':
    case 'DEBT_RECEIPT':
    case 'INITIAL_BALANCE':
      return { sign: '+', value: amount };
    case 'EXPENSE':
    case 'TRANSFER_FEE':
    case 'RETURN_INCOME':
    case 'DEBT_PAYMENT':
      return { sign: '−', value: amount };
    case 'DEBT_CREATION':
      return event.debtType === 'RECEIVABLE'
        ? { sign: '−', value: amount }
        : { sign: '+', value: amount };
    case 'ADJUSTMENT':
      return event.adjustmentDirection === 'DECREASE'
        ? { sign: '−', value: amount }
        : { sign: '+', value: amount };
    case 'TRANSFER':
      return { sign: '−', value: amount };
    default:
      return { sign: '', value: amount };
  }
}

function semanticAmountClass(
  type: EventType,
  event: FinancialEvent,
): string {
  switch (type) {
    case 'INCOME':
      return 'amount-income';
    case 'TRANSFER':
    case 'TRANSFER_FEE':
      return 'amount-transfer';
    case 'EXPENSE':
      return 'amount-expense';
    case 'ADJUSTMENT': {
      const direction = event.adjustmentDirection;
      return direction === 'INCREASE' ? 'amount-income' : 'amount-expense';
    }
    default:
      return '';
  }
}

export function MainScreen({
  onNavigate,
  onOpenEventLog,
  onOpenWallets,
  onOpenSettings,
  onOpenSearch,
  onOpenAdd,
  onOpenNotifications,
}: Props) {
  const data = useWalletsOverview();
  const [editEventId, setEditEventId] = useState<number | null>(null);
  // تذكير النسخ الاحتياطي (ع11 — 03 §5): شريط غير مانع يُغلق لهذه الجلسة.
  const t = useT();
  const [reminder, setReminder] = useState<BackupReminderState | null>(null);

  // 2.18.0 — شارة الجرس: مجموع التنبيهات الثلاثة محسوبة حية من
  // مصادرها (منظور لا مخزن).
  const notifBundle = useLiveQuery(() => listNotifications(todayISO()), []);
  const notifCount =
    notifBundle === undefined
      ? 0
      : notifBundle.dueRecurring.length +
        notifBundle.overdueDebts.length +
        notifBundle.duePlanPayments.length;
  const [reminderDismissed, setReminderDismissed] = useState(false);

  useEffect(() => {
    let alive = true;
    void getBackupReminderState().then((state) => {
      if (alive) setReminder(state);
    });
    return () => {
      alive = false;
    };
  }, []);

  const currencies = useLiveQuery(
    async (): Promise<Currency[]> => db.table('currencies').toArray(),
    [],
  );
  const wallets = useLiveQuery(
    async (): Promise<Wallet[]> => db.table('wallets').toArray(),
    [],
  );
  const categories = useLiveQuery(
    async (): Promise<Category[]> => db.table('categories').toArray(),
    [],
  );

  const todayEvents = useLiveQuery(async () => {
    const today = todayISO();
    const events = (await db
      .table('financialEvents')
      .where('date')
      .equals(today)
      .toArray()) as FinancialEvent[];
    events.sort((a, b) => b.createdAt - a.createdAt);
    return events.slice(0, 5);
  }, []);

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

  const categoryById = useMemo(() => {
    const m = new Map<number, Category>();
    if (categories) for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  if (data === undefined) {
    return (
      <div className="main-screen">
        <TopBar
          notifCount={notifCount}
          onOpenSettings={onOpenSettings}
          onOpenNotifications={onOpenNotifications}
          onOpenSearch={onOpenSearch}
        />
        <div className="main-body" />
        <BottomBar onNavigate={onNavigate} onAdd={onOpenAdd} />
      </div>
    );
  }

  const { wallets: walletRows, totals, hasActiveCurrency } = data;

  const currencyOfTotalsById = new Map<number, Currency>();
  for (const t of totals) currencyOfTotalsById.set(t.currency.id, t.currency);

  return (
    <div className="main-screen">
      <TopBar
        notifCount={notifCount}
        onOpenSettings={onOpenSettings}
        onOpenNotifications={onOpenNotifications}
        onOpenSearch={onOpenSearch}
      />
      <div className="main-body">
        {reminder?.remind === true && !reminderDismissed && (
          <div className="backup-reminder" role="status">
            <span className="backup-reminder-text">
              {reminder.daysSince === null
                ? t('backup.reminder.never')
                : t('backup.reminder.old').replace(
                    '{n}',
                    toDisplayDigits(String(reminder.daysSince)),
                  )}
            </span>
            <button
              type="button"
              className="backup-reminder-btn"
              onClick={() => onOpenSettings?.()}
            >
              {t('backup.reminder.action')}
            </button>
            <button
              type="button"
              className="backup-reminder-dismiss"
              onClick={() => setReminderDismissed(true)}
              aria-label={t('backup.reminder.dismiss')}
            >
              ✕
            </button>
          </div>
        )}
        <div className="main-card">
          <button
            type="button"
            className="main-card-header"
            onClick={onOpenWallets}
          >
            <span className="main-card-title">{t('common.wallets')}</span>
            <span className="main-card-arrow">←</span>
          </button>

          {!hasActiveCurrency ? (
            <div className="empty-state">
              <p>{t('currency.noneActiveHint')}</p>
            </div>
          ) : walletRows.length === 0 ? (
            <div className="empty-state">
              <p>{t('wallet.noneHint')}</p>
            </div>
          ) : (
            <>
              {walletRows.map(({ wallet, balance }) => {
                const currency = currencyOfTotalsById.get(wallet.currencyId);
                return (
                  <div key={wallet.id} className="main-wallet-row">
                    <span className="main-wallet-name">{wallet.name}</span>
                    <span className="main-wallet-balance">
                      {currency
                        ? formatAmountWithSymbol(balance, currency)
                        : String(balance)}
                    </span>
                  </div>
                );
              })}

              {totals.length > 0 && (
                <div className="main-totals">
                  {totals.map(({ currency, total }) => (
                    <div key={currency.id} className="main-totals-row">
                      <span className="main-totals-label">
          {tParams('main.sumOf', { name: currency.name })}
                      </span>
                      <span>{formatAmountWithSymbol(total, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="main-card">
          <div className="main-events-header">
            <span className="main-events-title">{t('events.todayTxs')}</span>
            <button
              type="button"
              className="main-events-view-all"
              onClick={onOpenEventLog}
            >
              {t('common.viewAllArrow')}
            </button>
          </div>

          {todayEvents === undefined && (
            <div className="event-empty">{t('common.loadingEllipsis')}</div>
          )}

          {todayEvents !== undefined && todayEvents.length === 0 && (
            <div className="main-events-empty">
              <div className="main-events-empty-title">
                {t('events.noTodayTxs')}
              </div>
              <div className="main-events-empty-desc">
                {t('onboarding.txHintDot')}
              </div>
              <button
                type="button"
                className="main-events-empty-btn"
                onClick={onOpenAdd}
              >
                {t('events.addPlus')}
              </button>
            </div>
          )}

          {todayEvents !== undefined && todayEvents.length > 0 && (
            <div className="main-events-list">
              {todayEvents.map((event) => {
                const wallet = walletById.get(event.sourceWalletId);
                const currency = wallet
                  ? currencyById.get(wallet.currencyId)
                  : undefined;
                const dp = currency?.decimalPlaces ?? 2;
                const sym = currency?.symbol ?? currency?.code ?? '';

                const cat = event.categoryId
                  ? categoryById.get(event.categoryId)
                  : undefined;

                const { sign, value } = signedAmount(
                  event.type,
                  event.amount,
                  event,
                );

                const amountCls = semanticAmountClass(
                  event.type,
                  event,
                );

                const typeLabel = (() => {
                  if (event.type === 'ADJUSTMENT') {
                    return event.adjustmentDirection === 'INCREASE'
                      ? t('tx.adjustIncrease')
                      : t('tx.adjustDecrease');
                  }
                  if (event.type === 'DEBT_CREATION') {
                    return event.debtType === 'PAYABLE'
                      ? t('debt.borrowing')
                      : t('debt.lending');
                  }
                  return TYPE_LABELS(event.type);
                })();

                return (
                  <div
                    key={event.id}
                    className="main-event-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => setEditEventId(event.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setEditEventId(event.id);
                    }}
                  >
                    <div className="main-event-info">
                      <div className="main-event-title">
                        {typeLabel}
                        {cat && ` · ${cat.name}`}
                      </div>
                      {event.notes && (
                        <div className="main-event-notes">
                          {event.notes}
                        </div>
                      )}
                    </div>
                    <div
                      className={
                        amountCls
                          ? `main-event-amount ${amountCls}`
                          : 'main-event-amount'
                      }
                    >
                      {sign}
                      {formatAmount(value, dp)} {sym}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <BottomBar onNavigate={onNavigate} onAdd={onOpenAdd} />

      <EditEventDialog
        open={editEventId !== null}
        eventId={editEventId}
        onClose={() => setEditEventId(null)}
      />
    </div>
  );
}