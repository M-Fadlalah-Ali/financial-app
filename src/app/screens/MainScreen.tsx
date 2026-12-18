import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Category,
  Currency,
  EventType,
  FinancialEvent,
  FinancialPlan,
  PlanPayment,
  Wallet,
} from '../../db/types';
import { BottomBar, type BottomBarTab } from '../components/BottomBar';
import { EditEventDialog } from '../components/EditEventDialog';
import { formatAmount, formatAmountWithSymbol } from '../utils/format';
import { useWalletsOverview } from '../hooks/useWalletsOverview';
import { useT } from '../i18n';
import { toDisplayDigits } from '../i18n';
import { listNotifications } from '../../services/notificationsService';
import {
  getBackupReminderState,
  type BackupReminderState,
} from '../../services/backupReminderService';
import { getMonthSummary } from '../../services/budgetService';
import '../styles/main.css';

interface Props {
  onNavigate?: (tab: BottomBarTab) => void;
  onOpenEventLog?: () => void;
  onOpenWallets?: () => void;
  onOpenBudget?: () => void;
  onOpenSearch?: () => void;
  onOpenAdd?: () => void;
  /** 2.18.0 — مدخل ركن التنبيهات من رأس الرئيسية. */
  onOpenNotifications?: () => void;
}

const TYPE_LABELS: Record<EventType, string> = {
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

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 'YYYY-MM' للشهر الحالي — بطاقة الميزانية على الرئيسية. */
function currentMonthISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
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
  onOpenBudget,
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

  // بطاقة الميزانية (ع5.3 — 02_ui_spec_2.11.0 §1.1): ملخص الشهر الحالي
  // لكل عملة فيها ميزانيات. الشهر يُحسب داخل الاستعلام كي يتبع أي إعادة
  // تشغيل للاستعلام كما يفعل todayISO أعلاه.
  const budgetSummary = useLiveQuery(
    () => getMonthSummary(currentMonthISO()),
    [],
  );

  // بطاقة الخطط (ع6 — مواصفة 2.13.0 §3): كل خطة نشطة بشريط تقدمها.
  // معادلة شاشة الخطط نفسها: المنفذة دفعة لها financialEventId —
  // لا مصدر رقم ثانٍ.
  const homePlans = useLiveQuery(async () => {
    const [plans, payments] = await Promise.all([
      db.table('financialPlans').toArray() as Promise<FinancialPlan[]>,
      db.table('planPayments').toArray() as Promise<PlanPayment[]>,
    ]);
    const countByPlan = new Map<
      number,
      { executed: number; total: number }
    >();
    for (const p of payments) {
      const entry =
        countByPlan.get(p.planId) ?? { executed: 0, total: 0 };
      entry.total += 1;
      if (p.financialEventId !== undefined) entry.executed += 1;
      countByPlan.set(p.planId, entry);
    }
    return plans
      .filter((p) => !p.isArchived && p.status === 'active')
      .sort((a, b) => a.id - b.id)
      .map((plan) => {
        const prog =
          countByPlan.get(plan.id) ?? { executed: 0, total: 0 };
        return {
          plan,
          executed: prog.executed,
          total: prog.total,
        };
      });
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
        <div className="main-body" />
        <BottomBar onNavigate={onNavigate} />
      </div>
    );
  }

  const { wallets: walletRows, totals, hasActiveCurrency } = data;

  const currencyOfTotalsById = new Map<number, Currency>();
  for (const t of totals) currencyOfTotalsById.set(t.currency.id, t.currency);

  return (
    <div className="main-screen">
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
              onClick={() => onNavigate?.('settings')}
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
            <span className="main-card-title">المحافظ</span>
            <span className="main-card-arrow">←</span>
          </button>

          {!hasActiveCurrency ? (
            <div className="empty-state">
              <p>لا توجد عملة نشطة. يُرجى تفعيل عملة واحدة على الأقل.</p>
            </div>
          ) : walletRows.length === 0 ? (
            <div className="empty-state">
              <p>لا توجد محافظ. يُرجى إنشاء محفظة أولاً.</p>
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
                        مجموع {currency.name}
                      </span>
                      <span>{formatAmountWithSymbol(total, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* ركن التنبيهات (2.18.0 — ع3): جرس بشارته فوق مدخل البحث،
            والعدّ مجموع المستحقات الثلاثة من منظور حي. */}
        {onOpenNotifications !== undefined && (
          <button
            type="button"
            className="notif-bell-row"
            onClick={onOpenNotifications}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.7 21a2 2 0 0 1-3.4 0" />
            </svg>
            <span className="notif-bell-label">
              {t('notifications.opener')}
            </span>
            {notifCount > 0 && (
              <span className="notif-badge">
                {toDisplayDigits(String(notifCount))}
              </span>
            )}
          </button>
        )}

        {/* مدخل البحث (ع4.1 — 02_ui_spec_2.11.0 §1.2): زر يشبه حقل
            بحث يفتح شاشة البحث حيث يتركّز الإدخال. */}
        <button
          type="button"
          className="search-opener"
          onClick={onOpenSearch}
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.5" y2="16.5" />
          </svg>
          <span>{t('search.opener')}</span>
        </button>

        {/* بطاقة الميزانية (ع5.3 — 02_ui_spec_2.11.0 §1.1): بين المحافظ
            وحركات اليوم، رأسها يفتح شاشة الميزانية وجسمها ملخص الشهر. */}
        <div className="main-card">
          <button
            type="button"
            className="main-card-header"
            onClick={onOpenBudget}
          >
            <span className="main-card-title">{t('budget.title')}</span>
            <span className="main-card-arrow">←</span>
          </button>
          {budgetSummary !== undefined && budgetSummary.length > 0 ? (
            <div className="budget-card-rows">
              {budgetSummary.map((row) => (
                <div key={row.currencyId} className="budget-card-pair">
                  <div className="budget-card-row">
                    <span className="budget-card-label">
                      {t('budget.card.limits')}
                    </span>
                    <span>
                      {row.currency
                        ? formatAmountWithSymbol(
                            row.totalBudget,
                            row.currency,
                          )
                        : '—'}
                    </span>
                  </div>
                  <div className="budget-card-row">
                    <span className="budget-card-label">
                      {t('budget.card.spent')}
                    </span>
                    <span
                      className={
                        row.totalSpent > row.totalBudget
                          ? 'budget-card-over'
                          : ''
                      }
                    >
                      {row.currency
                        ? formatAmountWithSymbol(
                            row.totalSpent,
                            row.currency,
                          )
                        : '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="budget-card-hint">{t('budget.card.hint')}</div>
          )}
        </div>

        {/* بطاقة الخطط (ع6 — مواصفة 2.13.0 §3): بين الميزانية وحركات
            اليوم، رأسها يفتح تبويب الخطط وجسمها شرائط التقدم. */}
        <div className="main-card">
          <button
            type="button"
            className="main-card-header"
            onClick={() => onNavigate?.('plans')}
          >
            <span className="main-card-title">{t('bottombar.plans')}</span>
            <span className="main-card-arrow">←</span>
          </button>
          {homePlans !== undefined && homePlans.length > 0 ? (
            <>
              {homePlans.slice(0, 4).map(({ plan, executed, total }) => (
                <div key={plan.id} className="home-plan-row">
                  <div className="home-plan-head">
                    <span className="home-plan-name">{plan.name}</span>
                    <span className="home-plan-count">
                      {toDisplayDigits(`${executed} من ${total}`)}
                    </span>
                  </div>
                  <div className="home-plan-bar">
                    <div
                      className="home-plan-fill"
                      style={{
                        width: `${
                          total > 0 ? (executed / total) * 100 : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              ))}
              {homePlans.length > 4 && (
                <div className="home-plan-more">
                  و{toDisplayDigits(String(homePlans.length - 4))} أخرى —
                  افتح تبويب الخطط.
                </div>
              )}
            </>
          ) : homePlans !== undefined ? (
            <div className="budget-card-hint">
              لا خطط نشطة — أنشئ خطة من تبويب الخطط.
            </div>
          ) : null}
        </div>

        <div className="main-card">
          <div className="main-events-header">
            <span className="main-events-title">حركات اليوم</span>
            <button
              type="button"
              className="main-events-view-all"
              onClick={onOpenEventLog}
            >
              عرض الكل ←
            </button>
          </div>

          {todayEvents === undefined && (
            <div className="event-empty">جارٍ التحميل…</div>
          )}

          {todayEvents !== undefined && todayEvents.length === 0 && (
            <div className="main-events-empty">
              <div className="main-events-empty-title">
                لا توجد حركات اليوم
              </div>
              <div className="main-events-empty-desc">
                سجّل ما صرفته وما قبضته لتتابع أموالك بدقة.
              </div>
              <button
                type="button"
                className="main-events-empty-btn"
                onClick={onOpenAdd}
              >
                + إضافة حركة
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
                      ? 'تسوية زيادة'
                      : 'تسوية نقصان';
                  }
                  if (event.type === 'DEBT_CREATION') {
                    return event.debtType === 'PAYABLE'
                      ? 'اقتراض'
                      : 'إقراض';
                  }
                  return TYPE_LABELS[event.type];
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

      <BottomBar onNavigate={onNavigate} />

      <button
        type="button"
        className="main-fab"
        aria-label="إضافة حركة"
        onClick={onOpenAdd}
      >
        <svg
          viewBox="0 0 24 24"
          width="28"
          height="28"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      <EditEventDialog
        open={editEventId !== null}
        eventId={editEventId}
        onClose={() => setEditEventId(null)}
      />
    </div>
  );
}