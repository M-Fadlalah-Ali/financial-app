import { t, tParams } from '../i18n';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Tag,
  Category,
  Currency,
  EventSource,
  EventType,
  FinancialEvent,
  Wallet,
} from '../../db/types';
import { EditEventDialog } from '../components/EditEventDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import { SourceBadge } from '../components/SourceBadge';
import { eventSourceOf } from '../../domain/eventSource';
import {
  isSplitInvoiceChild,
  isSplitInvoiceHead,
} from '../../domain/eventGrouping';
import '../styles/recurring.css';
import '../styles/source-badge.css';
import { formatAmount } from '../utils/format';
import { formatAmountInput } from '../utils/amountInput';
import {
  eventAmountWithinRange,
  parseAmountRange,
} from '../utils/amountRange';
import { formatDateShort } from '../utils/date';
import { useFirstDayOfWeek } from '../hooks/useFirstDayOfWeek';
import {
  computeDateRange,
  quickRangeFullLabel,
  QUICK_DATE_RANGE_ORDER,
  type QuickDateRange,
} from '../utils/dateRange';
import { useTagsEnabled } from '../hooks/useTagsEnabled';
import '../styles/tags.css';
import '../styles/filters.css';

interface Props {
  onBack?: () => void;
  /** 2.17.0 — مدخل شاشة التكرارات من رأس سجل الأحداث. */
  onOpenRecurring?: () => void;
}

/**
 * الموجة 4 — رمز التدفق المشترك: سهم واحد دائماً يشير من المذكور أولاً
 * (المصدر) إلى المذكور ثانياً (الوجهة)، وتقلبه قاعدة `.flow-arrow` في
 * الأنماط مع اتجاه السطر — فلا يعود سهم يعتمد على لغة العرض وحدها.
 */
const FLOW_ARROW = '→';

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

// 2.31.0: مفاتيح صريحة — Object.keys على دالة يعيد قائمة فارغة منذ
// تحويل التسميات إلى دوال (2.19.0) فصار مرشح «النوع» خيار «الكل» وحده.
const TYPE_KEYS: EventType[] = [
  'INCOME', 'EXPENSE', 'TRANSFER', 'TRANSFER_FEE',
  'DEBT_CREATION', 'DEBT_PAYMENT', 'DEBT_RECEIPT',
  'RETURN_EXPENSE', 'RETURN_INCOME', 'ADJUSTMENT', 'INITIAL_BALANCE',
];

