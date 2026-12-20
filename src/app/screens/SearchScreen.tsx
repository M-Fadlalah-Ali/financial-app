import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { EventType } from '../../db/types';
import { searchAll } from '../../services/searchService';
import { EditEventDialog } from '../components/EditEventDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatAmount } from '../utils/format';
import { formatDateShort } from '../utils/date';
import {toDisplayDigits, t, useT} from '../i18n';
import '../styles/search.css';

/*
 * شاشة البحث بالكلمة — 02_ui_spec_2.11.0 §4.
 * استعلام حي بلا زر بحث، أقسام ثابتة الترتيب بلا عناوين فارغة،
 * حصرة 50 صفاً لكل قسم مع العدد الكلي، والحركات تُفتح للتحرير
 * والخطط والديون تفتح تفاصيلها — والمحافظ والأشخاص والتصنيفات
 * صفوف معلوماتية (لا شاشة تفاصيل قائمة لها).
 */

interface Props {
  onBack?: () => void;
  onOpenPlan?: (planId: number) => void;
  onOpenDebt?: (debtId: number) => void;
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

function sectionTitle(
  base: string,
  total: number,
  shown: number,
): { title: string; more: number } {
  return {
    title: `${base} (${toDisplayDigits(String(total))})`,
    more: Math.max(total - shown, 0),
  };
}

export function SearchScreen({
  onBack,
  onOpenPlan,
  onOpenDebt,
}: Props) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [editEventId, setEditEventId] = useState<number | null>(null);

  const results = useLiveQuery(() => searchAll(query), [query]);

  const hasQuery = query.trim() !== '';
  const r = results;

  const eventSection =
    r !== undefined && r.totals.events > 0
      ? sectionTitle(t('search.section.events'), r.totals.events, r.events.length)
      : null;
  const walletSection =
    r !== undefined && r.totals.wallets > 0
      ? sectionTitle(t('search.section.wallets'), r.totals.wallets, r.wallets.length)
      : null;
  const peopleSection =
    r !== undefined && r.totals.people > 0
      ? sectionTitle(t('search.section.people'), r.totals.people, r.people.length)
      : null;
  const categorySection =
    r !== undefined && r.totals.categories > 0
      ? sectionTitle(t('search.section.categories'), r.totals.categories, r.categories.length)
      : null;
  const planSection =
    r !== undefined && r.totals.plans > 0
      ? sectionTitle(t('search.section.plans'), r.totals.plans, r.plans.length)
      : null;
  const debtSection =
    r !== undefined && r.totals.debts > 0
      ? sectionTitle(t('search.section.debts'), r.totals.debts, r.debts.length)
      : null;

  const anyResults =
    r !== undefined &&
    (r.totals.events +
      r.totals.wallets +
      r.totals.people +
      r.totals.categories +
      r.totals.plans +
      r.totals.debts >
      0);

  return (
    <div className="main-screen">
      <ScreenHeader title={t('search.title')} onBack={onBack} />

      <div className="main-body">
        <input
          className="search-input"
          type="text"
          value={query}
          autoFocus
          placeholder={t('search.placeholder')}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t('search.title')}
        />

        {!hasQuery && (
          <div className="empty-state">
            <p className="search-hint-title">{t('search.hint.title')}</p>
            <p className="search-hint-desc">{t('search.hint.desc')}</p>
          </div>
        )}

        {hasQuery && r !== undefined && !anyResults && (
          <div className="empty-state">
            <p className="search-hint-title">{t('search.noResults')}</p>
            <p className="search-hint-desc">{t('search.noResultsHint')}</p>
          </div>
        )}

