import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Budget } from '../../db/types';
import {
  getBudgetStatus,
  getMonthSummary,
} from '../../services/budgetService';
import { BudgetDialog } from '../components/BudgetDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatAmountWithSymbol, formatPercent } from '../utils/format';
import { toDisplayDigits, useT } from '../i18n';
import '../styles/budget.css';

/*
 * شاشة الميزانية الشهرية — 02_ui_spec_2.11.0 §2.
 * تنقّل حرّ بين الأشهر، ملخص لكل عملة، وصفوف بمشاركة الإنفاق مقابل
 * السقف مع حالتي 80% و100%. الإدخال كله عبر BudgetDialog.
 */

interface Props {
  onBack?: () => void;
}

function currentMonthISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function shiftMonth(month: string, delta: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function BudgetScreen({ onBack }: Props) {
  const t = useT();
  const [month, setMonth] = useState(currentMonthISO());
  const [dialogBudget, setDialogBudget] = useState<Budget | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const summary = useLiveQuery(() => getMonthSummary(month), [month]);
  const status = useLiveQuery(() => getBudgetStatus(month), [month]);

  const monthLabel = useMemo(() => {
    const m = Number(month.slice(5, 7));
    const y = month.slice(0, 4);
    return `${t(`budget.month.${m}`)} ${toDisplayDigits(y)}`;
  }, [month, t]);

  const loaded = summary !== undefined && status !== undefined;

  return (
    <div className="main-screen">
      <ScreenHeader title={t('budget.title')} onBack={onBack} />

      <div className="main-body">
        <div className="budget-month-nav">
          {/* الموجة 4: سهم التنقل يشير نحو خارج السطر في جهته — الرمز نفسه
              في اللغتين وقاعدة أنماط تقلبه مع الاتجاه (كزر «عرض الكل»). */}
          <button
            type="button"
            className="budget-month-btn"
            aria-label={t('budget.month.prev')}
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <span className="nav-arrow-outward" aria-hidden="true">‹</span>
          </button>
          <span className="budget-month-label">{monthLabel}</span>
          <button
            type="button"
            className="budget-month-btn"
            aria-label={t('budget.month.next')}
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <span className="nav-arrow-inward" aria-hidden="true">›</span>
          </button>
        </div>

        {!loaded && <div className="event-empty">...</div>}

        {loaded && (summary?.length ?? 0) > 0 && (
          <div className="budget-summary">
            {summary!.map((row) => {
              /* الجولة 5 (2.35.0): المتبقي الكلي للعملة — الحدود ناقص
                 المصروف، بالأحمر إن تجاوز. */
              const remaining = row.totalBudget - row.totalSpent;
              const currency = row.currency;
              return (
                <div key={row.currencyId} className="budget-summary-chip">
                  <span className="budget-summary-label">
                    {t('budget.card.limits')}{' '}
                    {currency
                      ? formatAmountWithSymbol(row.totalBudget, currency)
                      : '—'}
                  </span>
                  <span className="budget-summary-spent">
                    {t('budget.card.spent')}{' '}
                    {currency
                      ? formatAmountWithSymbol(row.totalSpent, currency)
                      : '—'}
                  </span>
                  <span
                    className={
                      remaining < 0
                        ? 'budget-summary-remaining budget-summary-over'
                        : 'budget-summary-remaining'
                    }
                  >
                    {remaining < 0
                      ? t('budget.card.over')
                      : t('budget.card.remaining')}{' '}
                    {currency
                      ? formatAmountWithSymbol(Math.abs(remaining), currency)
                      : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {loaded && status!.length === 0 && (
          <div className="empty-state">
            <p className="budget-empty-title">{t('budget.empty.title')}</p>
            <p className="budget-empty-desc">{t('budget.empty.desc')}</p>
            <button
              type="button"
              className="budget-add-btn"
              onClick={() => {
                setDialogBudget(null);
                setDialogOpen(true);
              }}
            >
              {t('budget.add')}
            </button>
          </div>
        )}

        {loaded && status!.length > 0 && (
          <div className="budget-list">
            {status!.map((row) => {
              const percent = row.percent;
              const barClass =
                percent >= 100
                  ? 'budget-over'
                  : percent >= 80
                    ? 'budget-near'
                    : '';
              const currency = row.currency;
              const spentText = currency
                ? formatAmountWithSymbol(row.spent, currency)
                : '—';
              const budgetText = currency
                ? formatAmountWithSymbol(row.budget.amount, currency)
                : '—';
              const remainingText = currency
                ? formatAmountWithSymbol(Math.abs(row.remaining), currency)
                : '—';
              // ع5 (مواصفة 2.13.0 §3.3): عبر الأنبوب الموحد لا تطبيع منفصل.
              const percentText = formatPercent(
                Math.round(percent * 10) / 10,
              );

              return (
                <div
                  key={row.budget.id}
                  className={`budget-row${barClass ? ` ${barClass}` : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setDialogBudget(row.budget);
                    setDialogOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setDialogBudget(row.budget);
                      setDialogOpen(true);
                    }
                  }}
                >
                  <div className="budget-row-head">
                    <span className="budget-row-name">
                      {row.category?.name ?? '—'}
                      {row.category?.isArchived && (
                        <span className="budget-archived-tag">
                          {' '}
                          {t('budget.archivedTag')}
                        </span>
                      )}
                    </span>
                    <span className="budget-row-percent">
                      {percentText}%
                    </span>
                  </div>

                  {/* شريط SVG بعرض هندسي كسمة لا كنمط مضمّن: CSP الصارمة
                      تحجب خصائص style الفردية في الإنتاج، ومحرك اللقطات
                      بلا واجهة يتجاهل accent-color لـprogress (علّة
                      موثقة في 04_changelog_2.11.0) — فالعرض هندسي
                      يُقرأ من القيمة ولا يمر عبر CSS الداخلي أبداً.
                      x = 100 - العرض كي يلتصق الامتلاء باليمين (RTL). */}
                  <svg
                    className="budget-bar"
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={t('budget.row.spentOf', {
                      s: spentText,
                      b: budgetText,
                    })}
                  >
                    <rect
                      x="0"
                      y="0"
                      width="100"
                      height="8"
                      className="budget-bar-track"
                    />
                    <rect
                      x={String(100 - Math.min(Math.max(percent, 0), 100))}
                      y="0"
                      width={String(Math.min(Math.max(percent, 0), 100))}
                      height="8"
                      className={
                        barClass
                          ? `budget-bar-fill ${barClass}`
                          : 'budget-bar-fill'
                      }
                    />
                  </svg>

                  <div className="budget-row-figures">
                    <span>
                      {t('budget.row.spentOf', {
                        s: spentText,
                        b: budgetText,
                      })}
                    </span>
                    <span>
                      {row.remaining >= 0
                        ? t('budget.row.remaining', { r: remainingText })
                        : t('budget.row.over', { r: remainingText })}
                    </span>
                  </div>

                  {row.hasOtherCurrencySpending && (
                    <div className="budget-other-currency">
                      {t('budget.row.otherCurrency')}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              className="budget-add-btn"
              onClick={() => {
                setDialogBudget(null);
                setDialogOpen(true);
              }}
            >
              {t('budget.add')}
            </button>
          </div>
        )}
      </div>

      <BudgetDialog
        open={dialogOpen}
        month={month}
        budget={dialogBudget}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}
