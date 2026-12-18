/**
 * Built-in plan templates catalog — pure definitions and validation.
 * No database access. No side effects.
 *
 * References:
 *   2.15.0 §3.1 — «قوالب الخطط» (بند قائمة الانتظار 2.3).
 *
 * المدمجة ليست بيانات: ثوابت في الكود لا تُحذف ولا تُعدل من الواجهة،
 * فلا تتلف بتصفير أو استيراد. القوالب الخاصة تُخزَّن في قاعدة البيانات
 * (templateService) وتُعرض بعد المدمجة.
 */

import { ValidationError } from '../db/errors';
import { PLAN_TYPE, type PlanType } from '../db/types';
import {
  SCHEDULE_FREQUENCY,
  SCHEDULE_POSITION,
  type ScheduleFrequency,
  type SchedulePosition,
} from '../db/types';

/* ---------- Types ---------- */

export interface PlanTemplateDef {
  /** `builtin-*` للثوابت — لا يتصادم مع معرفات القاعدة الرقمية. */
  id: string;
  name: string;
  planType: PlanType;
  frequency: ScheduleFrequency;
  position: SchedulePosition;
  /** عدد صحيح في [1, 600]. */
  count: number;
  /** للأسبوعي فقط إن عرّفه القالب — من لم يعرّفه يبقى على قيمة الحوار. */
  weekStart?: number;
}

/* ---------- Built-in catalog ---------- */

export const BUILT_IN_PLAN_TEMPLATES: PlanTemplateDef[] = [
  {
    id: 'builtin-installment-12m',
    name: 'تقسيط 12 شهراً',
    planType: PLAN_TYPE.INSTALLMENT,
    frequency: SCHEDULE_FREQUENCY.MONTHLY,
    position: SCHEDULE_POSITION.FIRST,
    count: 12,
  },
  {
    id: 'builtin-installment-6m',
    name: 'تقسيط 6 أشهر',
    planType: PLAN_TYPE.INSTALLMENT,
    frequency: SCHEDULE_FREQUENCY.MONTHLY,
    position: SCHEDULE_POSITION.FIRST,
    count: 6,
  },
  {
    id: 'builtin-saving-weekly-52',
    name: 'ادخار أسبوعي سنة',
    planType: PLAN_TYPE.SAVING,
    frequency: SCHEDULE_FREQUENCY.WEEKLY,
    position: SCHEDULE_POSITION.FIRST,
    count: 52,
  },
  {
    id: 'builtin-association-semimonthly-10',
    name: 'جمعية نصف شهرية',
    planType: PLAN_TYPE.ASSOCIATION,
    frequency: SCHEDULE_FREQUENCY.SEMI_MONTHLY,
    position: SCHEDULE_POSITION.LAST,
    count: 10,
  },
  {
    id: 'builtin-rent-quarterly-4',
    name: 'إيجار أرباع سنة',
    planType: PLAN_TYPE.RENT,
    frequency: SCHEDULE_FREQUENCY.QUARTERLY,
    position: SCHEDULE_POSITION.FIRST,
    count: 4,
  },
];

/** جلب قالب مدمج بمعرفه النصي — الخاصة يجلئها الحوار من القاعدة. */
export function getPlanTemplate(
  id: string,
): PlanTemplateDef | undefined {
  return BUILT_IN_PLAN_TEMPLATES.find((t) => t.id === id);
}

/* ---------- Validation ---------- */

const NAME_MAX = 40;
const COUNT_MIN = 1;
const COUNT_MAX = 600;

export interface TemplateInput {
  name: string;
  planType: PlanType;
  frequency: ScheduleFrequency;
  position: SchedulePosition;
  count: number;
  weekStart?: number;
}

/** تحقق مشترك بين إنشاء القوالب الخاصة وعرضها — رسائل عربية للواجهة. */
export function validateTemplateInput(input: TemplateInput): TemplateInput {
  const name = input.name.trim();
  if (name === '' || name.length > NAME_MAX) {
    throw new ValidationError('اسم القالب مطلوب (حتى 40 حرفاً).');
  }

  if (!Object.values(PLAN_TYPE).includes(input.planType)) {
    throw new ValidationError('قيم القالب غير صالحة.');
  }
  if (!Object.values(SCHEDULE_FREQUENCY).includes(input.frequency)) {
    throw new ValidationError('قيم القالب غير صالحة.');
  }
  if (!Object.values(SCHEDULE_POSITION).includes(input.position)) {
    throw new ValidationError('قيم القالب غير صالحة.');
  }

  if (
    !Number.isInteger(input.count) ||
    input.count < COUNT_MIN ||
    input.count > COUNT_MAX
  ) {
    throw new ValidationError(
      'عدد الدفعات يجب أن يكون بين 1 و 600.',
    );
  }

  if (input.weekStart !== undefined) {
    if (
      input.frequency !== SCHEDULE_FREQUENCY.WEEKLY ||
      !Number.isInteger(input.weekStart) ||
      input.weekStart < 0 ||
      input.weekStart > 6
    ) {
      throw new ValidationError('أول يوم من الأسبوع غير صالح.');
    }
  }

  return { ...input, name };
}

/* ---------- Summary ---------- */

const FREQUENCY_SUMMARY: Record<ScheduleFrequency, string> = {
  daily: 'يومي',
  weekly: 'أسبوعي',
  semi_monthly: 'نصف شهري',
  monthly: 'شهري',
  quarterly: 'ربع سنوي',
};

const POSITION_SUMMARY: Record<SchedulePosition, string> = {
  first: 'أول المدة',
  last: 'آخر المدة',
};

/** «شهري — أول المدة — 12 دفعة» للعرض في الإدارة والمنتقي. */
export function formatTemplateSummary(t: {
  frequency: ScheduleFrequency;
  position: SchedulePosition;
  count: number;
}): string {
  const unit = t.count === 1 ? 'دفعة واحدة' : `${t.count} دفعة`;
  return `${FREQUENCY_SUMMARY[t.frequency]} — ${
    POSITION_SUMMARY[t.position]
  } — ${unit}`;
}