        {hasQuery && r !== undefined && anyResults && (
          <div className="search-sections">
            {eventSection !== null && (
              <section className="search-section">
                <h3 className="search-section-title">{eventSection.title}</h3>
                <div className="event-list">
                  {r.events.map((hit) => {
                    const e = hit.event;
                    const typeLabel = (() => {
                      if (e.type === 'ADJUSTMENT') {
                        return e.adjustmentDirection === 'INCREASE'
                          ? t('tx.adjustIncrease')
                          : t('tx.adjustDecrease');
                      }
                      if (e.type === 'DEBT_CREATION') {
                        return e.debtType === 'PAYABLE' ? t('debt.borrowing') : t('debt.lending');
                      }
                      return TYPE_LABELS(e.type);
                    })();
                    const amountCls = (() => {
                      if (e.type === 'INCOME') return 'amount-income';
                      if (
                        e.type === 'TRANSFER' ||
                        e.type === 'TRANSFER_FEE'
                      ) {
                        return 'amount-transfer';
                      }
                      if (e.type === 'EXPENSE') return 'amount-expense';
                      return '';
                    })();

                    return (
                      <div
                        key={`e${e.id}`}
                        className="event-row"
                        role="button"
                        tabIndex={0}
                        onClick={() => setEditEventId(e.id)}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter') setEditEventId(e.id);
                        }}
                      >
                        <div className="event-row-main">
                          <div className="event-row-title">
                            {e.date && (
                              <span className="event-row-date">
                                {formatDateShort(e.date)}
                              </span>
                            )}
                            <span>{typeLabel}</span>
                          </div>
                          <div className="event-row-subtitle">
                            {hit.walletName}
                            {/* الموجة 4: سهم التدفق عنصر مستقل يقلبه اتجاه
                                السطر — الرمز واحد دائماً والمصدر أولاً. */}
                            {hit.destinationWalletName && (
                              <>
                                <span className="flow-arrow" aria-hidden="true">→</span>
                                {' '}
                                {hit.destinationWalletName}
                              </>
                            )}
                            {hit.categoryName && ` · ${hit.categoryName}`}
                            {e.notes && ` · ${e.notes}`}
                          </div>
                        </div>
                        <div
                          className={`event-amount${amountCls ? ` ${amountCls}` : ''}`}
                        >
                          <span>
                            {formatAmount(e.amount, hit.decimalPlaces)}{' '}
                            {hit.currencyLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {eventSection.more > 0 && (
                  <div className="search-more">
                    {t('search.more', { n: eventSection.more })}
                  </div>
                )}
              </section>
            )}

            {walletSection !== null && (
              <section className="search-section">
                <h3 className="search-section-title">{walletSection.title}</h3>
                {r.wallets.map((hit) => (
                  <div key={`w${hit.wallet.id}`} className="search-info-row">
                    <span>
                      {hit.wallet.name}
                      {hit.wallet.isArchived && (
                        <span className="search-archived-tag">
                          {' '}
                          {t('budget.archivedTag')}
                        </span>
                      )}
                    </span>
                    <span className="search-info-meta">
                      {hit.currencyName}
                      {hit.wallet.notes && ` · ${hit.wallet.notes}`}
                    </span>
                  </div>
                ))}
                {walletSection.more > 0 && (
                  <div className="search-more">
                    {t('search.more', { n: walletSection.more })}
                  </div>
                )}
              </section>
            )}

            {peopleSection !== null && (
              <section className="search-section">
                <h3 className="search-section-title">{peopleSection.title}</h3>
                {r.people.map((hit) => (
                  <div key={`p${hit.person.id}`} className="search-info-row">
                    <span>
                      {hit.person.name}
                      {hit.person.isArchived && (
                        <span className="search-archived-tag">
                          {' '}
                          {t('budget.archivedTag')}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
                {peopleSection.more > 0 && (
                  <div className="search-more">
                    {t('search.more', { n: peopleSection.more })}
                  </div>
                )}
              </section>
            )}

            {categorySection !== null && (
              <section className="search-section">
                <h3 className="search-section-title">
                  {categorySection.title}
                </h3>
                {r.categories.map((hit) => (
                  <div key={`c${hit.category.id}`} className="search-info-row">
                    <span>
                      {hit.category.name}
                      {hit.category.isArchived && (
                        <span className="search-archived-tag">
                          {' '}
                          {t('budget.archivedTag')}
                        </span>
                      )}
                    </span>
                    <span className="search-info-meta">
                      {hit.category.type === 'INCOME'
                        ? t('category.income')
                        : hit.category.type === 'BOTH'
                          ? t('category.both')
                          : t('category.expense')}
                    </span>
                  </div>
                ))}
                {categorySection.more > 0 && (
                  <div className="search-more">
                    {t('search.more', { n: categorySection.more })}
                  </div>
                )}
              </section>
            )}

            {planSection !== null && (
              <section className="search-section">
                <h3 className="search-section-title">{planSection.title}</h3>
                {r.plans.map((hit) => (
                  <div
                    key={`pl${hit.plan.id}`}
                    className="search-info-row clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenPlan?.(hit.plan.id)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') onOpenPlan?.(hit.plan.id);
                    }}
                  >
                    <span>
                      {hit.plan.name}
                      {hit.plan.isArchived && (
                        <span className="search-archived-tag">
                          {' '}
                          {t('budget.archivedTag')}
                        </span>
                      )}
                    </span>
                    <span className="search-info-meta">
                      {hit.currencyName}
                      {hit.personName && ` · ${hit.personName}`}
                      {hit.plan.notes && ` · ${hit.plan.notes}`}
                    </span>
                  </div>
                ))}
                {planSection.more > 0 && (
                  <div className="search-more">
                    {t('search.more', { n: planSection.more })}
                  </div>
                )}
              </section>
            )}

            {debtSection !== null && (
              <section className="search-section">
                <h3 className="search-section-title">{debtSection.title}</h3>
                {r.debts.map((hit) => (
                  <div
                    key={`d${hit.debt.id}`}
                    className="search-info-row clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenDebt?.(hit.debt.id)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') onOpenDebt?.(hit.debt.id);
                    }}
                  >
                    <span>
                      {hit.personName}
                      {hit.debt.isArchived && (
                        <span className="search-archived-tag">
                          {' '}
                          {t('budget.archivedTag')}
                        </span>
                      )}
                    </span>
                    <span className="search-info-meta">
                      {hit.currencyName}
                      {hit.debt.notes && ` · ${hit.debt.notes}`}
                    </span>
                  </div>
                ))}
                {debtSection.more > 0 && (
                  <div className="search-more">
                    {t('search.more', { n: debtSection.more })}
                  </div>
                )}
              </section>
            )}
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
