// 03 §1 — PWA uses camelCase for fields and plural names for tables.

// 03 §3.5
export const EVENT_TYPE = {
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE',
  TRANSFER: 'TRANSFER',
  TRANSFER_FEE: 'TRANSFER_FEE',
  DEBT_CREATION: 'DEBT_CREATION',
  DEBT_PAYMENT: 'DEBT_PAYMENT',
  DEBT_RECEIPT: 'DEBT_RECEIPT',
  RETURN_EXPENSE: 'RETURN_EXPENSE',
  RETURN_INCOME: 'RETURN_INCOME',
  ADJUSTMENT: 'ADJUSTMENT',
  INITIAL_BALANCE: 'INITIAL_BALANCE'
} as const;

// 03 §3.5
export type EventType =
  (typeof EVENT_TYPE)[keyof typeof EVENT_TYPE];

// 03 §3.6
export const DEBT_TYPE = {
  PAYABLE: 'PAYABLE',
  RECEIVABLE: 'RECEIVABLE'
} as const;

// 03 §3.6
export type DebtType =
  (typeof DEBT_TYPE)[keyof typeof DEBT_TYPE];

// 03 §3.6
export const DEBT_STATUS = {
  ACTIVE: 'active',
  SETTLED: 'settled'
} as const;

// 03 §3.6
export type DebtStatus =
  (typeof DEBT_STATUS)[keyof typeof DEBT_STATUS];

// 03 §3.8
export const PLAN_TYPE = {
  INSTALLMENT: 'installment',
  ASSOCIATION: 'association',
  PROJECT: 'project',
  RENT: 'rent',
  SAVING: 'saving'
} as const;

// 03 §3.8
export type PlanType =
  (typeof PLAN_TYPE)[keyof typeof PLAN_TYPE];

// 03 §3.8
export const PLAN_STATUS = {
  ACTIVE: 'active',
  FROZEN: 'frozen',
  COMPLETED: 'completed'
} as const;

// 03 §3.8
export type PlanStatus =
  (typeof PLAN_STATUS)[keyof typeof PLAN_STATUS];

// 03 §3.8
export const PLAN_DIRECTION = {
  PAY: 'pay',
  RECEIVE: 'receive'
} as const;

// 03 §3.8
export type PlanDirection =
  (typeof PLAN_DIRECTION)[keyof typeof PLAN_DIRECTION];

// 03 §3.8 (2.7.2) — accounting_nature narrowed to three values.
export const PLAN_ACCOUNTING_NATURE = {
  EXPENSE: 'expense',
  INCOME: 'income',
  TRANSFER: 'transfer'
} as const;

// 03 §3.8 (2.7.2)
export type PlanAccountingNature =
  (typeof PLAN_ACCOUNTING_NATURE)[keyof typeof PLAN_ACCOUNTING_NATURE];

// 03 §3.8
export const SCHEDULE_METHOD = {
  AUTO: 'auto',
  MANUAL: 'manual'
} as const;

// 03 §3.8
export type ScheduleMethod =
  (typeof SCHEDULE_METHOD)[keyof typeof SCHEDULE_METHOD];

// 03 §3.8
export const SCHEDULE_FREQUENCY = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  SEMI_MONTHLY: 'semi_monthly',
  MONTHLY: 'monthly',
  QUARTERLY: 'quarterly'
} as const;

// 03 §3.8
export type ScheduleFrequency =
  (typeof SCHEDULE_FREQUENCY)[keyof typeof SCHEDULE_FREQUENCY];

// 03 §3.8
export const SCHEDULE_POSITION = {
  FIRST: 'first',
  LAST: 'last'
} as const;

// 03 §3.8
export type SchedulePosition =
  (typeof SCHEDULE_POSITION)[keyof typeof SCHEDULE_POSITION];

// 03 §3.3
export const CATEGORY_TYPE = {
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE',
  BOTH: 'BOTH'
} as const;

// 03 §3.3
export type CategoryType =
  (typeof CATEGORY_TYPE)[keyof typeof CATEGORY_TYPE];

// 03 §3.5
export const ADJUSTMENT_DIRECTION = {
  INCREASE: 'INCREASE',
  DECREASE: 'DECREASE'
} as const;

// 03 §3.5
export type AdjustmentDirection =
  (typeof ADJUSTMENT_DIRECTION)[keyof typeof ADJUSTMENT_DIRECTION];

