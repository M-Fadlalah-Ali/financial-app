import {t, tParams} from '../i18n';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Currency,
  FinancialPlan,
  PlanPayment,
  PlanType,
} from '../../db/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatAmount } from '../utils/format';
import {} from '../i18n';
import '../styles/filters.css';
import '../styles/plans.css';

interface Props {
  onBack?: () => void;
  onOpenPlanDetails?: (planId: number) => void;
}

type StatusFilter = 'all' | 'active' | 'frozen' | 'completed' | 'archived';

const STATUS_LABELS = (key: StatusFilter): string => ({
  all: t('common.all'),
  active: t('common.activeF'),
  frozen: t('plan.frozenF'),
  completed: t('plan.completedF'),
  archived: t('common.archivedF'),
})[key];

// 2.31.0: مفاتيح صريحة — Object.keys على دالة يعيد قائمة فارغة منذ
// تحويل التسميات إلى دوال (2.19.0) فصارت قائمة الحالة بلا خيارات،
// ولا سبيل إلى المجمدة أو المكتملة أو المؤرشفة.
const STATUS_KEYS: StatusFilter[] = ['all', 'active', 'frozen', 'completed', 'archived'];

const TYPE_LABELS = (key: PlanType): string => ({
  installment: t('templates.installment'),
  association: t('templates.association'),
  project: t('templates.project'),
  rent: t('templates.rent'),
  saving: t('templates.saving'),
})[key];

const STATUS_BADGE = (key: 'active' | 'frozen' | 'completed'): string => ({
  active: t('common.activeF'),
  frozen: t('plan.frozenF'),
  completed: t('plan.completedF'),
})[key];

export function PlansScreen({ onBack, onOpenPlanDetails }: Props) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');

  const data = useLiveQuery(async () => {
    const [plans, payments, currencies] = await Promise.all([
      db.table('financialPlans').toArray() as Promise<FinancialPlan[]>,
      db.table('planPayments').toArray() as Promise<PlanPayment[]>,
      db.table('currencies').toArray() as Promise<Currency[]>,
    ]);
    return { plans, payments, currencies };
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.plans.filter((p) => {
      if (statusFilter === 'archived') return p.isArchived;
      if (statusFilter === 'active') {
        return !p.isArchived && p.status === 'active';
      }
      if (statusFilter === 'frozen') {
        return !p.isArchived && p.status === 'frozen';
      }
      if (statusFilter === 'completed') {
        return !p.isArchived && p.status === 'completed';
      }
      return true;
    });
  }, [data, statusFilter]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => b.createdAt - a.createdAt);
    return copy;
  }, [filtered]);

  const progressByPlan = useMemo(() => {
    const map = new Map<number, { executed: number; total: number }>();
    if (!data) return map;
    for (const p of data.payments) {
      const entry = map.get(p.planId) ?? { executed: 0, total: 0 };
      entry.total += 1;
      if (p.financialEventId !== undefined) entry.executed += 1;
      map.set(p.planId, entry);
    }
    return map;
  }, [data]);

  if (!data) {
    return (
      <div className="main-screen">
        <ScreenHeader title={t('plan.financialPlans')} onBack={onBack} />
      </div>
    );
  }

  const currencyById = new Map<number, Currency>();
  for (const c of data.currencies) currencyById.set(c.id, c);

  const openAdd = () => {
    onOpenPlanDetails?.(-1);
  };

  const openDetails = (p: FinancialPlan) => {
    onOpenPlanDetails?.(p.id);
  };

  const emptyMessage = (): string => {
    switch (statusFilter) {
      case 'archived':
        return t('plan.noneArchivedDot');
      case 'frozen':
        return t('plan.noneFrozenDot');
      case 'completed':
        return t('plan.noneCompletedDot');
      case 'active':
        return t('plan.noneActiveDot');
      default:
        return t('plan.noneDot');
    }
  };

  return (
    <div className="main-screen">
      <ScreenHeader title={t('plan.financialPlans')} onBack={onBack} />

      <div className="main-body">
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
        </div>

        {sorted.length === 0 ? (
          <div className="event-empty">{emptyMessage()}</div>
        ) : (
          <div className="plans-list">
            {sorted.map((plan) => {
              const currency = currencyById.get(plan.currencyId);
              const dp = currency?.decimalPlaces ?? 2;
              const sym = currency?.symbol ?? currency?.code ?? '';

              const prog =
                progressByPlan.get(plan.id) ?? {
                  executed: 0,
                  total: 0,
                };
              const ratio =
                prog.total > 0 ? prog.executed / prog.total : 0;
              const pct = Math.round(ratio * 100);

              return (
                <div
                  key={plan.id}
                  className="plan-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => openDetails(plan)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') openDetails(plan);
                  }}
                >
                  <div className="plan-row-header">
                    <div className="plan-row-header-right">
                      <span className="plan-name">{plan.name}</span>
                      <span className="plan-type-badge">
                        {TYPE_LABELS(plan.type)}
                      </span>
                      {plan.isArchived ? (
                        <span className="plan-status-tag">{t('common.archivedM')}</span>
                      ) : (
                        <span className="plan-status-tag">
                          {STATUS_BADGE(plan.status)}
                        </span>
                      )}
                    </div>
                    <span className="plan-row-header-amount">
                      {formatAmount(plan.totalAmount, dp)} {sym}
                    </span>
                  </div>

                  <div className="plan-progress">
                    <div className="plan-progress-bar">
                      <div
                        className="plan-progress-fill"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="plan-progress-text">
                      {/* ع5 (مواصفة 2.13.0 §3.3): عدّ الدفعات عبر الأنبوب الموحد. */}
                      {tParams('common.xOfY', { x: prog.executed, y: prog.total })}
                    </span>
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
          {t('plan.addPlus')}
        </button>
      </div>
    </div>
  );
}