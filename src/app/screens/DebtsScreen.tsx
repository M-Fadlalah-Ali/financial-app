import { t, tParams } from '../i18n';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Debt, DebtType, Person } from '../../db/types';
import { debtOverdueDays } from '../../services/debtReminderService';
import { summarizeActiveDebts } from '../../services/debtSummaryService';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatAmount, formatAmountWithSymbol } from '../utils/format';
import { formatDateDisplay, todayISO } from '../utils/date';
import '../styles/filters.css';
import '../styles/debts.css';

interface Props {
  onBack?: () => void;
  onOpenDebtDetails?: (debtId: number) => void;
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
// تحويل التسميات إلى دوال (2.19.0) فصارت المرشحات بلا خيارات.
const STATUS_KEYS: StatusFilter[] = ['all', 'active', 'settled', 'archived'];
const TYPE_KEYS: TypeFilter[] = ['all', 'PAYABLE', 'RECEIVABLE'];

export function DebtsScreen({ onBack, onOpenDebtDetails }: Props) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [currencyFilter, setCurrencyFilter] = useState<number | 'all'>('all');

  const data = useLiveQuery(async () => {
    const [debts, currencies, people] = await Promise.all([
      db.table('debts').toArray(),
      db.table('currencies').toArray(),
      db.table('people').toArray(),
    ]);
    return { debts, currencies, people };
  }, []);

  const filteredDebts = useMemo(() => {
    if (!data) return [];
    return data.debts.filter((d) => {
      if (statusFilter === 'archived') {
        if (!d.isArchived) return false;
      } else if (statusFilter === 'active') {
        if (d.isArchived || d.status !== 'active') return false;
      } else if (statusFilter === 'settled') {
        if (d.isArchived || d.status !== 'settled') return false;
      }

      if (typeFilter !== 'all' && d.type !== typeFilter) return false;
      if (currencyFilter !== 'all' && d.currencyId !== currencyFilter) {
        return false;
      }
      return true;
    });
  }, [data, statusFilter, typeFilter, currencyFilter]);

  const sortedDebts = useMemo(() => {
    const copy = [...filteredDebts];
    copy.sort((a, b) => b.createdAt - a.createdAt);
    return copy;
  }, [filteredDebts]);

  // الجولة 5 (2.35.0): بطاقتا «لي» و«عليّ» والصافي — دائماً من كل
  // الديون النشطة مهما كانت مرشحات القائمة تحتها: هذه الصورة الكلية
  // التي يسأل عنها المستخدم أولاً.
  const debtSummary = useMemo(
    () => summarizeActiveDebts(data?.debts ?? [], todayISO()),
    [data],
  );

  if (!data) {
    return (
      <div className="main-screen">
        <ScreenHeader title={t('reports.debts')} onBack={onBack} />
      </div>
    );
  }

  const currencyById = new Map<number, Currency>();
  for (const c of data.currencies) currencyById.set(c.id, c);

  const personById = new Map<number, Person>();
  for (const p of data.people) personById.set(p.id, p);

  const openAdd = () => {
    onOpenDebtDetails?.(-1);
  };

  const openDetails = (d: Debt) => {
    onOpenDebtDetails?.(d.id);
  };

  const activeCurrencies = data.currencies.filter((c) => !c.isArchived);

