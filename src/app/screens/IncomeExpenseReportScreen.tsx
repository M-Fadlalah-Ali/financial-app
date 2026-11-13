import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Category, Currency, Wallet } from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { EditEventDialog } from '../components/EditEventDialog';
import {
  getIncomeExpenseReport,
  getIncomeExpenseDetailedReport,
  type IncomeExpenseReport,
  type IncomeExpenseDetailedReport,
  type DetailedReportRow,
} from '../../services/reportService';
import {
  computeDateRange,
  quickRangeFullLabel,
  QUICK_DATE_RANGE_ORDER,
  type QuickDateRange,
} from '../utils/dateRange';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import '../styles/filters.css';
import '../styles/reports.css';
import '../styles/transaction.css';

interface Props {
  onBack?: () => void;
}

type Mode = 'summary' | 'detail';

const DAY_NAMES_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

function formatDateShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES_AR[dt.getUTCDay()];
  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  return `${dayName} ${dd}-${mm}`;
}

function signedAmount(
  eventType: string,
  amount: number,
): { sign: string; value: number } {
  switch (eventType) {
    case 'INCOME':
    case 'RETURN_EXPENSE':
      return { sign: '+', value: amount };
    case 'EXPENSE':
    case 'TRANSFER_FEE':
    case 'RETURN_INCOME':
      return { sign: '−', value: amount };
    default:
      return { sign: '', value: amount };
  }
}

interface SummaryBlock {
  currency: Currency;
  report: IncomeExpenseReport;
}

interface DetailBlock {
  currency: Currency;
  report: IncomeExpenseDetailedReport;
}

