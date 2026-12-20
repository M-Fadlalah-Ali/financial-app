import { t } from '../i18n';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Wallet } from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import {
  getTransfersReport,
  type TransferReportRow,
} from '../../services/reportService';
import {
  computeDateRange,
  type QuickDateRange,
} from '../utils/dateRange';
import { formatAmount, formatRate } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import { useFirstDayOfWeek } from '../hooks/useFirstDayOfWeek';
import '../styles/filters.css';
import '../styles/reports.css';
import '../styles/transaction.css';

interface Props {
  onBack?: () => void;
}

export function TransfersReportScreen({ onBack }: Props) {
  const [dateRange, setDateRange] = useState<QuickDateRange>('year');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [walletFilter, setWalletFilter] = useState<number | 'all'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<number | 'all'>('all');

  const wallets = useLiveQuery(
    async (): Promise<Wallet[]> => db.table('wallets').toArray(),
    [],
  );
  const currencies = useLiveQuery(
    async (): Promise<Currency[]> => db.table('currencies').toArray(),
    [],
  );

  const activeWallets = useMemo(
    () => (wallets ?? []).filter((w) => !w.isArchived),
    [wallets],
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

  const rows: TransferReportRow[] | undefined = useLiveQuery(
    async () =>
      getTransfersReport({
        dateRange: range,
        walletId: walletFilter === 'all' ? undefined : walletFilter,
        currencyId: currencyFilter === 'all' ? undefined : currencyFilter,
      }),
    [range.from, range.to, walletFilter, currencyFilter],
  );

  const walletById = useMemo(() => {
    const m = new Map<number, Wallet>();
    for (const w of activeWallets) m.set(w.id, w);
    return m;
  }, [activeWallets]);

  const currencyById = useMemo(() => {
    const m = new Map<number, Currency>();
    if (currencies) for (const c of currencies) m.set(c.id, c);
    return m;
  }, [currencies]);

  const loading = wallets === undefined || currencies === undefined;

  return (
    <div className="main-screen">
      <ScreenHeader title={t('reports.transfers')} onBack={onBack} />

      <div className="main-body">
        <div className="report-toolbar">
          <div className="filters-row">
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

            <div className="filter-cell">
              <span className="filter-label">{t('common.wallet')}</span>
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
                <option value="">{t('common.all')}</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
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
          <div className="event-empty">
            {t('reports.noTransfersPeriodDot')}
          </div>
        )}

        {!loading && rows !== undefined && rows.length > 0 && (
          <div className="tr-list">
            {rows.map((row) => {
              const tr = row.transfer;
              const src = walletById.get(tr.sourceWalletId);
              const dst =
                tr.destinationWalletId !== undefined
                  ? walletById.get(tr.destinationWalletId)
                  : undefined;

              const srcCur = src
                ? currencyById.get(src.currencyId)
                : undefined;
              const dstCur = dst
                ? currencyById.get(dst.currencyId)
                : undefined;

              const srcDp = srcCur?.decimalPlaces ?? 2;
              const dstDp = dstCur?.decimalPlaces ?? 2;
              const srcSym = srcCur?.symbol ?? srcCur?.code ?? '';
              const dstSym = dstCur?.symbol ?? dstCur?.code ?? '';

              const sameCurrency =
                srcCur !== undefined &&
                dstCur !== undefined &&
                srcCur.id === dstCur.id;

              const dateStr = tr.date
                ? formatDateDisplay(tr.date)
                : '—';

              return (
                <div key={tr.id} className="tr-row">
                  <div className="tr-row-header">
                    <span className="tr-row-date">{dateStr}</span>
                    <div className="tr-row-amounts amount-transfer">
                      <span className="tr-row-source">
                        −{formatAmount(tr.amount, srcDp)} {srcSym}
                      </span>
                      {!sameCurrency &&
                        tr.destinationAmount !== undefined && (
                          <span className="tr-row-dest">
                            +{formatAmount(tr.destinationAmount, dstDp)}{' '}
                            {dstSym}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="tr-row-path">
                    <span className="tr-row-path-names">
                      {/* الموجة 4: المصدر أولاً ثم سهم التدفق المشترك الذي
                          يقلبه اتجاه السطر (كان حرفاً ثابتاً ←). */}
                      {src?.name ?? '—'} <span className="flow-arrow" aria-hidden="true">→</span> {dst?.name ?? '—'}
                    </span>
                  </div>

                  {!sameCurrency &&
                    tr.exchangeRateValue !== undefined &&
                    tr.exchangeRateScale !== undefined && (
                      <div className="tr-row-fee">
                        {t('tx.rateColon')}{' '}
                        {/* ع5 (مواصفة 2.13.0 §3.3): عبر الأنبوب الموحد. */}
                        {formatRate(
                          tr.exchangeRateValue / 10 ** tr.exchangeRateScale,
                          tr.exchangeRateScale,
                        )}
                      </div>
                    )}

                  {row.feeAmount > 0 && (
                    <div className="tr-row-fee">
                      {t('tx.feePartOfOutgoingDot')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}