export function EventLogScreen({ onBack, onOpenRecurring }: Props) {
  const [dateKind, setDateKind] = useState<QuickDateRange>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [currencyId, setCurrencyId] = useState<number | 'all'>('all');
  const [walletId, setWalletId] = useState<number | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all');
  const [categoryId, setCategoryId] = useState<number | 'all'>('all');
  // 2.20.0 §8.2 — فلتر الوسم.
  const [tagFilter, setTagFilter] = useState<number | 'none' | 'all'>('all');
  // 2.30.0 — مرشح المصدر: يدوي (أدخله المستخدم) أو مولّد (من قاعدة متكررة
  // أو دفعة خطة). ما قبل 2.30.0 بلا الحقل يُقرأ يدوياً فيُظهر مع «يدوي».
  const [sourceFilter, setSourceFilter] = useState<'all' | EventSource>('all');
  const [sortDesc, setSortDesc] = useState(true);
  const [editEventId, setEditEventId] = useState<number | null>(null);
  // الموجة 5 — د2: نطاق المبلغ «من–إلى» بوحدات العرض كما يكتبه المستخدم.
  const [amountFrom, setAmountFrom] = useState('');
  const [amountTo, setAmountTo] = useState('');

  const tagsEnabled = useTagsEnabled();

  const data = useLiveQuery(async () => {
    const [events, wallets, currencies, categories, tags] = await Promise.all([
      db.table('financialEvents').toArray(),
      db.table('wallets').toArray(),
      db.table('currencies').toArray(),
      db.table('categories').toArray(),
      db.table('tags').toArray(),
    ]);
    return { events, wallets, currencies, categories, tags };
  }, []);

  // ع2 (مواصفة 2.13.0 §3.2): بداية «هذا الأسبوع» من إعداد المستخدم.
  const weekStartDow = useFirstDayOfWeek();
  const filteredEvents = useMemo(() => {
    if (!data) return [];
    const { from, to } = computeDateRange(
      dateKind,
      customFrom,
      customTo,
      weekStartDow,
    );
    const walletById = new Map<number, Wallet>();
    for (const w of data.wallets) walletById.set(w.id, w);
    // نطاق مغلق بوحدات التخزين؛ الطرف الفارغ أو غير الرقمي مفتوح
    const amountRange = parseAmountRange(amountFrom, amountTo);

    return data.events.filter((e) => {
      if (from !== undefined && (e.date ?? '') < from) return false;
      if (to !== undefined && (e.date ?? '') > to) return false;
      if (!eventAmountWithinRange(e.amount, e.destinationAmount, amountRange)) {
        return false;
      }

      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (categoryId !== 'all' && e.categoryId !== categoryId) return false;
      if (sourceFilter !== 'all' && eventSourceOf(e) !== sourceFilter) {
        return false;
      }

      if (tagFilter !== 'all') {
        const ids = e.tagIds ?? [];
        if (tagFilter === 'none') {
          if (ids.length > 0) return false;
        } else if (!ids.includes(tagFilter)) {
          return false;
        }
      }

      if (walletId !== 'all') {
        if (
          e.sourceWalletId !== walletId &&
          e.destinationWalletId !== walletId
        ) {
          return false;
        }
      }

      if (currencyId !== 'all') {
        const src = walletById.get(e.sourceWalletId);
        const dst =
          e.destinationWalletId !== undefined
            ? walletById.get(e.destinationWalletId)
            : undefined;
        const matchSrc = src?.currencyId === currencyId;
        const matchDst = dst?.currencyId === currencyId;
        if (!matchSrc && !matchDst) return false;
      }

      return true;
    });
  }, [
    data,
    dateKind,
    customFrom,
    customTo,
    weekStartDow,
    typeFilter,
    tagFilter,
    categoryId,
    walletId,
    currencyId,
    amountFrom,
    amountTo,
    sourceFilter,
  ]);

  // لعرض علامة «مختارة» على الخانة المفعّلة فقط (نص غير رقمي لا يُعلَّم)
  const range = useMemo(
    () => parseAmountRange(amountFrom, amountTo),
    [amountFrom, amountTo],
  );

  const sortedEvents = useMemo(() => {
    const copy = [...filteredEvents];
    copy.sort((a, b) => {
      const da = a.date ?? '';
      const dbb = b.date ?? '';
      if (da !== dbb) {
        const cmp = da.localeCompare(dbb);
        return sortDesc ? -cmp : cmp;
      }
      const c = a.createdAt - b.createdAt;
      if (c !== 0) return sortDesc ? -c : c;
      return sortDesc ? b.id - a.id : a.id - b.id;
    });
    return copy;
  }, [filteredEvents, sortDesc]);

  // 2.22.0 §7 — عدد بنود كل مجموعة فاتورة (للشارة والتأكيد).
  const splitCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const ev of filteredEvents) {
      if (ev.eventGroupId !== undefined) {
        m.set(ev.eventGroupId, (m.get(ev.eventGroupId) ?? 0) + 1);
      }
    }
    return m;
  }, [filteredEvents]);

  if (!data) {
    return (
      <div className="main-screen">
        <ScreenHeader title={t('events.title')} onBack={onBack} />
      </div>
    );
  }

  const walletById = new Map<number, Wallet>();
  for (const w of data.wallets) walletById.set(w.id, w);

  const currencyById = new Map<number, Currency>();
  for (const c of data.currencies) currencyById.set(c.id, c);

  const categoryById = new Map<number, Category>();
  for (const c of data.categories) categoryById.set(c.id, c);
  const tagById = new Map<number, Tag>();
  for (const tg of data.tags) tagById.set(tg.id, tg);

  return (
    <div className="main-screen">
      <ScreenHeader title={t('events.title')} onBack={onBack} />

      <div className="main-body">
        {/* 2.17.0 — مدخل التكرارات: القواعد المجدولة تُموَّل آلياً عند
            الإقلاع، وإدارتها كلها من شاشة التكرارات. */}
        {onOpenRecurring !== undefined && (
          <div
            className="recurring-entry"
            role="button"
            tabIndex={0}
            onClick={onOpenRecurring}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onOpenRecurring();
            }}
          >
            <span className="recurring-entry-label">{t('recurring.title')}</span>
            <span className="recurring-entry-chevron" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </span>
          </div>
        )}
        <div className="filters-row">
          <div className="filter-cell">
            <span className="filter-label">{t('common.date')}</span>
            <select
              className={`filter-select${
                dateKind !== 'all' ? ' selected' : ''
              }`}
              value={dateKind}
              onChange={(e) =>
                setDateKind(e.target.value as QuickDateRange)
              }
            >
              {QUICK_DATE_RANGE_ORDER.map((k) => (
                <option key={k} value={k}>
                  {quickRangeFullLabel(k)}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-cell filter-cell-range">
            <span className="filter-label">{t('common.amount')}</span>
            <div className="filter-range">
              <input
                className={`filter-range-input${range.min !== null ? ' selected' : ''}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder={t('common.from')}
                aria-label={`${t('common.amount')} — ${t('common.from')}`}
                value={amountFrom}
                onChange={(e) => setAmountFrom(formatAmountInput(e.target.value))}
              />
              <input
                className={`filter-range-input${range.max !== null ? ' selected' : ''}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder={t('common.to')}
                aria-label={`${t('common.amount')} — ${t('common.to')}`}
                value={amountTo}
                onChange={(e) => setAmountTo(formatAmountInput(e.target.value))}
              />
            </div>
          </div>

          <div className="filter-cell">
            <span className="filter-label">{t('common.currency')}</span>
            <select
              className={`filter-select${
                currencyId !== 'all' ? ' selected' : ''
              }`}
              value={currencyId === 'all' ? '' : String(currencyId)}
              onChange={(e) =>
                setCurrencyId(
                  e.target.value === '' ? 'all' : Number(e.target.value),
                )
              }
            >
              <option value="">{t('common.all')}</option>
              {data.currencies.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-cell">
            <span className="filter-label">{t('common.wallet')}</span>
            <select
              className={`filter-select${
                walletId !== 'all' ? ' selected' : ''
              }`}
              value={walletId === 'all' ? '' : String(walletId)}
              onChange={(e) =>
                setWalletId(
                  e.target.value === '' ? 'all' : Number(e.target.value),
                )
              }
            >
              <option value="">{t('common.all')}</option>
              {data.wallets.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.name}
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
                setTypeFilter(e.target.value as EventType | 'all')
              }
            >
              <option value="all">{t('common.all')}</option>
              {TYPE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {TYPE_LABELS(k)}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-cell">
            <span className="filter-label">{t('common.source')}</span>
            <select
              className={`filter-select${
                sourceFilter !== 'all' ? ' selected' : ''
              }`}
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as 'all' | EventSource)
              }
            >
              <option value="all">{t('common.all')}</option>
              <option value="manual">{t('sourceBadge.manual')}</option>
              <option value="generated">{t('sourceBadge.generated')}</option>
            </select>
          </div>

          <div className="filter-cell">
            <span className="filter-label">{t('common.category')}</span>
            <select
              className={`filter-select${
                categoryId !== 'all' ? ' selected' : ''
              }`}
              value={categoryId === 'all' ? '' : String(categoryId)}
              onChange={(e) =>
                setCategoryId(
                  e.target.value === '' ? 'all' : Number(e.target.value),
                )
              }
            >
              <option value="">{t('common.all')}</option>
              {data.categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {tagsEnabled && (
            <div className="filter-cell">
              <span className="filter-label">{t('tags.filter')}</span>
              <select
                className={`filter-select${
                  tagFilter !== 'all' ? ' selected' : ''
                }`}
                value={tagFilter === 'all' ? '' : String(tagFilter)}
                onChange={(e) =>
                  setTagFilter(
                    e.target.value === ''
                      ? 'all'
                      : e.target.value === 'none'
                        ? 'none'
                        : Number(e.target.value),
                  )
                }
              >
                <option value="">{t('common.all')}</option>
                <option value="none">{t('tags.filterNone')}</option>
                {data.tags
                  .filter((tg) => !tg.isArchived)
                  .map((tg) => (
                    <option key={tg.id} value={String(tg.id)}>
                      {tg.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>

        {dateKind === 'custom' && (
          <div className="filter-custom-range">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </div>
        )}

        <div className="event-sort-row">
          <button
            type="button"
            className="event-sort-btn"
            onClick={() => setSortDesc((v) => !v)}
          >
            {sortDesc ? t('common.newestFirstDown') : t('common.oldestFirstUp')}
          </button>
        </div>

        {sortedEvents.length === 0 ? (
          <div className="event-empty">{t('events.noneDot')}</div>
        ) : (
          <div className="event-list">
            {sortedEvents.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                walletById={walletById}
                currencyById={currencyById}
                categoryById={categoryById}
                tagsById={tagById}
                showTags={tagsEnabled}
                isSplitFirst={isSplitInvoiceHead(event)}
                isSplitChild={isSplitInvoiceChild(event)}
                splitCount={
                  event.eventGroupId !== undefined
                    ? splitCounts.get(event.eventGroupId) ?? 1
                    : undefined
                }
                onClick={() => setEditEventId(event.id)}
              />
            ))}
          </div>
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

/* ---------- Row ---------- */

interface RowProps {
  event: FinancialEvent;
  walletById: Map<number, Wallet>;
  currencyById: Map<number, Currency>;
  categoryById: Map<number, Category>;
  tagsById: Map<number, Tag>;
  showTags: boolean;
  /** 2.22.0 §7 — أول صف في مجموعة فاتورة (يحمل الشارة). */
  isSplitFirst?: boolean;
  /** 2.22.0 §7 — بند تالٍ في المجموعة (إزاحة بصرية). */
  isSplitChild?: boolean;
  /** عدد بنود المجموعة (للشارة). */
  splitCount?: number;
  onClick: () => void;
}

function EventRow({
  event,
  walletById,
  currencyById,
  categoryById,
  tagsById,
  showTags,
  isSplitFirst = false,
  isSplitChild = false,
  splitCount,
  onClick,
}: RowProps) {
  const sourceWallet = walletById.get(event.sourceWalletId);
  const destWallet =
    event.destinationWalletId !== undefined
      ? walletById.get(event.destinationWalletId)
      : undefined;

  const sourceCurrency = sourceWallet
    ? currencyById.get(sourceWallet.currencyId)
    : undefined;
  const destCurrency = destWallet
    ? currencyById.get(destWallet.currencyId)
    : undefined;

  const category = event.categoryId
    ? categoryById.get(event.categoryId)
    : undefined;

  const isTransfer = event.type === 'TRANSFER';
  const isCrossCurrency =
    isTransfer &&
    sourceCurrency !== undefined &&
    destCurrency !== undefined &&
    sourceCurrency.id !== destCurrency.id;

  const typeLabel = (() => {
    if (event.type === 'ADJUSTMENT') {
      return event.adjustmentDirection === 'INCREASE'
        ? t('tx.adjustIncrease')
        : t('tx.adjustDecrease');
    }
    if (event.type === 'DEBT_CREATION') {
      return event.debtType === 'PAYABLE' ? t('debt.borrowing') : t('debt.lending');
    }
    return TYPE_LABELS(event.type);
  })();

  const walletDisplay = (() => {
    if (isTransfer && destWallet) {
      // الموجة 4: رمز التدفق واحد دائماً ويشير من المذكور أولاً (المصدر)
      // إلى المذكور ثانياً (الوجهة)؛ قاعدة الأنماط تقلبه مع اتجاه السطر.
      return `${sourceWallet?.name ?? '—'} ${FLOW_ARROW} ${destWallet.name}`;
    }
    return sourceWallet?.name ?? '—';
  })();

  const subtitle = category?.name ?? event.notes ?? '';

  const dateDisplay = event.date ? formatDateShort(event.date) : '';

    const amountCls = isTransfer
      ? 'amount-transfer'
      : event.type === 'INCOME'
        ? 'amount-income'
        : event.type === 'EXPENSE'
          ? 'amount-expense'
          : '';

  return (
    <div
      className={`event-row${isSplitChild ? ' event-split-child' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onClick();
      }}
      style={{ cursor: 'pointer' }}
    >
      <div className="event-row-main">
        <div className="event-row-title">
          {dateDisplay && (
            <span className="event-row-date">{dateDisplay}</span>
          )}
          <span>{typeLabel}</span>
          {/* 2.30.0 — شارة المصدر على المولّد وحده: اليدوي هو الغالب */}
          {eventSourceOf(event) === 'generated' && (
            <SourceBadge source="generated" />
          )}
          {isSplitFirst && splitCount !== undefined && (
            <span className="event-split-badge">
              {t('tx.split.badge')} ·{' '}
              {tParams('tx.split.itemsCount', { n: splitCount })}
            </span>
          )}
          {/* الجولة 4 (2.34.0 — ملاحظة المالك): البنود الفرعية أيضاً
              تُعلَّم بأنها فاتورة، بشكل خافت كي لا يزاحم شارة الرأس. */}
          {isSplitChild && (
            <span className="event-split-badge event-split-badge-child">
              {t('tx.split.badge')}
            </span>
          )}
        </div>
        {showTags && event.tagIds !== undefined && event.tagIds.length > 0 && (
          <div className="event-row-tags">
            {event.tagIds.map((id) => {
              const tg = tagsById.get(id);
              return tg === undefined ? null : (
                <span key={id} className="tag-chip" style={{ borderColor: tg.color }}>
                  <span
                    className="tag-chip-dot"
                    style={{ background: tg.color }}
                    aria-hidden="true"
                  />
                  <span className="tag-chip-name">{tg.name}</span>
                </span>
              );
            })}
          </div>
        )}
        <div className="event-row-subtitle">
          {walletDisplay}
          {subtitle && ` · ${subtitle}`}
        </div>
      </div>

      <div className={`event-amount${amountCls ? ` ${amountCls}` : ''}`}>
        {isCrossCurrency && sourceCurrency && destCurrency ? (
          <>
            <span>
              {formatAmount(event.amount, sourceCurrency.decimalPlaces)}{' '}
              {sourceCurrency.symbol ?? sourceCurrency.code}
            </span>
            <span className="event-amount-arrow flow-arrow" aria-hidden="true">→</span>
            <span>
              {formatAmount(
                event.destinationAmount ?? 0,
                destCurrency.decimalPlaces,
              )}{' '}
              {destCurrency.symbol ?? destCurrency.code}
            </span>
          </>
        ) : (
          <span>
            {formatAmount(
              event.amount,
              sourceCurrency?.decimalPlaces ?? 2,
            )}{' '}
            {sourceCurrency?.symbol ?? sourceCurrency?.code ?? ''}
          </span>
        )}
      </div>
    </div>
  );
}