export function IncomeExpenseReportScreen({ onBack }: Props) {
  const [mode, setMode] = useState<Mode>('summary');
  const [dateRange, setDateRange] = useState<QuickDateRange>('year');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<number | 'all'>('all');
  const [walletFilter, setWalletFilter] = useState<number | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [editEventId, setEditEventId] = useState<number | null>(null);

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

  const activeCurrencies = useMemo(
    () => (currencies ?? []).filter((c) => !c.isArchived),
    [currencies],
  );
  const activeWallets = useMemo(
    () => (wallets ?? []).filter((w) => !w.isArchived),
    [wallets],
  );
  const activeCategories = useMemo(
    () => (categories ?? []).filter((c) => !c.isArchived),
    [categories],
  );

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

  const range = useMemo(
    () => computeDateRange(dateRange, customFrom, customTo),
    [dateRange, customFrom, customTo],
  );

  const summaryBlocks: SummaryBlock[] | undefined = useLiveQuery(
    async () => {
      if (mode !== 'summary') return undefined;
      const targets =
        currencyFilter === 'all'
          ? activeCurrencies
          : activeCurrencies.filter((c) => c.id === currencyFilter);
      const results = await Promise.all(
        targets.map(async (c) => ({
          currency: c,
          report: await getIncomeExpenseReport({
            dateRange: range,
            currencyId: c.id,
            walletId: walletFilter === 'all' ? undefined : walletFilter,
            categoryId:
              categoryFilter === 'all' ? undefined : categoryFilter,
          }),
        })),
      );
      return results.filter(
        ({ report }) =>
          report.incomeRows.length > 0 || report.expenseRows.length > 0,
      );
    },
    [
      mode,
      currencyFilter,
      activeCurrencies,
      range.from,
      range.to,
      walletFilter,
      categoryFilter,
    ],
  );

  const detailBlocks: DetailBlock[] | undefined = useLiveQuery(
    async () => {
      if (mode !== 'detail') return undefined;
      const targets =
        currencyFilter === 'all'
          ? activeCurrencies
          : activeCurrencies.filter((c) => c.id === currencyFilter);
      const results = await Promise.all(
        targets.map(async (c) => ({
          currency: c,
          report: await getIncomeExpenseDetailedReport({
            dateRange: range,
            currencyId: c.id,
            walletId: walletFilter === 'all' ? undefined : walletFilter,
            categoryId:
              categoryFilter === 'all' ? undefined : categoryFilter,
          }),
        })),
      );
      return results.filter(
        ({ report }) =>
          report.incomeRows.length > 0 || report.expenseRows.length > 0,
      );
    },
    [
      mode,
      currencyFilter,
      activeCurrencies,
      range.from,
      range.to,
      walletFilter,
      categoryFilter,
    ],
  );

  const loading = currencies === undefined;
  const noCurrencies = !loading && activeCurrencies.length === 0;

  const renderDetailRow = (row: DetailedReportRow) => {
    const event = row.event;
    const wallet = walletById.get(event.sourceWalletId);
    const currency = wallet
      ? currencyById.get(wallet.currencyId)
      : undefined;
    const rowDp = currency?.decimalPlaces ?? 2;
    const rowSym = currency?.symbol ?? currency?.code ?? '';

    const { sign, value } = signedAmount(event.type, event.amount);

    const dateStr = event.date ? formatDateShort(event.date) : '';

    return (
      <div
        key={event.id}
        className="report-detail-row"
        role="button"
        tabIndex={0}
        onClick={() => setEditEventId(event.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') setEditEventId(event.id);
        }}
      >
        <div className="report-detail-row-main">
          <div className="report-detail-row-line">
            {dateStr && (
              <span className="report-detail-row-date">{dateStr}</span>
            )}
            <span className="report-detail-row-sep">{' · '}</span>
            <span className="report-detail-row-category">
              {row.categoryName}
            </span>
          </div>
          {event.notes && (
            <div className="report-detail-row-notes">{event.notes}</div>
          )}
        </div>
        <div
          className={
            event.type === 'INCOME'
              ? 'report-detail-row-amount amount-income'
              : event.type === 'EXPENSE'
                ? 'report-detail-row-amount amount-expense'
                : 'report-detail-row-amount'
          }
        >
          {sign}
          {formatAmount(value, rowDp)} {rowSym}
        </div>
      </div>
    );
  };

  return (
    <div className="main-screen">
      <ScreenHeader title="الإيرادات والمصروفات" onBack={onBack} />

      <div className="main-body">
        <div className="report-toolbar">
          <div className="filters-row">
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
                {QUICK_DATE_RANGE_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {quickRangeFullLabel(k)}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">العملة</span>
              <select
                className={`filter-select${
                  currencyFilter !== 'all' ? ' selected' : ''
                }`}
                value={
                  currencyFilter === 'all' ? '' : String(currencyFilter)
                }
                onChange={(e) =>
                  setCurrencyFilter(
                    e.target.value === ''
                      ? 'all'
                      : Number(e.target.value),
                  )
                }
              >
                <option value="">الكل</option>
                {activeCurrencies.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">المحفظة</span>
              <select
                className={`filter-select${
                  walletFilter !== 'all' ? ' selected' : ''
                }`}
                value={walletFilter === 'all' ? '' : String(walletFilter)}
                onChange={(e) =>
                  setWalletFilter(
                    e.target.value === ''
                      ? 'all'
                      : Number(e.target.value),
                  )
                }
              >
                <option value="">الكل</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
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

          <div className="report-mode-row">
            <button
              type="button"
              className={`report-mode-btn${
                mode === 'summary' ? ' active' : ''
              }`}
              onClick={() => setMode('summary')}
            >
              مجمل
            </button>
            <button
              type="button"
              className={`report-mode-btn${
                mode === 'detail' ? ' active' : ''
              }`}
              onClick={() => setMode('detail')}
            >
              مفصَّل
            </button>
          </div>
        </div>

        {noCurrencies && (
          <div className="event-empty">لا توجد عملات نشطة.</div>
        )}

        {!noCurrencies && mode === 'summary' && (
          <>
            {summaryBlocks === undefined && (
              <div className="event-empty">جارٍ الحساب…</div>
            )}

            {summaryBlocks !== undefined &&
              summaryBlocks.length === 0 && (
                <div className="event-empty">
                  لا توجد بيانات في هذه الفترة.
                </div>
              )}

            {summaryBlocks !== undefined &&
              summaryBlocks.map(({ currency, report }) => {
                const dp = currency.decimalPlaces;
                const sym = currency.symbol ?? currency.code;

                return (
                  <div
                    key={currency.id}
                    className="report-currency-block"
                  >
                    <div className="report-currency-block-title">
                      {currency.name}
                    </div>

                    <div className="report-section-title">الإيرادات</div>
                    <div className="report-summary-table">
                      {report.incomeRows.length === 0 ? (
                        <div className="event-empty">
                          لا توجد إيرادات في هذه الفترة.
                        </div>
                      ) : (
                        <>
                          {report.incomeRows.map((row, i) => (
                            <div key={i} className="report-table-row">
                              <span className="report-table-row-name">
                                {row.categoryName}
                              </span>
                              <span className="report-table-row-amount amount-income">
                                {formatAmount(row.amount, dp)} {sym}
                              </span>
                            </div>
                          ))}
                          <div className="report-table-row total">
                            <span className="report-table-row-name">
                              إجمالي الإيرادات
                            </span>
                            <span className="report-table-row-amount amount-income">
                              {formatAmount(report.totalIncome, dp)} {sym}
                            </span>
                          </div>
                          {report.totalReturnIncome > 0 && (
                            <>
                              <div className="report-table-row">
                                <span className="report-table-row-name">
                                  مرتجعات الإيرادات
                                </span>
                                <span className="report-table-row-amount">
                                  −
                                  {formatAmount(
                                    report.totalReturnIncome,
                                    dp,
                                  )}{' '}
                                  {sym}
                                </span>
                              </div>
                              <div className="report-table-row total">
                                <span className="report-table-row-name">
                                  صافي الإيرادات
                                </span>
                                <span className="report-table-row-amount amount-income">
                                  {formatAmount(report.netIncome, dp)}{' '}
                                  {sym}
                                </span>
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>

                    <div className="report-section-title">
                      المصروفات
                    </div>
                    <div className="report-summary-table">
                      {report.expenseRows.length === 0 ? (
                        <div className="event-empty">
                          لا توجد مصروفات في هذه الفترة.
                        </div>
                      ) : (
                        <>
                          {report.expenseRows.map((row, i) => (
                            <div key={i} className="report-table-row">
                              <span className="report-table-row-name">
                                {row.categoryName}
                              </span>
                              <span className="report-table-row-amount amount-expense">
                                {formatAmount(row.amount, dp)} {sym}
                              </span>
                              <span className="report-table-row-pct">
                                %{row.percentage.toFixed(1)}
                              </span>
                            </div>
                          ))}
                          <div className="report-table-row total">
                            <span className="report-table-row-name">
                              إجمالي المصروفات
                            </span>
                            <span className="report-table-row-amount amount-expense">
                              {formatAmount(report.totalExpense, dp)}{' '}
                              {sym}
                            </span>
                            <span className="report-table-row-pct" />
                          </div>
                          {report.totalReturnExpense > 0 && (
                            <>
                              <div className="report-table-row">
                                <span className="report-table-row-name">
                                  مرتجعات المصروفات
                                </span>
                                <span className="report-table-row-amount">
                                  −
                                  {formatAmount(
                                    report.totalReturnExpense,
                                    dp,
                                  )}{' '}
                                  {sym}
                                </span>
                                <span className="report-table-row-pct" />
                              </div>
                              <div className="report-table-row total">
                                <span className="report-table-row-name">
                                  صافي المصروفات
                                </span>
                                <span className="report-table-row-amount amount-expense">
                                  {formatAmount(report.netExpense, dp)}{' '}
                                  {sym}
                                </span>
                                <span className="report-table-row-pct" />
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
          </>
        )}

        {!noCurrencies && mode === 'detail' && (
          <>
            {detailBlocks === undefined && (
              <div className="event-empty">جارٍ الحساب…</div>
            )}

            {detailBlocks !== undefined && detailBlocks.length === 0 && (
              <div className="event-empty">
                لا توجد بيانات في هذه الفترة.
              </div>
            )}

            {detailBlocks !== undefined &&
              detailBlocks.map(({ currency, report }) => {
                const dp = currency.decimalPlaces;
                const sym = currency.symbol ?? currency.code;

                return (
                  <div
                    key={currency.id}
                    className="report-currency-block"
                  >
                    <div className="report-currency-block-title">
                      {currency.name}
                    </div>

                    <div className="report-section-title">الإيرادات</div>

                    {report.incomeRows.length === 0 ? (
                      <div className="event-empty">
                        لا توجد إيرادات في هذه الفترة.
                      </div>
                    ) : (
                      <>
                        <div className="report-detail-list">
                          {report.incomeRows.map(renderDetailRow)}
                        </div>
                        <div className="report-summary-table">
                          <div className="report-table-row total">
                            <span className="report-table-row-name">
                              إجمالي الإيرادات
                            </span>
                            <span className="report-table-row-amount amount-income">
                              {formatAmount(report.totalIncome, dp)} {sym}
                            </span>
                          </div>
                          {report.totalReturnIncome > 0 && (
                            <>
                              <div className="report-table-row">
                                <span className="report-table-row-name">
                                  مرتجعات الإيرادات
                                </span>
                                <span className="report-table-row-amount">
                                  −
                                  {formatAmount(
                                    report.totalReturnIncome,
                                    dp,
                                  )}{' '}
                                  {sym}
                                </span>
                              </div>
                              <div className="report-table-row total">
                                <span className="report-table-row-name">
                                  صافي الإيرادات
                                </span>
                                <span className="report-table-row-amount amount-income">
                                  {formatAmount(report.netIncome, dp)}{' '}
                                  {sym}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </>
                    )}

                    <div className="report-section-title">
                      المصروفات
                    </div>

                    {report.expenseRows.length === 0 ? (
                      <div className="event-empty">
                        لا توجد مصروفات في هذه الفترة.
                      </div>
                    ) : (
                      <>
                        <div className="report-detail-list">
                          {report.expenseRows.map(renderDetailRow)}
                        </div>
                        <div className="report-summary-table">
                          <div className="report-table-row total">
                            <span className="report-table-row-name">
                              إجمالي المصروفات
                            </span>
                            <span className="report-table-row-amount amount-expense">
                              {formatAmount(report.totalExpense, dp)}{' '}
                              {sym}
                            </span>
                          </div>
                          {report.totalReturnExpense > 0 && (
                            <>
                              <div className="report-table-row">
                                <span className="report-table-row-name">
                                  مرتجعات المصروفات
                                </span>
                                <span className="report-table-row-amount">
                                  −
                                  {formatAmount(
                                    report.totalReturnExpense,
                                    dp,
                                  )}{' '}
                                  {sym}
                                </span>
                              </div>
                              <div className="report-table-row total">
                                <span className="report-table-row-name">
                                  صافي المصروفات
                                </span>
                                <span className="report-table-row-amount amount-expense">
                                  {formatAmount(report.netExpense, dp)}{' '}
                                  {sym}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
          </>
        )}
      </div>

      <EditEventDialog
        open={editEventId !== null}
        eventId={editEventId}
        onClose={() => setEditEventId(null)}
      />
    </div>
  );
}