/*
 * PWA representation decision:
 *
 * 03 §3.1, §3.2, §3.3, §3.4, §3.6, §3.8 and §3.9 define
 * binary flags in the storage specification as INTEGER 0/1.
 *
 * 03 §1 states that the PWA changes field naming to camelCase,
 * while the semantic constraints remain the same.
 *
 * A2.1 TypeScript representation:
 * binary semantic flags are represented as boolean.
 *
 * A different TypeScript representation is not specified explicitly
 * by 03; therefore this is an A2.1 implementation decision.
 */

// 03 §3.1
export interface Currency {
  // 03 §3.1
  id: number;

  // 03 §3.1
  name: string;

  // 03 §3.1
  code: string;

  // 03 §3.1
  symbol?: string;

  // 03 §3.1
  fractionName?: string;

  // 03 §3.1
  decimalPlaces: number;

  // 03 §3.1
  isArchived: boolean;

  // 03 §3.1
  isPrimary: boolean;

  // 03 §3.1، §6.17 — PWA: undefined when not applicable.
  primaryMarker?: 1;

  // 03 §3.1
  sortOrder: number;

  // 03 §3.1
  createdAt: number;

  // 03 §3.1
  updatedAt: number;
}

// 03 §3.2
export interface Wallet {
  // 03 §3.2
  id: number;

  // 03 §3.2
  name: string;

  // 03 §3.2
  currencyId: number;

  // 03 §3.2
  allowNegative: boolean;

  // 03 §3.2
  isArchived: boolean;

  // 03 §3.2
  sortOrder: number;

  // 03 §3.2
  notes?: string;

  // 03 §3.2
  createdAt: number;

  // 03 §3.2
  updatedAt: number;
}

// 03 §3.3
export interface Category {
  // 03 §3.3
  id: number;

  // 03 §3.3
  name: string;

  // 03 §3.3
  icon?: string;

  // 03 §3.3
  color?: string;

  // 03 §3.3
  type: CategoryType;

  // 03 §3.3
  isArchived: boolean;

  // 03 §3.3
  sortOrder: number;

  // 03 §3.3
  createdAt: number;

  // 03 §3.3
  updatedAt: number;
}

// 03 §3.4
export interface Person {
  // 03 §3.4
  id: number;

  // 03 §3.4
  name: string;

  // 03 §3.4
  isArchived: boolean;

  // 03 §3.4
  createdAt: number;

  // 03 §3.4
  updatedAt: number;
}

// 03 §3.4.1
export interface Setting {
  // 03 §3.4.1
  key: string;

  // 03 §3.4.1
  value: string;

  // 03 §3.4.1
  updatedAt: number;
}

// 2.30.0 — مصدر الحركة: أدخلها المستخدم بيده، أو ولّدها التطبيق له من
// قاعدة متكررة أو من دفعة خطة.
export const EVENT_SOURCE = {
  MANUAL: 'manual',
  GENERATED: 'generated'
} as const;

// 2.30.0
export type EventSource =
  (typeof EVENT_SOURCE)[keyof typeof EVENT_SOURCE];

// 03 §3.5
export interface FinancialEvent {
  // 03 §3.5
  id: number;

  // 03 §3.5
  type: EventType;

  // 03 §3.5
  sourceWalletId: number;

  // 03 §3.5
  destinationWalletId?: number;

  // 03 §3.5، §6.1
  amount: number;

  // 03 §3.5، §6.1
  destinationAmount?: number;

  // 03 §3.5 — type is not explicitly specified in §3.5; A2.1 decision: number.
  exchangeRateValue?: number;

  // 03 §3.5 — type is not explicitly specified in §3.5; A2.1 decision: number.
  exchangeRateScale?: number;

  // 03 §3.5، §6.5
  date?: string;

  // 03 §3.5
  categoryId?: number;

  // 03 §3.5
  notes?: string;

  // 03 §3.5 — reserved for deferred functionality; currently not populated.
  relatedEventId?: number;

  // 03 §3.5
  debtId?: number;

  // 03 §3.5
  eventGroupId?: number;

  // 03 §3.5
  debtType?: DebtType;

  // 03 §3.5
  adjustmentDirection?: AdjustmentDirection;

  // 03 §3.5
  adjustmentNote?: string;

  // 03 §3.5، §6.17 — PWA: undefined when not applicable.
  initialBalanceMarker?: number;

  // 03 §3.5
  createdAt: number;

