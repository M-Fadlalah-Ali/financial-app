import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type {
  Currency,
  PlanType,
  ScheduleFrequency,
  SchedulePosition,
  Wallet,
} from '../../db/types';
import {
  toDisplayAmount,
  toStoredAmount,
} from '../../domain/mathService';
import type { ManualPaymentInput } from '../../domain/manualSchedule';
import {
  distributeAmount,
  generateScheduleDates,
} from '../../domain/scheduleService';
import {
  createPlan,
  getPlan,
  updatePlan,
} from '../../services/planService';
import {
  listPlanTemplates,
  type PlanTemplateView,
} from '../../services/templateService';
import {
  MANAGE_VALUE,
  PlanTemplatesDialog,
} from './PlanTemplatesDialog';
import {
  formatAmountInput,
  parseAmountInput,
} from '../utils/amountInput';
import { formatAmount } from '../utils/format';
import { formatDateDisplay } from '../utils/date';
import { FloatingInput } from './FloatingInput';
import { AmountField } from './AmountField';
import { InlineWarning } from './InlineWarning';
import { Modal } from './Modal';
import { QuickAddPersonDialog } from './QuickAddPersonDialog';
import '../styles/transaction.css';

interface Props {
  open: boolean;
  planId?: number;
  onClose: () => void;
}

const ADD_PERSON_VALUE = '__ADD_PERSON__';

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

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface ManualRow {
  date: string;
  amount: string;
}

