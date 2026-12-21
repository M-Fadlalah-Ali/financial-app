import {t, resolveServiceError} from '../i18n';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type {
  PlanType,
  ScheduleFrequency,
  SchedulePosition,
} from '../../db/types';
import { formatTemplateSummary } from '../../domain/planTemplatesCatalog';
import {
  createPlanTemplate,
  deletePlanTemplate,
  listPlanTemplates,
  type PlanTemplateView,
} from '../../services/templateService';
import { FloatingInput } from './FloatingInput';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import '../styles/plans.css';

interface Props {
  open: boolean;
  onClose: () => void;
  /** يُستدعى بمعرف القالب الخاص الجديد لتحديده فوراً في حوار الخطة. */
  onCreated: (id: number) => void;
}

const TYPE_LABELS = (key: PlanType): string => ({
  installment: t('templates.installment'),
  association: t('templates.association'),
  project: t('templates.project'),
  rent: t('templates.rent'),
  saving: t('templates.saving'),
})[key];

const FREQUENCY_LABELS = (key: ScheduleFrequency): string => ({
  daily: t('plan.daily'),
  weekly: t('plan.weekly'),
  semi_monthly: t('plan.semiMonthly'),
  monthly: t('plan.monthly'),
  quarterly: t('plan.quarterly'),
})[key];

const POSITION_LABELS = (key: SchedulePosition): string => ({
  first: t('plan.positionFirst'),
  last: t('plan.positionLast'),
})[key];

// 2.31.0: مفاتيح صريحة — Object.keys على دالة يعيد قائمة فارغة منذ
// تحويل التسميات إلى دوال (2.19.0) فصارت قوائم النافذة بلا خيارات.
const TYPE_KEYS: PlanType[] = ['installment', 'association', 'project', 'rent', 'saving'];
const FREQUENCY_KEYS: ScheduleFrequency[] = ['daily', 'weekly', 'semi_monthly', 'monthly', 'quarterly'];
const POSITION_KEYS: SchedulePosition[] = ['first', 'last'];

const DAY_NAMES_AR = [
  t('common.daySun'),
  t('common.dayMon'),
  t('common.dayTue'),
  t('common.dayWed'),
  t('common.dayThu'),
  t('common.dayFri'),
  t('common.daySat'),
];

const MANAGE_VALUE = '__MANAGE__';

/**
 * نافذة إدارة القوالب (2.15.0 — ع4): القوالب الخاصة بالحذف المؤكد
 * والإنشاء، والمدمجة معروضة بشارة ولا تُحذف.
 */
