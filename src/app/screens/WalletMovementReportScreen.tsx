import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Category,
  Currency,
  EventType,
  Wallet,
} from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { getEventEffectOnWallet } from '../../domain/balanceService';
import {
  getWalletMovementReport,
  type WalletMovementRow,
} from '../../services/reportService';
import {
  computeDateRange,
  type QuickDateRange,
} from '../utils/dateRange';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import { useFirstDayOfWeek } from '../hooks/useFirstDayOfWeek';
import '../styles/filters.css';
import '../styles/reports.css';
import '../styles/transaction.css';

interface Props {
  onBack?: () => void;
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

// Types visible in this report. TRANSFER_FEE is excluded by the
// service (see 01 §10.2).
const VISIBLE_TYPES: EventType[] = [
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'DEBT_CREATION',
  'DEBT_PAYMENT',
  'DEBT_RECEIPT',
  'RETURN_EXPENSE',
  'RETURN_INCOME',
  'ADJUSTMENT',
  'INITIAL_BALANCE',
];

const ADJUSTMENT_NOTES = [
  'تصحيح خطأ إدخال',
  'فرق جرد المحفظة',
  'ضياع أو فقدان',
  'استرداد غير متوقع',
];

export function WalletMovementReportScreen({ onBack }: Props) {
  const [walletId, setWalletId] = useState<number | null>(null);
  const [dateRange, setDateRange] = useState<QuickDateRange>('year');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [adjustmentNote, setAdjustmentNote] = useState<string | 'all'>('all');
  const [showBalance, setShowBalance] = useState(false);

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

  const activeWallets = useMemo(
    () => (wallets ?? []).filter((w) => !w.isArchived),
    [wallets],
  );
  const activeCategories = useMemo(
    () => (categories ?? []).filter((c) => !c.isArchived),
    [categories],
  );

  // Default wallet.
  useMemo(() => {
    if (walletId === null && activeWallets.length > 0) {
      setWalletId(activeWallets[0].id);
    }
  }, [activeWallets, walletId]);

  // ع2 (مواصفة 2.13.0 §3.2): بداية «هذا الأسبوع» من إعداد المستخدم.
  const weekStartDow = useFirstDayOfWeek();
  const range = useMemo(
    () => computeDateRange(dateRange, customFrom, customTo, weekStartDow),
    [dateRange, customFrom, customTo, weekStartDow],
  );

  const rows: WalletMovementRow[] | undefined = useLiveQuery(
    async () => {
      if (walletId === null) return undefined;
      return getWalletMovementReport(walletId, {
        dateRange: range,
        type: typeFilter === 'all' ? undefined : typeFilter,
        categoryId: categoryFilter === 'all' ? undefined : categoryFilter,
        adjustmentNote:
          adjustmentNote === 'all' ? undefined : adjustmentNote,
      });
    },
    [
      walletId,
      range.from,
      range.to,
      typeFilter,
      categoryFilter,
      adjustmentNote,
    ],
  );

  const currencyById = useMemo(() => {
    const m = new Map<number, Currency>();
    if (currencies) for (const c of currencies) m.set(c.id, c);
    return m;
  }, [currencies]);

  const categoryById = useMemo(() => {
    const m = new Map<number, Category>();
    for (const c of activeCategories) m.set(c.id, c);
    return m;
  }, [activeCategories]);

  const wallet = activeWallets.find((w) => w.id === walletId);
  const currency = wallet ? currencyById.get(wallet.currencyId) : undefined;
  const dp = currency?.decimalPlaces ?? 2;
  const sym = currency?.symbol ?? currency?.code ?? '';

  const loading = wallets === undefined || currencies === undefined;

  return (
    <div className="main-screen">
      <ScreenHeader title="حركة المحفظة" onBack={onBack} />

      <div className="main-body">
        <div className="report-toolbar">
          {/* Wallet (mandatory) */}
          <div className="filters-row">
            <div className="filter-cell" style={{ flex: 1 }}>
              <span className="filter-label">المحفظة</span>
              <select
                className="filter-select selected"
                value={walletId ?? ''}
                onChange={(e) =>
                  setWalletId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                {activeWallets.length === 0 && (
                  <option value="">—</option>
                )}
                {activeWallets.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">التاريخ</span>
              <select
                className={`filter-select${
                  dateRange !== 'all' ? ' selected' : ''
                }`}
                value={dateRange}
                onChange={(e) =>
                  setDateRange(e.target.value as QuickDateRange)
                }
              >
                <option value="all">الكل</option>
                <option value="today">هذا اليوم</option>
                <option value="week">هذا الأسبوع</option>
                <option value="month">هذا الشهر</option>
                <option value="year">هذا العام</option>
                <option value="custom">مخصص</option>
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">النوع</span>
              <select
                className={`filter-select${
                  typeFilter !== 'all' ? ' selected' : ''
                }`}
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as EventType | 'all')
                }
              >
                <option value="all">الكل</option>
                {VISIBLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">التصنيف</span>
              <select
                className={`filter-select${
                  categoryFilter !== 'all' ? ' selected' : ''
                }`}
                value={
                  categoryFilter === 'all' ? '' : String(categoryFilter)
                }
                onChange={(e) =>
                  setCategoryFilter(
                    e.target.value === ''
                      ? 'all'
                      : Number(e.target.value),
                  )
                }
              >
                <option value="">الكل</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Adjustment note — only when type = ADJUSTMENT */}
          {typeFilter === 'ADJUSTMENT' && (
            <div className="filters-row">
              <div className="filter-cell" style={{ flex: 1 }}>
                <span className="filter-label">ملاحظة التسوية</span>
                <select
                  className={`filter-select${
                    adjustmentNote !== 'all' ? ' selected' : ''
                  }`}
                  value={adjustmentNote}
                  onChange={(e) => setAdjustmentNote(e.target.value)}
                >
                  <option value="all">الكل</option>
                  {ADJUSTMENT_NOTES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {dateRange === 'custom' && (
            <div className="filter-custom-range">
              <div className="tx-date-input-wrapper">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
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
                  {customFrom ? formatDateDisplay(customFrom) : 'من'}
                </span>
              </div>

              <div className="tx-date-input-wrapper">
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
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
                  {customTo ? formatDateDisplay(customTo) : 'إلى'}
                </span>
              </div>
            </div>
          )}

          <div className="wm-toolbar-toggle">
            <button
              type="button"
              className="wm-toggle-btn"
              onClick={() => setShowBalance((v) => !v)}
            >
              {showBalance
                ? 'إخفاء الرصيد التراكمي'
                : 'إظهار الرصيد التراكمي'}
            </button>
          </div>
        </div>

        {loading && (
          <div className="event-empty">جارٍ التحميل…</div>
        )}

        {!loading && activeWallets.length === 0 && (
          <div className="event-empty">لا توجد محافظ نشطة.</div>
        )}

        {!loading && activeWallets.length > 0 && walletId === null && (
          <div className="event-empty">اختر محفظة لعرض حركاتها.</div>
        )}

        {!loading && walletId !== null && rows === undefined && (
          <div className="event-empty">جارٍ الحساب…</div>
        )}

        {!loading && walletId !== null && rows !== undefined && rows.length === 0 && (
          <div className="event-empty">لا توجد حركات في هذه الفترة.</div>
        )}

        {!loading && walletId !== null && rows !== undefined && rows.length > 0 && (
          <div className="wm-list">
            {rows.map((row) => {
              const ev = row.event;
              const effect = getEventEffectOnWallet(ev, walletId);
              const isInitial = ev.type === 'INITIAL_BALANCE';
              const dateStr = ev.date ? formatDateDisplay(ev.date) : '—';
              const cat =
                ev.categoryId !== undefined
                  ? categoryById.get(ev.categoryId)
                  : undefined;
              const subtitle = cat?.name ?? ev.notes ?? ev.adjustmentNote ?? '';

              let wmAmountClass = 'wm-row-amount';
              if (!isInitial) {
                if (ev.type === 'INCOME') {
                  wmAmountClass += ' amount-income';
                } else if (ev.type === 'EXPENSE') {
                  wmAmountClass += ' amount-expense';
                } else if (ev.type === 'TRANSFER') {
                  wmAmountClass += ' amount-transfer';
                }
              }

              return (
                <div key={ev.id} className="wm-row">
                  <div className="wm-row-main">
                    <div className="wm-row-title">
                      <span>{TYPE_LABELS[ev.type]}</span>
                      {!isInitial && (
                        <span className="wm-row-date">{dateStr}</span>
                      )}
                    </div>
                    {subtitle !== '' && (
                      <div className="wm-row-sub">{subtitle}</div>
                    )}
                  </div>

                  <div className="wm-row-values">
                    <span className={wmAmountClass}>
                      {effect >= 0 ? '+' : '−'}
                      {formatAmount(Math.abs(effect), dp)} {sym}
                    </span>
                    {showBalance && (
                      <span className="wm-row-balance">
                        {formatAmount(row.runningBalance, dp)} {sym}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}