  // 03 §3.5
    // 2.20.0 §8.2 — الوسوم الحاملة للحركة (حتى 5 معرفات). اختياري:
  // الصفوف والملفات القديمة بلا الحقل تعمل كما هي.
  tagIds?: number[];

  // 2.30.0 — مصدر الحركة. اختياري: الصفوف والملفات القديمة بلا الحقل
  // تُقرأ «يدوي» (قراءة واحدة في eventSourceOf)؛ لا دليل على غير ذلك.
  source?: EventSource;

updatedAt: number;
}

// 03 §3.6
export interface Debt {
  // 03 §3.6
  id: number;

  // 03 §3.6
  personId: number;

  // 03 §3.6
  type: DebtType;

  // 03 §3.6، §6.1
  originalAmount: number;

  // 03 §3.6
  currencyId: number;

  // 03 §3.6، §6.1
  remainingAmount: number;

  // 03 §3.6
  status: DebtStatus;

  // 03 §3.6
  isArchived: boolean;

  // 03 §3.6
  dueDate?: string;

  // 03 §3.6
  notes?: string;

  // 03 §3.6
  createdAt: number;

  // 03 §3.6
  updatedAt: number;

  // 03 §3.6 — set after the creation event is inserted (atomic procedure).
  creationEventId?: number;
}

// 03 §3.7
export interface DebtPayment {
  // 03 §3.7
  id: number;

  // 03 §3.7
  debtId: number;

  // 03 §3.7
  financialEventId: number;

  // 03 §3.7
  notes?: string;

  // 03 §3.7
  createdAt: number;

  // 03 §3.7
  updatedAt: number;
}

// 03 §3.8
export interface FinancialPlan {
  // 03 §3.8
  id: number;

  // 03 §3.8
  name: string;

  // 03 §3.8
  type: PlanType;

  // 03 §3.8، §6.1
  totalAmount: number;

  // 03 §3.8
  currencyId: number;

  // 03 §3.8
  direction?: PlanDirection;

  // 03 §3.8 (2.7.2) — narrowed to expense | income | transfer.
  accountingNature?: PlanAccountingNature;

  // 03 §3.8
  walletSourceId?: number;

  // 03 §3.8
  walletTargetId?: number;

  // 03 §3.8
  personId?: number;

  // 03 §3.8
  status: PlanStatus;

  // 03 §3.8
  isArchived: boolean;

  // 03 §3.8 (2.7.2) — positive = write-down, negative = surplus.
  //                    undefined when there is no settlement.
  settlementAmount?: number;

  // 03 §3.8 (2.7.2) — settlement justification.
  settlementNote?: string;

  // 03 §3.8
  statusNote?: string;

  // 03 §3.8
  startDate?: string;

  // 03 §3.8
  endDate?: string;

  // 03 §3.8
  notes?: string;

  // 03 §3.8
  scheduleMethod: ScheduleMethod;

  // 03 §3.8
  scheduleFrequency?: ScheduleFrequency;

  // 03 §3.8
  schedulePosition?: SchedulePosition;

  // 03 §3.8
  scheduleCount?: number;

  // 03 §3.8
  scheduleStartDate?: string;

  // 03 §3.8
  scheduleWeekStart?: number;

  // 03 §3.8
  createdAt: number;

  // 03 §3.8
  updatedAt: number;
}

// 03 §3.9
export interface PlanPayment {
  // 03 §3.9
  id: number;

  // 03 §3.9
  planId: number;

  // 03 §3.9 — PWA: undefined when the field is not populated.
  financialEventId?: number;

  // 03 §3.9
  expectedDate: string;

  // 03 §3.9، §6.1
  expectedAmount: number;

  // 03 §3.9
  isDeferred: boolean;

  // 03 §3.9
  notes?: string;

  // 03 §3.9
  createdAt: number;

  // 03 §3.9
  updatedAt: number;
}
/*
 * 2.11.0 §1 — الميزانية الشهرية (ع5.3).
 * سقف واحد لكل (تصنيف، شهر) عبر الفهرس الفريد &[categoryId+month].
 * المبلغ صحيح موحّد الدقة (toStoredAmount، scale = 4) مثل كل مبالغ
 * النظام، وmonth بصيغة 'YYYY-MM' بصرامة.
 */
export interface Budget {
  // 2.11.0 §1
  id: number;

  // 2.11.0 §1 — تصنيف نوعه EXPENSE أو BOTH وقت الإنشاء
  categoryId: number;

