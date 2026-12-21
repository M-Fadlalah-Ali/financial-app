import { t } from '../i18n';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Currency,
  DebtType,
  Person,
} from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import {
  getDebtsReport,
  type DebtReportRow,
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

type StatusFilter = 'all' | 'active' | 'settled' | 'archived';
type TypeFilter = 'all' | DebtType;

const STATUS_LABELS = (key: StatusFilter): string => ({
  all: t('common.all'),
  active: t('common.activeM'),
  settled: t('debt.settled'),
  archived: t('common.archivedM'),
})[key];

const TYPE_LABELS = (key: TypeFilter): string => ({
  all: t('common.all'),
  PAYABLE: t('debt.payable'),
  RECEIVABLE: t('debt.receivable'),
})[key];

// 2.31.0: مفاتيح صريحة — Object.keys على دالة يعيد قائمة فارغة منذ
// تحويل التسميات إلى دوال (2.19.0) فصارت مرشحات التقرير بلا خيارات.
const STATUS_KEYS: StatusFilter[] = ['all', 'active', 'settled', 'archived'];
const TYPE_KEYS: TypeFilter[] = ['all', 'PAYABLE', 'RECEIVABLE'];

export function DebtsReportScreen({ onBack }: Props) {
  const [dateRange, setDateRange] = useState<QuickDateRange>('year');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [personFilter, setPersonFilter] = useState<number | 'all'>('all');

  const people = useLiveQuery(
    async (): Promise<Person[]> => db.table('people').toArray(),
    [],
  );
  const currencies = useLiveQuery(
    async (): Promise<Currency[]> => db.table('currencies').toArray(),
    [],
  );

  const activePeople = useMemo(
    () => (people ?? []).filter((p) => !p.isArchived),
    [people],
  );
  const activeCurrencies = useMemo(
    () => (currencies ?? []).filter((c) => !c.isArchived),
    [currencies],
  );

  // ع2 (مواصفة 2.13.0 §3.2): بداية «هذا الأسبوع» من إعداد المستخدم.
  const weekStartDow = useFirstDayOfWeek();
  const range = useMemo(
    () => computeDateRange(dateRange, customFrom, customTo, weekStartDow),
    [dateRange, customFrom, customTo, weekStartDow],
  );

  const rows: DebtReportRow[] | undefined = useLiveQuery(
    async () =>
      getDebtsReport({
        personId: personFilter === 'all' ? undefined : personFilter,
        type: typeFilter,
        status: statusFilter,
        currencyId:
          currencyFilter === 'all' ? undefined : currencyFilter,
        dueDateRange: range,
      }),
    [
      personFilter,
      typeFilter,
      statusFilter,
      currencyFilter,
      range.from,
      range.to,
    ],
  );

  const loading = people === undefined || currencies === undefined;

  return (
    <div className="main-screen">
      <ScreenHeader title={t('reports.debts')} onBack={onBack} />

      <div className="main-body">
        <div className="report-toolbar">
          <div className="filters-row">
            <div className="filter-cell">
              <span className="filter-label">{t('common.currency')}</span>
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
                <option value="">{t('common.all')}</option>
                {activeCurrencies.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">{t('common.status')}</span>
              <select
                className={`filter-select${
                  statusFilter !== 'all' ? ' selected' : ''
                }`}
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as StatusFilter)
                }
              >
                {STATUS_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {STATUS_LABELS(k)}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">{t('common.type')}</span>
              <select
                className={`filter-select${
                  typeFilter !== 'all' ? ' selected' : ''
                }`}
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as TypeFilter)
                }
              >
                {TYPE_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {TYPE_LABELS(k)}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">{t('common.person')}</span>
              <select
                className={`filter-select${
                  personFilter !== 'all' ? ' selected' : ''
                }`}
                value={personFilter === 'all' ? '' : String(personFilter)}
                onChange={(e) =>
                  setPersonFilter(
                    e.target.value === ''
                      ? 'all'
                      : Number(e.target.value),
                  )
                }
              >
                <option value="">{t('common.all')}</option>
                {activePeople.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-cell">
              <span className="filter-label">{t('common.date')}</span>
              <select
                className={`filter-select${
                  dateRange !== 'all' ? ' selected' : ''
                }`}
                value={dateRange}
                onChange={(e) =>
                  setDateRange(e.target.value as QuickDateRange)
                }
              >
                <option value="all">{t('common.all')}</option>
                <option value="today">{t('common.today')}</option>
                <option value="week">{t('common.thisWeek')}</option>
                <option value="month">{t('common.thisMonth')}</option>
                <option value="year">{t('common.thisYear')}</option>
                <option value="custom">{t('common.custom')}</option>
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
                  {customFrom ? formatDateDisplay(customFrom) : t('common.from')}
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
                  {customTo ? formatDateDisplay(customTo) : t('common.to')}
                </span>
              </div>
            </div>
          )}
        </div>

        {loading && <div className="event-empty">{t('common.loadingEllipsis')}</div>}

        {!loading && rows === undefined && (
          <div className="event-empty">{t('common.calculatingEllipsis')}</div>
        )}

        {!loading && rows !== undefined && rows.length === 0 && (
          <div className="event-empty">{t('debt.noneMatchingDot')}</div>
        )}

        {!loading && rows !== undefined && rows.length > 0 && (
          <div className="dr-list">
            {rows.map((row) => {
              const d = row.debt;
              const dp = 2; // عرض ثابت بـ2. يمكن تحسينه لاحقاً.
              const sym = row.currencySymbol ?? row.currencyCode;

              return (
                <div key={d.id} className="dr-row">
                  <div className="dr-row-header">
                    <div className="dr-row-header-right">
                      <span className="dr-person">{row.personName}</span>
                      <span className="dr-type-badge">
                        {d.type === 'PAYABLE' ? t('debt.payable') : t('debt.receivable')}
                      </span>
                      {d.isArchived && (
                        <span className="dr-type-badge">{t('common.archivedM')}</span>
                      )}
                    </div>
                    <span className="dr-remaining">
                      {formatAmount(d.remainingAmount, dp)} {sym}
                    </span>
                  </div>

                  <div className="dr-row-line">
                    {t('debt.principalColon')} {formatAmount(d.originalAmount, dp)} {sym}
                  </div>

                  <div className="dr-row-line">
                    {t('debt.paidColon')} {formatAmount(row.paid, dp)} {sym}
                  </div>

                  <div className="dr-row-line">
                    {t('debt.dueColon')}{' '}
                    {d.dueDate ? formatDateDisplay(d.dueDate) : '—'}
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