  return (
    <div className="main-screen">
      <ScreenHeader title={t('reports.debts')} onBack={onBack} />

      <div className="main-body">
        {/* الجولة 5 (2.35.0): بطاقتا «لي» و«عليّ» أعلى الشاشة لكل عملة،
            مع شارة المتأخر بنفس شارة القائمة، ثم الصافي تحتها. */}
        {debtSummary.length > 0 && (
          <>
            <div className="debts-summary">
              <div className="debt-summary-card">
                <div className="debt-summary-title">
                  {t('debt.receivable')}
                </div>
                {debtSummary.map((s) => {
                  const currency = currencyById.get(s.currencyId);
                  if (!currency) return null;
                  return (
                    <div key={s.currencyId} className="debt-summary-line">
                      <span>
                        {formatAmountWithSymbol(s.receivable, currency)}
                      </span>
                      {s.overdueReceivable > 0 && (
                        <span className="debt-overdue-badge">
                          {tParams('debt.summary.overdue', {
                            amount: formatAmount(
                              s.overdueReceivable,
                              currency.decimalPlaces,
                            ),
                          })}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="debt-summary-card">
                <div className="debt-summary-title">{t('debt.payable')}</div>
                {debtSummary.map((s) => {
                  const currency = currencyById.get(s.currencyId);
                  if (!currency) return null;
                  return (
                    <div key={s.currencyId} className="debt-summary-line">
                      <span>
                        {formatAmountWithSymbol(s.payable, currency)}
                      </span>
                      {s.overduePayable > 0 && (
                        <span className="debt-overdue-badge">
                          {tParams('debt.summary.overdue', {
                            amount: formatAmount(
                              s.overduePayable,
                              currency.decimalPlaces,
                            ),
                          })}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="debts-summary-net">
              {debtSummary.map((s) => {
                const currency = currencyById.get(s.currencyId);
                if (!currency) return null;
                const net = s.receivable - s.payable;
                return (
                  <span key={s.currencyId}>
                    {tParams('debt.summary.net', {
                      amount: `${net < 0 ? '− ' : ''}${formatAmount(
                        Math.abs(net),
                        currency.decimalPlaces,
                      )}`,
                    })}
                    {' · '}
                    {currency.symbol ?? currency.code}
                  </span>
                );
              })}
            </div>
          </>
        )}
        <div className="filters-row">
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
            <span className="filter-label">{t('common.currency')}</span>
            <select
              className={`filter-select${
                currencyFilter !== 'all' ? ' selected' : ''
              }`}
              value={currencyFilter === 'all' ? '' : String(currencyFilter)}
              onChange={(e) =>
                setCurrencyFilter(
                  e.target.value === '' ? 'all' : Number(e.target.value),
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
        </div>

        {sortedDebts.length === 0 ? (
          <div className="event-empty">
            {statusFilter === 'archived'
              ? t('debt.noneArchivedDot')
              : statusFilter === 'settled'
              ? t('debt.noneSettledDot')
              : t('debt.noneDot')}
          </div>
        ) : (
          <div className="debts-list">
            {sortedDebts.map((debt) => {
              const currency = currencyById.get(debt.currencyId);
              const person = personById.get(debt.personId);
              const paid = debt.originalAmount - debt.remainingAmount;
              const dp = currency?.decimalPlaces ?? 2;
              const sym = currency?.symbol ?? currency?.code ?? '';
              // الجولة 3 (2.33.0): شارة المتأخر — بلون ونص معاً (العيب 8).
              const overdueDays = debtOverdueDays(debt, todayISO());

              return (
                <div
                  key={debt.id}
                  className="debt-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => openDetails(debt)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') openDetails(debt);
                  }}
                >
                  <div className="debt-row-header">
                    <div className="debt-row-header-right">
                      <span className="debt-person-name">
                        {person?.name ?? '—'}
                      </span>
                      <span className="debt-type-badge">
                        {debt.type === 'PAYABLE' ? t('debt.payable') : t('debt.receivable')}
                      </span>
                      {overdueDays > 0 && (
                        <span className="debt-overdue-badge">
                          {tParams('notifications.overdueBy', { n: overdueDays })}
                        </span>
                      )}
                      {debt.isArchived && (
                        <span className="debt-status-tag">{t('common.archivedM')}</span>
                      )}
                      {debt.status === 'settled' && !debt.isArchived && (
                        <span className="debt-status-tag">{t('debt.settled')}</span>
                      )}
                    </div>
                    <span className="debt-row-header-amount">
                      {formatAmount(debt.remainingAmount, dp)} {sym}
                    </span>
                  </div>

                  <div className="debt-row-line">
                    {t('debt.principalColon')} {formatAmount(debt.originalAmount, dp)} {sym}
                  </div>

                  <div className="debt-row-line">
                    {t('debt.paidColon')} {formatAmount(paid, dp)} {sym}
                  </div>

                  <div className="debt-row-line">
                    {t('debt.dueColon')}{' '}
                    {debt.dueDate
                      ? formatDateDisplay(debt.dueDate)
                      : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className="settings-add-button"
          onClick={openAdd}
        >
          {t('debt.addPlus')}
        </button>
      </div>
    </div>
  );
}