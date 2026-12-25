import {t, tParams, toDisplayDigits, resolveServiceError} from '../i18n';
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

  // الجولة 3 (2.33.0) — حارس التعديلات غير المحفوظة (العيب 2). صفوف
  // الدفعات اليدوية للإنشاء وحدها، فتُقارن في التعديل كقائمة فارغة.
  const [baseline, setBaseline] = useState<string | null>(null);
  const dirty =
    baseline !== null &&
    JSON.stringify({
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
      manualRows: editing ? [] : manualRows,
    }) !== baseline;

  useEffect(() => {
    if (!open) return;

    if (editing && existingPlan) {
      const initial = {
        name: existingPlan.name,
        type: existingPlan.type,
        currencyId: existingPlan.currencyId,
        totalAmount: formatAmountInput(
          String(toDisplayAmount(existingPlan.totalAmount)),
        ),
        walletSourceId: existingPlan.walletSourceId ?? null,
        walletTargetId: existingPlan.walletTargetId ?? null,
        personId: existingPlan.personId ?? null,
        notes: existingPlan.notes ?? '',
        scheduleMethod: existingPlan.scheduleMethod,
        scheduleFrequency: existingPlan.scheduleFrequency ?? 'monthly',
        schedulePosition: existingPlan.schedulePosition ?? 'first',
        scheduleCount: String(existingPlan.scheduleCount ?? 1),
        scheduleStartDate: existingPlan.scheduleStartDate ?? todayISO(),
        scheduleWeekStart: existingPlan.scheduleWeekStart ?? 6,
        manualRows: [] as ManualRow[],
      };
      setName(initial.name);
      setType(initial.type);
      setCurrencyId(initial.currencyId);
      setTotalAmount(initial.totalAmount);
      setWalletSourceId(initial.walletSourceId);
      setWalletTargetId(initial.walletTargetId);
      setPersonId(initial.personId);
      setNotes(initial.notes);
      setScheduleMethod(initial.scheduleMethod);
      setScheduleFrequency(initial.scheduleFrequency);
      setSchedulePosition(initial.schedulePosition);
      setScheduleCount(initial.scheduleCount);
      setScheduleStartDate(initial.scheduleStartDate);
      setScheduleWeekStart(initial.scheduleWeekStart);
      setBaseline(JSON.stringify(initial));
    } else if (!editing) {
      const initial = {
        name: '',
        type: 'installment' as PlanType,
        currencyId: null as number | null,
        totalAmount: '',
        walletSourceId: null as number | null,
        walletTargetId: null as number | null,
        personId: null as number | null,
        notes: '',
        scheduleMethod: 'auto' as 'auto' | 'manual',
        scheduleFrequency: 'monthly' as ScheduleFrequency,
        schedulePosition: 'first' as SchedulePosition,
        scheduleCount: '1',
        scheduleStartDate: todayISO(),
        scheduleWeekStart: 6,
        manualRows: [{ date: todayISO(), amount: '' }] as ManualRow[],
      };
      setName(initial.name);
      setType(initial.type);
      setCurrencyId(initial.currencyId);
      setTotalAmount(initial.totalAmount);
      setWalletSourceId(initial.walletSourceId);
      setWalletTargetId(initial.walletTargetId);
      setPersonId(initial.personId);
      setNotes(initial.notes);
      setScheduleMethod(initial.scheduleMethod);
      setScheduleFrequency(initial.scheduleFrequency);
      setSchedulePosition(initial.schedulePosition);
      setScheduleCount(initial.scheduleCount);
      setScheduleStartDate(initial.scheduleStartDate);
      setScheduleWeekStart(initial.scheduleWeekStart);
      setManualRows(initial.manualRows);
      setTemplateSelect('');
      setTemplatesManageOpen(false);
      setBaseline(JSON.stringify(initial));
    }
    setError(null);
    setBusy(false);
    setRegenerateHint(false);
  }, [open, editing, existingPlan]);

  useEffect(() => {
    if (!open || editing || currencyId !== null) return;
    if (currencies && currencies.length > 0) {
      setCurrencyId(currencies[0].id);
      // اختيار برمجي للعملة الافتراضية عند الإنشاء — يُحدَّث الأساس
      // معه فلا يُحسب تعديلاً من المستخدم.
      setBaseline(
        JSON.stringify({
          name: '',
          type: 'installment',
          currencyId: currencies[0].id,
          totalAmount: '',
          walletSourceId: null,
          walletTargetId: null,
          personId: null,
          notes: '',
          scheduleMethod: 'auto',
          scheduleFrequency: 'monthly',
          schedulePosition: 'first',
          scheduleCount: '1',
          scheduleStartDate: todayISO(),
          scheduleWeekStart: 6,
          manualRows: [],
        }),
      );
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
      if (trimmedName === '') throw new Error(t('plan.nameRequiredDot'));
      if (currencyId === null) throw new Error(t('tx.chooseCurrencyDot'));

      if (
        walletSourceId !== null &&
        walletTargetId !== null &&
        walletSourceId === walletTargetId
      ) {
        throw new Error(t('plan.sameWalletsDot'));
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
            throw new Error(t('plan.enterTotalDot'));
          }
          const storedTotal = toStoredAmount(cleanedTotal);
          if (storedTotal <= 0) {
            throw new Error(t('svc.recurring.amountPositive'));
          }

          const count = Number.parseInt(scheduleCount, 10);
          if (!Number.isFinite(count) || count <= 0) {
            throw new Error(t('plan.paymentsCountPositiveDot'));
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
          throw new Error(t('common.unexpectedError'));
        }
        if (manualDraft.missingField) {
          throw new Error(t('plan.eachNeedsDot'));
        }
        if (manualDraft.invalidAmount) {
          throw new Error(t('plan.paymentAmountPositiveDot'));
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
          throw new Error(t('plan.enterTotalDot'));
        }
        const storedTotal = toStoredAmount(cleanedTotal);
        if (storedTotal <= 0) {
          throw new Error(t('svc.recurring.amountPositive'));
        }

        const count = Number.parseInt(scheduleCount, 10);
        if (!Number.isFinite(count) || count <= 0) {
          throw new Error(t('plan.paymentsCountPositiveDot'));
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
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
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
        dirty={dirty}
        title={editing ? t('plan.edit') : t('plan.add')}
      >
        <div className="modal-body">
          <div className="tx-form">
            <FloatingInput
              id="plan-name"
              label={t('plan.name')}
              value={name}
              onChange={setName}
            />

            {/* 2.15.0 (ع3) — منتقي القالب عند الإنشاء حصراً: تعبئة
                لا قفل، و«إدارة القوالب…» تفتح النافذة بلا تغيير الاختيار. */}
            {!editing && (
              <div className="form-select">
                <label className="form-select-label">
                  {t('templates.optional')}
                </label>
                <select
                  value={templateSelect}
                  onChange={(e) =>
                    handleTemplateChange(e.target.value)
                  }
                >
                  <option value="">{t('templates.none')}</option>
                  {(templates ?? []).map((t) => (
                    <option key={String(t.id)} value={String(t.id)}>
                      {t.name}
                    </option>
                  ))}
                  <option value={MANAGE_VALUE}>{t('templates.manageEllipsis')}</option>
                </select>
              </div>
            )}

            <div className="form-select">
              <label className="form-select-label">{t('common.type')}</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PlanType)}
              >
                {TYPE_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {TYPE_LABELS(k)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">{t('common.currency')}</label>
              <select
                value={currencyId ?? ''}
                onChange={(e) =>
                  setCurrencyId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">{t('common.chooseDash')}</option>
                {(currencies ?? []).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {manualContext && !editing ? (
              <div className="plan-manual-total">
                <span>{t('plan.totalComputed')}</span>
                <span>
                  {formatAmount(manualDraft?.total ?? 0, dp)} {sym}
                </span>
              </div>
            ) : manualContext && editing ? (
              <div className="plan-manual-total">
                <span>{t('plan.totalComputed')}</span>
                <span>
                  {formatAmount(manualTotalDisplay ?? 0, dp)} {sym}
                </span>
              </div>
            ) : (
              <div className="tx-amount-row">
                <AmountField
                  id="plan-total"
                  label={t('common.totalAmount')}
                  value={totalAmount}
                  onValueChange={setTotalAmount}
                />
                {sym && <span className="tx-currency-suffix">{sym}</span>}
              </div>
            )}

            <div className="form-select">
              <label className="form-select-label">
                {t('plan.sourceWalletOptional')}
              </label>
              <select
                value={walletSourceId ?? ''}
                onChange={(e) =>
                  setWalletSourceId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">{t('common.none')}</option>
                {walletOptions(walletTargetId).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">
                {t('plan.targetWalletOptional')}
              </label>
              <select
                value={walletTargetId ?? ''}
                onChange={(e) =>
                  setWalletTargetId(
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
              >
                <option value="">{t('common.none')}</option>
                {walletOptions(walletSourceId).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-select">
              <label className="form-select-label">
                {t('plan.personOptional')}
              </label>
              <select
                value={personId ?? ''}
                onChange={(e) => handlePersonChange(e.target.value)}
              >
                <option value="">{t('common.none')}</option>
                {(people ?? []).map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
                <option disabled>──────────</option>
                <option value={ADD_PERSON_VALUE}>
                  {t('people.addNewPlus')}
                </option>
              </select>
            </div>

            <FloatingInput
              id="plan-notes"
              label={t('common.notesOptional')}
              value={notes}
              onChange={setNotes}
            />

            {/* 2.14.0 (ع1) — منتقي طريقة الجدولة الفعّال بدل «تلقائية»
                المثبَّتة التي كانت توثق العلة (05_backlog §2.2). */}
            <div className="form-select">
              <label className="form-select-label">{t('plan.scheduleMethod')}</label>
              <select
                value={scheduleMethod}
                onChange={(e) =>
                  setScheduleMethod(
                    e.target.value as 'auto' | 'manual',
                  )
                }
              >
                <option value="auto">{t('plan.auto')}</option>
                <option value="manual">{t('plan.manual')}</option>
              </select>
            </div>

            {manualContext && !editing && (
              <>
                <InlineWarning>
                  {t('plan.manualIntroLine')} {t('plan.manualIntroLine2')}
                </InlineWarning>
                {manualDraft !== null &&
                  manualDraft.payments.length === 0 &&
                  !manualDraft.missingField &&
                  !manualDraft.invalidAmount && (
                    <InlineWarning>
                      {t('plan.createdNoPaymentsLine')} {t('plan.createdNoPaymentsLine2')}
                    </InlineWarning>
                  )}
                {manualRows.map((row, idx) => (
                  <div key={idx} className="plan-manual-row">
                    {/* الجولة 3 (2.33.0 — قراءة تجربة المستخدم، العيب 1):
                        سطران لكل دفعة — المبلغ بعرض كامل أولاً، ثم التاريخ
                        والحذف — بدل الثلاثة في سطر واحد يضغط الحقل. */}
                    <AmountField
                      id={`plan-manual-amount-${idx}`}
                      label={tParams('plan.paymentAmountN', { n: idx + 1 })}
                      value={row.amount}
                      onValueChange={(v) =>
                        updateManualRow(idx, { amount: v })
                      }
                    />
                    <div className="plan-manual-row-meta">
                      <input
                        type="date"
                        value={row.date}
                        onChange={(e) =>
                          updateManualRow(idx, { date: e.target.value })
                        }
                        className="plan-manual-date"
                        aria-label={tParams('plan.paymentDateN', { n: idx + 1 })}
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
                        aria-label={tParams('plan.deletePaymentN', { n: idx + 1 })}
                        title={t('tx.deleteRow')}
                      >
                        ×
                      </button>
                    </div>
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
                  {t('plan.addPayment')}
                </button>
              </>
            )}

            {convertingToManual && (
              <InlineWarning>
                {t('plan.toManualLine1')} {t('plan.toManualLine2')} {t('plan.toManualLine3')}
              </InlineWarning>
            )}

            {editingManual && (
              <InlineWarning>
                {t('plan.manualLine1')} {t('plan.manualLine2')}
              </InlineWarning>
            )}

            {scheduleMethod === 'auto' && (
              <>
                <div className="form-select">
                  <label className="form-select-label">{t('plan.frequency')}</label>
                  <select
                    value={scheduleFrequency}
                    onChange={(e) =>
                      setScheduleFrequency(
                        e.target.value as ScheduleFrequency,
                      )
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
                    value={schedulePosition}
                    onChange={(e) =>
                      setSchedulePosition(
                        e.target.value as SchedulePosition,
                      )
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
                  id="plan-count"
                  label={t('plan.paymentsCount')}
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
                      {t('common.weekStart')}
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
                  {t('plan.executedLockedDot')}
                </InlineWarning>
                {!editingManual && !convertingToManual && (
                  <InlineWarning>
                    {t('plan.rescheduleHintLine')} {t('plan.applyViaLine')} {t('plan.applyViaLine2')} ({toDisplayDigits(String(executedCount))}) {t('plan.applyViaLine3')}
                  </InlineWarning>
                )}
              </>
            )}

            {preview && (
              <div className="plan-preview">
                <div className="plan-preview-title">
                  {tParams('plan.previewFirstN', { n: Math.min(3, preview.dates.length), total: preview.dates.length })}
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
                  {t('common.sumColon')} 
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
                {t('plan.savedLine')} {t('plan.savedLine2')}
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
            {busy ? '...' : t('common.save')}
          </button>
          <button
            type="button"
            className="modal-btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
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
