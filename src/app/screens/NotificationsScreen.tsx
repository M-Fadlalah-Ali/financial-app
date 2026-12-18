import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  listNotifications,
  type OverdueDebtRow,
  type DuePlanPaymentRow,
} from '../../services/notificationsService';
import { recordDueRecurring } from '../../services/recurringService';
import { todayISO } from '../utils/date';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import {useT, tParams, resolveServiceError} from '../i18n';
import {
  FREQUENCY_LABELS,
  POSITION_LABELS,
} from '../components/RecurringDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import { InlineWarning } from '../components/InlineWarning';
import '../styles/notifications.css';

interface Props {
  onBack?: () => void;
  onOpenRecurring?: () => void;
  onOpenDebt?: (debtId: number) => void;
  onOpenPlan?: (planId: number) => void;
}

/**
 * ركن التنبيهات (2.18.0 — ع3): منظور حي للمستحقات الثلاثة — لا إدراج
 * صامت أبداً: القاعدة المستحقة تُقرأ ثم تُسجل بضغطة واحدة.
 */
export function NotificationsScreen({
  onBack,
  onOpenRecurring,
  onOpenDebt,
  onOpenPlan,
}: Props) {
  const t = useT();
  const [recordingId, setRecordingId] = useState<number | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);

  const bundle = useLiveQuery(
    () => listNotifications(todayISO()),
    [],
  );

  const handleRecord = async (ruleId: number) => {
    setRecordingId(ruleId);
    setRecordError(null);
    try {
      await recordDueRecurring(ruleId, todayISO());
      setRecordingId(null);
    } catch (e) {
      setRecordError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
      setRecordingId(null);
    }
  };

  const isEmpty =
    bundle !== undefined &&
    bundle.dueRecurring.length === 0 &&
    bundle.overdueDebts.length === 0 &&
    bundle.duePlanPayments.length === 0;

  return (
    <div className="main-screen">
      <ScreenHeader title={t('notifications.title')} onBack={onBack} />

      <div className="main-body">
        {bundle === undefined ? null : isEmpty && (
          <div className="event-empty">{t('notifications.empty')}</div>
        )}

        {/* §1 القواعد المتكررة المستحقة — عرض للتأكيد لا إدراج صامت */}
        {bundle !== undefined && bundle.dueRecurring.length > 0 && (
          <section className="notif-section">
            <div className="notif-section-head">
              <span className="notif-section-title">
                {t('notifications.section.recurring')}
                <span className="notif-count">
                  {bundle.dueRecurring.length}
                </span>
              </span>
              {onOpenRecurring !== undefined && (
                <button
                  type="button"
                  className="notif-link"
                  onClick={onOpenRecurring}
                >
                  {t('notifications.manageRules')}
                </button>
              )}
            </div>
            {recordError !== null && (
              <InlineWarning>{recordError}</InlineWarning>
            )}
            {bundle.dueRecurring.map(({ rule, walletName, currencySymbol, decimalPlaces }) => (
              <div key={rule.id} className="notif-row">
                <div className="notif-row-main">
                  <span className="notif-row-title">{rule.name}</span>
                  <span className="notif-row-sub">
                    {tParams('notifications.dueOn', {
                      d: formatDateDisplay(rule.nextDate),
                    })}
                  </span>
                  <span className="notif-row-sub">
                    {formatAmount(rule.amount, decimalPlaces)}{' '}
                    {currencySymbol} — {walletName} —{' '}
                    {FREQUENCY_LABELS(rule.frequency)} —{' '}
                    {POSITION_LABELS(rule.position)}
                  </span>
                </div>
                <button
                  type="button"
                  className="modal-btn primary notif-record-btn"
                  onClick={() => handleRecord(rule.id)}
                  disabled={recordingId === rule.id}
                >
                  {recordingId === rule.id ? '…' : t('notifications.record')}
                </button>
              </div>
            ))}
          </section>
        )}

        {/* §2 الديون المتأخرة */}
        {bundle !== undefined && bundle.overdueDebts.length > 0 && (
          <section className="notif-section">
            <div className="notif-section-head">
              <span className="notif-section-title">
                {t('notifications.section.debts')}
                <span className="notif-count">
                  {bundle.overdueDebts.length}
                </span>
              </span>
            </div>
            {bundle.overdueDebts.map((row: OverdueDebtRow) => (
              <div
                key={row.debt.id}
                className="notif-row notif-tappable"
                role="button"
                tabIndex={0}
                onClick={() => onOpenDebt?.(row.debt.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpenDebt?.(row.debt.id);
                }}
              >
                <div className="notif-row-main">
                  <span className="notif-row-title">{row.personName}</span>
                  <span className="notif-row-sub">
                    {t('notifications.remaining')}:{' '}
                    {formatAmount(row.debt.remainingAmount, row.decimalPlaces)}{' '}
                    {row.currencySymbol}
                  </span>
                  <span className="notif-row-sub">
                    {row.overdueDays === 0
                      ? t('notifications.dueToday')
                      : tParams('notifications.overdueBy', {
                          n: row.overdueDays,
                        })}
                  </span>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* §3 دفعات الخطط المطلوبة */}
        {bundle !== undefined && bundle.duePlanPayments.length > 0 && (
          <section className="notif-section">
            <div className="notif-section-head">
              <span className="notif-section-title">
                {t('notifications.section.plans')}
                <span className="notif-count">
                  {bundle.duePlanPayments.length}
                </span>
              </span>
            </div>
            {bundle.duePlanPayments.map((row: DuePlanPaymentRow) => (
              <div
                key={row.payment.id}
                className="notif-row notif-tappable"
                role="button"
                tabIndex={0}
                onClick={() => onOpenPlan?.(row.payment.planId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpenPlan?.(row.payment.planId);
                }}
              >
                <div className="notif-row-main">
                  <span className="notif-row-title">{row.planName}</span>
                  <span className="notif-row-sub">
                    {tParams('notifications.paymentDue', {
                      d: formatDateDisplay(row.payment.expectedDate),
                    })}
                  </span>
                  <span className="notif-row-sub">
                    {t('notifications.expected')}:{' '}
                    {formatAmount(row.payment.expectedAmount, row.decimalPlaces)}{' '}
                    {row.currencySymbol}
                  </span>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
