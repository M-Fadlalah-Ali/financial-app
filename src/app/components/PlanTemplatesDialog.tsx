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

const TYPE_LABELS: Record<PlanType, string> = {
  installment: 'تقسيط',
  association: 'جمعية',
  project: 'مشروع',
  rent: 'إيجار',
  saving: 'ادخار',
};

const FREQUENCY_LABELS: Record<ScheduleFrequency, string> = {
  daily: 'يومي',
  weekly: 'أسبوعي',
  semi_monthly: 'نصف شهري',
  monthly: 'شهري',
  quarterly: 'ربع سنوي',
};

const POSITION_LABELS: Record<SchedulePosition, string> = {
  first: 'أول المدة',
  last: 'آخر المدة',
};

const DAY_NAMES_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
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
  const customs: PlanTemplateView[] = all.filter((t) => !t.builtIn);
  const builtIns: PlanTemplateView[] = all.filter((t) => t.builtIn);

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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="إدارة القوالب">
      <div className="modal-body">
        {error !== null && <InlineWarning>{error}</InlineWarning>}

        <div className="plan-preview-title">قوالبك الخاصة</div>
        {customs.length === 0 && (
          <InlineWarning>
            لا قوالب خاصة بعد — أنشئ قالبك الأول من النموذج بالأسفل.
          </InlineWarning>
        )}
        {customs.map((t) => (
          <div key={String(t.id)} className="pt-row">
            <div className="pt-row-text">
              <span className="pt-row-name">{t.name}</span>
              <span className="pt-row-summary">
                {formatTemplateSummary(t)}
              </span>
            </div>
            {deleteId === t.id ? (
              <div className="pt-row-confirm">
                <InlineWarning>
                  سيُحذف القالب — الخطط المُنشأة به سابقاً لا تتأثر.
                </InlineWarning>
                <div className="ppa-actions">
                  <button
                    type="button"
                    className="modal-btn primary"
                    onClick={handleDelete}
                    disabled={busy}
                  >
                    {busy ? '...' : 'تأكيد الحذف'}
                  </button>
                  <button
                    type="button"
                    className="modal-btn secondary"
                    onClick={() => setDeleteId(null)}
                    disabled={busy}
                  >
                    رجوع
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="modal-btn secondary pt-row-delete"
                onClick={() => setDeleteId(t.id)}
                disabled={busy}
              >
                حذف
              </button>
            )}
          </div>
        ))}

        <div className="plan-preview-title">القوالب المدمجة — لا تُحذف ولا تُعدل</div>
        {builtIns.map((t) => (
          <div key={String(t.id)} className="pt-row">
            <div className="pt-row-text">
              <span className="pt-row-name">
                {t.name}{' '}
                <span className="plan-type-badge">مدمج</span>
              </span>
              <span className="pt-row-summary">
                {formatTemplateSummary(t)}
              </span>
            </div>
          </div>
        ))}

        <div className="plan-preview-title">إنشاء قالب خاص</div>
        <div className="tx-form">
          <FloatingInput
            id="plan-template-name"
            label="اسم القالب"
            value={name}
            onChange={setName}
          />
          <div className="form-select">
            <label className="form-select-label">النوع</label>
            <select
              value={planType}
              onChange={(e) => setPlanType(e.target.value as PlanType)}
            >
              {(Object.keys(TYPE_LABELS) as PlanType[]).map((k) => (
                <option key={k} value={k}>
                  {TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">الفاصل</label>
            <select
              value={frequency}
              onChange={(e) =>
                setFrequency(e.target.value as ScheduleFrequency)
              }
            >
              {(Object.keys(FREQUENCY_LABELS) as ScheduleFrequency[]).map(
                (k) => (
                  <option key={k} value={k}>
                    {FREQUENCY_LABELS[k]}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="form-select">
            <label className="form-select-label">الموضع</label>
            <select
              value={position}
              onChange={(e) =>
                setPosition(e.target.value as SchedulePosition)
              }
            >
              {(Object.keys(POSITION_LABELS) as SchedulePosition[]).map(
                (k) => (
                  <option key={k} value={k}>
                    {POSITION_LABELS[k]}
                  </option>
                ),
              )}
            </select>
          </div>
          <FloatingInput
            id="plan-template-count"
            label="عدد الدفعات"
            value={count}
            onChange={(v) => setCount(v.replace(/[^\d]/g, ''))}
          />
          {frequency === 'weekly' && (
            <div className="form-select">
              <label className="form-select-label">
                أول يوم من الأسبوع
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
            {busy ? '...' : 'إنشاء القالب'}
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
          إغلاق
        </button>
      </div>
    </Modal>
  );
}

export { MANAGE_VALUE };