export function PlanTemplatesDialog({
  open,
  onClose,
  onCreated,
}: Props) {
  const templates = useLiveQuery(async () => {
    if (!open) return undefined;
    return listPlanTemplates();
  }, [open]);

  const [name, setName] = useState('');
  const [planType, setPlanType] = useState<PlanType>('installment');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('monthly');
  const [position, setPosition] = useState<SchedulePosition>('first');
  const [count, setCount] = useState('12');
  const [weekStart, setWeekStart] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | number | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setPlanType('installment');
    setFrequency('monthly');
    setPosition('first');
    setCount('12');
    setWeekStart(6);
    setError(null);
    setDeleteId(null);
    setBusy(false);
  }, [open]);

  if (!open) return null;

  const all = templates ?? [];
  const customs: PlanTemplateView[] = all.filter((tpl) => !tpl.builtIn);
  const builtIns: PlanTemplateView[] = all.filter((tpl) => tpl.builtIn);

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const parsed = Number.parseInt(count, 10);
      const id = await createPlanTemplate({
        name,
        planType,
        frequency,
        position,
        count: parsed,
        weekStart:
          frequency === 'weekly' ? weekStart : undefined,
      });
      setName('');
      setBusy(false);
      onCreated(id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (deleteId === null) return;
    setBusy(true);
    setError(null);
    try {
      await deletePlanTemplate(deleteId);
      setDeleteId(null);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('templates.manage')}>
      <div className="modal-body">
        {error !== null && <InlineWarning>{error}</InlineWarning>}

        <div className="plan-preview-title">{t('templates.custom')}</div>
        {customs.length === 0 && (
          <InlineWarning>
            {t('templates.noneCustomFull')}
          </InlineWarning>
        )}
        {customs.map((tpl) => (
          <div key={String(tpl.id)} className="pt-row">
            <div className="pt-row-text">
              <span className="pt-row-name">{tpl.name}</span>
              <span className="pt-row-summary">
                {formatTemplateSummary(tpl)}
              </span>
            </div>
            {deleteId === tpl.id ? (
              <div className="pt-row-confirm">
                <InlineWarning>
                  {t('templates.deleteHintFull')}
                </InlineWarning>
                <div className="ppa-actions">
                  <button
                    type="button"
                    className="modal-btn primary"
                    onClick={handleDelete}
                    disabled={busy}
                  >
                    {busy ? '...' : t('common.confirmDelete')}
                  </button>
                  <button
                    type="button"
                    className="modal-btn secondary"
                    onClick={() => setDeleteId(null)}
                    disabled={busy}
                  >
                    {t('common.back')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="modal-btn secondary pt-row-delete"
                onClick={() => setDeleteId(tpl.id)}
                disabled={busy}
              >
                {t('common.delete')}
              </button>
            )}
          </div>
        ))}

        <div className="plan-preview-title">{t('templates.builtinLocked')}</div>
        {builtIns.map((tpl) => (
          <div key={String(tpl.id)} className="pt-row">
            <div className="pt-row-text">
              <span className="pt-row-name">
                {tpl.name}{' '}
                <span className="plan-type-badge">{t('templates.builtinTag')}</span>
              </span>
              <span className="pt-row-summary">
                {formatTemplateSummary(tpl)}
              </span>
            </div>
          </div>
        ))}

        <div className="plan-preview-title">{t('templates.create')}</div>
        <div className="tx-form">
          <FloatingInput
            id="plan-template-name"
            label={t('templates.name')}
            value={name}
            onChange={setName}
          />
          <div className="form-select">
            <label className="form-select-label">{t('common.type')}</label>
            <select
              value={planType}
              onChange={(e) => setPlanType(e.target.value as PlanType)}
            >
              {TYPE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {TYPE_LABELS(k)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">{t('plan.frequency')}</label>
            <select
              value={frequency}
              onChange={(e) =>
                setFrequency(e.target.value as ScheduleFrequency)
              }
            >
              {FREQUENCY_KEYS.map(
                (k) => (
                  <option key={k} value={k}>
                    {FREQUENCY_LABELS(k)}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">{t('plan.position')}</label>
            <select
              value={position}
              onChange={(e) =>
                setPosition(e.target.value as SchedulePosition)
              }
            >
              {POSITION_KEYS.map(
                (k) => (
                  <option key={k} value={k}>
                    {POSITION_LABELS(k)}
                  </option>
                ),
              )}
            </select>
          </div>
          <FloatingInput
            id="plan-template-count"
            label={t('plan.paymentsCount')}
            value={count}
            onChange={(v) => setCount(v.replace(/[^\d]/g, ''))}
          />
          {frequency === 'weekly' && (
            <div className="form-select">
              <label className="form-select-label">
                {t('common.weekStart')}
              </label>
              <select
                value={weekStart}
                onChange={(e) => setWeekStart(Number(e.target.value))}
              >
                {DAY_NAMES_AR.map((label, idx) => (
                  <option key={idx} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleCreate}
            disabled={busy}
          >
            {busy ? '...' : t('templates.createThe')}
          </button>
        </div>
      </div>

      <div className="modal-footer">
        <button
          type="button"
          className="modal-btn secondary"
          onClick={onClose}
          disabled={busy}
        >
          {t('common.close')}
        </button>
      </div>
    </Modal>
  );
}

export { MANAGE_VALUE };
