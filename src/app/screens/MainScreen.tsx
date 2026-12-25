import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Category, Currency, EventType, FinancialEvent, Wallet } from '../../db/types';
import { BottomBar, type BottomBarTab } from '../components/BottomBar';
import { TopBar } from '../components/TopBar';
import { EditEventDialog } from '../components/EditEventDialog';
import { MainWalletGrid } from '../components/MainWalletGrid';
import { WalletsEmptyHint } from '../components/WalletsEmptyHint';
import { formatAmount } from '../utils/format';
import { useWalletsOverview } from '../hooks/useWalletsOverview';
import {t, tParams, useT} from '../i18n';
import { toDisplayDigits } from '../i18n';
import { getMonthExpenseTotals } from '../../services/reportService';
import { listNotifications } from '../../services/notificationsService';
import { countUnreadEvents } from '../../services/notificationLogService';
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

/** الشهر الحالي «YYYY-MM» — لاستعلام مصروف الشهر (الجولة 5 — 2.35.0). */
function currentMonthISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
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
  // مصادرها (منظور لا مخزن). الموجة 4 (د1): يُضاف إليه عدد أحداث
  // الخلفية غير المقروءة من السجل، فتصفير حصتها بفتح الدرج وتصفى
  // حصة المستحق بتسجيل أسبابه أو تسويته.
  const notifBundle = useLiveQuery(() => listNotifications(todayISO()), []);
  const unreadEvents = useLiveQuery(() => countUnreadEvents(), []);
  const dueCount =
    notifBundle === undefined
      ? 0
      : notifBundle.dueRecurring.length +
        notifBundle.overdueDebts.length +
        notifBundle.duePlanPayments.length;
  const notifCount = dueCount + (unreadEvents ?? 0);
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

  // الجولة 5 (2.35.0): مصروف الشهر لكل عملة — لسطر الإجماليات اليومي.
  const monthExpenseRows = useLiveQuery(
    () => getMonthExpenseTotals(currentMonthISO()),
    [],
  );
  const monthExpenseByCurrency = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of monthExpenseRows ?? []) m.set(r.currency.id, r.total);
    return m;
  }, [monthExpenseRows]);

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

  // الموجة 3 (2.26.0): المجاميع لم تعد على الرئيسية — نظرة المحافظ
  // (خلف «عرض الكل») تعرض مجاميع كل عملة، والرئيسية بطاقات محافظ فقط.
  const { wallets: walletRows, hasActiveCurrency, groups: walletGroups } = data;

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
        {/* الجولة 5 (2.35.0): سطر الإجماليات — لكل عملة الرصيد الإجمالي
            ومصروف الشهر، أول ما تفتح عينك على التطبيق. مصروف الشهر بنفس
            تعريف تقرير المصروف (قبل خصم المرتجعات). */}
        {data.totals.length > 0 && (
          <div className="home-totals">
            {data.totals.map(({ currency, total }) => {
              const dp = currency.decimalPlaces;
              const monthExpenses = monthExpenseByCurrency.get(currency.id) ?? 0;
              return (
                <div key={currency.id} className="home-totals-row">
                  <span className="home-totals-currency">
                    {currency.symbol ?? currency.code}
                  </span>
                  <span className="home-totals-line">
                    {tParams('main.totalsLine', {
                      balance: formatAmount(total, dp),
                      expenses: formatAmount(monthExpenses, dp),
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <div className="main-card">
          <div className="main-card-head">
            <span className="main-card-title">{t('common.wallets')}</span>
            {/* 2.31.0 (بأمر المالك: «تمام»): يظهر أيضاً عند وجود محافظ
                مؤرشفة — كان يختفي فلا تُفتح النظرة ولا يُرى قسم «محافظ
                مؤرشفة» حين تُؤرشف كل المحافظ. */}
            {hasActiveCurrency &&
              (walletRows.length > 0 ||
                walletGroups.some((g) => g.archived.length > 0)) && (
              <button
                type="button"
                className="main-card-view-all"
                onClick={onOpenWallets}
              >
                {t('common.viewAll')}
                <span className="main-card-arrow" aria-hidden="true">
                  ←
                </span>
              </button>
            )}
          </div>

          {!hasActiveCurrency ? (
            <div className="empty-state">
              <p>{t('currency.noneActiveHint')}</p>
            </div>
          ) : walletRows.length === 0 ? (
            <WalletsEmptyHint groups={walletGroups} place="home" />
          ) : (
            <MainWalletGrid rows={walletRows} currencyById={currencyById} />
          )}
        </div>

        <div className="main-card">
          <div className="main-card-head">
            <span className="main-card-title">{t('events.todayTxs')}</span>
            <button
              type="button"
              className="main-card-view-all"
              onClick={onOpenEventLog}
            >
              {t('common.viewAll')}
              <span className="main-card-arrow" aria-hidden="true">
                ←
              </span>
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