export function PlanDialog({ open, planId, onClose }: Props) {
  const editing = planId !== undefined;

  const currencies = useLiveQuery(
    () => db.table('currencies').filter((c) => !c.isArchived).toArray(),
    [],
  );

  const wallets = useLiveQuery(
    () => db.table('wallets').filter((w) => !w.isArchived).toArray(),
    [],
  );

  const people = useLiveQuery(
    () => db.table('people').filter((p) => !p.isArchived).toArray(),
    [],
  );

  const executedCount = useLiveQuery(
    async () => {
      if (!open || !editing || planId === undefined) return 0;
      const payments = await db
        .table('planPayments')
        .where('planId')
        .equals(planId)
        .toArray();
      return payments.filter(
        (p) => p.financialEventId !== undefined,
      ).length;
    },
    [open, editing, planId],
  );

  const existingPlan = useLiveQuery(async () => {
    if (!editing || planId === undefined || !open) return undefined;
    return getPlan(planId);
  }, [editing, planId, open]);

  // 2.14.0 — إجمالي الخطة اليدوية القائمة محسوب من دفعاتها (للعرض فقط).
  const manualTotalDisplay = useLiveQuery(async () => {
    if (!open || !editing || planId === undefined) return undefined;
    const payments = await db
      .table('planPayments')
      .where('planId')
      .equals(planId)
      .toArray();
    return payments.reduce((acc, p) => acc + p.expectedAmount, 0);
  }, [open, editing, planId]);

  const [name, setName] = useState('');
  const [type, setType] = useState<PlanType>('installment');
  const [currencyId, setCurrencyId] = useState<number | null>(null);
  const [totalAmount, setTotalAmount] = useState('');
  const [walletSourceId, setWalletSourceId] = useState<number | null>(null);
  const [walletTargetId, setWalletTargetId] = useState<number | null>(null);
  const [personId, setPersonId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  // 2.14.0 (ع1) — اختيار طريقة الجدولة: تلقائية (كما كانت) أو يدوية.
  const [scheduleMethod, setScheduleMethod] = useState<'auto' | 'manual'>(
    'auto',
  );
  const [scheduleFrequency, setScheduleFrequency] =
    useState<ScheduleFrequency>('monthly');
  const [schedulePosition, setSchedulePosition] =
    useState<SchedulePosition>('first');
  const [scheduleCount, setScheduleCount] = useState('1');
  const [scheduleStartDate, setScheduleStartDate] = useState(todayISO());
  const [scheduleWeekStart, setScheduleWeekStart] = useState(6);

  // 2.14.0 (ع1) — صفوف الدفعات اليدوية عند الإنشاء: تاريخ + مبلغ لكل صف.
  const [manualRows, setManualRows] = useState<ManualRow[]>([
    { date: todayISO(), amount: '' },
  ]);

  // 2.15.0 (ع3) — منتقي القالب: تعبئة لا قفل، وعند الإنشاء حصراً.
  const [templateSelect, setTemplateSelect] = useState('');
  const [templatesManageOpen, setTemplatesManageOpen] = useState(false);

  const templates = useLiveQuery(async () => {
    if (!open || editing) return undefined;
    return listPlanTemplates();
  }, [open, editing]);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [regenerateHint, setRegenerateHint] = useState(false);

  const [quickPersonOpen, setQuickPersonOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    if (editing && existingPlan) {
      setName(existingPlan.name);
      setType(existingPlan.type);
      setCurrencyId(existingPlan.currencyId);
      setTotalAmount(
        formatAmountInput(
          String(toDisplayAmount(existingPlan.totalAmount)),
        ),
      );
      setWalletSourceId(existingPlan.walletSourceId ?? null);
      setWalletTargetId(existingPlan.walletTargetId ?? null);
      setPersonId(existingPlan.personId ?? null);
      setNotes(existingPlan.notes ?? '');
      setScheduleMethod(existingPlan.scheduleMethod);
      setScheduleFrequency(existingPlan.scheduleFrequency ?? 'monthly');
      setSchedulePosition(existingPlan.schedulePosition ?? 'first');
      setScheduleCount(String(existingPlan.scheduleCount ?? 1));
      setScheduleStartDate(
        existingPlan.scheduleStartDate ?? todayISO(),
      );
      setScheduleWeekStart(existingPlan.scheduleWeekStart ?? 6);
    } else if (!editing) {
      setName('');
      setType('installment');
      setCurrencyId(null);
      setTotalAmount('');
      setWalletSourceId(null);
      setWalletTargetId(null);
      setPersonId(null);
      setNotes('');
      setScheduleMethod('auto');
      setScheduleFrequency('monthly');
      setSchedulePosition('first');
      setScheduleCount('1');
      setScheduleStartDate(todayISO());
      setScheduleWeekStart(6);
      setManualRows([{ date: todayISO(), amount: '' }]);
      setTemplateSelect('');
      setTemplatesManageOpen(false);
    }
    setError(null);
    setBusy(false);
    setRegenerateHint(false);
  }, [open, editing, existingPlan]);

  useEffect(() => {
    if (!open || editing || currencyId !== null) return;
    if (currencies && currencies.length > 0) {
      setCurrencyId(currencies[0].id);
    }
  }, [open, editing, currencies, currencyId]);

  // Auto-clear regenerate hint when schedule fields change again.
  useEffect(() => {
    if (!regenerateHint) return;
    setRegenerateHint(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scheduleFrequency,
    schedulePosition,
    scheduleCount,
    scheduleStartDate,
    scheduleWeekStart,
  ]);

  // Auto-clear error when any field changes.
  useEffect(() => {
    if (error === null) return;
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    name,
    type,
    currencyId,
    totalAmount,
    walletSourceId,
    walletTargetId,
    personId,
    notes,
    scheduleMethod,
    scheduleFrequency,
    schedulePosition,
    scheduleCount,
    scheduleStartDate,
    scheduleWeekStart,
    manualRows,
  ]);

  const currencyById = useMemo(() => {
    const m = new Map<number, Currency>();
    if (currencies) for (const c of currencies) m.set(c.id, c);
    return m;
  }, [currencies]);

  const selectedCurrency = currencyId
    ? currencyById.get(currencyId)
    : undefined;
  const dp = selectedCurrency?.decimalPlaces ?? 2;
  const sym = selectedCurrency?.symbol ?? selectedCurrency?.code ?? '';

  const editingManual = editing && existingPlan?.scheduleMethod === 'manual';
  const convertingToManual =
    editing &&
    existingPlan?.scheduleMethod === 'auto' &&
    scheduleMethod === 'manual';
  const manualContext = scheduleMethod === 'manual';

  // 2.14.0 §3.1 — تجميع صفوف الإدخال اليدوي واشتقاق المجموع من صفوف
  // صالحة فقط (أعداد صحيحة موحدة الدقة — بلا فاصلة عائمة).
  const manualDraft = useMemo(() => {
    if (editing || !manualContext) return null;
    let total = 0;
    let missingField = false;
    let invalidAmount = false;
    const payments: ManualPaymentInput[] = [];
    for (const row of manualRows) {
      const cleaned = parseAmountInput(row.amount).trim();
      if (row.date === '' || cleaned === '') {
        missingField = true;
        continue;
      }
      let stored = 0;
      try {
        stored = toStoredAmount(cleaned);
      } catch {
        invalidAmount = true;
        continue;
      }
      if (stored <= 0) {
        invalidAmount = true;
        continue;
      }
      total += stored;
      payments.push({
        expectedDate: row.date,
        expectedAmountStored: stored,
      });
    }
    return { total, payments, missingField, invalidAmount };
  }, [editing, manualContext, manualRows]);

  const preview = useMemo(() => {
    if (scheduleMethod !== 'auto') return null;
    const count = Number.parseInt(scheduleCount, 10);
    if (!Number.isFinite(count) || count <= 0) return null;
    const cleaned = parseAmountInput(totalAmount).trim();
    if (cleaned === '') return null;
    try {
      const stored = toStoredAmount(cleaned);
      if (stored <= 0) return null;

      const dates = generateScheduleDates({
        frequency: scheduleFrequency,
        position: schedulePosition,
        count,
        startDate: scheduleStartDate,
        weekStart:
          scheduleFrequency === 'weekly' ? scheduleWeekStart : undefined,
      });
      const amounts = distributeAmount(stored, dates.length);
      return { dates, amounts, total: stored };
    } catch {
      return null;
    }
  }, [
    scheduleMethod,
    scheduleCount,
    totalAmount,
    scheduleFrequency,
    schedulePosition,
    scheduleStartDate,
    scheduleWeekStart,
  ]);

  const updateManualRow = (idx: number, patch: Partial<ManualRow>) => {
    setManualRows((rows) =>
      rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    );
  };

  // 2.15.0 (ع3) — تطبيق القالب: تعبئة النوع وحقول الجدولة ونقل
  // الجدولة إلى التلقائية، والحقول كلها تبقى قابلة للتعديل بعده.
  const applyTemplate = (id: string) => {
    const t: PlanTemplateView | undefined = (templates ?? []).find(
      (x) => String(x.id) === id,
    );
    if (!t) return;
    setType(t.planType);
    setScheduleFrequency(t.frequency);
    setSchedulePosition(t.position);
    setScheduleCount(String(t.count));
    if (t.weekStart !== undefined) setScheduleWeekStart(t.weekStart);
    setScheduleMethod('auto');
  };

  const handleTemplateChange = (value: string) => {
    if (value === MANAGE_VALUE) {
      setTemplatesManageOpen(true);
      return;
    }
    setTemplateSelect(value);
    if (value !== '') applyTemplate(value);
  };

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    setRegenerateHint(false);
    try {
      const trimmedName = name.trim();
      if (trimmedName === '') throw new Error('اسم الخطة مطلوب.');
      if (currencyId === null) throw new Error('يجب اختيار عملة.');

      if (
        walletSourceId !== null &&
        walletTargetId !== null &&
        walletSourceId === walletTargetId
      ) {
        throw new Error('محفظة المصدر والهدف يجب أن تكونا مختلفتين.');
      }

      const sharedFields = {
        name: trimmedName,
        type,
        currencyId,
        walletSourceId: walletSourceId ?? undefined,
        walletTargetId: walletTargetId ?? undefined,
        personId: personId ?? undefined,
        notes: notes.trim() || undefined,
      };

      if (editing && planId !== undefined) {
        if (editingManual) {
          // 2.14.0 §3.3 — الخطة اليدوية: لا إجمالي مباشر ولا حقول جدولة؛
          // الإجمالي مشتق من دفعاتها وتُدار من شاشة التفاصيل.
          await updatePlan(planId, sharedFields);
        } else if (convertingToManual) {
          // 2.14.0 §3.2 — التحويل auto → manual: الدفعات تبقى والإجمالي
          // لا يُمس، فلا يُرسل إجمالي ولا حقول توليد مع التحويل.
          await updatePlan(planId, {
            ...sharedFields,
            scheduleMethod: 'manual',
          });
        } else {
          const cleanedTotal = parseAmountInput(totalAmount).trim();
          if (cleanedTotal === '') {
            throw new Error('يجب إدخال المبلغ الإجمالي.');
          }
          const storedTotal = toStoredAmount(cleanedTotal);
          if (storedTotal <= 0) {
            throw new Error('المبلغ يجب أن يكون موجباً.');
          }

          const count = Number.parseInt(scheduleCount, 10);
          if (!Number.isFinite(count) || count <= 0) {
            throw new Error('عدد الدفعات يجب أن يكون موجباً.');
          }

          await updatePlan(planId, {
            ...sharedFields,
            totalAmountStored: storedTotal,
            scheduleFrequency,
            schedulePosition,
            scheduleCount: count,
            scheduleStartDate,
            scheduleWeekStart:
              scheduleFrequency === 'weekly'
                ? scheduleWeekStart
                : undefined,
          });

          const scheduleChanged =
            existingPlan !== undefined &&
            (existingPlan.scheduleCount !== count ||
              existingPlan.scheduleFrequency !== scheduleFrequency ||
              existingPlan.schedulePosition !== schedulePosition ||
              existingPlan.scheduleStartDate !== scheduleStartDate ||
              existingPlan.scheduleWeekStart !==
                (scheduleFrequency === 'weekly'
                  ? scheduleWeekStart
                  : undefined));

          if (scheduleChanged) {
            setRegenerateHint(true);
            setBusy(false);
            return;
          }
        }
      } else if (scheduleMethod === 'manual') {
        // 2.14.0 (ع1) — الإنشاء اليدوي: الدفعات واحداً واحداً والإجمالي
        // محسوب من مجموعها (لا حقل إجمالي في النمط اليدوي).
        // 2.15.0 §3.4 (قرار المالك): الحفظ الفارغ مشروع — خطة تبدأ
        // بلا دفعات وتنتقل إلى التنفيذ لاحقاً، وتنبيه الحوار يوضحه.
        if (manualDraft === null) {
          throw new Error('خطأ غير متوقع.');
        }
        if (manualDraft.missingField) {
          throw new Error('كل دفعة تحتاج تاريخاً ومبلغاً.');
        }
        if (manualDraft.invalidAmount) {
          throw new Error('مبلغ الدفعة يجب أن يكون موجباً.');
        }

        await createPlan({
          ...sharedFields,
          totalAmountStored: manualDraft.total,
          scheduleMethod: 'manual',
          initialPayments:
            manualDraft.payments.length > 0
              ? manualDraft.payments
              : undefined,
        });
      } else {
        const cleanedTotal = parseAmountInput(totalAmount).trim();
        if (cleanedTotal === '') {
          throw new Error('يجب إدخال المبلغ الإجمالي.');
        }
        const storedTotal = toStoredAmount(cleanedTotal);
        if (storedTotal <= 0) {
          throw new Error('المبلغ يجب أن يكون موجباً.');
        }

        const count = Number.parseInt(scheduleCount, 10);
        if (!Number.isFinite(count) || count <= 0) {
          throw new Error('عدد الدفعات يجب أن يكون موجباً.');
        }

        await createPlan({
          ...sharedFields,
          totalAmountStored: storedTotal,
          scheduleMethod: 'auto',
          scheduleFrequency,
          schedulePosition,
          scheduleCount: count,
          scheduleStartDate,
          scheduleWeekStart:
            scheduleFrequency === 'weekly'
              ? scheduleWeekStart
              : undefined,
        });
      }

      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    } finally {
      setBusy(false);
    }
  };

  const handlePersonChange = (value: string) => {
    if (value === ADD_PERSON_VALUE) {
      setQuickPersonOpen(true);
      return;
    }
    setPersonId(value === '' ? null : Number(value));
  };

  const walletOptions = (excludeId: number | null): Wallet[] => {
    return (wallets ?? []).filter((w) => w.id !== excludeId);
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? 'تعديل خطة' : 'إضافة خطة'}
      >
        <div className="modal-body">
          <div className="tx-form">
            <FloatingInput
              id="plan-name"
              label="اسم الخطة"
              value={name}
              onChange={setName}
            />

            {/* 2.15.0 (ع3) — منتقي القالب عند الإنشاء حصراً: تعبئة
                لا قفل، و«إدارة القوالب…» تفتح النافذة بلا تغيير الاختيار. */}
            {!editing && (
              <div className="form-select">
                <label className="form-select-label">
                  القالب (اختياري)
                </label>
                <select
                  value={templateSelect}
                  onChange={(e) =>
                    handleTemplateChange(e.target.value)
                  }
                >
                  <option value="">بدون قالب</option>
                  {(templates ?? []).map((t) => (
                    <option key={String(t.id)} value={String(t.id)}>
                      {t.name}
                    </option>
                  ))}
                  <option value={MANAGE_VALUE}>إدارة القوالب…</option>
                </select>
              </div>
            )}

            <div className="form-select">
              <label className="form-select-label">النوع</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PlanType)}
              >
                {(Object.keys(TYPE_LABELS) as PlanType[]).map((k) => (
                  <option key={k} value={k}>
                    {TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">العملة</label>
              <select
                value={currencyId ?? ''}
                onChange={(e) =>
                  setCurrencyId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">— اختر —</option>
                {(currencies ?? []).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {manualContext && !editing ? (
              <div className="plan-manual-total">
                <span>المبلغ الإجمالي (محسوب من الدفعات)</span>
                <span>
                  {formatAmount(manualDraft?.total ?? 0, dp)} {sym}
                </span>
              </div>
            ) : manualContext && editing ? (
              <div className="plan-manual-total">
                <span>المبلغ الإجمالي (محسوب من الدفعات)</span>
                <span>
                  {formatAmount(manualTotalDisplay ?? 0, dp)} {sym}
                </span>
              </div>
            ) : (
              <div className="tx-amount-row">
                <AmountField
                  id="plan-total"
                  label="المبلغ الإجمالي"
                  value={totalAmount}
                  onValueChange={setTotalAmount}
                />
                {sym && <span className="tx-currency-suffix">{sym}</span>}
              </div>
            )}

            <div className="form-select">
              <label className="form-select-label">
                محفظة المصدر (اختياري)
              </label>
              <select
                value={walletSourceId ?? ''}
                onChange={(e) =>
                  setWalletSourceId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">— بدون —</option>
                {walletOptions(walletTargetId).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">
                محفظة الهدف (اختياري)
              </label>
              <select
                value={walletTargetId ?? ''}
                onChange={(e) =>
                  setWalletTargetId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">— بدون —</option>
                {walletOptions(walletSourceId).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">
                الشخص / الجهة (اختياري)
              </label>
              <select
                value={personId ?? ''}
                onChange={(e) => handlePersonChange(e.target.value)}
              >
                <option value="">— بدون —</option>
                {(people ?? []).map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
                <option disabled>──────────</option>
                <option value={ADD_PERSON_VALUE}>
                  + إضافة شخص جديد
                </option>
              </select>
            </div>

            <FloatingInput
              id="plan-notes"
              label="ملاحظات (اختياري)"
              value={notes}
              onChange={setNotes}
            />

            {/* 2.14.0 (ع1) — منتقي طريقة الجدولة الفعّال بدل «تلقائية»
                المثبَّتة التي كانت توثق العلة (05_backlog §2.2). */}
            <div className="form-select">
              <label className="form-select-label">طريقة الجدولة</label>
              <select
                value={scheduleMethod}
                onChange={(e) =>
                  setScheduleMethod(
                    e.target.value as 'auto' | 'manual',
                  )
                }
              >
                <option value="auto">تلقائية</option>
                <option value="manual">يدوية</option>
              </select>
            </div>

            {manualContext && !editing && (
              <>
                <InlineWarning>
                  الجدولة اليدوية: أدخل كل دفعة بتاريخها ومبلغها،
                  والمبلغ الإجمالي يُحسب من مجموعها.
                </InlineWarning>
                {manualDraft !== null &&
                  manualDraft.payments.length === 0 &&
                  !manualDraft.missingField &&
                  !manualDraft.invalidAmount && (
                    <InlineWarning>
                      ستُنشأ الخطة بلا دفعات — أضفها من شاشة تفاصيل
                      الخطة بعد الحفظ.
                    </InlineWarning>
                  )}
                {manualRows.map((row, idx) => (
                  <div key={idx} className="plan-manual-row">
                    <input
                      type="date"
                      value={row.date}
                      onChange={(e) =>
                        updateManualRow(idx, { date: e.target.value })
                      }
                      className="plan-manual-date"
                      aria-label={`تاريخ الدفعة ${idx + 1}`}
                    />
                    <AmountField
                      id={`plan-manual-amount-${idx}`}
                      label={`مبلغ الدفعة ${idx + 1}`}
                      value={row.amount}
                      onValueChange={(v) =>
                        updateManualRow(idx, { amount: v })
                      }
                    />
                    <button
                      type="button"
                      className="modal-btn secondary plan-manual-remove"
                      onClick={() =>
                        setManualRows((rows) =>
                          rows.filter((_, i) => i !== idx),
                        )
                      }
                      disabled={manualRows.length === 1}
                      aria-label={`حذف الدفعة ${idx + 1}`}
                      title="حذف الصف"
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="modal-btn"
                  onClick={() =>
                    setManualRows((rows) => [
                      ...rows,
                      { date: todayISO(), amount: '' },
                    ])
                  }
                >
                  إضافة دفعة
                </button>
              </>
            )}

            {convertingToManual && (
              <InlineWarning>
                التحويل إلى الجدولة اليدوية يحفظ الدفعات كما هي،
                وتصير غير المنفَّذة قابلة للتحرير والحذف من شاشة
                التفاصيل. المبلغ الإجمالي لا يتغير بالتحويل.
              </InlineWarning>
            )}

            {editingManual && (
              <InlineWarning>
                الخطة يدوية الجدولة — تُدار الدفعات من شاشة تفاصيل
                الخطة، والمبلغ الإجمالي محسوب من مجموعها.
              </InlineWarning>
            )}

            {scheduleMethod === 'auto' && (
              <>
                <div className="form-select">
                  <label className="form-select-label">الفاصل</label>
                  <select
                    value={scheduleFrequency}
                    onChange={(e) =>
                      setScheduleFrequency(
                        e.target.value as ScheduleFrequency,
                      )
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
                    value={schedulePosition}
                    onChange={(e) =>
                      setSchedulePosition(
                        e.target.value as SchedulePosition,
                      )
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
                  id="plan-count"
                  label="عدد الدفعات"
                  value={scheduleCount}
                  onChange={(v) => setScheduleCount(v.replace(/[^\d]/g, ''))}
                />

                <div className="tx-date-row">
                  <div className="tx-date-input-wrapper">
                    <input
                      type="date"
                      value={scheduleStartDate}
                      onChange={(e) =>
                        e.target.value && setScheduleStartDate(e.target.value)
                      }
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
                      {formatDateDisplay(scheduleStartDate)}
                    </span>
                  </div>
                </div>

                {scheduleFrequency === 'weekly' && (
                  <div className="form-select">
                    <label className="form-select-label">
                      أول يوم من الأسبوع
                    </label>
                    <select
                      value={scheduleWeekStart}
                      onChange={(e) =>
                        setScheduleWeekStart(Number(e.target.value))
                      }
                    >
                      {DAY_NAMES_AR.map((label, idx) => (
                        <option key={idx} value={idx === 6 ? 6 : idx}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {editing && executedCount !== undefined && executedCount > 0 && (
              <>
                <InlineWarning>
                  {`هذه الخطة لها دفعات منفَّذة. بعض الحقول قد تكون مقفلة.`}
                </InlineWarning>
                {!editingManual && !convertingToManual && (
                  <InlineWarning>
                    تعديل إعدادات الجدولة لا يُعيد توليد الدفعات تلقائياً.
                    لتطبيق التغييرات على الدفعات غير المنفَّذة، استخدم
                    «إعادة الجدولة» من شاشة التفاصيل. الدفعات المنفَّذة
                    ({executedCount}) لن تتأثر.
                  </InlineWarning>
                )}
              </>
            )}

            {preview && (
              <div className="plan-preview">
                <div className="plan-preview-title">
                  معاينة أول {Math.min(3, preview.dates.length)} من{' '}
                  {preview.dates.length}
                </div>
                {preview.dates.slice(0, 3).map((d, i) => (
                  <div key={i} className="plan-preview-row">
                    <span>{d}</span>
                    <span>
                      {formatAmount(preview.amounts[i], dp)} {sym}
                    </span>
                  </div>
                ))}
                <div className="plan-preview-total">
                  المجموع:{' '}
                  {formatAmount(
                    preview.amounts.reduce((a, b) => a + b, 0),
                    dp,
                  )}{' '}
                  {sym}
                </div>
              </div>
            )}

            {regenerateHint && (
              <InlineWarning>
                حُفِظت التعديلات. لتطبيقها على الدفعات غير المنفَّذة،
                استخدم «إعادة الجدولة» من شاشة التفاصيل.
              </InlineWarning>
            )}
          </div>
        </div>

        {error !== null && (
          <div className="modal-error-bar">
            <InlineWarning>{error}</InlineWarning>
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            className="modal-btn primary"
            onClick={handleSave}
            disabled={busy}
          >
            {busy ? '...' : 'حفظ'}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            إلغاء
          </button>
        </div>
      </Modal>

      <QuickAddPersonDialog
        open={quickPersonOpen}
        onClose={() => setQuickPersonOpen(false)}
        onCreated={(id) => setPersonId(id)}
      />

      {/* 2.15.0 (ع4) — إدارة القوالب من داخل حوار الإنشاء، والقالب
          الجديد يُحدد فوراً خلف النافذة. */}
      <PlanTemplatesDialog
        open={templatesManageOpen}
        onClose={() => setTemplatesManageOpen(false)}
        onCreated={(id) => setTemplateSelect(String(id))}
      />
    </>
  );
}