  // 2.11.0 §1 — 'YYYY-MM'
  month: string;

  // 2.11.0 §1 — عملة الميزانية؛ لا تحويل لاحق بين العملات
  currencyId: number;

  // 2.11.0 §1 — المبلغ المخزَّن (scale = STORAGE_DECIMAL_PLACES)
  amount: number;

  // 2.11.0 §1
  createdAt: number;

  // 2.11.0 §1
  updatedAt: number;
}

/*
 * 2.15.0 §3.2 — قوالب الخطط الخاصة (ع2 — بند قائمة الانتظار 2.3).
 * القوالب المدمجة ليست بيانات (كتالوج ثابت في planTemplatesCatalog)،
 * وهنا القوالب الخاصة فقط. القالب تعبئة لحظية بلا ربط مخزَّن بالخطط.
 */
export interface PlanTemplate {
  // 2.15.0 §3.2
  id: number;

  // 2.15.0 §3.2 — غير فارغ، حتى 40 حرفاً، غير مكرر مع المدمج
  name: string;

  // 2.15.0 §3.2
  planType: PlanType;

  // 2.15.0 §3.2
  frequency: ScheduleFrequency;

  // 2.15.0 §3.2
  position: SchedulePosition;

  // 2.15.0 §3.2 — عدد صحيح في [1, 600]
  count: number;

  // 2.15.0 §3.2 — للأسبوعي فقط إن عرّفه القالب
  weekStart?: number;

  // 2.15.0 §3.2
  createdAt: number;

  // 2.15.0 §3.2
  updatedAt: number;
}

/*
 * 2.17.0 §5.1 — القواعد المتكررة (ع1 — بند قائمة الانتظار 6.1):
 * حركات تُنشأ تلقائياً بجدول زمني (مثلاً: راتب شهري). الإيراد والمصروف
 * حصراً (التحويل المتكرر خارج النطاق — قرار مجمد)، والتوليد من مولّد
 * التواريخ القائم نفسه بلا مصدر رقم ثانٍ، والتمويل عند الإقلاع حصراً.
 */
export interface RecurringTransaction {
  // 2.17.0 §5.1
  id: number;

  // 2.17.0 §5.1 — غير فارغ، حتى 40 حرفاً
  name: string;

  // 2.17.0 §5.1 — إيراد أو مصروف حصراً
  type: 'INCOME' | 'EXPENSE';

  // 2.17.0 §5.1 — المخزَّن (scale = STORAGE_DECIMAL_PLACES)، موجب
  amount: number;

  // 2.17.0 §5.1 — عملة المحفظة المصدر
  currencyId: number;

  // 2.17.0 §5.1 — موجودة غير مؤرشفة
  walletSourceId: number;

  // 2.17.0 §5.1 — مطلوب ومطابق للنوع
  categoryId: number;

  // 2.17.0 §5.1
  frequency: ScheduleFrequency;

  // 2.17.0 §5.1
  position: SchedulePosition;

  // 2.17.0 §5.1 — YYYY-MM-DD
  startDate: string;

  // 2.17.0 §5.1 — للأسبوعي حصراً في [0, 6]
  weekStart?: number;

  // 2.17.0 §5.1 — الاستحقاق القادم، محسوبة من المولد القائم
  nextDate: string;

  // 2.17.0 §5.2 — آخر تاريخ مُوِّل، undefined قبل أول تمويل
  lastCreatedDate?: string;

  // 2.17.0 §5.2 — التعطيل يوقف التمويل حصراً
  isActive: boolean;

  // 2.17.0 §5.1 — تُنقل لكل حركة مُنشأة
  notes?: string;

  // 2.17.0 §5.1
  createdAt: number;

  // 2.17.0 §5.1
  updatedAt: number;
}

/*
 * 2.20.0 §8.1 — الوسوم (البند 9): طبقة تخصيص حرية فوق التصنيفات،
 * للحركات المالية حصراً. الاسم فريد بين النشطة على مستوى الخدمة،
 * واللون من لوحة ثابتة ثمانية (نظافة عرض — لا hex حر).
 */
export interface Tag {
  id: number;
  name: string;
  color: string;
  isArchived: boolean;
  createdAt: number;
  updatedAt: number;
}

export const TAG_COLORS = [
  '#1e88e5',
  '#f9a825',
  '#43a047',
  '#e53935',
  '#8e24aa',
  '#00897b',
  '#6d4c41',
  '#546e7a',
] as const;
